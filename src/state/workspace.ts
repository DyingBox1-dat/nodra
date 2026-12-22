import type {
  AlignmentAction,
  CanvasNode,
  CapturedScreenshot,
  Point2D,
  ProjectDocument,
  ProjectSummary,
} from '../types/editor';
import {
  alignNodes,
  copyLayers,
  deleteNodesFromTree,
  groupNodes,
  insertCopies,
  moveNodeInTree,
  needsUniformScale,
  resizeNode,
  scene,
  selectionBox,
  stackNodes,
  transform,
  translate,
  ungroup,
  updateMultipleNodesInTree,
  updateNodeInTree,
  type Insertion,
} from '../core/geometry';
import { patchLayer, sameValue, selectionOf } from '../core/layers';
import { createNode, NO_SHADOW, padding, radius } from '../core/node';
import { createStore, useStore } from './store';
import { ui } from './ui';

/* --------------------------------------------------------------- Estado --- */

const CONTENT = [
  'nodes',
  'captures',
  'name',
  'background',
  'artboardWidth',
  'artboardHeight',
] as const;
type Snapshot = Pick<ProjectDocument, (typeof CONTENT)[number] | 'selectedIds'>;
interface History {
  past: Snapshot[];
  future: Snapshot[];
  /** Último cambio, para juntar los seguidos del mismo tipo en un solo paso. */
  merge?: string;
  at?: number;
}
interface Workspace {
  ready: boolean;
  /** Se está viendo Inicio en lugar de un proyecto. */
  home: boolean;
  documents: ProjectDocument[];
  activeId: string;
  history: Record<string, History>;
  /** Capas durante un gesto. Se convierten en un cambio al soltar. */
  draft: CanvasNode[] | null;
  /** Lo último que se guardó de cada documento abierto. */
  saved: Record<string, ProjectDocument>;
  saving: boolean;
  failure: string;
  recents: ProjectSummary[];
  clipboard: ReturnType<typeof copyLayers>;
}
const HISTORY_LIMIT = 100;
const MERGE_TIME = 900;
const NO_NODES: CanvasNode[] = [];
const NO_IDS: string[] = [];

export const workspace = createStore<Workspace>({
  ready: false,
  home: true,
  documents: [],
  activeId: '',
  history: {},
  draft: null,
  saved: {},
  saving: false,
  failure: '',
  recents: [],
  clipboard: [],
});
export const useWorkspace = <S>(select: (state: Workspace) => S, equal?: (a: S, b: S) => boolean) =>
  useStore(workspace, select, equal);

export const activeDocument = (state = workspace.get()) =>
  state.documents.find((doc) => doc.id === state.activeId) ?? null;
export const committedNodes = (state = workspace.get()) => activeDocument(state)?.nodes ?? NO_NODES;
/** Las capas como se ven ahora, también a mitad de un arrastre. */
export const liveNodes = (state = workspace.get()) => state.draft ?? committedNodes(state);
export const selectedIds = (state = workspace.get()) =>
  activeDocument(state)?.selectedIds ?? NO_IDS;
export const committedSelection = (state = workspace.get()) =>
  selectionOf(committedNodes(state), selectedIds(state));
export const liveSelection = (state = workspace.get()) =>
  selectionOf(liveNodes(state), selectedIds(state));

export const useDocument = () => useWorkspace(activeDocument);
export const useNodes = () => useWorkspace(committedNodes);
export const useSelection = () => useWorkspace(committedSelection);

export function isDirty(doc: ProjectDocument, state = workspace.get()) {
  const saved = state.saved[doc.id];
  return !saved || CONTENT.some((key) => saved[key] !== doc[key]);
}

/* -------------------------------------------------- Cambios e historial --- */

const snapshot = (doc: ProjectDocument) =>
  Object.fromEntries(
    [...CONTENT, 'selectedIds'].map((key) => [key, doc[key as 'nodes']])
  ) as unknown as Snapshot;

