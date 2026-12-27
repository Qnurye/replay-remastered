import { buttonBank, letterBanks } from './snow-surfaces';
import { snowField, type Snowbank } from './snowpack';

function snowCap({ left, edge, depth }: Snowbank) {
  const path = new Path2D();
  for (let i = 0; i < depth.length;) {
    if (depth[i] < 0.08) {
      i++;
      continue;
    }
    const start = i;
    path.moveTo(left + i - 0.5, edge[i]);
    while (i < depth.length && depth[i] >= 0.08) {
      const y = edge[i] - depth[i];
      const next = depth[i + 1] > 0.08 ? edge[i + 1] - depth[i + 1] : edge[i];
      path.quadraticCurveTo(left + i + 0.5, y, left + i + 1, (y + next) / 2);
      i++;
    }
    path.lineTo(left + i + 0.5, edge[i - 1]);
    for (let j = i - 1; j >= start; j--) path.lineTo(left + j + 0.5, edge[j] + Math.min(0.45, depth[j] / 2));
    path.closePath();
  }
  return path;
}

function snowSprite() {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 32;
  const ctx = sprite.getContext('2d')!;
  const paint = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  paint.addColorStop(0, '#fff');
  paint.addColorStop(0.54, '#f6fcffef');
  paint.addColorStop(0.76, '#e1f2ff88');
  paint.addColorStop(1, '#d6ecff00');
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, 32, 32);
  return sprite;
}

export function mountSnowfall(surface: HTMLElement, heading: HTMLElement, onMelt: () => void) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.className = 'landing-snow';
  canvas.setAttribute('aria-hidden', 'true');
  surface.append(canvas);
  const sprite = snowSprite();
  const buttons = [...surface.querySelectorAll<HTMLElement>('.actions button')];
  const caps = new Map<Snowbank, Path2D>();
  let field: ReturnType<typeof snowField>;
  let frame = 0;
  let previous = 0;
  let snowing = true;
  let paused = true;
  let dirty = true;

  function measure() {
    const origin = surface.getBoundingClientRect();
    const width = Math.max(1, Math.round(origin.width));
    const height = Math.max(1, Math.round(origin.height));
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(2_000_000 / (width * height)));
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    ctx!.setTransform(ratio, 0, 0, ratio, 0, 0);
    const next = snowField(width, height, [
      ...letterBanks(heading, origin),
      ...buttons.map(button => buttonBank(button.getBoundingClientRect(), origin)),
    ]);
    if (field) {
      for (const flake of field.flakes) {
        flake.x *= width / field.width;
        flake.y *= height / field.height;
        next.flakes.push(flake);
      }
    }
    field = next;
    caps.clear();
    dirty = false;
  }

  function paint(context: CanvasRenderingContext2D) {
    context.clearRect(0, 0, field.width + 1, field.height + 1);
    for (const flake of field.flakes) {
      const r = flake.radius * 1.35;
      context.globalAlpha = flake.opacity;
      context.drawImage(sprite, flake.x - r, flake.y - r, 2 * r, 2 * r);
      if (flake.clump) {
        const angle = flake.phase + flake.y / 28;
        context.drawImage(sprite, flake.x + r * (Math.cos(angle) - 0.7), flake.y + r * (Math.sin(angle) - 0.7), 1.4 * r, 1.4 * r);
      }
    }
    context.globalAlpha = 1;
    for (const bank of field.banks) {
      if (!bank.changed) continue;
      caps.set(bank, snowCap(bank));
      bank.changed = false;
    }
    context.translate(0, 0.85);
    context.fillStyle = '#7cacca77';
    for (const path of caps.values()) context.fill(path);
    context.translate(0, -0.85);
    context.fillStyle = '#f7fcff';
    for (const path of caps.values()) context.fill(path);
  }

  function tick(now: number) {
    const elapsed = now - previous;
    if (dirty || elapsed >= 31) {
      if (dirty) measure();
      if (!field.advance(Math.max(0, Math.min(0.06, elapsed / 1000)), snowing)) return onMelt();
      previous = now;
      paint(ctx!);
    }
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(frame);
    if (paused || document.hidden) return;
    previous = performance.now();
    frame = requestAnimationFrame(tick);
  }

  const invalidate = () => { dirty = true; };
  const sizes = new ResizeObserver(invalidate);
  for (const node of [surface, heading, ...buttons]) sizes.observe(node);
  const language = new MutationObserver(invalidate);
  language.observe(heading, { attributes: true, attributeFilter: ['lang'] });
  document.fonts.addEventListener('loadingdone', invalidate);
  document.addEventListener('visibilitychange', sync);
  return {
    update(active: boolean, covered: boolean) {
      snowing = active;
      if (paused === covered) return;
      paused = covered;
      sync();
    },
    destroy() {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      language.disconnect();
      document.fonts.removeEventListener('loadingdone', invalidate);
      document.removeEventListener('visibilitychange', sync);
      canvas.remove();
    },
  };
}
