import type { CanvasNode, CodeFormat } from '../types/editor';
import { isLight } from './color';
import { isMarkup, nodeText } from './node';
import {
  background,
  boxShadow,
  checkStyle,
  cornerStyle,
  cssName,
  escapeHtml,
  fade,
  fontStack,
  gradientView,
  hasStroke,
  isFilled,
  LABEL_STYLE,
  opacityOf,
  strokePaths,
  textColor,
  type Style,
  type View,
} from './view';

/**
 * Código a partir de las capas. Primero se decide qué elementos hacen falta y
 * con qué estilos; después cada formato los escribe a su manera. Así React y
 * HTML dicen siempre lo mismo.
 */
interface Element {
  tag: string;
  /** De aquí sale el nombre de la clase en CSS. */
  name?: string;
  attrs?: Record<string, string | number | boolean | undefined>;
  style?: Style;
  /** Estilos al pasar el ratón, pulsar o enfocar. */
  states?: Partial<Record<'hover' | 'active' | 'focus', Style>>;
  text?: string;
  children?: (Element | string)[];
}
export interface CodeImage {
  /** Ruta que aparece en el código. */
  path: string;
  dataUrl: string;
}
export interface GeneratedCode {
  code: string;
  images: CodeImage[];
}

const IMAGES = 'imagenes/';
const px = (value: number) => `${Math.round(value * 100) / 100}px`;
const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z\d]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');

/* ---------------------------------------------------- Distribución --- */

interface Flow {
  style: Style;
  children: CanvasNode[];
  /** Los hijos ocupan todo el ancho (en columna) o todo el alto (en fila). */
  fills: boolean;
}
const close = (a: number, b: number) => Math.abs(a - b) < 0.75;

/**
 * Reconoce hijos puestos en fila o en columna con la misma separación, para
 * escribir flexbox en vez de posiciones fijas. Si no cuadran, devuelve null.
 */
export function flowOf(node: CanvasNode, border = 0): Flow | null {
  const children = (node.children ?? []).filter((child) => child.visible && !isMarkup(child));
  if (!children.length || children.some((c) => c.rotation)) return null;
  for (const row of node.layoutDirection === 'row' ? [true, false] : [false, true]) {
    const start = (c: CanvasNode) => (row ? c.x : c.y);
    const length = (c: CanvasNode) => (row ? c.width : c.height);
    const side = (c: CanvasNode) => (row ? c.y : c.x);
    const breadth = (c: CanvasNode) => (row ? c.height : c.width);
    const total = row ? node.height : node.width;
    const list = [...children].sort((a, b) => start(a) - start(b));
    const gaps = list.slice(1).map((c, i) => start(c) - start(list[i]) - length(list[i]));
    const gap = gaps[0] ?? 0;
    if (gap < 0 || gaps.some((g) => !close(g, gap))) continue;
    const near = Math.min(...list.map(side));
    const far = total - Math.max(...list.map((c) => side(c) + breadth(c)));
    const align = list.every((c) => close(side(c), near))
      ? undefined
      : list.every((c) => close(side(c) + breadth(c) / 2, side(list[0]) + breadth(list[0]) / 2))
        ? 'center'
        : null;
    if (align === null) continue;
    const last = list[list.length - 1];
    const before = start(list[0]) - border;
    const after = (row ? node.width : node.height) - start(last) - length(last) - border;
    if (before < 0 || after < 0 || near < border || far < border) continue;
    // Con un solo hijo, el margen que sobra al final no es intencionado.
    const [top, right, bottom, left] = row
      ? [near - border, 0, far - border, before]
      : [before, far - border, 0, near - border];
    const symmetric = close(near, far);
    return {
      children: list,
      fills: symmetric && list.every((c) => close(breadth(c), total - 2 * near)),
      style: {
        display: 'flex',
        flexDirection: row ? undefined : 'column',
        alignItems: align ?? 'flex-start',
        gap: gap > 0.25 ? px(gap) : undefined,
        padding: [top, right, bottom, left].some((v) => v > 0.25)
          ? [
              top,
              close(after, before) || symmetric ? Math.max(right, row ? before : 0) : right,
              bottom,
              left,
            ]
              .map(px)
              .join(' ')
          : undefined,
      },
    };
  }
  return null;
}