interface EditOptions {
  /** Falso para lo que no se deshace, como la selección. */
  record?: boolean;
  /** Los cambios seguidos con el mismo nombre se deshacen de una vez. */
  merge?: string;
}
export function edit(
  change: (doc: ProjectDocument) => ProjectDocument,
  { record = true, merge }: EditOptions = {}
) {
  workspace.set((state) => {
    const doc = activeDocument(state);
    if (!doc) return {};
    const next = change(doc);
    if (next === doc) return {};
    const documents = state.documents.map((d) => (d === doc ? next : d));
    if (!record) return { documents };
    const last = state.history[doc.id];
    const now = Date.now();
    const joined =
      !!merge && last?.merge === merge && now - (last.at ?? 0) < MERGE_TIME && !last.future.length;
    const past = last?.past ?? [];
    return {
      documents,
      history: {
        ...state.history,
        [doc.id]: {
          past: joined ? past : [...past.slice(1 - HISTORY_LIMIT), snapshot(doc)],
          future: [],
          merge,
          at: now,
        },
      },
    };
  });
}

function travel(back: boolean) {
  workspace.set((state) => {
    const doc = activeDocument(state);
    const history = doc && state.history[doc.id];
    const next = (back ? history?.past : history?.future)?.at(-1);
    if (!doc || !history || !next) return { draft: null };
    const { past, future } = history;
    const now = snapshot(doc);
    return {
      draft: null,
      documents: state.documents.map((d) => (d === doc ? { ...d, ...next } : d)),
      history: {
        ...state.history,
        [doc.id]: back
          ? { past: past.slice(0, -1), future: [...future, now] }
          : { past: [...past, now], future: future.slice(0, -1) },
      },
    };
  });
}
export const undo = () => travel(true);
export const redo = () => travel(false);

/** Cambia las capas y, si hace falta, cuáles quedan seleccionadas. */
export function commit(
  next: CanvasNode[] | ((nodes: CanvasNode[]) => CanvasNode[]),
  { ids, ...options }: EditOptions & { ids?: string[] } = {}
) {
  edit((doc) => {
    const nodes = typeof next === 'function' ? next(doc.nodes) : next;
    if (nodes === doc.nodes || sameValue(nodes, doc.nodes)) return doc;
    const map = scene(nodes);
    const kept = (ids ?? doc.selectedIds).filter((id) => map.has(id));
    const same = !ids && kept.length === doc.selectedIds.length;
    return { ...doc, nodes, selectedIds: same ? doc.selectedIds : kept };
  }, options);
}
/** Muestra un gesto sin guardarlo. Con `null` se descarta. */
export const preview = (nodes: CanvasNode[] | null) => workspace.set({ draft: nodes });
export function finishGesture(nodes: CanvasNode[], ids?: string[]) {
  workspace.set({ draft: null });
  commit(nodes, { ids });
}

/* ------------------------------------------------------------ Selección --- */

export function selectAll(ids: string[]) {
  edit(
    (doc) => {
      const map = scene(doc.nodes);
      const next = [...new Set(ids)].filter((id) => map.has(id));
      return sameValue(next, doc.selectedIds) ? doc : { ...doc, selectedIds: next };
    },
    { record: false }
  );
}
export function select(id: string | null, additive = false) {
  const current = selectedIds();
  if (!id) selectAll([]);
  else if (!additive) selectAll([id]);
  else selectAll(current.includes(id) ? current.filter((s) => s !== id) : [...current, id]);
}

/* --------------------------------------------------------------- Edición --- */

const GEOMETRY = ['x', 'y', 'width', 'height', 'rotation'] as const;

