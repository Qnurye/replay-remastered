import { getContext, onMount, setContext } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type { GenreDesign } from '../genre-design';
import type { Locale } from '../i18n';
import type { ReplayReport, ResolvedArtwork, SlideId, SlidePalette } from '../types';

export function posterCaption(...parts: (string | number)[]) {
  return parts.filter(Boolean).join('\u2003');
}

export interface PageText {
  catalogContext?: string;
  family?: 'display' | 'body' | 'mono';
  align?: 'left' | 'center' | 'right';
  weight?: string;
  color?: string;
  minSize?: number;
  lines?: number;
  height?: number;
}

export type PageArt = Pick<ResolvedArtwork, 'url' | 'bgColor'> & Partial<ResolvedArtwork>;

export interface PageCover {
  height?: number;
  rotation?: number;
  radius?: number;
  rank?: number;
  shadow?: boolean;
}

export interface PageRow {
  catalogContext?: string;
  title: string;
  detail?: string;
  leading?: string;
  trailing?: string;
  artwork?: PageArt;
  highlight?: boolean;
}

export interface PosterPage {
  readonly palette: SlidePalette;
  readonly locale: Locale;
  readonly report: ReplayReport;
  headline(value: string, subtitle?: string): void;
  text(value: string, x: number, y: number, width: number, size: number, options?: PageText): void;
  cover(artwork: PageArt, x: number, y: number, size: number, options?: PageCover): void;
  row(row: PageRow, top: number, height: number): void;
  lettering(design: GenreDesign, x: number, y: number, width: number, height: number): void;
  draw(paint: (ctx: CanvasRenderingContext2D) => void): void;
}

export type ComposePage = (page: PosterPage) => void;

const registry = Symbol('page posters');

export function createPagePosters() {
  const print = new SvelteMap<SlideId, ComposePage>();
  return setContext(registry, print);
}

export function usePagePoster(id: Exclude<SlideId, 'share-poster'>, compose: ComposePage) {
  const print = getContext<SvelteMap<SlideId, ComposePage> | undefined>(registry);
  if (!print) return;
  onMount(() => {
    print.set(id, compose);
    return () => {
      if (print.get(id) === compose) print.delete(id);
    };
  });
}
