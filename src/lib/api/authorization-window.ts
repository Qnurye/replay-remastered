import type { AuthorizationInstance } from './authorization-observer';

export interface AuthorizationRequest extends AuthorizationInstance {
  authorize(): Promise<string | undefined>;
}

const appleOrigin = 'https://authorize.music.apple.com';
const loginUrl = appleOrigin + '/woa?';
const popupName = 'apple-music-service-view';
const retired = new WeakSet<MessageEventSource>();
const pending = new WeakMap<AuthorizationRequest, number>();
let removePreviousListener: (() => void) | undefined;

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

export function loginWindow(instance: AuthorizationRequest, signal: AbortSignal) {
  let tab: Window | null | undefined;
  let receivedReply = false;
  let verifyingAccount = false;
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
      if (target !== popupName || !String(url).startsWith(loginUrl)) {
        return Reflect.apply(nativeOpen, this, args);
      }
      tab = Reflect.apply(nativeOpen, this, [url, '_blank', ...features]);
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
      if (!tab || event.source !== tab || event.origin !== appleOrigin) return;
      const method = event.data?.method ?? event.data;
      if (method === 'authorize') verifyingAccount = true;
      if (verifyingAccount || method === 'unavailable' || method === 'decline' || method === 'switchUserId') receivedReply = true;
    }, { capture: true, signal });
    const result = authorize();
    pending.set(instance, (pending.get(instance) ?? 0) + 1);
    return result.finally(() => {
      verifyingAccount = false;
      const remaining = (pending.get(instance) ?? 1) - 1;
      if (remaining) pending.set(instance, remaining);
      else pending.delete(instance);
    });
  }

  return { start, fromCurrentWindow, get tab() { return tab; }, get verifyingAccount() { return verifyingAccount; } };
}
