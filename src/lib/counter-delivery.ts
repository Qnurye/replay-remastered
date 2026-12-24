import type { BrowserCounter } from './counter-schema';
import { isCurrentVisitor } from './visitor';

const key = 'replay-rewritten:pending:v1';
const lifetime = 5 * 60000;
const limit = 32;
const retries = [500, 2000, 8000];
type Delivery = { id: string; time: number; body: BrowserCounter; attempt: number };
type Pending = Delivery & { timer?: ReturnType<typeof setTimeout>; sending?: boolean; retryAt?: number };
const queue = new Map<string, Pending>();
let generation = 0;
let stored = false;
let leaving = false;

function persist() {
  try {
    const entries = Array.from(queue.values())
      .filter(item => item.body.identity?.scope === 'browser')
      .map(({ id, time, body, attempt, retryAt }) => ({ id, time, body, attempt, retryAt }));
    stored = entries.length > 0;
    if (stored) window.sessionStorage.setItem(key, JSON.stringify(entries));
    else window.sessionStorage.removeItem(key);
  } catch {}
}

function remove(item: Pending) {
  clearTimeout(item.timer);
  queue.delete(item.id);
  if (stored) persist();
}

export function discardDeliveries() {
  generation++;
  for (const item of queue.values()) clearTimeout(item.timer);
  queue.clear();
  persist();
}

function validTime(time: number) {
  const age = Date.now() - time;
  return Number.isSafeInteger(time) && age >= 0 && age < lifetime;
}

function queueItem(item: Pending, allowed: () => boolean) {
  if (queue.size >= limit) remove(queue.values().next().value!);
  queue.set(item.id, item);
  void transmit(item, allowed);
}

async function transmit(item: Pending, allowed: () => boolean) {
  if (item.sending || !queue.has(item.id)) return;
  if (!allowed() || !validTime(item.time) || (item.body.identity && !isCurrentVisitor(item.body.identity.visitor))) {
    remove(item);
    return;
  }
  clearTimeout(item.timer);
  if (navigator.onLine === false) {
    item.timer = setTimeout(() => remove(item), item.time + lifetime - Date.now());
    persist();
    return;
  }
  if (item.retryAt && item.retryAt > Date.now()) {
    item.timer = setTimeout(() => void transmit(item, allowed), item.retryAt - Date.now());
    return;
  }
  item.sending = true;
  item.attempt++;
  let backoff = 0;
  try {
    const response = await fetch('/c', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Replay-Delivery': item.id,
        'X-Replay-Time': String(item.time),
      },
      body: JSON.stringify(item.body),
      credentials: 'omit', mode: 'same-origin', referrerPolicy: 'origin', redirect: 'error', keepalive: true,
      signal: AbortSignal.timeout?.(10000),
    });
    if (response.status < 500 && response.status !== 429 && response.status !== 408) {
      remove(item);
      return;
    }
    const retryAfter = response.headers.get('Retry-After');
    if (retryAfter) {
      const seconds = Number(retryAfter);
      backoff = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - Date.now() || 0;
    }
  } catch {}
  if (!queue.has(item.id)) return;
  item.sending = false;
  const delay = Math.max(retries[item.attempt - 1] ?? lifetime, backoff);
  if (!allowed() || Date.now() + delay >= item.time + lifetime) {
    remove(item);
    return;
  }
  item.retryAt = Date.now() + delay;
  persist();
  item.timer = setTimeout(() => void transmit(item, allowed), delay);
}

export function deliver(body: BrowserCounter, allowed: () => boolean) {
  queueItem({ id: crypto.randomUUID(), time: Date.now(), body, attempt: 0 }, allowed);
  if (leaving || document.hidden) persist();
}

async function restore(allowed: () => boolean) {
  const current = generation;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return;
    window.sessionStorage.removeItem(key);
    if (raw.length > 350000) return;
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries)) return;
    const { counterSchema } = await import('./counter-schema');
    if (generation !== current || !allowed()) return;
    for (const entry of entries.slice(-limit)) {
      if (!entry || typeof entry.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(entry.id)
        || queue.has(entry.id) || !validTime(entry.time) || !Number.isInteger(entry.attempt)
        || entry.attempt < 0 || entry.attempt > retries.length) continue;
      const parsed = counterSchema.safeParse(entry.body);
      if (!parsed.success || parsed.data.identity?.scope !== 'browser' || !isCurrentVisitor(parsed.data.identity.visitor)) continue;
      const retryAt = Number.isSafeInteger(entry.retryAt) && entry.retryAt < entry.time + lifetime ? entry.retryAt : undefined;
      queueItem({ id: entry.id, time: entry.time, body: parsed.data, attempt: entry.attempt, retryAt }, allowed);
    }
    if (queue.size) persist();
  } catch {}
}

export function startDelivery(allowed: () => boolean) {
  if (!allowed()) return;
  const retry = () => {
    for (const item of queue.values()) if (!item.sending) void transmit(item, allowed);
  };
  const save = () => {
    if (allowed()) persist();
  };
  const visibility = () => {
    if (document.hidden) save();
  };
  const hide = () => {
    leaving = true;
    save();
  };
  const show = () => { leaving = false; };
  window.addEventListener('online', retry);
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', show);
  document.addEventListener('visibilitychange', visibility);
  void restore(allowed);
  return () => {
    window.removeEventListener('online', retry);
    leaving = false;
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', show);
    document.removeEventListener('visibilitychange', visibility);
  };
}
