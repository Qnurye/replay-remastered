import { execFileSync } from 'node:child_process';
import { selectReleases } from './retain-assets.mjs';

function revisions(...flags) {
  return execFileSync('git', ['rev-list', ...flags, 'HEAD^'], { encoding: 'utf8' }).trim().split('\n');
}

const main = process.env.GITHUB_REF === 'refs/heads/main' ? revisions('--first-parent') : [];
const merged = new Set(revisions());
let deployed = [];
try {
  const runs = execFileSync('gh', [
    'run', 'list', '--workflow', 'deploy.yml', '--status', 'success', '--limit', '60', '--json', 'headSha',
  ], { encoding: 'utf8', timeout: 30_000 });
  deployed = JSON.parse(runs).map(run => run.headSha);
} catch {
  console.warn('Deployment history unavailable. Rebuilding from the main branch.');
}
for (const sha of selectReleases(deployed, main, merged)) console.log(sha);
