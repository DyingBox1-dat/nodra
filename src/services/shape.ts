// Qué forma tiene una región de la captura (color, degradado, borde y esquinas) y cómo
// cerrar el hueco que deja una capa al separarse de lo que tiene detrás.
import type { CornerRadius } from '../types/editor';
import {
  bottom,
  commonest,
  contrast,
  dominant,
  fitPlane,
  grow,
  overlap,
  rgb,
  right,
  type Picture,
  type Point,
  type Rect,
} from './detection';
import type { Shadow } from './shadow';

type Color = [number, number, number];
const split = (c: number): Color => [c >> 16, (c >> 8) & 255, c & 255];
const byte = (v: number) => (v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v));
export const toColor = (c: number[]) => (byte(c[0]) << 16) | (byte(c[1]) << 8) | byte(c[2]);
const holds = (r: Rect, x: number, y: number) =>
  x >= r.x && y >= r.y && x < right(r) && y < bottom(r);
/** Color de un píxel, o -1 si está fuera de la imagen o es transparente. */
const pick = ({ data, width, height }: Picture, x: number, y: number) =>
  x < 0 || y < 0 || x >= width || y >= height || !data[(y * width + x) * 4 + 3]
    ? -1
    : rgb(data, y * width + x);

/** El color de una superficie: el más repetido dentro del tono que más se repite. */
function mainColor(colors: number[]) {
  const tone = dominant(colors);
  return commonest(colors.filter((c) => contrast(c, tone) <= 7)) ?? tone;
}

/** El color que más se ve en una imagen sin contar unas zonas, o -1 si lo ocupan todo. */
export function paperColor(image: Picture, busy: Rect[]) {
  const { width, height } = image;
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 9000)));
  const colors: number[] = [];
  for (let y = step >> 1; y < height; y += step)
    for (let x = step >> 1; x < width; x += step)
      if (!busy.some((r) => holds(r, x, y))) colors.push(pick(image, x, y));
  return colors.length ? mainColor(colors) : -1;
}

export const square: CornerRadius = { tl: 0, tr: 0, br: 0, bl: 0 };

/** Lo que falta hasta el contorno de una caja con esquinas redondas. Fuera es negativo. */
export function depth(x: number, y: number, r: Rect, { tl, tr, br, bl }: CornerRadius) {
  const [i, j] = [x + 0.5 - r.x, y + 0.5 - r.y];
  const [left, top] = [i < r.width / 2, j < r.height / 2];
  const radius = top ? (left ? tl : tr) : left ? bl : br;
  const [dx, dy] = [left ? i : r.width - i, top ? j : r.height - j];
  return dx < radius && dy < radius
    ? radius - Math.hypot(radius - dx, radius - dy)
    : Math.min(dx, dy);
}

/** Principio y final de una fila dentro de esa caja, agrandada `out` píxeles. */
export function span(y: number, r: Rect, corners: CornerRadius, out = 0): [number, number] {
  let [from, to] = [Math.ceil(r.x - out), Math.floor(right(r) + out)];
  while (from < to && depth(from, y, r, corners) < -out) from++;
  while (to > from && depth(to - 1, y, r, corners) < -out) to--;
  return [from, to];
}

/* --- Lo que hay alrededor. --- */

export interface Ground {
  /** Si alrededor hay un solo color, cuál es; si no, -1. */
  flat: number;
  /** El color que tendría un punto de la zona si allí no hubiera nada. */
  at(x: number, y: number): Color;
  /** Pinta así un trozo de fila, menos lo transparente. `start` es su sitio en `data`. */
  paint(
    data: Uint8ClampedArray | Float64Array,
    start: number,
    y: number,
    x: number,
    to: number
  ): void;
}

