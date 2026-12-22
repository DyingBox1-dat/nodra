import { describe, expect, it } from 'vitest';
import { bottom, right, type Rect } from '../../src/services/detection';
import { readShadow, shadowColor, type Shadow } from '../../src/services/shadow';
import { paperColor, square } from '../../src/services/shape';
import { GREY, photo, Screen, SOFT } from './_screen';

type Cast = Pick<Shadow, 'x' | 'y' | 'blur' | 'spread' | 'color' | 'alpha'>;

/** Dibuja una sombra de CSS. Difumina sumando muchas muestras, sin la fórmula del programa. */
function cast(screen: Screen, r: Rect, { x, y, blur, spread, color, alpha }: Cast) {
  const sigma = blur / 2;
  const blurred = (from: number, to: number, length: number) =>
    Array.from({ length }, (_, p) => {
      let [sum, total] = [0, 0];
      for (let d = -3 * sigma; d <= 3 * sigma; d += sigma / 24) {
        const weight = Math.exp((-d * d) / (2 * sigma * sigma));
        total += weight;
        if (p + 0.5 + d >= from && p + 0.5 + d < to) sum += weight;
      }
      return sum / total;
    });
  const across = blurred(r.x + x - spread, right(r) + x + spread, screen.width);
  const down = blurred(r.y + y - spread, bottom(r) + y + spread, screen.height);
  for (let py = 0; py < screen.height; py++)
    for (let px = 0; px < screen.width; px++) {
      const at = (py * screen.width + px) * 4,
        cover = across[px] * down[py] * alpha;
      color.forEach((c, k) => (screen.data[at + k] += (c - screen.data[at + k]) * cover));
    }
}
const fill = (screen: Screen, r: Rect, color = 0xffffff) =>
  screen.box(r.x, r.y, r.width, r.height, color);
const NIGHT = [15, 23, 42];

/** Que se parezca a la sombra que se dibujó: a un par de píxeles no se nota. */
function expectShadow(found: Shadow | undefined, wanted: Cast) {
  expect(found).toBeDefined();
  expect(Math.abs(found!.x - wanted.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(found!.y - wanted.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(found!.blur - wanted.blur)).toBeLessThanOrEqual(1 + wanted.blur * 0.15);
  expect(Math.abs(found!.spread - wanted.spread)).toBeLessThanOrEqual(1);
  expect(Math.abs(found!.alpha - wanted.alpha)).toBeLessThanOrEqual(0.04);
}

describe('sombra de una caja', () => {
  const card = { x: 90, y: 70, width: 260, height: 150 };

  it('deduce cuánto baja, cuánto se difumina y de qué color es', () => {
    for (const wanted of [
      { x: 0, y: 1, blur: 3, spread: 0, color: [0, 0, 0], alpha: 0.2 },
      { x: 0, y: 8, blur: 24, spread: 0, color: NIGHT, alpha: 0.14 },
      { x: 0, y: 12, blur: 40, spread: 0, color: [0, 0, 0], alpha: 0.4 },
      { x: 6, y: 6, blur: 14, spread: 0, color: NIGHT, alpha: 0.3 },
    ]) {
      const screen = new Screen(440, 320, SOFT);
      cast(screen, card, wanted);
      fill(screen, card);
      expectShadow(readShadow(screen.image, [card], square, [card], SOFT), wanted);
    }
  });

  it('en unas tarjetas seguidas cuenta la sombra de todas', () => {
    const cards = [30, 146, 262].map((y) => ({ x: 24, y, width: 320, height: 100 }));
    const wanted = { x: 0, y: 8, blur: 24, spread: 0, color: NIGHT, alpha: 0.12 };
    const screen = new Screen(368, 420, SOFT);
    for (const r of cards) cast(screen, r, wanted);
    for (const r of cards) fill(screen, r);
    expectShadow(readShadow(screen.image, cards, square, cards, SOFT), wanted);
  });

  it('se escribe como en CSS', () => {
    const shadow = { x: 0, y: 8, blur: 24, spread: 0, color: NIGHT, alpha: 0.14, ground: SOFT };
    expect(shadowColor(shadow)).toBe('rgba(15,23,42,0.14)');
  });

  it('no ve sombra en una caja sin ella, con borde, sobre un degradado o sobre una foto', () => {
    const grounds = {
      liso: SOFT,
      degradado: (x: number, y: number) => ((230 - (y >> 1)) << 16) | ((200 - (x >> 2)) << 8) | 220,
      foto: photo,
    };
    for (const [name, ground] of Object.entries(grounds)) {
      const screen = new Screen(440, 320, ground);
      fill(screen, card);
      expect(readShadow(screen.image, [card], square, [card], SOFT), name).toBeUndefined();
    }
    const lined = new Screen(440, 320, SOFT);
    lined.outlined(card.x, card.y, card.width, card.height, 0xffffff, GREY, 0);
    expect(readShadow(lined.image, [card], square, [card], SOFT)).toBeUndefined();
  });

  it('no confunde con una sombra lo que hay al lado', () => {
    const screen = new Screen(440, 320, SOFT);
    screen.box(0, 0, 440, 60, 0x1f2937).box(0, 230, 440, 90, GREY);
    fill(screen, card);
    expect(readShadow(screen.image, [card], square, [card], SOFT)).toBeUndefined();
  });
});

describe('color de la página', () => {
  it('es el que más se ve sin contar las capas', () => {
    const screen = new Screen(300, 200, SOFT).box(10, 10, 280, 150, 0x111827);
    const card = { x: 10, y: 10, width: 280, height: 150 };
    expect(paperColor(screen.image, [card])).toBe(SOFT);
    expect(paperColor(screen.image, [{ x: 0, y: 0, width: 300, height: 200 }])).toBe(-1);
  });
});
