import type { CanvasNode } from '../types/editor';
import { brushStroke } from './brush';
import { parseColor } from './color';
import { DEFAULT_GRADIENT_END, DEFAULT_TEXT } from './node';

/**
 * Cómo se dibuja cada capa, escrito una sola vez. La pantalla, el PNG, el SVG
 * y el código generado parten de aquí: si algo cambia, cambia en todas partes.
 */
export type Style = Record<string, string | number | undefined>;
export interface View {
  tag: string;
  style?: Style;
  attrs?: Record<string, string | number | undefined>;
  text?: string;
  /** Aquí va el texto de la capa: la pantalla lo cambia por un campo al editar. */
  slot?: true;
  children?: (View | { layer: CanvasNode })[];
}
export const isLayer = (child: View | { layer: CanvasNode }): child is { layer: CanvasNode } =>
  'layer' in child;

const FALLBACK_FONTS: [RegExp, string][] = [
  [/mono|consol|courier/i, 'ui-monospace, Consolas, monospace'],
  [/serif|georgia|times/i, 'Georgia, serif'],
];

/** La fuente elegida con alternativas parecidas para equipos que no la tengan. */
export function fontStack(family: string) {
  const name = /[,'"]/.test(family) ? family : `'${family}'`;
  const [, similar] = FALLBACK_FONTS.find(([pattern]) => pattern.test(family)) ?? [
    null,
    'system-ui, sans-serif',
  ];
  return /sans-serif|serif|monospace/i.test(family) ? name : `${name}, ${similar}`;
}

/** El color con esa opacidad, de 0 a 100. */
export function fade(color: string, alpha: number) {
  if (alpha >= 100 || color === 'transparent') return color;
  const parsed = parseColor(color);
  return parsed
    ? `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${Math.round(parsed.a * alpha * 10) / 1000})`
    : `color-mix(in srgb, ${color} ${alpha}%, transparent)`;
}

export const textColor = (node: CanvasNode) => node.content?.textColor ?? DEFAULT_TEXT;
export const hasStroke = (node: CanvasNode) =>
  node.strokeWidth > 0 && node.strokeColor !== 'transparent';
/** Parte del trazo que queda por fuera de la caja. */
const outerStroke = (node: CanvasNode) =>
  node.strokePosition === 'outside'
    ? node.strokeWidth
    : node.strokePosition === 'center'
      ? node.strokeWidth / 2
      : 0;
const gradientEnd = (node: CanvasNode) => node.gradientEndColor ?? DEFAULT_GRADIENT_END;
export const isFilled = (node: CanvasNode) =>
  node.fillAlpha > 0 && (node.fill !== 'transparent' || node.fillType === 'gradient');

const px = (value: number) => `${Math.round(value * 1000) / 1000}px`;
const box = (...values: number[]) =>
  values.every((v) => v === values[0]) ? px(values[0]) : values.map(px).join(' ');

export function background(node: CanvasNode) {
  if (!isFilled(node)) return 'transparent';
  return node.fillType === 'gradient'
    ? `linear-gradient(${node.gradientAngle ?? 135}deg, ${fade(node.fill, node.fillAlpha)}, ${fade(gradientEnd(node), node.fillAlpha)})`
    : fade(node.fill, node.fillAlpha);
}

/** Trazo y sombra. Con box-shadow el trazo no mueve el contenido ni cambia la caja. */
export function boxShadow(node: CanvasNode) {
  const outer = outerStroke(node);
  const inner = node.strokeWidth - outer;
  const { x, y, blur, spread, color } = node.shadow;
  const parts: string[] = [];
  if (hasStroke(node)) {
    if (inner > 0) parts.push(`inset 0 0 0 ${px(inner)} ${node.strokeColor}`);
    if (outer > 0) parts.push(`0 0 0 ${px(outer)} ${node.strokeColor}`);
  }
  if (color !== 'transparent' && (x || y || blur || spread))
    parts.push(`${px(x)} ${px(y)} ${px(blur)} ${px(spread)} ${color}`);
  return parts.length ? parts.join(', ') : undefined;
}

export function cornerStyle(node: CanvasNode) {
  if (node.type === 'ellipse') return '50%';
  const { tl, tr, br, bl } = node.borderRadius;
  return tl || tr || br || bl ? box(tl, tr, br, bl) : undefined;
}

/** Los estados de un componente son una vista previa: se ven igual en todas partes. */
function stateStyle(node: CanvasNode): Style {
  switch (node.componentState) {
    case 'hover':
      return { filter: 'brightness(1.1)' };
    case 'active':
      return { filter: 'brightness(0.9)' };
    case 'focus':
      return { outline: '2px solid rgba(139, 92, 246, 0.6)' };
    case 'disabled':
      return { filter: 'grayscale(1)' };
    default:
      return {};
  }
}
export const opacityOf = (node: CanvasNode) =>
  (node.opacity / 100) * (node.componentState === 'disabled' ? 0.45 : 1);

export function typeStyle(typography: CanvasNode['typography']): Style {
  const { fontFamily, fontWeight, fontSize, lineHeight, letterSpacing, textAlign } = typography;
  return {
    fontFamily: fontStack(fontFamily),
    fontWeight,
    fontSize: px(fontSize),
    lineHeight,
    letterSpacing: letterSpacing ? px(letterSpacing) : 'normal',
    textAlign,
  };
}

function boxStyle(node: CanvasNode): Style {
  const { top, right, bottom, left } = node.padding;
  const opacity = opacityOf(node);
  return {
    boxSizing: 'border-box',
    width: '100%',
    height: '100%',
    padding: top || right || bottom || left ? box(top, right, bottom, left) : undefined,
    background: isFilled(node) ? background(node) : undefined,
    borderRadius: cornerStyle(node),
    boxShadow: boxShadow(node),
    opacity: opacity === 1 ? undefined : opacity,
    backdropFilter: node.backdropBlur > 0 ? `blur(${px(node.backdropBlur)})` : undefined,
    ...typeStyle(node.typography),
    color: textColor(node),
    ...stateStyle(node),
  };
}

/** Sitio que ocupa la capa dentro de su contenedor. */
export function placeStyle(node: CanvasNode): Style {
  return {
    position: 'absolute',
    left: px(node.x),
    top: px(node.y),
    width: px(node.width),
    height: px(node.height),
    transform: node.rotation ? `rotate(${node.rotation}deg)` : undefined,
    maskImage: node.cutMask ? `url(${node.cutMask})` : undefined,
    maskSize: node.cutMask ? '100% 100%' : undefined,
  };
}

const ONE_LINE: Style = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};
const MANY_LINES: Style = { whiteSpace: 'pre-wrap', overflowWrap: 'break-word' };

