import type { BrowserCounter } from './counter-schema';
import { getLocale } from './i18n';
import { attribution, type Metric } from './metrics';
import { SITE_ORIGIN, type DemoVariant } from './season';
import { forgetVisitor, visitIdentity } from './visitor';

let campaign = attribution('', '', false);
const startupIssues = new Set<string>();

export function startVisit() {
  startupIssues.clear();
  const fromPoster = window.location.hash === '#26';
  if (fromPoster) history.replaceState(history.state, '', location.pathname + location.search);
  campaign = attribution(location.search, document.referrer, fromPoster);
}

export function countPage(variant?: DemoVariant) {
  if (variant) count({ event: 'page_view', entry: 'demo', demo_variant: variant });
  else count({ event: 'page_view', entry: campaign.ref === 'poster' ? 'poster' : 'home' });
}

export function canCount() {
  if (import.meta.env.VITE_ENABLE_COUNTERS !== 'true' || typeof window === 'undefined' || window.location.origin !== SITE_ORIGIN) return false;
  if (navigator.doNotTrack === '1' || ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl)) {
    forgetVisitor();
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
    const body: BrowserCounter = {
      ...metric, ...campaign, locale: getLocale(), identity: visitIdentity(),
      ipad: ipad || undefined, build: import.meta.env.VITE_BUILD_SHA || undefined,
    };
    void fetch('/c', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      mode: 'same-origin',
      referrerPolicy: 'origin',
      redirect: 'error',
      keepalive: true,
    }).catch(() => {});
  } catch {}
}
