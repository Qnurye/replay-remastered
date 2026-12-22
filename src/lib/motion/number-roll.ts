export interface Reel {
  glyphs: string;
  start: number;
  end: number;
}

export interface Digit {
  text: string;
  key: string;
  place: number;
  group: number;
}

export function numberParts(value: string | number, columns = 0) {
  const parts: Array<Digit | { key: string; text: string }> = [];
  let group = 0;
  for (const token of String(value).match(/\d+(?:[.,\u00a0\u202f]\d+)*|\D+/g) ?? []) {
    const digits = token.replace(/\D/g, '');
    if (!digits) {
      parts.push({ key: 'text' + group, text: token });
      continue;
    }
    const amount = Number(digits);
    for (let place = columns - 1; place >= digits.length; place--) {
      parts.push({ key: group + ':' + place, text: '', place, group: amount });
    }
    let place = digits.length;
    for (const text of token) {
      if (/\d/.test(text)) {
        place--;
        parts.push({ key: group + ':' + place, text, place, group: amount });
      } else {
        parts.push({ key: group + '.' + place, text });
      }
    }
    group++;
  }
  return parts;
}

export function initialReel(digit: Digit, from: number, preview = false): Reel {
  const scale = 10 ** digit.place;
  const end = Math.floor(digit.group / scale);
  const start = preview ? end : Math.floor(Math.min(from, digit.group) / scale);
  const steps = start === end && !preview ? 0 : (end - start) % 10 || 10;
  const glyphs = Array.from({ length: steps + 1 }, (_, i) => String((start + i) % 10)).join('');
  return { glyphs, start: 0, end: steps };
}

export function changeReel(before: string, after: string, up: boolean, active?: Reel, progress = 1): Reel {
  const target = after || '\u00a0';
  const position = active ? active.start + (active.end - active.start) * progress : 0;
  const base = Math.floor(position);
  const visible = active ? active.glyphs.slice(base, Math.ceil(position) + 1) : before || '\u00a0';
  const offset = position - base;
  if (up) {
    const glyphs = visible.endsWith(target) ? visible : visible + target;
    return { glyphs, start: offset, end: glyphs.length - 1 };
  }
  const prepend = !visible.startsWith(target);
  return { glyphs: prepend ? target + visible : visible, start: offset + Number(prepend), end: 0 };
}
