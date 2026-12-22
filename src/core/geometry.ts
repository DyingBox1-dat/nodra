import type { AlignmentAction, CanvasNode, Point2D } from '../types/editor';

// Todo lo que mueve, gira, alinea, agrupa u ordena capas. Son funciones puras:
// reciben el árbol y devuelven otro, sin tocar la pantalla ni el estado.

export function findNodeById(nodes: CanvasNode[], id: string | null): CanvasNode | null {
  if (!id) return null;
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = node.children && findNodeById(node.children, id);
    if (found) return found;
  }
  return null;
}

// Las ramas sin cambios conservan su identidad: así React solo vuelve a dibujar
// las capas tocadas, aunque el proyecto tenga cientos.
function mapTree(nodes: CanvasNode[], edit: (node: CanvasNode) => CanvasNode): CanvasNode[] {
  let changed = false;
  const next = nodes.map((node) => {
    let result = edit(node);
    if (result.children) {
      const children = mapTree(result.children, edit);
      if (children !== result.children) result = { ...result, children };
    }
    if (result !== node) changed = true;
    return result;
  });
  return changed ? next : nodes;
}

export function updateMultipleNodesInTree(
  nodes: CanvasNode[],
  ids: Set<string>,
  updater: (node: CanvasNode) => CanvasNode
) {
  return mapTree(nodes, (node) => (ids.has(node.id) ? updater(node) : node));
}

export function updateNodeInTree(
  nodes: CanvasNode[],
  id: string,
  updater: (node: CanvasNode) => CanvasNode
) {
  return updateMultipleNodesInTree(nodes, new Set([id]), updater);
}

export function deleteNodesFromTree(nodes: CanvasNode[], ids: Set<string>): CanvasNode[] {
  let changed = false;
  const next: CanvasNode[] = [];
  for (const node of nodes) {
    if (ids.has(node.id)) {
      changed = true;
      continue;
    }
    const children = node.children && deleteNodesFromTree(node.children, ids);
    if (children !== node.children) changed = true;
    next.push(children === node.children ? node : { ...node, children });
  }
  return changed ? next : nodes;
}

export function cloneNodeWithFreshIds(node: CanvasNode, offset = 20): CanvasNode {
  const suffix = crypto.randomUUID();
  return {
    ...node,
    reusable: false,
    id: `${node.id}-copy-${suffix}`,
    name: `${node.name} (copia)`,
    x: node.x + offset,
    y: node.y + offset,
    children: node.children?.map((c) => cloneNodeWithFreshIds(c, 0)),
  };
}

export type Box = Point2D & { width: number; height: number; rotation: number };
export type Layer = {
  node: CanvasNode;
  parent?: Layer;
  /** Posición en coordenadas del lienzo, con los giros de sus contenedores. */
  box: Box;
  locked: boolean;
  visible: boolean;
  /** Orden de pintado: las de número más alto quedan delante. */
  order: number;
};

export const center = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
export const add = (a: Point2D, b: Point2D) => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Point2D, b: Point2D) => ({ x: a.x - b.x, y: a.y - b.y });
export function rotate(p: Point2D, angle: number) {
  const rad = (angle * Math.PI) / 180,
    c = Math.cos(rad),
    s = Math.sin(rad);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}
function atCenter(b: Box, p: Point2D, rotation = b.rotation): Box {
  return {
    x: p.x - b.width / 2,
    y: p.y - b.height / 2,
    width: b.width,
    height: b.height,
    rotation,
  };
}

// CSS gira en torno al centro de cada caja. El trazo no cambia el origen.
export function worldBox(node: Box, parent?: Box): Box {
  if (!parent) return atCenter(node, center(node));
  const p = add(parent, center(node));
  return atCenter(
    node,
    add(center(parent), rotate(sub(p, center(parent)), parent.rotation)),
    node.rotation + parent.rotation
  );
}
export function localBox(box: Box, parent?: Box): Box {
  if (!parent) return box;
  const p = rotate(sub(center(box), center(parent)), -parent.rotation);
  return atCenter(box, add(p, sub(center(parent), parent)), box.rotation - parent.rotation);
}