/** Los colores de un lado sin letras sueltas. Los que faltan salen de sus vecinos. */
function smooth(colors: number[]) {
  const known = colors.flatMap((c, k) => (c < 0 ? [] : k));
  if (!known.length) return null;
  const { length } = colors;
  const line = new Float32Array(length * 3);
  const light = (c: number) => (c >> 16) + ((c >> 8) & 255) + (c & 255);
  let last = -1;
  for (const k of known) {
    // El color del medio de siete vecinos: una letra suelta no lo cambia.
    const beside = colors.slice(Math.max(0, k - 3), k + 4).filter((c) => c >= 0);
    const color = split(beside.sort((a, b) => light(a) - light(b))[beside.length >> 1]);
    const from = last < 0 ? color : line.slice(last * 3, last * 3 + 3);
    for (let n = last + 1; n <= k; n++)
      for (let c = 0; c < 3; c++)
        line[n * 3 + c] = from[c] + ((color[c] - from[c]) * (n - last)) / (k - last);
    last = k;
  }
  for (let n = last + 1; n < length; n++) line.copyWithin(n * 3, last * 3, last * 3 + 3);
  return line;
}

/**
 * Deduce qué hay detrás de una zona por los colores que la rodean a cierta distancia, sin
 * contar los que tapan otras capas. Con un degradado el resultado es exacto.
 */
export function around(
  image: Picture,
  r: Rect,
  gap: number,
  busy: Rect[] = [],
  limits?: Rect
): Ground | null {
  const near = busy.filter((b) => overlap(b, grow(r, gap + 1)));
  const seen: number[] = [];
  const { x, y, width: w, height: h } = r;
  const edge = (px: number, py: number, across: boolean) =>
    Array.from({ length: across ? w : h }, (_, k) => {
      const [i, j] = across ? [px + k, py] : [px, py + k];
      const hidden = (limits && !holds(limits, i, j)) || near.some((b) => holds(b, i, j));
      const color = hidden ? -1 : pick(image, i, j);
      if (color >= 0) seen.push(color);
      return color;
    });
  const edges = [
    edge(x, y - gap, true),
    edge(x, bottom(r) - 1 + gap, true),
    edge(x - gap, y, false),
    edge(right(r) - 1 + gap, y, false),
  ];
  if (!seen.length) return null;
  const main = mainColor(seen);
  const flat = seen.filter((c) => contrast(c, main) <= 3).length >= 0.88 * seen.length ? main : -1;
  const lines = edges.map((colors) => (flat < 0 ? smooth(colors) : null));
  const none = new Float32Array(Math.max(w, h) * 3);
  const [over, under, before, after] = lines.map((line) => line ?? none);
  // Pesa más el lado más cercano. Así una transición recta sale exacta.
  const weigh = (side: number, far: number) => (lines[side] ? 1 / Math.max(0.5, far + gap) : 0);
  const within = (k: number, length: number) => Math.max(0, Math.min(length - 1, k)) * 3;
  const plain = split(main);
  const dot = new Float64Array(4).fill(1);
  const ground: Ground = {
    flat,
    at(px, py) {
      if (flat >= 0) return plain;
      ground.paint(dot, 0, py, px, px + 1);
      return [dot[0], dot[1], dot[2]];
    },
    // Son todos los píxeles de un hueco: por filas y sin crear listas.
    paint(data, start, py, from, to) {
      const j = py - y,
        row = within(j, h);
      const [up, down] = [weigh(0, j), weigh(1, h - 1 - j)];
      for (let px = from, k = start * 4; px < to; px++, k += 4) {
        if (!data[k + 3]) continue;
        const i = px - x,
          at = within(i, w);
        const near = weigh(2, i),
          far = weigh(3, w - 1 - i);
        const total = up + down + near + far;
        for (let c = 0; c < 3; c++)
          data[k + c] =
            (over[at + c] * up +
              under[at + c] * down +
              before[row + c] * near +
              after[row + c] * far) /
            total;
      }
    },
  };
  return ground;
}

export interface Hole extends Rect {
  radius: CornerRadius;
  shadow?: Shadow;
  /** Lo que sobresale su borde. */
  bleed?: number;
}

/**
 * Borra una capa de lo que tiene detrás. Donde estaba queda una transición entre los colores
 * de alrededor, y al moverla no aparece una copia ni un parche.
 */
