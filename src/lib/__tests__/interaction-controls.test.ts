import { readFileSync, readdirSync } from 'node:fs';
import { parse, type AST } from 'svelte/compiler';
import { expect, it } from 'vitest';
import { actions, surfaces } from '../interaction-fields';

function* elements(node: unknown): Generator<AST.RegularElement> {
  if (!node || typeof node !== 'object') return;
  if ('type' in node && node.type === 'RegularElement') yield node as AST.RegularElement;
  for (const child of Object.values(node)) yield* elements(child);
}

it('covers every button, external link, summary and slider with a known action or dedicated gesture', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.svelte'));
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const source = readFileSync('src/' + file, 'utf8');
    const { fragment } = parse(source, { modern: true });
    for (const element of elements(fragment)) {
      const attrs = element.attributes.filter(a => a.type === 'Attribute');
      const attr = (name: string) => attrs.find(a => a.name === name);
      function literal(name: string) {
        const value = attr(name)?.value;
        if (Array.isArray(value) && value[0]?.type === 'Text') return value[0].data;
      }
      const location = file + ' at ' + element.start;
      const gesture = literal('data-gesture');
      if (['button', 'a', 'summary'].includes(element.name)) {
        expect(!!attr('data-action') || gesture === 'tab-bar', location).toBe(true);
      }
      if (literal('role') === 'slider') expect(gesture, location).toBeDefined();
      const action = literal('data-action');
      if (action) expect(actions, location).toContain(action);
      if (gesture) expect(surfaces, location).toContain(gesture);
    }
  }
});
