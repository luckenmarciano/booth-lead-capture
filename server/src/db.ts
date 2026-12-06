import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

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
  sync_status: 'synced' | 'pending';
  created_at: string;
  updated_at: string;
}

export interface EventTexts {
  welcome_title?: string;
  welcome_desc?: string;
  form_title?: string;
  thankyou_title?: string;
  thankyou_desc?: string;
}

/** Everything that belongs to one event: branding, copy, interests, video, vCard. */
export interface EventConfig {
  id: string;
  name: string;
  booth_id: string;
  tagline: string;
  kiosk_venue?: string;
  date_range?: string;
  video_url: string;
  video_source?: 'url' | 'local' | 'server';
  video_local_blob_key?: string;
  video_server_url?: string;
  video_server_filename?: string;
  video_server_original_name?: string;
  video_server_size?: number;
  video_enabled: boolean;
  video_sound_enabled?: boolean;
  default_interests: string[];
  vcard_phone: string;
  vcard_email: string;
  vcard_website: string;
  vcard_catalog_url: string;
  /** Up to 2 logos. Uploaded ones start with /booth-events/logos/ (served by the API). */
  logo_urls: string[];
  texts: { id: EventTexts; en: EventTexts };
  footer_text?: string;
  powered_by_text?: string;
  theme_primary?: string;
  theme_accent?: string;
  created_at: string;
  updated_at: string;
}

/** Settings shared by every event. */
export interface GlobalSettings {
  admin_pin: string;
  gsheets_webhook_url: string;
  gsheets_sync_enabled: boolean;
  idle_timeout_sec: number;
  active_event_id: string;
}

/**
 * The merged view the clients have always used: global settings plus the
 * fields of one event. `company_name` is the event name (kept for compatibility).
 */
export type BoothSettings = GlobalSettings &
  Omit<EventConfig, 'id' | 'name' | 'created_at' | 'updated_at'> & {
    event_id: string;
    company_name: string;
  };

export interface SyncLog {
  id: string;
  timestamp: string;
  count: number;
  source: string;
  status: 'success' | 'failed' | 'partial';
  message: string;
}

