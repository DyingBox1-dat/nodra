/** Los píxeles de una imagen. Leer un `ImageData` de verdad cuesta más en cada acceso. */
export type Picture = Pick<ImageData, 'data' | 'width' | 'height'>;

export function rgb(data: Uint8ClampedArray, i: number) {
  return (data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2];
}
export function contrast(a: number, b: number) {
  return Math.max(
    Math.abs((a >> 16) - (b >> 16)),
    Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)),
    Math.abs((a & 255) - (b & 255))
  );
}
/** El color del medio, canal a canal. No lo mueven el grano ni una mota suelta. */
export function middle(colors: number[]) {
  const channel = (shift: number) =>
    colors.map((c) => (c >> shift) & 255).sort((a, b) => a - b)[colors.length >> 1] << shift;
  return channel(16) | channel(8) | channel(0);
}
/** Un color del tono que más se repite. */
export function dominant(colors: number[]) {
  const buckets = new Map<number, number>();
  let max = 0,
    result = 0;
  for (const c of colors) {
    const key = c & 0xf8f8f8;
    const count = (buckets.get(key) ?? 0) + 1;
    buckets.set(key, count);
    if (count > max) {
      result = c;
      max = count;
    }
  }
  return result;
}
/** El color exacto que más se repite. */
export function commonest(colors: number[]): number | undefined {
  const times = new Map<number, number>();
  let best = colors[0];
  for (const c of colors) {
    const count = (times.get(c) ?? 0) + 1;
    times.set(c, count);
    if (count > (times.get(best) ?? 0)) best = c;
  }
  return best;
}

export interface Point {
  x: number;
  y: number;
  color: number;
}
/** El plano que mejor explica cómo cambia el color: en un degradado recto, casi exacto. */
export function fitPlane(points: Point[]) {
  const n = points.length;
  const mean = (value: (p: Point) => number) => points.reduce((sum, p) => sum + value(p), 0) / n;
  const [mx, my] = [mean((p) => p.x), mean((p) => p.y)];
  const sxx = mean((p) => (p.x - mx) ** 2),
    syy = mean((p) => (p.y - my) ** 2),
    sxy = mean((p) => (p.x - mx) * (p.y - my));
  const det = sxx * syy - sxy * sxy;
  if (n < 12 || det < 1) return;
  const channels = [16, 8, 0].map((shift) => {
    const m = mean((p) => (p.color >> shift) & 255),
      sx = mean((p) => (p.x - mx) * (((p.color >> shift) & 255) - m)),
      sy = mean((p) => (p.y - my) * (((p.color >> shift) & 255) - m));
    const gx = (sx * syy - sy * sxy) / det,
      gy = (sy * sxx - sx * sxy) / det;
    return { shift, gx, gy, base: m - gx * mx - gy * my };
  });
  return {
    channels,
    /** Lo que se aparta un punto. */
    off: ({ x, y, color }: Point) =>
      channels.reduce(
        (most, { shift, gx, gy, base }) =>
          Math.max(most, Math.abs(((color >> shift) & 255) - base - gx * x - gy * y)),
        0
      ),
  };
}

/**
 * Una captura reenviada suele llegar en JPEG, con motas alrededor de cada letra. En ese caso
 * devuelve su color a los píxeles que casi tienen uno de los más usados.
 */
export function clean({ width, height, data }: ImageData) {
  const total = width * height,
    seen = new Map<number, number>();
  for (let i = 0; i < total; i += 31) {
    const c = rgb(data, i);
    seen.set(c, (seen.get(c) ?? 0) + 1);
  }
  const common = [...seen.keys()]
    .filter((c) => seen.get(c)! > total / 31000)
    .sort((a, b) => seen.get(b)! - seen.get(a)!);
  // En una captura limpia, lo que no es fondo se distingue bien de él.
  let marks = 0,
    faint = 0;
  for (let i = 1; i < total; i++) {
    if (rgb(data, i - 1) !== common[0]) continue;
    const step = contrast(rgb(data, i), common[0]);
    if (step > 1) marks++;
    if (step > 1 && step < 6) faint++;
  }
  if (faint <= 0.2 * marks) return;
  const flat = common.filter((c, i) => common.findIndex((o) => contrast(o, c) <= 2) === i);
  const out = new Uint8ClampedArray(data);
  const nearest = new Map<number, number>();
  for (let i = 0; i < total; i++) {
    const c = rgb(data, i);
    let best = nearest.get(c);
    if (best === undefined) {
      best = flat.reduce((a, b) => (contrast(b, c) < contrast(a, c) ? b : a));
      if (contrast(best, c) > 20) best = c;
      nearest.set(c, best);
    }
    out.set([best >> 16, (best >> 8) & 255, best & 255], i * 4);
  }
  return { width, height, data: out } as ImageData;
}
