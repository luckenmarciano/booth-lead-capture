import { BoothSettings, EventTextKey, Language } from '../types/lead';
import { DICT } from '../data/dictionary';

/** Dictionary fallback for each customizable text when the event leaves it empty. */
function defaultText(lang: Language, key: EventTextKey): string {
  const t = DICT[lang];
  switch (key) {
    case 'welcome_title':
      return t.heroWelcome;
    case 'welcome_desc':
      return t.heroDesc;
    case 'form_title':
      return t.formTitle;
    case 'thankyou_title':
      return lang === 'id' ? 'Terima Kasih, {name}!' : 'Thank You, {name}!';
    case 'thankyou_desc':
      return t.thankYouSubtitle;
  }
}

export function getDefaultEventText(lang: Language, key: EventTextKey): string {
  return defaultText(lang, key);
}

/** The event's own text for `key` in `lang`, or the generic default. `{name}` is replaced when given. */
export function getEventText(settings: BoothSettings, lang: Language, key: EventTextKey, vars?: { name?: string }): string {
  const custom = settings.texts?.[lang]?.[key]?.trim();
  let text = custom || defaultText(lang, key);
  if (vars?.name !== undefined) text = text.replace(/\{name\}/g, vars.name);
  return text;
}

// ------------------------------------------------------------------ Theme

const HEX_RE = /^#([0-9a-f]{6})$/i;

function mix(hex: string, target: [number, number, number], amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const out = rgb.map((c, i) => Math.round(c + (target[i] - c) * amount));
  return '#' + out.map((c) => c.toString(16).padStart(2, '0')).join('');
}

const WHITE: [number, number, number] = [255, 255, 255];
const BLACK: [number, number, number] = [0, 0, 0];

/** CSS variables (from index.css) that each theme color drives. */
function themeVars(primary?: string, accent?: string): Record<string, string | null> {
  const p = primary && HEX_RE.test(primary) ? primary : null;
  const a = accent && HEX_RE.test(accent) ? accent : null;
  return {
    '--sa-navy': p,
    '--sa-navy-dark': p && mix(p, BLACK, 0.3),
    '--sa-green-dark': a,
    '--sa-green-emerald': a && mix(a, WHITE, 0.18),
    '--sa-green-light': a && mix(a, WHITE, 0.88),
    '--sa-green-border': a && mix(a, WHITE, 0.72),
    '--sa-pine': a && mix(a, BLACK, 0.35)
  };
}

/** Applies the event's colors and title to the document. Empty colors fall back to the stylesheet defaults. */
export function applyEventBranding(settings: BoothSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const [name, value] of Object.entries(themeVars(settings.theme_primary, settings.theme_accent))) {
    if (value) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  }
  document.title = settings.company_name ? `${settings.company_name} | Buku Tamu` : 'Buku Tamu Digital';
}
