import { normalizeHex } from './color';

export const DEFAULT_THEME_COLOR = '#11100f';

const REFRESH_DELAYS_MS = [80, 560];
const ALPHA_HEX = /^#?([0-9a-f]{6})[0-9a-f]{2}$/i;

export function concreteThemeColor(color: string, fallback = DEFAULT_THEME_COLOR): string {
  const opaque = color.trim().match(ALPHA_HEX)?.[1] ?? color;
  return normalizeHex(opaque, normalizeHex(fallback, DEFAULT_THEME_COLOR));
}

function replaceMeta(name: string, content: string) {
  for (const stale of document.querySelectorAll(`meta[name="${name}"]`)) stale.remove();
  const meta = document.createElement('meta');
  meta.setAttribute('name', name);
  meta.setAttribute('content', content);
  document.head.append(meta);
}

export function syncThemeColor(color: string, isDark: boolean): string {
  const hex = concreteThemeColor(color);
  const { documentElement: root, body } = document;
  root.style.colorScheme = isDark ? 'dark' : 'light';
  root.style.setProperty('--bg', hex);
  for (const surface of [root, body]) {
    surface.style.transition = 'none';
    surface.style.backgroundColor = hex;
  }
  replaceMeta('theme-color', hex);
  replaceMeta('apple-mobile-web-app-status-bar-style', isDark ? 'black-translucent' : 'default');
  void document.defaultView?.getComputedStyle(root).backgroundColor;
  return hex;
}

export function scheduleThemeColorRefresh(color: string, isDark: boolean): () => void {
  let timers: ReturnType<typeof setTimeout>[] = [];
  const frame = requestAnimationFrame(() => {
    timers = REFRESH_DELAYS_MS.map((delay) => setTimeout(() => syncThemeColor(color, isDark), delay));
  });
  return () => {
    cancelAnimationFrame(frame);
    for (const timer of timers) clearTimeout(timer);
  };
}
