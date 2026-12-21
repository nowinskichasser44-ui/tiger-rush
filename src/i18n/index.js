// Tiny i18n layer. English is the default and the fallback for any missing key.
// Usage: t('ui.play'), t('banner.lap', { n: 2, t: 3 }), trackText('quad', 'name'), cpTitle('quad', 0)
import en from './en.js';
import zhHans from './zh-Hans.js';
import zhHant from './zh-Hant.js';
import es from './es.js';
import fr from './fr.js';
import de from './de.js';
import ja from './ja.js';
import ko from './ko.js';

export const STR = { en, 'zh-Hans': zhHans, 'zh-Hant': zhHant, es, fr, de, ja, ko };
export const LANGS = Object.keys(STR);

const STORAGE_KEY = 'tiger_rush_lang';
const listeners = new Set();
let lang = 'en';

/** Only an explicit choice is remembered; first launch is always English (product decision). */
function initialLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && STR[saved]) return saved;
  } catch {
    /* private mode */
  }
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('lang') : null;
  if (q && STR[q]) return q;
  return 'en';
}

lang = initialLang();

export function getLang() {
  return lang;
}

export function setLang(next) {
  if (!STR[next] || next === lang) return;
  lang = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* ignore */
  }
  applyDom();
  for (const fn of listeners) fn(lang);
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function fill(s, vars) {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
}

export function t(key, vars) {
  const s = STR[lang][key] ?? en[key] ?? key;
  return fill(s, vars);
}

export function trackText(id, field) {
  return STR[lang].tracks?.[id]?.[field] ?? en.tracks?.[id]?.[field] ?? '';
}

export function cpTitle(id, idx) {
  return STR[lang].tracks?.[id]?.cp?.[idx] ?? en.tracks?.[id]?.cp?.[idx] ?? `#${idx + 1}`;
}

const HTML_LANG = { en: 'en', 'zh-Hans': 'zh-Hans', 'zh-Hant': 'zh-Hant', es: 'es', fr: 'fr', de: 'de', ja: 'ja', ko: 'ko' };

/**
 * Re-translate every element that carries data-i18n (textContent),
 * data-i18n-title (title attribute) or data-i18n-aria (aria-label).
 */
export function applyDom(root = document) {
  document.documentElement.lang = HTML_LANG[lang] || 'en';
  document.documentElement.dataset.lang = lang;
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nAria));
  });
}
