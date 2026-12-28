import { afterEach, expect, it, vi } from 'vitest';
import { observeAuthorization, type AuthorizationInstance } from '../api/authorization-observer';

afterEach(() => vi.unstubAllGlobals());

function musicKit() {
  const instance = {
    authorizationStatus: 0,
    addEventListener: vi.fn<NonNullable<AuthorizationInstance['addEventListener']>>(),
    removeEventListener: vi.fn<NonNullable<AuthorizationInstance['removeEventListener']>>(),
  };
  const finish = observeAuthorization(instance);
  const [name, notify] = instance.addEventListener.mock.calls[0];
  expect(name).toBe('authorizationStatusDidChange');
  return { instance, notify, finish };
}

it.each([
  [-1, 'unavailable'], [0, 'undetermined'], [1, 'denied'], [2, 'restricted'], [3, 'authorized'],
] as const)('keeps the observed status %i through a reset and detaches once', (status, auth_status) => {
  const { instance, notify, finish } = musicKit();
  notify({ authorizationStatus: status, musicUserToken: 'private', message: 'private' });
  notify({ authorizationStatus: 0 });
  const signals = finish();
  expect(signals).toEqual({ auth_status, auth_status_source: 'event' });
  expect(instance.removeEventListener).toHaveBeenCalledWith('authorizationStatusDidChange', notify);
  notify({ authorizationStatus: 2 });
  expect(finish()).toEqual({ auth_status, auth_status_source: 'event' });
  expect(instance.removeEventListener).toHaveBeenCalledOnce();
});

it('reads the instance during a bare event and keeps the latest specific status', () => {
  const { instance, notify, finish } = musicKit();
  instance.authorizationStatus = 1;
  notify();
  instance.authorizationStatus = 0;
  notify();
  expect(finish()).toEqual({ auth_status: 'denied', auth_status_source: 'snapshot' });

  const next = musicKit();
  next.notify({ status: -1 });
  next.notify(3);
  next.notify(0);
  expect(next.finish()).toEqual({ auth_status: 'authorized', auth_status_source: 'event' });
});

it('reads the final SDK status without installing a listener it cannot remove', () => {
  const instance = { authorizationStatus: 0, addEventListener: vi.fn() };
  const finish = observeAuthorization(instance);
  instance.authorizationStatus = 2;
  expect(finish()).toEqual({ auth_status: 'restricted', auth_status_source: 'snapshot' });
  expect(instance.addEventListener).not.toHaveBeenCalled();
  expect(observeAuthorization({})()).toEqual({});
});

it('drops unrecognized SDK data without inferring cancellation from page changes', () => {
  const browser = new EventTarget();
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', page);
  vi.stubGlobal('navigator', { userActivation: { isActive: false } });
  const { instance, notify, finish } = musicKit();
  instance.authorizationStatus = 99;
  notify({ authorizationStatus: '1', message: 'cancelled' });
  notify({ status: 'denied', musicUserToken: 'private' });
  browser.dispatchEvent(new Event('blur'));
  const signals = finish();
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  expect(signals).toEqual({ auth_activation: false, auth_page: 'blurred' });
});

it('cleans up partial registrations even when SDK methods and getters throw', () => {
  const fail = () => { throw new Error('private'); };
  const removeEventListener = vi.fn(fail);
  const finish = observeAuthorization({
    get authorizationStatus(): number { return fail(); },
    addEventListener: fail,
    removeEventListener,
  });
  expect(finish()).toEqual({});
  expect(removeEventListener).toHaveBeenCalledOnce();
});
