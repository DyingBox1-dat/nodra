import type { TypographySpec } from '../types/editor';
import { cssText, fontStack, typeStyle } from '../core/view';
import { FONT_FAMILIES } from '../tokens/designTokens';
import { commonest, contrast, dominant, type Rect } from './detection';
import { surface } from './render';

/**
 * Busca la letra que mejor imita un texto dibujado. Así, al convertir los píxeles
 * de una captura en texto de verdad, conserva su tamaño, su grosor y su sitio.
 */

/** Cuánta tinta hay en cada píxel, de 0 a 255. */
export interface Ink {
  width: number;
  height: number;
  alpha: Uint8ClampedArray;
  /** Colores de las letras y del fondo, en 0xRRGGBB. */
  color: number;
  background: number;
}
export interface Sample {
  ink: Ink;
  text: string;
}
export interface Lettering {
  typography: Partial<TypographySpec>;
  /** Caja que ocupan las líneas de texto, en píxeles de la tinta. */
  box: Rect;
  /** Columnas de las letras cuando hay algo más al lado: un icono, una flecha… */
  letters?: { left: number; right: number };
}

type Weight = TypographySpec['fontWeight'];
const round = (value: number, steps: number) => Math.round(value * steps) / steps;
/** Si a la letra le falta un grosor y usa otro, gana el que va antes. */
const WEIGHTS: Weight[] = ['400', '700', '600', '500'];
/** Por encima, el texto no es el que se ve: no sirve para medir la letra. */
const TOO_DIFFERENT = 0.62;
const LINE_HEIGHT = 1.2;

let shared: CanvasRenderingContext2D | undefined;
const context = () => (shared ??= surface(1, 1));

/* ---------------------------------------------------------------- Letras --- */

let ready: Promise<string[]> | undefined;
/** Letras del editor que este equipo tiene. Las que faltan darían medidas de otra. */
export function availableFamilies() {
  ready ??= (async () => {
    const families = FONT_FAMILIES.map(({ value }) => value).filter((f) => !/^system/.test(f));
    await Promise.all(
      families.map((family) => document.fonts.load(`16px ${fontStack(family)}`).catch(() => []))
    );
    const ctx = context();
    const width = (stack: string) => {
      ctx.font = '72px ' + stack;
      return ctx.measureText('mwilaG0').width;
    };
    return families.filter((family) => {
      const name = `"${family.split(',')[0].replace(/["']/g, '')}"`;
      return ['monospace', 'serif'].some((other) => width(`${name}, ${other}`) !== width(other));
    });
  })();
  return ready;
}

/** Medidas de un texto por cada píxel de tamaño de letra. */
interface Metrics {
  left: number;
  width: number;
  advance: number;
  /** De la línea base al punto más alto de la primera línea y al más bajo de la última. */
  above: number;
  below: number;
  /** Lo mismo, pero de la letra entera. Con esto coloca las líneas el navegador. */
  ascent: number;
  descent: number;
}
function measure(lines: string[], family: string, weight: Weight): Metrics {
  const ctx = context();
  const size = 100;
  ctx.font = `${weight} ${size}px ${fontStack(family)}`;
  ctx.letterSpacing = '0px';
  const all = lines.map((line) => ctx.measureText(line));
  const left = Math.min(...all.map((m) => -m.actualBoundingBoxLeft));
  const right = Math.max(...all.map((m) => m.actualBoundingBoxRight));
  return {
    left: left / size,
    width: (right - left) / size,
    advance: Math.max(...all.map((m) => m.width)) / size,
    above: all[0].actualBoundingBoxAscent / size,
    below: all[all.length - 1].actualBoundingBoxDescent / size,
    ascent: all[0].fontBoundingBoxAscent / size,
    descent: all[0].fontBoundingBoxDescent / size,
  };
}

const known = new Map<string, Weight[]>();
/** Grosores que la letra tiene de verdad. Si le falta uno, el navegador usa otro. */
function weightsOf(family: string) {
  const widths = new Set<number>();
  const list =
    known.get(family) ??
    WEIGHTS.filter((weight) => {
      const { width } = measure(['mwilaG0'], family, weight);
      return !widths.has(width) && widths.add(width);
    });
  known.set(family, list);
  return list;
}

