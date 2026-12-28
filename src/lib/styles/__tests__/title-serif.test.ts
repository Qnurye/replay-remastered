import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareCanvasFonts } from '../canvas-fonts';
import { fontFamilies } from '../font-stacks';
import { titleOffset, titleSerif } from '../title-serif';

const sc = fontFamilies('zh').display;
const tc = fontFamilies('zh-TW').display;

function face(family: string, unicodeRange: string, status = 'loaded') {
  return { family, unicodeRange, status };
}

afterEach(() => vi.unstubAllGlobals());

describe('title serif selection', () => {
  it('requires coverage by real glyphs instead of the broad catalog trigger', () => {
    const shard = face('Replay Extended Serif SC', 'U+4F26, U+5468, U+6770', 'loading');
    const fonts = [
      face('"Replay Display SC"', 'U+6B4C, U+7684'),
      face('Replay Catalog Serif SC', 'U+4E00-9FFF'),
      face('Replay Extended Serif TC', shard.unicodeRange),
      shard,
    ];
    vi.stubGlobal('document', { fonts });
    const title = '周杰伦的歌';
    const system = titleSerif(sc, title);
    expect(system.family).toMatch(/Songti SC.*Georgia, serif$/);
    expect(system.family).not.toMatch(/Replay (Display|Catalog|Extended)|PingFang/);
    expect(system.supplement).toContain('Replay Display SC');
    expect(titleSerif(sc, '歌的歌').family).toContain('Replay Display SC');
    shard.status = 'error';
    expect(titleSerif(sc, title).family).toBe(system.family);
    shard.status = 'loaded';
    const complete = titleSerif(sc, title);
    expect(complete.family).toMatch(/Replay Display SC.*Replay Extended Serif SC/);
    expect(complete.family).not.toMatch(/Songti|PingFang/);
    expect(complete.supplement).toBeUndefined();
  });

  it('keeps the first choice regional when the system can render the full text', () => {
    vi.stubGlobal('document', { fonts: [] });
    expect(titleSerif(sc, '国语流行').supplement).toBeUndefined();
    expect(titleSerif(tc, '國語流行').family).toMatch(/Songti TC.*MingLiU.*serif$/);
    expect(titleSerif(tc, '國語流行').family).not.toContain('SC');
    expect(titleSerif(fontFamilies('ja').display, '夜に駆ける').family).toMatch(/Mincho.*serif$/);
    expect(titleSerif(fontFamilies('ko').display, '지난해').family).toMatch(/AppleMyungjo.*serif$/);
  });

  it('includes supplementary ideographs and fullwidth punctuation in the same decision', () => {
    const fonts = [face('Replay Display SC', 'U+20bb7, U+91CE')];
    vi.stubGlobal('document', { fonts });
    expect(titleSerif(sc, '𠮷野！').family).not.toContain('Replay Display');
    fonts.push(face('Replay Display SC', 'U+FF01-FF03'));
    expect(titleSerif(sc, '𠮷野！').family).toContain('Replay Display SC');
  });

  it('completes a partially native title without fetching fonts for other titles', async () => {
    const fonts = Object.assign([face('Replay Display SC', 'U+20BB7')], { ready: Promise.resolve() });
    vi.stubGlobal('document', { fonts });
    const measured: string[] = [];
    const ctx = {
      font: '12px serif',
      measureText(text: string) {
        if (!this.font.includes('Songti SC')) measured.push(text);
      },
    };
    await prepareCanvasFonts(ctx as unknown as CanvasRenderingContext2D, new Map([
      ['64px ' + sc, '𠮷野'], ['48px ' + sc, '国语流行'],
    ]));
    expect(measured).toEqual(['𠮷野']);
    expect(ctx.font).toBe('12px serif');
  });

  it('aligns the system ink center to Noto without shifting Latin or changing the drawing state', () => {
    vi.stubGlobal('document', { fonts: [] });
    const ctx = {
      font: '16px Georgia',
      textBaseline: 'middle',
      measureText: vi.fn(() => ({ actualBoundingBoxAscent: 77, actualBoundingBoxDescent: 17 })),
    } as unknown as CanvasRenderingContext2D;
    expect(titleOffset(ctx, titleSerif(sc, '周杰伦的歌'))).toBeCloseTo(-0.08);
    expect(titleOffset(ctx, titleSerif(sc, '周杰伦 Live'))).toBe(0);
    expect(ctx.measureText).toHaveBeenCalledOnce();
    expect(ctx.font).toBe('16px Georgia');
    expect(ctx.textBaseline).toBe('middle');
  });

  it('leaves intentional sans and Latin or musical lettering alone', () => {
    vi.stubGlobal('document', { fonts: [] });
    const { heavy, body } = fontFamilies('zh');
    expect(titleSerif(heavy, '国语流行')).toEqual({ family: heavy });
    expect(titleSerif(body, '周杰伦的歌')).toEqual({ family: body });
    expect(titleSerif(sc, 'Étude in E♭')).toEqual({ family: sc });
  });
});
