import type { CanvasNode } from '../types/editor';
import { layerHtml } from '../core/view';
import { BASE_CSS, fontCss, withoutMarkup } from './render';

/**
 * SVG con las mismas formas que la pantalla. En lugar de volver a calcular cada
 * capa, se dibujan fuera de la vista y se copia dónde ha quedado cada cosa:
 * así los saltos de línea, los márgenes y los recortes no pueden ser distintos.
 */
interface SvgArea {
  width: number;
  height: number;
  background?: string;
  markup?: boolean;
}
interface Radii {
  x: number;
  y: number;
}
interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
type Corners = [Radii, Radii, Radii, Radii];

const n = (value: number) => String(Math.round(value * 1000) / 1000);
const esc = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function projectSvg(nodes: CanvasNode[], area: SvgArea) {
  const { width, height, background, markup = true } = area;
  const shown = markup ? nodes : withoutMarkup(nodes);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:0;contain:strict;width:1px;height:1px';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML =
    `<style>${BASE_CSS}</style>` +
    `<div id="board" style="position:absolute;left:0;top:0;width:${width}px;height:${height}px">` +
    `${shown.map(layerHtml).join('')}</div>`;
  document.body.append(host);
  try {
    await document.fonts.ready;
    const board = root.getElementById('board')!;
    const writer = new Writer(board.getBoundingClientRect());
    const body = [...board.children].map((child) => writer.element(child as HTMLElement)).join('');
    const css = await fontCss(shown);
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n(height)}" viewBox="0 0 ${n(width)} ${n(height)}">\n` +
      (css ? `<style>${esc(css).replace(/&quot;/g, '"')}</style>\n` : '') +
      (writer.defs.length ? `<defs>${writer.defs.join('')}</defs>\n` : '') +
      (background && background !== 'transparent'
        ? `<rect width="100%" height="100%" fill="${esc(background)}"/>\n`
        : '') +
      `${body}\n</svg>\n`
    );
  } finally {
    host.remove();
  }
}

class Writer {
  defs: string[] = [];
  private count = 0;
  private metrics = document.createElement('canvas').getContext('2d')!;

  constructor(private origin: DOMRect) {}

  private define(kind: string, attrs: string, content: string) {
    const id = `n${++this.count}`;
    this.defs.push(`<${kind} id="${id}"${attrs}>${content}</${kind}>`);
    return id;
  }

