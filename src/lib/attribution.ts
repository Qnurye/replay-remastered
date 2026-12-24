import { campaigns, channels, contents, mediums, referrals, type attributionMethods } from './metric-fields';
import { SITE_ORIGIN } from './season';

type Channel = typeof channels[number];
export type Touch = {
  ref: typeof referrals[number];
  utm_source?: Channel;
  utm_campaign?: typeof campaigns[number];
  utm_medium?: typeof mediums[number];
  utm_content?: typeof contents[number];
};

const sources = {
  'v2ex.com': 'v2ex', 'okjike.com': 'jike', 'jikeapp.com': 'jike', 'x.com': 'x', 'twitter.com': 'x',
  't.co': 'x', 'news.ycombinator.com': 'hn', 'github.com': 'github', 'sspai.com': 'sspai',
  'weixin.qq.com': 'wechat', 'xiaohongshu.com': 'xhs', 'xhslink.com': 'xhs', 'weibo.com': 'weibo',
  'reddit.com': 'reddit', 'redd.it': 'reddit', 'producthunt.com': 'producthunt', 't.me': 'telegram',
  'telegram.org': 'telegram', 'google.com': 'google', 'google.com.hk': 'google', 'google.co.jp': 'google',
  'bing.com': 'bing', 'baidu.com': 'baidu', 'duckduckgo.com': 'duckduckgo', 'zhihu.com': 'zhihu',
  'douban.com': 'douban', 'bilibili.com': 'bilibili', 'douyin.com': 'douyin', 'juejin.cn': 'juejin',
  'coolapk.com': 'coolapk', 'bsky.app': 'bluesky', 'threads.net': 'threads', 'threads.com': 'threads',
  'instagram.com': 'instagram', 'facebook.com': 'facebook', 'linkedin.com': 'linkedin',
  'youtube.com': 'youtube', 'discord.com': 'discord', 'whatsapp.com': 'whatsapp',
  'chatgpt.com': 'chatgpt', 'perplexity.ai': 'perplexity',
} as const satisfies Record<string, Channel>;

export const referralDomains = Object.keys(sources) as (keyof typeof sources)[];
const aliases = new Map<string, Channel>([
  ['xiaohongshu', 'xhs'], ['rednote', 'xhs'], ['weixin', 'wechat'], ['wx', 'wechat'],
  ['twitter', 'x'], ['hackernews', 'hn'], ['ph', 'producthunt'], ['tg', 'telegram'], ['bsky', 'bluesky'],
]);

function domainFor(referrer: string) {
  if (!referrer) return;
  try {
    const url = new URL(referrer);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
    return referralDomains.find(domain => url.hostname === domain || url.hostname.endsWith('.' + domain));
  } catch {}
}

export function referralFor(referrer: string): Touch['ref'] {
  return entryAttribution('', referrer, false, '').touch.ref;
}

export function safeTouch(value: unknown): Touch | undefined {
  if (!value || typeof value !== 'object' || !('ref' in value)) return;
  const raw = value as Touch;
  const ref = referrals.find(v => v === raw.ref);
  if (!ref) return;
  return {
    ref,
    utm_source: channels.find(v => v === raw.utm_source),
    utm_medium: mediums.find(v => v === raw.utm_medium),
    utm_campaign: campaigns.find(v => v === raw.utm_campaign),
    utm_content: contents.find(v => v === raw.utm_content),
  };
}

function sourceTag(params: URLSearchParams, name: string) {
  const values = params.getAll(name);
  if (values.length !== 1) return;
  const key = values[0].toLowerCase();
  return channels.find(v => v === key) ?? aliases.get(key);
}

function tagsFor(params: URLSearchParams) {
  function tag<T extends string>(key: string, allowed: readonly T[]) {
    const values = params.getAll(key);
    if (values.length === 1) return allowed.find(value => value === values[0].toLowerCase());
  }
  return {
    utm_source: sourceTag(params, 'utm_source'),
    utm_campaign: tag('utm_campaign', campaigns),
    utm_medium: tag('utm_medium', mediums),
    utm_content: tag('utm_content', contents),
  };
}

export function campaignTags(search: string) {
  return tagsFor(new URLSearchParams(search));
}

export function attribution(search: string, referrer: string, poster: boolean): Touch {
  return entryAttribution(search, referrer, poster, '').touch;
}

export function inApp(ua: string): Channel | undefined {
  if (/MicroMessenger/i.test(ua)) return 'wechat';
  if (/XiaoHongShu|RedApp/i.test(ua)) return 'xhs';
  if (/Weibo/i.test(ua)) return 'weibo';
  if (/Instagram/i.test(ua)) return 'instagram';
  if (/FBAN|FBAV/i.test(ua)) return 'facebook';
}

export function entryAttribution(search: string, referrer: string, poster: boolean, userAgent: string) {
  const params = new URLSearchParams(search);
  const tags = tagsFor(params);
  const referrer_domain = poster ? undefined : domainFor(referrer);
  function source(ref: Touch['ref'], ref_method: typeof attributionMethods[number]) {
    return { touch: { ref, ...tags }, ref_method, referrer_domain };
  }

  if (poster) {
    tags.utm_source = undefined;
    return source('poster', 'poster');
  }
  if (tags.utm_source) return source(tags.utm_source, 'utm');
  const link = sourceTag(params, 'ref');
  if (link) return source(link, 'link');
  if (referrer_domain) return source(sources[referrer_domain], 'referrer');
  const embedded = inApp(userAgent);
  if (embedded) return source(embedded, 'in-app');
  return !referrer || referrer.startsWith(SITE_ORIGIN + '/') ? source('direct', 'direct') : source('other', 'other');
}
