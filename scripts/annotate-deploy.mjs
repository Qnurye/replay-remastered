import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

async function request(label, url, init) {
  const response = await fetch(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  }).catch(() => { throw new Error(`${label} request failed`); });
  if (!response.ok) throw new Error(`${label} returned HTTP ${response.status}`);
  return response.json().catch(() => { throw new Error(`${label} returned invalid JSON`); });
}

async function workloadToken(env, host, project) {
  if (!env.ACTIONS_ID_TOKEN_REQUEST_URL || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) {
    throw new Error('GitHub OIDC unavailable');
  }
  const github = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
  if (github.protocol !== 'https:') throw new Error('Invalid GitHub OIDC endpoint');
  github.searchParams.set('audience', host);
  const { value } = await request('GitHub OIDC', github, {
    headers: { Authorization: `Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` },
  });
  if (typeof value !== 'string' || !value) throw new Error('GitHub OIDC token missing');
  const { access_token } = await request('PostHog token exchange', `${host}/oauth/token/`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      subject_token_type: 'urn:ietf:params:oauth:token-type:id_token',
      subject_token: value,
      resource: project,
    }),
  });
  if (typeof access_token !== 'string' || !access_token) throw new Error('PostHog workload token missing');
  return access_token;
}

export async function annotateDeploy(env, { host, projectId }) {
  const verifiedAt = env.DEPLOY_VERIFIED_AT;
  if (!verifiedAt || env.GITHUB_REF !== 'refs/heads/main' || env.GITHUB_EVENT_NAME !== 'push') return 'skipped';
  if (!Number.isSafeInteger(projectId) || projectId < 1 || !['https://us.posthog.com', 'https://eu.posthog.com'].includes(host)) {
    throw new Error('Invalid PostHog project or region');
  }
  const project = `${host}/api/projects/${projectId}`;
  const endpoint = `${project}/annotations/`;
  const run = `https://github.com/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`;
  const content = `Replay production · ${env.GITHUB_SHA.slice(0, 8)} · ${run}`;
  const date_marker = new Date(verifiedAt).toISOString();
  const token = await workloadToken(env, host, project);
  const headers = { Authorization: `Bearer ${token}` };
  const search = new URLSearchParams({ search: run });
  const { results } = await request('Annotation lookup', `${endpoint}?${search}`, { headers });
  if (!Array.isArray(results)) throw new Error('Invalid annotation list');
  if (results.some(item => !item.deleted && item.scope === 'project' && item.content === content)) return 'already recorded';

  const created = await request('Annotation creation', endpoint, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, date_marker, scope: 'project', creation_type: 'GIT' }),
  });
  if (!created?.id) throw new Error('PostHog did not confirm the annotation');
  return 'created';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const config = JSON.parse(await readFile(new URL('../posthog.json', import.meta.url), 'utf8'));
    console.log('PostHog deployment annotation', await annotateDeploy(process.env, config));
  } catch (error) {
    console.warn(`::warning::PostHog annotation failed. ${error.message}`);
    process.exitCode = 1;
  }
}
