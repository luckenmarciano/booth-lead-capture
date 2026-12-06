import { BoothSettings } from '../types/lead';

/** Neutral fallback shown until the server's settings (global + active event) arrive. */
export const DEFAULT_SETTINGS: BoothSettings = {
  booth_id: 'BOOTH-01',
  company_name: 'Nama Event Anda',
  tagline: 'Terima kasih telah mengunjungi booth kami',
  kiosk_venue: '',
  date_range: '',
  video_url: '',
  video_enabled: false,
  video_sound_enabled: false,
  idle_timeout_sec: 60,
  default_interests: ['Produk', 'Layanan', 'Kemitraan', 'Informasi Umum'],
  gsheets_webhook_url: '',
  gsheets_sync_enabled: false,
  vcard_phone: '',
  vcard_email: '',
  vcard_website: '',
  vcard_catalog_url: '',
  admin_pin: '1234',
  api_base_url: '/api',
  logo_urls: [],
  texts: { id: {}, en: {} },
  footer_text: '',
  powered_by_text: '',
  theme_primary: '',
  theme_accent: ''
};