const scenes = new WeakMap<CanvasNode[], Map<string, Layer>>();

/** Todas las capas por identificador. Un mismo árbol se recorre una sola vez. */
export function scene(nodes: CanvasNode[]) {
  const known = scenes.get(nodes);
  if (known) return known;
  const map = new Map<string, Layer>();
  function visit(list: CanvasNode[], parent?: Layer) {
    for (const node of list) {
      const item = {
        node,
        parent,
        box: worldBox(node, parent?.box),
        locked: node.locked || !!parent?.locked,
        visible: node.visible && (parent?.visible ?? true),
        order: map.size,
      };
      map.set(node.id, item);
      if (node.children) visit(node.children, item);
    }
  }
  visit(nodes);
  scenes.set(nodes, map);
  return map;
}

/** Las capas indicadas, sin las que ya van dentro de otra de la lista. */
export function roots(map: Map<string, Layer>, ids: string[]) {
  const selected = new Set(ids);
  const items: Layer[] = [];
  for (const id of selected) {
    const item = map.get(id);
    let outer = item?.parent;
    while (outer && !selected.has(outer.node.id)) outer = outer.parent;
    if (item && !outer) items.push(item);
  }
  return items.sort((x, y) => x.order - y.order);
}
export function bounds(boxes: Box[]): Box {
  let x = Infinity,
    y = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const b of boxes) {
    const c = center(b),
      a = (b.rotation * Math.PI) / 180;
    const dx = (Math.abs(Math.cos(a)) * b.width + Math.abs(Math.sin(a)) * b.height) / 2;
    const dy = (Math.abs(Math.sin(a)) * b.width + Math.abs(Math.cos(a)) * b.height) / 2;
    x = Math.min(x, c.x - dx);
    y = Math.min(y, c.y - dy);
    right = Math.max(right, c.x + dx);
    bottom = Math.max(bottom, c.y + dy);
  }
  return { x, y, width: right - x, height: bottom - y, rotation: 0 };
}
export function selectionBox(items: Layer[]) {
  return items.length === 1 ? items[0].box : bounds(items.map((i) => i.box));
}

export function marqueeIds(map: Map<string, Layer>, area: Box) {
  const hits: string[] = [];
  for (const { node, visible, locked, box } of map.values()) {
    if (!visible || locked) continue;
    const b = bounds([box]);
    if (node.children?.length) {
      if (
        b.x >= area.x &&
        b.y >= area.y &&
        b.x + b.width <= area.x + area.width &&
        b.y + b.height <= area.y + area.height
      )
        hits.push(node.id);
      continue;
    }
    // Separación sobre los cuatro ejes de ambos rectángulos.
    const delta = rotate(sub(center(area), center(box)), -box.rotation);
    const rotated = bounds([{ ...area, rotation: -box.rotation }]);
    if (
      b.x < area.x + area.width &&
      b.x + b.width > area.x &&
      b.y < area.y + area.height &&
      b.y + b.height > area.y &&
      Math.abs(delta.x) < (box.width + rotated.width) / 2 &&
      Math.abs(delta.y) < (box.height + rotated.height) / 2
    )
      hits.push(node.id);
  }
  return roots(map, hits).map((i) => i.node.id);
}

export function resizeNode(
  n: CanvasNode,
  width: number,
  height: number,
  scaleContents = false
): CanvasNode {
  if (n.width === width && n.height === height) return n;
  const sx = width / n.width,
    sy = height / n.height;
  const next = { ...n, width, height };
  if (n.points) next.points = n.points.map((p) => ({ x: p.x * sx, y: p.y * sy }));
  if (n.type === 'group' || scaleContents) {
    next.children = n.children?.map((child) => ({
      ...resizeNode(child, child.width * sx, child.height * sy, true),
      x: child.x * sx,
      y: child.y * sy,
    }));
    next.typography = { ...n.typography, fontSize: n.typography.fontSize * sy };
    const p = n.padding;
    next.padding = {
      left: p.left * sx,
      right: p.right * sx,
      top: p.top * sy,
      bottom: p.bottom * sy,
    };
  }
  return next;
}

