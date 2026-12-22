/**
 * Un cambio de estilo dicho con las clases de Tailwind: «cambia `p-4` por `p-6`». Es una ayuda
 * para quien lo aplique; si el elemento no usa Tailwind, no se dice nada.
 */

/** Pasos de la escala de espacios. Uno vale 4 px. */
const SPACE = [
  0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44,
  48, 52, 56, 60, 64, 72, 80, 96,
].map((step) => [String(step), step * 4] as const);
const TEXT = Object.entries({
  xs: 12,
  sm: 14,
  base: 16,
  lg: 18,
  xl: 20,
  '2xl': 24,
  '3xl': 30,
  '4xl': 36,
  '5xl': 48,
  '6xl': 60,
  '7xl': 72,
  '8xl': 96,
  '9xl': 128,
});
const ROUND = Object.entries({
  none: 0,
  sm: 4,
  md: 6,
  lg: 8,
  xl: 12,
  '2xl': 16,
  '3xl': 24,
  full: 9999,
});
const WEIGHT: Record<string, string> = {
  100: 'thin',
  200: 'extralight',
  300: 'light',
  400: 'normal',
  500: 'medium',
  600: 'semibold',
  700: 'bold',
  800: 'extrabold',
  900: 'black',
};
const BOX: Record<string, string> = {
  padding: 'p',
  'padding-top': 'pt',
  'padding-right': 'pr',
  'padding-bottom': 'pb',
  'padding-left': 'pl',
  margin: 'm',
  'margin-top': 'mt',
  'margin-right': 'mr',
  'margin-bottom': 'mb',
  'margin-left': 'ml',
  gap: 'gap',
  'row-gap': 'gap-y',
  'column-gap': 'gap-x',
  width: 'w',
  height: 'h',
  // No son propiedades de CSS: los dos lados a la vez.
  'padding-x': 'px',
  'padding-y': 'py',
  'margin-x': 'mx',
  'margin-y': 'my',
};

const USES =
  /^(?:p[xytrbl]?|m[xytrbl]?|gap|w|h|text|bg|rounded|font|flex|grid|items|justify|border|shadow)(?:-|$)/;
/** Con dos clases que suenen a Tailwind basta: «btn btn-primary» no tiene ninguna. */
export const usesTailwind = (classes: string[]) =>
  classes.filter((name) => USES.test(name.replace(/^.*:/, ''))).length >= 2;

const pixels = (value: string) => {
  const match = /^(-?[\d.]+)(px|rem)?$/.exec(value);
  if (!match || (!match[2] && Number(match[1]) !== 0)) return null;
  return Number(match[1]) * (match[2] === 'rem' ? 16 : 1);
};
/** El paso de la escala que más se acerca. */
const nearest = (scale: readonly (readonly [string, number])[], size: number) =>
  scale.reduce((best, item) => (Math.abs(item[1] - size) < Math.abs(best[1] - size) ? item : best));
const bracket = (value: string) => `[${value.trim().replace(/\s+/g, '_')}]`;

/** La clase que ya pone esa propiedad y la que la pondría con el valor nuevo. */
function classFor(name: string, value: string): { old: RegExp; next: string } | null {
  const box = BOX[name];
  if (box) {
    const size = pixels(value);
    const [step, real] = size === null || size < 0 ? [null, null] : nearest(SPACE, size);
    // A más de dos píxeles de la escala, mejor el valor exacto que uno que no se parece.
    const close = real !== null && Math.abs(real - size!) <= 2;
    return { old: new RegExp(`^${box}-`), next: `${box}-${close ? step : bracket(value)}` };
  }
  if (name === 'font-size') {
    const size = pixels(value);
    const next = size === null ? bracket(value) : nearest(TEXT, size)[0];
    return { old: /^text-(xs|sm|base|lg|\d?xl|\[[\d.]+(px|rem)\])$/, next: `text-${next}` };
  }
  if (name === 'border-radius') {
    const size = pixels(value);
    const next = size === null ? bracket(value) : nearest(ROUND, size)[0];
    return { old: /^rounded(-(none|sm|md|lg|\d?xl|full|\[.*\]))?$/, next: `rounded-${next}` };
  }
  if (name === 'font-weight') {
    const word =
      WEIGHT[value] ?? (value === 'bold' ? 'bold' : value === 'normal' ? 'normal' : null);
    const old = new RegExp(`^font-(${Object.values(WEIGHT).join('|')})$`);
    return word ? { old, next: `font-${word}` } : null;
  }
  if (name === 'color')
    return {
      old: /^text-(?!(xs|sm|base|lg|\d?xl|left|center|right|justify)$)(?!\[[\d.])/,
      next: `text-${bracket(value)}`,
    };
  if (name === 'background-color' || (name === 'background' && /^(#|rgb|hsl|oklch)/.test(value)))
    return { old: /^bg-(?!gradient|linear|cover|center|no-repeat)/, next: `bg-${bracket(value)}` };
  return null;
}

/** «8px 16px» son dos cambios: arriba y abajo por un lado y los lados por otro. */
function split(name: string, value: string): [string, string][] {
  const sides = /^(padding|margin)$/.test(name) ? value.trim().split(/\s+/) : [];
  if (sides.length < 2) return [[name, value]];
  const [top, right, bottom = top, left = right] = sides;
  return top === bottom && right === left
    ? [
        [`${name}-y`, top],
        [`${name}-x`, right],
      ]
    : [
        [`${name}-top`, top],
        [`${name}-right`, right],
        [`${name}-bottom`, bottom],
        [`${name}-left`, left],
      ];
}
/** Lo que hay que hacer con las clases, o nada si no se sabe decir. */
export function tailwindHint(classes: string[], name: string, value: string | null): string {
  if (value === null || !usesTailwind(classes)) return '';
  const parts = split(name, value);
  if (parts.length > 1)
    return parts
      .map(([own, size]) => tailwindHint(classes, own, size))
      .filter(Boolean)
      .join(', ');
  const found = classFor(name, value);
  if (!found) return '';
  const old = classes.find((item) => found.old.test(item));
  if (old === found.next) return '';
  return old ? `cambia \`${old}\` por \`${found.next}\`` : `añade \`${found.next}\``;
}
