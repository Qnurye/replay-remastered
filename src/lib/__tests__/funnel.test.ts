import JSZip from 'jszip';
import { afterEach, expect, it, vi } from 'vitest';
import { fetchMusicSummaries } from '../api/apple-music';
import { loadDemoScenario } from '../demo/datasets';
import { diagnostics } from '../diagnostics';
import { appChunks } from '../metric-fields';
import { beginConnection, importContext, importReason, reportCounter } from '../metrics';
import { SITE_ORIGIN } from '../season';
import { parsePlayHistoryImport } from '../tier-b';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('counts only viewed chapters once and separates sample completion from personal reports', () => {
  const sample = loadDemoScenario('curator-2026');
  if (sample.kind !== 'dataset') throw new Error('Missing fixture');
  const send = vi.fn();
  const record = reportCounter(sample.dataset, send, 'crate');
  record('report_ready');
  for (const chapter of [1, 3, 1, 11, 11]) record({ event: 'chapter_view', chapter });
  record('report_end');
  record('report_end');
  record('poster_share');
  expect(send.mock.calls.flat()).toEqual([
    ...[1, 3, 11].map(chapter => ({ event: 'chapter_view', chapter, source: 'demo', demo_variant: 'crate' })),
    { event: 'demo_end', demo_variant: 'crate' },
  ]);
  send.mockClear();
  const live = reportCounter({ ...sample.dataset, source: 'local' }, send, 'crate');
  live({ event: 'chapter_view', chapter: 1 });
  live({ event: 'chapter_view', chapter: 1 });
  live('report_end');
  expect(send.mock.calls.flat()).toEqual([
    { event: 'chapter_view', source: 'local', chapter: 1 },
    { event: 'report_end', source: 'local' },
  ]);
});

it('reports one final connection, aggregate stage times and each distinct failure after a retry', async () => {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const send = vi.fn();
  const connection = beginConnection(send, 'singles');
  const delay = async (elapsed: number) => { now += elapsed; };
  connection.onAuthMethod('restored');
  await connection.measure('auth_ms', () => delay(29));
  await connection.measure('fetch_ms', async () => {
    connection.onApiFailure('401', 'annual');
    await delay(110);
    throw new Error('expired');
  }).catch(() => {});
  connection.onAuthMethod('reauth');
  await connection.measure('auth_ms', () => delay(2397));
  await connection.measure('fetch_ms', async () => {
    connection.onApiFailure('429', 'library');
    connection.onApiFailure('429', 'library');
    connection.onApiFailure('429', 'monthly');
    await delay(594);
  });
  await connection.measure('render_ms', () => delay(49));
  connection.finish('success');
  connection.finish('network');
  expect(send.mock.calls.flat()).toEqual([
    { event: 'connect_click', demo_variant: 'singles' },
    { event: 'api_error', api_group: 'annual', status: '401', impact: 'recovered' },
    { event: 'api_error', api_group: 'library', status: '429', impact: 'degraded' },
    { event: 'api_error', api_group: 'monthly', status: '429', impact: 'degraded' },
    {
      event: 'connect_result', result: 'success', demo_variant: 'singles', authorized: true,
      auth_method: 'reauth', retry_result: 'succeeded', report_duration: '2-5s',
      auth_ms: 2450, fetch_ms: 700, render_ms: 50, report_ms: 3200,
    },
  ]);
});

it('marks report recovery without inventing a second click', async () => {
  const send = vi.fn();
  const connection = beginConnection(send, undefined, 'resume');
  connection.onAuthMethod('restored');
  await connection.measure('auth_ms', async () => true);
  await connection.measure('fetch_ms', async () => true);
  connection.finish('success');
  expect(send).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0]).toMatchObject({
    event: 'connect_result', result: 'success', asset_resume: true, auth_method: 'restored', authorized: true,
  });
});

