import { expect, it } from 'vitest';
import {
  buildSlidePalette, contrastRatio, hexToRgb, hslToHex, normalizeHex, paletteToCssVars,
  relativeLuminance, rgbToHsl,
} from '../color';

it('normalizes Apple colors and computes linear sRGB contrast', () => {
  expect(normalizeHex(' 0FAAE1 ')).toBe('#0faae1');
  expect(normalizeHex('xyz', '#123456')).toBe('#123456');
  expect(normalizeHex(undefined)).toBe('#1c1a18');
  expect(relativeLuminance('#f00')).toBeCloseTo(0.2126, 5);
  expect(contrastRatio('#fff', '#000')).toBe(21);
  expect(contrastRatio('#777', '#fff')).toBeCloseTo(4.478, 3);
  expect(contrastRatio('#abc', '#aabbcc')).toBe(1);
});

it.each(['#110c13', '#fff4e8', '#777777', '#0cff00', '#ff00ff', '#006bdd', '#888844'])(
  'keeps both text levels readable even on matching %s artwork',
  bgColor => {
    expect(hslToHex(rgbToHsl(hexToRgb(bgColor)))).toBe(bgColor);
    const palette = buildSlidePalette({
      url: '', bgColor, textColor1: bgColor, textColor2: bgColor,
      textColor3: '#ffc0c0', textColor4: '#797979',
    });
    expect(palette.sourceBg).toBe(bgColor);
    expect(contrastRatio(palette.bg, palette.textPrimary)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(palette.bg, palette.textSecondary)).toBeGreaterThanOrEqual(4.5);
    expect(palette.contrastPrimary).toBe(contrastRatio(palette.bg, palette.textPrimary));
    expect(palette.contrastSecondary).toBe(contrastRatio(palette.bg, palette.textSecondary));
    expect(paletteToCssVars(palette)).toContain(`--text-primary: ${palette.textPrimary}`);
  },
);

it('keeps legible cover colors intact', () => {
  expect(buildSlidePalette({
    url: '', bgColor: '101112', textColor1: 'fefcef', textColor2: 'dfdad2',
    textColor3: 'ce9870', textColor4: '918876',
  })).toMatchObject({
    bg: '#101112', textPrimary: '#fefcef', textSecondary: '#dfdad2', accent: '#ce9870', isDark: true,
  });
});
