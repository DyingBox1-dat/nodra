import type { CanvasNode, NodeType, Point2D, ToolId } from '../types/editor';
import {
  createNode,
  NO_SHADOW,
  padding,
  radius,
  surfaceColors,
  type NodeValues,
} from '../core/node';
import { newId } from '../core/ids';
import { paint } from '../state/paint';

const SHAPES: Partial<Record<ToolId, { type: NodeType; width: number; height: number }>> = {
  text: { type: 'text', width: 200, height: 38 },
  annotations: { type: 'annotation', width: 220, height: 78 },
  component: { type: 'frame', width: 260, height: 140 },
  ellipse: { type: 'ellipse', width: 160, height: 120 },
  rectangle: { type: 'rectangle', width: 160, height: 110 },
};
export const drawsShape = (tool: ToolId) => tool in SHAPES;

/** Capa nueva para una herramienta de dibujo, con colores que se vean sobre el fondo. */
export function newShape(tool: ToolId, background: string): CanvasNode {
  const { type, width, height } = SHAPES[tool]!;
  const colors = surfaceColors(background);
  const box: NodeValues = {
    borderRadius: radius(6),
    fill: colors.shape,
    fillAlpha: 100,
    strokeColor: colors.shapeStroke,
    strokeWidth: 1,
    typography: { fontWeight: '500', fontSize: 14 },
  };
  const values: Partial<Record<ToolId, NodeValues>> = {
    rectangle: { ...box, name: 'Rectángulo' },
    ellipse: { ...box, name: 'Elipse', borderRadius: radius(0) },
    text: {
      name: 'Texto',
      typography: { fontWeight: '500', fontSize: 14 },
      content: { title: 'Texto', textColor: colors.text },
    },
    annotations: {
      ...box,
      name: 'Nota',
      fill: colors.note,
      strokeColor: '#8B5CF6',
      padding: padding(10, 12),
      typography: { fontWeight: '500', fontSize: 12 },
      content: { title: 'Nota', note: '', textColor: colors.text },
    },
    component: {
      ...box,
      name: 'Componente',
      componentType: 'Container',
      reusable: true,
      strokeColor: '#8B5CF6',
      padding: padding(10, 12),
      content: { title: 'Componente', textColor: colors.text },
    },
  };
  return createNode(type, { ...values[tool], id: newId(tool), width, height });
}

const extent = (points: Point2D[], margin: number) => {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return {
    x: left - margin,
    y: top - margin,
    width: right - left + 2 * margin,
    height: bottom - top + 2 * margin,
  };
};
const inside = (points: Point2D[], { x, y }: Point2D) =>
  points.map((p) => ({ x: p.x - x, y: p.y - y }));

export function newVector(points: Point2D[]) {
  const box = extent(points, 0);
  return createNode('vector', {
    name: 'Trazo vectorial',
    x: box.x,
    y: box.y,
    width: Math.max(1, box.width),
    height: Math.max(1, box.height),
    strokeColor: '#8B5CF6',
    strokeWidth: 2,
    strokePosition: 'center',
    shadow: NO_SHADOW,
    points: inside(points, box),
  });
}

export function newStroke(points: Point2D[]) {
  const { front, size, opacity, shape, spacing, inDesign } = paint.get();
  const box = extent(points, size / 2);
  return createNode('brush', {
    ...box,
    name: inDesign ? 'Pincel de reparación' : 'Boceto a pincel',
    inDesign,
    brushShape: shape,
    brushSpacing: spacing[shape],
    strokeColor: front.hex,
    strokeWidth: size,
    strokePosition: 'center',
    opacity,
    points: inside(points.length === 1 ? [points[0], points[0]] : points, box),
  });
}
