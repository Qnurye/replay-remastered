import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import GlassDisclosure from '../GlassDisclosure.svelte';
import GlassList from '../GlassList.svelte';
import { focusStep, revealScroll } from '../glass-list';

interface Track {
  id: string;
  title: string;
  artist: string;
}

const tracks: Track[] = [
  { id: 'a', title: 'Aria', artist: 'Gould' },
  { id: 'b', title: 'Bourrée', artist: 'Hahn' },
  { id: 'c', title: 'Chaconne', artist: 'Kremer' },
];

const base = {
  items: tracks,
  key: (track: Track) => track.id,
  name: (track: Track) => track.title,
  meta: (track: Track) => track.artist,
};

function rows(html: string) {
  return [...html.matchAll(/<li class="glass-row[^"]*"[^>]*>[\s\S]*?<\/li>/g)].map(([row]) => ({
    html: row,
    active: /<li class="glass-row[^"]*\bis-active\b/.test(row),
    key: row.match(/data-key="([^"]+)"/)?.[1],
    control: row.match(/<(button|a|div)\b[^>]*class="main\b/)?.[1],
    current: row.match(/aria-current="([^"]+)"/)?.[1],
    expanded: row.match(/<button[^>]*aria-expanded="([^"]+)"/)?.[1],
  }));
}

const listOf = (props: Record<string, unknown>) => render(GlassList, { props: { ...base, ...props } as never }).body;
const disclosureOf = (props: Record<string, unknown>) =>
  render(GlassDisclosure, {
    props: {
      ...base,
      toggle: 'artists-toggle',
      ontoggle: () => {},
      summary: createRawSnippet(() => ({ render: () => '<span>Top artist</span>' })),
      ...props,
    } as never,
  }).body;

describe('glass list keyboard', () => {
  it('walks rows with the arrow keys and stops at both ends', () => {
    expect(focusStep('ArrowDown', 0, 3)).toBe(1);
    expect(focusStep('ArrowDown', 2, 3)).toBe(2);
    expect(focusStep('ArrowUp', 1, 3)).toBe(0);
    expect(focusStep('ArrowUp', 0, 3)).toBe(0);
  });

  it('jumps to the first and last row', () => {
    expect(focusStep('Home', 2, 3)).toBe(0);
    expect(focusStep('End', 0, 3)).toBe(2);
  });

  it('enters the list from outside at the nearest end', () => {
    expect(focusStep('ArrowDown', -1, 3)).toBe(0);
    expect(focusStep('ArrowUp', -1, 3)).toBe(2);
  });

  it('ignores other keys and empty lists', () => {
    expect(focusStep('ArrowLeft', 1, 3)).toBeNull();
    expect(focusStep('Enter', 1, 3)).toBeNull();
    expect(focusStep('ArrowDown', -1, 0)).toBeNull();
  });
});

describe('glass list scrolling', () => {
  const view = { scrollTop: 100, height: 200 };

  it('leaves a visible row where it is', () => {
    expect(revealScroll({ top: 120, height: 44 }, view)).toBeNull();
  });

  it('scrolls up to a row above the viewport', () => {
    expect(revealScroll({ top: 60, height: 44 }, view)).toBe(60);
  });

  it('scrolls down just far enough to show a row below the viewport', () => {
    expect(revealScroll({ top: 290, height: 44 }, view)).toBe(134);
  });
});

