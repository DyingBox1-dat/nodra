import type { CanvasNode } from '../types/editor';
import { updateMultipleNodesInTree, scene, type Layer } from '../core/geometry';
import { contrast } from '../services/detection';
import { surface } from '../services/render';
import { createStore, useStore } from './store';
import { commit, committedNodes, selectAll } from './workspace';
import { setTool } from './ui';

/** Seleccionar por color: capas con un relleno parecido al que se pulsa. */
interface Match {
  sample: string;
  tolerance: number;
  sameType: boolean;
  replacement: string;
}
export const match = createStore<Match>({
  sample: '',
  tolerance: 6,
  sameType: false,
  replacement: '',
});
export const useMatch = <S>(select: (state: Match) => S) => useStore(match, select);

const hex = (color: number) => '#' + color.toString(16).padStart(6, '0').toUpperCase();
const known = new WeakMap<CanvasNode[], Map<string, number>>();

/** Rellenos lisos que se pueden cambiar, como números RGB. */
function editableFills(nodes: CanvasNode[]) {
  const last = known.get(nodes);
  if (last) return last;
  const colors = new Map<string, number>();
  const hidden = new Set<string>();
  const ctx = surface(1, 1);
  for (const { node, parent, visible, locked } of scene(nodes).values()) {
    if (!visible || locked || node.opacity <= 0 || (parent && hidden.has(parent.node.id))) {
      hidden.add(node.id);
      continue;
    }
    if (node.fillType !== 'solid' || node.fillAlpha <= 0 || ['image', 'brush'].includes(node.type))
      continue;
    // El navegador interpreta cualquier color CSS escrito a mano.
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = 'transparent';
    ctx.fillStyle = node.fill;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    if (a) colors.set(node.id, (r << 16) | (g << 8) | b);
  }
  known.set(nodes, colors);
  return colors;
}

export function matches({ sample, tolerance, sameType } = match.get(), nodes = committedNodes()) {
  const colors = editableFills(nodes);
  const source = colors.get(sample);
  const map = scene(nodes);
  if (source === undefined) return [];
  return [...colors]
    .filter(
      ([id, color]) =>
        (!sameType || map.get(id)?.node.type === map.get(sample)?.node.type) &&
        contrast(color, source) <= tolerance
    )
    .map(([id]) => map.get(id) as Layer);
}
export const sampleColor = () => hex(editableFills(committedNodes()).get(match.get().sample) ?? 0);

export function refineMatch(change: Partial<Match>) {
  match.set(change);
  selectAll(matches().map((item) => item.node.id));
}
export function pickMatch(id?: string) {
  const nodes = committedNodes();
  const colors = editableFills(nodes);
  let item = id ? scene(nodes).get(id) : undefined;
  // Un texto sin fondo permite tomar el relleno de su contenedor.
  while (item && !colors.has(item.node.id)) item = item.parent;
  const sample = item?.node.id ?? '';
  refineMatch({ sample, replacement: hex(colors.get(sample) ?? 0) });
}
export function applyMatch() {
  const { replacement } = match.get();
  const ids = new Set(matches().map((item) => item.node.id));
  commit((nodes) =>
    updateMultipleNodesInTree(nodes, ids, (node) => ({
      ...node,
      fill: replacement.toUpperCase(),
    }))
  );
  setTool('select');
}