it('treats failed reauthorization as blocking and separates it from an intentional cancellation', async () => {
  const send = vi.fn();
  const connection = beginConnection(send);
  connection.onAuthMethod('restored');
  await connection.measure('auth_ms', async () => true);
  connection.onApiFailure('403', 'annual');
  connection.onAuthMethod('reauth');
  connection.finish('auth-cancelled');
  expect(send.mock.calls.flat()).toMatchObject([
    { event: 'connect_click' },
    { event: 'api_error', api_group: 'annual', impact: 'blocking', status: '403' },
    { event: 'connect_result', auth_method: 'reauth', retry_result: 'failed', result: 'auth-cancelled', authorized: false },
  ]);
});

it('classifies optional Apple requests and never sends their raw URLs or contents', async () => {
  const send = vi.fn();
  const connection = beginConnection(send);
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('[year]=latest')) return Response.json({
      data: [{ id: 'private', attributes: { period: 'year', year: 2026 }, views: {
        'top-songs': { data: [{ id: 'private', type: 'songs', attributes: {
          name: 'private', artistName: 'private', albumName: 'private', genreNames: [], releaseDate: '2000-01-01',
        } }] },
      } }],
    });
    return Response.json({ errors: [{ detail: 'private' }] }, { status: 429 });
  });
  const report = await fetchMusicSummaries(
    { developerToken: 'private', musicUserToken: 'private', storefront: 'us' }, 2026, connection.onApiFailure,
  );
  expect(report.songs).toHaveLength(1);
  connection.finish('success');
  const errors = send.mock.calls.flat().filter(metric => metric.event === 'api_error');
  expect(errors.map(metric => metric.api_group).sort()).toEqual(['history', 'library', 'monthly', 'ratings', 'rotation']);
  expect(errors.every(metric => metric.impact === 'degraded' && metric.status === '429')).toBe(true);
  expect(JSON.stringify(send.mock.calls)).not.toMatch(/private|https:|music-summaries/);
});

it('categorizes imports without exposing the file name or parser messages', async () => {
  const archive = new JSZip().file('private.txt', 'private');
  const bytes = await archive.generateAsync({ type: 'arraybuffer' });
  for (const [file, reason] of [
    [new File(['invalid'], 'private.zip'), 'zip-extract'],
    [new File([bytes], 'private.ZIP'), 'missing-csv'],
    [new File(['Private Column\nprivate'], 'private.csv'), 'invalid-format'],
    [new File(['Date Played,Track Description\n2024-02-12,private'], 'private.CSV'), 'no-plays-in-year'],
  ] as const) {
    const mode = importContext(file, true);
    expect(mode).toEqual({ import_mode: 'enrich', file_type: file.name.split('.').at(-1)?.toLowerCase() });
    expect(await parsePlayHistoryImport(file, 2026).catch(importReason)).toBe(reason);
  }
  expect(importReason(new Error('history-load-failed'))).toBe('module-load');
  expect(importReason(new Error('nested-zip'))).toBe('nested-zip');
  expect(importContext(new File([], 'private.txt'), false)).toEqual({ import_mode: 'standalone', file_type: 'other' });
});

it('discards functions, hashes, raw messages and unrelated or untrusted stack frames', () => {
  const error = new TypeError('private name and token');
  error.stack = [
    'Error: private',
    '    at private (' + SITE_ORIGIN + '/assets/Slide10SharePoster-Cc_4Gt-x.js:2:55)',
    'private@' + SITE_ORIGIN + '/assets/index-9a8BCDx_.js:4:123',
    '    at private (https://private.example/assets/index-9a8BCDx_.js:1:99)',
    '    at private (' + SITE_ORIGIN + '/assets/private-9a8BCDx_.js:1:99)',
    '    at private (' + SITE_ORIGIN + '/assets/index-9a8BCDx_.js?secret=private:2:99)',
  ].join('\n');
  expect(diagnostics('poster', error)).toEqual({
    component: 'poster', error_kind: 'TypeError', frames: [['Slide10SharePoster', 2, 55], ['index', 4, 123]],
  });
  error.name = 'private';
  error.stack = Array(7).fill(SITE_ORIGIN + '/assets/StoryShell-ABCD1234.js:1:99').join('\n');
  expect(diagnostics('chapter', error)).toEqual({
    component: 'chapter', error_kind: 'Unknown', frames: Array(5).fill(['StoryShell', 1, 99]),
  });
});