describe('glass list selection', () => {
  it('marks only the active row as current', () => {
    const list = rows(listOf({ action: 'song-select', onselect: () => {}, active: (track: Track) => track.id === 'b' }));
    expect(list.map((row) => row.key)).toEqual(['a', 'b', 'c']);
    expect(list.map((row) => row.active)).toEqual([false, true, false]);
    expect(list.map((row) => row.current)).toEqual([undefined, 'true', undefined]);
    expect(list.every((row) => row.control === 'button')).toBe(true);
  });

  it('reports expansion instead of currency when rows disclose content', () => {
    const list = rows(listOf({ action: 'genre-select', onselect: () => {}, expands: true, active: (track: Track) => track.id === 'c' }));
    expect(list.map((row) => row.expanded)).toEqual(['false', 'false', 'true']);
    expect(list.every((row) => row.current === undefined)).toBe(true);
  });

  it('keeps every disclosure mounted and makes only the expanded content interactive', () => {
    const list = rows(listOf({
      action: 'genre-select',
      onselect: () => {},
      expands: true,
      active: (track: Track) => track.id === 'b',
      below: createRawSnippet<[Track, number]>((track) => ({
        render: () => `<a href="/${track().id}">${track().artist}</a>`,
      })),
    }));
    const ids = list.map(({ html }) => html.match(/aria-controls="([^"]+)"/)?.[1]);
    expect(new Set(ids).size).toBe(tracks.length);
    for (const [index, { html, active }] of list.entries()) {
      const panel = html.match(/<div[^>]*class="list-expansion[^>]*>/)?.[0];
      expect(panel).toContain(`id="${ids[index]}"`);
      expect(panel?.includes('inert')).toBe(!active);
      expect(html).toContain(`href="/${tracks[index].id}"`);
    }
  });

  it('leaves supplementary content outside disclosure behavior for plain lists', () => {
    const html = listOf({
      below: createRawSnippet(() => ({ render: () => '<span>Notes</span>' })),
    });
    expect(html.match(/>Notes</g)).toHaveLength(tracks.length);
    expect(html).not.toContain('list-expansion');
    expect(html).not.toContain('aria-controls');
  });

  it('renders link rows and static rows without a selection control', () => {
    const linked = rows(listOf({ action: 'song-link', href: (track: Track) => `https://music.apple.com/${track.id}` }));
    expect(linked.map((row) => row.control)).toEqual(['a', 'a', 'a']);
    expect(linked[0].html).toContain('href="https://music.apple.com/a"');
    expect(linked[0].html).toContain('data-action="song-link"');
    const plain = rows(listOf({}));
    expect(plain.map((row) => row.control)).toEqual(['div', 'div', 'div']);
    expect(plain.some((row) => /<(button|a)\b/.test(row.html))).toBe(false);
  });

  it('adds one labelled external link per row', () => {
    const list = rows(listOf({
      action: 'song-select',
      onselect: () => {},
      external: { action: 'song-link', href: (track: Track) => `https://music.apple.com/${track.id}`, label: (track: Track) => `${track.title}, Apple Music` },
    }));
    for (const [index, row] of list.entries()) {
      expect(row.html.match(/class="external/g)).toHaveLength(1);
      expect(row.html).toContain(`aria-label="${tracks[index].title}, Apple Music"`);
    }
  });

  it('keeps the same rows in the clipped container while collapsed', () => {
    const closed = listOf({ collapsed: true, id: 'library' });
    const open = listOf({ collapsed: false, id: 'library' });
    expect(closed).toMatch(/id="library"[^>]*inert[^>]*height:\s*0px/);
    expect(open).not.toContain('inert');
    expect(rows(closed).map(row => row.key)).toEqual(['a', 'b', 'c']);
    expect(rows(closed)).toEqual(rows(open));
  });
});

describe('glass disclosure', () => {
  it.each([
    { selected: undefined, index: 0 },
    { selected: 'c', index: 2 },
  ])('keeps the summary paired with row $index through both disclosure states', ({ selected, index }) => {
    for (const open of [false, true]) {
      const html = disclosureOf({
        sharedName: true,
        open,
        active: (track: Track) => track.id === selected,
        lang: () => 'fr',
        action: 'artist-select',
        onselect: () => {},
      });
      const leader = html.match(/<span class="leader-name[^>]*>[^<]*<\/span>/)?.[0];
      expect(leader).toContain(`>${tracks[index].title}</span>`);
      expect(leader).toContain('lang="fr"');
      expect(leader).toContain(`opacity: ${Number(!open)}`);
      const panel = html.match(/<div[^>]*class="list-expansion[^>]*>/)?.[0];
      expect(panel?.includes('inert')).toBe(!open);
      expect(panel).toContain(`opacity: ${Number(open)}`);
      expect(rows(html).filter(row => row.html.includes('is-summary')).map(row => row.key)).toEqual([tracks[index].id]);
    }
  });

  it('keeps the trigger connected to an inert list when closed', () => {
    const html = disclosureOf({ open: false, action: 'artist-select', onselect: () => {} });
    const controls = html.match(/aria-controls="([^"]+)"/)?.[1];
    expect(html).toMatch(/data-action="artists-toggle"[^>]*aria-expanded="false"/);
    expect(controls).toBeTruthy();
    const panel = html.match(/<div[^>]*class="list-expansion[^>]*>/)?.[0];
    expect(panel).toContain(`id="${controls}"`);
    expect(panel).toContain('inert');
    expect(rows(html)).toHaveLength(tracks.length);
  });

  it('opens onto the list it controls', () => {
    const html = disclosureOf({ open: true, action: 'artist-select', onselect: () => {}, active: (track: Track) => track.id === 'a' });
    const controls = html.match(/aria-controls="([^"]+)"/)?.[1];
    expect(html).toMatch(/data-action="artists-toggle"[^>]*aria-expanded="true"/);
    expect(controls).toBeTruthy();
    expect(html).toContain(`<div id="${controls}"`);
    expect(html).not.toContain('inert');
    expect(rows(html).map((row) => row.active)).toEqual([true, false, false]);
  });

  it('renders the summary inside the toggle and a single glass panel around both', () => {
    const html = disclosureOf({ open: true });
    expect(html).toMatch(/<button[^>]*data-action="artists-toggle"[\s\S]*Top artist[\s\S]*<\/button>/);
    expect(html.match(/class="glass-panel/g)).toHaveLength(1);
  });
});
