import { BufferTarget, CanvasSource, Mp4OutputFormat, Output } from 'mediabunny';
import { withCancellation } from '../../timeout';
import { movieConfig } from './config';
import type { MovieScene } from './scene';

export async function encodeMovie(scene: MovieScene, signal: AbortSignal, progress: (fraction: number) => void) {
  signal.throwIfAborted();
  const { width, height, framerate, codec, bitrate } = movieConfig;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  try {
    const draw = scene.painter(canvas);
    let packets = 0;
    const source = new CanvasSource(canvas, {
      codec: 'avc', fullCodecString: codec, bitrate, keyFrameInterval: 2,
      onEncodedPacket: () => { packets++; },
    });
    output.addVideoTrack(source, { frameRate: framerate });
    await withCancellation(output.start(), signal);
    const count = Math.round(scene.duration * framerate);
    let slice = performance.now();
    for (let frame = 0; frame < count; frame++) {
      signal.throwIfAborted();
      draw(frame / framerate);
      await withCancellation(source.add(frame / framerate, 1 / framerate), signal);
      if (performance.now() - slice >= 10) {
        progress((frame + 1) / count);
        await new Promise(resolve => setTimeout(resolve, 0));
        slice = performance.now();
      }
    }
    signal.throwIfAborted();
    source.close();
    await withCancellation(output.finalize(), signal);
    if (!output.target.buffer?.byteLength || packets !== count) throw new Error('Incomplete movie');
    return new Blob([output.target.buffer], { type: 'video/mp4' });
  } finally {
    if (output.state === 'started') void output.cancel().catch(() => {});
    canvas.width = canvas.height = 0;
  }
}
