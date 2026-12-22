import type {
  CanvasNode,
  ComponentCategory,
  CornerRadius,
  NodeType,
  PaddingBox,
  ShadowSpec,
  TypographySpec,
} from '../types/editor';
import { isLight } from './color';
import { newId } from './ids';

/** Color del texto cuando la capa no indica ninguno. */
export const DEFAULT_TEXT = '#EDEDED';
const DEFAULT_FONT = 'Geist Variable';
/** Final de un degradado que todavía no tiene segundo color. */
export const DEFAULT_GRADIENT_END = '#4C1D95';

export const NODE_TYPES: Record<NodeType, { label: string; component: ComponentCategory }> = {
  frame: { label: 'Marco', component: 'Frame' },
  group: { label: 'Grupo', component: 'Group' },
  rectangle: { label: 'Rectángulo', component: 'Frame' },
  ellipse: { label: 'Elipse', component: 'Frame' },
  text: { label: 'Texto', component: 'Text' },
  button: { label: 'Botón', component: 'Button' },
  input: { label: 'Campo', component: 'Input' },
  textarea: { label: 'Área de texto', component: 'Input' },
  select: { label: 'Selector', component: 'Input' },
  checkbox: { label: 'Casilla', component: 'Input' },
  tags: { label: 'Etiquetas', component: 'Badge' },
  image: { label: 'Imagen', component: 'Image' },
  vector: { label: 'Trazo vectorial', component: 'Vector' },
  brush: { label: 'Pincel', component: 'Vector' },
  annotation: { label: 'Anotación', component: 'Badge' },
};

export const canHaveChildren = (type: NodeType) => type === 'frame' || type === 'group';
/** Capas cuyo texto vive en `value`; en el resto está en `title`. */
export const usesValue = (type: NodeType) =>
  type === 'input' || type === 'textarea' || type === 'select';
/** Notas de trabajo que no forman parte del diseño final. */
export const isMarkup = (node: CanvasNode) =>
  node.type === 'annotation' || (node.type === 'brush' && !node.inDesign);

/** Punto de una caja de texto que no se mueve cuando el texto crece. */
export const TEXT_ANCHOR = { left: 0, center: 0.5, right: 1 };
export const padding = (v = 0, h = v): PaddingBox => ({ top: v, right: h, bottom: v, left: h });
export const radius = (v = 0): CornerRadius => ({ tl: v, tr: v, br: v, bl: v });
export const NO_SHADOW: ShadowSpec = { x: 0, y: 0, blur: 0, spread: 0, color: 'transparent' };
const TYPOGRAPHY: TypographySpec = {
  fontFamily: DEFAULT_FONT,
  fontWeight: '400',
  fontSize: 13,
  lineHeight: 1.4,
  letterSpacing: 0,
  textAlign: 'left',
};

export type NodeValues = Omit<Partial<CanvasNode>, 'typography'> & {
  typography?: Partial<TypographySpec>;
};

/** Una capa completa. Solo hace falta indicar lo que se sale de lo normal. */
export function createNode(type: NodeType, values: NodeValues = {}): CanvasNode {
  return {
    id: newId(type),
    name: NODE_TYPES[type].label,
    type,
    componentType: NODE_TYPES[type].component,
    componentState: 'default',
    visible: true,
    locked: false,
    x: 0,
    y: 0,
    width: 160,
    height: 110,
    rotation: 0,
    aspectLocked: false,
    layoutMode: 'none',
    layoutDirection: 'column',
    gap: 0,
    padding: padding(),
    radiusLinked: true,
    borderRadius: radius(),
    fill: 'transparent',
    fillType: 'solid',
    fillAlpha: 0,
    strokeColor: 'transparent',
    strokeWidth: 0,
    strokePosition: 'inside',
    opacity: 100,
    shadow: NO_SHADOW,
    backdropBlur: 0,
    ...values,
    typography: { ...TYPOGRAPHY, ...values.typography },
  };
}

/** Colores de las capas nuevas según el fondo sobre el que se dibujan. */
export function surfaceColors(background: string) {
  return isLight(background)
    ? {
        surface: '#FFFFFF',
        field: '#F4F5F7',
        stroke: '#D4D4DC',
        shape: '#E4E4E9',
        shapeStroke: '#B9B9C4',
        note: '#EDE7FD',
        text: '#18181B',
      }
    : {
        surface: '#1A1B20',
        field: '#121317',
        stroke: '#2E303A',
        shape: '#1E2028',
        shapeStroke: '#3B3D4A',
        note: '#251D3A',
        text: DEFAULT_TEXT,
      };
}

/** El texto que una persona ve en la capa. */
export function nodeText(node: CanvasNode) {
  const content = node.content;
  if (!content) return '';
  if (node.type === 'annotation') return content.note ?? '';
  if (node.type === 'tags') return (content.tags ?? []).join(', ');
  return (usesValue(node.type) ? content.value : content.title) ?? '';
}

/** Contenido con el texto cambiado, en el campo que corresponde a cada tipo. */
export function withText(node: CanvasNode, text: string): NonNullable<CanvasNode['content']> {
  const content = { ...node.content };
  if (node.type === 'annotation') content.note = text;
  else if (node.type === 'tags')
    content.tags = text
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
  else if (usesValue(node.type)) {
    content.value = text;
    if (node.type === 'select') content.options = [...new Set([...(content.options ?? []), text])];
  } else content.title = text;
  return content;
}
