/** Una línea del archivo: igual, quitada o añadida. */
export interface Line {
  kind: ' ' | '-' | '+';
  text: string;
  /** Número de línea en el archivo de antes y en el de después. */
  before: number;
  after: number;
}

/** Diferencia más corta entre dos textos, línea a línea (algoritmo de Myers). */
export function diffLines(before: string, after: string): Line[] {
  const a = before.split('\n');
  const b = after.split('\n');
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let same = 0;
  while (
    same < a.length - start &&
    same < b.length - start &&
    a[a.length - 1 - same] === b[b.length - 1 - same]
  )
    same++;
  const n = a.length - start - same;
  const m = b.length - start - same;
  const reach = new Map([[1, 0]]);
  const trace: Map<number, number>[] = [];
  search: for (let d = 0; d <= n + m; d++) {
    trace.push(new Map(reach));
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && (reach.get(k - 1) ?? 0) < (reach.get(k + 1) ?? 0));
      let x = down ? (reach.get(k + 1) ?? 0) : (reach.get(k - 1) ?? 0) + 1;
      while (x < n && x - k < m && a[start + x] === b[start + x - k]) x++;
      reach.set(k, x);
      if (x >= n && x - k >= m) break search;
    }
  }
  const middle: Line[] = [];
  let x = n;
  let y = m;
  const line = (kind: Line['kind']) =>
    middle.push({
      kind,
      text: kind === '+' ? b[start + y] : a[start + x],
      before: start + x + 1,
      after: start + y + 1,
    });
  for (let d = trace.length - 1; d >= 0; d--) {
    const known = trace[d];
    const k = x - y;
    const down = k === -d || (k !== d && (known.get(k - 1) ?? 0) < (known.get(k + 1) ?? 0));
    const from = down ? k + 1 : k - 1;
    const fromX = d ? (known.get(from) ?? 0) : 0;
    const fromY = d ? fromX - from : 0;
    while (x > fromX && y > fromY) {
      x--;
      y--;
      line(' ');
    }
    if (!d) break;
    if (down) {
      y--;
      line('+');
    } else {
      x--;
      line('-');
    }
  }
  const equal = (text: string, i: number, shift: number): Line => ({
    kind: ' ',
    text,
    before: i + 1,
    after: i + 1 + shift,
  });
  return [
    ...a.slice(0, start).map((text, i) => equal(text, i, 0)),
    ...middle.reverse(),
    ...a
      .slice(a.length - same)
      .map((text, i) => equal(text, a.length - same + i, b.length - a.length)),
  ];
}

/** Grupos de líneas cambiadas con un poco de contexto alrededor. */
export function hunksOf(lines: Line[], context = 3) {
  const hunks: Line[][] = [];
  let last = -Infinity;
  lines.forEach((line, i) => {
    if (line.kind === ' ') return;
    const from = Math.max(0, i - context, last + 1);
    if (from > last + 1 || !hunks.length) hunks.push([]);
    const hunk = hunks[hunks.length - 1];
    hunk.push(...lines.slice(from, i + 1));
    last = i;
    // El contexto de después se añade solo hasta el siguiente cambio.
    for (let j = i + 1; j <= i + context && lines[j]?.kind === ' '; j++) {
      hunk.push(lines[j]);
      last = j;
    }
  });
  return hunks;
}

const UNFINISHED = '\\ No newline at end of file';
/** Parche en el formato que entienden Git y otras herramientas. */
export function patchOf(path: string, before: string, after: string) {
  if (before === after) return '';
  const complete = (text: string) => text.endsWith('\n');
  const trim = (text: string) => (complete(text) ? text.slice(0, -1) : text);
  const lines = diffLines(trim(before), trim(after));
  const ends = [lines.findLast((l) => l.kind !== '+'), lines.findLast((l) => l.kind !== '-')];
  const range = (hunk: Line[], skip: Line['kind'], side: 'before' | 'after') => {
    const own = hunk.filter((line) => line.kind !== skip);
    return `${own.length ? own[0][side] : hunk[0][side] - 1},${own.length}`;
  };
  const write = (line: Line) => {
    const unfinished =
      (line === ends[0] && line.kind !== '+' && !complete(before)) ||
      (line === ends[1] && line.kind !== '-' && !complete(after));
    return line.kind + line.text + (unfinished ? '\n' + UNFINISHED : '');
  };
  const body = hunksOf(lines).map(
    (hunk) =>
      `@@ -${range(hunk, '+', 'before')} +${range(hunk, '-', 'after')} @@\n` +
      hunk.map(write).join('\n')
  );
  return `--- a/${path}\n+++ b/${path}\n${body.join('\n')}\n`;
}
