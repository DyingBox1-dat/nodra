// La sombra de una caja de la captura: se deduce por cómo oscurece lo que tiene alrededor, se
// guarda en su capa y se quita del fondo. Así, al mover la capa, su sombra va con ella.
import type { CornerRadius, ShadowSpec } from '../types/editor';
import {
  bottom,
  contrast,
  grow,
  inside,
  overlap,
  rgb,
  right,
  type Picture,
  type Rect,
} from './detection';
import { surface } from './render';
import { span, type Hole } from './shape';

export interface Shadow extends Omit<ShadowSpec, 'color'> {
  color: number[];
  alpha: number;
  /** El color de lo que hay debajo. */
  ground: number;
}
export const shadowColor = ({ color, alpha }: Shadow) =>
  `rgba(${color.join(',')},${+alpha.toFixed(3)})`;

const channels = (c: number) => [c >> 16, (c >> 8) & 255, c & 255];
const holds = (r: Rect, x: number, y: number) =>
  x >= r.x && y >= r.y && x < right(r) && y < bottom(r);

/** Qué parte de una campana de Gauss queda a la izquierda de un punto. */
function bell(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail =
    0.3989423 *
    Math.exp((-z * z) / 2) *
    t *
    (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - tail : tail;
}

/** A qué distancia de la caja se mira: más junto donde la sombra cambia más deprisa. */
const STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 13, 16, 20, 25, 30, 36, 43, 50, 60, 70, 80];
const BLURS = [1, 2, 3, 4, 6, 8, 10, 13, 16, 20, 24, 30, 36, 42, 50, 60];
const DROPS = [-2, 0, 1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 25, 30];
const FAR = 90;

type Guess = [x: number, y: number, blur: number, spread: number];
/** Un punto de fuera, cuánto está oscurecido y las cajas que pueden darle sombra. */
interface Sample {
  x: number;
  y: number;
  dark: number;
  boxes: Rect[];
}

/** Lo que se ve al alejarse hasta que, pasado el fondo, empieza otra cosa. */
function until(colors: number[], ground: number) {
  const start = colors.findIndex((c) => contrast(c, ground) <= 2);
  const end = colors.findIndex((c, d) => d > start && contrast(c, ground) > 2);
  return start < 0 || end < 0 ? colors : colors.slice(0, end);
}

/**
 * La sombra que echan unas cajas iguales, con las mismas medidas que en CSS. No devuelve nada
 * si lo de alrededor no se explica con una sombra sobre un color liso. `all` son todas las
 * capas: lo que tapan no cuenta. `paper` es el color de lo que tienen detrás, si se sabe.
 */
