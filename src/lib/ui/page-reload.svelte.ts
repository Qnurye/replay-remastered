import { onDestroy } from 'svelte';

export function usePageReload() {
  let pending = $state(false);
  let retry: ReturnType<typeof setTimeout> | undefined;

  function reset() {
    clearTimeout(retry);
    window.removeEventListener('pageshow', reset);
    pending = false;
  }

  function request() {
    if (pending) return;
    pending = true;
    window.addEventListener('pageshow', reset, { once: true });
    retry = setTimeout(reset, 10_000);
    try {
      location.reload();
    } catch {
      reset();
    }
  }

  onDestroy(reset);
  return { get pending() { return pending; }, request };
}
