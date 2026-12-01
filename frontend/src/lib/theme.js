// Light / dark theme. Light is the default; the choice is remembered in this
// browser and applied to <html class="dark"> (index.html applies it before the
// first paint, so a dark page never flashes white on reload).
import { useSyncExternalStore } from 'react';

export const THEME_KEY = 'crm-theme';
const THEME_EVENT = 'crm:theme';

function storedTheme() {
  try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; }
  catch { return 'light'; }
}

function apply(theme) {
  const html = document.documentElement;
  // switch every colour at once instead of letting each transition-colors element fade separately
  html.classList.add('theme-switching');
  html.classList.toggle('dark', theme === 'dark');
  requestAnimationFrame(() => requestAnimationFrame(() => html.classList.remove('theme-switching')));
}

export function getTheme() {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function setTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  apply(next);
  try { localStorage.setItem(THEME_KEY, next); } catch { /* private mode: still switches for this visit */ }
  window.dispatchEvent(new Event(THEME_EVENT));
}

export function toggleTheme() {
  setTheme(getTheme() === 'dark' ? 'light' : 'dark');
}

// in case the inline script in index.html did not run
export function applyStoredTheme() {
  document.documentElement.classList.toggle('dark', storedTheme() === 'dark');
}

function subscribe(onChange) {
  // another tab switched the theme: follow it here too
  const onStorage = (e) => {
    if (e.key !== THEME_KEY) return;
    apply(e.newValue === 'dark' ? 'dark' : 'light');
    onChange();
  };
  window.addEventListener(THEME_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(THEME_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

export function useTheme() {
  return useSyncExternalStore(subscribe, getTheme, () => 'light');
}
