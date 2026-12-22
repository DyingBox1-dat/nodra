export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const HEX = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const FUNCTION = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([\w\s.,%/+-]+\)$/i;

/**
 * Un color CSS que se puede escribir sin riesgo en estilos, SVG y código.
 * Se rechazan comillas, etiquetas, url() y var(): un archivo ajeno no debe
 * poder colar nada más que un color.
 */
export function isColor(value: unknown): value is string {
  if (typeof value !== 'string' || !value || /[<>"'`;{}\\]|url\s*\(|var\s*\(/i.test(value))
    return false;
  if (typeof CSS !== 'undefined' && CSS.supports) return CSS.supports('color', value);
  return HEX.test(value) || FUNCTION.test(value) || /^[a-z]+$/i.test(value);
}

const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

/** Interpreta hexadecimales, rgb() y hsl(). Devuelve null con el resto de formatos. */
export function parseColor(value: string): Rgba | null {
  const text = value.trim().toLowerCase();
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  if (HEX.test(text)) {
    const digits = text.slice(1);
    const pairs =
      digits.length < 5 ? [...digits].map((d) => d + d) : (digits.match(/../g) as string[]);
    const [r, g, b, a = 255] = pairs.map((pair) => parseInt(pair, 16));
    return { r, g, b, a: a / 255 };
  }
  const match = /^(rgb|hsl)a?\(([^)]+)\)$/.exec(text);
  if (!match) return null;
  const parts = match[2].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const numbers = parts.map(parseFloat);
  if (numbers.some((n) => !Number.isFinite(n))) return null;
  const alpha = parts[3] === undefined ? 1 : numbers[3] / (parts[3].endsWith('%') ? 100 : 1);
  const a = clamp(alpha, 1);
  if (match[1] === 'rgb') {
    const [r, g, b] = numbers.map((n, i) =>
      clamp(Math.round(parts[i].endsWith('%') ? n * 2.55 : n), 255)
    );
    return { r, g, b, a };
  }
  const [h, s, l] = [numbers[0], clamp(numbers[1], 100) / 100, clamp(numbers[2], 100) / 100];
  const channel = (n: number) => {
    const k = (n + (((h % 360) + 360) % 360) / 30) % 12;
    return Math.round((l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
  };
  return { r: channel(0), g: channel(8), b: channel(4), a };
}

export function toHex({ r, g, b, a = 1 }: Omit<Rgba, 'a'> & { a?: number }) {
  const pair = (v: number) => clamp(Math.round(v), 255).toString(16).padStart(2, '0');
  return ('#' + pair(r) + pair(g) + pair(b) + (a < 1 ? pair(a * 255) : '')).toUpperCase();
}

/** Luminancia relativa de WCAG, de 0 (negro) a 1 (blanco). */
function luminance({ r, g, b }: Pick<Rgba, 'r' | 'g' | 'b'>) {
  const [x, y, z] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
}

export function contrastRatio(a: Rgba, b: Rgba) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Si sobre este fondo se lee mejor un texto oscuro. */
export function isLight(color: string) {
  const parsed = parseColor(color);
  return !!parsed && parsed.a > 0.5 && luminance(parsed) > 0.35;
}