  element(element: HTMLElement): string {
    const style = getComputedStyle(element);
    if (style.display === 'none') return '';
    if (element instanceof SVGElement)
      return this.drawing(element as unknown as SVGSVGElement, style);

    // Con la rotación quitada, las medidas de dentro son las de la propia capa.
    const { transform } = element.style;
    if (transform) element.style.transform = '';
    const box = this.rectOf(element);
    const corners = cornersOf(style, box);
    let out = this.paint(style, box, corners);
    const clip = style.overflowX === 'hidden';
    let inside = '';
    if (element instanceof HTMLImageElement) inside = this.image(element, style, box, corners);
    else
      for (const child of element.childNodes)
        inside +=
          child instanceof Text
            ? this.text(child, element, style)
            : child instanceof Element
              ? this.element(child as HTMLElement)
              : '';
    if (inside && clip) {
      const id = this.define('clipPath', '', `<path d="${roundedPath(box, corners)}"/>`);
      inside = `<g clip-path="url(#${id})">${inside}</g>`;
    }
    out += inside;
    if (transform) element.style.transform = transform;
    if (!out) return '';

    const attrs: string[] = [];
    const angle = /rotate\((-?[\d.e-]+)deg\)/.exec(transform)?.[1];
    if (angle)
      attrs.push(
        `transform="rotate(${angle} ${n(box.x + box.width / 2)} ${n(box.y + box.height / 2)})"`
      );
    if (style.opacity !== '1') attrs.push(`opacity="${style.opacity}"`);
    if (style.filter !== 'none') attrs.push(`style="filter:${esc(style.filter)}"`);
    const mask = /^url\("?(data:[^")]+)"?\)$/.exec(style.maskImage)?.[1];
    if (mask) {
      const id = this.define(
        'mask',
        ' style="mask-type:alpha" maskUnits="userSpaceOnUse"' + rectAttrs(box),
        `<image href="${mask}"${rectAttrs(box)} preserveAspectRatio="none"/>`
      );
      attrs.push(`mask="url(#${id})"`);
    }
    return attrs.length ? `<g ${attrs.join(' ')}>${out}</g>` : out;
  }

  private rectOf(element: Element): Rect {
    const rect = element.getBoundingClientRect();
    return {
      x: rect.x - this.origin.x,
      y: rect.y - this.origin.y,
      width: rect.width,
      height: rect.height,
    };
  }

  /* Fondo, trazo, sombra y contorno de una caja. */
  private paint(style: CSSStyleDeclaration, box: Rect, corners: Corners) {
    const under: string[] = [];
    const over: string[] = [];
    // La primera sombra de la lista es la que queda encima.
    for (const shadow of splitTop(style.boxShadow === 'none' ? '' : style.boxShadow).reverse()) {
      const color = /^(?:[a-z-]+\([^)]*\)|#\w+|[a-z]+)/i.exec(shadow)?.[0] ?? '#000';
      const [x, y, blur, spread] = (shadow.slice(color.length).match(/-?[\d.]+px/g) ?? []).map(
        parseFloat
      );
      if (shadow.includes('inset')) {
        const hole = grow(box, corners, -spread);
        over.push(
          `<path fill-rule="evenodd" d="${roundedPath(box, corners)}${roundedPath(hole.box, hole.corners)}"${fill(color)}/>`
        );
        continue;
      }
      const cast = grow(box, corners, spread);
      const path = roundedPath({ ...cast.box, x: cast.box.x + x, y: cast.box.y + y }, cast.corners);
      // Una sombra no se ve a través de la caja, aunque esta sea transparente.
      const reach = Math.abs(x) + Math.abs(y) + Math.abs(spread) + blur * 2 + 2;
      const outside = `M${n(box.x - reach)} ${n(box.y - reach)}h${n(box.width + 2 * reach)}v${n(box.height + 2 * reach)}h${n(-box.width - 2 * reach)}z`;
      const clip = this.define(
        'clipPath',
        '',
        `<path clip-rule="evenodd" d="${outside}${roundedPath(box, corners)}"/>`
      );
      const soft =
        blur > 0
          ? ` filter="url(#${this.define(
              'filter',
              ` filterUnits="userSpaceOnUse" x="${n(cast.box.x + x - blur * 2)}" y="${n(cast.box.y + y - blur * 2)}" width="${n(cast.box.width + blur * 4)}" height="${n(cast.box.height + blur * 4)}"`,
              `<feGaussianBlur stdDeviation="${n(blur / 2)}"/>`
            )})"`
          : '';
      under.push(`<g clip-path="url(#${clip})"><path d="${path}"${fill(color)}${soft}/></g>`);
    }

    const path = roundedPath(box, corners);
    const gradient = /^linear-gradient\((-?[\d.]+)deg, (.+)\)$/.exec(style.backgroundImage);
    if (gradient) {
      const stops = splitTop(gradient[2]);
      const angle = (parseFloat(gradient[1]) * Math.PI) / 180;
      const reach =
        (Math.abs(box.width * Math.sin(angle)) + Math.abs(box.height * Math.cos(angle))) / 2;
      const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
      const [dx, dy] = [Math.sin(angle) * reach, -Math.cos(angle) * reach];
      const id = this.define(
        'linearGradient',
        ` gradientUnits="userSpaceOnUse" x1="${n(cx - dx)}" y1="${n(cy - dy)}" x2="${n(cx + dx)}" y2="${n(cy + dy)}"`,
        stops
          .map((color, i) => `<stop offset="${i / (stops.length - 1)}"${paint('stop-', color)}/>`)
          .join('')
      );
      under.push(`<path d="${path}" fill="url(#${id})"/>`);
    } else if (!isClear(style.backgroundColor))
      under.push(`<path d="${path}"${fill(style.backgroundColor)}/>`);

    // Solo la casilla de verificación usa un borde de verdad.
    const border = parseFloat(style.borderTopWidth);
    if (border && !isClear(style.borderTopColor)) {
      const hole = grow(box, corners, -border);
      over.push(
        `<path fill-rule="evenodd" d="${path}${roundedPath(hole.box, hole.corners)}"${fill(style.borderTopColor)}/>`
      );
    }
    const outline = style.outlineStyle === 'solid' ? parseFloat(style.outlineWidth) : 0;
    if (outline) {
      const ring = grow(box, corners, outline);
      over.push(
        `<path fill-rule="evenodd" d="${roundedPath(ring.box, ring.corners)}${path}"${fill(style.outlineColor)}/>`
      );
    }
    return under.join('') + over.join('');
  }

  private image(
    element: HTMLImageElement,
    style: CSSStyleDeclaration,
    box: Rect,
    corners: Corners
  ) {
    const pad = parseFloat(style.paddingTop) || 0;
    const inner = grow(box, corners, -pad);
    const fit = style.objectFit === 'cover' ? 'xMidYMid slice' : 'none';
    const picture = `<image href="${esc(element.src)}"${rectAttrs(inner.box)} preserveAspectRatio="${fit}"/>`;
    const crop = /^inset\((.+?)%(?: (.+?)%)?(?: (.+?)%)?(?: (.+?)%)?\)$/.exec(style.clipPath);
    const round = inner.corners.some((c) => c.x > 0);
    let result = picture;
    if (round) {
      const id = this.define(
        'clipPath',
        '',
        `<path d="${roundedPath(inner.box, inner.corners)}"/>`
      );
      result = `<g clip-path="url(#${id})">${result}</g>`;
    }
    if (crop) {
      const top = parseFloat(crop[1]) / 100;
      const right = crop[2] === undefined ? top : parseFloat(crop[2]) / 100;
      const bottom = crop[3] === undefined ? top : parseFloat(crop[3]) / 100;
      const left = crop[4] === undefined ? right : parseFloat(crop[4]) / 100;
      const area = {
        x: box.x + box.width * left,
        y: box.y + box.height * top,
        width: Math.max(0, box.width * (1 - left - right)),
        height: Math.max(0, box.height * (1 - top - bottom)),
      };
      const id = this.define('clipPath', '', `<rect${rectAttrs(area)}/>`);
      result = `<g clip-path="url(#${id})">${result}</g>`;
    }
    return result;
  }

  /** Un dibujo dentro de la capa: se copia tal cual en el sitio que ocupa. */
  private drawing(element: SVGSVGElement, style: CSSStyleDeclaration) {
    const copy = element.cloneNode(true) as SVGSVGElement;
    const box = this.rectOf(element);
    copy.removeAttribute('style');
    copy.setAttribute('x', n(box.x));
    copy.setAttribute('y', n(box.y));
    copy.setAttribute('width', n(box.width));
    copy.setAttribute('height', n(box.height));
    if (style.overflow === 'visible') copy.setAttribute('overflow', 'visible');
    for (const child of copy.querySelectorAll('[style]')) child.removeAttribute('style');
    let out = new XMLSerializer()
      .serializeToString(copy)
      .replaceAll('currentColor', style.color)
      .replaceAll(' xmlns="http://www.w3.org/2000/svg"', '')
      .replaceAll(' xmlns="http://www.w3.org/1999/xhtml"', '');
    const attrs = [
      ...(style.opacity !== '1' ? [`opacity="${style.opacity}"`] : []),
      ...(style.filter !== 'none' ? [`style="filter:${esc(style.filter)}"`] : []),
    ];
    if (attrs.length) out = `<g ${attrs.join(' ')}>${out}</g>`;
    return out;
  }

  /** Cada línea de texto por separado, tal como la ha partido el navegador. */
  private text(node: Text, parent: HTMLElement, style: CSSStyleDeclaration) {
    const source = node.data;
    if (!source.trim()) return '';
    const range = document.createRange();
    const lines: { text: string; left: number; right: number; top: number; bottom: number }[] = [];
    let index = 0;
    for (const char of source) {
      range.setStart(node, index);
      index += char.length;
      range.setEnd(node, index);
      const rect = range.getClientRects()[0];
      if (!rect || /[\n\r]/.test(char)) continue;
      const line = lines.at(-1);
      if (line && Math.abs(line.top - rect.top) < 1) {
        line.text += char;
        line.right = Math.max(line.right, rect.right);
      } else
        lines.push({
          text: char,
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
        });
    }
    const { metrics } = this;
    metrics.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    metrics.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } =
      metrics.measureText('x');
    const upper = style.textTransform === 'uppercase';
    const spacing = parseFloat(style.letterSpacing) || 0;
    const attrs =
      ` font-family="${esc(style.fontFamily)}" font-size="${n(parseFloat(style.fontSize))}"` +
      (style.fontWeight === '400' ? '' : ` font-weight="${style.fontWeight}"`) +
      (spacing ? ` letter-spacing="${n(spacing)}"` : '') +
      fill(style.color) +
      ' xml:space="preserve"';
    return lines
      .map((line) => {
        let { text } = line;
        if (upper) text = text.toUpperCase();
        if (style.textOverflow === 'ellipsis') text = this.shorten(text, line, parent);
        if (!text.trim()) return '';
        // La caja de la línea reparte el espacio por encima y por debajo de las letras.
        const extra = (line.bottom - line.top - ascent - descent) / 2;
        const y = line.top + extra + ascent - this.origin.y;
        return `<text x="${n(line.left - this.origin.x)}" y="${n(y)}"${attrs}>${esc(text)}</text>`;
      })
      .join('');
  }
  /** El texto que cabe antes de los puntos suspensivos. */
  private shorten(text: string, line: { left: number }, parent: HTMLElement) {
    const limit = parent.getBoundingClientRect().right - line.left;
    const width = (value: string) => this.metrics.measureText(value).width;
    if (width(text) <= limit + 0.5) return text;
    const letters = [...text];
    while (letters.length && width(letters.join('') + '…') > limit) letters.pop();
    return letters.join('') + '…';
  }
}

