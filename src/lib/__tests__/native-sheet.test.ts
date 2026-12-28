import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import NativeSheet from '../components/NativeSheet.svelte';
import { i18n } from '../i18n/store.svelte';

const children = createRawSnippet(() => ({ render: () => '<p>Body</p>' }));

function sheet(options: { title?: string; showClose?: boolean; showHandle?: boolean }) {
  const { body } = render(NativeSheet, {
    props: { analysisScreen: 'poster-preview', open: true, title: '', ariaLabel: 'Preview', onClose() {}, children, ...options },
  });
  const closers = [...body.matchAll(/<button[^>]*data-action="sheet-close"[^>]*>/g)].map(([tag]) => tag);
  return { body, closers, crosses: body.split('M6 6l12 12M18 6L6 18').length - 1 };
}

it('shows a cross beside a plain grabber by default', () => {
  const { body, closers, crosses } = sheet({});
  expect(closers).toHaveLength(1);
  expect(crosses).toBe(1);
  expect(body).toContain('sheet-handle');
  expect(body).not.toContain('handle-close');
});

it('turns the grabber into the only labelled exit when the cross is hidden', () => {
  const { body, closers, crosses } = sheet({ showClose: false });
  expect(closers).toHaveLength(1);
  expect(closers[0]).toContain('handle-close');
  expect(closers[0]).toContain(`aria-label="${i18n.t('common.close')}"`);
  expect(crosses).toBe(0);
  expect(body).not.toContain('<header');
});

it('leaves a sheet with its own action free of extra exits', () => {
  const { body, closers, crosses } = sheet({ title: 'Notice', showClose: false, showHandle: false });
  expect(closers).toEqual([]);
  expect(crosses).toBe(0);
  expect(body).not.toContain('grabber');
  expect(body).toContain('Notice</h2>');
});