/* -------------------------------------------------------- Elementos --- */

class Builder {
  images: CodeImage[] = [];
  private known = new Map<string, string>();
  private root: CanvasNode['typography']['fontFamily'] | undefined;

  constructor(nodes: CanvasNode[]) {
    this.root = commonFont(nodes);
  }
  get font() {
    return this.root && fontStack(this.root);
  }

  image(dataUrl: string, name: string) {
    const known = this.known.get(dataUrl);
    if (known) return known;
    const extension = /^data:image\/([a-z]+)/i.exec(dataUrl)?.[1].replace('jpeg', 'jpg') ?? 'png';
    const base = slug(name) || 'imagen';
    let path = `${IMAGES}${base}.${extension}`;
    for (let i = 2; this.images.some((item) => item.path === path); i++)
      path = `${IMAGES}${base}-${i}.${extension}`;
    this.images.push({ path, dataUrl });
    this.known.set(dataUrl, path);
    return path;
  }

  /** Letra de una capa. La fuente solo se indica si no es la general. */
  type(node: CanvasNode): Style {
    const { fontFamily, fontWeight, fontSize, lineHeight, letterSpacing, textAlign } =
      node.typography;
    return {
      fontFamily: fontFamily === this.root ? undefined : fontStack(fontFamily),
      fontSize: px(fontSize),
      fontWeight: fontWeight === '400' ? undefined : fontWeight,
      lineHeight,
      letterSpacing: letterSpacing ? px(letterSpacing) : undefined,
      textAlign: textAlign === 'left' ? undefined : textAlign,
      color: textColor(node),
    };
  }

  /** Fondo, borde y efectos. El trazo interior se escribe como un borde normal. */
  box(node: CanvasNode): Style {
    const border = borderOf(node);
    const opacity = opacityOf(node);
    // El icono de la captura acompaña al texto como una imagen de fondo.
    const icon =
      node.content?.iconUrl && !node.content.inkUrl
        ? `url(${this.image(node.content.iconUrl, node.name + ' icono')}) 0 0 / 100% 100% no-repeat border-box`
        : undefined;
    const fill = isFilled(node) ? background(node) : undefined;
    return {
      background: icon && fill ? `${icon}, ${fill}` : (icon ?? fill),
      border: border ? `${px(border)} solid ${node.strokeColor}` : undefined,
      borderRadius: cornerStyle(node),
      boxShadow: boxShadow(border ? { ...node, strokeWidth: 0 } : node),
      opacity: opacity === 1 ? undefined : Math.round(opacity * 1000) / 1000,
      backdropFilter: node.backdropBlur > 0 ? `blur(${px(node.backdropBlur)})` : undefined,
      filter: node.componentState === 'disabled' ? 'grayscale(1)' : undefined,
      maskImage: node.cutMask
        ? `url(${this.image(node.cutMask, node.name + ' máscara')})`
        : undefined,
      maskSize: node.cutMask ? '100% 100%' : undefined,
    };
  }

