import type { CanvasNode, Point2D } from '../types/editor';
import {
  add,
  bounds,
  center,
  deleteNodesFromTree,
  marqueeIds,
  needsUniformScale,
  resizedBox,
  roots,
  scene,
  selectionBox,
  snap,
  sub,
  transform,
  type Layer,
} from '../core/geometry';
import type { Rect } from '../services/detection';
import { extractArea, samplePoint } from '../services/extract';
import { canvas, NO_GUIDES } from '../state/canvas';
import { pickMatch } from '../state/match';
import { paint, rememberColor, setBrushSize, setFront } from '../state/paint';
import { setTool, toast, ui } from '../state/ui';
import {
  activeDocument,
  addNode,
  commit,
  committedNodes,
  finishGesture,
  preview,
  select,
  selectAll,
  selectedIds,
  updateSelection,
} from '../state/workspace';
import { currentView, panBy, panTo, toCanvas, zoomAt } from './camera';
import { drawsShape, newShape, newStroke, newVector } from './shapes';

/**
 * Todo lo que se hace con el ratón en el lienzo. Cada gesto es un objeto que
 * sabe moverse, terminar y cancelarse; solo hay uno a la vez.
 */
interface Gesture {
  name: string;
  move(event: PointerEvent): void;
  end?(event: PointerEvent | null): void;
  cancel?(): void;
}
/** Píxeles que hay que mover antes de considerarlo un arrastre. */
const THRESHOLD = 3;

let current: Gesture | null = null;
export const gestureActive = () => !!current;

function begin(gesture: Gesture) {
  current = gesture;
  canvas.set({ gesture: gesture.name, hover: null });
}
function clear() {
  current = null;
  canvas.set({
    gesture: null,
    guides: NO_GUIDES,
    marquee: null,
    creation: null,
    stroke: null,
    sizing: null,
  });
}
export function moveGesture(event: PointerEvent) {
  current?.move(event);
}
export function endGesture(event: PointerEvent | null) {
  const gesture = current;
  if (!gesture) return;
  gesture.end?.(event);
  clear();
}
export function cancelGesture() {
  const gesture = current;
  if (!gesture) return false;
  gesture.cancel?.();
  clear();
  return true;
}

/* ----------------------------------------------------------- Navegación --- */

export function startPan({ clientX, clientY }: PointerEvent) {
  const { x, y } = currentView();
  begin({
    name: 'pan',
    move: (e) => panTo(x + e.clientX - clientX, y + e.clientY - clientY),
  });
}
/** Arrastrar a los lados acerca o aleja. Un clic suelto da un paso. */
export function startZoom({ clientX, clientY, altKey }: PointerEvent) {
  const from = currentView();
  const anchor = toCanvas(clientX, clientY);
  let moved = false;
  begin({
    name: 'zoom',
    move(e) {
      const distance = e.clientX - clientX;
      moved ||= Math.abs(distance) >= THRESHOLD;
      if (moved) zoomAt(from.zoom * 2 ** (distance / 180), anchor, from);
    },
    end(e) {
      if (!moved && e) zoomAt(from.zoom * (altKey ? 1 / 1.25 : 1.25), anchor, from);
    },
  });
}
export function wheel(event: WheelEvent) {
  if (current) return;
  const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1;
  const [dx, dy] = [event.deltaX * unit, event.deltaY * unit];
  if (!event.ctrlKey && !event.metaKey) return panBy(-dx, -dy);
  // Una rueda avanza a saltos; un panel táctil manda muchos pasos pequeños.
  const factor = Math.abs(dy) >= 40 ? (dy > 0 ? 0.9 : 1 / 0.9) : Math.exp(-dy * 0.01);
  zoomAt(currentView().zoom * factor, toCanvas(event.clientX, event.clientY));
}

/* --------------------------------------------- Mover, escalar y girar --- */

type Change = (delta: Point2D, event: PointerEvent, items: Layer[]) => CanvasNode[];

