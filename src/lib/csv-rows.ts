function trimSlice(chunk: string, start: number, end: number): string {
  while (start < end) {
    const code = chunk.charCodeAt(start);
    if (code <= 32 || code === 0xfeff) start++;
    else break;
  }
  while (end > start) {
    const code = chunk.charCodeAt(end - 1);
    if (code <= 32 || code === 0xfeff) end--;
    else break;
  }
  return start === end ? '' : chunk.slice(start, end);
}

interface RowSink {
  record: (row: string[]) => void;
  getNeeded: () => Uint8Array | undefined;
}

export function csvRows(sink: RowSink) {
  const row: string[] = [];
  let field = '';
  let quoted = false;
  let closing = false;
  let delimCode = 0;
  let delimChar = '';

  function write(chunk: string) {
    const len = chunk.length;
    let i = 0;
    let needed = sink.getNeeded();
    while (i < len) {
      if (!quoted && !field && delimCode !== 0 && row.length === 0) {
        const nl = chunk.indexOf('\n', i);
        if (nl >= 0) {
          const lineEnd = nl > i && chunk.charCodeAt(nl - 1) === 13 ? nl - 1 : nl;
          if (lineEnd === i) {
            i = nl + 1;
            continue;
          }
          let pos = i;
          let col = 0;
          let fallback = false;
          let nextQ = chunk.indexOf('"', i);
          if (nextQ >= lineEnd) nextQ = -1;
          while (pos <= lineEnd) {
            if (pos === nextQ) {
              const qEnd = chunk.indexOf('"', pos + 1);
              if (qEnd < 0 || qEnd >= lineEnd) {
                fallback = true;
                break;
              }
              const afterQ = qEnd + 1;
              if (afterQ < lineEnd && chunk.charCodeAt(afterQ) !== delimCode) {
                fallback = true;
                break;
              }
              const keep = !needed || (col < needed.length && needed[col] === 1);
              row[col] = keep ? trimSlice(chunk, pos + 1, qEnd) : '';
              col++;
              if (afterQ >= lineEnd) {
                pos = lineEnd + 1;
                break;
              }
              pos = afterQ + 1;
              nextQ = chunk.indexOf('"', pos);
              if (nextQ >= lineEnd) nextQ = -1;
            } else {
              let sep = chunk.indexOf(delimChar, pos);
              if (sep < 0 || sep > lineEnd) sep = lineEnd;
              if (nextQ >= 0 && nextQ < sep) {
                fallback = true;
                break;
              }
              const keep = !needed || (col < needed.length && needed[col] === 1);
              row[col] = keep ? trimSlice(chunk, pos, sep) : '';
              col++;
              pos = sep + 1;
            }
          }
          if (!fallback) {
            row.length = col;
            sink.record(row);
            row.length = 0;
            if (!needed) needed = sink.getNeeded();
            i = nl + 1;
            continue;
          }
          row.length = 0;
        }
      }

      if (quoted) {
        if (closing) {
          const code = chunk.charCodeAt(i);
          if (code === 34) {
            field += '"';
            closing = false;
            i++;
            continue;
          }
          quoted = false;
          closing = false;
          continue;
        }
        const nextQuote = chunk.indexOf('"', i);
        if (nextQuote < 0) {
          field += chunk.slice(i);
          return;
        }
        if (nextQuote > i) field += chunk.slice(i, nextQuote);
        closing = true;
        i = nextQuote + 1;
        continue;
      }

      const code = chunk.charCodeAt(i);
      if (code === 34) {
        quoted = true;
        i++;
        continue;
      }
      if (delimCode === 0 && (code === 44 || code === 59 || code === 9)) {
        delimCode = code;
        delimChar = String.fromCharCode(code);
      }
      if (code === delimCode || code === 10 || code === 13) {
        row.push(field ? field.trim() : '');
        field = '';
        if (code === 10 || code === 13) {
          sink.record(row);
          row.length = 0;
          if (!needed) needed = sink.getNeeded();
        }
        i++;
        continue;
      }

      const col = row.length;
      const keep = !needed || (col < needed.length && needed[col] === 1);
      const start = i;
      if (delimCode !== 0) {
        while (i < len) {
          const c = chunk.charCodeAt(i);
          if (c === delimCode || c === 10 || c === 13 || c === 34) break;
          i++;
        }
      } else {
        while (i < len) {
          const c = chunk.charCodeAt(i);
          if (c === 44 || c === 59 || c === 9 || c === 10 || c === 13 || c === 34) break;
          i++;
        }
      }

      if (i < len) {
        const next = chunk.charCodeAt(i);
        if (!field && next !== 34) {
          if (delimCode === 0 && (next === 44 || next === 59 || next === 9)) {
            delimCode = next;
            delimChar = String.fromCharCode(next);
          }
          row.push(keep ? trimSlice(chunk, start, i) : '');
          if (next === 10 || next === 13) {
            sink.record(row);
            row.length = 0;
            if (!needed) needed = sink.getNeeded();
          }
          i++;
          continue;
        }
      }
      if (keep) field += chunk.slice(start, i);
    }
  }

  function finish() {
    write('\n');
    if (quoted) throw new Error('CSV 文件中的引号没有闭合。');
  }

  return { write, finish };
}
