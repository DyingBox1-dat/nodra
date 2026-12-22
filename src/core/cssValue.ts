import { parseColor, toHex } from './color';
import type { Declaration, Edit } from './css';

/* Valores compuestos: qué parte de «padding: 8px 16px» corresponde a cada lado. */

/** Separa un valor por sus espacios sin partir funciones como calc() o rgb(). */
export function splitValue(value: string) {
  const parts: string[] = [];
  let depth = 0;
  let part = '';
  for (const c of value) {
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (/\s/.test(c) && !depth) {
      if (part) parts.push(part);
      part = '';
    } else part += c;
  }
  if (part) parts.push(part);
  return parts;
}

export const SIDES = ['top', 'right', 'bottom', 'left'] as const;
type Four = [string, string, string, string];
const four = ([a = '0', b = a, c = a, d = b]: string[]): Four => [a, b, c, d];
function short([top, right, bottom, left]: Four) {
  if (left !== right) return [top, right, bottom, left].join(' ');
  if (bottom !== top) return [top, right, bottom].join(' ');
  return right === top ? top : [top, right].join(' ');
}
const important = (d?: Declaration) => (d?.important ? ' !important' : '');

/** Qué propiedad decide un lado: la última que lo menciona. */
function owner(declarations: Declaration[], name: string, side: number) {
  const pair = side % 2 ? 'inline' : 'block';
  const names = [name, `${name}-${pair}`, `${name}-${SIDES[side]}`];
  return declarations.filter((d) => names.includes(d.name)).pop();
}
/** Los cuatro valores de `padding` o `margin`; vacío donde la regla no dice nada. */
export const sidesOf = (declarations: Declaration[], name: 'padding' | 'margin') =>
  SIDES.map((_, side) => {
    const d = owner(declarations, name, side);
    if (!d) return '';
    if (d.name === name) return four(splitValue(d.value))[side];
    const parts = splitValue(d.value);
    // En «inline» y «block» el primer valor es el del principio: izquierda o arriba.
    return d.name.endsWith(SIDES[side])
      ? d.value
      : ((side === 0 || side === 3 ? parts[0] : parts[1]) ?? parts[0]);
  });
export function setSide(
  declarations: Declaration[],
  name: 'padding' | 'margin',
  side: number,
  value: string
): Edit {
  const d = owner(declarations, name, side);
  if (!d) return { name: `${name}-${SIDES[side]}`, value };
  if (d.name === name) {
    const all = four(splitValue(d.value));
    all[side] = value;
    return { name, value: short(all) + important(d) };
  }
  if (d.name.endsWith(SIDES[side])) return { name: d.name, value: value + important(d) };
  const [start, end = start] = splitValue(d.value);
  const pair = side === 0 || side === 3 ? [value, end] : [start, value];
  return { name: d.name, value: [...new Set(pair)].join(' ') + important(d) };
}

const STYLES = /^(none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset)$/i;
const WIDTH = /^(thin|medium|thick|[+-]?[\d.]+[a-z]*|calc\(.*\))$/i;
export interface Border {
  width: string;
  style: string;
  color: string;
}
const PARTS = ['width', 'style', 'color'] as const;
function bordersIn(value: string) {
  const border: Partial<Border> = {};
  for (const part of splitValue(value))
    if (STYLES.test(part)) border.style = part;
    else if (WIDTH.test(part)) border.width = part;
    else border.color = part;
  return border;
}
export function borderOf(declarations: Declaration[]): Partial<Border> {
  const border: Partial<Border> = {};
  for (const d of declarations) {
    if (d.name === 'border')
      Object.assign(border, { width: '', style: '', color: '' }, bordersIn(d.value));
    for (const part of PARTS) if (d.name === 'border-' + part) border[part] = d.value;
  }
  return border;
}
export function setBorder(declarations: Declaration[], part: keyof Border, value: string): Edit {
  const last = declarations.filter((d) => d.name === 'border' || d.name === 'border-' + part).pop();
  if (last && last.name !== 'border') return { name: last.name, value: value + important(last) };
  const now = last ? bordersIn(last.value) : {};
  // Un borde sin estilo no se ve: al dar color o grosor se añade lo que falta.
  const next = { width: '1px', style: 'solid', color: 'currentColor', ...now, [part]: value };
  if (now.style === 'none' && part !== 'style') next.style = 'solid';
  return { name: 'border', value: `${next.width} ${next.style} ${next.color}` + important(last) };
}

