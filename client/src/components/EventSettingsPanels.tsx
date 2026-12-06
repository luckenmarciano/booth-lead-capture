import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Copy, Plus, Trash2, Upload } from 'lucide-react';
import { BoothSettings, EventConfig, EventTextKey, EventTexts, Language } from '../types/lead';
import {
  activateEventApi,
  createEventApi,
  deleteEventApi,
  deleteEventLogoApi,
  fetchEventsApi,
  resolveLogoUrl,
  uploadEventLogoApi
} from '../services/api';
import { getDefaultEventText } from '../utils/eventBranding';

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '11.5px',
  fontWeight: 600,
  color: 'var(--sa-navy)',
  marginBottom: '6px'
};
const hintStyle: React.CSSProperties = { fontSize: '10.5px', color: '#8a8371', marginTop: '4px', lineHeight: 1.45 };
const cardStyle: React.CSSProperties = {
  backgroundColor: '#ffffff',
  border: '1px solid #e6e0cd',
  borderRadius: '10px',
  padding: '12px 14px'
};
const smallBtn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '5px',
  padding: '6px 10px',
  borderRadius: '7px',
  border: '1px solid #d8d0b8',
  backgroundColor: '#ffffff',
  color: 'var(--sa-navy)',
  fontSize: '11.5px',
  fontWeight: 600,
  cursor: 'pointer'
};
const errorStyle: React.CSSProperties = { fontSize: '11.5px', color: '#b91c1c' };

// ------------------------------------------------------------------ Event list

interface EventManagerProps {
  pin?: string;
  /** Called with the merged settings of the newly active event. */
  onActiveChanged: (settings: BoothSettings) => void;
}