/** Lo que ocupa un texto. Con un ancho, las líneas que no caben se parten. */
export function textSize(text: string, typography: TypographySpec, width?: number) {
  const box = document.createElement('div');
  box.style.cssText = cssText({
    position: 'fixed',
    visibility: 'hidden',
    ...typeStyle(typography),
    whiteSpace: width ? 'pre-wrap' : 'pre',
    overflowWrap: 'break-word',
    width: width ? width + 'px' : 'max-content',
  });
  box.textContent = text;
  document.body.append(box);
  const size = box.getBoundingClientRect();
  box.remove();
  return { width: size.width, height: size.height };
}

/* ----------------------------------------------------------------- Tinta --- */

const VISIBLE = 60;

export const channels = (c: number) => [c >> 16, (c >> 8) & 255, c & 255];

/**
 * Color de unas letras. En los bordes suavizados cada canal se mezcla a su manera,
 * pero la suma de todos apunta al color de verdad.
 */
export function inkColor(colors: number[], background: number) {
  const base = channels(background);
  // Son miles de colores por capa: sin crear una lista para cada uno.
  const sum = [0, 0, 0];
  for (const c of colors) {
    sum[0] += (c >> 16) - base[0];
    sum[1] += ((c >> 8) & 255) - base[1];
    sum[2] += (c & 255) - base[2];
  }
  const length = Math.hypot(...sum);
  if (!length) return dominant(colors);
  const reach = Float64Array.from(
    colors,
    (c) =>
      (((c >> 16) - base[0]) * sum[0]) / length +
      ((((c >> 8) & 255) - base[1]) * sum[1]) / length +
      (((c & 255) - base[2]) * sum[2]) / length
  );
  const far = reach.slice().sort()[Math.floor(reach.length * 0.95)];
  const [r, g, b] = base.map((v, k) =>
    Math.max(0, Math.min(255, Math.round(v + (sum[k] / length) * far)))
  );
  const guess = (r << 16) | (g << 8) | b;
  // Los píxeles cubiertos del todo dan el color exacto.
  const solid = commonest(colors.filter((_, i) => reach[i] > far * 0.93));
  return solid !== undefined && contrast(solid, guess) < 24 ? solid : guess;
}

/** Cuánto color de letra hay en cada píxel. */
export function coverage(data: Uint8ClampedArray, color: number, background: number) {
  const [br, bg, bb] = channels(background);
  const [r, g, b] = channels(color);
  const [vr, vg, vb] = [r - br, g - bg, b - bb];
  const scale = 255 / (vr * vr + vg * vg + vb * vb || 1);
  const alpha = new Uint8ClampedArray(data.length / 4);
  for (let i = 0; i < alpha.length; i++)
    if (data[i * 4 + 3])
      alpha[i] =
        ((data[i * 4] - br) * vr + (data[i * 4 + 1] - bg) * vg + (data[i * 4 + 2] - bb) * vb) *
        scale;
  return alpha;
}

