import { getLocale } from './i18n';
import { referralFor, type ClientIssue, type Metric, type Referral } from './metrics';
import { SITE_ORIGIN } from './season';

let ref: Referral = 'direct';
const startupIssues = new Set<ClientIssue>();

export function startVisit() {
  startupIssues.clear();
  const fromPoster = window.location.hash === '#26';
  if (fromPoster) history.replaceState(history.state, '', location.pathname + location.search);
  ref = fromPoster ? 'poster' : referralFor(document.referrer);
}

export function count(metric: Metric) {
  if (import.meta.env.VITE_ENABLE_COUNTERS !== 'true' || typeof window === 'undefined') return;
  if (window.location.origin !== SITE_ORIGIN || navigator.doNotTrack === '1' ||
      ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl)) return;
  if (metric.event === 'client_error' && (metric.issue === 'musickit-init' || metric.issue === 'module-load')) {
    if (startupIssues.has(metric.issue)) return;
    startupIssues.add(metric.issue);
  }
  void fetch('/c', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...metric, ref, locale: getLocale() }),
    credentials: 'omit',
    mode: 'same-origin',
    referrerPolicy: 'origin',
    redirect: 'error',
    keepalive: true,
  }).catch(() => {});
}
