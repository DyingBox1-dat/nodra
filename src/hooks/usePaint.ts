import { useState } from 'react';
import type { CanvasNode } from '../types/editor';

type Tip = NonNullable<CanvasNode['brushShape']>;
export const clamp = (x: number, max: number, min = 0) => Math.min(max, Math.max(min, x));
export function rgbHex(rgb: number[]) {
  return (
    '#' +
    rgb
      .map((v) => clamp(Math.round(v), 255).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}
export function channels(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}
function fromHex(hex: string, lastHue = 0) {
  const [r, g, b] = channels(hex).map((v) => v / 255);
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  const l = (max + min) / 2;
  const sector = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return {
    hex: hex.toUpperCase(),
    h: d ? (sector * 60 + 360) % 360 : lastHue,
    s: d ? d / (1 - Math.abs(2 * l - 1)) : 0,
    l,
  };
}
function fromHsl(h: number, s: number, l: number) {
  const a = s * Math.min(l, 1 - l);
  const rgb = [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    return (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255;
  });
  return { h, s, l, hex: rgbHex(rgb) };
}

export function usePaint() {
  const [colors, setColors] = useState(() => [fromHex('#A78BFA'), fromHex('#FFFFFF')]);
  const [size, setSize] = useState(3);
  const [opacity, setOpacity] = useState(100);
  const [shape, setShape] = useState<Tip>('round');
  const [spaces, setSpaces] = useState({ round: 10, square: 1 });
  const [pick, setPick] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  function remember(hex = colors[0].hex) {
    setRecent((prev) => [hex, ...prev.filter((c) => c !== hex)].slice(0, 8));
  }
  function setPaint(hex: string) {
    if (/^#[a-f\d]{6}$/i.test(hex)) setColors(([fg, bg]) => [fromHex(hex, fg.h), bg]);
  }
  function swap() {
    setColors(([fg, bg]) => [bg, fg]);
  }
  return {
    paint: colors[0].hex,
    background: colors[1].hex,
    fg: colors[0],
    setPaint,
    swap,
    setBackground: (hex: string) => setColors(([fg, bg]) => [fg, fromHex(hex, bg.h)]),
    setHsl: (h: number, s: number, l: number) => setColors(([, bg]) => [fromHsl(h, s, l), bg]),
    recent,
    remember,
    pick,
    setPick,
    opacity,
    setOpacity,
    size,
    setSize,
    shape,
    setShape,
    spacing: spaces[shape],
    setSpacing: (v: number) => setSpaces((prev) => ({ ...prev, [shape]: v })),
  };
}
export type PaintTools = ReturnType<typeof usePaint>;
