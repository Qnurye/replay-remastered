import { normalizeHex } from './color-rgb';

export const DEFAULT_THEME_COLOR = '#11100f';

const ALPHA_HEX = /^#?([0-9a-f]{6})[0-9a-f]{2}$/i;

export function concreteThemeColor(color: string, fallback = DEFAULT_THEME_COLOR): string {
  const opaque = color.trim().match(ALPHA_HEX)?.[1] ?? color;
  return normalizeHex(opaque, normalizeHex(fallback, DEFAULT_THEME_COLOR));
}

function replaceMeta(name: string, content: string) {
  const matches = document.querySelectorAll(`meta[name="${name}"]`);
  if (matches.length === 1 && matches[0].getAttribute('content') === content) return;
  for (const stale of matches) stale.remove();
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
  return hex;
}
