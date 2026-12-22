import { toHex } from '../core/color';
import { surface } from './render';

/** Los colores que más se ven en una imagen, agrupando los tonos casi iguales. */
export function imagePalette(image: HTMLImageElement, limit = 6) {
  const size = 48;
  const ctx = surface(size, size);
  ctx.drawImage(image, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  const groups = new Map<number, { count: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b, a] = data.subarray(i, i + 4);
    if (a < 120) continue;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const group = groups.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    group.count++;
    group.r += r;
    group.g += g;
    group.b += b;
    groups.set(key, group);
  }
  const colors: { r: number; g: number; b: number }[] = [];
  for (const { count, r, g, b } of [...groups.values()].sort((a, b) => b.count - a.count)) {
    const color = { r: r / count, g: g / count, b: b / count };
    const known = colors.some(
      (c) =>
        Math.max(Math.abs(c.r - color.r), Math.abs(c.g - color.g), Math.abs(c.b - color.b)) < 14
    );
    if (!known) colors.push(color);
    if (colors.length === limit) break;
  }
  return colors.map(({ r, g, b }) =>
    toHex({ r: Math.round(r), g: Math.round(g), b: Math.round(b) })
  );
}
