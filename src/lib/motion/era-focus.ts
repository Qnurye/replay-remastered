import { cubicInOut, cubicOut } from 'svelte/easing';
import type { TransitionConfig } from 'svelte/transition';
import type { RankedSong, ReleaseYearBucket } from '../types';

export function eraFocus(
  buckets: readonly ReleaseYearBucket[],
  front: RankedSong,
  selectedYear: number | null,
  previewYear: number | null,
  largePreview: boolean,
) {
  const home = buckets.reduce<ReleaseYearBucket | undefined>((nearest, bucket) =>
    !nearest || Math.abs(bucket.year - front.releaseYear) < Math.abs(nearest.year - front.releaseYear)
      ? bucket
      : nearest, undefined);
  const selected = selectedYear === null ? undefined : buckets.find(bucket => bucket.year === selectedYear);
  const preview = previewYear === null ? undefined : buckets.find(bucket => bucket.year === previewYear);
  const pinned = selected?.topSong.id === front.id ? undefined : selected?.topSong;
  const live = largePreview ? preview?.topSong : undefined;
  return {
    homeYear: home?.year ?? front.releaseYear,
    bucket: preview ?? selected ?? home,
    pinned,
    live,
    song: live ?? pinned ?? front,
  };
}

type CoverBox = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

export function eraCoverMotion(
  deck: CoverBox,
  source: CoverBox,
  current?: CoverBox,
): TransitionConfig & { duration: number } {
  const target = current ?? deck;
  const size = Math.min(source.width, source.height);
  if (!size || !deck.width || !target.width) return { duration: 0 };
  const x = (box: CoverBox) => box.left + box.width / 2;
  const y = (box: CoverBox) => box.top + box.height / 2;
  const startX = x(source) - x(deck);
  const startY = y(source) - y(deck);
  const endX = x(target) - x(deck);
  const endY = y(target) - y(deck);
  const nearby = size > deck.width * 0.7;
  return {
    duration: current ? 220 : nearby ? 240 : 410,
    easing: current ? cubicInOut : cubicOut,
    css: (t, u) => {
      const scale = (size * u + target.width * t) / deck.width;
      const transform = `translate3d(${startX * u + endX * t}px, ${startY * u + endY * t}px, 0) scale(${scale})`;
      return `transform: ${transform}; opacity: ${current ? Math.min(1, t * 1.5) : 1}`;
    },
  };
}
