const pendingKey = 'replay-remastered:report-mount:v1';
const lifetime = 90_000;

export function consumeInterruptedMount() {
  try {
    const value = sessionStorage.getItem(pendingKey);
    if (value === null) return false;
    sessionStorage.removeItem(pendingKey);
    if (window.opener || sessionStorage.getItem(pendingKey) !== null) return false;
    const started = Number(value);
    const age = Date.now() - started;
    return Number.isSafeInteger(started) && age >= 0 && age < lifetime;
  } catch {
    return false;
  }
}

export function watchReportMount() {
  const value = String(Date.now());
  try {
    sessionStorage.setItem(pendingKey, value);
  } catch {
    return;
  }
  let frame: number | undefined;
  const timeout = setTimeout(clear, 5000);
  window.addEventListener('pagehide', clear, { once: true });
  function clear() {
    window.removeEventListener('pagehide', clear);
    clearTimeout(timeout);
    if (frame !== undefined) cancelAnimationFrame(frame);
    try {
      if (sessionStorage.getItem(pendingKey) === value) sessionStorage.removeItem(pendingKey);
    } catch {}
  }
  return {
    clear,
    mounted() {
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(clear);
      });
    },
  };
}

export function lightweightReport() {
  return typeof document !== 'undefined' && document.documentElement?.dataset?.reportRecovery === 'true';
}
