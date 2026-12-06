import { Lead, BoothSettings, LeadStats, EventConfig } from '../types/lead';

let customApiBaseUrl: string | null = null;

export function setApiBaseUrl(url: string) {
  customApiBaseUrl = url ? url.replace(/\/+$/, '') : null;
}

export function getApiBaseUrl(): string {
  if (customApiBaseUrl) return customApiBaseUrl;
  const saved = localStorage.getItem('api_base_url');
  if (saved) return saved.replace(/\/+$/, '');
  return '/api';
}

export async function fetchLeads(filters?: { search?: string; interest?: string; source?: string; event_id?: string }): Promise<{ success: boolean; data: Lead[] }> {
  const base = getApiBaseUrl();
  const params = new URLSearchParams();
  if (filters?.event_id) params.append('event_id', filters.event_id);
  if (filters?.search) params.append('search', filters.search);
  if (filters?.interest) params.append('interest', filters.interest);
  if (filters?.source) params.append('source', filters.source);

  const res = await fetch(`${base}/leads?${params.toString()}`, {
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) throw new Error(`HTTP error ${res.status}`);
  return res.json();
}

export async function fetchStats(eventId?: string): Promise<{ success: boolean; data: LeadStats }> {
  const base = getApiBaseUrl();
  const query = eventId ? `?event_id=${encodeURIComponent(eventId)}` : '';
  const res = await fetch(`${base}/leads/stats${query}`, {
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) throw new Error(`HTTP error ${res.status}`);
  return res.json();
}

export async function createLeadApi(lead: Partial<Lead>): Promise<{ success: boolean; data: Lead }> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/leads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(lead),
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `HTTP error ${res.status}`);
  }
  return res.json();
}

export async function batchSyncLeadsApi(leads: Lead[]): Promise<{ success: boolean; inserted: number; updated: number }> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/leads/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ leads }),
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `HTTP error ${res.status}`);
  }
  return res.json();
}

export async function deleteLeadApi(id: string): Promise<{ success: boolean }> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/leads/${id}`, {
    method: 'DELETE',
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) throw new Error(`HTTP error ${res.status}`);
  return res.json();
}

export async function fetchSettingsApi(): Promise<{ success: boolean; data: BoothSettings }> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/settings`, {
    signal: AbortSignal.timeout(5000)
  });
  if (!res.ok) throw new Error(`HTTP error ${res.status}`);
  return res.json();
}

export async function updateSettingsApi(settings: Partial<BoothSettings>, providedPin?: string): Promise<{ success: boolean; data: BoothSettings }> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...settings, provided_pin: providedPin }),
    signal: AbortSignal.timeout(6000)
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    // status lets callers tell a rejected PIN (401) apart from being offline.
    const err = new Error(data.error || `HTTP error ${res.status}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export async function uploadServerVideoApi(file: File, providedPin?: string): Promise<{ success: boolean; data: BoothSettings }> {
  const base = getApiBaseUrl();
  const formData = new FormData();
  formData.append('video', file);
  formData.append('provided_pin', providedPin || '');

  const res = await fetch(`${base}/settings/video`, {
    method: 'POST',
    body: formData
    // No explicit Content-Type — the browser sets multipart/form-data with
    // the correct boundary. No short timeout either: a large video upload
    // over venue WiFi can legitimately take minutes.
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `HTTP error ${res.status}`);
  }
  return res.json();
}

export async function deleteServerVideoApi(providedPin?: string): Promise<{ success: boolean; data: BoothSettings }> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/settings/video`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provided_pin: providedPin }),
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `HTTP error ${res.status}`);
  }
  return res.json();
}

/**
 * The public URL visitors open from the QR code.
 *
 * Inside the Android app the page origin is https://localhost, which is useless on a
 * visitor's phone, so the configured server URL (set in the launcher) wins when it is
 * absolute. The explicit "/" path keeps strict QR readers recognising it as a link.
 */
export function getVisitorFormUrl(eventId?: string): string {
  const api = getApiBaseUrl();
  const base = /^https?:\/\//i.test(api)
    ? api.replace(/\/api\/?$/i, '')
    : typeof window !== 'undefined'
    ? window.location.origin
    : '';
  const params = new URLSearchParams({ mode: 'mobile' });
  if (eventId) params.set('event', eventId);
  return `${base.replace(/\/+$/, '')}/?${params.toString()}`;
}