function icon(path: string, size: number, style: Style = {}): View {
  return {
    tag: 'svg',
    attrs: {
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 2,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
    style: { flexShrink: 0, display: 'block', ...style },
    children: [{ tag: 'path', attrs: { d: path } }],
  };
}
const CHECK = 'M20 6 9 17l-5-5';
const CHEVRON = 'm6 9 6 6 6-6';
const NOTE =
  'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM14 13a2 2 0 0 0 2-2V8h-2M8 13a2 2 0 0 0 2-2V8H8';

const gradientId = (node: CanvasNode) => 'relleno-' + encodeURIComponent(node.id);

/** Trazo a mano, pluma o pincel en coordenadas de la capa. */
export function strokePaths(node: CanvasNode) {
  const points = node.points ?? [];
  if (node.type === 'brush' && node.brushShape) {
    const { strokeWidth, strokeColor, brushShape, brushSpacing = 1 } = node;
    const { d, line } = brushStroke(points, strokeWidth, brushShape, brushSpacing);
    return {
      d,
      fill: line ? 'none' : strokeColor,
      fillOpacity: 1,
      stroke: line ? strokeColor : 'none',
    };
  }
  return {
    d: points.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' '),
    fill:
      node.type === 'brush' || !isFilled(node)
        ? 'none'
        : node.fillType === 'gradient'
          ? `url(#${gradientId(node)})`
          : node.fill,
    fillOpacity: node.fillAlpha / 100,
    stroke: hasStroke(node) ? node.strokeColor : 'none',
  };
}
export function gradientView(node: CanvasNode): View {
  return {
    tag: 'linearGradient',
    attrs: {
      id: gradientId(node),
      gradientTransform: `rotate(${(node.gradientAngle ?? 135) - 90} .5 .5)`,
    },
    children: [
      { tag: 'stop', attrs: { offset: '0%', 'stop-color': node.fill } },
      { tag: 'stop', attrs: { offset: '100%', 'stop-color': gradientEnd(node) } },
    ],
  };
}

