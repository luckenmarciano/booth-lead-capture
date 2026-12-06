import { Router, Request, Response, NextFunction } from 'express';
import express from 'express';
import multer from 'multer';
import { db } from '../db.js';
import { broadcastEvent } from '../index.js';
import { logoUpload, deleteLogoByUrl, LOGOS_DIR, LOGO_URL_PREFIX } from '../lib/logoStorage.js';
import { deleteVideoFile } from '../lib/videoStorage.js';
import { withoutPin, publicSettings as toPublicSettings } from '../lib/settingsView.js';

/**
 * Event management. Mounted at /api/booth-events (/api/events is the SSE stream).
 */
export const eventsRouter = Router();

const MAX_LOGOS = 2;

eventsRouter.use('/logos', express.static(LOGOS_DIR));

function pinOk(req: Request): boolean {
  const { admin_pin } = db.getSettings();
  const provided = req.body?.provided_pin ?? req.header('x-admin-pin');
  return !admin_pin || provided === admin_pin;
}

function requirePin(req: Request, res: Response, next: NextFunction) {
  if (!pinOk(req)) {
    return res.status(401).json({ success: false, error: 'PIN Admin tidak valid' });
  }
  next();
}

function stripPin<T extends Record<string, any>>(body: T) {
  const { provided_pin, id, created_at, updated_at, lead_count, is_active, ...rest } = body;
  return rest;
}

function publicSettings(eventId: string) {
  const event = db.getEvent(eventId);
  if (!event) return undefined;
  return toPublicSettings(db.mergeSettings(event));
}

function broadcastActiveChanged() {
  // Same payload as PUT /api/settings broadcasts (no PIN, no webhook URL), so connected clients stay consistent.
  broadcastEvent('settings_updated', toPublicSettings(db.getSettings()));
  broadcastEvent('stats_updated', db.getStats());
  broadcastEvent('events_updated', { active_event_id: db.getActiveEventId() });
}