/** QR foreground color: the event's primary color unless it is too light to scan reliably. */
export function qrDarkColor(primary?: string): string {
  const fallback = '#0f2f3d';
  if (!primary || !/^#[0-9a-f]{6}$/i.test(primary)) return fallback;
  const n = parseInt(primary.slice(1), 16);
  const luminance = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return luminance > 0.45 ? fallback : primary;
}

/** True when the QR would point at this device rather than a server phones can reach. */
export function isLocalOnlyUrl(url: string): boolean {
  return !/^https?:\/\//i.test(url) || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\//i.test(url);
}

export function resolveServerVideoUrl(relativePath?: string): string {
  if (!relativePath) return '';
  return `${getApiBaseUrl()}${relativePath}`;
}

/**
 * Logo URLs are either uploaded files served by the API ("/booth-events/logos/..."),
 * absolute URLs, or files bundled with the client (e.g. "/osct-logo.png").
 */
export function resolveLogoUrl(url: string): string {
  if (url.startsWith('/booth-events/')) return `${getApiBaseUrl()}${url}`;
  return url;
}

// ------------------------------------------------------------------ Events

async function eventsRequest<T>(path: string, init: RequestInit = {}, timeoutMs = 8000): Promise<T> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/booth-events${path}`, { signal: AbortSignal.timeout(timeoutMs), ...init });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `HTTP error ${res.status}`) as Error & { status?: number; leadCount?: number };
    err.status = res.status;
    err.leadCount = data.lead_count;
    throw err;
  }
  return data as T;
}

function jsonInit(method: string, body: Record<string, unknown>): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export async function fetchEventsApi(): Promise<{ success: boolean; data: EventConfig[]; active_event_id: string }> {
  return eventsRequest('');
}

export async function fetchEventPublicSettingsApi(eventId: string): Promise<{ success: boolean; data: BoothSettings }> {
  return eventsRequest(`/${encodeURIComponent(eventId)}/public`, {}, 5000);
}

export async function createEventApi(
  fields: { name: string; duplicate_from?: string; activate?: boolean },
  providedPin?: string
): Promise<{ success: boolean; data: EventConfig }> {
  return eventsRequest('', jsonInit('POST', { ...fields, provided_pin: providedPin }));
}

export async function updateEventApi(id: string, patch: Partial<EventConfig>, providedPin?: string): Promise<{ success: boolean; data: EventConfig }> {
  return eventsRequest(`/${encodeURIComponent(id)}`, jsonInit('PUT', { ...patch, provided_pin: providedPin }));
}

export async function activateEventApi(id: string, providedPin?: string): Promise<{ success: boolean; data: BoothSettings }> {
  return eventsRequest(`/${encodeURIComponent(id)}/activate`, jsonInit('POST', { provided_pin: providedPin }));
}

export async function deleteEventApi(id: string, force: boolean, providedPin?: string): Promise<{ success: boolean }> {
  return eventsRequest(`/${encodeURIComponent(id)}`, jsonInit('DELETE', { force, provided_pin: providedPin }));
}

export async function uploadEventLogoApi(id: string, file: File, providedPin?: string): Promise<{ success: boolean; data: EventConfig }> {
  const formData = new FormData();
  formData.append('provided_pin', providedPin || '');
  formData.append('logo', file);
  return eventsRequest(`/${encodeURIComponent(id)}/logo`, { method: 'POST', body: formData }, 30000);
}

export async function deleteEventLogoApi(id: string, index: number, providedPin?: string): Promise<{ success: boolean; data: EventConfig }> {
  return eventsRequest(`/${encodeURIComponent(id)}/logo/${index}`, jsonInit('DELETE', { provided_pin: providedPin }));
}

export async function verifyAdminPinApi(pin: string): Promise<boolean> {
  try {
    const base = getApiBaseUrl();
    const res = await fetch(`${base}/settings/verify-pin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
      signal: AbortSignal.timeout(5000)
    });
    return res.ok;
  } catch {
    // If backend is offline, check the PIN last verified online on this device
    // (saved by setAdminPin), falling back to the factory default.
    const raw = localStorage.getItem('admin_pin') || '1234';
    return raw === pin;
  }
}

export async function testGoogleSheetsApi(webhookUrl: string): Promise<{ success: boolean; message: string }> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/integrations/sheets/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ webhook_url: webhookUrl }),
    signal: AbortSignal.timeout(10000)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gagal terhubung ke Google Sheets Webhook');
  return data;
}

export async function getGoogleSheetsTemplateApi(): Promise<string> {
  try {
    const base = getApiBaseUrl();
    const res = await fetch(`${base}/integrations/sheets/template`);
    const data = await res.json();
    return data.template;
  } catch {
    return '// Google Apps Script Webhook Template\nfunction doPost(e) { /* ... */ }';
  }
}
