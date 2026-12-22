import { expect, it } from 'vitest';
import { contrastRatio, isColor, isLight, parseColor, toHex } from '../../src/core/color';

it.each(['#fff', '#FFFFFF80', 'rgb(1, 2, 3)', 'rgba(0,0,0,0.45)', 'oklch(70% 0.1 200)', 'tomato'])(
  'acepta %s',
  (color) => expect(isColor(color)).toBe(true)
);
it.each(['', 'url(x)', 'var(--a)', 'red;background:url(x)', '"><script>', '#12', 7, null])(
  'rechaza %s',
  (color) => expect(isColor(color)).toBe(false)
);
it('interpreta los formatos habituales', () => {
  expect(parseColor('#abc')).toEqual({ r: 170, g: 187, b: 204, a: 1 });
  expect(parseColor('rgba(10, 20, 30, .5)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
  expect(parseColor('hsl(120 100% 50%)')).toEqual({ r: 0, g: 255, b: 0, a: 1 });
  expect(parseColor('transparent')?.a).toBe(0);
  expect(parseColor('tomato')).toBeNull();
});
it('mide el contraste como WCAG', () => {
  expect(contrastRatio(parseColor('#000')!, parseColor('#fff')!)).toBeCloseTo(21, 5);
  expect(toHex({ r: 139, g: 92, b: 246 })).toBe('#8B5CF6');
  expect([isLight('#FFFFFF'), isLight('#17181C'), isLight('transparent')]).toEqual([
    true,
    false,
    false,
  ]);
});
