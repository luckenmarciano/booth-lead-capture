export type Language = 'id' | 'en';

export interface Lead {
  id: string;
  full_name: string;
  company: string;
  city?: string;
  job_title?: string;
  whatsapp: string;
  email?: string;
  interests: string[];
  follow_up_pref?: string;
  notes?: string;
  signature_url?: string;
  source: 'kiosk_tablet' | 'mobile_qr' | 'manual_admin';
  booth_id: string;
  event_id?: string;
  sync_status: 'synced' | 'pending' | 'failed';
  created_at: string;
  updated_at: string;
}

export interface EventTexts {
  welcome_title?: string;
  welcome_desc?: string;
  form_title?: string;
  thankyou_title?: string; // may contain {name}
  thankyou_desc?: string;
}

export type EventTextKey = keyof EventTexts;

/**
 * Global settings merged with the active (or QR-selected) event.
 * `company_name` is the event name.
 */
export interface BoothSettings {
  event_id?: string;
  booth_id: string;
  company_name: string;
  tagline: string;
  kiosk_venue?: string;
  date_range?: string;
  video_url: string;
  video_source?: 'url' | 'local' | 'server'; // 'url' = YouTube/online link, 'local' = file from device, 'server' = file hosted on the VPS
  video_local_blob_key?: string;   // key referencing the Blob stored in IndexedDB video_blobs store
  video_server_url?: string;          // relative path served by the backend, e.g. '/settings/uploads/<uuid>.mp4'
  video_server_original_name?: string; // original filename shown in the admin UI
  video_server_size?: number;          // file size in bytes, shown in the admin UI
  video_enabled: boolean;
  video_sound_enabled?: boolean;
  idle_timeout_sec: number;
  default_interests: string[];
  gsheets_webhook_url: string;
  gsheets_sync_enabled: boolean;
  vcard_phone: string;
  vcard_email: string;
  vcard_website: string;
  vcard_catalog_url: string;
  api_base_url?: string;
  /** Only ever sent *to* the server (to change the PIN); the server never returns it. */
  admin_pin?: string;
  /** Set by the server: whether an admin PIN is configured. */
  admin_pin_configured?: boolean;
  logo_urls?: string[];
  texts?: { id: EventTexts; en: EventTexts };
  footer_text?: string;
  powered_by_text?: string;
  theme_primary?: string;
  theme_accent?: string;
}

/** One event as stored on the server (GET /api/booth-events). */
export interface EventConfig {
  id: string;
  name: string;
  booth_id: string;
  tagline: string;
  kiosk_venue?: string;
  date_range?: string;
  default_interests: string[];
  logo_urls: string[];
  texts: { id: EventTexts; en: EventTexts };
  footer_text?: string;
  powered_by_text?: string;
  theme_primary?: string;
  theme_accent?: string;
  created_at: string;
  updated_at: string;
  lead_count?: number;
  is_active?: boolean;
}

export interface LeadStats {
  event_id?: string;
  total: number;
  today: number;
  pendingCount?: number;
  sourceBreakdown: {
    kiosk_tablet: number;
    mobile_qr: number;
    manual_admin: number;
  };
  interestCounts: Record<string, number>;
  hourlyTraffic: Record<string, number>;
}

export type AppMode = 'kiosk' | 'mobile' | 'admin' | 'standee' | 'launcher';

export interface SyncStatusState {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}
