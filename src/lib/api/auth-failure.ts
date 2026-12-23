import type { AuthFailure, AuthSignals } from '../metric-fields';

type AuthStage = AuthFailure['auth_stage'];
type AuthReason = AuthFailure['auth_reason'];

export class AppleAuthError extends Error {
  readonly failure: AuthFailure;

  constructor(stage: AuthStage, reason: AuthReason, cause?: unknown) {
    super(stage + ': ' + reason, { cause });
    this.failure = { auth_stage: stage, auth_reason: reason };
  }
}

export function describeMusicKitError(error: unknown): string {
  if (typeof error === 'string') return error;
  if (!error || typeof error !== 'object') return '';
  const record = error as Record<string, unknown>;
  const parts = [record.errorCode, record.reason, record.code, record.name, record.description, record.message]
    .filter((value): value is string => typeof value === 'string' && value !== 'Error' && value.trim().length > 0);
  return [...new Set(parts)].join(': ');
}

export function httpReason(status: number): AuthReason {
  if (status === 401) return 'http-401';
  if (status === 403) return 'http-403';
  if (status === 429) return 'http-429';
  if (status >= 500 && status < 600) return 'http-5xx';
  if (status >= 400 && status < 500) return 'http-4xx';
  return 'invalid-response';
}

export function musicKitReason(error: unknown, status?: AuthSignals['auth_status']): AuthReason {
  const text = describeMusicKitError(error).toLowerCase().replace(/[_-]/g, ' ');
  if (/time ?out|timed out|超时/.test(text)) return 'timeout';
  if (/securityerror/.test(text)) return 'security';
  if (/(popup|pop up|window).{0,24}closed|closed.{0,24}(popup|window)|窗口.*关闭/.test(text)) return 'popup-closed';
  if (/cancel|取消/.test(text)) return 'cancelled';
  if (/(popup|pop up|window).{0,24}block|block.{0,24}(popup|pop up|window)|弹窗.*拦截/.test(text)) return 'popup-blocked';
  if (/notallowederror|not allowed/.test(text)) return 'not-allowed';
  if (/denied|declined|拒绝/.test(text)) return 'denied';
  if (/abort/.test(text)) return 'aborted';
  if (/network|offline|failed to fetch|load failed|internet connection|网络/.test(text)) return 'network';
  if (/not supported|notsupportederror|unsupported/.test(text)) return 'unsupported';
  if (/invalid (developer |music user )?token|token (?:has )?expired/.test(text)) return 'invalid-token';
  if (error && typeof error === 'object' && 'status' in error && typeof error.status === 'number'
    && error.status >= 400 && error.status < 600) return httpReason(error.status);
  if (status === 'denied' || status === 'unavailable') return status;
  if (/unauthori[sz]ed|not authori[sz]ed/.test(text)) return 'unauthorized';
  if (/authorization error|authorization failed|failed to authori[sz]e/.test(text)) return 'authorization-error';
  return 'unknown';
}

export function musicKitFailure(error: unknown) {
  if (error instanceof AppleAuthError) {
    const { auth_reason: reason, auth_stage: stage } = error.failure;
    if (stage === 'authorize' && reason === 'popup-blocked') return 'popup-blocked';
    if (stage === 'authorize' && (reason === 'cancelled' || reason === 'popup-closed')) return 'auth-cancelled';
    if (reason === 'session-changed') return 'auth-cancelled';
    if (reason === 'network') return 'network';
    if (stage === 'developer-token') return 'no-developer-token';
    return 'auth-unavailable';
  }
  const message = describeMusicKitError(error);
  if (/no-developer-token/i.test(message)) return 'no-developer-token';
  const reason = musicKitReason(error);
  if (reason === 'popup-blocked') return 'popup-blocked';
  if (reason === 'cancelled' || reason === 'popup-closed') return 'auth-cancelled';
  if (reason === 'network') return 'network';
  if (reason !== 'unknown' || /musickit|popup|configure|unavailable|授权失败|不可用/i.test(message)) return 'auth-unavailable';
  return 'network';
}
