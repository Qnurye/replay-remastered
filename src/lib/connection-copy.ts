import type { MessageKey } from './i18n';
import type { AuthFailure } from './metric-fields';
import type { ReportState } from './types';

type ErrorCode = Extract<ReportState, { kind: 'error' }>['code'];

export interface ConnectionCopy {
  code: ErrorCode;
  title: MessageKey;
  line?: MessageKey;
  offerBrowser?: boolean;
}

export function connectionCopy(result: ErrorCode | 'popup-blocked', failure?: AuthFailure): ConnectionCopy {
  if (result === 'auth-cancelled') return { code: result, title: 'edge.authCancelled' };
  if (result === 'network') return { code: result, title: 'edge.networkError', line: 'edge.networkHint' };
  if (result === 'no-developer-token' && (!failure || failure.auth_reason === 'disabled')) {
    return { code: result, title: 'edge.noToken' };
  }
  const code = 'auth-unavailable';
  const title = 'edge.authUnavailable';
  if (result === 'popup-blocked') return { code, title, line: 'edge.popupHint', offerBrowser: true };
  if (failure?.auth_reason === 'timeout') {
    return { code, title, line: failure.auth_stage === 'authorize' ? 'edge.confirmationHint' : 'edge.timeoutHint' };
  }
  if (failure?.auth_reason === 'unavailable') return { code, title, line: 'edge.unavailableHint' };
  if ((failure?.auth_stage === 'apple-api' || failure?.auth_stage === 'authorize')
    && (failure.auth_reason === 'http-401' || failure.auth_reason === 'http-403')) {
    return { code, title, line: 'edge.sessionHint' };
  }
  if (failure?.auth_reason === 'unsupported' || failure?.auth_reason === 'security') {
    return { code, title, line: 'edge.browserHint', offerBrowser: true };
  }
  if (failure && (failure.auth_stage !== 'authorize' || failure.auth_reason.startsWith('http-')
    || failure.auth_reason === 'invalid-token')) return { code, title, line: 'edge.serviceHint' };
  if (failure?.auth_reason === 'unauthorized' || failure?.auth_reason === 'authorization-error') {
    return { code, title, line: 'edge.confirmationHint' };
  }
  if (failure?.auth_reason === 'denied') return { code, title, line: 'edge.deniedHint' };
  return { code, title, line: 'edge.authHint' };
}
