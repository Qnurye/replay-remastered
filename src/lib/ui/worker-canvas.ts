export function mountWorkerCanvas(
  host: HTMLElement,
  createWorker: () => Worker,
  connect: (canvas: HTMLCanvasElement, worker?: Worker) => (() => void) | undefined,
) {
  let disconnect: (() => void) | undefined;
  let worker: Worker | undefined;

  function stop() {
    disconnect?.();
    disconnect = undefined;
    worker?.terminate();
    worker = undefined;
    host.replaceChildren();
  }

  function mount(offscreen: boolean) {
    stop();
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    host.append(canvas);
    try {
      if (offscreen && typeof canvas.transferControlToOffscreen === 'function' && typeof Worker !== 'undefined') {
        worker = createWorker();
        worker.onerror = () => {
          if (canvas.parentElement === host) mount(false);
        };
        worker.addEventListener('message', ({ data }) => {
          if (data === 'unavailable' && canvas.parentElement === host) mount(false);
        });
      }
      disconnect = connect(canvas, worker);
      if (!disconnect) stop();
    } catch {
      if (worker || offscreen) mount(false);
      else stop();
    }
  }

  mount(true);
  return stop;
}
