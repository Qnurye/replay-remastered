import type { Snippet } from 'svelte';
import type { Control } from '../interaction-fields';

export interface GlassListLink<T> {
  action: Control;
  href: (item: T) => string;
  label: (item: T) => string;
}

export interface GlassListProps<T> {
  items: readonly T[];
  key: (item: T) => string;
  name: (item: T) => string;
  meta?: (item: T) => string | undefined;
  lang?: (item: T) => string | undefined;
  label?: string;
  ordered?: boolean;
  scroll?: string;
  collapsed?: boolean;
  disclosureProgress?: number;
  expands?: boolean;
  plain?: boolean;
  id?: string;
  active?: (item: T, index: number) => boolean;
  action?: Control;
  onselect?: (item: T, index: number) => void;
  href?: (item: T) => string;
  external?: GlassListLink<T>;
  header?: Snippet;
  lead?: Snippet<[T, number]>;
  trail?: Snippet<[T, number]>;
  below?: Snippet<[T, number]>;
}

export function focusStep(key: string, index: number, count: number): number | null {
  if (count < 1) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowDown') return index < 0 ? 0 : Math.min(count - 1, index + 1);
  if (key === 'ArrowUp') return index < 0 ? count - 1 : Math.max(0, index - 1);
  return null;
}

export function revealScroll(
  row: { top: number; height: number },
  view: { scrollTop: number; height: number },
): number | null {
  if (row.top < view.scrollTop) return row.top;
  const overflow = row.top + row.height - (view.scrollTop + view.height);
  return overflow > 0 ? view.scrollTop + overflow : null;
}
