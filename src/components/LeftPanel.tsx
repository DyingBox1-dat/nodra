import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type MouseEvent,
} from 'react';
import {
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Component,
  Eye,
  EyeOff,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  Group,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  PanelLeftOpen,
  PenTool,
  Plus,
  Square,
  Tag,
  Type,
  Unlock,
  Upload,
} from 'lucide-react';
import { scene, type Insertion } from '../utils/geometry';
import { SAMPLE_ASSETS } from '../data/sampleProject';
import type {
  AssetItem,
  CanvasNode,
  CapturedScreenshot,
  LeftPanelTab,
  NodeType,
  ProjectFileNode,
  WorkspaceMode,
} from '../types/editor';

interface LeftPanelProps {
  isOpen: boolean;
  width: number;
  onWidthChange: (width: number) => void;
  onToggleOpen: () => void;
  activeTab: LeftPanelTab;
  onTabChange: (tab: LeftPanelTab) => void;
  workspaceMode: WorkspaceMode;
  nodes: CanvasNode[];
  selectedIds: string[];
  onSetSelectedIds: (ids: string[]) => void;
  onUpdateNode: (id: string, patch: Partial<CanvasNode>, record?: boolean) => void;
  onReorderLayer: (dragId: string, targetId: string | null, pos: Insertion) => void;
  onContextMenuLayer: (id: string, e: MouseEvent) => void;
  onInsertAsset: (asset: AssetItem) => void;
  captures: CapturedScreenshot[];
  onImportCaptureFile: (file: File) => void;
  onAnalyze: (cap: CapturedScreenshot) => void;
  onPlaceCaptureOnCanvas: (capture: CapturedScreenshot) => void;
  projectFiles: ProjectFileNode[];
  selectedFilePath: string;
  onSelectFile: (path: string) => void;
}

function getNodeIcon(type: NodeType) {
  switch (type) {
    case 'frame':
      return Box;
    case 'group':
      return Group;
    case 'input':
    case 'textarea':
    case 'select':
    case 'checkbox':
      return FileText;
    case 'button':
      return Component;
    case 'tags':
      return Tag;
    case 'text':
      return Type;
    case 'ellipse':
      return Circle;
    case 'vector':
    case 'brush':
      return PenTool;
    case 'image':
      return ImageIcon;
    case 'annotation':
      return MessageSquare;
    default:
      return Square;
  }
}

