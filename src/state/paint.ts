import type { CanvasNode } from '../types/editor';
import { parseColor, toHex } from '../core/color';
import { createStore, useStore } from './store';

export const clamp = (x: number, max: number, min = 0) => Math.min(max, Math.max(min, x));
export const channels = (hex: string) => {
  const { r, g, b } = parseColor(hex) ?? { r: 0, g: 0, b: 0 };
  return [r, g, b];
};
export const rgbHex = ([r, g, b]: number[]) => toHex({ r, g, b });

/** Color del selector. Guarda el tono aunque el color quede gris o negro. */
interface PaintColor {
  hex: string;
  h: number;
  s: number;
  l: number;
}
function fromHex(hex: string, lastHue = 0): PaintColor {
  const [r, g, b] = channels(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  const sector = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return {
    hex: hex.toUpperCase(),
    h: d ? (sector * 60 + 360) % 360 : lastHue,
    s: d ? d / (1 - Math.abs(2 * l - 1)) : 0,
    l,
  };
}

type Tip = NonNullable<CanvasNode['brushShape']>;
interface Paint {
  front: PaintColor;
  back: PaintColor;
  size: number;
  opacity: number;
  shape: Tip;
  spacing: Record<Tip, number>;
  recent: string[];
  /** El siguiente clic en el lienzo elige el color. */
  picking: boolean;
  /** El trazo forma parte del diseño y no es solo un boceto. */
  inDesign: boolean;
  /** Capa bajo la que se pinta al reparar un recorte. */
  under: string;
}
export const paint = createStore<Paint>({
  front: fromHex('#A78BFA'),
  back: fromHex('#FFFFFF'),
  size: 3,
  opacity: 100,
  shape: 'round',
  spacing: { round: 10, square: 1 },
  recent: [],
  picking: false,
  inDesign: false,
  under: '',
});
export const usePaint = <S>(select: (state: Paint) => S, equal?: (a: S, b: S) => boolean) =>
  useStore(paint, select, equal);

const isHex = (hex: string) => /^#[a-f\d]{6}$/i.test(hex);
export const setFront = (hex: string) =>
  isHex(hex) && paint.set((s) => ({ front: fromHex(hex, s.front.h) }));
export const setBack = (hex: string) =>
  isHex(hex) && paint.set((s) => ({ back: fromHex(hex, s.back.h) }));
export const setFrontHsl = (h: number, s: number, l: number) => {
  const parsed = parseColor(`hsl(${h} ${s * 100}% ${l * 100}%)`);
  if (parsed) paint.set({ front: { h, s, l, hex: toHex({ ...parsed, a: 1 }) } });
};
export const swapColors = () => paint.set(({ front, back }) => ({ front: back, back: front }));
export const rememberColor = (hex = paint.get().front.hex) =>
  paint.set(({ recent }) => ({ recent: [hex, ...recent.filter((c) => c !== hex)].slice(0, 8) }));
export const setBrushSize = (size: number) => paint.set({ size: clamp(Math.round(size), 512, 1) });
export const setSpacing = (value: number) =>
  paint.set((s) => ({ spacing: { ...s.spacing, [s.shape]: value } }));
