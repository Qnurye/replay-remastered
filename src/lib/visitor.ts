import { safeTouch, type Touch } from './attribution';

const storageKey = 'replay-rewritten:visitor:v1';
const day = 24 * 60 * 60 * 1000;
const sessionIdle = 30 * 60 * 1000;
const visitorLifetime = 30 * day;
const visitorPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const sessionPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

interface StoredVisit {
  visitor: string;
  created: number;
  session: string;
  active: number;
  first?: Touch;
  last?: Touch;
}

let memory: StoredVisit | undefined;

function newSession(now: number) {
  const time = now.toString(16).padStart(12, '0');
  return time.slice(0, 8) + '-' + time.slice(8) + '-7' + crypto.randomUUID().slice(15);
}

function readVisit(): StoredVisit | undefined {
  if (memory) return memory;
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (saved) return JSON.parse(saved);
  } catch {
    return;
  }
}

export function isCurrentVisitor(id: string | undefined) {
  const saved = readVisit();
  return !!id && saved?.visitor === id && Number.isSafeInteger(saved.created)
    && saved.created <= Date.now() && Date.now() - saved.created < visitorLifetime;
}

export function forgetVisitor() {
  memory = undefined;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {}
}

export function visitIdentity() {
  return visitContext().identity;
}

export function visitContext(entry?: Touch) {
  const now = Date.now();
  const saved = readVisit();
  const valid = saved && typeof saved.visitor === 'string' && visitorPattern.test(saved.visitor)
    && Number.isSafeInteger(saved.created) && saved.created <= now && now - saved.created < visitorLifetime;
  const visitor = valid ? saved.visitor : crypto.randomUUID();
  const created = valid ? saved.created : now;
  const started = valid && typeof saved.session === 'string' && sessionPattern.test(saved.session)
    ? parseInt(saved.session.slice(0, 13).replace('-', ''), 16) : NaN;
  const continuing = valid && Number.isSafeInteger(saved.active) && saved.active >= started && saved.active <= now
    && started >= created && now - started < day && now - saved.active < sessionIdle;
  const session = continuing ? saved.session : newSession(now);
  const first = (valid && safeTouch(saved.first)) || entry;
  const known = entry && entry.ref !== 'direct' && entry.ref !== 'other';
  const last = known ? entry : (valid && safeTouch(saved.last)) || undefined;
  const visit = { visitor, created, session, active: now, first, last };
  const touches = { first_touch: first, last_touch: last };
  if (!memory) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(visit));
      return { identity: { visitor, session, scope: 'browser' as const }, ...touches };
    } catch {}
  }
  memory = visit;
  return { identity: { visitor, session, scope: 'page' as const }, ...touches };
}
