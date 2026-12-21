import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
  type Ref,
  type WheelEvent,
} from 'react';
import { Crosshair, Maximize2, Minus, Plus, RotateCw, Sparkles, Upload } from 'lucide-react';
import type {
  AlignmentAction,
  CanvasNode,
  Point2D,
  ThemeMode,
  ToolId,
  WorkspaceMode,
} from '../types/editor';
import {
  deleteNodesFromTree,
  needsUniformScale,
  add,
  bounds,
  center,
  findNodeById,
  marqueeIds,
  resizedBox,
  rotate,
  roots,
  scene,
  selectionBox,
  snap,
  sub,
  transform,
} from '../utils/geometry';
import { FloatingSelectionToolbar } from './ContextMenu';
import { extractArea, samplePoint, type Repair } from '../services/extract';
import type { Rect } from '../services/detection';
import { MatchColorBar, useMatchColor } from './MatchColor';
import { NodeRenderer } from './NodeRenderer';

import { brushPath } from '../utils/brush';
import { clamp, type PaintTools } from '../hooks/usePaint';

export interface CanvasActions {
  fit: () => void;
  actualSize: () => void;
  deselect: () => void;
  extractSelection: (copy: boolean) => boolean;
}
interface CanvasViewportProps {
  ref?: Ref<CanvasActions>;
  paintTools: PaintTools;
  nodes: CanvasNode[];
  selectedIds: string[];
  selectedNode: CanvasNode | null;
  artboardWidth: number;
  artboardHeight: number;
  onSelectNode: (id: string | null, additive?: boolean) => void;
  onSetSelectedIds: (ids: string[]) => void;
  onUpdateNode: (id: string, patch: Partial<CanvasNode>, record?: boolean) => void;
  onExtract: (nodes: CanvasNode[]) => void;
  onDraft: (nodes: CanvasNode[] | null, commit?: boolean) => void;
  onPatchSelection: (patch: Partial<CanvasNode>) => void;
  onAddNode: (node: CanvasNode) => void;
  viewInitialized?: boolean;
  onDuplicate: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  onAlign: (action: AlignmentAction) => void;
  onDeleteSelection: () => void;
  onContextMenu: (x: number, y: number, nodeId: string | null) => void;
  activeTool: ToolId;
  onSelectTool: (tool: ToolId) => void;
  workspaceMode: WorkspaceMode;
  previewMode: boolean;
  shortcutsBlocked: boolean;
  compareMode: boolean;
  showGrid: boolean;
  showGuides: boolean;
  showRulers: boolean;
  snapEnabled: boolean;
  zoom: number;
  pan: Point2D;
  onViewChange: (zoom: number, pan: Point2D) => void;
  theme: ThemeMode;
  onDropImageFile: (file: File) => void;
  onOpenCaptureModal: () => void;
  original?: { dataUrl: string };
  onReconstructFromCapture?: () => void;
}

type HandleDirection = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
const clampZoom = (value: number) => Math.min(4, Math.max(0.05, value));
const textEntry = 'input,textarea,select,[contenteditable]:not([contenteditable="false"])';