function applyBoxes(
  nodes: CanvasNode[],
  items: Layer[],
  target: (item: Layer) => Box,
  scale = false
) {
  const updates = new Map<string, CanvasNode>();
  for (const item of items) {
    if (item.locked) continue;
    const b = localBox(target(item), item.parent?.box);
    const n = item.node;
    if ((Object.keys(b) as (keyof Box)[]).every((k) => Math.abs(b[k] - n[k]) < 1e-8)) continue;
    updates.set(n.id, { ...resizeNode(n, b.width, b.height, scale), ...b });
  }
  return updates.size
    ? updateMultipleNodesInTree(nodes, new Set(updates.keys()), (n) => updates.get(n.id)!)
    : nodes;
}

export function transform(nodes: CanvasNode[], items: Layer[], from: Box, to: Box) {
  if (!items.length) return nodes;
  const sx = to.width / from.width,
    sy = to.height / from.height,
    angle = to.rotation - from.rotation;
  return applyBoxes(
    nodes,
    items,
    ({ box }) => {
      if (items.length === 1) return to;
      const d = sub(center(box), center(from));
      const p = add(center(to), rotate({ x: d.x * sx, y: d.y * sy }, angle));
      const swap = Math.abs(Math.sin((box.rotation * Math.PI) / 180)) > 0.999999;
      return atCenter(
        { ...box, width: box.width * (swap ? sy : sx), height: box.height * (swap ? sx : sy) },
        p,
        box.rotation + angle
      );
    },
    items.length > 1
  );
}
export function translate(nodes: CanvasNode[], items: Layer[], delta: Point2D) {
  return applyBoxes(nodes, items, ({ box }) => ({ ...box, ...add(box, delta) }));
}

// El modelo usa cajas rotadas sin cizalla. Una escala no uniforme sobre
// distintos ejes oblicuos no se puede representar sin deformar la selección.
export function needsUniformScale(items: Layer[]) {
  const multiple = items.length > 1;
  const constrained = (node: CanvasNode): boolean =>
    node.aspectLocked || node.rotation % 180 !== 0 || !!node.children?.some(constrained);
  return items.some(
    ({ node, box }) =>
      node.aspectLocked ||
      (multiple && box.rotation % 90 !== 0) ||
      ((multiple || node.type === 'group') && node.children?.some(constrained))
  );
}

/** Distancia del centro de la caja a uno de sus puntos, que van de 0 a 1 en cada eje. */
const offset = (b: Box, { x, y }: Point2D) =>
  rotate({ x: (x - 0.5) * b.width, y: (y - 0.5) * b.height }, b.rotation);
export const pointIn = (b: Box, point: Point2D) => add(center(b), offset(b, point));
/** Cambia el tamaño sin mover uno de sus puntos, aunque la caja esté girada. */
export function growBox(b: Box, width: number, height: number, fixed: Point2D) {
  const next = { ...b, width, height };
  return atCenter(next, sub(pointIn(b, fixed), offset(next, fixed)));
}

export function resizedBox(b: Box, handle: string, delta: Point2D, keep: boolean) {
  const { x, y } = rotate(delta, -b.rotation);
  const hx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0;
  const hy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
  let width = Math.max(1, b.width + x * hx),
    height = Math.max(1, b.height + y * hy);
  if (keep) {
    const factor = Math.max(
      1 / b.width,
      1 / b.height,
      !hy || (hx && Math.abs(x) > Math.abs(y)) ? width / b.width : height / b.height
    );
    width = b.width * factor;
    height = b.height * factor;
  }
  return growBox(b, width, height, { x: (1 - hx) / 2, y: (1 - hy) / 2 });
}