// GET /api/booth-events - list events with lead counts
eventsRouter.get('/', (_req: Request, res: Response) => {
  try {
    res.json({ success: true, data: db.listEvents(), active_event_id: db.getActiveEventId() });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/booth-events/:id/public - merged settings for one event (visitor form opened from a QR)
eventsRouter.get('/:id/public', (req: Request, res: Response) => {
  const data = publicSettings(req.params.id);
  if (!data) return res.status(404).json({ success: false, error: 'Event tidak ditemukan' });
  res.json({ success: true, data });
});

// POST /api/booth-events - create (optionally duplicating another event's branding)
eventsRouter.post('/', requirePin, (req: Request, res: Response) => {
  try {
    const { duplicate_from, activate, ...fields } = stripPin(req.body || {});
    if (!fields.name || !String(fields.name).trim()) {
      return res.status(400).json({ success: false, error: 'Nama event wajib diisi' });
    }
    const event = db.createEvent({ ...fields, name: String(fields.name).trim() }, duplicate_from);
    if (activate) {
      db.setActiveEvent(event.id);
      broadcastActiveChanged();
    } else {
      broadcastEvent('events_updated', { active_event_id: db.getActiveEventId() });
    }
    res.status(201).json({ success: true, message: 'Event berhasil dibuat', data: event });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/booth-events/:id - update one event
eventsRouter.put('/:id', requirePin, (req: Request, res: Response) => {
  try {
    const updated = db.updateEvent(req.params.id, stripPin(req.body || {}));
    if (!updated) return res.status(404).json({ success: false, error: 'Event tidak ditemukan' });
    if (updated.id === db.getActiveEventId()) broadcastActiveChanged();
    else broadcastEvent('events_updated', { active_event_id: db.getActiveEventId() });
    res.json({ success: true, message: 'Event diperbarui', data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/booth-events/:id/activate - switch the event shown on kiosks
eventsRouter.post('/:id/activate', requirePin, (req: Request, res: Response) => {
  if (!db.setActiveEvent(req.params.id)) {
    return res.status(404).json({ success: false, error: 'Event tidak ditemukan' });
  }
  broadcastActiveChanged();
  res.json({ success: true, message: 'Event aktif diganti', data: withoutPin(db.getSettings()) });
});

// DELETE /api/booth-events/:id - delete an inactive event (and, with force, its leads)
eventsRouter.delete('/:id', requirePin, (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (id === db.getActiveEventId()) {
      return res.status(400).json({ success: false, error: 'Event aktif tidak bisa dihapus. Aktifkan event lain dulu.' });
    }
    const event = db.listEvents().find((e) => e.id === id);
    if (!event) return res.status(404).json({ success: false, error: 'Event tidak ditemukan' });
    if (event.lead_count > 0 && !req.body?.force) {
      return res.status(409).json({
        success: false,
        error: `Event ini masih punya ${event.lead_count} data pengunjung`,
        lead_count: event.lead_count
      });
    }
    const removed = db.deleteEvent(id);
    removed?.logo_urls.forEach(deleteLogoByUrl);
    if (removed?.video_server_filename) deleteVideoFile(removed.video_server_filename);
    broadcastEvent('events_updated', { active_event_id: db.getActiveEventId() });
    res.json({ success: true, message: 'Event dihapus' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

function handleLogoUpload(req: Request, res: Response, next: NextFunction) {
  logoUpload.single('logo')(req, res, (err: any) => {
    if (err) {
      const message =
        err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
          ? 'Ukuran logo melebihi batas 2MB'
          : err.message === 'INVALID_FILE_TYPE'
          ? 'Tipe file tidak didukung. Gunakan PNG, JPG, SVG, atau WebP'
          : 'Gagal mengunggah logo';
      return res.status(400).json({ success: false, error: message });
    }
    next();
  });
}

// POST /api/booth-events/:id/logo - add a logo (max 2)
eventsRouter.post('/:id/logo', handleLogoUpload, (req: Request, res: Response) => {
  const uploadedUrl = req.file ? LOGO_URL_PREFIX + req.file.filename : undefined;
  const fail = (status: number, error: string) => {
    deleteLogoByUrl(uploadedUrl);
    res.status(status).json({ success: false, error });
  };
  try {
    if (!pinOk(req)) return fail(401, 'PIN Admin tidak valid');
    if (!uploadedUrl) return fail(400, 'Tidak ada file logo yang diunggah');
    const event = db.getEvent(req.params.id);
    if (!event) return fail(404, 'Event tidak ditemukan');
    if (event.logo_urls.length >= MAX_LOGOS) return fail(400, `Maksimal ${MAX_LOGOS} logo per event`);

    const updated = db.updateEvent(event.id, { logo_urls: [...event.logo_urls, uploadedUrl] });
    if (event.id === db.getActiveEventId()) broadcastActiveChanged();
    res.json({ success: true, message: 'Logo diunggah', data: updated });
  } catch (err: any) {
    fail(500, err.message);
  }
});

// DELETE /api/booth-events/:id/logo/:index - remove one logo
eventsRouter.delete('/:id/logo/:index', requirePin, (req: Request, res: Response) => {
  const event = db.getEvent(req.params.id);
  if (!event) return res.status(404).json({ success: false, error: 'Event tidak ditemukan' });
  const index = Number(req.params.index);
  if (!Number.isInteger(index) || index < 0 || index >= event.logo_urls.length) {
    return res.status(400).json({ success: false, error: 'Logo tidak ditemukan' });
  }
  const logos = [...event.logo_urls];
  const [removed] = logos.splice(index, 1);
  deleteLogoByUrl(removed);
  const updated = db.updateEvent(event.id, { logo_urls: logos });
  if (event.id === db.getActiveEventId()) broadcastActiveChanged();
  res.json({ success: true, message: 'Logo dihapus', data: updated });
});