export function LeftPanel({
  isOpen,
  width,
  onWidthChange,
  onToggleOpen,
  activeTab,
  onTabChange,
  workspaceMode,
  nodes,
  selectedIds,
  onSetSelectedIds,
  onUpdateNode,
  onReorderLayer,
  onContextMenuLayer,
  onInsertAsset,
  captures,
  onImportCaptureFile,
  onAnalyze,
  onPlaceCaptureOnCanvas,
  projectFiles,
  selectedFilePath,
  onSelectFile,
}: LeftPanelProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    'frame-dialog': true,
    'el-header': true,
    'el-status-row': true,
    'el-footer-actions': true,
    'dir-src': true,
    'dir-components': true,
  });
  const selectedRow = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string | null; pos: Insertion } | null>(null);
  const scrollport = useRef<HTMLDivElement>(null);
  const scrolling = useRef({ frame: 0, speed: 0 });

  function stopScroll() {
    cancelAnimationFrame(scrolling.current.frame);
    scrolling.current.frame = 0;
  }
  useEffect(() => stopScroll, []);
  function autoScroll(e: DragEvent) {
    if (!draggedLayerId || !scrollport.current) return;
    const { top, bottom } = scrollport.current.getBoundingClientRect();
    const dy = e.clientY - Math.max(top + 38, Math.min(bottom - 38, e.clientY));
    const state = scrolling.current;
    state.speed = Math.sign(dy) * Math.min(14, Math.ceil(Math.abs(dy) / 3));
    if (!dy) return stopScroll();
    function tick() {
      if (!scrollport.current) return stopScroll();
      scrollport.current.scrollTop += state.speed;
      state.frame = requestAnimationFrame(tick);
    }
    if (!state.frame) state.frame = requestAnimationFrame(tick);
  }
  function finishDrag() {
    stopScroll();
    setDraggedLayerId(null);
    setDropTarget(null);
  }
  function choose(id: string, e: MouseEvent) {
    const anchor = selectedIds[0];
    const toggle = e.ctrlKey || e.metaKey;
    if (e.shiftKey && anchor) {
      const visible: string[] = [];
      function visit(list: CanvasNode[]) {
        for (const n of [...list].reverse()) {
          visible.push(n.id);
          if (n.children && expandedIds[n.id] !== false) visit(n.children);
        }
      }
      visit(nodes);
      const a = visible.indexOf(anchor),
        b = visible.indexOf(id);
      if (a >= 0 && b >= 0) {
        const range = visible.slice(Math.min(a, b), Math.max(a, b) + 1);
        onSetSelectedIds([...(toggle ? selectedIds : [anchor]), ...range]);
        return;
      }
    }
    onSetSelectedIds(
      !toggle
        ? [id]
        : selectedIds.includes(id)
          ? selectedIds.filter((key) => key !== id)
          : [...selectedIds, id]
    );
  }
  function dropEvents(id: string | null, position: (e: DragEvent<HTMLDivElement>) => Insertion) {
    return {
      onDragOver(e: DragEvent<HTMLDivElement>) {
        if (!draggedLayerId) return;
        e.preventDefault();
        e.stopPropagation();
        const pos = position(e);
        e.dataTransfer.dropEffect = 'move';
        setDropTarget((prev) => (prev?.id === id && prev.pos === pos ? prev : { id, pos }));
      },
      onDrop(e: DragEvent<HTMLDivElement>) {
        if (!draggedLayerId) return;
        e.preventDefault();
        e.stopPropagation();
        onReorderLayer(draggedLayerId, id, position(e));
        finishDrag();
      },
    };
  }
  function marker(depth: number, bottom = false) {
    return (
      <span
        className="pointer-events-none absolute z-10 right-2 h-0.5 bg-[var(--accent)]"
        style={{ left: 8 + depth * 13, [bottom ? 'bottom' : 'top']: 0 }}
      >
        <span className="absolute -left-0.5 -top-0.5 size-1.5 rounded-full bg-[var(--accent)]" />
      </span>
    );
  }
  function edge(id: string | null, pos: 'first' | 'last', depth: number) {
    const root = id === null;
    return (
      <div
        data-testid={'layer-' + pos + '-' + (id ?? 'root')}
        {...dropEvents(id, () => pos)}
        className={'relative ' + (root ? (pos === 'first' ? 'h-2' : 'min-h-7 flex-1') : 'h-1.5')}
      >
        {dropTarget?.id === id && dropTarget.pos === pos && marker(depth)}
      </div>
    );
  }

  useEffect(() => {
    const map = scene(nodes);
    const expand: Record<string, boolean> = {};
    for (const id of selectedIds)
      for (let p = map.get(id)?.parent; p; p = p.parent) expand[p.node.id] = true;
    if (Object.keys(expand).length) setExpandedIds((prev) => ({ ...prev, ...expand }));
  }, [selectedIds]);

  useEffect(() => {
    if (activeTab === 'capas' && selectedIds.length === 1)
      selectedRow.current?.scrollIntoView({ block: 'nearest' });
  }, [selectedIds, activeTab, expandedIds, isOpen]);

  if (!isOpen) {
    return (
      <div className="border-r border-[var(--border-hairline)] bg-[var(--bg-panel)] flex flex-col items-center py-2 px-1 shrink-0 z-10">
        <button
          type="button"
          data-testid="btn-toggle-left-panel"
          onClick={onToggleOpen}
          title="Expandir panel izquierdo"
          className="rounded-[4px] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
        >
          <PanelLeftOpen className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const startResize = (e: MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const onMove = (ev: globalThis.MouseEvent) => {
      onWidthChange(Math.min(420, Math.max(200, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportCaptureFile(file);
      e.target.value = '';
    }
  };

  const renderLayerRow = (node: CanvasNode, depth = 0) => {
    const hasChildren = Boolean(node.children && node.children.length > 0);
    const isExpanded = expandedIds[node.id] ?? true;
    const showChildren =
      isExpanded && (hasChildren || node.type === 'group' || node.type === 'frame');
    const isSelected = selectedIds.includes(node.id);
    const Icon = getNodeIcon(node.type);
    const canAcceptInside = node.type === 'frame' || node.type === 'group';

    const position = (e: DragEvent<HTMLDivElement>): Insertion => {
      const rect = e.currentTarget.getBoundingClientRect();
      const y = (e.clientY - rect.top) / rect.height;
      if (!canAcceptInside) return y < 0.5 ? 'before' : 'after';
      return y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'inside';
    };

    const isDropHere = dropTarget?.id === node.id;

    return (
      <div key={node.id}>
        <div
          ref={node.id === selectedIds[0] ? selectedRow : undefined}
          data-testid={`layer-item-${node.id}`}
          draggable={editingId !== node.id}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', node.id);
            setDraggedLayerId(node.id);
            if (!isSelected) onSetSelectedIds([node.id]);
          }}
          onDragEnd={finishDrag}
          {...dropEvents(node.id, position)}
          role="treeitem"
          aria-level={depth + 1}
          aria-expanded={hasChildren ? isExpanded : undefined}
          aria-selected={isSelected}
          onClick={(e) => choose(node.id, e)}
          onContextMenu={(e) => {
            e.preventDefault();
            onContextMenuLayer(node.id, e);
          }}
          onDoubleClick={() => {
            setEditingId(node.id);
            setEditingName(node.name);
          }}
          style={{ paddingLeft: `${8 + depth * 13}px` }}
          className={`group relative flex h-7 items-center justify-between pr-2 cursor-pointer text-[12px] transition-colors ${
            isSelected
              ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
              : 'text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]'
          } ${!node.visible ? 'opacity-45' : ''} ${
            isDropHere && dropTarget.pos === 'inside'
              ? 'ring-1 ring-inset ring-[var(--accent)]'
              : ''
          }`}
        >
          {isDropHere && dropTarget.pos === 'before' && marker(depth)}
          {isDropHere && dropTarget.pos === 'inside' && marker(depth + 1, true)}
          {isDropHere && dropTarget.pos === 'after' && !showChildren && marker(depth, true)}

          {isSelected && (
            <span className="absolute left-0 top-0 bottom-0 w-[2px] bg-[var(--accent)]" />
          )}

          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {hasChildren ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleExpand(node.id);
                }}
                className="p-0.5 text-[var(--text-subtle)] hover:text-[var(--text-primary)]"
              >
                {isExpanded ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
              </button>
            ) : (
              <span className="w-4 shrink-0" />
            )}

            <Icon
              className={`h-3.5 w-3.5 shrink-0 ${
                isSelected ? 'text-[var(--accent-soft)]' : 'text-[var(--text-subtle)]'
              }`}
            />

            {editingId === node.id ? (
              <input
                autoFocus
                value={editingName}
                onChange={(e) => setEditingName(e.target.value)}
                onBlur={() => {
                  if (editingName.trim()) {
                    onUpdateNode(node.id, { name: editingName.trim() }, true);
                  }
                  setEditingId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (editingName.trim()) {
                      onUpdateNode(node.id, { name: editingName.trim() }, true);
                    }
                    setEditingId(null);
                  } else if (e.key === 'Escape') {
                    setEditingId(null);
                  }
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-full rounded bg-[var(--bg-input)] px-1 py-0.5 text-[12px] text-[var(--text-primary)] border border-[var(--accent)] focus:outline-none"
              />
            ) : (
              <span className="truncate font-normal">{node.name}</span>
            )}
          </div>

          <div
            className={`flex items-center gap-1 ml-1 ${
              !node.visible || node.locked ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            } transition-opacity`}
          >
            <button
              type="button"
              data-testid={`layer-visibility-toggle-${node.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onUpdateNode(node.id, { visible: !node.visible }, true);
              }}
              title={node.visible ? 'Ocultar capa' : 'Mostrar capa'}
              className="rounded p-0.5 hover:bg-[var(--bg-page)] text-[var(--text-muted)]"
            >
              {node.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            </button>
            <button
              type="button"
              data-testid={`layer-lock-toggle-${node.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onUpdateNode(node.id, { locked: !node.locked }, true);
              }}
              title={node.locked ? 'Desbloquear capa' : 'Bloquear capa'}
              className="rounded p-0.5 hover:bg-[var(--bg-page)] text-[var(--text-muted)]"
            >
              {node.locked ? (
                <Lock className="h-3 w-3 text-[var(--accent-soft)]" />
              ) : (
                <Unlock className="h-3 w-3" />
              )}
            </button>
          </div>
        </div>

        {showChildren && (
          <div className="relative">
            <div
              className="absolute top-0 bottom-0 w-px bg-[var(--border-hairline)]"
              style={{ left: `${16 + depth * 13}px` }}
            />
            {edge(node.id, 'first', depth + 1)}
            {[...(node.children ?? [])].reverse().map((child) => renderLayerRow(child, depth + 1))}
            {edge(node.id, 'last', depth + 1)}
            {isDropHere && dropTarget.pos === 'after' && marker(depth, true)}
          </div>
        )}
      </div>
    );
  };

  const renderFileNode = (fileNode: ProjectFileNode, depth = 0) => {
    const isFolder = fileNode.kind === 'folder';
    const isOpenFolder = expandedIds[fileNode.id] ?? true;
    const isSelectedFile = selectedFilePath === fileNode.path;

    return (
      <div key={fileNode.id}>
        <div
          onClick={() => {
            if (isFolder) toggleExpand(fileNode.id);
            else onSelectFile(fileNode.path);
          }}
          style={{ paddingLeft: `${10 + depth * 12}px` }}
          className={`flex h-7 items-center gap-1.5 pr-2 cursor-pointer text-[12px] transition-colors ${
            isSelectedFile
              ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
              : 'text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          {isFolder ? (
            isOpenFolder ? (
              <FolderOpen className="h-3.5 w-3.5 text-[var(--accent-soft)] shrink-0" />
            ) : (
              <Folder className="h-3.5 w-3.5 text-[var(--text-subtle)] shrink-0" />
            )
          ) : (
            <FileCode2 className="h-3.5 w-3.5 text-[var(--text-subtle)] shrink-0" />
          )}
          <span className="truncate">{fileNode.name}</span>
        </div>
        {isFolder && isOpenFolder && fileNode.children?.map((c) => renderFileNode(c, depth + 1))}
      </div>
    );
  };

  return (
    <aside
      style={{ width: `${width}px` }}
      className="relative border-r border-[var(--border-hairline)] bg-[var(--bg-panel)] flex flex-col shrink-0 z-10 select-none transition-[width] duration-75"
    >
      {/* Cabecera de pestañas */}
      <div className="flex h-9 items-center justify-between border-b border-[var(--border-hairline)] px-2">
        <div className="flex items-center gap-0.5 overflow-x-auto">
          {(
            [
              { id: 'capas', label: 'Capas' },
              { id: 'activos', label: 'Activos' },
              { id: 'capturas', label: 'Capturas' },
              ...(workspaceMode === 'proyecto'
                ? ([{ id: 'archivos', label: 'Archivos' }] as const)
                : []),
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`leftpanel-tab-${tab.id}`}
                onClick={() => onTabChange(tab.id)}
                className={`rounded-[4px] px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--bg-panel-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          data-testid="btn-toggle-left-panel"
          onClick={onToggleOpen}
          title="Contraer panel izquierdo"
          className="rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Contenido */}
      <div
        ref={scrollport}
        className="flex-1 overflow-y-auto pt-1.5"
        onDragOverCapture={autoScroll}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) {
            stopScroll();
            setDropTarget(null);
          }
        }}
      >
        {activeTab === 'capas' && (
          <div
            className="flex min-h-full flex-col"
            data-testid="layer-tree"
            role="tree"
            aria-label="Capas"
            aria-multiselectable="true"
          >
            <div className="px-3 py-1 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
                Árbol de Escena
              </span>
              <span className="font-mono text-[10px] text-[var(--text-subtle)]">
                Arrastra para ordenar
              </span>
            </div>
            {edge(null, 'first', 0)}
            {[...nodes].reverse().map((node) => renderLayerRow(node, 0))}
            {edge(null, 'last', 0)}
          </div>
        )}

        {activeTab === 'activos' && (
          <div className="px-2.5 space-y-3">
            <div>
              <div className="px-0.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
                Componentes Reutilizables
              </div>
              <div className="space-y-1.5 mt-1">
                {[
                  ...[...scene(nodes).values()]
                    .filter((i) => i.node.reusable)
                    .map(({ node, box }) => ({
                      id: node.id,
                      name: node.name,
                      category: 'Proyecto',
                      description: 'Copia independiente del proyecto',
                      nodeTemplate: { ...node, ...box },
                    })),
                  ...SAMPLE_ASSETS,
                ].map((asset) => (
                  <div
                    key={asset.id}
                    className="group flex items-center justify-between rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-page)] p-2 hover:border-[var(--accent)]/50 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Component className="h-3 w-3 text-[var(--accent-soft)] shrink-0" />
                        <span className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                          {asset.name}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[10px] text-[var(--text-muted)]">
                        {asset.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onInsertAsset(asset)}
                      title="Insertar en el lienzo"
                      className="ml-2 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-1 text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--accent-soft)]"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'capturas' && (
          <div className="px-2.5 space-y-2.5">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[6px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-page)] px-3 py-4 text-center hover:border-[var(--accent)] transition-colors">
              <Upload className="h-4 w-4 text-[var(--accent-soft)]" />
              <span className="text-[11px] font-medium text-[var(--text-primary)]">
                Importar imagen local
              </span>
              <span className="text-[10px] text-[var(--text-muted)]">
                PNG, JPG, WebP o Ctrl+V en lienzo
              </span>
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>

            <div className="pt-1">
              <div className="px-0.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
                Capturas Recientes ({captures.length})
              </div>
              <div className="space-y-2 mt-1">
                {captures.map((cap) => (
                  <div
                    key={cap.id}
                    className="overflow-hidden rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-page)]"
                  >
                    <div className="h-24 w-full overflow-hidden bg-black/20 border-b border-[var(--border-hairline)]">
                      <img
                        src={cap.dataUrl}
                        alt={cap.name}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="p-2 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <div className="min-w-0">
                          <div className="truncate text-[11px] font-medium text-[var(--text-primary)]">
                            {cap.name}
                          </div>
                          <div className="font-mono text-[10px] text-[var(--text-muted)]">
                            {cap.dimensions} · {cap.createdAt}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onPlaceCaptureOnCanvas(cap)}
                          className="ml-2 shrink-0 rounded-[4px] bg-[var(--bg-panel-elevated)] px-2 py-1 text-[10px] font-medium text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-[var(--accent)]"
                        >
                          Colocar
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onAnalyze(cap)}
                        data-testid={'analyze-' + cap.id}
                        className="w-full rounded bg-[var(--accent-muted)] py-1.5 text-[11px] font-medium text-[var(--accent-soft)] hover:brightness-125"
                      >
                        Detectar regiones
                      </button>
                      {cap.palette.length > 0 && (
                        <div className="flex items-center gap-1 pt-0.5">
                          {cap.palette.map((hex) => (
                            <span
                              key={hex}
                              title={`Color extraído: ${hex}`}
                              style={{ backgroundColor: hex }}
                              className="h-3.5 w-3.5 rounded-[2px] border border-white/15"
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'archivos' && (
          <div>
            <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-subtle)]">
              Explorador de Archivos
            </div>
            {projectFiles.map((f) => renderFileNode(f, 0))}
          </div>
        )}
      </div>

      {/* Manejador de redimensión horizontal */}
      <div
        onMouseDown={startResize}
        title="Arrastrar para cambiar ancho del panel"
        className="absolute top-0 right-0 bottom-0 w-1 cursor-ew-resize hover:bg-[var(--accent)]/60 transition-colors"
      />
    </aside>
  );
}
