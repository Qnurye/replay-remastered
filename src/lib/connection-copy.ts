import type { MessageKey } from './i18n';
import type { AuthFailure } from './metric-fields';
import type { ReportState } from './types';

type ErrorCode = Extract<ReportState, { kind: 'error' }>['code'];

export interface ConnectionCopy {
  code: ErrorCode;
  title: MessageKey;
  line?: MessageKey;
  help?: MessageKey;
  offerBrowser?: boolean;
}

function hint({ auth_stage: stage, auth_reason: reason }: AuthFailure): MessageKey {
  if (reason === 'http-429' || reason === 'rate-limited') return 'edge.rateLimitHint';
  if (reason === 'timeout') {
    if (stage === 'authorize') return 'edge.authorizationTimeout';
    if (stage === 'apple-api') return 'edge.summaryTimeout';
    return 'edge.timeoutHint';
  }
  if (stage === 'developer-token' || stage === 'sdk-load' || stage === 'sdk-configure') return 'edge.serviceHint';
  if (reason === 'http-401') return 'edge.sessionHint';
  if (reason === 'http-403' || reason === 'access-denied') return 'edge.accessHint';
  if (reason === 'http-5xx' || reason === 'service-unavailable') {
    return stage === 'apple-api' ? 'edge.summaryBusy' : 'edge.serviceBusy';
  }
  if (stage === 'apple-api') return 'edge.summaryHint';
  switch (reason) {
    case 'denied': return 'edge.deniedHint';
    case 'popup-closed': return 'edge.closedHint';
    case 'aborted': return 'edge.interruptedHint';
    case 'session-changed': return 'edge.changedHint';
    case 'not-allowed': return 'edge.interactionHint';
    case 'unauthorized':
    case 'authorization-error': return 'edge.confirmationHint';
    case 'invalid-developer-token': return 'edge.serviceHint';
    case 'invalid-token':
    case 'missing-user-token': return 'edge.credentialHint';
    case 'account-info': return 'edge.accountHint';
    default: return 'edge.authHint';
  }
}

export function connectionCopy(result: ErrorCode | 'popup-blocked', failure?: AuthFailure): ConnectionCopy {
  const reason = failure?.auth_reason;
  if (result === 'auth-cancelled' && reason !== 'session-changed') return { code: result, title: 'edge.authCancelled' };
  if (result === 'network') {
    return { code: result, title: 'edge.networkError', line: globalThis.navigator?.onLine === false ? 'edge.offlineHint' : 'edge.networkHint' };
  }
  if (result === 'no-developer-token' && (!failure || reason === 'disabled')) {
    return { code: result, title: 'edge.noToken' };
  }
  const code = 'auth-unavailable';
  const title = 'edge.authUnavailable';
  if (result === 'popup-blocked') return { code, title, line: 'edge.popupHint', offerBrowser: true };
  if (reason === 'unavailable') return { code, title, line: 'edge.unavailableHint', help: 'edge.subscriptionHelp' };
  if (reason === 'unsupported' || reason === 'security') {
    return { code, title, line: 'edge.browserHint', offerBrowser: true };
  }
  return { code, title, line: failure ? hint(failure) : 'edge.authHint' };
}
