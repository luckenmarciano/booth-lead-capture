import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { DATA_DIR } from '../db.js';

export const LOGOS_DIR = path.join(DATA_DIR, 'logos');
/** Public path prefix (relative to the API base) under which uploaded logos are served. */
export const LOGO_URL_PREFIX = '/booth-events/logos/';

if (!fs.existsSync(LOGOS_DIR)) {
  fs.mkdirSync(LOGOS_DIR, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.svg', '.webp']);
const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2MB

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, LOGOS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${crypto.randomUUID()}${ext}`);
  }
});

export const logoUpload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!file.mimetype.startsWith('image/') || !ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error('INVALID_FILE_TYPE'));
      return;
    }
    cb(null, true);
  }
});

/** Deletes an uploaded logo file. URLs that are not uploaded logos (e.g. bundled /osct-logo.png) are ignored. */
export function deleteLogoByUrl(url?: string): void {
  if (!url || !url.startsWith(LOGO_URL_PREFIX)) return;
  const filename = path.basename(url);
  try {
    const filePath = path.join(LOGOS_DIR, filename);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (err) {
    console.warn('[LogoStorage] Failed to delete logo file:', filename, err);
  }
}
