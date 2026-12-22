import type { Rect } from './regions';

/** Una mancha de píxeles vecinos y parecidos. */
export interface Blob extends Rect {
  count: number;
  /** Valor de su primer píxel. */
  value: number;
}

/**
 * Numera las manchas de una imagen. `tolerance` se compara con el vecino y no con el
 * primer píxel: así un degradado o una sombra suaves son una sola superficie, y basta
 * un escalón para separarlas. Las manchas de menos de `least` píxeles quedan a 0.
 */
export function findBlobs(
  values: Uint32Array,
  width: number,
  height: number,
  tolerance: number,
  least: number
) {
  const ids = new Int32Array(values.length),
    sizes = new Int32Array(values.length);
  const root = (i: number) => {
    while (ids[i] !== i) i = ids[i];
    return i;
  };
  const alike = (a: number, b: number) =>
    a === b ||
    (tolerance > 0 &&
      Math.abs((a & 255) - (b & 255)) <= tolerance &&
      Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)) <= tolerance &&
      Math.abs(((a >> 16) & 255) - ((b >> 16) & 255)) <= tolerance);
  // Una superficie no se une a otra por un puente de un solo píxel: a cada píxel lo tiene que
  // acompañar el de al lado. Las letras, en cambio, tienen trazos así de finos.
  const thick = tolerance > 0;
  const before = new Uint8Array(width);
  for (let y = 0, i = 0; y < height; y++) {
    let beside = 0;
    for (let x = 0; x < width; x++, i++) {
      const value = values[i];
      ids[i] = i;
      if (!value) {
        before[x] = beside = 0;
        continue;
      }
      const across = x && alike(value, values[i - 1]) ? 1 : 0,
        down = y && alike(value, values[i - width]) ? 1 : 0;
      let id = i;
      if (across && (!thick || before[x])) id = ids[i - 1];
      if (down && (!thick || beside)) {
        const above = ids[i - width];
        if (id === i) id = above;
        else if (above !== id) {
          const a = root(id),
            b = root(above);
          id = ids[a] = ids[b] = Math.min(a, b);
        }
      }
      ids[i] = id;
      before[x] = across;
      beside = down;
    }
  }
  // Quien manda en una mancha es su primer píxel, así que basta una pasada en orden.
  for (let i = 0; i < ids.length; i++) sizes[(ids[i] = ids[ids[i]])]++;
  const list: Blob[] = [{ x: 0, y: 0, width: 0, height: 0, count: 0, value: 0 }];
  for (let y = 0, i = 0; y < height; y++)
    for (let x = 0; x < width; x++, i++) {
      if (ids[i] === i) {
        const wanted = sizes[i] >= least && values[i];
        ids[i] = wanted ? list.length : 0;
        if (wanted) list.push({ x, y, width: 0, height: 0, count: sizes[i], value: values[i] });
      } else ids[i] = ids[ids[i]];
      if (!ids[i]) continue;
      // Hasta el final, ancho y alto guardan la última columna y la última fila.
      const blob = list[ids[i]];
      if (x < blob.x) blob.x = x;
      if (x > blob.width) blob.width = x;
      blob.height = y;
    }
  for (const blob of list) {
    blob.width += 1 - blob.x;
    blob.height += 1 - blob.y;
  }
  return { ids, list };
}
