import { describe, expect, it } from 'vitest';
import { brushStroke } from '../../src/core/brush';

const count = (d: string) => d.split('M').length - 1;
const scribble = Array.from({ length: 600 }, (_, i) => ({
  x: 500 + Math.cos(i / 9) * (60 + i / 4),
  y: 500 + Math.sin(i / 7) * (60 + i / 4),
}));

describe('trazos del pincel', () => {
  it('con el pincel normal guarda solo por dónde pasa el ratón', () => {
    const { d, line } = brushStroke(scribble, 3, 'round', 10);
    expect(line).toBe(true);
    expect(count(d)).toBe(1);
    expect(d.length).toBeLessThan(600 * 18);
  });
  it('un toque sin mover deja un punto', () => {
    expect(brushStroke([{ x: 5, y: 6 }], 3, 'round', 10)).toEqual({ d: 'M5 6h0', line: true });
    expect(brushStroke([{ x: 5, y: 6 }], 4, 'square', 1).d).toBe('M3 4h4v4h-4Z');
    expect(brushStroke([], 3, 'round', 10).d).toBe('');
  });
  it('con huellas separadas las reparte a la misma distancia aunque el ratón vaya a tirones', () => {
    const ends = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const jumps = [0, 3, 4, 31, 77, 100].map((x) => ({ x, y: 0 }));
    const straight = brushStroke(ends, 10, 'round', 100);
    expect(straight.line).toBe(false);
    expect(count(straight.d)).toBe(11);
    expect(brushStroke(jumps, 10, 'round', 100).d).toBe(straight.d);
  });
  it('un archivo con puntos absurdos no llena la memoria', () => {
    const far = Array.from({ length: 50 }, (_, i) => ({ x: i % 2 ? 9e8 : -9e8, y: i }));
    for (const shape of ['round', 'square'] as const)
      for (const spacing of [1, 40, 200])
        expect(brushStroke(far, 1, shape, spacing).d.length).toBeLessThan(1e6);
  });
});