  build(node: CanvasNode, place: Style): Element | string {
    if (node.type === 'annotation') return node.content?.note ?? '';
    const { content = {}, name, padding } = node;
    const border = borderOf(node);
    const style: Style = {
      ...place,
      transform: node.rotation ? `rotate(${node.rotation}deg)` : undefined,
      ...this.box(node),
    };
    const inner = (p = padding): Style => {
      const sides = [p.top, p.right, p.bottom, p.left].map((v) => Math.max(0, v - border));
      return { padding: sides.some(Boolean) ? sides.map(px).join(' ') : undefined };
    };
    const disabled = node.componentState === 'disabled' || undefined;

    if (content.inkUrl && node.type !== 'frame')
      return {
        tag: 'div',
        name,
        style,
        children: [
          {
            tag: 'img',
            attrs: { src: this.image(content.inkUrl, name), alt: content.recognized ?? name },
            style: { display: 'block', width: '100%', height: '100%', maxWidth: 'none' },
          },
        ],
      };

    switch (node.type) {
      case 'text':
        return {
          tag: 'p',
          name,
          style: {
            ...style,
            ...inner(),
            display: 'flex',
            alignItems: 'center',
            justifyContent: justify(node),
            ...this.type(node),
            ...wrapping(content.title ?? name, node),
          },
          text: content.title ?? name,
        };

      case 'button':
        return {
          tag: 'button',
          name,
          attrs: { type: 'button', disabled },
          style: {
            ...style,
            ...inner(),
            display: 'flex',
            alignItems: 'center',
            justifyContent: justify(node),
            overflow: 'hidden',
            ...this.type(node),
            whiteSpace: 'nowrap',
          },
          states: {
            hover: { filter: 'brightness(1.1)' },
            active: { filter: 'brightness(0.9)' },
          },
          text: content.title ?? '',
        };

      case 'image': {
        if (!content.imageUrl) return { tag: 'div', name, style };
        const { top, right, bottom, left } = node.crop ?? { top: 0, right: 0, bottom: 0, left: 0 };
        const picture = {
          tag: 'img',
          attrs: { src: this.image(content.imageUrl, name), alt: name },
        };
        const fit: Style = { maxWidth: 'none', objectFit: 'cover' };
        if (!top && !right && !bottom && !left)
          return { ...picture, name, style: { display: 'block', ...style, ...fit } };
        return {
          tag: 'div',
          name,
          style: { ...style, overflow: 'hidden' },
          children: [
            {
              ...picture,
              style: {
                display: 'block',
                width: '100%',
                height: '100%',
                ...fit,
                clipPath: `inset(${top}% ${right}% ${bottom}% ${left}%)`,
              },
            },
          ],
        };
      }

      case 'vector':
      case 'brush': {
        const { d, fill, fillOpacity, stroke } = strokePaths(node);
        return {
          tag: 'svg',
          name,
          attrs: {
            viewBox: `0 0 ${Math.max(1, node.width)} ${Math.max(1, node.height)}`,
            'aria-hidden': 'true',
          },
          style: {
            display: 'block',
            ...place,
            transform: style.transform,
            opacity: style.opacity,
            overflow: 'visible',
          },
          children: [
            ...(fill.startsWith('url(')
              ? [{ tag: 'defs', children: [fromView(gradientView(node))] }]
              : []),
            {
              tag: 'path',
              attrs: {
                d,
                fill,
                'fill-opacity': fillOpacity === 1 ? undefined : fillOpacity,
                stroke: stroke === 'none' ? undefined : stroke,
                'stroke-width': stroke === 'none' ? undefined : node.strokeWidth,
                'stroke-linecap': stroke === 'none' ? undefined : 'round',
                'stroke-linejoin': stroke === 'none' ? undefined : 'round',
              },
            },
          ],
        };
      }

      case 'tags': {
        const tags = content.tags ?? [];
        return {
          tag: 'div',
          name,
          style: {
            ...style,
            ...inner(),
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: node.gap ? px(node.gap) : undefined,
            overflow: 'hidden',
            ...this.type(node),
          },
          children: tags.map((text) => ({
            tag: 'span',
            name: 'etiqueta',
            style: {
              padding: '2px 8px',
              borderRadius: '4px',
              background: tags.length > 1 ? fade(textColor(node), 10) : undefined,
            },
            text,
          })),
        };
      }

      case 'input':
      case 'textarea':
      case 'select':
      case 'checkbox':
        return {
          tag: content.label ? 'label' : 'div',
          name,
          style: {
            ...style,
            ...inner(),
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            overflow: 'hidden',
            ...this.type(node),
          },
          children: [
            ...(content.label
              ? [{ tag: 'span', name: 'rotulo', style: LABEL_STYLE, text: content.label }]
              : []),
            this.control(node, disabled),
          ],
        };

      default: {
        const layers = (node.children ?? []).filter((child) => child.visible);
        const caption = !layers.length && !!content.title;
        if (caption)
          return {
            tag: 'div',
            name,
            style: {
              ...style,
              ...inner(),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              ...this.type(node),
              ...wrapping(content.title!, node),
            },
            text: content.title,
          };
        const flow = content.inkUrl ? null : flowOf(node, border);
        if (flow)
          return {
            tag: 'div',
            name,
            style: { ...style, ...flow.style },
            children: [
              ...notes(node.children),
              ...flow.children.map((child) =>
                this.build(child, {
                  flexShrink: 0,
                  width: flow.fills && flow.style.flexDirection ? '100%' : px(child.width),
                  height: px(child.height),
                })
              ),
            ],
          };
        return {
          tag: 'div',
          name,
          style: { ...style, position: place.position ?? (layers.length ? 'relative' : undefined) },
          children: [
            ...(content.inkUrl
              ? [
                  {
                    tag: 'img',
                    attrs: { src: this.image(content.inkUrl, name), alt: '' },
                    style: {
                      position: 'absolute',
                      left: px(-border),
                      top: px(-border),
                      width: px(node.width),
                      height: px(node.height),
                      maxWidth: 'none',
                    },
                  },
                ]
              : []),
            ...layers.map((child) => this.build(child, placed(child, border))),
          ],
        };
      }
    }
  }

