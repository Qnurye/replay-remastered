import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import NativeSheet from '../components/NativeSheet.svelte';
import { i18n } from '../i18n/store.svelte';
import { overlays } from '../interaction-fields';

const children = createRawSnippet(() => ({ render: () => '<p>Body</p>' }));

it.each(overlays)('gives the %s drawer one labelled handle and no cross', analysisScreen => {
  for (const title of ['', 'Title']) {
    const { body } = render(NativeSheet, {
      props: { analysisScreen, open: true, title, ariaLabel: 'Drawer', onClose() {}, children },
    });
    const buttons = [...body.matchAll(/<button[^>]*>/g)].map(([tag]) => tag);
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toContain('sheet-handle');
    expect(buttons[0]).toContain('data-action="sheet-close"');
    expect(buttons[0]).toContain(`aria-label="${i18n.t('common.close')}"`);
    expect(buttons[0]).not.toContain('tabindex');
    expect(body).toContain('grabber');
    expect(body).not.toContain('<svg');
    expect(body.includes('<header')).toBe(!!title);
  }
});