/** `background` cuando solo es un color; si lleva imágenes o degradados no se toca. */
export function backgroundOf(declarations: Declaration[]) {
  const d = declarations
    .filter((d) => d.name === 'background' || d.name === 'background-color')
    .pop();
  const complex =
    d?.name === 'background' &&
    (/gradient\(|url\(/i.test(d.value) || splitValue(d.value).length > 1);
  return { name: d?.name ?? 'background-color', value: d?.value ?? '', complex };
}

/** Nombres de las variables que usa un valor. */
export const variablesIn = (value: string) =>
  [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map(([, name]) => name);

/** Suma al primer número del valor y conserva la unidad: «1.5rem» → «1.6rem». */
export function stepValue(value: string, steps: number) {
  const found = /-?\d*\.?\d+/.exec(value);
  if (!found) return value;
  const [number] = found;
  const unit = /^[a-z%]*/i.exec(value.slice(found.index + number.length))![0];
  const fine =
    /^(r?em|ch|ex|s)$/i.test(unit) ||
    (!unit && Math.abs(+number) > 0 && Math.abs(+number) < 10 && number.includes('.'));
  const next = Math.round((+number + steps * (fine ? 0.1 : 1)) * 1000) / 1000;
  const text = value.slice(0, found.index) + next + value.slice(found.index + number.length);
  // «0» no lleva unidad: al subir hace falta una.
  return !unit && +number === 0 && value.trim() === number ? next + 'px' : text;
}

/** Una propiedad queda anulada si otra regla con más fuerza dice lo mismo o algo que la incluye. */
export const overlaps = (a: string, b: string) =>
  a === b || (!a.startsWith('--') && (a.startsWith(b + '-') || b.startsWith(a + '-')));

/* Lo que calcula el navegador, escrito como lo escribiría una persona. */

const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
/** Valores que significan lo mismo que otro más conocido. */
const SAME: Record<string, Record<string, string>> = {
  'text-align': { start: 'left', end: 'right' },
  'justify-content': { normal: 'flex-start', start: 'flex-start', end: 'flex-end' },
  'align-items': { normal: 'stretch', start: 'flex-start', end: 'flex-end' },
};
const LONG: Record<string, (computed: Record<string, string>) => string[]> = {
  'border-radius': (all) => CORNERS.map((corner) => all[`border-${corner}-radius`]),
  'border-width': (all) => SIDES.map((side) => all[`border-${side}-width`]),
  'border-style': (all) => SIDES.map((side) => all[`border-${side}-style`]),
  'border-color': (all) => [all['border-top-color']],
  background: (all) => [all['background-color']],
  gap: (all) => [all['row-gap'], all['column-gap']],
};
export function shownValue(property: string, computed: Record<string, string>) {
  const parts = (LONG[property]?.(computed) ?? [computed[property]]).filter(Boolean);
  const value = !parts.length ? '' : parts.length === 2 ? joinPair(parts) : short(four(parts));
  const color = /^rgba?\(/.test(value) && parseColor(value);
  if (color) return color.a ? toHex(color) : 'transparent';
  return SAME[property]?.[value] ?? value.replace(/\d+\.\d{3,}/g, (n) => String(+(+n).toFixed(2)));
}
const joinPair = ([a, b]: string[]) => (a === b ? a : `${a} ${b}`);