export const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
const LEADS_FILE = path.join(DATA_DIR, 'leads.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const LEGACY_SETTINGS_BACKUP = path.join(DATA_DIR, 'settings.legacy.json');
const EVENTS_FILE = path.join(DATA_DIR, 'events.json');
const LOGS_FILE = path.join(DATA_DIR, 'sync_logs.json');

const GLOBAL_KEYS: (keyof GlobalSettings)[] = [
  'admin_pin',
  'gsheets_webhook_url',
  'gsheets_sync_enabled',
  'idle_timeout_sec',
  'active_event_id'
];

const DEFAULT_GLOBAL: GlobalSettings = {
  admin_pin: '1234',
  gsheets_webhook_url: '',
  gsheets_sync_enabled: false,
  idle_timeout_sec: 60,
  active_event_id: ''
};

export function newEventId(): string {
  return 'evt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
}

export function createDefaultEvent(overrides: Partial<EventConfig> = {}): EventConfig {
  const now = new Date().toISOString();
  return {
    id: newEventId(),
    name: 'Nama Event Anda',
    booth_id: 'BOOTH-01',
    tagline: 'Terima kasih telah mengunjungi booth kami',
    kiosk_venue: '',
    date_range: '',
    video_url: '',
    video_source: 'url',
    video_enabled: false,
    video_sound_enabled: false,
    default_interests: ['Produk', 'Layanan', 'Kemitraan', 'Informasi Umum'],
    vcard_phone: '',
    vcard_email: '',
    vcard_website: '',
    vcard_catalog_url: '',
    logo_urls: [],
    texts: { id: {}, en: {} },
    footer_text: '',
    powered_by_text: '',
    theme_primary: '',
    theme_accent: '',
    created_at: now,
    updated_at: now,
    ...overrides
  };
}

const EVENT_FIELD_KEYS = Object.keys(createDefaultEvent()).filter(
  (k) => !['id', 'name', 'created_at', 'updated_at'].includes(k)
) as (keyof EventConfig)[];

/** Builds the first event from a pre-multi-event settings.json (the SpillAsia install). */
function eventFromLegacySettings(legacy: Record<string, any>): EventConfig {
  const base = createDefaultEvent();
  const picked: Partial<EventConfig> = {};
  for (const key of EVENT_FIELD_KEYS) {
    if (legacy[key] !== undefined) (picked as any)[key] = legacy[key];
  }
  return {
    ...base,
    ...picked,
    name: legacy.company_name || base.name,
    // These were hardcoded in the UI before events existed; keep the live event looking the same.
    logo_urls: ['/osct-logo.png', '/sli-logo.png'],
    footer_text: 'OSCT - SLICKBAR',
    powered_by_text: 'Powered by SpillAsia Digital Booth',
    texts: { id: {}, en: {} }
  };
}

function readJson<T>(file: string): T | null {
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf-8')) as T;
}

class Database {
  private leads: Lead[] = [];
  private events: EventConfig[] = [];
  private global: GlobalSettings = { ...DEFAULT_GLOBAL };
  private logs: SyncLog[] = [];

  constructor() {
    this.init();
  }

  private init() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }

      this.leads = readJson<Lead[]>(LEADS_FILE) ?? [];
      this.logs = readJson<SyncLog[]>(LOGS_FILE) ?? [];

      const rawSettings = readJson<Record<string, any>>(SETTINGS_FILE);
      const storedEvents = readJson<EventConfig[]>(EVENTS_FILE);

      if (storedEvents && storedEvents.length > 0) {
        this.events = storedEvents.map((e) => ({ ...createDefaultEvent(), ...e, texts: { id: e.texts?.id ?? {}, en: e.texts?.en ?? {} } }));
      } else if (rawSettings) {
        // Migration from the single-event layout: keep a backup of the old file.
        fs.writeFileSync(LEGACY_SETTINGS_BACKUP, JSON.stringify(rawSettings, null, 2), 'utf-8');
        this.events = [eventFromLegacySettings(rawSettings)];
        console.log(`[DB] Migrated legacy settings into event "${this.events[0].name}"`);
      } else {
        this.events = [createDefaultEvent()];
      }

      for (const key of GLOBAL_KEYS) {
        if (rawSettings && rawSettings[key] !== undefined) (this.global as any)[key] = rawSettings[key];
      }
      if (!this.events.some((e) => e.id === this.global.active_event_id)) {
        this.global.active_event_id = this.events[0].id;
      }

      // Leads saved before events existed (or by old offline clients) belong to the active event.
      let assigned = 0;
      for (const lead of this.leads) {
        if (!lead.event_id) {
          lead.event_id = this.global.active_event_id;
          assigned++;
        }
      }

      this.saveEvents();
      this.saveGlobal();
      if (assigned > 0 || !fs.existsSync(LEADS_FILE)) this.saveLeads();
      if (!fs.existsSync(LOGS_FILE)) this.saveLogs();

      console.log(`[DB] Loaded ${this.events.length} event(s) and ${this.leads.length} leads.`);
    } catch (err) {
      console.error('[DB] Failed to initialize DB:', err);
    }
  }

  private saveLeads() {
    try {
      fs.writeFileSync(LEADS_FILE, JSON.stringify(this.leads, null, 2), 'utf-8');
    } catch (err) {
      console.error('[DB] Error saving leads:', err);
    }
  }

  private saveEvents() {
    try {
      fs.writeFileSync(EVENTS_FILE, JSON.stringify(this.events, null, 2), 'utf-8');
    } catch (err) {
      console.error('[DB] Error saving events:', err);
    }
  }

  private saveGlobal() {
    try {
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(this.global, null, 2), 'utf-8');
    } catch (err) {
      console.error('[DB] Error saving settings:', err);
    }
  }

  private saveLogs() {
    try {
      fs.writeFileSync(LOGS_FILE, JSON.stringify(this.logs.slice(-200), null, 2), 'utf-8');
    } catch (err) {
      console.error('[DB] Error saving logs:', err);
    }
  }

  // ---------------------------------------------------------------- Events
  public getActiveEventId(): string {
    return this.global.active_event_id;
  }

  public listEvents(): (EventConfig & { lead_count: number; is_active: boolean })[] {
    return this.events.map((e) => ({
      ...e,
      lead_count: this.leads.filter((l) => l.event_id === e.id).length,
      is_active: e.id === this.global.active_event_id
    }));
  }

  public getEvent(id: string): EventConfig | undefined {
    const e = this.events.find((ev) => ev.id === id);
    return e ? { ...e } : undefined;
  }

  public createEvent(data: Partial<EventConfig>, duplicateFromId?: string): EventConfig {
    const source = duplicateFromId ? this.events.find((e) => e.id === duplicateFromId) : undefined;
    const copied: Partial<EventConfig> = source
      ? {
          ...source,
          // Uploaded server video belongs to the source event's file; don't share it.
          video_source: source.video_source === 'server' ? 'url' : source.video_source,
          video_server_url: undefined,
          video_server_filename: undefined,
          video_server_original_name: undefined,
          video_server_size: undefined,
          logo_urls: [...source.logo_urls],
          texts: JSON.parse(JSON.stringify(source.texts)),
          default_interests: [...source.default_interests]
        }
      : {};
    const now = new Date().toISOString();
    const event = createDefaultEvent({
      ...copied,
      ...data,
      id: newEventId(),
      created_at: now,
      updated_at: now
    });
    this.events.push(event);
    this.saveEvents();
    return { ...event };
  }

  public updateEvent(id: string, patch: Partial<EventConfig>): EventConfig | undefined {
    const idx = this.events.findIndex((e) => e.id === id);
    if (idx < 0) return undefined;
    const { id: _ignored, created_at: _c, ...rest } = patch as any;
    this.events[idx] = { ...this.events[idx], ...rest, updated_at: new Date().toISOString() };
    this.saveEvents();
    return { ...this.events[idx] };
  }

  /** Removes the event and its leads. The caller must refuse to delete the active event. */
  public deleteEvent(id: string): EventConfig | undefined {
    const idx = this.events.findIndex((e) => e.id === id);
    if (idx < 0) return undefined;
    const [removed] = this.events.splice(idx, 1);
    const before = this.leads.length;
    this.leads = this.leads.filter((l) => l.event_id !== id);
    if (this.leads.length !== before) this.saveLeads();
    this.saveEvents();
    return removed;
  }

  public setActiveEvent(id: string): boolean {
    if (!this.events.some((e) => e.id === id)) return false;
    this.global.active_event_id = id;
    this.saveGlobal();
    return true;
  }

  // ---------------------------------------------------------------- Leads
  /** event_id: undefined = active event, 'all' = every event. */
  private scopedLeads(eventId?: string): Lead[] {
    if (eventId === 'all') return [...this.leads];
    const target = eventId || this.global.active_event_id;
    return this.leads.filter((l) => l.event_id === target);
  }

  public getLeads(filters?: { search?: string; interest?: string; source?: string; date?: string; event_id?: string }): Lead[] {
    let result = this.scopedLeads(filters?.event_id);

    if (filters?.search) {
      const q = filters.search.toLowerCase();
      result = result.filter(
        (l) =>
          l.full_name.toLowerCase().includes(q) ||
          l.company.toLowerCase().includes(q) ||
          (l.city && l.city.toLowerCase().includes(q)) ||
          l.whatsapp.includes(q) ||
          (l.email && l.email.toLowerCase().includes(q))
      );
    }

    if (filters?.interest && filters.interest !== 'all') {
      result = result.filter((l) => l.interests?.includes(filters.interest!));
    }

    if (filters?.source && filters.source !== 'all') {
      result = result.filter((l) => l.source === filters.source);
    }

    if (filters?.date) {
      result = result.filter((l) => l.created_at.startsWith(filters.date!));
    }

    return result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public getLeadById(id: string): Lead | undefined {
    return this.leads.find((l) => l.id === id);
  }

  private resolveEventId(eventId?: string): string {
    return eventId && this.events.some((e) => e.id === eventId) ? eventId : this.global.active_event_id;
  }

  public addLead(leadData: Omit<Lead, 'created_at' | 'updated_at'>): Lead {
    const now = new Date().toISOString();
    const existingIndex = this.leads.findIndex((l) => l.id === leadData.id);

    const fullLead: Lead = {
      ...leadData,
      event_id: this.resolveEventId(leadData.event_id),
      city: leadData.city || '',
      created_at: existingIndex >= 0 ? this.leads[existingIndex].created_at : now,
      updated_at: now
    };

    if (existingIndex >= 0) {
      this.leads[existingIndex] = fullLead;
    } else {
      this.leads.unshift(fullLead);
    }

    this.saveLeads();
    return fullLead;
  }

  public batchUpsertLeads(leadsList: Lead[]): { inserted: number; updated: number } {
    let inserted = 0;
    let updated = 0;

    for (const lead of leadsList) {
      const existingIdx = this.leads.findIndex((l) => l.id === lead.id);
      const now = new Date().toISOString();
      const item: Lead = {
        ...lead,
        event_id: this.resolveEventId(lead.event_id),
        city: lead.city || '',
        sync_status: 'synced',
        created_at: lead.created_at || now,
        updated_at: now
      };

      if (existingIdx >= 0) {
        this.leads[existingIdx] = item;
        updated++;
      } else {
        this.leads.unshift(item);
        inserted++;
      }
    }

    this.saveLeads();
    return { inserted, updated };
  }

  public deleteLead(id: string): boolean {
    const idx = this.leads.findIndex((l) => l.id === id);
    if (idx >= 0) {
      this.leads.splice(idx, 1);
      this.saveLeads();
      return true;
    }
    return false;
  }

  public clearAllLeads(): void {
    this.leads = [];
    this.saveLeads();
  }

  // ---------------------------------------------------------------- Stats
  public getStats(eventId?: string) {
    const leads = this.scopedLeads(eventId);
    const total = leads.length;
    const todayStr = new Date().toISOString().split('T')[0];
    const todayLeads = leads.filter((l) => l.created_at.startsWith(todayStr));

    const sourceBreakdown = {
      kiosk_tablet: leads.filter((l) => l.source === 'kiosk_tablet').length,
      mobile_qr: leads.filter((l) => l.source === 'mobile_qr').length,
      manual_admin: leads.filter((l) => l.source === 'manual_admin').length
    };

    const interestCounts: Record<string, number> = {};
    leads.forEach((l) => {
      if (l.interests && Array.isArray(l.interests)) {
        l.interests.forEach((interest) => {
          interestCounts[interest] = (interestCounts[interest] || 0) + 1;
        });
      }
    });

    const hourlyTraffic: Record<string, number> = {};
    todayLeads.forEach((l) => {
      const hour = new Date(l.created_at).getHours();
      const hourKey = `${hour.toString().padStart(2, '0')}:00`;
      hourlyTraffic[hourKey] = (hourlyTraffic[hourKey] || 0) + 1;
    });

    return {
      event_id: eventId || this.global.active_event_id,
      total,
      today: todayLeads.length,
      sourceBreakdown,
      interestCounts,
      hourlyTraffic
    };
  }

  // ---------------------------------------------------------------- Settings (merged view)
  public mergeSettings(event: EventConfig): BoothSettings {
    const { id, name, created_at: _c, updated_at: _u, ...eventFields } = event;
    return { ...this.global, ...eventFields, event_id: id, company_name: name };
  }

  /** Global settings merged with the active event, the shape every client expects. */
  public getSettings(): BoothSettings {
    const active = this.events.find((e) => e.id === this.global.active_event_id) ?? this.events[0];
    return this.mergeSettings(active);
  }

  /** Splits a merged-settings patch: event fields go to the active event, the rest to global settings. */
  public updateSettings(newSettings: Partial<BoothSettings> & Record<string, any>): BoothSettings {
    const eventPatch: Partial<EventConfig> = {};
    let globalChanged = false;

    for (const [key, value] of Object.entries(newSettings)) {
      if (key === 'active_event_id' || key === 'event_id') continue; // use setActiveEvent
      if ((GLOBAL_KEYS as string[]).includes(key)) {
        (this.global as any)[key] = value;
        globalChanged = true;
      } else if (key === 'company_name') {
        eventPatch.name = value;
      } else if ((EVENT_FIELD_KEYS as string[]).includes(key)) {
        (eventPatch as any)[key] = value;
      }
    }

    if (globalChanged) this.saveGlobal();
    if (Object.keys(eventPatch).length > 0) this.updateEvent(this.global.active_event_id, eventPatch);
    return this.getSettings();
  }

  // ---------------------------------------------------------------- Logs
  public addLog(source: string, count: number, status: 'success' | 'failed' | 'partial', message: string): void {
    const log: SyncLog = {
      id: 'log_' + Date.now(),
      timestamp: new Date().toISOString(),
      source,
      count,
      status,
      message
    };
    this.logs.unshift(log);
    this.saveLogs();
  }

  public getLogs(limit = 50): SyncLog[] {
    return this.logs.slice(0, limit);
  }
}

export const db = new Database();