export function readShadow(
  image: Picture,
  boxes: Rect[],
  corners: CornerRadius,
  all: Rect[],
  paper = -1
): Shadow | undefined {
  const { data, width, height } = image;
  // Un lado redondo no sirve para medir. Lados: 0 arriba, 1 derecha, 2 abajo, 3 izquierda.
  const curve = Math.max(...Object.values(corners));
  const looks = boxes.slice(0, 5).flatMap((r) => {
    const around = grow(r, FAR);
    const near = all.filter((o) => overlap(o, around) && !inside(o, r) && !inside(r, o));
    const look = (x: number, y: number) =>
      x < 0 || y < 0 || x >= width || y >= height || near.some((o) => holds(o, x, y))
        ? -1
        : rgb(data, y * width + x);
    return [0, 1, 2, 3].flatMap((side) => {
      if (curve >= 0.36 * (side % 2 ? r.height : r.width)) return [];
      const lines = [0.5, 0.38, 0.62].map((along) => {
        const colors: number[] = [];
        const [px, py] = [r.x + Math.floor(r.width * along), r.y + Math.floor(r.height * along)];
        for (let d = 1; d <= STEPS.at(-1)!; d++) {
          const color = look(
            side === 1 ? right(r) - 1 + d : side === 3 ? r.x - d : px,
            side === 0 ? r.y - d : side === 2 ? bottom(r) - 1 + d : py
          );
          if (color < 0) break;
          colors.push(color);
        }
        return colors;
      });
      return [{ r, side, lines }];
    });
  });
  // El fondo es el color de la página o, si no, al que se llega más veces al alejarse.
  const times = new Map<number, number>();
  for (const { lines } of looks)
    for (const c of lines.flatMap((colors) => colors.slice(2)))
      times.set(c, (times.get(c) ?? 0) + 1);
  const usual = [...times].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const tries = [paper, ...usual.map(([c]) => c)].map((ground) => {
    const rays = looks.map((ray) => ({
      ...ray,
      lines: ray.lines.map((colors) => until(colors, ground)),
    }));
    const ends = rays.flatMap(({ lines }) =>
      lines.flatMap((colors) => (colors.length > 2 ? contrast(colors.at(-1)!, ground) : []))
    );
    const calm = ends.filter((step) => step <= 3).length / (ends.length || 1);
    return { ground, rays, calm: ends.length < 5 || ground < 0 ? 0 : calm };
  });
  const found =
    tries.find((t, i) => !i && t.calm >= 0.5) ?? tries.sort((a, b) => b.calm - a.calm)[0];
  if (found.calm < 0.5) return;
  const { ground, rays } = found;
  const base = channels(ground);
  // Hacia qué color tira. Pegado a la caja puede haber un píxel a medias, y no cuenta.
  const pull = [0, 0, 0];
  for (const { lines } of rays)
    for (const colors of lines)
      for (const c of colors.slice(1, 5)) channels(c).forEach((v, k) => (pull[k] += base[k] - v));
  const most = Math.max(...pull.map(Math.abs));
  // Una sombra oscurece. Un brillo de color alrededor de una caja es rarísimo.
  if (!most || pull[0] + pull[1] + pull[2] <= 0) return;
  const way = pull.map((v) => v / most),
    long = way.reduce((sum, v) => sum + v * v, 0);
  /** Cuánto se ha oscurecido un color. Es muy negativo si ha cambiado de otra manera. */
  const darkness = (c: number) => {
    const off = channels(c).map((v, k) => base[k] - v);
    const dark = off.reduce((sum, v, k) => sum + v * way[k], 0) / long;
    return off.some((v, k) => Math.abs(v - dark * way[k]) > 3) ? -99 : dark;
  };
  const samples: Sample[] = [];
  let seen = 0;
  for (const { r, side, lines } of rays) {
    const near = boxes.filter((o) => overlap(o, grow(r, 2 * FAR)));
    let last = Infinity,
      count = 0;
    for (const d of STEPS) {
      const values = lines
        .flatMap((colors) => (d <= colors.length ? darkness(colors[d - 1]) : []))
        .sort((a, b) => a - b);
      const dark = values[values.length >> 1];
      // Si vuelve a oscurecerse o cambia de color es que ahí ya hay otra cosa, o la sombra de
      // una caja igual, que sí se tiene en cuenta.
      if (dark === undefined || dark < -2 || (near.length < 2 && dark > last + 1.5)) break;
      last = dark;
      count++;
      const out = d - 0.5;
      samples.push({
        x: side === 1 ? right(r) + out : side === 3 ? r.x - out : r.x + r.width / 2,
        y: side === 0 ? r.y - out : side === 2 ? bottom(r) + out : r.y + r.height / 2,
        dark,
        boxes: near,
      });
    }
    if (count > 2) seen++;
  }
  const peak = Math.max(0, ...samples.map((s) => s.dark));
  if (peak < 4 || seen < Math.max(2, 0.7 * rays.length)) return;

  /** Lo que tapa una sombra así en un punto, de 0 a 1. */
  function cover([x, y, blur, spread]: Guess, at: Sample) {
    const sigma = Math.max(0.3, blur / 2);
    const part = (p: number, from: number, size: number) =>
      bell((p - from + spread) / sigma) - bell((p - from - size - spread) / sigma);
    return at.boxes.reduce(
      (sum, b) => sum + part(at.x, b.x + x, b.width) * part(at.y, b.y + y, b.height),
      0
    );
  }
  // Cuánto puede oscurecer como mucho: con más, el color de la sombra sería imposible.
  const limit = Math.min(
    ...way.map((v, k) => (v > 0.02 ? base[k] / v : v < -0.02 ? (base[k] - 255) / v : Infinity))
  );
  function score(guess: Guess) {
    const covers = samples.map((s) => cover(guess, s));
    const force = Math.min(
      limit,
      samples.reduce((sum, s, i) => sum + s.dark * covers[i], 0) /
        (covers.reduce((sum, v) => sum + v * v, 0) || 1)
    );
    const misses = samples.map((s, i) => Math.abs(s.dark - force * covers[i]));
    const error = Math.sqrt(misses.reduce((sum, v) => sum + v * v, 0) / misses.length);
    return { guess, force, error, worst: Math.max(...misses) };
  }
  let best = score([0, 0, 1, 0]);
  for (const blur of BLURS)
    for (const y of DROPS) {
      if (y > blur + 4) break;
      const next = score([0, y, blur, 0]);
      if (next.error < best.error) best = next;
    }
  // Desde ahí, a pasos cada vez más cortos. Moverla de lado o agrandarla tiene que compensar.
  for (const step of [2, 1])
    for (let round = 0, moved = true; moved && round < 24; round++) {
      moved = false;
      for (let k = 0; k < 4; k++)
        for (const change of [-step, step]) {
          const guess = [...best.guess] as Guess;
          guess[k] += change;
          const [x, y, blur, spread] = guess.map(Math.abs);
          // Nadie desplaza una sombra mucho más de lo que la difumina.
          if (guess[2] < 1 || blur > 90 || spread > blur || Math.max(x, y) > blur + 4) continue;
          const next = score(guess);
          if (next.error < best.error * (k % 3 ? 0.999 : 0.93)) {
            best = next;
            moved = true;
          }
        }
    }
  const { guess, force, error, worst } = best;
  if (force < 4 || error > 0.8 + 0.02 * peak || worst > 2 + 0.06 * peak) return;
  const alpha = Math.max(0.01, Math.min(1, force / limit));
  const color = base.map((v, k) =>
    Math.max(0, Math.min(255, Math.round(v - (force * way[k]) / alpha)))
  );
  // Una sombra es bastante más oscura que el fondo. Si no, será un degradado.
  const light = (c: number[]) => c[0] + c[1] + c[2];
  if (light(color) > 0.6 * light(base)) return;
  const [x, y, blur, spread] = guess;
  return { x, y, blur, spread, color, alpha, ground };
}