function startTransform(
  event: PointerEvent,
  ids: string[],
  name: string,
  change: Change,
  click?: string
) {
  const { clientX, clientY } = event;
  const initial = committedNodes();
  const items = roots(scene(initial), ids).filter((item) => !item.locked && item.visible);
  const { zoom } = currentView();
  let result: CanvasNode[] | null = null;
  begin({
    name,
    move(e) {
      const [dx, dy] = [e.clientX - clientX, e.clientY - clientY];
      if (!items.length || (!result && Math.hypot(dx, dy) < THRESHOLD)) return;
      result = change({ x: dx / zoom, y: dy / zoom }, e, items);
      preview(result);
    },
    end() {
      if (result) finishGesture(result);
      else if (click) select(click);
    },
    cancel: () => preview(null),
  });
}
function boardBox() {
  const doc = activeDocument();
  return {
    x: 0,
    y: 0,
    width: doc?.artboardWidth ?? 0,
    height: doc?.artboardHeight ?? 0,
    rotation: 0,
  };
}
const snapping = (event: PointerEvent) => ui.get().snap && !event.altKey;
const snapDistance = () => 2 / currentView().zoom;

function startMove(event: PointerEvent, ids: string[], click?: string) {
  startTransform(
    event,
    ids,
    'move',
    (delta, e, items) => {
      const nodes = committedNodes();
      const from = selectionBox(items);
      // Con Mayús se mueve solo en horizontal o en vertical.
      if (e.shiftKey)
        delta = Math.abs(delta.x) > Math.abs(delta.y) ? { x: delta.x, y: 0 } : { x: 0, y: delta.y };
      let to = { ...from, ...add(from, delta) };
      let guides = NO_GUIDES;
      if (snapping(e)) {
        const result = snap(scene(nodes), items, bounds([to]), boardBox(), snapDistance());
        to = { ...to, ...add(to, result.delta) };
        guides = result.guides;
      }
      canvas.set({ guides });
      return transform(nodes, items, from, to);
    },
    click
  );
}
export function startResize(event: PointerEvent, handle: string) {
  startTransform(event, selectedIds(), 'resize', (delta, e, items) => {
    const nodes = committedNodes();
    const from = selectionBox(items);
    const keep = e.shiftKey || needsUniformScale(items);
    let to = resizedBox(from, handle, delta, keep);
    let guides = NO_GUIDES;
    if (snapping(e) && !keep && from.rotation === 0) {
      const result = snap(scene(nodes), items, to, boardBox(), snapDistance(), handle);
      to = resizedBox(from, handle, add(delta, result.delta), false);
      guides = result.guides;
    }
    canvas.set({ guides });
    return transform(nodes, items, from, to);
  });
}
export function startRotate(event: PointerEvent) {
  const origin = toCanvas(event.clientX, event.clientY);
  startTransform(event, selectedIds(), 'rotate', (delta, e, items) => {
    const from = selectionBox(items);
    const start = sub(origin, center(from));
    const end = add(start, delta);
    const turn = Math.atan2(end.y, end.x) - Math.atan2(start.y, start.x);
    const step = e.shiftKey ? 15 : 1;
    const rotation = Math.round((from.rotation + (turn * 180) / Math.PI) / step) * step;
    return transform(committedNodes(), items, from, { ...from, rotation });
  });
}

/* ------------------------------------------------------------ Selección --- */

