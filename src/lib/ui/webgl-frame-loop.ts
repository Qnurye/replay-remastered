export function createWebGLFrameLoop(
  gl: WebGL2RenderingContext,
  draw: (now: number) => boolean,
  worker: boolean,
) {
  const fences: WebGLSync[] = [];
  let pending: number | undefined;
  let awake = false;
  let previous = -Infinity;

  function request() {
    if (!awake || pending !== undefined) return;
    pending = worker
      ? self.setTimeout(() => frame(performance.now()), Math.max(0, previous + 1000 / 120 - performance.now()))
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
    const moving = draw(now);
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (fence) fences.push(fence);
    gl.flush();
    if (moving) request();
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
