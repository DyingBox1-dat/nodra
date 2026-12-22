import { findBlobs } from './blobs';
import { contrast, rgb } from './pixels';
import { area, bottom, gapX, gapY, inside, right, union, type Rect } from './regions';
import type { Surfaces } from './surfaces';

/** Tinta que va junta: un trazo, luego una palabra y al final una línea. */
export interface Ink extends Rect {
  owner: number;
  /** Lo que destaca sobre su fondo. */
  tone: number;
  count: number;
  /** Más o menos, las letras y palabras que tendría si es un texto. */
  letters: number;
  words: number;
  /** Trozos que no se pisan en horizontal. */
  chunks: number;
  parts: Ink[];
  /** Hacia dónde apunta, si es una punta de flecha como la de un desplegable. */
  arrow?: 'down' | 'up' | 'right' | 'left';
  /** Es un contorno sin relleno, como el de un grupo de opciones. */
  hollow?: boolean;
  /** Tiene la silueta y el tamaño de un interruptor. */
  toggle?: boolean;
}

export const median = (values: number[], at = 0.5) =>
  values.sort((a, b) => a - b)[Math.floor(values.length * at)] ?? 0;

/** Junta los elementos que cumplen una condición entre sí, directamente o a través de otros. */
export function cluster<T extends Rect>(items: T[], joined: (a: T, b: T) => boolean) {
  items.sort((a, b) => a.x - b.x);
  const parent = items.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  // Solo se comparan los que están cerca, por franjas: una foto puede tener cien mil motas.
  const bands: number[][] = [];
  items.forEach((b, j) => {
    const pad = 8 + 0.3 * b.height;
    for (let k = Math.max(0, (b.y - pad) >> 6); k <= (bottom(b) + pad) >> 6; k++) {
      const near = (bands[k] ?? []).filter((i) => right(items[i]) + 200 >= b.x);
      for (const i of near) if (joined(items[i], b)) parent[root(j)] = root(i);
      near.push(j);
      bands[k] = near;
    }
  });
  const groups = new Map<number, T[]>();
  items.forEach((item, i) => {
    const group = groups.get(root(i));
    if (group) group.push(item);
    else groups.set(root(i), [item]);
  });
  return [...groups.values()];
}

