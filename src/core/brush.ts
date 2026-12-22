import type { CanvasNode, Point2D } from '../types/editor';

type Tip = NonNullable<CanvasNode['brushShape']>;
export interface BrushStroke {
  d: string;
  /** Es una línea con el grosor del pincel, y no una forma rellena. */
  line: boolean;
}

/** Más huellas de las que nadie puede distinguir en un trazo, por largo que sea. */
const MOST_MARKS = 10000;

/**
 * Dibujo de un trazo del pincel. Es siempre una sola forma, para que las zonas por las que
 * se pasa dos veces no se vean más opacas.
 */
export function brushStroke(
  points: Point2D[],
  size: number,
  shape: Tip,
  spacing: number
): BrushStroke {
  if (!points.length || size <= 0) return { d: '', line: false };
  const step = (size * spacing) / 100;
  // Con huellas redondas tan juntas que el borde no llega a ondular ni una décima de píxel,
  // una línea gruesa se ve igual y no crece con cada milímetro recorrido.
  if (shape === 'round' && step * step <= size * 0.4) return { d: line(points), line: true };
  if (shape === 'square' && step <= 0.25) return { d: sweep(points, size), line: false };
  return { d: marks(points, size, shape, step, spacing), line: false };
}

const coord = (value: number) => Math.round(value * 1000) / 1000;
const line = (points: Point2D[]) =>
  'M' +
  points.map((p) => coord(p.x) + ' ' + coord(p.y)).join('L') +
  // Un toque sin mover el ratón también deja su punto.
  (points.length === 1 ? 'h0' : '');

/** El contorno que barre un cuadrado al ir de un punto al siguiente. */
function sweep(points: Point2D[], size: number) {
  const radius = size / 2;
  const [first] = points;
  const path = [`M${coord(first.x - radius)} ${coord(first.y - radius)}h${size}v${size}h-${size}Z`];
  for (let i = 1; i < points.length; i++) {
    let [a, b] = [points[i - 1], points[i]];
    if (a.x > b.x) [a, b] = [b, a];
    const l = coord(a.x - radius);
    const r = coord(b.x + radius);
    const [ay, by] = [coord(a.y), coord(b.y)];
    path.push(
      ay <= by
        ? `M${l} ${ay - radius}h${size}L${r} ${by - radius}v${size}h-${size}L${l} ${ay + radius}Z`
        : `M${l} ${ay - radius}L${r - size} ${by - radius}h${size}v${size}L${l + size} ${ay + radius}h-${size}Z`
    );
  }
  return path.join('');
}

/** Las huellas una a una, a la misma distancia aunque el ratón vaya a tirones. */
function marks(points: Point2D[], size: number, shape: Tip, step: number, spacing: number) {
  const radius = size / 2;
  const mark =
    shape === 'square'
      ? (x: number, y: number) =>
          `M${coord(x - radius)} ${coord(y - radius)}h${size}v${size}h-${size}Z`
      : (x: number, y: number) =>
          `M${coord(x - radius)} ${coord(y)}a${radius} ${radius} 0 1 1 ${size} 0a${radius} ${radius} 0 1 1 -${size} 0Z`;
  let length = 0;
  for (let i = 1; i < points.length; i++)
    length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  const stride = Math.max(step, length / MOST_MARKS, Number.EPSILON);
  const path = [mark(points[0].x, points[0].y)];
  let next = stride;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const distance = Math.hypot(dx, dy);
    if (!distance || !Number.isFinite(distance)) continue;
    // Lo que falta para la siguiente huella pasa de un tramo al otro.
    for (; next <= distance; next += stride)
      path.push(mark(a.x + (dx * next) / distance, a.y + (dy * next) / distance));
    next -= distance;
  }
  const last = points[points.length - 1];
  if (next < stride && spacing <= 100) path.push(mark(last.x, last.y));
  return path.join('');
}