/* ---------------------------------------------------------------- Formas --- */

const rectAttrs = ({ x, y, width, height }: Rect) =>
  ` x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}"`;

function cornersOf(style: CSSStyleDeclaration, box: Rect): Corners {
  const read = (value: string): Radii => {
    const [a, b = a] = value.split(' ');
    const size = (text: string, side: number) =>
      text.endsWith('%') ? (parseFloat(text) / 100) * side : parseFloat(text) || 0;
    return { x: size(a, box.width), y: size(b, box.height) };
  };
  const list = [
    style.borderTopLeftRadius,
    style.borderTopRightRadius,
    style.borderBottomRightRadius,
    style.borderBottomLeftRadius,
  ].map(read) as Corners;
  return limited(list, box);
}
/** Si las esquinas no caben, CSS las reduce todas en la misma proporción. */
function limited(corners: Corners, { width, height }: Rect): Corners {
  const [tl, tr, br, bl] = corners;
  const factor = Math.min(
    1,
    width / Math.max(tl.x + tr.x, bl.x + br.x, 0.001),
    height / Math.max(tl.y + bl.y, tr.y + br.y, 0.001)
  );
  return corners.map(({ x, y }) => ({ x: x * factor, y: y * factor })) as Corners;
}
/** La caja con sus esquinas, agrandada o encogida por todos los lados. */
function grow(box: Rect, corners: Corners, by: number) {
  const next = {
    x: box.x - by,
    y: box.y - by,
    width: Math.max(0, box.width + 2 * by),
    height: Math.max(0, box.height + 2 * by),
  };
  const side = (radius: number) => {
    if (radius <= 0) return 0;
    if (by <= 0 || radius >= by) return Math.max(0, radius + by);
    // Una esquina casi recta no se redondea de golpe al crecer.
    return radius + by * (1 + (radius / by - 1) ** 3);
  };
  return {
    box: next,
    corners: limited(corners.map(({ x, y }) => ({ x: side(x), y: side(y) })) as Corners, next),
  };
}
function roundedPath({ x, y, width, height }: Rect, [tl, tr, br, bl]: Corners) {
  const arc = (r: Radii, dx: number, dy: number) =>
    r.x && r.y ? `a${n(r.x)} ${n(r.y)} 0 0 1 ${n(dx)} ${n(dy)}` : '';
  return (
    `M${n(x + tl.x)} ${n(y)}H${n(x + width - tr.x)}${arc(tr, tr.x, tr.y)}` +
    `V${n(y + height - br.y)}${arc(br, -br.x, br.y)}` +
    `H${n(x + bl.x)}${arc(bl, -bl.x, -bl.y)}V${n(y + tl.y)}${arc(tl, tl.x, -tl.y)}z`
  );
}

/* --------------------------------------------------------------- Colores --- */

/** Separa por comas sin romper las que van entre paréntesis. */
const splitTop = (text: string) => (text ? text.split(/,\s*(?![^(]*\))/) : []);
const isClear = (color: string) => /^rgba\(.*, 0\)$|^transparent$/.test(color);
/** Muchos programas no entienden la opacidad dentro del color: va aparte. */
function paint(prefix: string, color: string) {
  const match = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(color);
  const name = prefix === 'stop-' ? 'stop-color' : 'fill';
  return match
    ? ` ${name}="rgb(${match[1]}, ${match[2]}, ${match[3]})" ${prefix || 'fill-'}opacity="${match[4]}"`
    : ` ${name}="${esc(color)}"`;
}
const fill = (color: string) => paint('', color);