/** Separa la tinta en líneas de texto, iconos y dibujos grandes. */
export function readInk(image: ImageData, { ink, depth, boxes }: Surfaces) {
  const { width: w, height: h, data } = image;

  /** Los trazos sueltos. */
  function trace() {
    const { ids, list } = findBlobs(ink, w, h, 0, 2);
    const found = list.flatMap(({ x, y, width, height, count, value }, i): Ink[] => {
      const long = Math.max(width, height);
      // Las líneas que separan filas no se proponen: se quedan con su ficha.
      if (!i || (long > 16 && long > 12 * Math.min(width, height))) return [];
      const has = (px: number, py: number) => ids[py * w + px] === i;
      let tone = 0;
      for (let k = 0; k < 97; k++) {
        const [px, py] = [x + ((k * 7) % width), y + ((k * 11) % height)];
        if (has(px, py)) tone = Math.max(tone, depth[py * w + px]);
      }
      /** Píxel a cierta distancia de un lado: 0 arriba, 1 abajo, 2 izquierda, 3 derecha. */
      const from = (side: number, along: number, d: number) =>
        side < 2
          ? has(x + along, side ? y + height - 1 - d : y + d)
          : has(side > 2 ? x + width - 1 - d : x + d, y + along);
      // Solo hay tinta junto a los lados: el contorno de un grupo de opciones.
      const hollow =
        Math.min(width, height) > 24 &&
        [1, 2, 3, 4, 5, 6, 7].every((k) => {
          for (let d = 3; d < width - 3; d++) if (has(x + d, y + ((height * k) >> 3))) return false;
          for (let d = 3; d < height - 3; d++) if (has(x + ((width * k) >> 3), y + d)) return false;
          return true;
        });
      /** Ancha por un lado, más estrecha a la mitad y en punta por el otro. */
      const pointed = (wide: number) => {
        const [size, thick] = wide < 2 ? [width, height] : [height, width];
        // Una llave también acaba en punta, pero es más estrecha.
        if (size < 1.2 * thick || size > 2.05 * thick || thick < 3 || size > 60) return false;
        const reach = (side: number, d: number) => {
          const on = [...Array(size).keys()].filter((k) => from(side, k, d));
          return [on[0] ?? 0, on.at(-1) ?? 0];
        };
        const [a, b] = reach(wide, Math.floor(thick * 0.2)),
          [c, d] = reach(wide, Math.floor(thick * 0.55)),
          [e, f] = reach(wide ^ 1, 0);
        return (
          b - a > 0.6 * size &&
          d - c < 0.9 * (b - a) &&
          f - e < 0.5 * size &&
          Math.abs(e + f + 1 - size) < 0.25 * size
        );
      };
      const arrow = (['down', 'up', 'right', 'left'] as const).find((_, wide) => pointed(wide));
      /** Si su silueta es la de una píldora. */
      const pill = () => {
        let filled = 0;
        for (let k = 0; k < height; k++) {
          let [first, last] = [0, 0];
          while (first < width && !from(2, k, first)) first++;
          while (last < width && !from(3, k, last)) last++;
          filled += width - first - last;
        }
        return Math.abs(filled / (width * height - 0.215 * height * height) - 1) < 0.06;
      };
      const small = height > 9 && height < 70 && width > 1.4 * height && width < 2.6 * height;
      const stroke = { x, y, width, height, count, tone, arrow, hollow, toggle: small && pill() };
      return [{ ...stroke, owner: value - 1, letters: 1, words: 1, chunks: 1, parts: [] }];
    });
    // Tantos trazos solo los tiene una foto con grano: bastan los que podrían ser letras.
    return found.length > 2e4 ? found.filter((s) => s.height > 4) : found;
  }

  /** Junta trozos y cuenta sus letras y palabras por las columnas en que la tinta flojea. */
  function join(parts: Ink[]): Ink {
    const box = union(parts),
      { owner } = parts[0];
    const columns = new Array<number>(box.width).fill(0);
    for (let y = box.y; y < bottom(box); y++) {
      for (let x = 0; x < box.width; x++) {
        const i = y * w + box.x + x;
        if (ink[i] === owner + 1) columns[x] = Math.max(columns[x], depth[i]);
      }
    }
    /** Cuántos trozos quedan si los separa un hueco de tantas columnas más flojas que el umbral. */
    const runs = (level: number, gap: number) => {
      const limit = level * Math.max(...columns);
      let n = 0,
        empty = gap;
      for (const d of columns)
        if (d <= limit) empty++;
        else {
          if (empty >= gap) n++;
          empty = 0;
        }
      return n;
    };
    const seen = runs(0.7, 1);
    let chunks = 0,
      end = -1;
    for (const p of parts) {
      if (p.x >= end) chunks += p.chunks;
      end = Math.max(end, right(p));
    }
    return {
      ...parts[0],
      ...box,
      parts,
      chunks,
      // En letra pequeña y poco contrastada casi no se ven los huecos: cuenta también lo que ocupa.
      letters: seen < 2 ? seen : Math.max(seen, Math.floor((0.8 * box.width) / box.height)),
      words: runs(0.45, Math.max(2, 0.25 * box.height)),
      count: parts.reduce((sum, p) => sum + p.count, 0),
      ...(parts.length > 1 && { arrow: undefined, toggle: false }),
    };
  }

  /** Si los dos podrían ser letras de la misma línea. */
  const beside = (a: Rect, b: Rect, reach: number, tall: number) =>
    b.height > 0.5 * a.height &&
    b.height < tall * a.height &&
    gapX(a, b) < Math.max(4, reach * a.height) &&
    gapX(a, b) > -0.5 * a.width &&
    gapY(a, b) < -0.6 * Math.min(b.height, a.height);

  // Una letra grande también parece una caja, pero tiene otras al lado: vuelve a ser tinta.
  const strokes = trace();
  const letters: (Rect & { owner: number; tone: number })[] = [];
  for (let again = true; again; ) {
    again = false;
    boxes.forEach((b, n) => {
      if (!n || b.gone || b.height > 120) return;
      // Los huecos de una letra no son cajas suyas: enseñan el fondo que hay detrás.
      const nested = boxes.filter((c) => c.parent === n && !c.gone);
      if (nested.some((c) => contrast(c.fill, b.ground) > 6)) return;
      const tone = contrast(b.fill, b.ground);
      // Un aro vacío con algo pegado es parte de un icono, como el cristal de una lupa.
      const ring = tone <= 6 && !strokes.some((s) => s.owner === n);
      const mates = [...letters, ...strokes].filter((s) => s.owner === b.parent && !inside(b, s));
      const joined = (s: (typeof letters)[0]) =>
        (b.width < 4 * b.height && beside(b, s, 0.26, 4)) ||
        // El punto de una i, sobre su palo.
        (s.width < 1.2 * s.height &&
          b.width < 1.5 * s.width &&
          Math.abs(s.tone - tone) < 60 &&
          b.height < 0.5 * s.height &&
          b.y < s.y &&
          gapX(b, s) < -0.8 * b.width &&
          gapY(b, s) < 0.3 * s.height) ||
        (ring && gapX(b, s) <= 3 && gapY(b, s) <= 3 && area(s) > 0.02 * area(b));
      if (!mates.some(joined)) return;
      for (const c of [b, ...nested]) c.gone = true;
      again = true;
      letters.push({ ...b, owner: b.parent, tone });
      for (let y = Math.max(0, b.y - 2); y < Math.min(h, bottom(b) + 2); y++)
        for (let x = Math.max(0, b.x - 2); x < Math.min(w, right(b) + 2); x++) {
          const i = y * w + x;
          depth[i] = contrast(rgb(data, i), b.ground);
          ink[i] = depth[i] > 24 ? b.parent + 1 : 0;
        }
    });
  }
  const all = letters.length ? trace() : strokes;

  // La altura de una letra corriente. Los trozos macizos son puntos, palos o ventanas de una foto.
  const unit =
    median(
      all.flatMap((s) =>
        s.height > 4 && s.height < 40 && s.width < 60 && s.count < 0.85 * area(s) ? s.height : []
      )
    ) || 8;
  const big = all.filter(
    (s) =>
      Math.min(s.width, s.height) >= 2 * unit &&
      s.width > 2.4 * unit &&
      (s.count > 0.9 * area(s) ||
        s.height > 8 * unit ||
        !all.some((o) => o !== s && o.owner === s.owner && beside(s, o, 1.05, 1.7)))
  );
  const glyphs = all.filter(
    (s) =>
      !big.includes(s) &&
      !big.some((p) => p.owner === s.owner && inside(s, p) && p.count > 0.5 * area(p))
  );
  const words = cluster(glyphs, (a, b) => {
    if (a.owner !== b.owner) return false;
    const [small, tall] = a.height < b.height ? [a, b] : [b, a];
    if (gapY(a, b) < -0.4 * small.height) return gapX(a, b) <= 0.34 * tall.height;
    if (gapX(a, b) >= 0) return false;
    // El punto de la i y los acentos van con la letra de debajo; las rayas de un menú, juntas.
    return small.height < 0.5 * tall.height && small.y < tall.y
      ? gapY(a, b) <= 0.3 * tall.height
      : gapY(a, b) <= (small.height < 0.35 * small.width ? 0.5 : 0.3) * unit &&
          union([a, b]).height < 2.4 * unit;
  }).map(join);
  const lines = cluster(
    words,
    (a, b) =>
      a.owner === b.owner &&
      gapY(a, b) < -0.4 * Math.min(a.height, b.height) &&
      gapX(a, b) <= 1.25 * Math.max(a.height, b.height)
  ).map(join);

  /* --- Separar los iconos de las letras. --- */
  /** Va de una pieza y es más o menos cuadrado. Las cifras sueltas son más estrechas. */
  const iconic = (m: Ink, slim = m.height > 1.8 * unit ? 0.72 : 0.92) =>
    m.chunks < 2 &&
    m.width > slim * m.height &&
    (m.width < 1.35 * m.height || (m.letters < 2 && m.width < 1.7 * m.height));
  /** Los tres puntos de un menú. */
  const dots = ({ parts, width, height }: Ink) => {
    const all = parts.flatMap((p) => p.parts);
    return (
      all.length === 3 &&
      Math.max(width, height) > 3 * Math.min(width, height) &&
      all.every(
        (d) =>
          Math.abs(d.width - d.height) <= 2 &&
          Math.abs(d.width - all[0].width) < 2 &&
          d.count > 0.6 * area(d)
      )
    );
  };
  let texts: Ink[] = [],
    icons: Ink[] = [];
  /** Los iconos de una lista se repiten en la misma columna: basta con reconocer uno. */
  function split(line: Ink, known: Ink[]) {
    let { parts } = line;
    if (dots(line)) return icons.push(line);
    if (parts.length > 1 && parts.every((p) => iconic(p))) return icons.push(...parts);
    // Una barra de volumen no es una palabra. Y la flecha o la raya que hay sola entre dos
    // textos los separa, como en «Inicio > Riego».
    const thin = (p: Ink) => p.width < 0.2 * p.height;
    const between = parts.findIndex(
      (p, k) =>
        (p.letters < 2 && p.width > 4 * p.height && p.height > 0.35 * unit) ||
        ((p.arrow === 'right' || thin(p)) &&
          [parts[k - 1], parts[k + 1]].every((o) => !o || gapX(p, o) > 1.5 * unit))
    );
    if (parts.length > 1 && between >= 0) {
      if (!thin(parts[between])) icons.push(parts[between]);
      for (const side of [parts.slice(0, between), parts.slice(between + 1)])
        if (side.length) split(join(side), known);
      return;
    }
    for (const last of [false, true])
      while (parts.length > 1) {
        const word = parts.at(last ? -1 : 0)!,
          rest = last ? parts.slice(0, -1) : parts.slice(1);
        const letters = (last ? rest.slice(-40) : rest.slice(0, 40)).flatMap((p) => p.parts),
          tops = letters.map((p) => p.height);
        const high = letters.filter((p) => p.height >= 0.7 * median(tops, 0.8));
        const heads = high.map((p) => p.y),
          top = median(heads, 0.2),
          base = median(high.map(bottom), 0.3),
          cap = base - top;
        const gap = gapX(word, rest.at(last ? -1 : 0)!);
        const sticksOut = word.height > 1.12 * cap && word.y <= top && bottom(word) > base;
        const repeated = known.some(
          (d) =>
            (Math.abs(d.x - word.x) < 2 || Math.abs(d.y - word.y) < 2) &&
            Math.abs(d.width - word.width) < 2 &&
            Math.abs(d.height - word.height) < 2
        );
        const odd =
          word.arrow === 'down' ||
          (word.arrow && word.arrow !== 'up' && !last) ||
          // Un icono se separa del texto más que una palabra de otra.
          (iconic(word, 0.6) &&
            gap > (repeated ? 0.4 : 0.58) * cap &&
            (repeated || sticksOut || gap > cap));
        if (!odd) break;
        icons.push(word);
        parts = rest;
      }
    const text = join(parts);
    const tiny = text.height < 0.6 * unit,
      fill = text.count / area(text);
    // Un dibujo raro que está en la misma columna que otros iconos también lo es.
    const column = known.filter((d) => Math.abs(2 * (d.x - text.x) + d.width - text.width) < 5);
    if (
      text.arrow ||
      dots(text) ||
      (!tiny && iconic(text)) ||
      (text.letters < 3 && column.length > 1)
    )
      icons.push(text);
    else if (
      // Las motas de una foto forman renglones, pero ralos, macizos o de muchos trozos.
      text.letters > 2
        ? fill > 0.2 && fill < 0.88 && parts.flatMap((p) => p.parts).length <= 5 * text.letters
        : !tiny && fill > 0.2 && fill < (text.letters > 1 ? 0.85 : 0.76)
    )
      texts.push(text);
  }
  for (let round = 0; round < 2; round++) {
    const known = icons;
    [texts, icons] = [[], []];
    for (const line of lines) split(line, known);
  }
  return { texts, icons, big, unit };
}