  private control(node: CanvasNode, disabled?: true): Element {
    const { content = {}, typography } = node;
    const line = px(typography.fontSize * typography.lineHeight);
    const reset: Style = {
      width: '100%',
      padding: '0',
      border: '0',
      background: 'transparent',
      font: 'inherit',
      letterSpacing: 'inherit',
      textAlign: 'inherit',
      color: 'inherit',
      outline: 'none',
    };
    const attrs = {
      'aria-label': content.label ? undefined : node.name,
      disabled,
      placeholder: content.placeholder,
    };
    if (node.type === 'textarea')
      return {
        tag: 'textarea',
        name: 'area',
        attrs: { ...attrs, defaultValue: content.value ?? '' },
        style: { ...reset, flex: '1 1 0%', marginTop: '4px', resize: 'none' },
      };
    if (node.type === 'select') {
      const options = [...new Set([content.value ?? '', ...(content.options ?? [])])];
      return {
        tag: 'span',
        name: 'lista',
        style: { display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' },
        children: [
          {
            tag: 'select',
            name: 'selector',
            attrs: { ...attrs, placeholder: undefined, defaultValue: content.value ?? '' },
            style: { ...reset, height: line, appearance: 'none', textOverflow: 'ellipsis' },
            children: options.map((text) => ({ tag: 'option', text })),
          },
          // Si la captura traía su flecha, ya va en el fondo.
          ...(content.iconUrl
            ? []
            : [
                {
                  tag: 'svg',
                  attrs: {
                    viewBox: '0 0 24 24',
                    width: 14,
                    height: 14,
                    fill: 'none',
                    stroke: 'currentColor',
                    'stroke-width': 2,
                    'aria-hidden': 'true',
                  },
                  style: { flexShrink: 0, opacity: 0.6 },
                  children: [{ tag: 'path', attrs: { d: 'm6 9 6 6 6-6' } }],
                },
              ]),
        ],
      };
    }
    if (node.type === 'checkbox')
      return {
        tag: content.label ? 'span' : 'label',
        name: 'casilla',
        style: { display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' },
        children: [
          {
            tag: 'input',
            name: 'marca',
            attrs: { type: 'checkbox', disabled, defaultChecked: content.completed || undefined },
            style: {
              flexShrink: 0,
              width: checkStyle(false).width,
              height: checkStyle(false).height,
              margin: '0',
              accentColor: '#8B5CF6',
              colorScheme: isLight(textColor(node)) ? 'dark' : undefined,
            },
          },
          { tag: 'span', text: content.title ?? '' },
        ],
      };
    return {
      tag: 'input',
      name: 'entrada',
      attrs: { ...attrs, type: 'text', defaultValue: content.value ?? '' },
      style: { ...reset, height: line, marginTop: '2px', textOverflow: 'ellipsis' },
    };
  }
}

const borderOf = (node: CanvasNode) =>
  hasStroke(node) && node.strokePosition === 'inside' && !['vector', 'brush'].includes(node.type)
    ? node.strokeWidth
    : 0;
const justify = (node: CanvasNode) =>
  ({ left: undefined, center: 'center', right: 'flex-end' })[node.typography.textAlign];
/** Una palabra más ancha que la caja se parte, como en el lienzo. */
function wrapping(text: string, { typography, width }: CanvasNode): Style {
  const longest = Math.max(...text.split(/\s+/).map((word) => word.length));
  return {
    whiteSpace: 'pre-wrap',
    overflowWrap: longest * typography.fontSize * 0.55 > width ? 'anywhere' : undefined,
  };
}
const placed = (node: CanvasNode, border = 0): Style => ({
  position: 'absolute',
  left: px(node.x - border),
  top: px(node.y - border),
  width: px(node.width),
  height: px(node.height),
});
const notes = (nodes: CanvasNode[] = []) =>
  nodes.flatMap((n) => (n.visible && n.type === 'annotation' ? [n.content?.note ?? ''] : []));
const fromView = ({ tag, attrs, children }: View): Element => ({
  tag,
  attrs,
  children: children?.map((child) => fromView(child as View)),
});

function commonFont(nodes: CanvasNode[]) {
  const uses = new Map<string, number>();
  const visit = (list: CanvasNode[]) => {
    for (const node of list) {
      if (nodeText(node) || node.content?.title) {
        const { fontFamily } = node.typography;
        uses.set(fontFamily, (uses.get(fontFamily) ?? 0) + 1);
      }
      visit(node.children ?? []);
    }
  };
  visit(nodes);
  return [...uses].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export interface CodeBoard {
  name: string;
  width: number;
  height: number;
  background: string;
}
/** El elemento principal: la capa elegida, o un lienzo que contiene varias. */
function document(nodes: CanvasNode[], board?: CodeBoard) {
  const shown = nodes.filter((node) => node.visible);
  const builder = new Builder(shown);
  const [only] = shown;
  let root: Element;
  if (!board && shown.length === 1 && only.type !== 'annotation') {
    const { width, height } = only;
    root = builder.build(only, { width: px(width), height: px(height) }) as Element;
  } else {
    // Varias capas sueltas se colocan respecto a la esquina de todas ellas.
    const left = board ? 0 : Math.min(...shown.map((n) => n.x));
    const top = board ? 0 : Math.min(...shown.map((n) => n.y));
    const width = board?.width ?? Math.max(...shown.map((n) => n.x + n.width)) - left;
    const height = board?.height ?? Math.max(...shown.map((n) => n.y + n.height)) - top;
    root = {
      tag: 'div',
      name: board?.name ?? 'Conjunto',
      style: {
        position: 'relative',
        width: px(width),
        height: px(height),
        overflow: board ? 'hidden' : undefined,
        background: board && board.background !== 'transparent' ? board.background : undefined,
      },
      children: shown.map((node) =>
        builder.build(node, placed({ ...node, x: node.x - left, y: node.y - top }))
      ),
    };
  }
  if (builder.font && !root.style?.fontFamily)
    root.style = { ...root.style, fontFamily: builder.font };
  return { root, images: builder.images };
}

/* ------------------------------------------------------ React y Tailwind --- */

const SCALE = new Set(
  [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44]
    .concat([48, 52, 56, 60, 64, 72, 80, 96])
    .map((step) => step * 4)
);
/** Un valor cualquiera entre corchetes. En Tailwind los espacios se escriben con guion bajo. */
const free = (value: string | number, hint = '') =>
  `[${hint}${String(value).replace(/_/g, '\\_').replace(/,\s+/g, ',').replace(/\s+/g, '_')}]`;
function space(prefix: string, value: string) {
  const size = parseFloat(value);
  const negative = size < 0 ? '-' : '';
  if (value === '100%') return `${prefix}-full`;
  if (/^-?[\d.]+px$/.test(value) && SCALE.has(Math.abs(size)))
    return `${negative}${prefix}-${Math.abs(size) / 4}`;
  return `${prefix}-${free(value)}`;
}
function sides(value: string) {
  const parts = value.split(' ');
  const [top, right = top, bottom = top, left = right] = parts;
  if (top === right && right === bottom && bottom === left) return [space('p', top)];
  const pairs: [string, string, string, string, string][] = [
    ['py', 'pt', 'pb', top, bottom],
    ['px', 'pl', 'pr', left, right],
  ];
  return pairs.flatMap(([both, first, second, a, b]) =>
    a === b
      ? a === '0px'
        ? []
        : [space(both, a)]
      : [a !== '0px' && space(first, a), b !== '0px' && space(second, b)].filter((v) => v !== false)
  );
}
const known: Record<string, Record<string, string>> = {
  position: { absolute: 'absolute', relative: 'relative' },
  display: { flex: 'flex', block: 'block' },
  flexDirection: { column: 'flex-col' },
  flexWrap: { wrap: 'flex-wrap' },
  alignItems: { center: 'items-center', 'flex-start': 'items-start' },
  justifyContent: { center: 'justify-center', 'flex-end': 'justify-end' },
  overflow: { hidden: 'overflow-hidden', visible: 'overflow-visible' },
  whiteSpace: { 'pre-wrap': 'whitespace-pre-wrap', nowrap: 'whitespace-nowrap' },
  textAlign: { center: 'text-center', right: 'text-right', inherit: '[text-align:inherit]' },
  textTransform: { uppercase: 'uppercase' },
  textOverflow: { ellipsis: 'text-ellipsis' },
  flex: { '1 1 0%': 'flex-1' },
  flexShrink: { '0': 'shrink-0' },
  objectFit: { cover: 'object-cover' },
  maxWidth: { none: 'max-w-none' },
  resize: { none: 'resize-none' },
  appearance: { none: 'appearance-none' },
  outline: { none: 'outline-none' },
  maskSize: { '100% 100%': '[mask-size:100%_100%]' },
  fontWeight: { '500': 'font-medium', '600': 'font-semibold', '700': 'font-bold' },
  margin: { '0': 'm-0' },
  padding: { '0': 'p-0' },
  border: { '0': 'border-0' },
  background: { transparent: 'bg-transparent' },
  color: { inherit: 'text-inherit' },
  font: { inherit: '[font:inherit]' },
  letterSpacing: { inherit: '[letter-spacing:inherit]' },
  filter: {
    'grayscale(1)': 'grayscale',
    'brightness(1.1)': 'brightness-110',
    'brightness(0.9)': 'brightness-90',
  },
};
const isPlainColor = (value: string) => /^(#|rgb|hsl)/i.test(value);
const color = (prefix: string, value: string) =>
  `${prefix}-${free(value, isPlainColor(value) ? '' : 'color:')}`;

function utilities(style: Style): string[] {
  return Object.entries(style).flatMap(([key, raw]) => {
    if (raw === undefined) return [];
    const value = String(raw);
    const direct = known[key]?.[value];
    if (direct) return [direct];
    switch (key) {
      case 'width':
        return [space('w', value)];
      case 'height':
        return [space('h', value)];
      case 'left':
      case 'top':
      case 'gap':
        return [space(key, value)];
      case 'marginTop':
        return [space('mt', value)];
      case 'padding':
        return sides(value);
      case 'background':
        if (value.includes('url(')) return [`[background:${free(value).slice(1, -1)}]`];
        return [value.includes('gradient(') ? `bg-${free(value, 'image:')}` : color('bg', value)];
      case 'border': {
        const [, width, stroke] = /^(\S+) solid (.+)$/.exec(value) ?? ['', value, 'currentColor'];
        return [width === '1px' ? 'border' : `border-${free(width)}`, color('border', stroke)];
      }
      case 'borderRadius':
        return [corners(value)];
      case 'boxShadow':
        return [`shadow-${free(value)}`];
      case 'opacity': {
        const percent = Math.round(Number(value) * 1000) / 10;
        return [percent % 5 ? `opacity-${free(value)}` : `opacity-${percent}`];
      }
      case 'transform': {
        const angle = /rotate\((-?[\d.]+)deg\)/.exec(value)?.[1] ?? '0';
        return [`rotate-${free(angle + 'deg')}`];
      }
      case 'backdropFilter':
        return [`backdrop-blur-${free(value.slice(5, -1))}`];
      case 'color':
        return [color('text', value)];
      case 'fontSize':
        return [`text-${free(value)}`];
      case 'lineHeight':
        return [`leading-${free(value)}`];
      case 'letterSpacing':
        return [`tracking-${free(value)}`];
      case 'fontFamily':
        return [`font-${free(value, 'family-name:')}`];
      case 'accentColor':
        return [`accent-${free(value)}`];
      default:
        return [`[${cssName(key)}:${free(value).slice(1, -1)}]`];
    }
  });
}
const corners = (value: string) =>
  value.includes(' ') ? `[border-radius:${value.replace(/ /g, '_')}]` : `rounded-${free(value)}`;

/** En JSX, un texto con llaves, ángulos o saltos se escribe como cadena. */
const jsxText = (text: string) =>
  /^\s|\s$|[{}<>&\n]/.test(text) || !text ? `{${JSON.stringify(text)}}` : text;
const JSX_NAMES: Record<string, string> = { class: 'className' };
const jsxName = (name: string) =>
  JSX_NAMES[name] ??
  (name.startsWith('aria-') ? name : name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()));
function jsxAttr(name: string, value: string | number | boolean) {
  if (value === true) return jsxName(name);
  if (typeof value === 'number') return `${jsxName(name)}={${value}}`;
  const text = String(value);
  return /["&\\\n]/.test(text)
    ? `${jsxName(name)}={${JSON.stringify(text)}}`
    : `${jsxName(name)}="${text}"`;
}

function printJsx(element: Element | string, depth: number): string {
  const pad = '  '.repeat(depth);
  if (typeof element === 'string')
    return element ? `${pad}{/* ${element.replace(/\*\//g, '* /')} */}` : '';
  const { tag, attrs = {}, style = {}, states = {}, text, children = [] } = element;
  const classes = [
    ...utilities(style),
    ...Object.entries(states).flatMap(([state, extra]) =>
      utilities(extra).map((name) => `${state}:${name}`)
    ),
  ].join(' ');
  const list = Object.entries(attrs)
    .filter((entry): entry is [string, string | number | boolean] => entry[1] !== undefined)
    .map(([name, value]) => jsxAttr(name, value));
  if (classes) list.push(jsxAttr('className', classes));
  return wrap(pad, tag, list, text === undefined ? undefined : jsxText(text), () =>
    children.map((child) => printJsx(child, depth + 1)).filter(Boolean)
  );
}
/** Etiqueta en una línea si cabe; si no, un atributo por línea. */
function wrap(
  pad: string,
  tag: string,
  attrs: string[],
  text: string | undefined,
  children: () => string[]
) {
  const short = [tag, ...attrs].join(' ');
  const fits = pad.length + short.length < 96 || attrs.length < 2;
  const open = fits
    ? `${pad}<${short}`
    : `${pad}<${tag}\n${attrs.map((attr) => `${pad}  ${attr}`).join('\n')}\n${pad}`;
  const inside = text === undefined ? children() : [];
  if (!inside.length && text === undefined) return `${open}${fits ? ' ' : ''}/>`;
  if (text !== undefined) {
    const line = `${open}>${text}</${tag}>`;
    return line.length - line.lastIndexOf('\n') < 100
      ? line
      : `${open}>\n${pad}  ${text}\n${pad}</${tag}>`;
  }
  return `${open}>\n${inside.join('\n')}\n${pad}</${tag}>`;
}

export function componentName(name: string) {
  const pascal = slug(name)
    .split('-')
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('');
  return /^[A-Z]/.test(pascal) ? pascal : 'Componente' + pascal;
}

/* ------------------------------------------------------------- HTML y CSS --- */

const VOID = new Set(['img', 'input', 'path', 'stop']);
const RESET = `* {
  box-sizing: border-box;
  margin: 0;
}
button,
input,
select,
textarea {
  font: inherit;
  color: inherit;
  border: 0;
  background: none;
}`;

function printHtml(root: Element) {
  const rules: string[] = [];
  const classes = new Map<string, string>();
  const used = new Set<string>();

  /** Dos elementos con los mismos estilos comparten la clase. */
  function className({ name, tag, style = {}, states = {} }: Element) {
    const body = declarations(style);
    if (!body) return '';
    const extra = Object.entries(states).map(([state, s]) => [state, declarations(s)]);
    const key = JSON.stringify([body, extra]);
    const shared = classes.get(key);
    if (shared) return shared;
    const base = slug(name ?? tag) || tag;
    let label = /^\d/.test(base) ? 'capa-' + base : base;
    for (let i = 2; used.has(label); i++) label = `${base}-${i}`;
    used.add(label);
    classes.set(key, label);
    rules.push(`.${label} {\n${body}\n}`);
    for (const [state, text] of extra) if (text) rules.push(`.${label}:${state} {\n${text}\n}`);
    return label;
  }
  function print(element: Element | string, depth: number): string {
    const pad = '  '.repeat(depth);
    if (typeof element === 'string')
      return element ? `${pad}<!-- ${element.replace(/--+>?/g, '—')} -->` : '';
    const { tag, attrs = {}, text, children = [] } = element;
    const label = className(element);
    const list = [
      ...(label ? [`class="${label}"`] : []),
      ...Object.entries(attrs)
        .filter(([name, value]) => value !== undefined && !name.startsWith('default'))
        .map(([name, value]) => (value === true ? name : `${name}="${escapeHtml(String(value))}"`)),
    ];
    if (attrs.defaultChecked) list.push('checked');
    let content = text === undefined ? undefined : escapeHtml(text);
    if (tag === 'textarea') content = escapeHtml(String(attrs.defaultValue ?? ''));
    else if (tag === 'input' && attrs.defaultValue)
      list.push(`value="${escapeHtml(String(attrs.defaultValue))}"`);
    if (VOID.has(tag))
      return `${pad}<${[tag, ...list].join(' ')}${tag === 'path' || tag === 'stop' ? ' /' : ''}>`;
    const open = `${pad}<${[tag, ...list].join(' ')}>`;
    // Un salto añadido aquí se vería en un texto que respeta los saltos.
    if (content !== undefined) return `${open}${content}</${tag}>`;
    const inside = children.map((child) => print(child, depth + 1)).filter(Boolean);
    return inside.length ? `${open}\n${inside.join('\n')}\n${pad}</${tag}>` : `${open}</${tag}>`;
  }
  const markup = print(root, 0);
  return `${markup}\n\n<style>\n${[RESET, ...rules].join('\n')}\n</style>\n`;
}
const declarations = (style: Style) =>
  Object.entries(style)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `  ${cssName(key)}: ${value};`)
    .join('\n');

/* ------------------------------------------------------------------ Datos --- */

/** Lo que describe el diseño, sin el contenido de las imágenes. */
function plain(node: CanvasNode): object {
  const { id, name, type, x, y, width, height, rotation, opacity, children } = node;
  const short = (value?: string) => (value?.startsWith('data:') ? '(imagen)' : value);
  const content = node.content && {
    ...node.content,
    imageUrl: short(node.content.imageUrl),
    inkUrl: short(node.content.inkUrl),
    iconUrl: short(node.content.iconUrl),
  };
  return {
    id,
    name,
    type,
    x,
    y,
    width,
    height,
    ...(rotation && { rotation }),
    ...(opacity !== 100 && { opacity }),
    ...(isFilled(node) && { background: background(node) }),
    ...(hasStroke(node) && {
      border: `${node.strokeWidth}px ${node.strokeColor} (${node.strokePosition})`,
    }),
    ...(cornerStyle(node) && { borderRadius: cornerStyle(node) }),
    ...(node.shadow.color !== 'transparent' && { shadow: node.shadow }),
    ...(content && { content, typography: node.typography }),
    ...(children?.length && { children: children.filter((c) => c.visible).map(plain) }),
  };
}

/* ---------------------------------------------------------------- Entrada --- */

export function generate(
  nodes: CanvasNode[],
  format: CodeFormat,
  board?: CodeBoard
): GeneratedCode {
  const shown = nodes.filter((node) => node.visible);
  if (!shown.length)
    return { code: '// Aquí verás el código de lo que elijas en el lienzo.', images: [] };
  if (format === 'json') {
    const data = shown.map(plain);
    return {
      code: JSON.stringify(data.length === 1 && !board ? data[0] : data, null, 2),
      images: [],
    };
  }
  const { root, images } = document(shown, board);
  if (format === 'html-css') return { code: printHtml(root), images };
  const name = componentName(board?.name ?? (shown.length === 1 ? shown[0].name : 'Conjunto'));
  return {
    code: `export default function ${name}() {\n  return (\n${printJsx(root, 2)}\n  );\n}\n`,
    images,
  };
}
export const generateCode = (nodes: CanvasNode[], format: CodeFormat) =>
  generate(nodes, format).code;
