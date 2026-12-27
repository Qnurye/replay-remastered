import type { BrowserCounter } from './counter-schema';
import { getLocale } from './i18n';
import { entryAttribution } from './attribution';
import { deliver, discardDeliveries } from './counter-delivery';
import type { Metric } from './metrics';
import { SITE_ORIGIN, type DemoVariant } from './season';
import { channelLink, type LinkCode } from './short-links';
import { forgetVisitor, visitContext } from './visitor';

let campaign = entryAttribution('', '', false, '');
let linkCode: LinkCode | undefined;
let kind: 'home' | 'poster' | DemoVariant | undefined;
let pageId: string | undefined;
let optedOut = false;

export function currentPageId() {
  return pageId ??= crypto.randomUUID();
}

const startupIssues = new Set<string>();

export function startVisit() {
  startupIssues.clear();
  optedOut = false;
  linkCode = channelLink(location.pathname)?.code;
  const fromPoster = !linkCode && window.location.hash === '#26';
  if (fromPoster) history.replaceState(history.state, '', location.pathname + location.search);
  pageId = undefined;
  kind = undefined;
  campaign = entryAttribution(location.search, document.referrer, fromPoster, navigator.userAgent ?? '');
}

export function countPage(variant?: DemoVariant) {
  optedOut = false;
  kind = variant ?? (campaign.touch.ref === 'poster' ? 'poster' : 'home');
  if (variant) count({ event: 'page_view', entry: 'demo', demo_variant: variant });
  else count({ event: 'page_view', entry: campaign.touch.ref === 'poster' ? 'poster' : 'home' });
}

export function canCount() {
  if (import.meta.env.VITE_ENABLE_COUNTERS !== 'true' || typeof window === 'undefined' || window.location.origin !== SITE_ORIGIN) return false;
  if (optedOut) return false;
  if (navigator.doNotTrack === '1' || ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl)) {
    optedOut = true;
    discardDeliveries();
    forgetVisitor();
    pageId = undefined;
    return false;
  }
  return true;
}

export function count(metric: Metric) {
  if (!canCount()) return;
  if (metric.event === 'client_error' && (metric.issue === 'musickit-init' || metric.issue === 'module-load')) {
    const key = metric.issue + '-' + metric.component;
    if (startupIssues.has(key)) return;
    startupIssues.add(key);
  }
  try {
    const ipad = navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent);
    const { touch, ref_method, referrer_domain } = campaign;
    const visit = visitContext(metric.event === 'page_view' ? touch : undefined);
    const body: BrowserCounter = {
      ...metric, ...touch, ...visit, locale: getLocale(),
      page_kind: kind, page_id: currentPageId(), ref_method, referrer_domain, link_code: linkCode,
      ipad: ipad || undefined, build: import.meta.env.VITE_BUILD_SHA || undefined,
    };
    deliver(body, canCount);
  } catch {}
}