/** Contenido de una capa. El sitio que ocupa lo da `placeStyle`. */
export function describe(node: CanvasNode): View {
  const style = boxStyle(node);
  const content = node.content ?? {};
  const layers = (node.children ?? []).filter((child) => child.visible);

  if (content.inkUrl && node.type !== 'frame')
    return {
      tag: 'div',
      style: { ...style, padding: undefined },
      children: [pixels(content.inkUrl)],
    };
  // El icono que llevaba el texto en la captura. Va detrás y no ocupa sitio.
  const beside = content.iconUrl ? [behind(content.iconUrl)] : [];

  switch (node.type) {
    case 'image': {
      const { top, right, bottom, left } = node.crop ?? { top: 0, right: 0, bottom: 0, left: 0 };
      const cropped = top || right || bottom || left;
      return {
        tag: 'div',
        style: { ...style, padding: undefined, overflow: 'hidden' },
        children: content.imageUrl
          ? [
              {
                tag: 'img',
                attrs: { src: content.imageUrl, alt: node.name, draggable: 'false' },
                style: {
                  boxSizing: 'border-box',
                  display: 'block',
                  width: '100%',
                  height: '100%',
                  maxWidth: 'none',
                  objectFit: 'cover',
                  borderRadius: 'inherit',
                  padding: hasStroke(node) ? px(node.strokeWidth - outerStroke(node)) : undefined,
                  clipPath: cropped ? `inset(${top}% ${right}% ${bottom}% ${left}%)` : undefined,
                  pointerEvents: 'none',
                },
              },
            ]
          : [],
      };
    }

    case 'vector':
    case 'brush': {
      const { d, fill, fillOpacity, stroke } = strokePaths(node);
      return {
        tag: 'svg',
        attrs: { viewBox: `0 0 ${Math.max(1, node.width)} ${Math.max(1, node.height)}` },
        style: {
          display: 'block',
          width: '100%',
          height: '100%',
          overflow: 'visible',
          opacity: style.opacity,
          filter: style.filter,
        },
        children: [
          ...(fill.startsWith('url(')
            ? [{ tag: 'defs', children: [gradientView(node)] } satisfies View]
            : []),
          {
            tag: 'path',
            attrs: {
              d,
              fill,
              'fill-opacity': fillOpacity,
              stroke,
              'stroke-width': node.strokeWidth,
              'stroke-linecap': 'round',
              'stroke-linejoin': 'round',
            },
            style: { pointerEvents: 'visiblePainted' },
          },
        ],
      };
    }

    case 'annotation':
      return {
        tag: 'div',
        style: { ...style, display: 'flex', flexDirection: 'column', overflow: 'hidden' },
        children: [
          {
            tag: 'div',
            style: {
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '10px',
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              color: '#A78BFA',
            },
            children: [icon(NOTE, 12), { tag: 'span', text: content.title ?? 'Nota' }],
          },
          {
            tag: 'div',
            slot: true,
            style: { marginTop: '4px', ...MANY_LINES },
            text: content.note ?? '',
          },
        ],
      };

    case 'text':
      return {
        tag: 'div',
        style: { ...style, display: 'flex', alignItems: 'center' },
        children: [
          ...beside,
          {
            tag: 'span',
            slot: true,
            style: { width: '100%', maxHeight: '100%', overflow: 'hidden', ...MANY_LINES },
            text: content.title ?? node.name,
          },
        ],
      };

    case 'button':
      return {
        tag: 'div',
        style: { ...style, display: 'flex', alignItems: 'center', justifyContent: 'center' },
        children: [
          ...beside,
          {
            tag: 'span',
            slot: true,
            style: { width: '100%', ...ONE_LINE },
            text: content.title ?? '',
          },
        ],
      };

    case 'tags': {
      const tags = content.tags ?? [];
      return {
        tag: 'div',
        style: {
          ...style,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: px(node.gap),
          overflow: 'hidden',
        },
        children: tags.map((text) => ({
          tag: 'span',
          style: {
            padding: '2px 8px',
            borderRadius: '4px',
            // Una sola insignia ya tiene el fondo de la capa.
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
        tag: 'div',
        style: {
          ...style,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          overflow: 'hidden',
        },
        children: [...beside, ...labelView(node), controlView(node)],
      };

    default: {
      const caption = !layers.length && !!content.title;
      return {
        tag: 'div',
        style: {
          ...style,
          padding: caption ? style.padding : undefined,
          ...(caption && { display: 'flex', alignItems: 'center', justifyContent: 'center' }),
        },
        children: [
          ...(content.inkUrl ? [behind(content.inkUrl)] : beside),
          ...layers.map((layer) => ({ layer })),
          ...(caption
            ? [{ tag: 'span', slot: true, style: MANY_LINES, text: content.title } satisfies View]
            : []),
        ],
      };
    }
  }
}

function pixels(src: string, style: Style = {}): View {
  return {
    tag: 'img',
    attrs: { src, alt: '', draggable: 'false' },
    style: {
      display: 'block',
      width: '100%',
      height: '100%',
      maxWidth: 'none',
      pointerEvents: 'none',
      ...style,
    },
  };
}

const behind = (src: string) => pixels(src, { position: 'absolute', left: 0, top: 0 });

/** Rótulo pequeño de un campo, con el color de su texto atenuado. */
export const LABEL_STYLE: Style = {
  fontSize: '10px',
  fontWeight: 500,
  letterSpacing: '0.05em',
  textTransform: 'uppercase',
  opacity: 0.62,
};
function labelView(node: CanvasNode): View[] {
  const label = node.content?.label;
  return label ? [{ tag: 'span', style: LABEL_STYLE, text: label }] : [];
}

function controlView(node: CanvasNode): View {
  const content = node.content ?? {};
  if (node.type === 'textarea')
    return {
      tag: 'div',
      slot: true,
      style: { flex: '1 1 0%', marginTop: '4px', overflow: 'hidden', ...MANY_LINES },
      text: content.value ?? '',
    };
  if (node.type === 'select')
    return {
      tag: 'div',
      style: { display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' },
      children: [
        {
          tag: 'span',
          slot: true,
          style: { flex: '1 1 0%', ...ONE_LINE },
          text: content.value ?? '',
        },
        // Si la captura traía su flecha, ya se ve.
        ...(content.iconUrl ? [] : [icon(CHEVRON, 14, { opacity: 0.6 })]),
      ],
    };
  if (node.type === 'checkbox')
    return {
      tag: 'div',
      style: { display: 'flex', alignItems: 'center', gap: '8px', marginTop: '2px' },
      children: [
        {
          tag: 'span',
          style: checkStyle(!!content.completed),
          children: content.completed ? [icon(CHECK, 10)] : [],
        },
        { tag: 'span', slot: true, style: ONE_LINE, text: content.title ?? '' },
      ],
    };
  return {
    tag: 'div',
    slot: true,
    style: { marginTop: '2px', ...ONE_LINE },
    text: content.value ?? '',
  };
}
export function checkStyle(checked: boolean): Style {
  return {
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    width: '14px',
    height: '14px',
    borderRadius: '3px',
    border: `1px solid ${checked ? '#8B5CF6' : 'rgba(113, 113, 122, 0.7)'}`,
    background: checked ? '#8B5CF6' : undefined,
    color: '#FFFFFF',
  };
}

/* ----------------------------------------------------------------- HTML --- */

export const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const cssName = (key: string) => key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
export const cssText = (style: Style) =>
  Object.entries(style)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${cssName(key)}:${value}`)
    .join(';');

function viewHtml(view: View): string {
  const style = view.style ? cssText(view.style) : '';
  const attrs = Object.entries(view.attrs ?? {})
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => ` ${key}="${escapeHtml(String(value))}"`)
    .join('');
  // XHTML: el mismo texto sirve dentro de un SVG, donde los dibujos indican su lenguaje.
  const language = view.tag === 'svg' ? ' xmlns="http://www.w3.org/2000/svg"' : '';
  const open = `<${view.tag}${language}${attrs}${style ? ` style="${escapeHtml(style)}"` : ''}`;
  if (view.tag === 'img') return open + '/>';
  const inside =
    (view.text === undefined ? '' : escapeHtml(view.text)) +
    (view.children ?? []).map((c) => (isLayer(c) ? layerHtml(c.layer) : viewHtml(c))).join('');
  return `${open}>${inside}</${view.tag}>`;
}
/** Capa y descendientes en HTML con los estilos dentro, para exportar. */
export function layerHtml(node: CanvasNode): string {
  if (!node.visible) return '';
  const place = escapeHtml(cssText(placeStyle(node)));
  return `<div data-id="${escapeHtml(node.id)}" style="${place}">${viewHtml(describe(node))}</div>`;
}