/** Lists events and lets the admin create, duplicate, activate or delete them. */
export const EventManager: React.FC<EventManagerProps> = ({ pin, onActiveChanged }) => {
  const [events, setEvents] = useState<EventConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [newName, setNewName] = useState('');
  const [duplicateFrom, setDuplicateFrom] = useState('');

  const load = async () => {
    try {
      const res = await fetchEventsApi();
      setEvents(res.data);
      setError('');
    } catch (err: any) {
      setError(`Daftar event tidak bisa dimuat (${err.message}). Kelola event butuh koneksi ke server.`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const run = async (id: string, action: () => Promise<void>) => {
    setBusyId(id);
    setError('');
    try {
      await action();
      await load();
    } catch (err: any) {
      setError(err.message || 'Gagal');
    } finally {
      setBusyId('');
    }
  };

  const handleCreate = (activate: boolean) =>
    run('new', async () => {
      if (!newName.trim()) throw new Error('Isi nama event dulu');
      const created = await createEventApi(
        { name: newName.trim(), duplicate_from: duplicateFrom || undefined },
        pin
      );
      // Activating separately returns the merged settings the app needs.
      if (activate) {
        const res = await activateEventApi(created.data.id, pin);
        onActiveChanged(res.data);
      }
      setNewName('');
      setDuplicateFrom('');
    });

  const handleActivate = (id: string) =>
    run(id, async () => {
      const res = await activateEventApi(id, pin);
      onActiveChanged(res.data);
    });

  const handleDelete = (event: EventConfig) =>
    run(event.id, async () => {
      const count = event.lead_count || 0;
      const message =
        count > 0
          ? `Hapus event "${event.name}" beserta ${count} data pengunjungnya? Data yang dihapus tidak bisa dikembalikan. Ekspor dulu jika masih dibutuhkan.`
          : `Hapus event "${event.name}"?`;
      if (!window.confirm(message)) return;
      await deleteEventApi(event.id, count > 0, pin);
    });

  return (
    <>
      <div style={{ fontSize: '12px', color: '#6b6455', lineHeight: 1.5 }}>
        Event <strong>aktif</strong> adalah yang tampil di kiosk dan QR baru. Tab lain di pengaturan ini mengedit event aktif.
        Data pengunjung dipisah per event.
      </div>

      {error && <div style={errorStyle}>{error}</div>}
      {loading && <div style={{ fontSize: '12px', color: '#8a8371' }}>Memuat daftar event...</div>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {events.map((ev) => (
          <div
            key={ev.id}
            style={{
              ...cardStyle,
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              flexWrap: 'wrap',
              borderColor: ev.is_active ? 'var(--sa-green-dark)' : '#e6e0cd'
            }}
          >
            <div style={{ flex: '1 1 180px', minWidth: 0 }}>
              <div style={{ fontWeight: 700, color: 'var(--sa-navy)', fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                {ev.name}
                {ev.is_active && (
                  <span
                    style={{
                      fontSize: '10px',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      backgroundColor: 'var(--sa-green-light)',
                      color: 'var(--sa-green-dark)'
                    }}
                  >
                    Aktif
                  </span>
                )}
              </div>
              <div style={{ fontSize: '11px', color: '#8a8371' }}>
                {[ev.kiosk_venue, ev.date_range, `${ev.lead_count || 0} pengunjung`].filter(Boolean).join(' • ')}
              </div>
            </div>
            {!ev.is_active && (
              <>
                <button type="button" style={smallBtn} disabled={!!busyId} onClick={() => handleActivate(ev.id)}>
                  <CheckCircle2 size={13} /> Aktifkan
                </button>
                <button
                  type="button"
                  style={{ ...smallBtn, color: '#b91c1c' }}
                  disabled={!!busyId}
                  onClick={() => handleDelete(ev)}
                  title="Hapus event"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>
        ))}
      </div>

      <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ fontWeight: 700, color: 'var(--sa-navy)', fontSize: '13px' }}>Buat event baru</div>
        <div>
          <label style={labelStyle}>Nama event</label>
          <input
            type="text"
            className="sa-input"
            placeholder="cth. Indo Expo 2027"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
        </div>
        <div>
          <label style={labelStyle}>Mulai dari</label>
          <select className="sa-input" value={duplicateFrom} onChange={(e) => setDuplicateFrom(e.target.value)}>
            <option value="">Kosong (pengaturan default)</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                Salin dari: {ev.name}
              </option>
            ))}
          </select>
          <div style={hintStyle}>Salinan membawa logo, warna, teks, minat, dan info booth. Data pengunjung tidak ikut.</div>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="sa-btn-primary" style={{ padding: '9px 14px', fontSize: '12px' }} disabled={!!busyId} onClick={() => handleCreate(true)}>
            <Plus size={14} />
            <span>Buat & aktifkan</span>
          </button>
          <button type="button" style={smallBtn} disabled={!!busyId} onClick={() => handleCreate(false)}>
            <Copy size={13} /> Buat saja
          </button>
        </div>
      </div>
    </>
  );
};

// ------------------------------------------------------------------ Logos

interface LogoManagerProps {
  eventId?: string;
  logos: string[];
  pin?: string;
  onChange: (logos: string[]) => void;
}

/** Upload / remove up to two logos for the active event. Changes are saved to the server immediately. */
export const LogoManager: React.FC<LogoManagerProps> = ({ eventId, logos, pin, onChange }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !eventId) return;
    setBusy(true);
    setError('');
    try {
      const res = await uploadEventLogoApi(eventId, file, pin);
      onChange(res.data.logo_urls);
    } catch (err: any) {
      setError(err.message || 'Gagal mengunggah logo');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleRemove = async (index: number) => {
    if (!eventId) return;
    setBusy(true);
    setError('');
    try {
      const res = await deleteEventLogoApi(eventId, index, pin);
      onChange(res.data.logo_urls);
    } catch (err: any) {
      setError(err.message || 'Gagal menghapus logo');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <label style={labelStyle}>Logo event (maks. 2)</label>
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        {logos.map((url, i) => (
          <div key={url + i} style={{ ...cardStyle, padding: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <img src={resolveLogoUrl(url)} alt={`Logo ${i + 1}`} style={{ height: '48px', maxWidth: '120px', objectFit: 'contain' }} />
            <button type="button" style={{ ...smallBtn, color: '#b91c1c', padding: '5px 7px' }} disabled={busy} onClick={() => handleRemove(i)} title="Hapus logo">
              <Trash2 size={13} />
            </button>
          </div>
        ))}
        {logos.length < 2 && (
          <>
            <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" style={{ display: 'none' }} onChange={handleFile} />
            <button type="button" style={smallBtn} disabled={busy || !eventId} onClick={() => inputRef.current?.click()}>
              <Upload size={13} /> {busy ? 'Mengunggah...' : 'Unggah logo'}
            </button>
          </>
        )}
      </div>
      <div style={hintStyle}>PNG, JPG, SVG, atau WebP, maks. 2 MB. Tanpa logo, nama event yang ditampilkan.</div>
      {!eventId && <div style={errorStyle}>Logo butuh koneksi ke server.</div>}
      {error && <div style={errorStyle}>{error}</div>}
    </div>
  );
};

// ------------------------------------------------------------------ Theme colors

const DEFAULT_PRIMARY = '#0f2f3d';
const DEFAULT_ACCENT = '#1f5c4a';

interface ThemeColorsProps {
  primary?: string;
  accent?: string;
  onChange: (patch: { theme_primary?: string; theme_accent?: string }) => void;
}

export const ThemeColors: React.FC<ThemeColorsProps> = ({ primary, accent, onChange }) => {
  const row = (label: string, value: string | undefined, fallback: string, key: 'theme_primary' | 'theme_accent', hint: string) => (
    <div style={{ flex: '1 1 200px' }}>
      <label style={labelStyle}>{label}</label>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <input
          type="color"
          value={value || fallback}
          onChange={(e) => onChange({ [key]: e.target.value })}
          style={{ width: '44px', height: '36px', border: '1px solid #e6e0cd', borderRadius: '8px', padding: '2px', background: '#fff', cursor: 'pointer' }}
        />
        <code style={{ fontSize: '12px', color: '#4a453a' }}>{value || `${fallback} (default)`}</code>
        {value && (
          <button type="button" style={{ ...smallBtn, padding: '4px 8px' }} onClick={() => onChange({ [key]: '' })}>
            Reset
          </button>
        )}
      </div>
      <div style={hintStyle}>{hint}</div>
    </div>
  );
  return (
    <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
      {row('Warna utama', primary, DEFAULT_PRIMARY, 'theme_primary', 'Judul, navbar, dan QR code.')}
      {row('Warna aksen', accent, DEFAULT_ACCENT, 'theme_accent', 'Tombol, badge, dan sorotan.')}
    </div>
  );
};

// ------------------------------------------------------------------ Texts

const TEXT_FIELDS: { key: EventTextKey; label: string; multiline?: boolean; hint?: string }[] = [
  { key: 'welcome_title', label: 'Judul sambutan (kiosk)' },
  { key: 'welcome_desc', label: 'Deskripsi sambutan (kiosk)', multiline: true },
  { key: 'form_title', label: 'Judul formulir (HP)' },
  { key: 'thankyou_title', label: 'Judul terima kasih', hint: 'Tulis {name} untuk menampilkan nama pengunjung.' },
  { key: 'thankyou_desc', label: 'Pesan terima kasih', multiline: true }
];

interface EventTextsEditorProps {
  settings: BoothSettings;
  onChange: (patch: Partial<BoothSettings>) => void;
}

/** Per-language welcome / form / thank-you copy plus footer texts. Empty fields use the default text. */
export const EventTextsEditor: React.FC<EventTextsEditorProps> = ({ settings, onChange }) => {
  const [lang, setLang] = useState<Language>('id');
  const texts = settings.texts || { id: {}, en: {} };

  const setText = (key: EventTextKey, value: string) => {
    const langTexts: EventTexts = { ...(texts[lang] || {}), [key]: value };
    onChange({ texts: { ...texts, [lang]: langTexts } });
  };

  const langBtn = (l: Language, label: string) => (
    <button
      type="button"
      onClick={() => setLang(l)}
      style={{
        ...smallBtn,
        backgroundColor: lang === l ? 'var(--sa-navy)' : '#ffffff',
        color: lang === l ? '#ffffff' : 'var(--sa-navy)'
      }}
    >
      {label}
    </button>
  );

  return (
    <>
      <div style={{ fontSize: '12px', color: '#6b6455', lineHeight: 1.5 }}>
        Kosongkan kolom untuk memakai teks bawaan (ditampilkan samar sebagai contoh).
      </div>
      <div style={{ display: 'flex', gap: '6px' }}>
        {langBtn('id', 'Bahasa Indonesia')}
        {langBtn('en', 'English')}
      </div>

      {TEXT_FIELDS.map((field) => {
        const value = texts[lang]?.[field.key] || '';
        const placeholder = getDefaultEventText(lang, field.key);
        return (
          <div key={field.key}>
            <label style={labelStyle}>{field.label}</label>
            {field.multiline ? (
              <textarea
                className="sa-input"
                rows={2}
                placeholder={placeholder}
                value={value}
                onChange={(e) => setText(field.key, e.target.value)}
                style={{ resize: 'vertical' }}
              />
            ) : (
              <input type="text" className="sa-input" placeholder={placeholder} value={value} onChange={(e) => setText(field.key, e.target.value)} />
            )}
            {field.hint && <div style={hintStyle}>{field.hint}</div>}
          </div>
        );
      })}

      <div style={{ borderTop: '1px solid #e6e0cd', paddingTop: '14px' }}>
        <label style={labelStyle}>Teks footer formulir HP</label>
        <input
          type="text"
          className="sa-input"
          placeholder="cth. nama brand atau penyelenggara"
          value={settings.footer_text || ''}
          onChange={(e) => onChange({ footer_text: e.target.value })}
        />
        <div style={hintStyle}>Tampil di bawah formulir HP, diikuti nama event dan venue.</div>
      </div>
      <div>
        <label style={labelStyle}>Teks "Powered by" di standee QR</label>
        <input
          type="text"
          className="sa-input"
          placeholder="cth. Powered by Nama Perusahaan"
          value={settings.powered_by_text || ''}
          onChange={(e) => onChange({ powered_by_text: e.target.value })}
        />
      </div>
    </>
  );
};
