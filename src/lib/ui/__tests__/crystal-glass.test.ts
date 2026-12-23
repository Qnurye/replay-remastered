import { describe, expect, it } from 'vitest';
import { buildSlidePalette, contrastFromLum, luminanceRgb, sheetBackground } from '../../color';
import { RIM_SAMPLES, sampleRimLighting } from '../glass-lighting';
import { roundedRectSdf } from '../lens-optics';
import {
  LENS_CONTEXT,
  CRYSTAL_DARK_SPEC,
  CRYSTAL_LIGHT_SPEC,
  CRYSTAL_MARGIN,
  CRYSTAL_OPTICS_DEFAULTS,
  applyBodyTone,
  boundedFringeChannel,
  computeHairlineAlpha,
  computeRefraction,
  easeRim,
  glassFaceColor,
  normalizeCrystalConfig,
  parseCssRgb,
  surfaceRadius,
  shouldUseCrystalGlass,
} from '../glass-surface';
import { buildGlassShaderSources } from '../glass-shader';

describe('crystal glass context & spec', () => {
  it('enforces transparent premultiplied preserveDrawingBuffer context for WebKit safety', () => {
    expect(LENS_CONTEXT).toMatchObject({
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    expect(CRYSTAL_MARGIN).toBeGreaterThanOrEqual(14);
  });

  it('matches measured Apple iOS 27 regular glass constants for light and dark surfaces', () => {
    expect(CRYSTAL_LIGHT_SPEC.liftChannel).toBeCloseTo(132.5 / 255, 6);
    expect(CRYSTAL_LIGHT_SPEC.gain).toBeCloseTo(0.474, 6);
    expect(CRYSTAL_LIGHT_SPEC.curve).toBe(0);
    expect(CRYSTAL_LIGHT_SPEC.saturation).toBeCloseTo(0.9, 6);
    expect(CRYSTAL_LIGHT_SPEC.entryPeak).toBeCloseTo(31 / 255, 6);
    expect(CRYSTAL_LIGHT_SPEC.hairlineSide).toBeCloseTo(78 / 255, 6);
    expect(CRYSTAL_LIGHT_SPEC.hairlineCap).toBeCloseTo(24 / 255, 6);
    expect(CRYSTAL_LIGHT_SPEC.hairlineWidth).toBeCloseTo(0.67, 6);

    expect(CRYSTAL_DARK_SPEC.liftChannel).toBeCloseTo(32 / 255, 6);
    expect(CRYSTAL_DARK_SPEC.gain).toBeCloseTo(0.99, 6);
    expect(CRYSTAL_DARK_SPEC.curve).toBeCloseTo(0.395, 6);
    expect(CRYSTAL_DARK_SPEC.saturation).toBeCloseTo(1.2, 6);
    expect(CRYSTAL_DARK_SPEC.entryPeak).toBeCloseTo(44 / 255, 6);
    expect(CRYSTAL_DARK_SPEC.hairlineSide).toBeCloseTo(77 / 255, 6);
    expect(CRYSTAL_DARK_SPEC.hairlineCap).toBe(0);
    expect(CRYSTAL_DARK_SPEC.hairlineWidth).toBeCloseTo(0.67, 6);
  });

  it('disables crystal glass cleanly when capabilities or accessibility preferences forbid it', () => {
    const base = {
      hasWindow: true,
      hasOffscreenCanvas: true,
      hasWorker: true,
      canTransfer: true,
      reducedMotion: false,
      reducedTransparency: false,
      highContrast: false,
    };
    expect(shouldUseCrystalGlass(base)).toBe(true);
    expect(shouldUseCrystalGlass({ ...base, hasOffscreenCanvas: false })).toBe(false);
    expect(shouldUseCrystalGlass({ ...base, reducedMotion: true })).toBe(false);
    expect(shouldUseCrystalGlass({ ...base, reducedTransparency: true })).toBe(false);
    expect(shouldUseCrystalGlass({ ...base, highContrast: true })).toBe(false);
  });
});

describe('report sheet contrast', () => {
  it.each(['#4d5b3a', '#a82825', '#8855aa', '#d7cfbf', '#dd00dd', '#141414'])(
    'keeps small text readable after tinting glass with %s artwork',
    bgColor => {
      const palette = buildSlidePalette({
        url: '', bgColor, textColor1: bgColor, textColor2: bgColor,
        textColor3: '#ffffff', textColor4: '#797979',
      });
      const { isDark, accent } = palette;
      const inkColor = isDark ? '#fcfcfd' : '#101013';
      const base = parseCssRgb(isDark ? '#111114' : '#ffffff');
      const face = parseCssRgb(glassFaceColor({ bgColor: sheetBackground(palette), inkColor, accentColor: accent, isDark }));
      const muted = parseCssRgb(inkColor).map((channel, i) => Math.round(0.8 * channel + 0.2 * base[i]));
      const backdrop = isDark ? 255 : 0;
      const surface = face.map(channel => Math.round(0.96 * channel + 0.04 * backdrop));
      const contrast = contrastFromLum(luminanceRgb(muted[0], muted[1], muted[2]), luminanceRgb(surface[0], surface[1], surface[2]));
      expect(contrast).toBeGreaterThanOrEqual(4.5);
    },
  );
});

describe('crystal glass config & parsing', () => {
  it.each([
    ['4.5%', 118, 118, 5.31],
    ['4.5%', 300, 300, 13.5],
    ['50%', 44, 44, 22],
    ['999px', 20, 40, 10],
    ['18px', 351, 240, 18],
    ['0px', 390, 762, 0],
  ] as const)('resolves %s against the rendered surface at %i by %i', (value, width, height, radius) => {
    expect(surfaceRadius(value, width, height)).toBeCloseTo(radius);
  });

  it('keeps square drawer bottoms and clamps both ends of a resized surface', () => {
    const shape = { width: 388, height: 300, radius: 23 };
    expect(normalizeCrystalConfig({ ...shape, bottomRadius: 0 })).toMatchObject({ radius: 23, bottomRadius: 0 });
    expect(normalizeCrystalConfig(shape)).toMatchObject({ radius: 23, bottomRadius: 23 });
    expect(normalizeCrystalConfig({ ...shape, height: 34, bottomRadius: 21 })).toMatchObject({ radius: 17, bottomRadius: 17 });
  });

  it('normalizes dimensions, radius, bezel, and reduced chroma bounds', () => {
    const config = normalizeCrystalConfig({
      width: 360,
      height: 180,
      dpr: 4,
      radius: 22,
      bezel: 17,
      reducedChroma: true,
      isDark: false,
    });
    expect(config.dpr).toBe(3);
    expect(config.radius).toBe(22);
    expect(config.bezel).toBe(17);
    expect(config.chromaticAberration).toBe(0);
    expect(config.isDark).toBe(false);

    const tiny = normalizeCrystalConfig({ width: 20, height: 12, radius: 40, bezel: 30 });
    expect(tiny.radius).toBe(6);
    expect(tiny.bezel).toBe(6);
  });

  it('parses short hex, full hex, rgb, rgba, and falls back safely', () => {
    expect(parseCssRgb('#fff')).toEqual([255, 255, 255]);
    expect(parseCssRgb('#1a1a1c')).toEqual([26, 26, 28]);
    expect(parseCssRgb('d9a066')).toEqual([217, 160, 102]);
    expect(parseCssRgb('rgba(12, 34, 56, 0.5)')).toEqual([12, 34, 56]);
    expect(parseCssRgb('not-a-color', [9, 8, 7])).toEqual([9, 8, 7]);
  });
});

describe('crystal glass optical math', () => {
  it('computes signed distance and outward normals on all four edges and corners', () => {
    const halfW = 180;
    const halfH = 90;
    const r = 22;

    const center = roundedRectSdf(0, 0, halfW, halfH, r);
    expect(center.distance).toBeLessThan(0);

    const topEdge = roundedRectSdf(0, -halfH, halfW, halfH, r);
    expect(topEdge.distance).toBeCloseTo(0, 4);
    expect(topEdge.nx).toBeCloseTo(0, 4);
    expect(topEdge.ny).toBeCloseTo(-1, 4);

    const bottomEdge = roundedRectSdf(0, halfH, halfW, halfH, r);
    expect(bottomEdge.distance).toBeCloseTo(0, 4);
    expect(bottomEdge.ny).toBeCloseTo(1, 4);

    const leftEdge = roundedRectSdf(-halfW, 0, halfW, halfH, r);
    expect(leftEdge.distance).toBeCloseTo(0, 4);
    expect(leftEdge.nx).toBeCloseTo(-1, 4);

    const rightEdge = roundedRectSdf(halfW, 0, halfW, halfH, r);
    expect(rightEdge.distance).toBeCloseTo(0, 4);
    expect(rightEdge.nx).toBeCloseTo(1, 4);

    const cornerPt = roundedRectSdf(halfW - r + r * Math.SQRT1_2, halfH - r + r * Math.SQRT1_2, halfW, halfH, r);
    expect(cornerPt.distance).toBeCloseTo(0, 4);
    expect(Math.hypot(cornerPt.nx, cornerPt.ny)).toBeCloseTo(1, 4);
    expect(cornerPt.nx).toBeCloseTo(Math.SQRT1_2, 3);
    expect(cornerPt.ny).toBeCloseTo(Math.SQRT1_2, 3);
  });

  it('disperses RGB shifts along the curved bezel and stays distortion-free in the interior', () => {
    const optics = {
      bezel: CRYSTAL_OPTICS_DEFAULTS.bezel,
      edgeScale: CRYSTAL_OPTICS_DEFAULTS.edgeScale,
      edgeFalloff: CRYSTAL_OPTICS_DEFAULTS.edgeFalloff,
      chromaticAberration: CRYSTAL_OPTICS_DEFAULTS.chromaticAberration,
      fringeReach: CRYSTAL_OPTICS_DEFAULTS.fringeReach,
    };

    const interior = computeRefraction(0, -1, 24, 90, optics);
    expect(interior.edge).toBe(0);
    expect(interior.spread).toBe(0);
    expect(interior.shiftGreen).toEqual([0, 0]);
    expect(interior.shiftRed).toEqual([0, 0]);
    expect(interior.shiftBlue).toEqual([0, 0]);

    const rim = computeRefraction(0, -1, 0, 90, optics);
    expect(rim.edge).toBe(1);
    expect(rim.spread).toBeCloseTo(optics.chromaticAberration, 6);
    expect(rim.shiftGreen[1]).toBeGreaterThan(0);
    expect(rim.shiftRed[1]).toBeCloseTo(rim.shiftGreen[1] * (1 - rim.spread), 6);
    expect(rim.shiftBlue[1]).toBeCloseTo(rim.shiftGreen[1] * (1 + rim.spread), 6);
    expect(Math.abs(rim.shiftBlue[1] - rim.shiftRed[1])).toBeCloseTo(optics.fringeReach, 4);

    const mid = computeRefraction(1, 0, optics.bezel * 0.5, 90, optics);
    expect(Math.abs(mid.shiftGreen[0])).toBeLessThan(Math.abs(rim.shiftGreen[1]));
    expect(mid.spread).toBeCloseTo(optics.chromaticAberration * Math.pow(0.5, optics.edgeFalloff), 6);
  });

  it('bounds chromatic fringe around the middle green sample', () => {
    expect(boundedFringeChannel(1, 0.2, 0.42)).toBeCloseTo(0.62, 6);
    expect(boundedFringeChannel(0, 0.8, 0.42)).toBeCloseTo(0.38, 6);
    expect(boundedFringeChannel(0.5, 0.4, 0.42)).toBeCloseTo(0.5, 6);
  });

  it('applies Rida bodyTone calibration for dark and light surfaces', () => {
    const darkBlack = applyBodyTone([0, 0, 0], true);
    expect(darkBlack[0]).toBeCloseTo(32 / 255, 5);
    const darkWhite = applyBodyTone([1, 1, 1], true);
    expect(darkWhite[0]).toBeLessThan(0.75);
    expect(darkWhite[0]).toBeGreaterThan(0.7);

    const lightBlack = applyBodyTone([0, 0, 0], false);
    expect(lightBlack[0]).toBeCloseTo(132.5 / 255, 5);
    const lightWhite = applyBodyTone([1, 1, 1], false);
    expect(lightWhite[0]).toBeCloseTo(132.5 / 255 + 0.474, 4);
  });

  it.each([
    [true, '#030406', '#fcfcfd', '#deba56', 'rgb(44 44 45)'],
    [true, '#11100f', '#f4efe8', '#d9a066', 'rgb(57 54 52)'],
    [false, '#c7d4db', '#101013', '#1f3759', 'rgb(219 231 237)'],
    [false, '#fff', '#101013', '#d9a066', 'rgb(251 250 249)'],
  ] as const)('matches the center of the unpressed WebGL card on %s / %s', (isDark, bgColor, inkColor, accentColor, expected) => {
    expect(glassFaceColor({ isDark, bgColor, inkColor, accentColor })).toBe(expected);
  });

  it('renders subtractive outer hairline strongest on flanks and quiet on dark top/bottom caps', () => {
    const lightFlank = computeHairlineAlpha(1, 0, 0, false);
    const lightCap = computeHairlineAlpha(0, -1, 0, false);
    const darkFlank = computeHairlineAlpha(1, 0, 0, true);
    const darkCap = computeHairlineAlpha(0, -1, 0, true);

    expect(lightFlank).toBeGreaterThan(lightCap);
    expect(lightCap).toBeGreaterThan(0);
    expect(darkFlank).toBeGreaterThan(0.14);
    expect(darkCap).toBe(0);
    expect(computeHairlineAlpha(1, 0, 0.8, false)).toBe(0);
  });

  it('emits valid WebGL2 and WebGL1 shader variants', () => {
    const gl2 = buildGlassShaderSources(true, 'surface');
    expect(gl2.vertex).toContain('#version 300 es');
    expect(gl2.fragment).toContain('#version 300 es');
    expect(gl2.fragment).toContain('out highp vec4 result;');
    expect(gl2.fragment).toContain('texture(backdropTexture');
    expect(gl2.fragment).not.toContain('texture2D');

    const gl1 = buildGlassShaderSources(false, 'surface');
    expect(gl1.vertex).not.toContain('#version 300 es');
    expect(gl1.vertex).toContain('attribute vec2 point;');
    expect(gl1.fragment).not.toContain('#version 300 es');
    expect(gl1.fragment).toContain('texture2D(backdropTexture');
    expect(gl1.fragment).toContain('gl_FragColor = crystalColor');
  });
});

describe('local light on the player rim', () => {
  const box = { left: 30, top: 200, width: 352, height: 170 };
  const source = (left: number, top: number, luma: number) => ({ rect: { left, top, width: 32, height: 32 }, luma });
  const last = (RIM_SAMPLES - 1) * 4;

  it('keeps all four sides neutral under flat illumination and distant light', () => {
    const neutral = sampleRimLighting(box, [], 0.6);
    expect([...new Set(neutral)]).toEqual([128]);
    expect(sampleRimLighting(box, [source(40, 165, 0.6), source(40, 0, 1)], 0.6)).toEqual(neutral);
  });

  it('moves the glint with a bright sleeve and dims the same area for a dark sleeve', () => {
    const left = sampleRimLighting(box, [source(30, 165, 1)], 0.5);
    const right = sampleRimLighting(box, [source(350, 165, 1)], 0.5);
    const shade = sampleRimLighting(box, [source(350, 165, 0)], 0.5);
    expect(left[0]).toBeGreaterThan(left[last]);
    expect(right[last]).toBeGreaterThan(right[0]);
    expect(right[last]).toBe(right[1]);
    expect(shade[last]).toBeLessThan(128);
    expect(right[last + 2]).toBe(128);
  });

  it('follows a moving rail along the bottom without tinting the opposite edge', () => {
    const rail = sampleRimLighting(box, [source(190, 382, 1)], 0.45);
    const middle = Math.floor(RIM_SAMPLES / 2) * 4;
    expect(rail[middle + 2]).toBeGreaterThan(rail[2]);
    expect(rail[middle]).toBe(128);
    expect(rail[middle + 1]).toBe(128);
    expect(rail[middle + 3]).toBe(128);
  });

  it('reverses from the current illumination, converges exactly and goes idle', () => {
    const current = new Uint8Array([128, 128]);
    const bright = new Uint8Array([220, 128]);
    const shadow = new Uint8Array([46, 128]);
    expect(easeRim(current, bright, 0.25)).toBe(true);
    const peak = current[0];
    expect(easeRim(current, shadow, 0.15)).toBe(true);
    expect(current[0]).toBeGreaterThan(128);
    expect(current[0]).toBeLessThan(peak);
    for (let frame = 0; frame < 30; frame++) easeRim(current, shadow, 0.25);
    expect(current).toEqual(shadow);
    expect(easeRim(current, shadow, 0.25)).toBe(false);
  });
});
