import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_DOCUMENT,
  SAMPLE_PENDING_DIFFS,
  SAMPLE_PROJECT_FILES,
} from '../data/sampleProject';
import { desktop, openFile, writeFile } from '../services/files';
import {
  recoveryDrafts,
  deleteProjectFromDB,
  restoreWorkspace,
  saveWorkspace,
} from '../services/storageService';
import { ACCENT_PRESETS } from '../tokens/designTokens';
import type {
  AccentColorId,
  AlignmentAction,
  CanvasNode,
  CapturedScreenshot,
  InspectorTab,
  LeftPanelTab,
  PendingCodeDiff,
  Point2D,
  ProjectDocument,
  ProjectFileNode,
  ThemeMode,
  ToolId,
  WorkspaceMode,
  WorkspacePreset,
} from '../types/editor';
import { buildProjectSvg } from '../utils/exporters';
import {
  alignNodes,
  needsUniformScale,
  roots,
  scene,
  selectionBox,
  translate,
  transform,
  resizeNode,
  groupNodes,
  ungroup,
  stackNodes,
  copyLayers,
  insertCopies,
  deleteNodesFromTree,
  type Insertion,
  moveNodeInTree,
  updateMultipleNodesInTree,
  updateNodeInTree,
} from '../utils/geometry';

type Snapshot = Pick<ProjectDocument, 'nodes' | 'selectedIds' | 'name' | 'captures'>;
interface HistoryBuckets {
  past: Snapshot[];
  future: Snapshot[];
}
const snapshot = ({ nodes, selectedIds, name, captures }: ProjectDocument): Snapshot => ({
  nodes,
  selectedIds,
  name,
  captures,
});

// Comparar solo las ramas editadas, sin serializar las imágenes en cada gesto.
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const left = a as Record<string, unknown>,
    right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((k) => Object.hasOwn(right, k) && sameValue(left[k], right[k]))
  );
}

function patchLayer(node: CanvasNode, patch: Partial<CanvasNode>, primary: CanvasNode) {
  const next = { ...node, ...patch };
  for (const key of [
    'padding',
    'shadow',
    'typography',
    'content',
    'borderRadius',
    'crop',
  ] as const) {
    if (!patch[key]) continue;
    const source = primary[key] as Record<string, unknown> | undefined;
    const changes = Object.entries(patch[key]!).filter(
      ([k, v]) => v !== source?.[k] || (key === 'borderRadius' && primary.radiusLinked)
    );
    Object.assign(next, { [key]: { ...node[key], ...Object.fromEntries(changes) } });
  }
  if (
    node.content?.inkUrl &&
    patch.content &&
    (patch.content.value !== node.content.value || patch.content.title !== node.content.title)
  ) {
    delete next.content?.inkUrl;
  }
  if (patch.fillType === 'gradient' && !node.fillAlpha && patch.fillAlpha === undefined)
    next.fillAlpha = 100;
  if (
    patch.fill &&
    patch.fill !== 'transparent' &&
    !node.fillAlpha &&
    patch.fillAlpha === undefined
  )
    next.fillAlpha = 100;
  if (patch.strokeWidth && node.strokeColor === 'transparent' && !patch.strokeColor)
    next.strokeColor = '#8B5CF6';
  if (patch.strokeColor && patch.strokeColor !== 'transparent' && !node.strokeWidth)
    next.strokeWidth = 1;
  if (patch.locked === false) next.referenceLocked = false;
  if (patch.radiusLinked)
    next.borderRadius = {
      tl: node.borderRadius.tl,
      tr: node.borderRadius.tl,
      bl: node.borderRadius.tl,
      br: node.borderRadius.tl,
    };
  if (
    next.children?.length &&
    (patch.layoutDirection || patch.padding || patch.gap !== undefined)
  ) {
    const row = next.layoutDirection === 'row';
    let cursor = row ? next.padding.left : next.padding.top;
    next.children = next.children.map((child) => {
      const result = child.locked
        ? child
        : { ...child, x: row ? cursor : next.padding.left, y: row ? next.padding.top : cursor };
      cursor += (row ? child.width : child.height) + next.gap;
      return result;
    });
  }
  return next;
}

