import type { Point2D } from '../types/editor';

// Un solo relleno con orientación uniforme evita acumular opacidad al solapar huellas.
// Conservar la distancia pendiente entre eventos hace el trazo independiente del ratón.
export function brushPath(
  points: Point2D[],
  size: number,
  shape: 'round' | 'square',
  spacing: number
) {
  if (!points.length || size <= 0) return '';
  const radius = size / 2;
  const stamp =
    shape === 'square'
      ? 'h' + size + 'v' + size + 'h-' + size + 'Z'
      : 'a' +
        radius +
        ' ' +
        radius +
        ' 0 1 1 ' +
        size +
        ' 0a' +
        radius +
        ' ' +
        radius +
        ' 0 1 1 -' +
        size +
        ' 0Z';
  const coord = (v: number) => Math.round(v * 1000) / 1000;
  const mark = (p: Point2D) =>
    'M' + coord(p.x - radius) + ' ' + coord(p.y - (shape === 'square' ? radius : 0)) + stamp;
  const length = points.reduce(
    (sum, p, i) => (i ? sum + Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) : 0),
    0
  );
  const step = (size * spacing) / 100;
  // Con separaciones menores de un píxel de pantalla incluso al zoom máximo,
  // trazar el contorno barrido evita miles de cuadrados prácticamente idénticos.
  if (shape === 'square' && step <= 0.25) {
    const path = [mark(points[0])];
    for (let i = 1; i < points.length; i++) {
      let a = points[i - 1],
        b = points[i];
      if (a.x > b.x) [a, b] = [b, a];
      const l = a.x - radius,
        r = b.x + radius;
      if (a.y <= b.y) {
        path.push(
          `M${l} ${a.y - radius}h${size}L${r} ${b.y - radius}v${size}h-${size}L${l} ${a.y + radius}Z`
        );
      } else {
        path.push(
          `M${l} ${a.y - radius}L${r - size} ${b.y - radius}h${size}v${size}L${l + size} ${a.y + radius}h-${size}Z`
        );
      }
    }
    return path.join('');
  }
  const stride = Math.max(step, length / 40000, Number.EPSILON);
  let next = stride;
  const path = [mark(points[0])];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy);
    if (!len || !Number.isFinite(len)) continue;
    for (; next <= len; next += stride) {
      path.push(mark({ x: a.x + (dx * next) / len, y: a.y + (dy * next) / len }));
    }
    next -= len;
  }
  if (next < stride && spacing <= 100) path.push(mark(points[points.length - 1]));
  return path.join('');
}