/** Aplica un cambio del inspector a todo lo seleccionado que no esté bloqueado. */
export function updateSelection(patch: Partial<CanvasNode>) {
  const nodes = committedNodes();
  const { items, primary } = committedSelection();
  if (!primary || ui.get().preview) return;
  const editable = items.filter(
    (item) => !item.locked || (patch.locked !== undefined && !item.parent?.locked)
  );
  if (!editable.length) return;
  const merge = 'inspector:' + Object.keys(patch).join();
  if (!GEOMETRY.some((key) => key in patch)) {
    const ids = new Set(editable.map((item) => item.node.id));
    commit(
      updateMultipleNodesInTree(nodes, ids, (node) => patchLayer(node, patch, primary)),
      { merge }
    );
    return;
  }
  if (editable.length !== items.length) return;
  const from = items.length > 1 ? selectionBox(items) : primary;
  const to = { ...from, ...patch };
  if ((from.width !== to.width || from.height !== to.height) && needsUniformScale(items)) {
    if (patch.width !== undefined) to.height = (from.height * to.width) / from.width;
    else to.width = (from.width * to.height) / from.height;
  }
  if (items.length > 1) commit(transform(nodes, items, from, to), { merge });
  else
    commit(
      updateNodeInTree(nodes, primary.id, (node) => ({
        ...resizeNode(node, to.width, to.height),
        ...patch,
        width: to.width,
        height: to.height,
      })),
      { merge }
    );
}

/** Cambia una capa concreta. Bloquear y ocultar funcionan también si está bloqueada. */
export function updateNode(id: string, patch: Partial<CanvasNode>, merge?: string) {
  const item = scene(committedNodes()).get(id);
  if (!item || item.parent?.locked) return;
  if (item.locked && patch.locked === undefined && patch.visible === undefined) return;
  commit((nodes) => updateNodeInTree(nodes, id, (node) => patchLayer(node, patch, node)), {
    merge,
  });
}

export const addNode = (node: CanvasNode) =>
  commit((nodes) => [...nodes, node], { ids: [node.id] });

export function deleteSelection() {
  const ids = committedSelection().items.filter((i) => !i.locked);
  if (ids.length) commit((nodes) => deleteNodesFromTree(nodes, new Set(ids.map((i) => i.node.id))));
}

function paste(copies: ReturnType<typeof copyLayers>) {
  if (!copies.length) return;
  const { nodes, ids } = insertCopies(committedNodes(), copies);
  commit(nodes, { ids });
}
export const duplicateSelection = () =>
  paste(copyLayers(committedSelection().items.filter((i) => !i.locked)));
export const copySelection = () => {
  const { items } = committedSelection();
  if (items.length) workspace.set({ clipboard: copyLayers(items) });
};
export const pasteLayers = () => paste(workspace.get().clipboard);

export function groupSelection() {
  const { items } = committedSelection();
  if (items.length < 2 || items.some((i) => i.locked)) return;
  const group = createNode('group', { name: `Grupo (${items.length})` });
  commit((nodes) => groupNodes(nodes, items, group), { ids: [group.id] });
}
export function ungroupSelection() {
  const { items } = committedSelection();
  const [item] = items;
  if (items.length !== 1 || item.locked || !item.node.children?.length) return;
  commit((nodes) => ungroup(nodes, item), { ids: item.node.children.map((n) => n.id) });
}
export function moveLayer(id: string, target: string | null, position: Insertion) {
  const current = selectedIds();
  const ids = current.includes(id) ? current : [id];
  commit((nodes) => moveNodeInTree(nodes, ids, target, position), { ids });
}
export function alignSelection(action: AlignmentAction) {
  const doc = activeDocument();
  if (!doc) return;
  const { artboardWidth, artboardHeight } = doc;
  commit((nodes) => alignNodes(nodes, doc.selectedIds, action, artboardWidth, artboardHeight));
}
export const nudgeSelection = (delta: Point2D) =>
  commit((nodes) => translate(nodes, committedSelection().items, delta), { merge: 'flechas' });
export const bringToFront = () => commit((nodes) => stackNodes(nodes, selectedIds(), true));
export const sendToBack = () => commit((nodes) => stackNodes(nodes, selectedIds(), false));
export function toggleLock() {
  const { items } = committedSelection();
  updateSelection({ locked: !items.every((i) => i.node.locked) });
}

/* ------------------------------------------------------------- Proyecto --- */

