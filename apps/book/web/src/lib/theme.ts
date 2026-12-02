import { safeStorage } from './safeStorage';

export type ThemePref = 'light' | 'dark' | 'system';
const KEY = 'uxs.theme';

export function getThemePref(): ThemePref {
  const v = safeStorage.get(KEY);
  return v === 'light' || v === 'dark' ? v : 'system';
}

export function applyTheme(pref: ThemePref): void {
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  safeStorage.set(KEY, pref);
}