/** Recorta a la zona con tinta entre dos columnas. */
function crop({ width, height, alpha, ...colors }: Ink, from = 0, to = width) {
  let [left, right, top, bottom] = [to, from, height, 0];
  for (let y = 0; y < height; y++)
    for (let x = from; x < to; x++)
      if (alpha[y * width + x] > VISIBLE) {
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
  if (left >= right) return null;
  const size = { width: right - left, height: bottom - top };
  const part = new Uint8ClampedArray(size.width * size.height);
  for (let y = 0; y < size.height; y++) {
    const start = (top + y) * width + left;
    part.set(alpha.subarray(start, start + size.width), y * size.width);
  }
  return { left, top, ink: { ...size, ...colors, alpha: part } };
}
type Piece = NonNullable<ReturnType<typeof crop>>;

/**
 * Trozos que podrían ser el texto: todo, o todo menos lo que hay separado a un
 * lado. Un botón puede llevar un icono, y una lista, una flecha.
 */
function pieces(ink: Ink, lines: number): Piece[] {
  const whole = crop(ink);
  if (!whole) return [];
  if (lines > 1) return [whole];
  const gap = Math.max(4, whole.ink.height * 0.3);
  const groups: [number, number][] = [];
  let empty = Infinity;
  for (let x = 0; x < ink.width; x++) {
    let filled = false;
    for (let y = 0; y < ink.height && !filled; y++) filled = ink.alpha[y * ink.width + x] > VISIBLE;
    if (!filled) empty++;
    else {
      if (empty >= gap) groups.push([x, x + 1]);
      groups[groups.length - 1][1] = x + 1;
      empty = 0;
    }
  }
  const last = groups.length;
  const parts = [whole];
  for (const [a, b] of [
    [1, last],
    [0, last - 1],
    [1, last - 1],
  ])
    if (b > a) {
      const part = crop(ink, groups[a][0], groups[b - 1][1]);
      if (part) parts.push(part);
    }
  return parts;
}

/* --------------------------------------------------------------- Parecido --- */

/** Una letra concreta con la que escribir el texto. */
interface Face {
  family: string;
  weight: Weight;
  size: number;
  spacing: number;
  /** Distancia entre líneas. */
  pitch: number;
}

const css = (c: number) => '#' + c.toString(16).padStart(6, '0');
const sum = (list: Uint8ClampedArray) => list.reduce((total, value) => total + value, 0);
/** Sitio alrededor del texto dibujado para poder compararlo un píxel más allá. */
const MARGIN = 2;
/** Lo que el suavizado asoma, de media, por cada lado de las letras. */
const BLUR = 0.25;

/**
 * Escribe el texto con esa letra y busca dónde coincide mejor con el original.
 * La diferencia es 0 si son iguales y 1 si no comparten nada.
 */
function compare({ ink, left, top }: Piece, lines: string[], metrics: Metrics, face: Face) {
  const { width, height, alpha, color, background } = ink;
  const { family, weight, size, spacing, pitch } = face;
  const [w, h] = [width + MARGIN * 2, height + MARGIN * 2];
  const ctx = context();
  if (ctx.canvas.width < w || ctx.canvas.height < h) {
    ctx.canvas.width = Math.max(ctx.canvas.width, w);
    ctx.canvas.height = Math.max(ctx.canvas.height, h);
  }
  // Con los mismos colores, porque el navegador engorda o afina las letras según ellos.
  ctx.fillStyle = css(background);
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = css(color);
  ctx.font = `${weight} ${size}px ${fontStack(family)}`;
  ctx.letterSpacing = spacing + 'px';
  const x = Math.round(BLUR - metrics.left * size);
  const base = Math.round(metrics.above * size);
  lines.forEach((line, i) => ctx.fillText(line, MARGIN + x, MARGIN + base + Math.round(i * pitch)));
  const drawn = coverage(ctx.getImageData(0, 0, w, h).data, color, background);
  const all = sum(drawn);

  /** Lo que no coincide si el dibujo se mueve unos píxeles. */
  const difference = (dx: number, dy: number) => {
    let [different, inside] = [0, 0];
    for (let j = 0; j < height; j++) {
      const row = (j + MARGIN - dy) * w + MARGIN - dx;
      for (let i = 0; i < width; i++) {
        const value = drawn[row + i];
        inside += value;
        different += Math.abs(value - alpha[j * width + i]);
      }
    }
    return different + all - inside;
  };
  // El borde de las letras no siempre llega a pintar: se prueba un píxel a cada lado.
  const best = { dx: 0, dy: 0, value: difference(0, 0) };
  const attempt = (dx: number, dy: number) => {
    const value = difference(dx, dy);
    if (value < best.value) Object.assign(best, { dx, dy, value });
  };
  attempt(0, -1);
  attempt(0, 1);
  const { dy } = best;
  attempt(-1, dy);
  attempt(1, dy);
  return {
    difference: best.value / (all + sum(alpha) || 1),
    /** Dónde empieza el texto y dónde se apoya la primera línea. */
    x: left + x + best.dx,
    base: top + base + best.dy,
  };
}

interface Fit {
  piece: Piece;
  metrics: Metrics;
  face: Face;
  /** 0 si coincide con el original. Desde 1, no se parece en nada. */
  score: number;
}
function fit(piece: Piece, lines: string[], family: string, weight: Weight): Fit {
  const metrics = measure(lines, family, weight);
  const [wide, high] = [piece.ink.width, piece.ink.height].map((v) => Math.max(1, v - BLUR * 2));
  const tall = metrics.above + metrics.below;
  const several = lines.length > 1;
  // El tamaño que mejor cuadra a la vez a lo ancho y a lo alto.
  let size = several
    ? wide / metrics.width
    : (wide * metrics.width + high * tall) / (metrics.width ** 2 + tall ** 2);
  const near = (value: number, margin: number) => Math.abs(value / size - 1) <= margin;
  const [whole, half] = [Math.round(size), round(size, 2)];
  // Un píxel de más o de menos pesa mucho en una letra pequeña y poco en una grande.
  size = near(whole, size < 17 ? 0.03 : 0.015) ? whole : near(half, 0.02) ? half : round(size, 10);
  const letters = Math.max(...lines.map((line) => line.length));
  const spacing = letters > 1 ? (wide - metrics.width * size) / (letters - 1) : 0;
  const pitch = several ? (high - tall * size) / (lines.length - 1) : 0;
  const face = { family, weight, size, spacing, pitch };
  // La proporción cuenta aparte: abrir o cerrar las letras la disimula.
  const shape = several ? 0 : Math.abs(Math.log(((wide / high) * tall) / metrics.width));
  const { difference } = compare(piece, lines, metrics, face);
  return { piece, metrics, face, score: difference + Math.min(0.5, shape / 2) };
}
const attempts = (parts: Piece[], lines: string[], family: string) =>
  parts.flatMap((part) => weightsOf(family).map((weight) => fit(part, lines, family, weight)));
const closest = (fits: Fit[]) =>
  // Ante un parecido casi igual gana la opción más sencilla, que va antes.
  fits.reduce((best, next) => (next.score < best.score * 0.97 ? next : best));

const linesOf = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

/** Una interfaz suele usar una sola letra: se elige entre todos sus textos. */
export function commonFamily(samples: Sample[], families: string[]) {
  const useful = samples
    .filter(({ ink, text }) => ink.width * ink.height < 12000 && !text.includes('\n'))
    .sort((a, b) => b.text.length - a.text.length)
    .slice(0, 8)
    .map(({ ink, text }) => ({ parts: pieces(ink, 1), lines: [text] }))
    .filter(({ parts }) => parts.length);
  const rank = (list: string[], tests: typeof useful) =>
    list
      .map((family) => ({
        family,
        score: tests.reduce(
          (sum, { parts, lines }) =>
            sum + Math.min(1, closest(attempts(parts, lines, family)).score),
          0
        ),
      }))
      .sort((a, b) => a.score - b.score);
  // Con tres textos se descartan casi todas; el resto decide entre las parecidas.
  const finalists = rank(families, useful.slice(0, 3)).slice(0, 3);
  return rank(
    finalists.map(({ family }) => family),
    useful
  )[0].family;
}

/** Letra, tamaño, grosor y sitio de un texto. Nada si no es el que se ve. */
export function matchLettering({ ink, text }: Sample, family: string): Lettering | null {
  const lines = linesOf(text);
  const parts = lines.length ? pieces(ink, lines.length) : [];
  if (!parts.length) return null;
  const { metrics, piece, face, score } = closest(attempts(parts, lines, family));
  const { weight, size, spacing, pitch } = face;
  if (score > TOO_DIFFERENT || size < 4) return null;
  // Un ajuste mínimo entre letras no se nota y ensucia el diseño y el código.
  const letters = Math.max(...lines.map((line) => line.length));
  const spread = Math.abs(spacing * letters) > piece.ink.width * 0.025;
  const letterSpacing = spread ? round(spacing, 20) : 0;
  const lineHeight =
    lines.length > 1 ? Math.min(5, Math.max(0.8, round(pitch / size, 100))) : LINE_HEIGHT;
  const { x, base } = compare(piece, lines, metrics, { ...face, spacing: letterSpacing });
  const line = lineHeight * size;
  // Como el navegador: reparte lo que sobra de la línea por encima y por debajo de la
  // letra, y por encima deja siempre un número entero.
  const [ascent, descent] = [Math.round(metrics.ascent * size), Math.round(metrics.descent * size)];
  const above = Math.floor((line - ascent - descent) / 2) + ascent;
  return {
    typography: {
      fontFamily: family,
      fontWeight: weight,
      fontSize: size,
      lineHeight,
      letterSpacing,
    },
    box: {
      x,
      y: base - above,
      width: metrics.advance * size + letterSpacing * letters,
      height: line * lines.length,
    },
    letters:
      piece === parts[0] ? undefined : { left: piece.left, right: piece.left + piece.ink.width },
  };
}

/**
 * Tamaño aproximado cuando no se sabe qué pone. La línea base es la última fila
 * con mucha tinta; de ahí a lo más alto hay unas siete décimas de la letra.
 */
export function guessSize(ink: Ink, text = '') {
  const part = crop(ink);
  if (!part) return null;
  const { width, height, alpha } = part.ink;
  const rows = Array.from({ length: height }, (_, y) => {
    let sum = 0;
    for (let x = 0; x < width; x++) sum += alpha[y * width + x];
    return sum;
  });
  const most = Math.max(...rows);
  const base = rows.findLastIndex((sum) => sum > most * 0.35) + 1;
  // Entre una línea y la siguiente hay más o menos vez y media el tamaño de la letra.
  const between = 1.45 * (text.split('\n').length - 1);
  return Math.max(8, Math.min(200, Math.round(base / (0.72 + between))));
}
