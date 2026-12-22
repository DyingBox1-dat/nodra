// Una pantalla dibujada a mano: aquí no hay navegador ni letras de verdad.
import { detect, rgb, type Rect } from '../../src/services/detection';

const LETTERS: Record<string, string[]> = {
  n: ['11110', '10001', '10001', '10001', '10001', '10001', '10001'],
  o: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  e: ['01110', '10001', '10001', '11111', '10000', '10000', '01111'],
  t: ['00100', '01110', '00100', '00100', '00100', '00100', '00011'],
  a: ['01110', '00001', '01111', '10001', '10001', '10001', '01111'],
  r: ['10110', '11001', '10000', '10000', '10000', '10000', '10000'],
  s: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
};
export type Color = number | ((x: number, y: number) => number);
export class Screen {
  readonly data: Uint8ClampedArray;
  constructor(
    readonly width: number,
    readonly height: number,
    background: Color = 0xffffff
  ) {
    this.data = new Uint8ClampedArray(width * height * 4);
    this.box(0, 0, width, height, background);
  }
  box(x: number, y: number, width: number, height: number, color: Color, radius = 0) {
    for (let py = Math.max(0, y); py < Math.min(this.height, y + height); py++)
      for (let px = Math.max(0, x); px < Math.min(this.width, x + width); px++) {
        const dx = Math.max(x + radius - px - 0.5, px + 0.5 - (x + width - radius), 0),
          dy = Math.max(y + radius - py - 0.5, py + 0.5 - (y + height - radius), 0);
        if (Math.hypot(dx, dy) > Math.max(radius, 0.5)) continue;
        const c = typeof color === 'number' ? color : color(px, py);
        this.data.set([c >> 16, (c >> 8) & 255, c & 255, 255], (py * this.width + px) * 4);
      }
    return this;
  }
  /** Caja con los bordes suavizados, como las que dibuja un navegador. */
  smooth(
    x: number,
    y: number,
    width: number,
    height: number,
    color: Color,
    [tl, tr, br, bl]: number[]
  ) {
    for (let py = Math.max(0, y); py < Math.min(this.height, y + height); py++)
      for (let px = Math.max(0, x); px < Math.min(this.width, x + width); px++) {
        const [i, j] = [px + 0.5 - x, py + 0.5 - y];
        const [left, top] = [i < width / 2, j < height / 2];
        const r = top ? (left ? tl : tr) : left ? bl : br;
        const [dx, dy] = [r - (left ? i : width - i), r - (top ? j : height - j)];
        const cover = dx > 0 && dy > 0 ? Math.max(0, Math.min(1, r - Math.hypot(dx, dy) + 0.5)) : 1;
        const c = typeof color === 'number' ? color : color(px, py);
        const at = (py * this.width + px) * 4;
        [c >> 16, (c >> 8) & 255, c & 255].forEach((v, k) => {
          this.data[at + k] += (v - this.data[at + k]) * cover;
        });
      }
    return this;
  }
  /** Caja con borde de un píxel. */
  outlined(
    x: number,
    y: number,
    width: number,
    height: number,
    fill: Color,
    border: number,
    r = 6
  ) {
    return this.box(x, y, width, height, border, r).box(
      x + 1,
      y + 1,
      width - 2,
      height - 2,
      fill,
      r - 1
    );
  }
  /** Palabras con letras de 5×7 cuadros. Devuelve lo que ocupan. */
  text(x: number, y: number, text: string, color = 0x111827, size = 2): Rect {
    let at = x;
    for (const letter of text) {
      LETTERS[letter]?.forEach((row, r) =>
        [...row].forEach((dot, c) => {
          if (dot === '1') this.box(at + c * size, y + r * size, size, size, color);
        })
      );
      at += (letter === ' ' ? 4 : 6) * size;
    }
    return { x, y, width: at - size - x, height: 7 * size };
  }
  /** Lo mismo que daría un navegador. */
  get image() {
    return this as unknown as ImageData;
  }
  color(x: number, y: number) {
    return rgb(this.data, y * this.width + x);
  }
  detect(scale = 1) {
    return detect(this.image, this.width * scale, this.height * scale);
  }
}
/** Algo parecido a una foto: manchas de colores que cambian poco a poco y con grano. */
export const photo: Color = (x, y) => {
  const wave = (a: number, b: number, c: number) =>
    Math.round(120 + 80 * Math.sin(x / a + c) * Math.cos(y / b) + ((x * 7919 + y * 104729) % 23));
  return (wave(31, 23, 0) << 16) | (wave(19, 37, 1) << 8) | wave(43, 17, 2);
};
export const GREY = 0xd1d5db,
  SOFT = 0xf3f4f6,
  BLUE = 0x2563eb;