export function mend(image: Picture, hole: Hole, busy: Rect[] = [], limits?: Rect, otherwise = -1) {
  const { data, width, height } = image;
  const bleed = hole.bleed ?? 0;
  const ground = around(image, hole, 2 + bleed, busy, limits);
  const plain = !ground ? split(otherwise) : ground.flat >= 0 ? split(ground.flat) : null;
  // Un color liso se escribe de una vez, y no canal a canal.
  const words = new Uint32Array(data.buffer);
  const solid = plain && (ground || otherwise >= 0) ? toColor([plain[2], plain[1], plain[0]]) : -1;
  for (let y = Math.max(0, hole.y - bleed); y < Math.min(height, bottom(hole) + bleed); y++) {
    const [from, to] = span(y, hole, hole.radius, bleed + 0.5);
    if (solid >= 0) {
      for (let p = y * width + Math.max(0, from); p < y * width + Math.min(width, to); p++)
        if (words[p] >>> 24) words[p] = ((words[p] & 0xff000000) | solid) >>> 0;
      continue;
    }
    const [first, last] = [Math.max(0, from), Math.min(width, to)];
    if (ground) ground.paint(data, y * width + first, y, first, last);
    // Una capa tan grande como la imagen no deja ver qué tiene detrás.
    else if (first < last) data.fill(0, (y * width + first) * 4, (y * width + last) * 4);
  }
}

/**
 * Quita el fondo que llega hasta el borde de un recorte. Las zonas cerradas, como el relleno
 * de una etiqueta con borde, se conservan. Devuelve si ha cambiado algo.
 */