export function CanvasViewport({
  ref,
  paintTools,
  nodes,
  selectedIds,
  selectedNode,
  artboardWidth,
  artboardHeight,
  onSelectNode,
  onSetSelectedIds,
  onUpdateNode,
  onDraft,
  onExtract,
  onPatchSelection,
  onAddNode,
  viewInitialized,
  onDuplicate,
  onGroup,
  onUngroup,
  onAlign,
  onDeleteSelection,
  onContextMenu,
  activeTool,
  onSelectTool,
  workspaceMode,
  previewMode,
  shortcutsBlocked,
  compareMode,
  showGrid,
  showGuides,
  showRulers,
  snapEnabled,
  zoom,
  pan,
  onViewChange,
  theme,
  onDropImageFile,
  onOpenCaptureModal,
  original,
  onReconstructFromCapture,
}: CanvasViewportProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const spaceHeld = useRef(false);
  const [navigationKey, setNavigationKey] = useState<'pan' | 'zoom' | null>(null);
  const [navigationDrag, setNavigationDrag] = useState<'pan' | 'zoom' | null>(null);
  const navigationClick = useRef(false);
  const [compareSplit, setCompareSplit] = useState(50);
  const [isDraggingCompare, setIsDraggingCompare] = useState(false);
  const [dragFileOver, setDragFileOver] = useState(false);
  const [editingTextNodeId, setEditingTextNodeId] = useState<string | null>(null);
  const [smartSnapLines, setSmartSnapLines] = useState<{
    x?: number;
    y?: number;
  }>({});

  // Selección por rectángulo (Marquee)
  const [marquee, setMarquee] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  // Dibujo vectorial (Pluma) y Pincel libre
  const [vectorDraft, setVectorDraft] = useState<Point2D[]>([]);
  const [brushDraft, setBrushDraft] = useState<Point2D[] | null>(null);

  const layers = useMemo(() => scene(nodes), [nodes]);
  const extracting = activeTool === 'extract' && !previewMode && !compareMode;
  const [region, setRegion] = useState<Rect | null>(null);
  const [ellipse, setEllipse] = useState(false);
  const [repair, setRepair] = useState<Repair>('auto');
  const { paint, setPaint, pick, setPick, size, setSize, shape, spacing, opacity, remember } =
    paintTools;
  const [sizePreview, setSizePreview] = useState<Point2D | null>(null);
  const suppressMenu = useRef(false);
  const [retouch, setRetouch] = useState(false);
  const [under, setUnder] = useState('');
  const [warning, setWarning] = useState('');
  const working = useRef(false);
  const currentNodes = useRef(nodes);
  useEffect(() => {
    currentNodes.current = nodes;
    return () => {
      currentNodes.current = [];
    };
  }, [nodes]);
  useEffect(() => {
    if (!extracting) setRegion(null);
    if (activeTool !== 'brush') setUnder('');
    setPick(false);
    setWarning('');
  }, [extracting, activeTool]);
  async function extract(copy: boolean) {
    if (!region || working.current) return;
    working.current = true;
    setWarning('Extrayendo…');
    try {
      const result = await extractArea(nodes, region, ellipse, copy ? 'copy' : repair, paint);
      if (nodes !== currentNodes.current) throw Error('El lienzo cambió. Repite el recorte.');
      onExtract(result);
      if (!copy && repair === 'color') remember();
      if (!copy && repair === 'brush') {
        setUnder(result.at(-1)!.id);
        setRetouch(true);
        onSelectTool('brush');
      } else onSelectTool('select');
      setRegion(null);
      setWarning('');
    } catch (error) {
      setWarning(error instanceof Error ? error.message : 'No se pudo extraer la zona.');
    } finally {
      working.current = false;
    }
  }
  const matching = !previewMode && !compareMode && activeTool === 'matchColor';
  const colorTool = useMatchColor(matching, layers, onSetSelectedIds);
  const selection = roots(layers, selectedIds).filter((i) => i.visible);
  const box = selection.length ? selectionBox(selection) : null;
  const [creation, setCreation] = useState<CanvasNode | null>(null);
  const dragStateRef = useRef<{
    kind:
      | 'brushSize'
      | 'erase'
      | 'pan'
      | 'zoom'
      | 'marquee'
      | 'brush'
      | 'move'
      | 'rotate'
      | 'resize'
      | 'create'
      | null;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    handle?: HandleDirection;
    ids?: string[];
    snapshotNodes?: CanvasNode[];
    result?: CanvasNode[];
    clickId?: string;
    shape?: CanvasNode;
    zoomStart?: {
      scale: number;
      anchor: Point2D;
      zoomOut: boolean;
      moved: boolean;
    };
  }>({ kind: null, startX: 0, startY: 0, origX: 0, origY: 0 });
  function resetGesture() {
    dragStateRef.current = {
      kind: null,
      startX: 0,
      startY: 0,
      origX: 0,
      origY: 0,
    };
    setSizePreview(null);
    setNavigationDrag(null);
    setIsDraggingCompare(false);
    setBrushDraft(null);
    setCreation(null);
    setSmartSnapLines({});
    setMarquee(null);
  }
  useEffect(() => {
    if (activeTool !== 'vector') setVectorDraft([]);
    if (previewMode || activeTool !== 'select') setEditingTextNodeId(null);
  }, [activeTool, previewMode]);

  useEffect(() => {
    if (!shortcutsBlocked) return;
    spaceHeld.current = false;
    setNavigationKey(null);
    if (dragStateRef.current.kind === 'pan' || dragStateRef.current.kind === 'zoom') resetGesture();
  }, [shortcutsBlocked]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shortcutsBlocked || e.defaultPrevented || document.activeElement?.closest(textEntry))
        return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.code === 'Space') {
        if (!mod && !spaceHeld.current && document.activeElement?.matches('button:focus-visible'))
          return;
        e.preventDefault();
        spaceHeld.current = true;
      }
      if (spaceHeld.current) setNavigationKey(mod ? 'zoom' : 'pan');
      if (mod && !e.altKey && ['0', '1', '+', '=', '-'].includes(e.key)) {
        e.preventDefault();
        if (dragStateRef.current.kind || isDraggingCompare) return;
        if (e.key === '0') fitView();
        else if (e.key === '1') actualSize();
        else zoomAtCenter(clampZoom(zoom * (e.key === '-' ? 1 / 1.25 : 1.25)));
        return;
      }
      if (e.key === 'Enter' && vectorDraft.length >= 2) {
        finishVectorDraft();
      }
      if (e.key === 'Escape') {
        if (dragStateRef.current.kind === 'brushSize') {
          setSize(dragStateRef.current.origX);
          resetGesture();
          return;
        }
        if (navigationDrag) {
          resetGesture();
          return;
        }
        setVectorDraft([]);
        onDraft(null);
        resetGesture();
        onSelectTool('select');
        setEditingTextNodeId(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceHeld.current = false;
      setNavigationKey(spaceHeld.current ? (e.ctrlKey || e.metaKey ? 'zoom' : 'pan') : null);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  });

  const navigationMode =
    navigationDrag ??
    navigationKey ??
    (activeTool === 'hand' ? 'pan' : activeTool === 'zoom' ? 'zoom' : null);
  const rulerOffset = showRulers ? 20 : 0;
  const fitView = () => {
    const view = viewportRef.current;
    if (!view) return;
    const visible = [...layers.values()].filter((i) => i.visible);
    const {
      x,
      y,
      width: w,
      height: h,
    } = visible.length
      ? bounds(visible.map((i) => i.box))
      : { x: 0, y: 0, width: artboardWidth, height: artboardHeight };
    const width = view.clientWidth - rulerOffset;
    const height = view.clientHeight - rulerOffset;
    const scale = Math.max(
      0.05,
      Math.min(1, (width - 72) / Math.max(w, 1), (height - 145) / Math.max(h, 1))
    );
    onViewChange(scale, {
      x: Math.round(width / 2 - (x + w / 2) * scale),
      y: Math.round(height / 2 + 20 - (y + h / 2) * scale),
    });
  };
  const actualSize = () => zoomAtCenter(1);
  useImperativeHandle(ref, () => ({
    fit: fitView,
    actualSize,
    deselect() {
      if (dragStateRef.current.kind === 'marquee') resetGesture();
      setRegion(null);
      setPick(false);
      setWarning('');
      if (matching) colorTool.pick();
      else onSetSelectedIds([]);
    },
    extractSelection(copy) {
      if (!extracting || !region) return false;
      void extract(copy);
      return true;
    },
  }));
  useEffect(() => {
    if (!viewInitialized && zoom === 1 && pan.x === 0 && pan.y === 0) fitView();
  }, []);

  const toCanvasCoords = (clientX: number, clientY: number): Point2D => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - rulerOffset - pan.x) / zoom,
      y: (clientY - rect.top - rulerOffset - pan.y) / zoom,
    };
  };

  const finishVectorDraft = () => {
    if (vectorDraft.length < 2) {
      setVectorDraft([]);
      return;
    }
    const minX = Math.min(...vectorDraft.map((p) => p.x));
    const minY = Math.min(...vectorDraft.map((p) => p.y));
    const maxX = Math.max(...vectorDraft.map((p) => p.x));
    const maxY = Math.max(...vectorDraft.map((p) => p.y));

    onAddNode({
      id: `vector-${Date.now()}`,
      name: 'Trazo Vectorial',
      type: 'vector',
      componentType: 'Vector',
      componentState: 'default',
      visible: true,
      locked: false,
      x: minX,
      y: minY,
      width: Math.max(20, maxX - minX),
      height: Math.max(20, maxY - minY),
      rotation: 0,
      aspectLocked: false,
      layoutDirection: 'column',
      gap: 0,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
      radiusLinked: true,
      borderRadius: { tl: 0, tr: 0, br: 0, bl: 0 },
      fill: 'transparent',
      fillType: 'solid',
      fillAlpha: 0,
      strokeColor: '#8B5CF6',
      strokeWidth: 2,
      strokePosition: 'center',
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
      points: vectorDraft.map((p) => ({ x: p.x - minX, y: p.y - minY })),
    });
    setVectorDraft([]);
    onSelectTool('select');
  };

  function startNavigation(e: MouseEvent<HTMLElement>) {
    if (dragStateRef.current.kind || isDraggingCompare) return;
    navigationClick.current = false;
    if (
      shortcutsBlocked ||
      (e.button !== 0 && e.button !== 1) ||
      ((e.target as Element).closest('button,' + textEntry) &&
        !(e.target as Element).closest('[data-layer]'))
    )
      return;
    const mode =
      e.button === 1
        ? 'pan'
        : spaceHeld.current
          ? e.ctrlKey || e.metaKey
            ? 'zoom'
            : 'pan'
          : navigationMode;
    if (!mode) return;
    e.preventDefault();
    e.stopPropagation();
    navigationClick.current = true;
    setNavigationDrag(mode);
    dragStateRef.current = {
      kind: mode,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      zoomStart:
        mode === 'zoom'
          ? {
              scale: zoom,
              anchor: toCanvasCoords(e.clientX, e.clientY),
              zoomOut: e.altKey,
              moved: false,
            }
          : undefined,
    };
  }

  const handleViewportMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (
      e.button !== 0 ||
      ((e.target as Element).closest('button,input,textarea,select') &&
        !(e.target as Element).closest('[data-layer]'))
    )
      return;

    const pt = toCanvasCoords(e.clientX, e.clientY);

    if (!previewMode && pick) {
      setPick(false);
      void samplePoint(nodes, pt.x, pt.y)
        .then((color) => {
          setPaint(color);
          remember(color);
        })
        .catch(() => setWarning('Elige un píxel visible.'));
      return;
    }
    if (extracting) {
      setRegion(null);
      setWarning('');
      dragStateRef.current = {
        kind: 'marquee',
        startX: pt.x,
        startY: pt.y,
        origX: pt.x,
        origY: pt.y,
      };
      return;
    }
    if (!previewMode && activeTool === 'eraser') {
      dragStateRef.current = {
        kind: 'erase',
        startX: e.clientX,
        startY: e.clientY,
        origX: 0,
        origY: 0,
        snapshotNodes: nodes,
      };
      eraseAt(e.target);
      return;
    }
    if (!previewMode && activeTool === 'vector') {
      if (e.detail === 2 && vectorDraft.length >= 2) {
        finishVectorDraft();
      } else {
        setVectorDraft((prev) => [...prev, pt]);
      }
      return;
    }

    if (!previewMode && activeTool === 'brush') {
      setBrushDraft([pt]);
      dragStateRef.current = {
        kind: 'brush',
        startX: e.clientX,
        startY: e.clientY,
        origX: 0,
        origY: 0,
      };
      return;
    }

    if (matching) {
      colorTool.pick();
      return;
    }
    if (!previewMode && activeTool === 'pipette') {
      onSelectTool('select');
      return;
    }

    if (
      !previewMode &&
      (activeTool === 'rectangle' ||
        activeTool === 'ellipse' ||
        activeTool === 'text' ||
        activeTool === 'annotations' ||
        activeTool === 'component')
    ) {
      const id = `${activeTool}-${Date.now()}`;
      const isEllipse = activeTool === 'ellipse';
      const isText = activeTool === 'text';
      const isNote = activeTool === 'annotations';
      const isComp = activeTool === 'component';

      const shape: CanvasNode = {
        id,
        name: isEllipse
          ? 'Elipse / Avatar'
          : isText
            ? 'Bloque de Texto'
            : isNote
              ? 'Anotación Dev'
              : isComp
                ? 'Componente Nuevo'
                : 'Rectángulo',
        type: isEllipse
          ? 'ellipse'
          : isText
            ? 'text'
            : isNote
              ? 'annotation'
              : isComp
                ? 'frame'
                : 'rectangle',
        componentType: isNote ? 'Badge' : isComp ? 'Container' : isText ? 'Text' : 'Frame',
        componentState: 'default',
        visible: true,
        locked: false,
        x: pt.x,
        y: pt.y,
        width: isText ? 200 : isNote ? 220 : isComp ? 260 : 160,
        height: isText ? 38 : isNote ? 78 : isEllipse ? 120 : isComp ? 140 : 110,
        rotation: 0,
        aspectLocked: false,
        reusable: isComp,
        layoutMode: 'none',
        layoutDirection: 'column',
        gap: 6,
        padding:
          isNote || isComp
            ? { top: 10, right: 12, bottom: 10, left: 12 }
            : { top: 0, right: 0, bottom: 0, left: 0 },
        radiusLinked: true,
        borderRadius: isEllipse
          ? { tl: 999, tr: 999, br: 999, bl: 999 }
          : { tl: 6, tr: 6, br: 6, bl: 6 },
        fill: isText ? 'transparent' : isNote ? '#251D3A' : '#1E2028',
        fillType: 'solid',
        fillAlpha: isText ? 0 : 100,
        strokeColor: isNote || isComp ? '#8B5CF6' : '#3B3D4A',
        strokeWidth: isText ? 0 : 1,
        strokePosition: 'inside',
        opacity: 100,
        shadow: {
          x: 0,
          y: 8,
          blur: isText ? 0 : 18,
          spread: 0,
          color: isText ? 'transparent' : 'rgba(0,0,0,0.25)',
        },
        backdropBlur: 0,
        typography: {
          fontFamily: 'Geist Variable',
          fontWeight: '500',
          fontSize: isNote ? 12 : 14,
          lineHeight: 1.4,
          letterSpacing: 0,
          textAlign: 'left',
        },
        content: isText
          ? { title: 'Texto editable (doble clic)' }
          : isNote
            ? {
                title: 'Nota de desarrollo',
                note: 'Revisar tokens de espaciado 8px.',
              }
            : isComp
              ? { title: 'Componente Reutilizable' }
              : undefined,
      };
      shape.x = pt.x - shape.width / 2;
      shape.y = pt.y - shape.height / 2;
      dragStateRef.current = {
        kind: 'create',
        startX: e.clientX,
        startY: e.clientY,
        origX: pt.x,
        origY: pt.y,
        shape,
      };
      return;
    }

    if (
      !previewMode &&
      activeTool === 'select' &&
      (e.altKey ||
        !!(
          original &&
          nodes[0]?.locked &&
          (e.target as Element).closest('[data-layer]')?.getAttribute('data-layer') === nodes[0].id
        ) ||
        e.target === viewportRef.current ||
        (e.target as HTMLElement).dataset.canvasBg === 'true')
    ) {
      if (!e.shiftKey) onSelectNode(null, false);
      setMarquee({ x: pt.x, y: pt.y, w: 0, h: 0 });
      dragStateRef.current = {
        kind: 'marquee',
        ids: e.shiftKey ? selectedIds : [],
        startX: pt.x,
        startY: pt.y,
        origX: pt.x,
        origY: pt.y,
      };
    }
  };

  function beginTransform(
    kind: 'rotate' | 'resize' | 'move',
    e: MouseEvent,
    ids: string[],
    handle?: HandleDirection,
    clickId?: string
  ) {
    if (previewMode || navigationMode || e.button !== 0 || e.altKey) return;
    e.stopPropagation();
    dragStateRef.current = {
      kind,
      startX: e.clientX,
      startY: e.clientY,
      origX: 0,
      origY: 0,
      snapshotNodes: nodes,
      ids,
      handle,
      clickId,
    };
  }

  const handleNodeMouseDown = (node: CanvasNode, e: MouseEvent, ancestors: CanvasNode[] = []) => {
    if (previewMode || navigationMode || e.button !== 0 || extracting || pick) return;
    if ((e.target as Element).closest('input,textarea,select')) {
      e.stopPropagation();
      return;
    }
    if (matching) {
      e.stopPropagation();
      colorTool.pick(node);
      return;
    }
    if (activeTool === 'pipette') {
      e.stopPropagation();
      if (selectedNode) {
        if (node.type === 'image' && node.content?.imageUrl) {
          const image = (e.currentTarget as HTMLElement).querySelector('img');
          if (image?.naturalWidth) {
            const pt = toCanvasCoords(e.clientX, e.clientY);
            const b = layers.get(node.id)!.box;
            const p = rotate(sub(pt, center(b)), -b.rotation);
            const scale = Math.max(b.width / image.naturalWidth, b.height / image.naturalHeight);
            const ctx = document.createElement('canvas').getContext('2d')!;
            ctx.drawImage(
              image,
              Math.floor(image.naturalWidth / 2 + p.x / scale),
              Math.floor(image.naturalHeight / 2 + p.y / scale),
              1,
              1,
              0,
              0,
              1,
              1
            );
            const [r, g, bv, a] = ctx.getImageData(0, 0, 1, 1).data;
            onPatchSelection({
              fill: '#' + [r, g, bv].map((v) => v.toString(16).padStart(2, '0')).join(''),
              fillType: 'solid',
              fillAlpha: a / 2.55,
            });
          }
        } else if (['brush', 'vector'].includes(node.type) && !node.fillAlpha) {
          onPatchSelection({
            fill: node.strokeColor,
            fillType: 'solid',
            fillAlpha: 100,
          });
        } else
          onPatchSelection({
            fill: node.fill,
            fillType: node.fillType,
            fillAlpha: node.fillAlpha,
            gradientEndColor: node.gradientEndColor,
            gradientAngle: node.gradientAngle,
          });
      } else onSelectNode(node.id);
      onSelectTool('select');
      return;
    }
    if (original && node.id === nodes[0]?.id && node.locked && activeTool === 'select') return;
    if (activeTool !== 'select' || e.altKey) return;
    e.stopPropagation();
    const group = ancestors.find(
      (a) => (a.type === 'group' || a.reusable) && selectedIds.includes(a.id)
    );
    const selectedParent = ancestors.some((a) => selectedIds.includes(a.id));
    const direct = e.ctrlKey || e.metaKey;
    const target = group && !direct && !e.shiftKey ? group : node;
    const id = target.id;
    const additive = (e.shiftKey || direct) && !selectedParent;
    if (additive && selectedIds.includes(id)) {
      onSelectNode(id, true);
      return;
    }
    const keep = !additive && selectedIds.includes(id);
    const ids = keep ? selectedIds : additive ? [...selectedIds, id] : [id];
    if (!keep) onSetSelectedIds(ids);
    if (layers.get(id)?.locked) return;
    beginTransform('move', e, ids, undefined, keep && ids.length > 1 ? id : undefined);
  };

  function eraseAt(target: EventTarget) {
    const id = (target as Element).closest?.('[data-layer]')?.getAttribute('data-layer');
    const hit = id ? layers.get(id) : undefined;
    const drag = dragStateRef.current;
    if (
      !hit ||
      hit.locked ||
      !['brush', 'vector', 'annotation'].includes(hit.node.type) ||
      !drag.snapshotNodes
    )
      return;
    drag.result = deleteNodesFromTree(drag.result ?? drag.snapshotNodes, new Set([hit.node.id]));
    onDraft(drag.result);
  }
  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (isDraggingCompare && viewportRef.current) {
      const rect = viewportRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setCompareSplit(Math.max(8, Math.min(92, pct)));
      return;
    }

    const drag = dragStateRef.current;
    if (!drag.kind) return;
    if (drag.kind === 'brushSize') {
      e.preventDefault();
      setSize(clamp(Math.round(drag.origX + e.clientX - drag.startX), 512, 1));
      return;
    }
    if (drag.kind === 'erase') {
      eraseAt(e.target);
      return;
    }

    if (drag.kind === 'brush') {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      setBrushDraft((prev) => (prev ? [...prev, pt] : [pt]));
      return;
    }

    if (drag.kind === 'marquee') {
      const pt = toCanvasCoords(e.clientX, e.clientY);
      const x = Math.min(drag.origX, pt.x);
      const y = Math.min(drag.origY, pt.y);
      const w = Math.abs(pt.x - drag.origX);
      const h = Math.abs(pt.y - drag.origY);
      setMarquee({ x, y, w, h });
      return;
    }

    const dx = (e.clientX - drag.startX) / zoom;
    const dy = (e.clientY - drag.startY) / zoom;

    if (drag.kind === 'pan') {
      onViewChange(zoom, {
        x: drag.origX + (e.clientX - drag.startX),
        y: drag.origY + (e.clientY - drag.startY),
      });
    } else if (drag.kind === 'zoom' && drag.zoomStart) {
      const horizontal = e.clientX - drag.startX;
      if (!drag.zoomStart.moved && Math.abs(horizontal) < 3) return;
      drag.zoomStart.moved = true;
      applyDragZoom(clampZoom(drag.zoomStart.scale * 2 ** (horizontal / 180)));
    } else if (drag.kind === 'create' && drag.shape) {
      const size = e.shiftKey ? Math.max(Math.abs(dx), Math.abs(dy)) : 0;
      const width = Math.max(1, size || Math.abs(dx)),
        height = Math.max(1, size || Math.abs(dy));
      if (Math.hypot(dx, dy) * zoom > 3)
        setCreation({
          ...drag.shape,
          x: drag.origX - (dx < 0 ? width : 0),
          y: drag.origY - (dy < 0 ? height : 0),
          width,
          height,
        });
    } else if (drag.snapshotNodes && drag.ids) {
      if (!drag.result && Math.hypot(dx, dy) * zoom < 3) return;
      const initial = drag.snapshotNodes,
        map = scene(initial);
      const items = roots(map, drag.ids).filter((i) => !i.locked && i.visible);
      if (!items.length) return;
      const from = selectionBox(items),
        pivot = center(from);
      const board = {
        x: 0,
        y: 0,
        width: artboardWidth,
        height: artboardHeight,
        rotation: 0,
      };
      const useSnap = snapEnabled && !e.altKey;
      let to = from;
      setSmartSnapLines({});
      if (drag.kind === 'move') {
        to = { ...from, x: from.x + dx, y: from.y + dy };
        if (useSnap) {
          const result = snap(map, items, bounds([to]), board, 2 / zoom);
          to = { ...to, ...add(to, result.delta) };
          setSmartSnapLines(result.guides);
        }
      } else if (drag.kind === 'resize' && drag.handle) {
        const keep = e.shiftKey || needsUniformScale(items);
        to = resizedBox(from, drag.handle, { x: dx, y: dy }, keep);
        if (useSnap && !keep && from.rotation === 0) {
          const result = snap(map, items, to, board, 2 / zoom, drag.handle);
          to = resizedBox(from, drag.handle, add({ x: dx, y: dy }, result.delta), false);
          setSmartSnapLines(result.guides);
        }
      } else if (drag.kind === 'rotate') {
        const start = sub(toCanvasCoords(drag.startX, drag.startY), pivot);
        const angle =
          ((Math.atan2(start.y + dy, start.x + dx) - Math.atan2(start.y, start.x)) * 180) / Math.PI;
        const step = e.shiftKey ? 15 : 1;
        to = {
          ...from,
          rotation: Math.round((from.rotation + angle) / step) * step,
        };
      }
      drag.result = transform(initial, items, from, to);
      onDraft(drag.result);
    }
  };

  function applyDragZoom(next: number) {
    const drag = dragStateRef.current;
    const start = drag.zoomStart!;
    onViewChange(next, {
      x: drag.origX + start.anchor.x * (start.scale - next),
      y: drag.origY + start.anchor.y * (start.scale - next),
    });
  }

  const handleMouseUp = (allowZoomClick = true) => {
    const drag = dragStateRef.current;
    if (!drag.kind && !isDraggingCompare) return;
    if (drag.kind === 'zoom' && drag.zoomStart && !drag.zoomStart.moved && allowZoomClick)
      applyDragZoom(clampZoom(drag.zoomStart.scale * (drag.zoomStart.zoomOut ? 1 / 1.25 : 1.25)));

    if (drag.kind === 'brush' && brushDraft?.length && opacity > 0) {
      remember();
      const minX = Math.min(...brushDraft.map((p) => p.x)) - size / 2;
      const minY = Math.min(...brushDraft.map((p) => p.y)) - size / 2;
      const maxX = Math.max(...brushDraft.map((p) => p.x)) + size / 2;
      const maxY = Math.max(...brushDraft.map((p) => p.y)) + size / 2;
      const stroke: CanvasNode = {
        inDesign: retouch,
        brushShape: shape,
        brushSpacing: spacing,
        id: `brush-${Date.now()}`,
        name: retouch ? 'Pincel de reparación' : 'Boceto Pincel',
        type: 'brush',
        componentType: 'Vector',
        componentState: 'default',
        visible: true,
        locked: false,
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY,
        rotation: 0,
        aspectLocked: false,
        layoutDirection: 'column',
        gap: 0,
        padding: { top: 0, right: 0, bottom: 0, left: 0 },
        radiusLinked: true,
        borderRadius: { tl: 0, tr: 0, br: 0, bl: 0 },
        fill: 'transparent',
        fillType: 'solid',
        fillAlpha: 0,
        strokeColor: paint,
        strokeWidth: size,
        strokePosition: 'center',
        opacity,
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
        points: (brushDraft.length === 1 ? [brushDraft[0], brushDraft[0]] : brushDraft).map(
          (p) => ({
            x: p.x - minX,
            y: p.y - minY,
          })
        ),
      };
      const index = retouch ? nodes.findIndex((n) => n.id === under) : -1;
      if (index < 0) onAddNode(stroke);
      else onDraft([...nodes.slice(0, index), stroke, ...nodes.slice(index)], true);
    }
    if (drag.kind === 'marquee' && extracting && marquee) {
      const x = Math.max(0, Math.round(marquee.x)),
        y = Math.max(0, Math.round(marquee.y));
      const width = Math.min(artboardWidth, Math.round(marquee.x + marquee.w)) - x;
      const height = Math.min(artboardHeight, Math.round(marquee.y + marquee.h)) - y;
      if (width > 1 && height > 1) setRegion({ x, y, width, height });
    } else if (drag.kind === 'marquee' && marquee && Math.max(marquee.w, marquee.h) * zoom > 3) {
      const ids = marqueeIds(layers, {
        x: marquee.x,
        y: marquee.y,
        width: marquee.w,
        height: marquee.h,
        rotation: 0,
      });
      onSetSelectedIds([...(drag.ids ?? []), ...ids]);
    }
    if (drag.kind === 'create' && drag.shape) {
      const node = creation ?? drag.shape;
      onAddNode(node);
      onSelectTool('select');
      if (node.type === 'text' || node.type === 'annotation') setEditingTextNodeId(node.id);
    }
    if (drag.result) onDraft(drag.result, true);
    else if (drag.clickId) onSelectNode(drag.clickId);
    resetGesture();
  };

  useEffect(() => {
    const outside = (e: globalThis.MouseEvent) => !viewportRef.current?.contains(e.target as Node);
    const move = (e: globalThis.MouseEvent) => {
      if (outside(e)) handleMouseMove(e as unknown as MouseEvent<HTMLDivElement>);
    };
    const up = (e: globalThis.MouseEvent) => {
      if (outside(e) && (dragStateRef.current.kind || isDraggingCompare)) handleMouseUp();
    };
    const blur = () => {
      spaceHeld.current = false;
      setNavigationKey(null);
      if (dragStateRef.current.kind || isDraggingCompare) handleMouseUp(false);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      window.removeEventListener('blur', blur);
    };
  });
  function zoomAt(next: number, p: Point2D) {
    if (next === zoom) return;
    onViewChange(next, {
      x: pan.x + p.x * (zoom - next),
      y: pan.y + p.y * (zoom - next),
    });
  }
  function zoomAtCenter(next: number) {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (rect)
      zoomAt(
        next,
        toCanvasCoords(
          rect.x + (rect.width + rulerOffset) / 2,
          rect.y + (rect.height + rulerOffset) / 2
        )
      );
  }
  function stepZoom(step: number) {
    zoomAtCenter(clampZoom(zoom + step));
  }
  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (dragStateRef.current.kind) return;
    if (e.ctrlKey || e.metaKey) {
      const p = toCanvasCoords(e.clientX, e.clientY);
      const next = clampZoom(zoom * (e.deltaY > 0 ? 0.9 : 1 / 0.9));
      zoomAt(next, p);
    } else onViewChange(zoom, { x: pan.x - e.deltaX, y: pan.y - e.deltaY });
  };
  useEffect(() => {
    const el = viewportRef.current;
    const prevent = (e: globalThis.WheelEvent) => e.preventDefault();
    el?.addEventListener('wheel', prevent, { passive: false });
    return () => el?.removeEventListener('wheel', prevent);
  }, []);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragFileOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onDropImageFile(file);
    }
  };

  const handleCommitInlineText = (nodeId: string, nextValue: string) => {
    setEditingTextNodeId(null);
    const target = findNodeById(nodes, nodeId);
    if (!target || (!nextValue && target.content?.inkUrl)) return;
    if (target.type === 'annotation') {
      onUpdateNode(nodeId, { content: { ...target.content, note: nextValue } }, true);
    } else if (target.type === 'tags') {
      const tags = nextValue
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      onUpdateNode(nodeId, { content: { ...target.content, tags } }, true);
    } else if (target.type === 'input' || target.type === 'textarea' || target.type === 'select') {
      const options =
        target.type === 'select'
          ? [...new Set([...(target.content?.options ?? []), nextValue])]
          : undefined;
      onUpdateNode(nodeId, { content: { ...target.content, value: nextValue, options } }, true);
    } else {
      onUpdateNode(nodeId, { content: { ...target.content, title: nextValue } }, true);
    }
  };

  const outer = box ? bounds([box]) : null;
  const floatingBox =
    outer &&
    !compareMode &&
    !original &&
    !previewMode &&
    activeTool === 'select' &&
    !editingTextNodeId &&
    !navigationMode &&
    !dragStateRef.current.kind &&
    (selection.length > 1 || !selection[0].parent || selection[0].node.type === 'group')
      ? {
          screenX: rulerOffset + pan.x + outer.x * zoom,
          screenY: rulerOffset + pan.y + outer.y * zoom,
          canUngroup: selection.length === 1 && !!selection[0].node.children?.length,
          isLocked: selection.every((i) => i.node.locked),
        }
      : null;

  const rulerTicks = useMemo(() => {
    const step = zoom < 0.6 ? 100 : 50;
    const hTicks: number[] = [];
    const vTicks: number[] = [];
    for (let x = 0; x <= artboardWidth + 400; x += step) hTicks.push(x);
    for (let y = 0; y <= artboardHeight + 400; y += step) vTicks.push(y);
    return { hTicks, vTicks };
  }, [artboardWidth, artboardHeight, zoom]);

  const handles: { dir: HandleDirection; cls: string; cursor: string }[] = [
    { dir: 'nw', cls: '-top-1 -left-1', cursor: 'nwse-resize' },
    { dir: 'n', cls: '-top-1 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
    { dir: 'ne', cls: '-top-1 -right-1', cursor: 'nesw-resize' },
    { dir: 'e', cls: 'top-1/2 -translate-y-1/2 -right-1', cursor: 'ew-resize' },
    { dir: 'se', cls: '-bottom-1 -right-1', cursor: 'nwse-resize' },
    {
      dir: 's',
      cls: '-bottom-1 left-1/2 -translate-x-1/2',
      cursor: 'ns-resize',
    },
    { dir: 'sw', cls: '-bottom-1 -left-1', cursor: 'nesw-resize' },
    { dir: 'w', cls: 'top-1/2 -translate-y-1/2 -left-1', cursor: 'ew-resize' },
  ];

  const referenceCaptureNode = nodes.find((n) => n.type === 'image');

  return (
    <main
      ref={viewportRef}
      data-testid="canvas-viewport"
      onContextMenuCapture={(e) => {
        if (suppressMenu.current || (activeTool === 'brush' && e.altKey && !previewMode)) {
          suppressMenu.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onMouseDownCapture={(e) => {
        suppressMenu.current = false;
        if (activeTool === 'brush' && !previewMode && !compareMode && e.altKey && e.button === 2) {
          e.preventDefault();
          e.stopPropagation();
          suppressMenu.current = true;
          if (dragStateRef.current.kind) return;
          const rect = e.currentTarget.getBoundingClientRect();
          setSizePreview({ x: e.clientX - rect.left, y: e.clientY - rect.top });
          dragStateRef.current = {
            kind: 'brushSize',
            startX: e.clientX,
            startY: e.clientY,
            origX: size,
            origY: 0,
          };
          return;
        }
        startNavigation(e);
        if (e.isPropagationStopped()) return;
        if (
          !previewMode &&
          !(e.target as Element).closest('input,textarea,select') &&
          document.activeElement instanceof HTMLElement &&
          document.activeElement.matches('input,textarea,select')
        ) {
          document.activeElement.blur();
        }
      }}
      onMouseDown={handleViewportMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={() => handleMouseUp()}
      onClickCapture={(e) => {
        if (navigationClick.current && e.detail > 0) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onDoubleClickCapture={(e) => {
        if (navigationClick.current) e.stopPropagation();
      }}
      onKeyDownCapture={(e) => {
        if (editingTextNodeId && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setEditingTextNodeId(null);
        }
      }}
      onWheel={handleWheel}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!previewMode) onContextMenu(e.clientX, e.clientY, selectedIds[0] ?? null);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragFileOver(true);
      }}
      onDragLeave={() => setDragFileOver(false)}
      onDrop={handleDrop}
      style={{
        cursor:
          navigationMode === 'pan'
            ? navigationDrag
              ? 'grabbing'
              : 'grab'
            : navigationMode === 'zoom'
              ? 'zoom-in'
              : activeTool === 'select'
                ? 'default'
                : 'crosshair',
        backgroundImage: showGrid
          ? `radial-gradient(circle, var(--grid-dot) 1px, transparent 1px)`
          : 'none',
        backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
        backgroundPosition: `${rulerOffset + pan.x}px ${rulerOffset + pan.y}px`,
      }}
      className="flex-1 relative overflow-hidden bg-[var(--bg-canvas)] select-none"
    >
      {sizePreview && (
        <div
          data-testid="brush-preview"
          className="pointer-events-none absolute z-50"
          style={{ left: sizePreview.x, top: sizePreview.y }}
        >
          <div
            className="absolute -translate-1/2 outline outline-white ring-2 ring-black"
            style={{
              width: size * zoom,
              height: size * zoom,
              borderRadius: shape === 'round' ? '50%' : 0,
            }}
          >
            <div
              className="size-full"
              style={{
                background: paint,
                opacity: Math.max(0.15, opacity / 200),
                borderRadius: 'inherit',
              }}
            />
          </div>
          <span
            className="absolute whitespace-nowrap rounded bg-black/85 px-2 py-1 font-mono text-[11px] text-white"
            style={{
              left: sizePreview.x + 90 > (viewportRef.current?.clientWidth ?? 0) ? -74 : 12,
              top: sizePreview.y + 45 > (viewportRef.current?.clientHeight ?? 0) ? -42 : 16,
            }}
          >
            {size} px
          </span>
        </div>
      )}
      {/* Reglas de precisión superior e izquierda */}
      {showRulers && (
        <>
          <div className="pointer-events-none absolute top-0 left-5 right-0 h-5 border-b border-[var(--border-hairline)] bg-[var(--bg-topbar)]/95 z-20 overflow-hidden">
            {rulerTicks.hTicks.map((x) => (
              <div
                key={x}
                style={{ left: `${pan.x + x * zoom}px` }}
                className="absolute top-0 bottom-0 border-l border-[var(--border-hairline)] pl-1 font-mono text-[9px] text-[var(--text-subtle)]"
              >
                {x}
              </div>
            ))}
          </div>
          <div className="pointer-events-none absolute top-5 left-0 bottom-0 w-5 border-r border-[var(--border-hairline)] bg-[var(--bg-topbar)]/95 z-20 overflow-hidden">
            {rulerTicks.vTicks.map((y) => (
              <div
                key={y}
                style={{ top: `${pan.y + y * zoom}px` }}
                className="absolute left-0 right-0 border-t border-[var(--border-hairline)] pt-0.5 text-center font-mono text-[8px] text-[var(--text-subtle)]"
              >
                {y}
              </div>
            ))}
          </div>
          <div className="pointer-events-none absolute top-0 left-0 h-5 w-5 border-r border-b border-[var(--border-hairline)] bg-[var(--bg-topbar)] z-20 flex items-center justify-center font-mono text-[8px] text-[var(--text-subtle)]">
            px
          </div>
        </>
      )}

      {/* Indicador contextual del modo */}
      <div
        style={{ top: `${rulerOffset + 10}px`, left: `${rulerOffset + 12}px` }}
        className="pointer-events-none absolute z-20 flex items-center gap-2"
      >
        {extracting || (activeTool === 'brush' && !previewMode) ? (
          <div
            className="pointer-events-auto flex flex-wrap items-center gap-2 rounded border border-[var(--border-hairline)] bg-[var(--bg-topbar)] p-2 text-[11px] text-[var(--text-primary)] shadow-lg"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {extracting ? (
              <>
                <select
                  aria-label="Forma de recorte"
                  className="bg-[var(--bg-input)] p-1"
                  value={ellipse ? 'ellipse' : 'rect'}
                  onChange={(e) => setEllipse(e.target.value === 'ellipse')}
                >
                  <option value="rect">Rectángulo</option>
                  <option value="ellipse">Elipse</option>
                </select>
                <select
                  aria-label="Reparar fondo"
                  value={repair}
                  className="bg-[var(--bg-input)] p-1"
                  onChange={(e) => setRepair(e.target.value as Repair)}
                >
                  <option value="auto">Fondo automático</option>
                  <option value="color">Capa de color</option>
                  <option value="transparent">Transparente</option>
                  <option value="brush">Reparar con pincel</option>
                </select>
                {region ? (
                  <>
                    <span>
                      {region.width} × {region.height}
                    </span>
                    <button title="Copiar a capa (Ctrl+J)" onClick={() => extract(true)}>
                      Copiar
                    </button>
                    <button
                      className="rounded bg-[var(--accent)] px-2 py-1 text-white"
                      title="Cortar a capa (Ctrl+Shift+J)"
                      onClick={() => extract(false)}
                    >
                      Cortar
                    </button>
                  </>
                ) : (
                  <span>Arrastra sobre la imagen</span>
                )}
              </>
            ) : (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={retouch}
                    onChange={(e) => setRetouch(e.target.checked)}
                  />{' '}
                  Incluir en diseño
                </label>
                <input
                  aria-label="Grosor del pincel"
                  type="range"
                  min="1"
                  max="512"
                  title="Alt + botón derecho y arrastrar"
                  value={size}
                  onChange={(e) => setSize(+e.target.value)}
                  className="w-24"
                />
                {size} px
              </>
            )}
            {(!extracting || repair === 'color' || repair === 'brush') && (
              <>
                <input
                  aria-label="Color de reparación"
                  type="color"
                  value={paint}
                  onChange={(e) => setPaint(e.target.value)}
                  className="size-6"
                />
                <button
                  onClick={() => {
                    setPick(!pick);
                    setWarning('');
                  }}
                  className="text-[var(--accent-soft)]"
                >
                  {pick ? 'Haz clic en el color' : 'Cuentagotas'}
                </button>
              </>
            )}
            {warning && <span role="status">{warning}</span>}
            <button onClick={() => onSelectTool('select')}>Listo</button>
          </div>
        ) : matching ? (
          <MatchColorBar
            tool={colorTool}
            close={() => onSelectTool('select')}
            apply={() => {
              onDraft(colorTool.recolor(nodes), true);
              onSelectTool('select');
            }}
          />
        ) : (
          <div className="pointer-events-auto flex items-center gap-2 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-topbar)]/90 px-2.5 py-1 text-[11px] backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            <span className="font-medium text-[var(--text-primary)]">
              {workspaceMode === 'captura'
                ? 'Captura · Pega con Ctrl+V'
                : workspaceMode === 'proyecto'
                  ? 'Proyecto · Vista de código en modo lectura'
                  : 'Lienzo libre · Doble clic en textos para editar'}
            </span>
            {workspaceMode === 'captura' && (
              <>
                <button
                  type="button"
                  onClick={onOpenCaptureModal}
                  className="inline-flex items-center gap-1 rounded-[3px] bg-[var(--bg-panel-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-[var(--accent)]"
                >
                  <Upload className="h-2.5 w-2.5" />
                  Importar
                </button>
                {onReconstructFromCapture && (
                  <button
                    type="button"
                    onClick={onReconstructFromCapture}
                    className="inline-flex items-center gap-1 rounded-[3px] bg-[var(--accent-muted)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-soft)] hover:opacity-90"
                  >
                    <Sparkles className="h-2.5 w-2.5" />
                    Detectar regiones
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Barra flotante sobre la selección */}
      {floatingBox && (
        <FloatingSelectionToolbar
          x={floatingBox.screenX}
          y={floatingBox.screenY - 17}
          count={selection.length}
          canUngroup={floatingBox.canUngroup}
          isLocked={floatingBox.isLocked}
          onDuplicate={onDuplicate}
          onGroup={onGroup}
          onUngroup={onUngroup}
          onAlign={onAlign}
          onToggleLock={() => onPatchSelection({ locked: !floatingBox.isLocked })}
          onDelete={onDeleteSelection}
        />
      )}

      {/* Controles flotantes de Zoom */}
      <div className="absolute bottom-3 right-3 z-20 flex items-center gap-0.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-topbar)]/95 p-1 shadow-lg backdrop-blur-sm">
        <button
          type="button"
          data-testid="btn-zoom-out"
          onClick={() => stepZoom(-0.1)}
          title="Alejar"
          className="rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          data-testid="btn-zoom-reset"
          onClick={actualSize}
          title="Zoom al 100% (Ctrl+1)"
          className="min-w-12 rounded-[4px] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-panel-elevated)]"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          data-testid="btn-zoom-in"
          onClick={() => stepZoom(0.1)}
          title="Acercar"
          className="rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <div className="mx-0.5 h-3.5 w-px bg-[var(--border-hairline)]" />
        <button
          type="button"
          onClick={fitView}
          title="Encajar en pantalla (Ctrl+0)"
          className="rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Capa transformable del Artboard */}
      <div
        data-testid="canvas-artboard-root"
        data-canvas-bg="true"
        style={{
          transform: `translate(${rulerOffset + pan.x}px, ${rulerOffset + pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute inset-0"
      >
        {/* Marco delimitador del documento */}
        <div
          data-canvas-bg="true"
          style={{ width: `${artboardWidth}px`, height: `${artboardHeight}px` }}
          className="pointer-events-none absolute top-0 left-0 border border-dashed border-[var(--border-strong)]/60"
        />

        {/* Guías inteligentes de Snap */}
        {showGuides && smartSnapLines.x !== undefined && (
          <div
            data-testid="snap-guide-x"
            style={{
              left: `${smartSnapLines.x}px`,
              height: `${artboardHeight}px`,
            }}
            className="pointer-events-none absolute top-0 w-px bg-[#EC4899] z-30"
          />
        )}
        {showGuides && smartSnapLines.y !== undefined && (
          <div
            data-testid="snap-guide-y"
            style={{
              top: `${smartSnapLines.y}px`,
              width: `${artboardWidth}px`,
            }}
            className="pointer-events-none absolute left-0 h-px bg-[#EC4899] z-30"
          />
        )}

        {/* Nodos del lienzo */}
        {nodes.map((node) => {
          if (!node.visible) return null;
          const isSelected = selectedIds.includes(node.id);
          const isDialogSample = node.id === 'frame-dialog';

          return (
            <div
              key={node.id}
              data-layer={node.id}
              data-geometry={node.type}
              data-testid={isDialogSample ? 'canvas-element-task-dialog' : `canvas-node-${node.id}`}
              onMouseDown={(e) => handleNodeMouseDown(node, e)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (previewMode) return;
                if (!selectedIds.includes(node.id)) onSelectNode(node.id, false);
                onContextMenu(e.clientX, e.clientY, node.id);
              }}
              style={{
                maskImage: node.cutMask ? 'url(' + node.cutMask + ')' : undefined,
                maskSize: '100% 100%',
                left: `${node.x}px`,
                top: `${node.y}px`,
                width: `${node.width}px`,
                height: `${node.height}px`,
                transform: `rotate(${node.rotation}deg)`,
              }}
              className="absolute"
            >
              {!original && !compareMode && !previewMode && (isDialogSample || isSelected) && (
                <div className="absolute -top-5 left-0 flex items-center gap-1.5 text-[10px] font-mono whitespace-nowrap">
                  <span
                    className={
                      isSelected
                        ? 'text-[var(--accent-soft)] font-medium'
                        : 'text-[var(--text-muted)]'
                    }
                  >
                    {node.name}
                  </span>
                  <span className="text-[var(--text-subtle)]">
                    {Math.round(node.width)}×{Math.round(node.height)}
                  </span>
                </div>
              )}

              <NodeRenderer
                node={node}
                selectedIds={selectedIds}
                previewMode={previewMode}
                theme={original ? 'dark' : theme}
                editingTextNodeId={editingTextNodeId}
                onStartTextEdit={(id) => {
                  if (activeTool === 'select' && !layers.get(id)?.locked) {
                    onSelectNode(id);
                    setEditingTextNodeId(id);
                  }
                }}
                onCommitTextEdit={handleCommitInlineText}
                onNodeMouseDown={handleNodeMouseDown}
                onContextMenuNode={(childId, e) => {
                  if (!selectedIds.includes(childId)) onSelectNode(childId, false);
                  onContextMenu(e.clientX, e.clientY, childId);
                }}
              />
            </div>
          );
        })}
        {matching &&
          colorTool.matches.map(({ node, box }) => (
            <div
              key={node.id}
              className="pointer-events-none absolute"
              style={{
                left: box.x,
                top: box.y,
                width: box.width,
                height: box.height,
                transform: 'rotate(' + box.rotation + 'deg)',
                outline: 2 / zoom + 'px solid var(--accent)',
                outlineOffset: 2 / zoom,
                borderRadius: node.type === 'ellipse' ? '50%' : node.borderRadius.tl,
              }}
            />
          ))}
        {creation && (
          <div
            className="pointer-events-none absolute border border-[var(--accent)] bg-[var(--accent)]/20"
            style={{
              left: creation.x,
              top: creation.y,
              width: creation.width,
              height: creation.height,
              borderRadius: creation.type === 'ellipse' ? '50%' : 4,
            }}
          />
        )}

        {box &&
          !compareMode &&
          !previewMode &&
          !editingTextNodeId &&
          activeTool === 'select' &&
          !navigationMode && (
            <div
              data-testid="selection-box"
              className="pointer-events-none absolute outline outline-[var(--accent)]"
              style={{
                left: box.x,
                top: box.y,
                width: box.width,
                height: box.height,
                transform: 'rotate(' + box.rotation + 'deg)',
                outlineWidth: 1 / zoom,
              }}
            >
              {!selection.some((i) => i.locked) && (
                <>
                  <button
                    type="button"
                    data-testid="transform-rotate"
                    title="Rotar (Shift en pasos de 15°)"
                    onMouseDown={(e) => beginTransform('rotate', e, selectedIds)}
                    style={{
                      top: -24 / zoom,
                      transform: 'scale(' + 1 / zoom + ')',
                      transformOrigin: 'top center',
                    }}
                    className="pointer-events-auto absolute left-1/2 -ml-2 flex h-4 w-4 cursor-grab items-center justify-center rounded-full border border-[var(--accent)] bg-[var(--bg-topbar)] text-[var(--accent-soft)]"
                  >
                    <RotateCw className="h-2.5 w-2.5" />
                  </button>
                  {handles.map((h) => (
                    <div
                      key={h.dir}
                      data-testid={'transform-handle-' + h.dir}
                      onMouseDown={(e) => beginTransform('resize', e, selectedIds, h.dir)}
                      style={{
                        cursor: h.cursor,
                        transform: 'scale(' + 1 / zoom + ')',
                      }}
                      className={
                        'pointer-events-auto absolute ' +
                        h.cls +
                        ' h-2 w-2 rounded-[1.5px] border border-[var(--accent)] bg-white shadow-sm'
                      }
                    />
                  ))}
                </>
              )}
            </div>
          )}

        {/* Borrador vectorial o de pincel en vivo */}
        {vectorDraft.length > 0 && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
            <polyline
              fill="none"
              stroke="#8B5CF6"
              strokeWidth={2}
              points={vectorDraft.map((p) => `${p.x},${p.y}`).join(' ')}
            />
            {vectorDraft.map((p, idx) => (
              <circle key={idx} cx={p.x} cy={p.y} r={3.5} fill="#FFFFFF" stroke="#8B5CF6" />
            ))}
          </svg>
        )}

        {brushDraft && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
            <path
              d={brushPath(brushDraft, size, shape, spacing)}
              fill={paint}
              opacity={opacity / 100}
            />
          </svg>
        )}

        {extracting && region && (
          <div
            data-testid="extract-region"
            className="pointer-events-none absolute border border-dashed border-white outline outline-black"
            style={{
              width: region.width,
              height: region.height,
              left: region.x,
              top: region.y,
              borderRadius: ellipse ? '50%' : 0,
            }}
          />
        )}
        {/* Rectángulo de selección múltiple (Marquee) */}
        {marquee && (
          <div
            style={{
              borderRadius: extracting && ellipse ? '50%' : 0,
              left: `${marquee.x}px`,
              top: `${marquee.y}px`,
              width: `${marquee.w}px`,
              height: `${marquee.h}px`,
            }}
            className="pointer-events-none absolute border border-[var(--accent)] bg-[var(--accent)]/12"
          />
        )}
      </div>

      {/* Comparador real Antes / Después (A/B) con divisor arrastrable */}
      {compareMode && (
        <div className="pointer-events-none absolute inset-0 z-10">
          <div
            style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
            className="absolute inset-0 bg-[var(--bg-canvas)] flex items-center justify-center"
          >
            {original ? (
              <img
                src={original.dataUrl}
                data-testid="original-reference"
                alt="Captura sin editar"
                className="absolute max-w-none top-0 left-0"
                style={{
                  width: artboardWidth * zoom,
                  height: artboardHeight * zoom,
                  left: rulerOffset + pan.x,
                  top: rulerOffset + pan.y,
                }}
              />
            ) : referenceCaptureNode?.content?.imageUrl ? (
              <img
                src={referenceCaptureNode.content.imageUrl}
                alt="Referencia A"
                className="max-h-[75%] max-w-[75%] rounded-[8px] border border-[var(--border-strong)] object-contain shadow-2xl"
              />
            ) : (
              <div className="rounded-[8px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-panel)] px-6 py-8 text-center">
                <p className="font-mono text-xs text-[var(--text-primary)]">
                  Referencia A (Captura original)
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  Coloca una captura en el lienzo para compararla con el diseño B.
                </p>
              </div>
            )}
            <div className="absolute top-14 left-8 rounded-[4px] bg-black/75 px-2 py-1 font-mono text-[10px] text-zinc-200">
              A · ANTES / CAPTURA
            </div>
          </div>

          <div
            style={{ left: `${compareSplit}%` }}
            className="pointer-events-auto absolute top-0 bottom-0 -translate-x-1/2 flex items-center border-l-2 border-[var(--accent)]"
          >
            <div
              onMouseDown={(e) => {
                e.stopPropagation();
                setIsDraggingCompare(true);
              }}
              title="Arrastrar comparador Antes / Después"
              className="flex h-8 w-5 -ml-2.5 cursor-ew-resize items-center justify-center rounded-full border border-[var(--accent)] bg-[var(--bg-topbar)] text-[var(--accent-soft)] shadow-lg"
            >
              <Crosshair className="h-3 w-3" />
            </div>
          </div>

          <div className="absolute top-14 right-4 rounded-[4px] bg-[var(--accent)]/90 px-2 py-1 font-mono text-[10px] text-white">
            B · DESPUÉS / EDITADO
          </div>
        </div>
      )}

      {/* Zona de soltar imagen */}
      {dragFileOver && (
        <div className="absolute inset-4 z-40 flex flex-col items-center justify-center gap-2 rounded-[8px] border-2 border-dashed border-[var(--accent)] bg-[var(--bg-topbar)]/85 backdrop-blur-sm">
          <Upload className="h-6 w-6 text-[var(--accent-soft)]" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            Suelta la imagen para importarla al lienzo
          </p>
        </div>
      )}
    </main>
  );
}
