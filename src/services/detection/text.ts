import {
  area,
  bottom,
  containsRegion,
  crosses,
  gapX,
  gapY,
  grow,
  inside,
  overlap,
  right,
  union,
  type Rect,
  type Region,
  type RegionKind,
} from './regions';

/** Una línea leída en la captura, en píxeles de la imagen original. */
export interface ReadLine {
  text: string;
  words: (Rect & { text: string })[];
}
/** Una palabra con el número de la línea en que se leyó. */
type Word = ReadLine['words'][number] & { line: number };

const letters = (text: string) => text.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1] ?? 0;
/** Si una línea acaba así, su frase sigue en la de debajo. */
const UNFINISHED =
  /(^|\s)(a|al|con|de|del|e|el|en|es|la|las|lo|los|mi|o|para|por|que|se|sin|su|sus|tu|un|una|y)$|,$/i;

/** Las líneas de un programa se parecen a las de un párrafo, pero van sueltas. */
const CODE = /[{}=<>]|;$/;

/** Las palabras por renglones, aunque el lector haya partido alguno en columnas. */
function rowsOf(words: Word[]) {
  const rows: Word[][] = [];
  for (const word of [...words].sort((a, b) => a.y + a.height / 2 - b.y - b.height / 2)) {
    const row = rows.at(-1),
      level = row?.reduce((best, w) => (w.height > best.height ? w : best));
    if (level && gapY(level, word) < -0.5 * Math.min(level.height, word.height)) row!.push(word);
    else rows.push([word]);
  }
  for (const row of rows) row.sort((a, b) => a.x - b.x);
  return rows;
}
const textOf = (words: Word[]) =>
  rowsOf(words)
    .map((row) => row.map((w) => w.text).join(' '))
    .join('\n');
/** El centro de una palabra: dice de qué región es aunque sus bordes no encajen del todo. */
const middle = (w: Rect): Rect => ({
  x: w.x + w.width / 2,
  y: w.y + w.height / 2,
  width: 0,
  height: 0,
});

/** Lo leído dentro de una región cambiada a mano, sin contar lo que es de otra más pequeña. */
export function textIn(region: Region, lines: ReadLine[], regions: Region[]) {
  if (region.kind === 'image' || region.kind === 'frame') return undefined;
  const smaller = regions.filter(
    (r) => r.id !== region.id && r.enabled && area(r) < area(region) && overlap(r, region)
  );
  const words = lines
    .flatMap((read, line) => read.words.map((w): Word => ({ ...w, line })))
    .filter((w) => inside(middle(w), region) && !smaller.some((r) => inside(middle(w), r)));
  return textOf(words) || undefined;
}

