import { describe, expect, it } from 'vitest';
import { contrast } from '../../src/services/detection';
import { around, mend, readShape, removeMatte, square } from '../../src/services/shape';
import { BLUE, GREY, photo, Screen, SOFT, type Color } from './_screen';

const all = (r: number) => ({ tl: r, tr: r, br: r, bl: r });
/** Degradado de izquierda a derecha entre dos colores. */
const slope =
  (from: number, to: number, x: number, width: number): Color =>
  (px) => {
    const t = Math.max(0, Math.min(1, (px + 0.5 - x) / width));
    return [16, 8, 0].reduce((sum, k) => {
      const [a, b] = [(from >> k) & 255, (to >> k) & 255];
      return sum | (Math.round(a + (b - a) * t) << k);
    }, 0);
  };
const VIOLET = 0x4f46e5,
  SKY = 0x0ea5e9;

describe('forma de una caja', () => {
  it('mide el color, el borde y las esquinas', () => {
    const s = new Screen(300, 200, SOFT)
      .smooth(20, 20, 240, 140, GREY, [12, 12, 12, 12])
      .smooth(21, 21, 238, 138, 0xffffff, [11, 11, 11, 11]);
    s.text(40, 40, 'renta anterior');
    expect(readShape(s.image, { x: 20, y: 20, width: 240, height: 140 })).toEqual({
      fill: 0xffffff,
      stroke: GREY,
      edge: 1,
      radius: all(12),
      lines: [0, 0, 0, 0],
    });
  });

  it('las esquinas de una ficha blanca sobre un fondo casi blanco también se miden', () => {
    for (const paper of [0xfafafa, 0xfcfcfd]) {
      const s = new Screen(300, 200, paper).smooth(20, 20, 240, 140, 0xffffff, [12, 12, 12, 12]);
      const shape = readShape(s.image, { x: 20, y: 20, width: 240, height: 140 });
      expect(shape).toMatchObject({ fill: 0xffffff, radius: all(12) });
    }
  });

  it('mide el borde y las esquinas aunque una sombra los confunda por fuera', () => {
    // Una sombra con casi el mismo tono que el borde, y más oscura por abajo.
    const s = new Screen(300, 200, (_, y) => (y < 80 ? 0xeaebed : 0xdadbdd))
      .smooth(20, 20, 240, 140, 0xe5e7eb, [12, 12, 12, 12])
      .smooth(21, 21, 238, 138, 0xffffff, [11, 11, 11, 11]);
    const shape = readShape(s.image, { x: 20, y: 20, width: 240, height: 140 });
    expect(shape).toMatchObject({ fill: 0xffffff, stroke: 0xe5e7eb, edge: 1, radius: all(12) });
  });

  it('si un lado lleva otra raya pegada, el borde es el de los demás', () => {
    const s = new Screen(300, 200).box(20, 20, 240, 140, GREY).box(21, 22, 238, 137, 0xffffff);
    const { edge, lines } = readShape(s.image, { x: 20, y: 20, width: 240, height: 140 });
    expect({ edge, lines }).toEqual({ edge: 1, lines: [2, 0, 0, 0] });
  });

  it('una píldora tiene de radio media altura, y cada esquina puede ser distinta', () => {
    const s = new Screen(300, 200)
      .smooth(20, 20, 90, 28, BLUE, [14, 14, 14, 14])
      .smooth(20, 80, 200, 90, SOFT, [16, 16, 4, 16]);
    expect(readShape(s.image, { x: 20, y: 20, width: 90, height: 28 }).radius).toEqual(all(14));
    const { radius } = readShape(s.image, { x: 20, y: 80, width: 200, height: 90 });
    expect(radius).toEqual({ tl: 16, tr: 16, br: 4, bl: 16 });
  });

  it('una cabecera que toca los lados puede ser redonda solo por abajo', () => {
    const s = new Screen(300, 200, SOFT).smooth(0, 0, 300, 90, BLUE, [0, 0, 24, 24]);
    const { radius } = readShape(s.image, { x: 0, y: 0, width: 300, height: 90 });
    expect(radius).toEqual({ tl: 0, tr: 0, br: 24, bl: 24 });
  });

  it('reconoce un degradado aunque tenga letras encima', () => {
    const s = new Screen(400, 160).smooth(
      40,
      40,
      300,
      60,
      slope(VIOLET, SKY, 40, 300),
      [10, 10, 10, 10]
    );
    s.text(120, 60, 'entrar ante notas', 0xffffff);
    const { gradient, radius, edge } = readShape(s.image, { x: 40, y: 40, width: 300, height: 60 });
    expect(gradient).toBeDefined();
    expect(contrast(gradient!.from, VIOLET)).toBeLessThanOrEqual(3);
    expect(contrast(gradient!.to, SKY)).toBeLessThanOrEqual(3);
    expect(Math.abs(gradient!.angle - 90)).toBeLessThanOrEqual(1);
    expect({ radius, edge }).toEqual({ radius: all(10), edge: 0 });
  });

  it('una raya en un solo lado no es un borde', () => {
    const s = new Screen(300, 120).box(20, 20, 160, 48, SOFT).box(20, 65, 160, 3, BLUE);
    const { edge, lines, fill } = readShape(s.image, { x: 20, y: 20, width: 160, height: 48 });
    expect({ edge, lines, fill }).toEqual({ edge: 0, lines: [0, 0, 3, 0], fill: SOFT });
  });

  it('no confunde el color de una foto con el de su ficha', () => {
    const s = new Screen(300, 300, SOFT)
      .box(20, 20, 240, 240, 0xffffff)
      .box(20, 20, 240, 170, photo);
    const card = { x: 20, y: 20, width: 240, height: 240 };
    const inner = [{ x: 20, y: 20, width: 240, height: 170 }];
    expect(readShape(s.image, card, inner).fill).toBe(0xffffff);
  });

  it('un dibujo pequeño que no es una caja no se convierte en una', () => {
    const s = new Screen(80, 80);
    for (let k = 0; k < 20; k++) s.box(30 + k / 2, 30 + k, Math.max(1, 20 - k), 1, 0x111827);
    expect(readShape(s.image, { x: 30, y: 30, width: 20, height: 20 }).odd).toBe(true);
    const box = new Screen(80, 80).smooth(30, 30, 20, 20, BLUE, [4, 4, 4, 4]);
    expect(readShape(box.image, { x: 30, y: 30, width: 20, height: 20 }).odd).toBeUndefined();
  });
});

