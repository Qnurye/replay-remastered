import type { AuthorizationInstance } from './authorization-observer';

export interface AuthorizationRequest extends AuthorizationInstance {
  authorize(): Promise<string | undefined>;
}

const appleOrigin = 'https://authorize.music.apple.com';
const loginUrl = appleOrigin + '/woa?';
const popupName = 'apple-music-service-view';
const retired = new WeakSet<MessageEventSource>();
const pending = new WeakMap<AuthorizationRequest, number>();
const accountChecks = new WeakMap<AuthorizationRequest, Promise<string | undefined>>();
let removePreviousListener: (() => void) | undefined;

export function pendingAccountCheck(instance: AuthorizationRequest) {
  return accountChecks.get(instance);
}

function ignoreRetiredWindow(event: MessageEvent) {
  if (event.origin === appleOrigin && event.source && retired.has(event.source) && event.data?.method !== 'close') {
    event.stopImmediatePropagation();
  }
}

export function retireLogin(tab: Window | null | undefined, close: boolean) {
  if (!tab || tab === window) return;
  retired.add(tab);
  try {
    if (close && !tab.closed) tab.close();
  } catch {}
}

function captureLoginListener(target: EventTarget) {
  const listen = target.addEventListener;
  function restore() {
    if (target.addEventListener === capture) target.addEventListener = listen;
  }
  function capture(this: EventTarget, ...args: Parameters<typeof listen>) {
    const [name, listener, options] = args;
    if (this === target && name === 'message' && typeof listener === 'function' && options === undefined) {
      restore();
      removePreviousListener = () => target.removeEventListener(name, listener);
    }
    return Reflect.apply(listen, this, args);
  }
  try {
    target.addEventListener = capture;
    return restore;
  } catch {}
}

export function loginWindow(instance: AuthorizationRequest, signal: AbortSignal, onApproval: () => void) {
  let tab: Window | null | undefined;
  let reload: (() => void) | undefined;
  let receivedReply = false;
  let approved = false;
  let settled = false;
  const overlapping = pending.has(instance);

  function fromCurrentWindow() {
    return !overlapping || receivedReply || !!tab?.closed;
  }

  function authorize() {
    if (window.name === popupName) window.name = '';
    const nativeOpen = window.open;
    let restoreListener: (() => void) | undefined;
    function openLoginTab(this: unknown, ...args: Parameters<typeof nativeOpen>) {
      const [url, target, ...features] = args;
      const address = target === popupName ? String(url) : undefined;
      if (!address?.startsWith(loginUrl)) {
        return Reflect.apply(nativeOpen, this, args);
      }
      const popup = Reflect.apply(nativeOpen, this, [url, '_blank', ...features]);
      tab = popup;
      if (popup && popup !== window) {
        reload = () => {
          reload = undefined;
          popup.location.replace(address);
          try { popup.focus(); } catch {}
        };
      }
      restoreListener = captureLoginListener(window);
      return tab;
    }

    if (typeof nativeOpen !== 'function') return instance.authorize();
    try {
      window.open = openLoginTab;
    } catch {
      return instance.authorize();
    }
    try {
      return instance.authorize();
    } finally {
      restoreListener?.();
      window.open = nativeOpen;
    }
  }

  function start() {
    removePreviousListener?.();
    removePreviousListener = undefined;
    window.addEventListener?.('message', ignoreRetiredWindow, true);
    window.addEventListener?.('message', event => {
      if (settled || !tab || event.source !== tab || event.origin !== appleOrigin) return;
      const method = event.data?.method ?? event.data;
      if (method === 'authorize') {
        approved = true;
        accountChecks.set(instance, result);
        onApproval();
      }
      if (approved || method === 'unavailable' || method === 'decline' || method === 'switchUserId') receivedReply = true;
    }, { capture: true, signal });
    const result = authorize();
    pending.set(instance, (pending.get(instance) ?? 0) + 1);
    return result.finally(() => {
      settled = true;
      if (accountChecks.get(instance) === result) accountChecks.delete(instance);
      const remaining = (pending.get(instance) ?? 1) - 1;
      if (remaining) pending.set(instance, remaining);
      else pending.delete(instance);
    });
  }

  return {
    start,
    fromCurrentWindow,
    get tab() { return tab; },
    get approved() { return approved; },
    get verifyingAccount() { return approved && !settled; },
    get reload() { return signal.aborted || receivedReply || tab?.closed ? undefined : reload; },
  };
}
