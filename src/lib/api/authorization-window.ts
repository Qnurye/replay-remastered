import type { AuthorizationInstance } from './authorization-observer';

export interface AuthorizationRequest extends AuthorizationInstance {
  authorize(): Promise<string | undefined>;
}

const appleOrigin = 'https://authorize.music.apple.com';
const loginUrl = appleOrigin + '/woa?';
const popupName = 'apple-music-service-view';
const retired = new WeakSet<MessageEventSource>();
const pending = new WeakMap<AuthorizationRequest, number>();

function ignoreRetiredWindow(event: MessageEvent) {
  if (event.origin === appleOrigin && event.source && retired.has(event.source) && event.data?.method !== 'close') {
    event.stopImmediatePropagation();
  }
}

export function retireLogin(tab: Window | null | undefined, close: boolean) {
  if (!tab || tab === window) return;
  retired.add(tab);
  window.addEventListener?.('message', ignoreRetiredWindow, true);
  try {
    if (close && !tab.closed) tab.close();
  } catch {}
}

export function loginWindow(instance: AuthorizationRequest, signal: AbortSignal) {
  let tab: Window | null | undefined;
  let receivedReply = false;
  const overlapping = pending.has(instance);

  function fromCurrentWindow() {
    return !overlapping || receivedReply || !!tab?.closed;
  }

  function authorize() {
    if (window.name === popupName) window.name = '';
    const nativeOpen = window.open;
    function openLoginTab(this: unknown, ...args: Parameters<typeof nativeOpen>) {
      const [url, target, ...features] = args;
      if (target !== popupName || !String(url).startsWith(loginUrl)) {
        return Reflect.apply(nativeOpen, this, args);
      }
      tab = Reflect.apply(nativeOpen, this, [url, '_blank', ...features]);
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
      window.open = nativeOpen;
    }
  }

  function start() {
    if (overlapping) {
      window.addEventListener?.('message', event => {
        if (tab && event.source === tab && event.origin === appleOrigin) receivedReply = true;
      }, { capture: true, signal });
    }
    const result = authorize();
    pending.set(instance, (pending.get(instance) ?? 0) + 1);
    return result.finally(() => {
      const remaining = (pending.get(instance) ?? 1) - 1;
      if (remaining) pending.set(instance, remaining);
      else pending.delete(instance);
    });
  }

  return { start, fromCurrentWindow, get tab() { return tab; } };
}