/** Capa que se elige al pulsar: el grupo que la contiene si ya estaba elegido. */
function targetOf(item: Layer, event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) {
  const selected = new Set(selectedIds());
  const parents: CanvasNode[] = [];
  for (let up = item.parent; up; up = up.parent) parents.unshift(up.node);
  const group = parents.find((n) => (n.type === 'group' || n.reusable) && selected.has(n.id));
  const direct = event.ctrlKey || event.metaKey;
  return {
    id: group && !direct && !event.shiftKey ? group.id : item.node.id,
    additive: (event.shiftKey || direct) && !parents.some((n) => selected.has(n.id)),
  };
}
function startOnLayer(event: PointerEvent, item: Layer) {
  const { id, additive } = targetOf(item, event);
  const chosen = selectedIds();
  if (additive && chosen.includes(id)) return select(id, true);
  const keep = !additive && chosen.includes(id);
  const ids = keep ? chosen : additive ? [...chosen, id] : [id];
  if (!keep) selectAll(ids);
  if (scene(committedNodes()).get(id)?.locked) return;
  startMove(event, ids, keep && ids.length > 1 ? id : undefined);
}
const rectOf = (a: Point2D, b: Point2D): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(a.x - b.x),
  height: Math.abs(a.y - b.y),
});
function startMarquee(event: PointerEvent, done: (rect: Rect, dragged: boolean) => void) {
  const start = toCanvas(event.clientX, event.clientY);
  let area: Rect = { ...start, width: 0, height: 0 };
  begin({
    name: 'marquee',
    move(e) {
      area = rectOf(start, toCanvas(e.clientX, e.clientY));
      canvas.set({ marquee: area });
    },
    end: () => done(area, Math.max(area.width, area.height) * currentView().zoom > THRESHOLD),
  });
}
function startSelecting(event: PointerEvent) {
  const kept = event.shiftKey ? selectedIds() : [];
  if (!event.shiftKey) selectAll([]);
  startMarquee(event, (area, dragged) => {
    if (dragged)
      selectAll([...kept, ...marqueeIds(scene(committedNodes()), { ...area, rotation: 0 })]);
  });
}
/** Zona para recortar, ajustada a píxeles enteros dentro del lienzo. */
function startRegion(event: PointerEvent) {
  canvas.set({ region: null, notice: '' });
  startMarquee(event, (area) => {
    const doc = activeDocument();
    if (!doc) return;
    const x = Math.max(0, Math.round(area.x));
    const y = Math.max(0, Math.round(area.y));
    const width = Math.min(doc.artboardWidth, Math.round(area.x + area.width)) - x;
    const height = Math.min(doc.artboardHeight, Math.round(area.y + area.height)) - y;
    if (width > 1 && height > 1) canvas.set({ region: { x, y, width, height } });
  });
}

/* --------------------------------------------------------------- Dibujo --- */

function startShape(event: PointerEvent) {
  const start = toCanvas(event.clientX, event.clientY);
  const shape = newShape(ui.get().tool, activeDocument()?.background ?? '#FFFFFF');
  const { zoom } = currentView();
  let size: Rect | null = null;
  begin({
    name: 'create',
    move(e) {
      const end = toCanvas(e.clientX, e.clientY);
      if (Math.hypot(end.x - start.x, end.y - start.y) * zoom <= THRESHOLD) return;
      size = rectOf(start, end);
      if (e.shiftKey) {
        const side = Math.max(size.width, size.height);
        size = {
          x: end.x < start.x ? start.x - side : start.x,
          y: end.y < start.y ? start.y - side : start.y,
          width: side,
          height: side,
        };
      }
      size.width = Math.max(1, size.width);
      size.height = Math.max(1, size.height);
      canvas.set({ creation: { ...size, type: shape.type } });
    },
    end() {
      addNode({
        ...shape,
        ...(size ?? { x: start.x - shape.width / 2, y: start.y - shape.height / 2 }),
      });
      setTool('select');
      if (shape.type === 'text' || shape.type === 'annotation') canvas.set({ editing: shape.id });
    },
  });
}

function startStroke(event: PointerEvent) {
  const points = [toCanvas(event.clientX, event.clientY)];
  canvas.set({ stroke: points });
  begin({
    name: 'brush',
    move(e) {
      // Los puntos intermedios que junta el navegador hacen la curva más suave.
      const steps = e.getCoalescedEvents?.() ?? [];
      for (const step of steps.length ? steps : [e])
        points.push(toCanvas(step.clientX, step.clientY));
      canvas.set({ stroke: [...points] });
    },
    end() {
      const { opacity, inDesign, under } = paint.get();
      if (opacity <= 0) return;
      rememberColor();
      const stroke = newStroke(points);
      const index = inDesign ? committedNodes().findIndex((n) => n.id === under) : -1;
      if (index < 0) addNode(stroke);
      else commit((nodes) => [...nodes.slice(0, index), stroke, ...nodes.slice(index)]);
    },
  });
}