/** Une lo leído con las regiones: pone el texto a cada una, añade los textos que faltaban y corrige tipos. */
export function applyText(regions: Region[], lines: ReadLine[]): Region[] {
  const all = lines
    .flatMap(({ words }, line) => words.map((w): Word => ({ ...w, line })))
    // Una letra enorme o aplastada es un trozo de dibujo.
    .filter((w) => {
      const wide = w.width / w.text.length / w.height;
      return !letters(w.text) || (wide > 0.12 && wide < 1.7);
    });
  const unit = median(all.map((w) => w.height));
  let out = regions.map((r) => ({ ...r }));
  let next = Math.max(-1, ...regions.map((r) => r.id)) + 1;
  /** Las palabras de cada región. */
  const bags = new Map<Region, Word[]>();
  /** La región más pequeña que contiene una caja. */
  const home = (box: Rect, among = out) =>
    among
      .filter((r) => inside(box, r))
      .sort((a, b) => area(a) - area(b))
      .at(0);
  const limits = union([...regions, ...all]);
  /** En píxeles enteros y sin salirse de la captura, que llega al menos hasta donde hay algo. */
  function snap(box: Rect): Rect {
    const x = Math.max(0, Math.floor(box.x)),
      y = Math.max(0, Math.floor(box.y));
    return {
      x,
      y,
      width: Math.ceil(Math.min(right(box), right(limits))) - x,
      height: Math.ceil(Math.min(bottom(box), bottom(limits))) - y,
    };
  }
  /** Añade una región, salvo que se cruce con otra. */
  function add(kind: RegionKind, box: Rect, words: Word[] = []) {
    const r: Region = { ...snap(box), kind, id: next++, enabled: true, transcription: '' };
    if (Math.min(r.width, r.height) < 3) return false;
    if (words.length) r.recognized = textOf(words);
    if (out.some((o) => crosses(o, r))) return false;
    bags.set(r, words);
    return out.push(r) > 0;
  }
  /** Una región de texto ajustada a sus palabras y con algo de aire, si cabe. */
  const addText = (words: Word[]) =>
    [2, 1, 0].some((pad) => add('text', grow(union(words), pad), words));

  /* --- De qué región es cada palabra. --- */
  const loose = all.filter((w) => {
    const r = home(middle(w));
    if (!r || r.kind === 'frame' || (r.kind === 'image' && r.height > 3 * unit)) return true;
    if (!bags.get(r)?.push(w)) bags.set(r, [w]);
    return false;
  });
  for (const [r, words] of [...bags]) {
    if (r.kind === 'image') {
      // Los iconos se leen como letras sueltas; dos letras o más ya son una palabra.
      if (letters(textOf(words)) < 2 || area(union(words)) < 0.5 * area(r)) continue;
      if (out.some((o) => o !== r && inside(o, r))) continue;
      r.kind = 'text';
    }
    if (r.kind === 'text') readText(r, words);
    else readControl(r, words);
  }

  function readText(r: Region, words: Word[]) {
    words.sort((a, b) => a.x - b.x);
    const size = median(words.map((w) => w.height));
    if (rowsOf(words).length < 2) {
      // Columnas que el detector juntó y el lector separa. Si el hueco es mayor, hay algo sin leer.
      const cut = words.findIndex((w, i) => {
        const gap = i && gapX(words[i - 1], w);
        return gap > 1.2 * size && gap < 2.2 * size && w.line !== words[i - 1].line;
      });
      if (cut > 0) {
        const x = Math.floor(words[cut].x) - 2,
          end = right(r);
        const rest = words.splice(cut);
        r.width = Math.ceil(right(words.at(-1)!)) + 2 - r.x;
        const other: Region = { ...r, id: next++, x, width: end - x };
        out.push(other);
        bags.set(other, rest);
        readText(other, rest);
      }
      // Un icono pegado al texto: el lector se lo salta.
      const before = words[0].x - r.x,
        after = right(r) - right(words.at(-1)!);
      const icon = (free: number) => free > 0.9 * size && free < 1.8 * size;
      const { x, y, width, height } = r,
        side = (free: number) => Math.round(Math.min(free - 0.3 * size, height)) - 4;
      if (icon(before)) {
        r.x = Math.floor(words[0].x) - 2;
        r.width = x + width - r.x;
        add('image', { x: x + 2, y: y + 2, width: side(before), height: height - 4 });
      } else if (icon(after)) {
        r.width = Math.ceil(right(words.at(-1)!)) + 2 - x;
        const wide = side(after);
        add('image', { x: x + width - 2 - wide, y: y + 2, width: wide, height: height - 4 });
      }
    }
    r.recognized = textOf(words);
  }

  function readControl(r: Region, words: Word[]) {
    const size = median(words.map((w) => w.height));
    let rows = rowsOf(words);
    // Una letra suelta a un lado es el icono del control mal leído.
    if (rows.length < 2)
      for (const at of [0, -1]) {
        const [row] = rows,
          edge = row.at(at)!,
          near = row.at(at ? -2 : 1);
        if (
          near &&
          letters(edge.text) < 2 &&
          !/\d|\+/.test(edge.text) &&
          gapX(edge, near) > 0.6 * size
        )
          rows = [row.filter((w) => w !== edge)];
      }
    words = rows.flat();
    bags.set(r, words);
    const text = textOf(words);
    // La marca de una casilla no es un texto.
    if (r.kind === 'rectangle' && letters(text) < 2) return;
    r.recognized = text;
    const box = union(words),
      ml = box.x - r.x,
      mr = right(r) - right(box),
      centered = Math.abs(ml - mr) <= Math.max(4, 0.15 * (ml + mr)),
      short = words.length < 5;
    if (rows.length > 1) {
      const even = words.every((w) => w.height < 1.7 * size && w.height > 0.4 * size);
      // Varias líneas con sitio debajo son un área de texto; dos centradas y cortas, un botón.
      const roomy = even && ml < 3 * size && bottom(r) - bottom(box) > box.y - r.y;
      if (r.kind !== 'select' && !(centered && short) && !(roomy && r.kind !== 'button'))
        r.kind = 'frame';
      else if (r.kind === 'input') r.kind = roomy ? 'textarea' : 'button';
    } else if (r.kind === 'button') {
      if (/\S@\S+\./.test(text)) r.kind = 'input';
      // Un botón no dice frases: es un aviso.
      else if (words.length > 6 || (!short && /\.$/.test(text))) r.kind = 'frame';
    } else if (r.kind === 'input' || r.kind === 'rectangle') {
      if (centered && short) r.kind = 'button';
      else if (r.kind === 'rectangle') r.kind = r.width > 3 * r.height ? 'input' : 'frame';
    }
    if (r.kind !== 'frame') return;
    delete r.recognized;
    rows.forEach(addText);
  }

  /* --- Textos que faltaban. --- */
  /** Si una palabra sigue a otra. El lector parte renglones y a veces junta columnas de una tabla. */
  const follows = (a: Word, b: Word) =>
    gapY(a, b) < -0.5 * Math.min(a.height, b.height) &&
    gapX(a, b) < (a.line === b.line ? 1.2 : 0.7) * Math.max(a.height, b.height);
  const pieces: Word[][] = [];
  for (const w of loose.sort((a, b) => a.x - b.x)) {
    const piece = pieces.find((p) => follows(p.at(-1)!, w));
    if (piece) piece.push(w);
    else pieces.push([w]);
  }
  for (const words of pieces) {
    const box = union(words);
    // Si continúa un texto que ya estaba, lo completa.
    const start = out.find(
      (r) => r.kind === 'text' && bags.get(r)?.some((a) => words.some((b) => follows(a, b)))
    );
    if (start) {
      const place = snap(union([start, grow(box, 1)]));
      if (!out.some((o) => o !== start && crosses(o, { ...start, ...place }))) {
        const known = [...bags.get(start)!, ...words];
        bags.set(start, known);
        Object.assign(start, place, { recognized: textOf(known) });
        continue;
      }
    }
    // En una foto grande solo cuenta lo que es claramente una palabra.
    const least = home(box)?.kind === 'image' ? 4 : 2;
    if (words.some((w) => letters(w.text) >= least)) addText(words);
  }

  /* --- Párrafos: líneas seguidas en que la primera palabra no cabía en la de encima. --- */
  const holder = (r: Region) =>
    home(
      r,
      out.filter((o) => containsRegion(o, r))
    );
  const rest = out.filter((r) => r.kind === 'text' && bags.has(r)).sort((a, b) => a.y - b.y);
  while (rest.length) {
    const run = [rest.shift()!];
    for (let k = 0; k < rest.length; k++) {
      const [a, b] = [run.at(-1)!, rest[k]];
      const tall = Math.max(a.height, b.height) - 4,
        step = b.y - a.y;
      if (step > 2.1 * tall + 4) break;
      const aligned = Math.abs(a.x - b.x) <= 3 || Math.abs(a.x + right(a) - b.x - right(b)) <= 6;
      if (!aligned || step < 0.8 * tall || Math.abs(a.height - b.height) > 0.4 * tall) continue;
      if (holder(a) === holder(b)) run.push(...rest.splice(k--, 1));
    }
    const widest = Math.max(...run.map((r) => r.width));
    /** Si una línea sigue a la anterior: 2 seguro, 1 si ya se sabe que es un párrafo. */
    const link = (k: number) => {
      if (k < 1 || k >= run.length) return 0;
      const above = run[k - 1].recognized!,
        below = run[k].recognized!,
        first = rowsOf(bags.get(run[k])!)[0][0],
        many = above.split(' ').length;
      if (run[k - 1].width + first.width + 0.2 * first.height < widest) return 0;
      if (CODE.test(above) || CODE.test(below)) return 0;
      if (UNFINISHED.test(above)) return 2;
      return many > 3 && /^\p{Ll}[^@.]*[^@]?$/u.test(first.text) && !/[.!?:]$/.test(above)
        ? 2
        : Number(many > 2);
    };
    let group = [run[0]],
      sure = false;
    for (let k = 1; k <= run.length; k++) {
      const strong = link(k) > 1;
      if (strong || (link(k) && (sure || link(k + 1) > 1))) {
        group.push(run[k]);
        sure ||= strong;
        continue;
      }
      const [top, ...others] = group;
      const whole = { ...top, ...union(group) };
      if (others.length && !out.some((o) => !group.includes(o) && crosses(o, whole))) {
        whole.recognized = group.map((r) => r.recognized).join('\n');
        out = out.filter((r) => !others.includes(r));
        Object.assign(top, whole);
      }
      group = [run[k]];
      sure = false;
    }
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x || area(b) - area(a));
}
