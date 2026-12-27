const SRGB_LINEAR = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const v = i / 255;
  SRGB_LINEAR[i] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

const HEX_CHARS = '0123456789abcdef';

function hexNibble(code: number): number {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 97 && code <= 102) return code - 87;
  if (code >= 65 && code <= 70) return code - 55;
  return -1;
}

export function normalizeHex(hex: string | undefined, fallback = '#1c1a18'): string {
  if (!hex) return fallback;
  let start = 0;
  let end = hex.length;
  while (start < end && hex.charCodeAt(start) <= 32) start++;
  while (end > start && hex.charCodeAt(end - 1) <= 32) end--;
  if (start < end && hex.charCodeAt(start) === 35) start++;
  const len = end - start;
  if (len === 6) {
    let valid = true;
    for (let i = start; i < end; i++) {
      if (hexNibble(hex.charCodeAt(i)) < 0) {
        valid = false;
        break;
      }
    }
    if (valid) return `#${hex.slice(start, end).toLowerCase()}`;
    return fallback;
  }
  if (len === 3) {
    const c0 = hexNibble(hex.charCodeAt(start));
    const c1 = hexNibble(hex.charCodeAt(start + 1));
    const c2 = hexNibble(hex.charCodeAt(start + 2));
    if (c0 >= 0 && c1 >= 0 && c2 >= 0) {
      const a = HEX_CHARS[c0];
      const b = HEX_CHARS[c1];
      const c = HEX_CHARS[c2];
      return `#${a}${a}${b}${b}${c}${c}`;
    }
  }
  return fallback;
}

export function hexToRgb(hex: string) {
  const normalized = normalizeHex(hex);
  const r = (hexNibble(normalized.charCodeAt(1)) << 4) | hexNibble(normalized.charCodeAt(2));
  const g = (hexNibble(normalized.charCodeAt(3)) << 4) | hexNibble(normalized.charCodeAt(4));
  const b = (hexNibble(normalized.charCodeAt(5)) << 4) | hexNibble(normalized.charCodeAt(6));
  return { r, g, b };
}

export function byteHex(value: number) {
  const n = Math.round(value);
  return HEX_CHARS[(n >> 4) & 15] + HEX_CHARS[n & 15];
}

export function luminanceRgb(r: number, g: number, b: number): number {
  return 0.2126 * SRGB_LINEAR[r] + 0.7152 * SRGB_LINEAR[g] + 0.0722 * SRGB_LINEAR[b];
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return luminanceRgb(r, g, b);
}

export function contrastFromLum(a: number, b: number): number {
  return a >= b ? (a + 0.05) / (b + 0.05) : (b + 0.05) / (a + 0.05);
}

export function contrastRatio(hexA: string, hexB: string): number {
  return contrastFromLum(relativeLuminance(hexA), relativeLuminance(hexB));
}

export function isDarkLuminance(luminance: number): boolean {
  return contrastFromLum(luminance, 1) >= contrastFromLum(luminance, 0);
}
