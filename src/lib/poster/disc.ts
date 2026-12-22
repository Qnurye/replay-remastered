interface Disc {
  x: number;
  y: number;
  radius: number;
  material: 'vinyl' | 'optical';
  label?: string;
}

const prism = [
  [0, '#9194a8'], [0.05, '#e6eef0'], [0.075, '#bbbfce'], [0.101, '#fefcff'],
  [0.117, '#afa3eb'], [0.13, '#61cdef'], [0.143, '#b2fcd3'], [0.15, '#fef995'],
  [0.162, '#ffb5ce'], [0.18, '#edf2fa'], [0.21, '#a1a1b2'], [0.263, '#f6f3ef'],
  [0.32, '#7d8498'], [1, '#9194a8'],
] as const;

const vinyl = [
  [0, '#141416'], [0.12, '#28282c'], [0.155, '#56565c'],
  [0.2, '#1d1d20'], [0.3, '#0a0a0c'], [0.41, '#36363a'],
] as const;

export function paintDisc(ctx: CanvasRenderingContext2D, { x, y, radius, material, label }: Disc) {
  const optical = material === 'optical';
  function circle(r: number) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.save();
  circle(radius);
  ctx.shadowColor = label ? 'rgba(0,0,0,.45)' : 'rgba(0,0,0,.32)';
  ctx.shadowBlur = label ? 32 : 24;
  ctx.shadowOffsetY = label ? 18 : 12;
  ctx.fillStyle = optical ? '#d6d9e3' : '#111114';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  if (typeof ctx.createConicGradient === 'function') {
    const gloss = ctx.createConicGradient(optical ? -1.1 : -Math.PI / 2, x, y);
    if (optical) {
      for (const [offset, color] of prism) gloss.addColorStop(offset, color);
    } else {
      for (const start of [0, 0.5]) {
        for (const [offset, color] of vinyl) gloss.addColorStop(start + offset, color);
      }
      gloss.addColorStop(1, vinyl[0][1]);
    }
    ctx.fillStyle = gloss;
    ctx.fill();
  }
  const depth = Math.min(radius * 0.65, optical ? 15 : label ? radius : 100);
  for (let inset = 2; inset < depth; inset += 2) {
    circle(radius - inset);
    ctx.lineWidth = inset === 2 || (!optical && inset % 44 === 0) ? 1.8 : 1;
    ctx.strokeStyle = inset === 2 ? '#ffffff55' : inset % 4 ? '#ffffff13' : '#00000066';
    ctx.stroke();
  }
  if (label) {
    circle(radius * 0.307);
    ctx.fillStyle = label;
    ctx.fill();
    ctx.strokeStyle = '#ffffff33';
    ctx.stroke();
    circle(radius / 35);
    ctx.fillStyle = '#0b0b0c';
    ctx.fill();
  }
  ctx.restore();
}