export function removeMatte(image: Picture, back: (x: number, y: number) => number[]) {
  const { width: w, height: h, data } = image;
  const color = (i: number) => back(i % w, Math.floor(i / w));
  const away = (i: number, base: number[]) =>
    Math.max(...base.map((v, c) => Math.abs(data[i * 4 + c] - v)));
  const queue = new Int32Array(w * h);
  let tail = 0;
  function clear(i: number) {
    if (!data[4 * i + 3] || away(i, color(i)) > 4) return;
    data[4 * i + 3] = 0;
    queue[tail++] = i;
  }
  for (let x = 0; x < w; x++) {
    clear(x);
    clear((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    clear(y * w);
    clear(y * w + w - 1);
  }
  for (let p = 0; p < tail; p++) {
    const i = queue[p];
    if (i % w) clear(i - 1);
    if (i % w < w - 1) clear(i + 1);
    if (i >= w) clear(i - w);
    if (i < w * (h - 1)) clear(i + w);
  }
  if (!tail || !data.some((v, i) => i % 4 === 3 && v > 0)) return false;
  // En la frontera, un color a medio camino entre el fondo y el píxel de dentro es
  // suavizado: pasa a ser el color de dentro con transparencia.
  for (let i = 0; i < w * h; i++) {
    const k = i * 4;
    if (data[k + 3] !== 255) continue;
    const beside = [i - w, i + w, i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1];
    if (!beside.some((j) => data[j * 4 + 3] === 0)) continue;
    const base = color(i),
      d = away(i, base);
    let [best, ink] = [d + 8, -1];
    for (const j of beside) {
      if (data[j * 4 + 3] !== 255) continue;
      const distance = away(j, base);
      const blend = (v: number, c: number) => v + ((data[j * 4 + c] - v) * d) / distance;
      if (distance > best && base.every((v, c) => Math.abs(data[k + c] - blend(v, c)) < 4)) {
        best = distance;
        ink = j * 4;
      }
    }
    if (ink >= 0) {
      data[k + 3] = (255 * d) / best;
      for (let c = 0; c < 3; c++) data[k + c] = data[ink + c];
    }
  }
  return true;
}

/* --- La forma de una caja. --- */

export interface Gradient {
  from: number;
  to: number;
  /** En grados, como en CSS. */
  angle: number;
  at(x: number, y: number): Color;
}
export interface Shape {
  /** Color de la superficie, o del centro si es un degradado. */
  fill: number;
  gradient?: Gradient;
  stroke: number;
  /** Grosor del borde. */
  edge: number;
  radius: CornerRadius;
  /** Grosor de las rayas que solo tienen algunos lados: arriba, derecha, abajo e izquierda. */
  lines: number[];
  /** No es una caja, sino un dibujo: solo valen sus píxeles. */
  odd?: boolean;
  shadow?: Shadow;
}

/** El degradado recto de dos colores que explica casi todos los puntos, si lo hay. */
function findGradient(points: Point[], r: Rect): Gradient | undefined {
  const [cx, cy] = [r.x + r.width / 2, r.y + r.height / 2];
  const all = points.map(({ x, y, color }) => ({
    x: x + 0.5 - cx,
    y: y + 0.5 - cy,
    color,
    off: 0,
  }));
  let inliers = all,
    fit: ReturnType<typeof fitPlane>;
  // Las letras no siguen el degradado: en cada vuelta se quitan los puntos que más se apartan.
  for (let round = 0; round < 6; round++) {
    fit = fitPlane(inliers);
    if (!fit) return;
    for (const p of all) p.off = fit.off(p);
    const middle = Float64Array.from(all, (p) => p.off).sort()[Math.floor(all.length * 0.6)];
    // En una foto no hay plano que valga.
    if (round && middle > 24) return;
    const before = inliers;
    inliers = all.filter((p) => p.off <= Math.max(4, middle));
    // Con los mismos puntos saldría otra vez lo mismo.
    if (inliers.length === before.length && inliers.every((p, i) => p === before[i])) break;
  }
  if (!fit || all.filter((p) => p.off <= 5).length < 0.7 * all.length) return;
  const { channels } = fit;
  // La dirección en que más cambian los tres colores a la vez.
  const [across, both] = channels.reduce(
    ([a, b], { gx, gy }) => [a + gx * gx - gy * gy, b + 2 * gx * gy],
    [0, 0]
  );
  const tilt = Math.atan2(both, across) / 2;
  const angle =
    (Math.round((Math.atan2(Math.cos(tilt), -Math.sin(tilt)) * 180) / Math.PI) + 360) % 360;
  const [dx, dy] = [Math.sin((angle * Math.PI) / 180), -Math.cos((angle * Math.PI) / 180)];
  const reach = Math.abs(r.width * dx) + Math.abs(r.height * dy);
  const value = (t: number) =>
    channels.map(({ base, gx, gy }) => base + (gx * dx + gy * dy) * reach * (t - 0.5));
  const [from, to] = [toColor(value(0)), toColor(value(1))];
  if (contrast(from, to) < 10) return;
  const [start, end] = [split(from), split(to)];
  return {
    from,
    to,
    angle,
    at(x, y) {
      const way = ((x + 0.5 - cx) * dx + (y + 0.5 - cy) * dy) / reach + 0.5;
      const t = Math.max(0, Math.min(1, way));
      return [
        start[0] + (end[0] - start[0]) * t,
        start[1] + (end[1] - start[1]) * t,
        start[2] + (end[2] - start[2]) * t,
      ];
    },
  };
}

interface Line {
  width: number;
  color: number;
}

/**
 * Mira el color, el borde y las esquinas de una caja, sin contar lo que tiene dentro. De un
 * texto (`loose`) solo interesan las rayas que tenga pegadas.
 */
export function readShape(image: Picture, r: Rect, inner: Rect[] = [], loose = false): Shape {
  const { x, y, width: w, height: h } = r;
  const short = Math.min(w, h);

  /* El color: puntos junto al borde y otros tantos repartidos por dentro. */
  const inset = Math.min(5, Math.floor(short / 4));
  const points: Point[] = [];
  const sample = (free: boolean) => {
    const add = (u: number, v: number) => {
      const px = Math.round(x + inset + (w - 1 - 2 * inset) * u),
        py = Math.round(y + inset + (h - 1 - 2 * inset) * v);
      const color = pick(image, px, py);
      if (color >= 0 && !(free && inner.some((o) => holds(o, px, py))))
        points.push({ x: px, y: py, color });
    };
    for (let k = 1; k < 32; k++)
      for (const e of [0, 1]) {
        add(k / 32, e);
        add(e, k / 32);
      }
    for (let k = 0; k < 121; k++) add(((k % 11) + 0.5) / 11, (Math.floor(k / 11) + 0.5) / 11);
  };
  sample(true);
  if (points.length < 24) sample(false);
  const colors = points.map((p) => p.color);
  let fill = mainColor(colors);
  const even = colors.filter((c) => contrast(c, fill) <= 5).length;
  const gradient = !loose && even < 0.7 * colors.length ? findGradient(points, r) : undefined;
  if (gradient) fill = toColor(gradient.at(x + (w - 1) / 2, y + (h - 1) / 2));

  /* El borde de cada lado: 0 arriba, 1 derecha, 2 abajo, 3 izquierda. */
  /** Color de cinco píxeles seguidos de un lado a cierta profundidad, o -1 si no coinciden. */
  function strip(side: number, along: number, deep: number) {
    const long = side % 2 ? h : w,
      start = Math.max(0, Math.min(long - 5, Math.floor(long * along) - 2));
    const seen = [2, 1, 3, 0, 4].flatMap((k) => {
      const [dx, dy] = side % 2 ? [deep, start + k] : [start + k, deep];
      const c = pick(
        image,
        side === 1 ? right(r) - 1 - dx : x + dx,
        side === 2 ? bottom(r) - 1 - dy : y + dy
      );
      return c < 0 ? [] : c;
    });
    let [best, most] = [-1, 2];
    for (const c of seen) {
      const alike = seen.filter((o) => contrast(o, c) <= 16).length;
      if (alike > most) [best, most] = [c, alike];
    }
    return best;
  }
  const far = (a: number, b: number) => (a < 0 || b < 0 ? 255 : contrast(a, b));
  /** La raya que hay en un punto de un lado. */
  function lineAt(side: number, along: number): Line | null {
    const color = strip(side, along, 0);
    if (color < 0) return null;
    let width = 1;
    while (width < 7 && far(strip(side, along, width), color) <= 12) width++;
    const outside = strip(side, along, -2),
      within = strip(side, along, width + 1);
    if (width > 6 || (outside >= 0 && contrast(color, outside) <= 6)) return null;
    return within >= 0 && contrast(color, within) <= 10 ? null : { width, color };
  }
  const alike = (a: Line | null, b: Line | null) =>
    a && b && contrast(a.color, b.color) <= 24 && Math.abs(a.width - b.width) <= 1;
  /** Los tres primeros sitios de cada lado que no tapa otra capa. */
  const clear = [0, 1, 2, 3].map((side) =>
    [0.5, 0.3, 0.7, 0.15, 0.85]
      .filter((along) => {
        const [px, py] = [x + Math.floor(w * along), y + Math.floor(h * along)];
        const spot = [
          [px, y + 2],
          [right(r) - 3, py],
          [px, bottom(r) - 3],
          [x + 2, py],
        ][side];
        return !inner.some((o) => holds(o, spot[0], spot[1]));
      })
      .slice(0, 3)
  );
  const rims = clear.map((places, side) => {
    const [first, second, third] = places.map((along) => lineAt(side, along));
    if (alike(second, third)) return second;
    if (alike(first, second) || alike(first, third)) return first;
    if (!first || places.length < 2) return first ?? null;
    // En una píldora solo llega al borde el centro del lado: a los lados ya se ve lo de fuera.
    const outside = strip(side, places[0], -2);
    const curved = places
      .slice(1)
      .every((along) => far(strip(side, along, 0), outside) < 0.6 * contrast(first.color, outside));
    return curved || h < 24 ? first : null;
  });
  // Donde se corta la imagen, o donde lo tapa otra capa, no se sabe si había borde.
  const cut = [y < 1, right(r) >= image.width, bottom(r) >= image.height, x < 1].map(
    (end, side) => end || !clear[side].length
  );
  /** El borde que más se repite y en qué lados está. */
  const commonest = () => {
    const known = rims.filter((l) => l !== null);
    return known
      .map((l) => ({ l, same: known.filter((o) => alike(o, l)) }))
      .sort((a, b) => b.same.length - a.same.length)
      .at(0);
  };
  // Junto a una sombra parecida el borde no destaca hacia fuera: basta con que siga igual.
  const border = commonest()?.l;
  if (border)
    clear.forEach((places, side) => {
      const goes = (along: number) =>
        far(strip(side, along, border.width - 1), border.color) <= 3 &&
        far(strip(side, along, border.width + 1), border.color) > 10;
      if (!rims[side] && places.length && places.every(goes)) rims[side] = border;
    });
  const main = commonest();
  let [edge, stroke] = [0, fill];
  let lines = rims.map((l) => l?.width ?? 0);
  if (main && main.same.length > 1) {
    const whole = rims.every((l, side) => l || cut[side]);
    if (whole && main.same.length + rims.filter((l) => !l).length > 2) {
      // Si un lado es más grueso es que tiene otra raya pegada.
      const widths = main.same.map((l) => l.width).sort((a, b) => a - b);
      edge = widths[(widths.length - 1) >> 1];
      stroke = main.l.color;
      lines = rims.map((l) => (l && (!alike(l, main.l) || l.width > edge) ? l.width : 0));
    }
  }
  // Un borde a medio camino entre lo de dentro y lo de fuera es suavizado, y no una raya.
  if (!edge)
    lines = lines.map((width, side) => {
      const [out, line, within] = [-2, 0, 2].map((d) => strip(side, 0.5, d));
      const mixed =
        out >= 0 && far(out, line) + far(line, within) - far(out, within) <= 8 && width < 2;
      return mixed ? 0 : width;
    });

  if (loose) return { fill, stroke, edge, radius: square, lines };

  /* Las esquinas. Cada fila que no llega al borde dice por dónde pasa el arco. */
  const limit = Math.min(96, Math.floor(short / 2));
  /** El primer color seguido que hay en una fila al pasar la esquina. */
  function solidAt(row: (i: number) => number, outside: number, step: number) {
    const same = (step * 2) / 3;
    for (let i = 2; i < limit; i++) {
      const a = row(i - 2);
      if (
        contrast(a, outside) >= step &&
        contrast(a, row(i - 1)) <= same &&
        contrast(a, row(i)) <= same
      )
        return a;
    }
    return row(limit - 1);
  }
  function corner(cx: number, cy: number, dx: number, dy: number) {
    // Si sus dos lados tienen la misma raya, el arco también.
    const [over, beside] = [dy > 0 ? 0 : 2, dx > 0 ? 3 : 1].map((side) =>
      lines[side] ? rims[side] : null
    );
    const drawn = edge ? stroke : alike(over, beside) ? over!.color : -1;
    // Por filas. Si ese lado toca el final de la imagen, por columnas.
    const rows = pick(image, cx - 2 * dx, cy + limit * dy) >= 0;
    const at = (i: number, j: number) =>
      rows ? pick(image, cx + i * dx, cy + j * dy) : pick(image, cx + j * dx, cy + i * dy);
    const within = edge && !gradient ? arc(innerRun(at)) : -1;
    // Una ficha blanca sobre casi blanco apenas se distingue: se mira con más cuidado.
    const ground = pick(image, cx - 3 * dx, cy - 3 * dy);
    const step =
      edge || gradient || ground < 0 ? 9 : Math.max(2, Math.min(9, 0.7 * contrast(fill, ground)));
    const radius = within > 2 ? within + edge : arc(outerRun(at, drawn, step));
    // Casi media altura es una píldora.
    if (radius >= 0) return radius > 0.88 * (short / 2) - 0.5 ? short / 2 : radius;
    // Si la misma punta tiene el color de la caja, es recta.
    const own = edge ? stroke : gradient ? toColor(gradient.at(cx, cy)) : fill;
    return contrast(pick(image, cx, cy), own) < step ? 0 : -1;
  }
  /** El color a tantos pasos del lado y de la esquina. */
  type At = (i: number, j: number) => number;
  /** Cuánto cambia un color en el camino que va de otro a un tercero: de 0 a 1. */
  function change(start: number, end: number) {
    const from = split(start),
      way = split(end).map((v, c) => v - from[c]);
    const long = way.reduce((sum, v) => sum + v * v, 0) || 1;
    return (c: number) => {
      const step = split(c).reduce((sum, v, k) => sum + (v - from[k]) * way[k], 0) / long;
      return Math.max(0, Math.min(1, step));
    };
  }
  /** Lo que falta en una fila para llegar a la caja, o -1 si no se distingue de lo de fuera. */
  const outerRun = (at: At, drawn: number, step: number) => (j: number) => {
    const outside = at(-2, j);
    const solid = drawn >= 0 ? drawn : solidAt((i) => at(i, j), outside, step);
    if (outside < 0 || solid < 0 || contrast(outside, solid) < step) return -1;
    const cover = change(outside, solid);
    let [run, best] = [0, 0];
    for (let i = 0; i < limit; i++) {
      const now = cover(at(i, j));
      // Una raya fina se acaba enseguida: basta con haber pasado por su punto más oscuro.
      if (now > 0.9 || (best > 0.3 && now < best - 0.1)) break;
      best = Math.max(best, now);
      run += 1 - now;
    }
    return run;
  };
  /** Lo mismo por dentro del borde. No depende de la sombra que pueda haber fuera. */
  const innerRun = (at: At) => {
    const cover = change(fill, stroke);
    return (j: number) => {
      let [run, best] = [-1, 0.3];
      for (let i = 0; i < limit; i++) {
        const now = cover(at(i, j + edge));
        if (now >= best) [run, best] = [i + 1 - edge, now];
        else if (run >= 0) {
          if (now < 0.08) return run;
          run += now;
        }
      }
      return -1;
    };
  };
  /** Radio del arco por lo que falta en cada fila, o -1 si no se sabe. */
  function arc(measure: (j: number) => number) {
    const all = Array.from({ length: limit }, (_, j) => measure(j));
    const lost = all.filter((run) => run < 0).length,
      runs = all.map((run) => Math.max(0, run));
    if (lost > 0.6 * limit) return -1;
    // Si toda la caja empieza a mitad de un píxel, eso no es redondeo.
    const base = Math.min(...runs.slice(-Math.ceil(limit / 4)));
    const radii = runs.flatMap((run, j) => {
      const [a, b] = [j + 0.5, run - base];
      return b > 0.3 ? a + b + Math.sqrt(2 * a * b) : [];
    });
    const middle = radii.sort((a, b) => a - b)[radii.length >> 1] ?? 0;
    // Un arco de verdad se nota en varias filas; una letra o una mota, en una o dos.
    const expected = middle - Math.sqrt(0.6 * middle);
    if (radii.length < 0.4 * expected) return 0;
    const right = runs.filter((run, j) => {
      const rest = Math.max(0, middle - j - 0.5),
        arc = middle - Math.sqrt(middle * middle - rest * rest);
      return Math.abs(run - base - arc) <= Math.max(1.2, 0.2 * arc);
    });
    return right.length < 0.55 * limit ? -1 : middle;
  }
  const [x2, y2] = [right(r) - 1, bottom(r) - 1];
  const found = [
    corner(x, y, 1, 1),
    corner(x2, y, -1, 1),
    corner(x2, y2, -1, -1),
    corner(x, y2, 1, -1),
  ];
  const sure = found.filter((v) => v >= 0).sort((a, b) => a - b);
  const usual = sure.length ? sure[sure.length >> 1] : 0;
  const equal = sure.length > 0 && sure[sure.length - 1] - sure[0] <= 2.5;
  const [tl, tr, br, bl] = found.map((v) => {
    const value = Math.round(equal || v < 0 ? usual : v);
    return value < 2 ? 0 : value;
  });
  const shape: Shape = { fill, stroke, edge, radius: { tl, tr, br, bl }, lines };
  if (gradient) shape.gradient = gradient;
  if (short < 40 && !inner.length && !fits(image, r, shape)) shape.odd = true;
  return shape;
}

/** Si al pintar la caja sale más o menos lo que hay en la imagen. */
function fits(image: Picture, r: Rect, { fill, stroke, edge, radius, gradient }: Shape) {
  const ground = around(image, r, 2);
  if (!ground || ground.flat < 0 || gradient) return true;
  const outside = split(ground.flat),
    [line, body] = [split(stroke), split(fill)];
  const limit = Math.max(40, 0.35 * contrast(edge ? stroke : fill, ground.flat));
  let [bad, total] = [0, 0];
  for (let y = r.y; y < bottom(r); y++) {
    // Solo cuenta el contorno: lo de dentro se salta de una vez.
    const [skip, resume] = span(y, r, radius, -edge - 1.6);
    for (let x = r.x; x < right(r); x++) {
      if (x === skip && resume > x) x = resume;
      const d = depth(x, y, r, radius);
      if (d > edge + 1.5) continue;
      const cover = Math.max(0, Math.min(1, d + 0.5)),
        within = Math.max(0, Math.min(1, d - edge + 0.5));
      const expected = outside.map(
        (v, c) => v * (1 - cover) + (line[c] * (1 - within) + body[c] * within) * cover
      );
      total++;
      const real = pick(image, x, y);
      if (real >= 0 && contrast(real, toColor(expected)) > limit) bad++;
    }
  }
  return bad <= 0.16 * total;
}
