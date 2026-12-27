import base from './edgeone.json' with { type: 'json' };
import { linkPaths } from '../src/lib/short-links.ts';

const home = base.headers.find(rule => rule.source === '/');

export default {
  ...base,
  rewrites: linkPaths.map(source => ({ source, destination: '/index.html' })),
  caches: [...base.caches, ...linkPaths.map(source => ({ source, cacheTtl: 0 }))],
  headers: [...base.headers, ...linkPaths.map(source => ({ ...home, source }))],
};