/** Quita de una imagen la sombra que echa una caja, sin tocar lo que tiene encima. */
export function liftShadow(image: Picture, box: Hole, shadow: Shadow, others: Hole[] = []) {
  const { x, y, blur, spread, color, alpha, ground } = shadow;
  const reach = Math.ceil(1.6 * blur) + spread + 1;
  const left = Math.max(0, box.x + x - reach),
    top = Math.max(0, box.y + y - reach);
  const width = Math.min(image.width, right(box) + x + reach) - left,
    height = Math.min(image.height, bottom(box) + y + reach) - top;
  if (width < 1 || height < 1) return;
  // La dibuja el navegador, igual que en la capa. La caja queda fuera del lienzo.
  const ctx = surface(width, height),
    away = width + box.width + 2 * reach;
  ctx.shadowColor = '#000';
  ctx.shadowBlur = blur;
  ctx.shadowOffsetX = away + x;
  ctx.shadowOffsetY = y;
  ctx.beginPath();
  const { tl, tr, br, bl } = box.radius;
  ctx.roundRect(
    box.x - left - away - spread,
    box.y - top - spread,
    box.width + 2 * spread,
    box.height + 2 * spread,
    [tl, tr, br, bl].map((v) => (v ? Math.max(0, v + spread) : 0))
  );
  ctx.fill();
  const mask = ctx.getImageData(0, 0, width, height).data;
  const { data } = image;
  const plain = channels(ground);
  const near = others.filter((o) => overlap(o, { x: left, y: top, width, height }));
  for (let j = 0; j < height; j++) {
    const taken = [box, ...near].map((o) => span(top + j, o, o.radius, 0.4));
    for (let i = 0; i < width; i++) {
      const cover = (mask[(j * width + i) * 4 + 3] / 255) * alpha,
        px = left + i;
      if (cover < 0.002 || cover > 0.97 || taken.some(([from, to]) => px >= from && px < to))
        continue;
      const at = ((top + j) * image.width + px) * 4;
      const clean = color.map((c, k) => (data[at + k] - c * cover) / (1 - cover));
      // Lo que queda a un paso del color del fondo es redondeo.
      data.set(clean.every((v, k) => Math.abs(v - plain[k]) <= 4) ? plain : clean, at);
    }
  }
}
