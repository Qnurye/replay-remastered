import { readFileSync } from 'node:fs';
import { parse, type AST } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';
import { turnRecord, type RecordTurn, type RecordEvent } from '../../../motion/record-turn';

const AT_REST: RecordTurn = { flipped: false, phase: null };
const play = (events: RecordEvent[], from = AT_REST) => events.reduce(turnRecord, from);

describe('identity record flips', () => {
  it('lands immediately on the intended side when motion is reduced', () => {
    expect(play(['instant'])).toEqual({ flipped: true, phase: null });
    expect(play(['flip', 'instant'])).toEqual(AT_REST);
    expect(play(['instant', 'instant'])).toEqual(AT_REST);
  });

  it('splits the sleeves, swaps them, then rests on the other side', () => {
    expect(play(['flip'])).toEqual({ flipped: false, phase: 'split' });
    expect(play(['flip', 'swap'])).toEqual({ flipped: true, phase: 'settle' });
    expect(play(['flip', 'swap', 'rest'])).toEqual({ flipped: true, phase: null });
  });

  it('sends splitting sleeves back without swapping when flipped again', () => {
    expect(play(['flip', 'flip'])).toEqual({ flipped: false, phase: 'settle' });
    expect(play(['flip', 'flip', 'rest'])).toEqual(AT_REST);
  });

  it('starts the next turn from settling sleeves without waiting for rest', () => {
    expect(play(['flip', 'swap', 'flip'])).toEqual({ flipped: true, phase: 'split' });
    expect(play(['flip', 'swap', 'flip', 'swap', 'rest'])).toEqual(AT_REST);
  });
});

function* elements(node: unknown, onDeck = false): Generator<{ element: AST.RegularElement; onDeck: boolean }> {
  if (!node || typeof node !== 'object') return;
  let inside = onDeck;
  if ('type' in node && node.type === 'RegularElement') {
    const element = node as AST.RegularElement;
    const classAttr = element.attributes.find((attr): attr is AST.Attribute => attr.type === 'Attribute' && attr.name === 'class');
    const classText = Array.isArray(classAttr?.value) ? classAttr.value.map(part => (part.type === 'Text' ? part.data : '')).join('') : '';
    inside ||= classText.split(/\s+/).includes('deck');
    yield { element, onDeck: inside };
  }
  for (const child of Object.values(node)) yield* elements(child, inside);
}

it('renders the record readout as liquid glass and keeps glass off the artwork', () => {
  const { fragment } = parse(readFileSync('src/lib/components/slides/Slide09Identity.svelte', 'utf8'), { modern: true });
  const glass = [...elements(fragment)].filter(({ element }) =>
    element.fragment.nodes.some(child => child.type === 'Component' && child.name === 'LiquidGlassRenderer'));
  expect(glass.length).toBeGreaterThan(0);
  for (const { element, onDeck } of glass) {
    expect(onDeck, `glass at ${element.start}`).toBe(false);
    expect([...elements(element.fragment)].some(({ element: child }) => child.name === 'img'), `glass at ${element.start}`).toBe(false);
  }
});
