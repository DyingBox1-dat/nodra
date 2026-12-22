import type { CanvasNode } from '../types/editor';
import { selectionBox, roots, scene, type Box, type Layer } from './geometry';

/** Compara solo las ramas distintas: las imágenes compartidas no se recorren. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && sameValue(left[key], right[key]))
  );
}

const NESTED = ['padding', 'shadow', 'typography', 'content', 'borderRadius', 'crop'] as const;

/**
 * Aplica un cambio del inspector a una capa. Con varias seleccionadas, de los
 * grupos de valores (relleno interior, sombra…) solo se copia lo que se cambió
 * en la principal, para no igualar el resto.
 */
export function patchLayer(node: CanvasNode, patch: Partial<CanvasNode>, primary: CanvasNode) {
  const next = { ...node, ...patch };
  for (const key of NESTED) {
    if (!patch[key]) continue;
    const before = primary[key] as Record<string, unknown> | undefined;
    const changes = Object.entries(patch[key]).filter(
      ([k, v]) => v !== before?.[k] || (key === 'borderRadius' && primary.radiusLinked)
    );
    Object.assign(next, { [key]: { ...node[key], ...Object.fromEntries(changes) } });
  }
  const before = node.content;
  if (
    before?.inkUrl &&
    patch.content &&
    (patch.content.value !== before.value || patch.content.title !== before.title)
  )
    // El texto nuevo sustituye a los píxeles de la captura.
    delete next.content?.inkUrl;

  const paints = patch.fillType === 'gradient' || (patch.fill && patch.fill !== 'transparent');
  if (paints && !node.fillAlpha && patch.fillAlpha === undefined) next.fillAlpha = 100;
  if (patch.strokeWidth && node.strokeColor === 'transparent' && !patch.strokeColor)
    next.strokeColor = '#8B5CF6';
  if (patch.strokeColor && patch.strokeColor !== 'transparent' && !node.strokeWidth)
    next.strokeWidth = 1;
  if (patch.locked === false) next.referenceLocked = false;
  if (patch.radiusLinked) {
    const { tl } = node.borderRadius;
    next.borderRadius = { tl, tr: tl, br: tl, bl: tl };
  }
  if (patch.layoutDirection || patch.padding || patch.gap !== undefined) return arrange(next);
  return next;
}

/** Recoloca los hijos en fila o en columna. Los bloqueados no se mueven. */
function arrange(node: CanvasNode): CanvasNode {
  if (!node.children?.length) return node;
  const row = node.layoutDirection === 'row';
  let cursor = row ? node.padding.left : node.padding.top;
  const children = node.children.map((child) => {
    const x = row ? cursor : node.padding.left;
    const y = row ? node.padding.top : cursor;
    cursor += (row ? child.width : child.height) + node.gap;
    return child.locked || (child.x === x && child.y === y) ? child : { ...child, x, y };
  });
  return { ...node, children };
}

export interface Selection {
  /** Capas elegidas sin contar las que ya van dentro de otra elegida. */
  items: Layer[];
  /** La que manda en el inspector: la primera que se eligió. */
  primary: CanvasNode | null;
  box: Box | null;
}
const EMPTY: Selection = { items: [], primary: null, box: null };
const known = new WeakMap<CanvasNode[], { ids: string[]; selection: Selection }>();

export function selectionOf(nodes: CanvasNode[], ids: string[]): Selection {
  if (!ids.length) return EMPTY;
  const last = known.get(nodes);
  if (last?.ids === ids) return last.selection;
  const items = roots(scene(nodes), ids);
  const selection = items.length
    ? {
        items,
        primary: (items.find((item) => item.node.id === ids[0]) ?? items[0]).node,
        box: selectionBox(items),
      }
    : EMPTY;
  known.set(nodes, { ids, selection });
  return selection;
}

export function countLayers(nodes: CanvasNode[]): number {
  return nodes.reduce((sum, node) => sum + 1 + countLayers(node.children ?? []), 0);
}