const ERASABLE = new Set(['brush', 'vector', 'annotation']);
function startErasing(event: PointerEvent) {
  let nodes = committedNodes();
  const initial = nodes;
  let last = { x: event.clientX, y: event.clientY };
  const eraseAt = (x: number, y: number) => {
    const id = document.elementFromPoint(x, y)?.closest('[data-layer]')?.getAttribute('data-layer');
    const hit = id ? scene(nodes).get(id) : undefined;
    if (!hit || hit.locked || !ERASABLE.has(hit.node.type)) return;
    nodes = deleteNodesFromTree(nodes, new Set([hit.node.id]));
    preview(nodes);
  };
  begin({
    name: 'erase',
    move(e) {
      // Un movimiento rápido salta muchos píxeles: se revisa todo el camino.
      const to = { x: e.clientX, y: e.clientY };
      const steps = Math.max(1, Math.ceil(Math.hypot(to.x - last.x, to.y - last.y) / 4));
      for (let i = 1; i <= steps; i++)
        eraseAt(last.x + ((to.x - last.x) * i) / steps, last.y + ((to.y - last.y) * i) / steps);
      last = to;
    },
    end: () => (nodes === initial ? preview(null) : finishGesture(nodes)),
    cancel: () => preview(null),
  });
  eraseAt(last.x, last.y);
}

let lastPoint = { time: 0, x: 0, y: 0 };
function addVectorPoint(event: PointerEvent) {
  const { path } = canvas.get();
  const point = toCanvas(event.clientX, event.clientY);
  const near = (p: Point2D, limit: number) =>
    Math.hypot(p.x - point.x, p.y - point.y) * currentView().zoom < limit;
  const double =
    event.timeStamp - lastPoint.time < 400 &&
    Math.hypot(event.clientX - lastPoint.x, event.clientY - lastPoint.y) < 5;
  lastPoint = { time: event.timeStamp, x: event.clientX, y: event.clientY };
  if (path.length >= 2 && double) return finishVector();
  // Volver al primer punto cierra la figura.
  if (path.length >= 3 && near(path[0], 8)) return finishVector([...path, path[0]]);
  canvas.set({ path: [...path, point] });
}
export function finishVector(path = canvas.get().path) {
  canvas.set({ path: [] });
  if (path.length < 2) return;
  addNode(newVector(path));
  setTool('select');
}

/** Alt y botón derecho cambian el tamaño del pincel sin soltar el ratón. */
export function startSizing(event: PointerEvent, position: Point2D) {
  const { size } = paint.get();
  canvas.set({ sizing: position });
  begin({
    name: 'brushSize',
    move: (e) => setBrushSize(size + e.clientX - event.clientX),
    cancel: () => setBrushSize(size),
  });
}
export function startSplit(rect: DOMRect) {
  begin({
    name: 'compare',
    move: (e) =>
      canvas.set({
        split: Math.min(92, Math.max(8, ((e.clientX - rect.left) / rect.width) * 100)),
      }),
  });
}

/* --------------------------------------------------------------- Colores --- */

function pickBrushColor({ x, y }: Point2D) {
  paint.set({ picking: false });
  samplePoint(committedNodes(), x, y).then(
    (color) => {
      setFront(color);
      rememberColor(color);
    },
    () => canvas.set({ notice: 'Elige un píxel visible.' })
  );
}
function pickFill(item: Layer | undefined, point: Point2D) {
  setTool('select');
  if (!item) return;
  const { node } = item;
  if (!selectedIds().length) return select(node.id);
  if (node.type === 'image' || node.content?.inkUrl) {
    samplePoint(committedNodes(), point.x, point.y).then(
      (fill) => updateSelection({ fill, fillType: 'solid', fillAlpha: 100 }),
      () => toast('Elige un píxel visible.')
    );
    return;
  }
  if ((node.type === 'brush' || node.type === 'vector') && !node.fillAlpha)
    return updateSelection({ fill: node.strokeColor, fillType: 'solid', fillAlpha: 100 });
  const { fill, fillType, fillAlpha, gradientEndColor, gradientAngle } = node;
  updateSelection({ fill, fillType, fillAlpha, gradientEndColor, gradientAngle });
}

