export function createWebGLFrameLoop(
  gl: WebGL2RenderingContext,
  draw: (now: number) => number,
  worker: boolean,
) {
  const fences: WebGLSync[] = [];
  let pending: number | undefined;
  let awake = false;
  let previous = -Infinity;
  let interval = 0;

  function request() {
    if (!awake || pending !== undefined) return;
    pending = worker
      ? self.setTimeout(() => frame(performance.now()), Math.max(0, previous + interval - performance.now()))
      : requestAnimationFrame(frame);
  }

  function frame(now: number) {
    pending = undefined;
    if (gl.isContextLost()) return;
    while (fences.length && gl.clientWaitSync(fences[0], 0, 0) !== gl.TIMEOUT_EXPIRED) {
      gl.deleteSync(fences.shift()!);
    }
    previous = now;
    if (fences.length >= 2) {
      request();
      return;
    }
    const targetFps = draw(now);
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (fence) fences.push(fence);
    gl.flush();
    interval = 1000 / (targetFps || 120);
    if (targetFps) request();
  }

  function setAwake(next: boolean) {
    awake = next;
    if (awake) request();
    else if (pending !== undefined) {
      if (worker) clearTimeout(pending);
      else cancelAnimationFrame(pending);
      pending = undefined;
    }
  }

  return {
    request,
    setAwake,
    destroy() {
      setAwake(false);
      for (const fence of fences) gl.deleteSync(fence);
    },
  };
}
