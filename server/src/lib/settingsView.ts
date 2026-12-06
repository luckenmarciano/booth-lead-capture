import type { BoothSettings } from '../db.js';

/**
 * Settings without the admin PIN. Used for HTTP responses: the PIN itself never
 * leaves the server, clients only learn whether one is configured.
 */
export function withoutPin(settings: BoothSettings) {
  const { admin_pin, ...rest } = settings;
  return { ...rest, admin_pin_configured: Boolean(admin_pin) };
}

/**
 * Settings safe to send to every connected client (kiosks, visitor phones) over
 * the SSE stream: no admin PIN and no Google Sheets webhook URL.
 */
export function publicSettings(settings: BoothSettings) {
  const { gsheets_webhook_url, ...rest } = withoutPin(settings);
  return rest;
}