/* ------------------------------------------------------------- Reparto --- */

export const layerAt = (target: EventTarget | null) => {
  const id = (target as Element | null)?.closest?.('[data-layer]')?.getAttribute('data-layer');
  return id ? scene(committedNodes()).get(id) : undefined;
};
/** La captura original, bloqueada al fondo, se comporta como el propio lienzo. */
function isReference(item: Layer) {
  const doc = activeDocument();
  return !!doc?.source && item.node.id === doc.nodes[0]?.id && item.node.locked;
}

/** Decide qué gesto empieza al pulsar con el botón izquierdo. */
export function press(event: PointerEvent) {
  const { tool, preview: live } = ui.get();
  if (live) return;
  const item = layerAt(event.target);
  const point = toCanvas(event.clientX, event.clientY);
  if (paint.get().picking) return pickBrushColor(point);
  if (ui.get().compare) return;
  if (tool === 'extract') return startRegion(event);
  if (tool === 'eraser') return startErasing(event);
  if (tool === 'vector') return addVectorPoint(event);
  if (tool === 'brush') return startStroke(event);
  if (tool === 'matchColor') return pickMatch(item?.node.id);
  if (tool === 'pipette') return pickFill(item, point);
  if (drawsShape(tool)) return startShape(event);
  if (tool !== 'select') return;
  if (!item || event.altKey || isReference(item)) return startSelecting(event);
  startOnLayer(event, item);
}
/** Contorno de la capa que se elegiría al pulsar. */
export function hoverAt(event: PointerEvent) {
  if (current) return;
  const { tool, preview: live, compare } = ui.get();
  const item = tool === 'select' && !live && !compare ? layerAt(event.target) : undefined;
  canvas.set({ hover: item && !isReference(item) ? targetOf(item, event).id : null });
}
export function doublePress(event: MouseEvent) {
  if (ui.get().tool !== 'select' || ui.get().preview || ui.get().compare) return;
  // El lienzo se queda el puntero durante el clic: hay que mirar qué hay debajo.
  const item = layerAt(document.elementFromPoint(event.clientX, event.clientY));
  if (!item || isReference(item)) return;
  const { id } = item.node;
  // Dentro de un grupo, el doble clic entra a la capa que hay debajo.
  if (!selectedIds().includes(id)) return select(id);
  if (!item.locked && canEditText(item.node)) canvas.set({ editing: id });
}
export const canEditText = (node: CanvasNode) =>
  !['image', 'vector', 'brush', 'group'].includes(node.type) && !node.children?.length;

/* --------------------------------------------------------- Recortar zona --- */

let working = false;
export async function extractRegion(copy: boolean) {
  const { region, ellipse, repair } = canvas.get();
  if (!region || working) return;
  working = true;
  canvas.set({ notice: 'Extrayendo…' });
  const nodes = committedNodes();
  try {
    const { front } = paint.get();
    const result = await extractArea(nodes, region, ellipse, copy ? 'copy' : repair, front.hex);
    if (nodes !== committedNodes()) throw new Error('El lienzo cambió. Repite el recorte.');
    const piece = result.at(-1)!.id;
    commit(result, { ids: [piece] });
    if (!copy && repair === 'color') rememberColor();
    if (!copy && repair === 'brush') {
      paint.set({ under: piece, inDesign: true });
      setTool('brush');
    } else setTool('select');
    canvas.set({ region: null, notice: '' });
  } catch (error) {
    canvas.set({
      notice: error instanceof Error ? error.message : 'No se pudo extraer la zona.',
    });
  } finally {
    working = false;
  }
}

/** Suelta lo que haya elegido la herramienta en uso. */
export function deselect() {
  if (current && canvas.get().gesture === 'marquee') cancelGesture();
  canvas.set({ region: null, notice: '' });
  paint.set({ picking: false });
  if (ui.get().tool === 'matchColor') pickMatch();
  selectAll([]);
}
