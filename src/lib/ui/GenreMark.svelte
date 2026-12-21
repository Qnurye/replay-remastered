<script lang="ts">
  import type { GenreDesign } from '../genre-design';
  import { letteringFont, paintGenre } from '../poster/genre-lettering';
  import type { SlidePalette } from '../types';

  let { design, palette }: { design: GenreDesign; palette: SlidePalette } = $props();

  function draw(node: HTMLCanvasElement) {
    const ctx = node.getContext('2d');
    if (!ctx) return;
    const mark = design;
    const colors = palette;
    let active = true;
    const paint = () => {
      if (!active) return;
      ctx.clearRect(0, 0, node.width, node.height);
      paintGenre(ctx, mark, colors, { x: 0, y: 0, width: node.width, height: node.height });
    };
    paint();
    const font = letteringFont(mark);
    if (!document.fonts.check(font, mark.name)) void document.fonts.load(font, mark.name).then(paint, () => undefined);
    return () => { active = false; };
  }
</script>

<canvas class="genre-mark" width="1500" height="450" aria-label={design.name} {@attach draw}>{design.name}</canvas>

<style>
  canvas {
    display: block;
    width: 100%;
    height: auto;
    pointer-events: none;
  }
</style>