export function snap(
  map: Map<string, Layer>,
  items: Layer[],
  moving: Box,
  board: Box,
  tolerance: number,
  handle?: string
) {
  const parents = new Set(items.map((i) => i.parent));
  const refs = [...map.values()]
    .filter((i) => i.visible && parents.has(i.parent) && !items.includes(i))
    .map((i) => bounds([i.box]));
  for (const p of parents) refs.push(p ? bounds([p.box]) : board);
  const guides: Partial<Point2D> = {},
    delta = { x: 0, y: 0 };
  for (const axis of ['x', 'y'] as const) {
    const size = axis === 'x' ? 'width' : 'height';
    const edges = (b: Box) => [b[axis], b[axis] + b[size] / 2, b[axis] + b[size]];
    let anchors = edges(moving);
    if (handle)
      anchors = handle.includes(axis === 'x' ? 'w' : 'n')
        ? [anchors[0]]
        : handle.includes(axis === 'x' ? 'e' : 's')
          ? [anchors[2]]
          : [];
    let best = tolerance;
    for (const ref of refs)
      for (const [index, line] of edges(ref).entries())
        for (const anchor of anchors) {
          if ((index === 1) !== (anchor === edges(moving)[1])) continue;
          const offset = line - anchor;
          if (Math.abs(offset) < best) {
            best = Math.abs(offset);
            delta[axis] = offset;
            guides[axis] = line;
          }
        }
  }
  return { guides, delta };
}

export function alignNodes(
  nodes: CanvasNode[],
  ids: string[],
  action: AlignmentAction,
  width: number,
  height: number
) {
  const items = roots(scene(nodes), ids).filter((i) => !i.locked);
  if (!items.length) return nodes;
  const parent = items.length === 1 ? items[0].parent?.box : undefined;
  const area =
    items.length === 1
      ? { x: 0, y: 0, width: parent?.width ?? width, height: parent?.height ?? height }
      : bounds(items.map((i) => i.box));
  const axis = ['left', 'center-h', 'right', 'distribute-h'].includes(action) ? 'x' : 'y';
  const size = axis === 'x' ? 'width' : 'height';
  const bb = (i: Layer) => bounds([parent ? i.node : i.box]);
  const dist = action.startsWith('distribute');
  if (dist && items.length < 3) return nodes;
  if (dist) items.sort((a, b) => bb(a)[axis] - bb(b)[axis]);
  const gap =
    (area[size] - items.reduce((sum, i) => sum + bb(i)[size], 0)) / Math.max(1, items.length - 1);
  let cursor = area[axis];
  return applyBoxes(nodes, items, (i) => {
    const rect = bb(i);
    const factor = action.startsWith('center')
      ? 0.5
      : action === 'right' || action === 'bottom'
        ? 1
        : 0;
    const dest = dist ? cursor : area[axis] + factor * (area[size] - rect[size]);
    cursor += rect[size] + gap;
    const d = rotate({ x: 0, y: 0, [axis]: dest - rect[axis] }, parent?.rotation ?? 0);
    return { ...i.box, ...add(i.box, d) };
  });
}

function editList(
  nodes: CanvasNode[],
  parent: Layer | undefined,
  edit: (list: CanvasNode[]) => CanvasNode[]
) {
  return parent
    ? updateNodeInTree(nodes, parent.node.id, (n) => ({ ...n, children: edit(n.children ?? []) }))
    : edit(nodes);
}

// El árbol se muestra de delante hacia atrás. La escena se pinta en orden inverso.
export type Insertion = 'before' | 'after' | 'inside' | 'first' | 'last';