describe('cerrar el hueco de una capa', () => {
  const hole = { x: 60, y: 40, width: 90, height: 40, radius: square };
  /** Lo que más se aparta del original en toda la imagen. */
  const worst = (a: Screen, b: Screen) =>
    Math.max(...Array.from(a.data, (v, i) => Math.abs(v - b.data[i])));

  it('sobre un fondo liso no queda nada', () => {
    const s = new Screen(200, 120, SOFT).smooth(60, 40, 90, 40, BLUE, [20, 20, 20, 20]);
    mend(s.image, { ...hole, radius: all(20) });
    expect(worst(s, new Screen(200, 120, SOFT))).toBeLessThanOrEqual(1);
  });

  it('sobre un degradado queda el degradado', () => {
    const back = slope(VIOLET, SKY, 0, 200);
    const s = new Screen(200, 120, back).box(60, 40, 90, 40, 0xffffff);
    mend(s.image, hole);
    expect(worst(s, new Screen(200, 120, back))).toBeLessThanOrEqual(3);
  });

  it('no arrastra el color de otra capa que está pegada', () => {
    const s = new Screen(200, 120, SOFT).box(60, 40, 90, 40, BLUE).box(150, 30, 40, 60, 0xdc2626);
    const beside = { x: 150, y: 30, width: 40, height: 60 };
    mend(s.image, hole, [beside]);
    expect(s.color(149, 60)).toBe(SOFT);
    expect(s.color(170, 60)).toBe(0xdc2626);
  });

  it('si la capa llena la imagen, detrás no hay nada', () => {
    const s = new Screen(60, 40, BLUE);
    const full = { x: 0, y: 0, width: 60, height: 40, radius: square };
    expect(around(s.image, full, 2)).toBeNull();
    mend(s.image, full);
    expect(s.data[3]).toBe(0);
  });

  it('quita el fondo de un dibujo y conserva lo blanco de dentro', () => {
    const s = new Screen(40, 40)
      .smooth(6, 6, 28, 28, BLUE, [14, 14, 14, 14])
      .smooth(12, 12, 16, 16, 0xffffff, [8, 8, 8, 8]);
    expect(removeMatte(s.image, () => [255, 255, 255])).toBe(true);
    const alpha = (x: number, y: number) => s.data[(y * 40 + x) * 4 + 3];
    expect([alpha(1, 1), alpha(20, 20), alpha(20, 8)]).toEqual([0, 255, 255]);
    expect(s.color(20, 20)).toBe(0xffffff);
    // El suavizado del contorno pasa a ser azul con transparencia, y no un filo blanquecino.
    const edge = Array.from({ length: 40 }, (_, x) => x).filter((x) => alpha(x, 9) % 255);
    expect(edge.length).toBeGreaterThan(0);
    for (const x of edge) expect(contrast(s.color(x, 9), BLUE)).toBeLessThanOrEqual(2);
  });
});
