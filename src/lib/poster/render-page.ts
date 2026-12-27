import { pageWidth, type CapturedPage } from './compose-page';
import { posterEdition } from './edition';
import { createImageLoader } from './images';
import { POSTER_HEIGHT, POSTER_WIDTH, type PosterBlock, type PosterLayout } from './layout';
import { addFooter, addMasthead, renderPrint } from './print';
import { canvasToPngBlob } from './share';

export function pageLayout(page: CapturedPage, measure: CanvasRenderingContext2D | null): PosterLayout {
  const { locale, palette, report, heavy } = page;
  const blocks: PosterBlock[] = [];
  addMasthead(blocks, report, locale, palette, pageWidth, heavy);
  blocks.push(...page.blocks);
  addFooter(blocks, locale, palette, pageWidth, measure);
  return { edition: posterEdition(report), width: POSTER_WIDTH, height: POSTER_HEIGHT, palette, blocks };
}

export async function pagePng(page: CapturedPage, signal?: AbortSignal) {
  const canvas = document.createElement('canvas');
  try {
    const { sign } = await renderPrint(canvas, page.report, page.locale, ctx => pageLayout(page, ctx), createImageLoader(signal));
    if (signal?.aborted) throw signal.reason;
    return await canvasToPngBlob(sign(canvas), () => !signal?.aborted);
  } finally {
    canvas.width = canvas.height = 0;
  }
}
