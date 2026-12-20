import { afterEach, expect, it, vi } from 'vitest';
import { annotateDeploy } from './annotate-deploy.mjs';
import production from '../posthog.json';

const env = {
  GITHUB_REF: 'refs/heads/main',
  GITHUB_EVENT_NAME: 'push',
  GITHUB_REPOSITORY: 'owner/project',
  GITHUB_RUN_ID: '90210',
  GITHUB_SHA: '12abcdef'.repeat(5),
  DEPLOY_VERIFIED_AT: '2026-12-20T02:03:04Z',
  ACTIONS_ID_TOKEN_REQUEST_URL: 'https://actions.example/oidc?api-version=2.0',
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'runner-secret',
};

afterEach(() => vi.unstubAllGlobals());

it('skips previews, manual runs and unverified deployments before requesting credentials', async () => {
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  for (const override of [
    { GITHUB_REF: 'refs/heads/feature' }, { GITHUB_EVENT_NAME: 'pull_request_target' },
    { GITHUB_EVENT_NAME: 'workflow_dispatch' }, { DEPLOY_VERIFIED_AT: undefined },
  ]) expect(await annotateDeploy({ ...env, ...override }, production)).toBe('skipped');
  for (const override of [{ host: 'https://us.posthog.com.attacker.test' }, { projectId: '../123' }]) {
    await expect(annotateDeploy(env, { ...production, ...override })).rejects.toThrow('Invalid PostHog');
  }
  expect(send).not.toHaveBeenCalled();
});

it.each(['us', 'eu'])('isolates OIDC tokens and creates one project marker per run in %s', async region => {
  const host = `https://${region}.posthog.com`;
  const project = `${host}/api/projects/123`;
  const run = 'https://github.com/owner/project/actions/runs/90210';
  const annotations = [];
  const send = vi.fn(async (target, options) => {
    expect(options.redirect).toBe('error');
    const url = new URL(target);
    if (url.host === 'actions.example') {
      expect(url.searchParams.get('audience')).toBe(host);
      expect(url.searchParams.get('api-version')).toBe('2.0');
      expect(options.headers.Authorization).toBe('Bearer runner-secret');
      return Response.json({ value: 'short-lived-identity' });
    }
    if (url.pathname === '/oauth/token/') {
      expect(url.origin).toBe(host);
      expect(options.headers).toBeUndefined();
      expect(Object.fromEntries(options.body)).toEqual({
        grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
        subject_token_type: 'urn:ietf:params:oauth:token-type:id_token',
        subject_token: 'short-lived-identity', resource: project,
      });
      return Response.json({ access_token: 'short-lived-workload' });
    }
    expect(url.origin + url.pathname).toBe(`${project}/annotations/`);
    expect(options.headers.Authorization).toBe('Bearer short-lived-workload');
    if (options.method === 'POST') {
      annotations.push(JSON.parse(options.body));
      return Response.json({ id: 42 }, { status: 201 });
    }
    expect(url.searchParams.get('search')).toBe(run);
    return Response.json({ results: annotations });
  });
  vi.stubGlobal('fetch', send);
  const config = { host, projectId: 123 };
  expect(await annotateDeploy(env, config)).toBe('created');
  expect(await annotateDeploy({ ...env, DEPLOY_VERIFIED_AT: '2026-12-21T03:02:01Z' }, config)).toBe('already recorded');
  expect(annotations).toEqual([{
    scope: 'project', creation_type: 'GIT', date_marker: '2026-12-20T02:03:04.000Z',
    content: `Replay production · 12abcdef · ${run}`,
  }]);
});

it('fails closed on lookup errors without logging token values or creating duplicate markers', async () => {
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json({ value: 'sensitive-token' }))
    .mockResolvedValueOnce(Response.json({ access_token: 'private-token' }))
    .mockResolvedValueOnce(new Response('private response', { status: 403 }));
  vi.stubGlobal('fetch', send);
  await expect(annotateDeploy(env, production)).rejects.toThrow(/^Annotation lookup returned HTTP 403$/);
  expect(send).toHaveBeenCalledTimes(3);
});

it('does not send runner credentials when OIDC is missing or insecure', async () => {
  const send = vi.fn();
  vi.stubGlobal('fetch', send);
  await expect(annotateDeploy({ ...env, ACTIONS_ID_TOKEN_REQUEST_TOKEN: '' }, production)).rejects.toThrow('OIDC unavailable');
  await expect(annotateDeploy({ ...env, ACTIONS_ID_TOKEN_REQUEST_URL: 'http://actions.example' }, production))
    .rejects.toThrow('Invalid GitHub OIDC endpoint');
  expect(send).not.toHaveBeenCalled();
});

it('checks creation even after a successful HTTP response', async () => {
  const send = vi.fn()
    .mockResolvedValueOnce(Response.json({ value: 'runner' }))
    .mockResolvedValueOnce(Response.json({ access_token: 'workload' }))
    .mockResolvedValueOnce(Response.json({ results: [] }))
    .mockResolvedValueOnce(Response.json({ detail: 'private response' }));
  vi.stubGlobal('fetch', send);
  await expect(annotateDeploy(env, production)).rejects.toThrow(/^PostHog did not confirm the annotation$/);
  expect(send.mock.calls[3][0]).toBe('https://us.posthog.com/api/projects/831593/annotations/');
});