export const renameProject = (name: string) =>
  edit((doc) => (name === doc.name ? doc : { ...doc, name }), { merge: 'nombre' });
export const setBoard = (
  board: Partial<Pick<ProjectDocument, 'background' | 'artboardWidth' | 'artboardHeight'>>
) =>
  edit(
    (doc) =>
      Object.entries(board).every(([key, value]) => doc[key as 'background'] === value)
        ? doc
        : { ...doc, ...board },
    { merge: 'lienzo:' + Object.keys(board).join() }
  );

const withCapture = (doc: ProjectDocument, capture: CapturedScreenshot) =>
  doc.captures.some((c) => c.id === capture.id)
    ? doc
    : { ...doc, captures: [capture, ...doc.captures] };
export const addCapture = (capture: CapturedScreenshot) => edit((doc) => withCapture(doc, capture));

export const removeCapture = (id: string) =>
  edit((doc) =>
    id === doc.source?.captureId
      ? doc
      : { ...doc, captures: doc.captures.filter((c) => c.id !== id) }
  );

/** Coloca una captura como imagen, a un tamaño que quepa en el lienzo. */
export function placeCapture(capture: CapturedScreenshot) {
  edit((doc) => {
    const { naturalWidth, naturalHeight } = capture;
    const scale = Math.min(
      1,
      (doc.artboardWidth * 0.8) / naturalWidth,
      (doc.artboardHeight * 0.8) / naturalHeight
    );
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));
    const node = createNode('image', {
      name: capture.name,
      x: Math.round((doc.artboardWidth - width) / 2),
      y: Math.round((doc.artboardHeight - height) / 2),
      width,
      height,
      aspectLocked: true,
      borderRadius: radius(0),
      padding: padding(),
      shadow: NO_SHADOW,
      naturalWidth,
      naturalHeight,
      extractedPalette: capture.palette,
      content: { imageUrl: capture.dataUrl },
    });
    return {
      ...withCapture(doc, capture),
      nodes: [...doc.nodes, node],
      selectedIds: [node.id],
    };
  });
}

/* ------------------------------------------------------------- Pestañas --- */

export function openDocument(doc: ProjectDocument, { saved = false } = {}) {
  workspace.set((state) => ({
    home: false,
    draft: null,
    activeId: doc.id,
    ...(!state.documents.some((d) => d.id === doc.id) && {
      documents: [...state.documents, doc],
      ...(saved && { saved: { ...state.saved, [doc.id]: doc } }),
    }),
  }));
}
export const activate = (id: string) => workspace.set({ activeId: id, home: false, draft: null });
export const showHome = () => workspace.set({ home: true, draft: null });

const without = <T>(record: Record<string, T>, id: string) =>
  Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));

/** Quita la pestaña sin preguntar. Quien llama ya ha decidido qué hacer con los cambios. */
export function removeDocument(id: string) {
  workspace.set((state) => {
    const index = state.documents.findIndex((d) => d.id === id);
    if (index < 0) return {};
    const documents = state.documents.filter((d) => d.id !== id);
    const next = documents[Math.min(index, documents.length - 1)];
    return {
      documents,
      draft: null,
      history: without(state.history, id),
      saved: without(state.saved, id),
      ...(state.activeId === id && { activeId: next?.id ?? '' }),
      ...(!documents.length && { home: true }),
    };
  });
}
/** Separa una pestaña de su proyecto guardado: sigue igual, pero es otro proyecto. */
export function splitDocument(doc: ProjectDocument, name: string) {
  const copy = { ...doc, id: crypto.randomUUID(), name };
  workspace.set((state) => ({
    documents: state.documents.map((d) => (d.id === doc.id ? copy : d)),
    history: {
      ...without(state.history, doc.id),
      ...(state.history[doc.id] && { [copy.id]: state.history[doc.id] }),
    },
    saved: without(state.saved, doc.id),
    ...(state.activeId === doc.id && { activeId: copy.id }),
  }));
  return copy;
}
export const setFailure = (failure: string) => workspace.set({ failure });
