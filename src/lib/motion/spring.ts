export type SpringTuning = { dampingRatio: number; response: number };
export const tap = { dampingRatio: 0.85, response: 0.42 };

export function createSpring(value: number) {
  return { value, target: value, velocity: 0, active: false, tuning: tap };
}

export type Spring = ReturnType<typeof createSpring>;

export function retargetSpring(s: Spring, target: number, tuning: SpringTuning) {
  s.target = target;
  s.tuning = tuning;
  s.active = s.value !== target || s.velocity !== 0;
}

export function stepSpring(s: Spring, dt: number, displacement = 0.0001, speed = 0.001) {
  if (!s.active || dt <= 0) return;
  const { response, dampingRatio: z } = s.tuning;
  const omega = 2 * Math.PI / response;
  const decay = z * omega;
  const x = s.value - s.target;
  const v = s.velocity;
  const b = v + decay * x;
  let offset: number;
  if (z > 1) {
    const delta = omega * Math.sqrt(z * z - 1);
    const slow = (x + b / delta) * 0.5 * Math.exp((delta - decay) * dt);
    const fast = (x - b / delta) * 0.5 * Math.exp((-delta - decay) * dt);
    offset = slow + fast;
    s.velocity = delta * (slow - fast) - decay * offset;
  } else {
    const frequency = omega * Math.sqrt(1 - z * z);
    const sine = frequency ? Math.sin(frequency * dt) / frequency : dt;
    const cosine = Math.cos(frequency * dt);
    const envelope = Math.exp(-decay * dt);
    offset = envelope * (x * cosine + b * sine);
    s.velocity = envelope * (b * cosine - x * frequency * frequency * sine) - decay * offset;
  }
  s.active = Math.abs(offset) >= displacement || Math.abs(s.velocity) >= speed;
  s.value = s.active ? s.target + offset : s.target;
  if (!s.active) s.velocity = 0;
}
