const client = 'replay-worker/1.0.0';
const retryable = new Set([404, 408, 429, 500, 502, 503, 504]);
const maxElapsed = 20000;

export type CaptureEvent = {
  event: string;
  uuid: string;
  distinct_id: string;
  timestamp: string;
  options: { process_person_profile: false };
  properties: object;
};

function retryAfter(value: string | null) {
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  return Math.max(0, Date.parse(value) - Date.now()) || 0;
}

export async function sendEvents(
  region: 'us' | 'eu', token: string, requestId: string, events: CaptureEvent[],
) {
  const created = Date.now();
  const created_at = new Date(created).toISOString();
  let batch = events;
  for (let attempt = 1; attempt <= 3; attempt++) {
    let wait = 0;
    try {
      const response = await fetch('https://' + region + '.i.posthog.com/i/v1/analytics/events', {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token,
          'User-Agent': client,
          'PostHog-Sdk-Info': client,
          'PostHog-Request-Id': requestId,
          'PostHog-Attempt': String(attempt),
          'PostHog-Request-Timestamp': new Date().toISOString(),
        },
        body: JSON.stringify({ created_at, batch }),
        signal: AbortSignal.timeout(4000),
      });
      wait = retryAfter(response.headers.get('Retry-After'));
      if (response.status !== 200) {
        await response.body?.cancel();
        if (!retryable.has(response.status)) {
          console.warn('PostHog request failed', response.status);
          return;
        }
      } else {
        const body = await response.json() as { results?: Record<string, { result: string }> };
        batch = batch.filter(({ uuid }) => {
          const result = body.results?.[uuid]?.result;
          if (result === 'drop') console.warn('PostHog event unconfirmed');
          return result !== 'ok' && result !== 'warning' && result !== 'drop';
        });
        if (!batch.length) return;
      }
    } catch {}
    const delay = Math.max(wait, (200 + Math.random() * 100) * 2 ** (attempt - 1));
    if (attempt === 3 || Date.now() + delay + 4000 > created + maxElapsed) break;
    await new Promise(resolve => setTimeout(resolve, delay));
  }
  console.warn('PostHog delivery retries exhausted', batch.length);
}