export function useEditorState() {
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [accentId, setAccentId] = useState<AccentColorId>('violet');
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('lienzo');
  const [workspacePreset, setWorkspacePreset] = useState<WorkspacePreset>('completo');
  const [activeTool, setActiveTool] = useState<ToolId>('select');

  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [leftPanelWidth, setLeftPanelWidth] = useState(264);
  const [rightPanelWidth, setRightPanelWidth] = useState(296);
  const [leftTab, setLeftTab] = useState<LeftPanelTab>('capas');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('diseno');

  const [distractionFree, setDistractionFree] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [showRulers, setShowRulers] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);

  const [{ documents, historyByDoc }, setWorkspace] = useState({
    documents: [INITIAL_DOCUMENT],
    historyByDoc: {} as Record<string, HistoryBuckets>,
  });
  const setDocuments = useCallback(
    (next: ProjectDocument[] | ((docs: ProjectDocument[]) => ProjectDocument[])) => {
      setWorkspace((state) => ({
        ...state,
        documents: typeof next === 'function' ? next(state.documents) : next,
      }));
    },
    []
  );
  const [recentProjects, setRecentProjects] = useState<ProjectDocument[]>([INITIAL_DOCUMENT]);
  const [activeDocId, setActiveDocId] = useState<string>(INITIAL_DOCUMENT.id);
  const [showWelcome, setShowWelcome] = useState(false);

  const [draft, setDraft] = useState<{ id: string; nodes: CanvasNode[] } | null>(null);
  useEffect(() => {
    setDraft(null);
  }, [activeDocId]);
  const [clipboardNodes, setClipboardNodes] = useState<ReturnType<typeof copyLayers>>([]);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const [failure, setFailure] = useState('');
  const [recovery, setRecovery] = useState(() => localStorage.getItem('nodra-recovery') === 'on');

  // Inspección de proyecto y diffs
  const [projectFiles, setProjectFiles] = useState<ProjectFileNode[]>(SAMPLE_PROJECT_FILES);
  const [selectedFilePath, setSelectedFilePath] = useState<string>(
    'src/components/TaskEditModal.tsx'
  );
  const [pendingDiffs, setPendingDiffs] = useState<PendingCodeDiff[]>(SAMPLE_PENDING_DIFFS);
  const [repoName, setRepoName] = useState<string>('nodra-demo (Muestra)');

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? documents[0] ?? null,
    [documents, activeDocId]
  );

  const nodes = draft?.id === activeDocId ? draft.nodes : (activeDoc?.nodes ?? []);
  const selectedIds = activeDoc?.selectedIds ?? [];
  // Conservar todo el rango en el árbol, pero transformar cada rama una sola vez.
  const selected = useMemo(() => roots(scene(nodes), selectedIds), [nodes, selectedIds]);
  const selectedNode =
    (selected.find((i) => i.node.id === selectedIds[0]) ?? selected[0])?.node ?? null;
  const primarySelectedId = selectedNode?.id ?? null;
  const inspectorNode =
    selectedNode && selected.length > 1
      ? { ...selectedNode, ...selectionBox(selected) }
      : selectedNode;
  const docHistory = historyByDoc[activeDoc?.id ?? ''] ?? { past: [], future: [] };

  // Aplicar variables CSS del tema y color de acento
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const preset = ACCENT_PRESETS.find((a) => a.id === accentId) ?? ACCENT_PRESETS[0];
    root.style.setProperty('--accent', theme === 'dark' ? preset.dark : preset.light);
    root.style.setProperty('--accent-soft', preset.darkSoft);
    root.style.setProperty('--accent-muted', preset.muted);
  }, [theme, accentId]);

  // Recuperación de sesión desde IndexedDB al iniciar
  const hydratedRef = useRef(false);
  const [ready, setReady] = useState(false);

  const stored = useRef(new Map([[INITIAL_DOCUMENT.id, INITIAL_DOCUMENT]]));
  const recovered = useRef<ProjectDocument[]>([]);
  function dirty(doc: ProjectDocument) {
    const base = stored.current.get(doc.id);
    return (
      !base || base.nodes !== doc.nodes || base.captures !== doc.captures || base.name !== doc.name
    );
  }
  const dirtyIds = new Set(documents.filter(dirty).map((d) => d.id));
  const saveStatus: 'saved' | 'dirty' | 'saving' | 'error' = saving
    ? 'saving'
    : failure
      ? 'error'
      : activeDoc && dirty(activeDoc)
        ? 'dirty'
        : 'saved';
  const live = useRef(documents);
  live.current = documents;
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;

    (async () => {
      const { projects: storedProjects, session } = await restoreWorkspace();
      if (session) {
        try {
          const last = JSON.parse(localStorage.getItem('nodra-tabs') ?? 'null');
          if (
            Array.isArray(last?.tabs) &&
            last.tabs.every((id: unknown) => typeof id === 'string')
          ) {
            session.openTabIds = last.tabs;
            session.activeTabId = last.active;
          }
        } catch {
          /* Mantener la sesión de IndexedDB. */
        }
      }
      for (const doc of storedProjects) stored.current.set(doc.id, doc);
      if (session) {
        setTheme(session.theme);
        setAccentId(session.accentId);
      }
      if (session && !storedProjects.length) {
        setRecentProjects([]);
        setDocuments([]);
        setShowWelcome(true);
        setActiveDocId('');
      }
      if (storedProjects.length > 0) {
        setRecentProjects(storedProjects);
        setDocuments([storedProjects[0]]);
        setActiveDocId(storedProjects[0].id);
        if (session) {
          const restoredTabs = session.openTabIds
            .map((id) => storedProjects.find((p) => p.id === id))
            .filter((p): p is ProjectDocument => Boolean(p));

          if (restoredTabs.length > 0) {
            setDocuments(restoredTabs);
            setActiveDocId(
              session.activeTabId && restoredTabs.some((t) => t.id === session.activeTabId)
                ? session.activeTabId
                : restoredTabs[0].id
            );
          }
          if (!session.openTabIds.length) {
            setDocuments([]);
            setShowWelcome(true);
          }
        }
      }
      const drafts = await recoveryDrafts().catch(() => []);
      if (drafts.length) {
        if (
          window.confirm(
            'Hay una copia de recuperación pendiente. ¿Abrirla junto a los proyectos guardados?'
          )
        ) {
          const copies = drafts.map((d) => ({
            ...d,
            id: crypto.randomUUID(),
            name: d.name.replace(/ · Recuperado$/, '') + ' · Recuperado',
          }));
          setDocuments((prev) => [...prev, ...copies]);
          setShowWelcome(false);
          setActiveDocId(copies[0].id);
          recovered.current = copies;
        } else void recoveryDrafts([]).catch(() => {});
      }
      setReady(true);
    })();
  }, []);

  const tabs = JSON.stringify(documents.map((d) => d.id));
  const session = useMemo(
    () => ({
      id: 'current' as const,
      openTabIds: JSON.parse(tabs) as string[],
      activeTabId: activeDocId || null,
      theme,
      accentId,
      updatedAt: Date.now(),
    }),
    [tabs, activeDocId, theme, accentId]
  );
  // Registrar solo los identificadores antes de que una recarga inmediata
  // pueda interrumpir la transacción asíncrona de la sesión.
  useLayoutEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(
        'nodra-tabs',
        JSON.stringify({ tabs: session.openTabIds, active: session.activeTabId })
      );
    } catch {
      /* IndexedDB conserva la sesión cuando el navegador limita localStorage. */
    }
    void saveWorkspace([], session);
  }, [ready, session]);

  async function checkpoint(list: ProjectDocument[]) {
    recovered.current = list;
    try {
      await recoveryDrafts(list);
    } catch {
      setFailure('No se pudo actualizar la recuperación local.');
    }
  }
  function forget(id: string) {
    if (recovered.current.some((doc) => doc.id === id))
      void checkpoint(recovered.current.filter((d) => d.id !== id));
  }
  useEffect(() => {
    if (!ready) return;
    const discard = () => {
      if (recovered.current.length) void checkpoint([]);
    };
    window.addEventListener('nodra-discard', discard);
    return () => window.removeEventListener('nodra-discard', discard);
  }, [ready]);
  useEffect(() => {
    if (!ready || !recovery) return;
    const timer = setInterval(() => {
      const docs = live.current.filter(dirty);
      if (docs.length || recovered.current.length) void checkpoint(docs);
    }, 120000);
    return () => clearInterval(timer);
  }, [ready, recovery]);
  function toggleRecovery() {
    localStorage.setItem('nodra-recovery', recovery ? 'off' : 'on');
    if (recovery) void checkpoint([]);
    setRecovery(!recovery);
  }
  useEffect(() => {
    if (desktop || (!dirtyIds.size && !saving)) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirtyIds.size, saving]);

  async function save(as = false) {
    if (busy.current || !activeDoc) return;
    busy.current = true;
    setSaving(true);
    setFailure('');
    try {
      const doc = activeDoc;
      await writeFile(doc, as);
      const svg = buildProjectSvg(
        doc.nodes,
        doc.artboardWidth,
        doc.artboardHeight,
        theme === 'dark' ? '#17181C' : '#ECEFF2'
      );
      const copy = {
        ...doc,
        updatedAt: Date.now(),
        thumbnailDataUrl:
          svg.length < 500000 ? 'data:image/svg+xml;utf8,' + encodeURIComponent(svg) : undefined,
      };
      if (!(await saveWorkspace([copy], session)))
        throw Error('No se pudo guardar la copia local.');
      stored.current.set(doc.id, doc);
      setRecentProjects((prev) => [copy, ...prev.filter((p) => p.id !== doc.id)]);
      forget(doc.id);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        setFailure(error instanceof Error ? error.message : 'Error al guardar');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  async function open() {
    try {
      const doc = await openFile();
      if (!doc) return false;
      stored.current.set(doc.id, doc);
      openExistingDocument(doc);
      setRecentProjects((prev) => [doc, ...prev]);
      if (
        !(await saveWorkspace([doc], {
          ...session,
          openTabIds: [...session.openTabIds, doc.id],
          activeTabId: doc.id,
        }))
      )
        setFailure('No se pudo guardar la copia local.');
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        setFailure('No se pudo abrir el proyecto JSON.');
    }
    return true;
  }
  const patchActiveDoc = useCallback(
    (edit: (doc: ProjectDocument) => ProjectDocument, record = false) => {
      const updatedAt = Date.now();
      setWorkspace((state) => {
        const doc = state.documents.find((d) => d.id === activeDocId);
        if (!doc) return state;
        const next = edit(doc);
        if (doc === next) return state;
        let historyByDoc = state.historyByDoc;
        if (record) {
          const past = historyByDoc[doc.id]?.past ?? [];
          historyByDoc = {
            ...historyByDoc,
            [doc.id]: { past: [...past.slice(-39), snapshot(doc)], future: [] },
          };
        }
        return {
          historyByDoc,
          documents: state.documents.map((d) => (d === doc ? { ...next, updatedAt } : d)),
        };
      });
    },
    [activeDocId]
  );

  const commitNodes = useCallback(
    (
      next: CanvasNode[] | ((prev: CanvasNode[]) => CanvasNode[]),
      ids?: string[],
      record = true
    ) => {
      patchActiveDoc((doc) => {
        const nodes = typeof next === 'function' ? next(doc.nodes) : next;
        if (sameValue(nodes, doc.nodes)) return doc;
        const map = scene(nodes);
        return { ...doc, nodes, selectedIds: (ids ?? doc.selectedIds).filter((id) => map.has(id)) };
      }, record);
    },
    [patchActiveDoc]
  );
  const previewNodes = (next: CanvasNode[] | null, commit = false) => {
    setDraft(next && !commit ? { id: activeDocId, nodes: next } : null);
    if (commit && next) commitNodes(next);
  };
  const setSelectedIds = useCallback(
    (ids: string[]) => {
      patchActiveDoc((doc) => {
        const allowed = scene(doc.nodes);
        return { ...doc, selectedIds: [...new Set(ids)].filter((id) => allowed.has(id)) };
      });
    },
    [patchActiveDoc]
  );
  function selectNode(id: string | null, additive = false) {
    setSelectedIds(
      !id
        ? []
        : !additive
          ? [id]
          : selectedIds.includes(id)
            ? selectedIds.filter((s) => s !== id)
            : [...selectedIds, id]
    );
  }

  function updateSelectedNode(patch: Partial<CanvasNode>, record = true) {
    if (!selectedNode || !selected.length || previewMode) return;
    const editable = selected.filter(
      (i) => !i.locked || (patch.locked !== undefined && !i.parent?.locked)
    );
    if (!editable.length) return;
    if (['x', 'y', 'width', 'height', 'rotation'].some((k) => k in patch)) {
      if (editable.length !== selected.length) return;
      const from = selected.length > 1 ? selectionBox(selected) : selectedNode;
      const to = { ...from, ...patch };
      if (from.width !== to.width || from.height !== to.height) {
        if (needsUniformScale(selected)) {
          if (patch.width !== undefined) to.height = (from.height * to.width) / from.width;
          else to.width = (from.width * to.height) / from.height;
        }
      }
      if (selected.length > 1) commitNodes(transform(nodes, selected, from, to), undefined, record);
      else
        commitNodes(
          updateNodeInTree(nodes, selectedNode.id, (n) => ({
            ...resizeNode(n, to.width, to.height),
            ...patch,
            width: to.width,
            height: to.height,
          })),
          undefined,
          record
        );
      return;
    }
    const ids = new Set(editable.map((i) => i.node.id));
    commitNodes(
      updateMultipleNodesInTree(nodes, ids, (n) => patchLayer(n, patch, selectedNode)),
      undefined,
      record
    );
  }

  function updateNodeById(id: string, patch: Partial<CanvasNode>, record = true) {
    const item = scene(nodes).get(id);
    if (
      !item ||
      item.parent?.locked ||
      (item.locked && patch.locked === undefined && patch.visible === undefined)
    )
      return;
    commitNodes(
      (prev) => updateNodeInTree(prev, id, (n) => patchLayer(n, patch, n)),
      undefined,
      record
    );
  }
  const addCanvasNode = useCallback(
    (node: CanvasNode) => commitNodes((prev) => [...prev, node], [node.id]),
    [commitNodes]
  );
  function deleteSelectedNodes() {
    const ids = new Set(selected.filter((i) => !i.locked).map((i) => i.node.id));
    if (ids.size) commitNodes(deleteNodesFromTree(nodes, ids));
  }
  function paste(copies: ReturnType<typeof copyLayers>) {
    if (!copies.length) return;
    const result = insertCopies(nodes, copies);
    commitNodes(result.nodes, result.ids);
  }
  const duplicateSelection = () => paste(copyLayers(selected.filter((i) => !i.locked)));
  const copySelectionToClipboard = () => setClipboardNodes(copyLayers(selected));
  const pasteClipboardNodes = () => paste(clipboardNodes);

  function groupSelection() {
    const items = selected;
    if (items.length < 2 || items.some((i) => i.locked)) return;
    const groupNode: CanvasNode = {
      id: `group-${Date.now()}`,
      name: `Grupo (${items.length})`,
      type: 'group',
      componentType: 'Group',
      componentState: 'default',
      visible: true,
      locked: false,
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      rotation: 0,
      aspectLocked: false,
      layoutMode: 'none',
      layoutDirection: 'column',
      gap: 0,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      radiusLinked: true,
      borderRadius: { tl: 0, tr: 0, br: 0, bl: 0 },
      fill: 'transparent',
      fillType: 'solid',
      fillAlpha: 0,
      strokeColor: 'transparent',
      strokeWidth: 0,
      strokePosition: 'inside',
      opacity: 100,
      shadow: { x: 0, y: 0, blur: 0, spread: 0, color: 'transparent' },
      backdropBlur: 0,
      typography: {
        fontFamily: 'Geist Variable',
        fontWeight: '400',
        fontSize: 13,
        lineHeight: 1.4,
        letterSpacing: 0,
        textAlign: 'left',
      },
    };
    commitNodes(groupNodes(nodes, items, groupNode), [groupNode.id]);
  }
  function ungroupSelection() {
    const item = selected[0];
    if (selected.length !== 1 || item.locked || !item.node.children?.length) return;
    commitNodes(
      ungroup(nodes, item),
      item.node.children.map((n) => n.id)
    );
  }
  function reorderLayer(id: string, target: string | null, pos: Insertion) {
    const ids = selectedIds.includes(id) ? selectedIds : [id];
    commitNodes(moveNodeInTree(nodes, ids, target, pos), ids);
  }
  function alignSelection(action: AlignmentAction) {
    if (activeDoc)
      commitNodes(
        alignNodes(nodes, selectedIds, action, activeDoc.artboardWidth, activeDoc.artboardHeight)
      );
  }
  const nudgeSelection = (x: number, y: number) =>
    commitNodes(translate(nodes, selected, { x, y }));
  const bringToFront = () => commitNodes(stackNodes(nodes, selectedIds, true));
  const sendToBack = () => commitNodes(stackNodes(nodes, selectedIds, false));

  function travel(back: boolean) {
    setDraft(null);
    const updatedAt = Date.now();
    setWorkspace((state) => {
      const doc = state.documents.find((d) => d.id === activeDocId);
      const bucket = state.historyByDoc[activeDocId];
      const next = (back ? bucket?.past : bucket?.future)?.at(-1);
      if (!doc || !next) return state;
      const { past, future } = bucket;
      const history = back
        ? { past: past.slice(0, -1), future: [...future, snapshot(doc)] }
        : { past: [...past, snapshot(doc)], future: future.slice(0, -1) };
      return {
        documents: state.documents.map((d) => (d === doc ? { ...d, ...next, updatedAt } : d)),
        historyByDoc: { ...state.historyByDoc, [doc.id]: history },
      };
    });
  }
  const undo = () => travel(true);
  const redo = () => travel(false);

  const addCapture = useCallback(
    (capture: CapturedScreenshot, placeOnCanvas = false) => {
      const addToLibrary = (doc: ProjectDocument) =>
        doc.captures.some((c) => c.id === capture.id)
          ? doc
          : { ...doc, captures: [capture, ...doc.captures] };
      if (!placeOnCanvas) patchActiveDoc(addToLibrary, true);
      if (placeOnCanvas) {
        const aspect = capture.naturalWidth / Math.max(1, capture.naturalHeight);
        const targetW = Math.min(520, capture.naturalWidth || 440);
        const targetH = Math.round(targetW / Math.max(0.2, aspect));

        const imgNode: CanvasNode = {
          id: `img-${Date.now()}`,
          name: `Captura: ${capture.name}`,
          type: 'image',
          componentType: 'Image',
          componentState: 'default',
          visible: true,
          locked: false,
          x: 160,
          y: 110,
          width: targetW,
          height: targetH,
          rotation: 0,
          aspectLocked: true,
          layoutDirection: 'column',
          gap: 0,
          padding: { top: 0, right: 0, bottom: 0, left: 0 },
          radiusLinked: true,
          borderRadius: { tl: 8, tr: 8, br: 8, bl: 8 },
          fill: '#1A1B20',
          fillType: 'solid',
          fillAlpha: 100,
          strokeColor: '#8B5CF6',
          strokeWidth: 1,
          strokePosition: 'inside',
          opacity: 100,
          shadow: { x: 0, y: 12, blur: 28, spread: 0, color: 'rgba(0,0,0,0.35)' },
          backdropBlur: 0,
          typography: {
            fontFamily: 'Geist Variable',
            fontWeight: '400',
            fontSize: 13,
            lineHeight: 1.4,
            letterSpacing: 0,
            textAlign: 'left',
          },
          naturalWidth: capture.naturalWidth,
          naturalHeight: capture.naturalHeight,
          crop: { top: 0, right: 0, bottom: 0, left: 0 },
          extractedPalette: capture.palette,
          content: {
            imageUrl: capture.dataUrl,
            title: capture.name,
          },
        };
        patchActiveDoc(
          (doc) => ({
            ...addToLibrary(doc),
            nodes: [...doc.nodes, imgNode],
            selectedIds: [imgNode.id],
          }),
          true
        );
      }
    },
    [patchActiveDoc]
  );

  // Gestión de documentos y pestañas
  const createNewDocument = useCallback(
    (
      name: string,
      presetId: string,
      width: number,
      height: number,
      initialNodes?: CanvasNode[]
    ) => {
      const newDoc: ProjectDocument = {
        id: `doc-${Date.now()}`,
        name: name.trim() || 'Proyecto sin título',
        presetId,
        artboardWidth: width,
        artboardHeight: height,
        nodes: initialNodes ?? [
          {
            id: `frame-root-${Date.now()}`,
            name: 'Contenedor Base',
            type: 'frame',
            componentType: 'Frame',
            componentState: 'default',
            visible: true,
            locked: false,
            x: Math.max(40, Math.round((width - 440) / 2)),
            y: 80,
            width: Math.min(440, width - 40),
            height: Math.min(360, height - 120),
            rotation: 0,
            aspectLocked: false,
            layoutMode: 'flex',
            layoutDirection: 'column',
            gap: 12,
            padding: { top: 20, right: 20, bottom: 20, left: 20 },
            radiusLinked: true,
            borderRadius: { tl: 10, tr: 10, br: 10, bl: 10 },
            fill: '#1A1B20',
            fillType: 'solid',
            fillAlpha: 100,
            strokeColor: '#2E303A',
            strokeWidth: 1,
            strokePosition: 'inside',
            opacity: 100,
            shadow: { x: 0, y: 16, blur: 32, spread: 0, color: 'rgba(0,0,0,0.35)' },
            backdropBlur: 0,
            typography: {
              fontFamily: 'Geist Variable',
              fontWeight: '500',
              fontSize: 14,
              lineHeight: 1.4,
              letterSpacing: 0,
              textAlign: 'left',
            },
            children: [],
          },
        ],
        selectedIds: [],
        zoom: 1,
        pan: { x: 0, y: 0 },
        captures: [],
        updatedAt: Date.now(),
      };
      setDocuments((prev) => [...prev, newDoc]);
      setActiveDocId(newDoc.id);
      setShowWelcome(false);
    },
    []
  );

  const openExistingDocument = useCallback((doc: ProjectDocument) => {
    setDocuments((prev) => {
      if (prev.some((d) => d.id === doc.id)) return prev;
      return [...prev, doc];
    });
    setActiveDocId(doc.id);
    setShowWelcome(false);
  }, []);

  function closeDocumentTab(docId: string) {
    if (busy.current) return false;
    if (
      dirtyIds.has(docId) &&
      !window.confirm('Hay cambios sin guardar. ¿Descartarlos y cerrar esta pestaña?')
    )
      return false;
    forget(docId);
    setWorkspace((state) => {
      const historyByDoc = { ...state.historyByDoc };
      delete historyByDoc[docId];
      return { ...state, historyByDoc };
    });
    const next = documents.filter((d) => d.id !== docId);
    setDocuments(next);
    if (!next.length) setShowWelcome(true);
    if (activeDocId === docId) setActiveDocId(next.at(-1)?.id ?? '');
    return true;
  }
  async function deleteRecentProject(id: string) {
    if (documents.some((d) => d.id === id) && !closeDocumentTab(id)) return;
    if (!(await deleteProjectFromDB(id))) {
      setFailure('No se pudo eliminar el proyecto.');
      return;
    }
    stored.current.delete(id);
    setRecentProjects((prev) => prev.filter((p) => p.id !== id));
  }

  const applyWorkspacePreset = useCallback((preset: WorkspacePreset) => {
    setWorkspacePreset(preset);
    if (preset === 'completo') {
      setLeftPanelOpen(true);
      setRightPanelOpen(true);
    } else if (preset === 'lienzo') {
      setLeftPanelOpen(false);
      setRightPanelOpen(false);
    } else if (preset === 'inspector') {
      setLeftPanelOpen(false);
      setRightPanelOpen(true);
      setInspectorTab('codigo');
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleDiffDecision = useCallback((diffId: string, decision: 'accepted' | 'rejected') => {
    setPendingDiffs((prev) => prev.map((d) => (d.id === diffId ? { ...d, status: decision } : d)));
  }, []);

  return {
    theme,
    toggleTheme,
    accentId,
    setAccentId,
    workspaceMode,
    setWorkspaceMode,
    workspacePreset,
    applyWorkspacePreset,
    activeTool,
    setActiveTool,
    leftPanelOpen,
    setLeftPanelOpen,
    rightPanelOpen,
    setRightPanelOpen,
    leftPanelWidth,
    setLeftPanelWidth,
    rightPanelWidth,
    setRightPanelWidth,
    leftTab,
    setLeftTab,
    inspectorTab,
    setInspectorTab,
    distractionFree,
    setDistractionFree,
    previewMode,
    setPreviewMode,
    compareMode,
    setCompareMode,
    showGrid,
    setShowGrid,
    showGuides,
    setShowGuides,
    showRulers,
    setShowRulers,
    snapEnabled,
    setSnapEnabled,
    saveStatus,
    dirtyIds,
    save,
    open,
    failure,
    setFailure,
    recovery,
    toggleRecovery,
    documents,
    activeDoc,
    activeDocId,
    setActiveDocId,
    recentProjects,
    showWelcome,
    setShowWelcome,
    createNewDocument,
    openExistingDocument,
    closeDocumentTab,
    deleteRecentProject,
    projectName: activeDoc?.name ?? '',
    setProjectName: (name: string) =>
      patchActiveDoc((doc) => (name === doc.name ? doc : { ...doc, name }), true),
    zoom: activeDoc?.zoom ?? 1,
    pan: activeDoc?.pan ?? { x: 0, y: 0 },
    setView: (zoom: number, pan: Point2D) =>
      patchActiveDoc((doc) =>
        doc.viewInitialized && doc.zoom === zoom && doc.pan.x === pan.x && doc.pan.y === pan.y
          ? doc
          : { ...doc, zoom, pan, viewInitialized: true }
      ),
    nodes,
    selectedIds,
    setSelectedIds,
    selectedId: primarySelectedId,
    setSelectedId: (id: string | null) => selectNode(id, false),
    selectNode,
    selectedNode,
    updateSelectedNode,
    updateNodeById,
    previewNodes,
    commitNodes,
    ready,
    inspectorNode,
    addCanvasNode,
    deleteSelectedNodes,
    duplicateSelection,
    copySelectionToClipboard,
    pasteClipboardNodes,
    hasClipboardNodes: clipboardNodes.length > 0,
    groupSelection,
    ungroupSelection,
    reorderLayer,
    alignSelection,
    nudgeSelection,
    bringToFront,
    sendToBack,
    captures: activeDoc?.captures ?? [],
    addCapture,
    undo,
    redo,
    canUndo: docHistory.past.length > 0,
    canRedo: docHistory.future.length > 0,
    projectFiles,
    setProjectFiles,
    selectedFilePath,
    setSelectedFilePath,
    pendingDiffs,
    handleDiffDecision,
    repoName,
    setRepoName,
  };
}