export function moveNodeInTree(
  nodes: CanvasNode[],
  ids: string[],
  targetId: string | null,
  position: Insertion
) {
  const map = scene(nodes);
  const items = roots(map, ids);
  const target = targetId === null ? undefined : map.get(targetId);
  const sibling = position === 'before' || position === 'after';
  if (!target && (targetId !== null || sibling || position === 'inside')) return nodes;
  if (!items.length || items.some((i) => i.locked)) return nodes;
  for (let p = target; p; p = p.parent) if (items.includes(p)) return nodes;
  const parent = sibling ? target?.parent : target;
  if (parent && (parent.locked || !['group', 'frame'].includes(parent.node.type))) return nodes;
  const removed = deleteNodesFromTree(nodes, new Set(items.map((i) => i.node.id)));
  const moved = items.map((i) =>
    i.parent === parent ? i.node : { ...i.node, ...localBox(i.box, parent?.box) }
  );
  return editList(removed, parent, (list) => {
    const index = sibling
      ? list.findIndex((n) => n.id === targetId) + Number(position === 'before')
      : position === 'last'
        ? 0
        : list.length;
    return [...list.slice(0, index), ...moved, ...list.slice(index)];
  });
}

export function stackNodes(nodes: CanvasNode[], ids: string[], front: boolean) {
  const items = roots(scene(nodes), ids).filter((i) => !i.locked);
  const selected = new Set(items.map((i) => i.node.id));
  for (const parent of new Set(items.map((i) => i.parent))) {
    nodes = editList(nodes, parent, (list) =>
      list
        .slice()
        .sort(
          (a, b) => (Number(selected.has(a.id)) - Number(selected.has(b.id))) * (front ? 1 : -1)
        )
    );
  }
  return nodes;
}

export function groupNodes(nodes: CanvasNode[], items: Layer[], group: CanvasNode) {
  const paths = items.map((i) => {
    const path: Layer[] = [];
    for (let p = i.parent; p; p = p.parent) path.unshift(p);
    return path;
  });
  let depth = 0;
  while (paths[0][depth] && paths.every((p) => p[depth] === paths[0][depth])) depth++;
  const parent = paths[0][depth - 1];
  const local = items.map((i) => localBox(i.box, parent?.box));
  const box = bounds(local);
  const children = items.map((i, k) => ({ ...i.node, ...local[k], ...sub(local[k], box) }));
  const top = (paths.at(-1)?.[depth] ?? items.at(-1)!).node.id;
  const original = parent?.node.children ?? nodes;
  const selected = new Set(items.map((i) => i.node.id));
  const idx = original
    .slice(0, original.findIndex((n) => n.id === top) + 1)
    .filter((n) => !selected.has(n.id)).length;
  return editList(deleteNodesFromTree(nodes, selected), parent, (list) => [
    ...list.slice(0, idx),
    { ...group, ...box, children },
    ...list.slice(idx),
  ]);
}
export function ungroup(nodes: CanvasNode[], item: Layer) {
  return editList(nodes, item.parent, (list) =>
    list.flatMap((n) =>
      n.id !== item.node.id
        ? [n]
        : (n.children ?? []).map((child) => ({
            ...child,
            ...worldBox(child, n),
            visible: child.visible && n.visible,
          }))
    )
  );
}

export function copyLayers(items: Layer[]) {
  return items.map((i) => ({ node: { ...i.node, ...i.box }, parentId: i.parent?.node.id }));
}
export function insertCopies(nodes: CanvasNode[], copies: ReturnType<typeof copyLayers>) {
  const map = scene(nodes);
  const ids: string[] = [];
  for (const { node, parentId } of copies) {
    const original = parentId ? map.get(parentId) : undefined;
    const parent =
      original && !original.locked && ['frame', 'group'].includes(original.node.type)
        ? original
        : undefined;
    const copy = cloneNodeWithFreshIds(node, 24);
    const local = localBox(worldBox(copy), parent?.box);
    nodes = editList(nodes, parent, (list) => [...list, { ...copy, ...local }]);
    ids.push(copy.id);
  }
  return { nodes, ids };
}
