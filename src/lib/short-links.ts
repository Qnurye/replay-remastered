import type { channels } from './metric-fields';

export const linkChannels = {
  am: 'threads',
  x: 'x',
  v: 'v2ex',
  j: 'jike',
  b: 'bonjour',
  w: 'wechat',
  s: 'sspai',
  a: 'appinn',
} as const satisfies Record<string, typeof channels[number]>;

export type LinkCode = keyof typeof linkChannels;
export const linkCodes = Object.keys(linkChannels) as LinkCode[];
const links = linkCodes.map(code => ({ code, path: '/' + code }));
export const linkPaths = links.flatMap(({ path }) => [path, path + '/']);

export function channelLink(pathname: string | undefined) {
  return links.find(({ path }) => pathname === path || pathname === path + '/');
}