const asset = SITE_ORIGIN + '/assets/';

it.each([
  ['resize-observer', 'Unknown', null, { message: 'ResizeObserver loop completed with undelivered notifications.', filename: SITE_ORIGIN + '/', lineno: 0, colno: 0 }],
  ['masked-script', 'Unknown', null, { message: 'Script error.', filename: '', lineno: 0, colno: 0 }],
  ['site-chunk', 'TypeError', null, { message: 'TypeError: private', filename: asset + 'private-ABCD1234.js', lineno: 1, colno: 9 }],
  ['site-page', 'TypeError', Object.assign(new TypeError('private'), { stack: '@' + SITE_ORIGIN + '/?private=1:310:21' })],
  ['musickit', 'MKError', Object.assign(new Error('private'), {
    name: 'AUTHORIZATION_ERROR', isMKError: true, stack: 'private@https://js-cdn.music.apple.com/musickit/v3/musickit.js:15:204',
  })],
  ['injected-script', 'TypeError', Object.assign(new TypeError('private'), { stack: 'private@webkit-masked-url://hidden/:7:19' })],
  ['injected-script', 'TypeError', Object.assign(new TypeError('private'), { stack: 'private@user-script:3:7:19' })],
  ['external-script', 'Error', Object.assign(new Error('private'), { stack: 'Error: private\n    at private (https://private.example/private.js:1:99)' })],
  ['thrown-value', 'Unknown', 'private'],
  ['thrown-object', 'Unknown', { private: 'private' }],
  ['thrown-empty', 'Unknown', undefined],
  ['no-location', 'TimeoutError', new DOMException('private', 'TimeoutError')],
] as const)('explains a missing location as %s without raw text', (error_origin, error_kind, error, caught?) => {
  if (error instanceof DOMException) Object.defineProperty(error, 'stack', { value: '' });
  const details = diagnostics('app', error, caught);
  expect(details).toEqual({ component: 'app', error_kind, error_origin });
  expect(JSON.stringify(details)).not.toContain('private');
});

it.each([
  ['a worker', null, 'Uncaught TypeError: private', 'liquid-lens.worker', 'TypeError'],
  ['a thrown string', 'private', 'private', 'index', 'Unknown'],
] as const)('locates %s from the error event when no stack is available', (_, error, message, chunk, error_kind) => {
  expect(diagnostics('app', error, { message, filename: asset + chunk + '-ABCD1234.js', lineno: 433, colno: 50 }))
    .toEqual({ component: 'app', error_kind, frames: [[chunk, 433, 50]] });
});

it('recognizes every lazily loaded module and worker as a known chunk', () => {
  const sources = import.meta.glob<string>(['/src/**/*.{ts,svelte}', '!/src/**/*.test.ts'], { query: '?raw', import: 'default', eager: true });
  const modules = Object.values(sources).flatMap(source => [
    ...source.matchAll(/(?<!typeof )import\('(\.[^']+)'\)(?!\.[A-Z])/g), ...source.matchAll(/new Worker\(new URL\('([^']+)'/g),
  ].map(match => match[1])).filter(path => !path.endsWith('.css'));
  const names = new Set(modules.map(path => path.split('/').at(-1)!.replace(/\.(?:svelte|ts)$/, '')));
  expect(names).toContain('ribbon.worker');
  expect([...names].filter(name => !appChunks.some(chunk => chunk === name))).toEqual([]);
});
