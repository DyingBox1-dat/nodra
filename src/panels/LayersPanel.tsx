import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import {
  Box,
  ChevronRight,
  Circle,
  Eye,
  EyeOff,
  Group,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  MousePointerClick,
  PenTool,
  Square,
  Tag,
  TextCursorInput,
  Type,
  Unlock,
  type LucideIcon,
} from 'lucide-react';
import type { CanvasNode, NodeType } from '../types/editor';
import { scene, type Insertion } from '../core/geometry';
import { canHaveChildren } from '../core/node';
import { reveal } from '../canvas/camera';
import { canvas } from '../state/canvas';
import { ui } from '../state/ui';
import {
  committedNodes,
  moveLayer,
  selectAll,
  selectedIds,
  updateNode,
  useNodes,
  useWorkspace,
} from '../state/workspace';

/** Alto fijo de cada fila: permite dibujar solo las que se ven. */
const ROW = 28;
const INDENT = 14;
const EXTRA_ROWS = 8;

const ICONS: Record<NodeType, LucideIcon> = {
  frame: Box,
  group: Group,
  input: TextCursorInput,
  textarea: TextCursorInput,
  select: TextCursorInput,
  checkbox: TextCursorInput,
  button: MousePointerClick,
  tags: Tag,
  text: Type,
  rectangle: Square,
  ellipse: Circle,
  vector: PenTool,
  brush: PenTool,
  image: ImageIcon,
  annotation: MessageSquare,
};

interface RowData {
  node: CanvasNode;
  depth: number;
  parent?: RowData;
  open: boolean;
}
/** Filas visibles de arriba abajo: primero lo que está más al frente. */
function rowsOf(nodes: CanvasNode[], closed: ReadonlySet<string>) {
  const rows: RowData[] = [];
  function visit(list: CanvasNode[], depth: number, parent?: RowData) {
    for (let i = list.length - 1; i >= 0; i--) {
      const node = list[i];
      const row = { node, depth, parent, open: !closed.has(node.id) };
      rows.push(row);
      if (row.open && node.children?.length) visit(node.children, depth + 1, row);
    }
  }
  visit(nodes, 0);
  return rows;
}

interface Drop {
  id: string | null;
  position: Insertion;
  depth: number;
  /** Altura de la marca. Sin ella se resalta la fila entera. */
  line?: number;
}
/** Dónde caería una capa soltada en ese punto de la lista. */
function dropAt(rows: RowData[], x: number, y: number): Drop {
  if (y < 0) return { id: null, position: 'first', depth: 0, line: 0 };
  const index = Math.floor(y / ROW);
  const row = rows[index];
  if (!row) return { id: null, position: 'last', depth: 0, line: rows.length * ROW };
  const { node, depth, open } = row;
  const part = (y % ROW) / ROW;
  if (canHaveChildren(node.type) && part > 0.25 && part < 0.75)
    return { id: node.id, position: 'inside', depth: depth + 1 };
  if (part < 0.5) return { id: node.id, position: 'before', depth, line: index * ROW };
  const line = (index + 1) * ROW;
  if (open && node.children?.length)
    return { id: node.id, position: 'first', depth: depth + 1, line };
  // Al final de un grupo, mover el ratón a la izquierda saca la capa de él.
  const lowest = rows[index + 1]?.depth ?? 0;
  const wanted = Math.max(lowest, Math.floor((x - 20) / INDENT));
  let target = row;
  while (target.parent && target.depth > wanted) target = target.parent;
  return { id: target.node.id, position: 'after', depth: target.depth, line };
}

export function LayersPanel() {
  const nodes = useNodes();
  const chosen = useWorkspace(selectedIds);
  const docId = useWorkspace((s) => s.activeId);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [view, setView] = useState({ top: 0, height: 600 });
  const port = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; x: number; y: number; state: 'ready' | 'moving' | 'off' }>(
    null
  );
  const scrolling = useRef(0);
  /** Última fila elegida con un clic normal: el otro extremo al elegir con Mayús. */
  const anchor = useRef<string | null>(null);
  /** La selección se hizo aquí, así que el lienzo es quien debe moverse. */
  const local = useRef(false);

  const rows = useMemo(() => rowsOf(nodes, closed), [nodes, closed]);
  const selected = useMemo(() => new Set(chosen), [chosen]);

  useLayoutEffect(() => {
    const element = port.current!;
    const measure = () => setView({ top: element.scrollTop, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Una selección hecha en el lienzo se despliega y se trae a la vista.
  useEffect(() => {
    const own = local.current;
    local.current = false;
    const map = scene(committedNodes());
    const parents = new Set<string>();
    for (const id of chosen)
      for (let up = map.get(id)?.parent; up; up = up.parent) parents.add(up.node.id);
    setClosed((now) =>
      [...parents].some((id) => now.has(id))
        ? new Set([...now].filter((id) => !parents.has(id)))
        : now
    );
    if (own || !chosen.length) return;
    const frame = requestAnimationFrame(() => {
      const element = port.current;
      const index = rowsOf(committedNodes(), new Set()).findIndex((r) => r.node.id === chosen[0]);
      if (!element || index < 0) return;
      const row = element.querySelector(`[data-row="${CSS.escape(chosen[0])}"]`);
      if (row) row.scrollIntoView({ block: 'nearest' });
      else element.scrollTop = index * ROW - element.clientHeight / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, [chosen, docId]);

  // Escape cancela el arrastre esté donde esté el foco.
  useEffect(() => {
    const cancel = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || drag.current?.state !== 'moving') return;
      event.preventDefault();
      event.stopPropagation();
      drag.current.state = 'off';
      cancelAnimationFrame(scrolling.current);
      setDrop(null);
    };
    window.addEventListener('keydown', cancel, true);
    return () => {
      window.removeEventListener('keydown', cancel, true);
      cancelAnimationFrame(scrolling.current);
    };
  }, []);

  function choose(id: string, { shiftKey, ctrlKey, metaKey }: MouseEvent | PointerEvent) {
    local.current = true;
    const toggle = ctrlKey || metaKey;
    const from = rows.findIndex((r) => r.node.id === anchor.current);
    const to = rows.findIndex((r) => r.node.id === id);
    if (shiftKey && from >= 0 && to >= 0) {
      const range = rows.slice(Math.min(from, to), Math.max(from, to) + 1).map((r) => r.node.id);
      return selectAll(toggle ? [...chosen, ...range] : [anchor.current!, ...range]);
    }
    anchor.current = id;
    if (!toggle) selectAll([id]);
    else selectAll(selected.has(id) ? chosen.filter((s) => s !== id) : [...chosen, id]);
    const item = scene(committedNodes()).get(id);
    if (item && !toggle) reveal(item.box);
  }
  const toggleRow = (id: string) =>
    setClosed((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /* ------------------------------------------------------- Arrastrar --- */

  function down(event: PointerEvent) {
    const id = rowId(event);
    if (event.button || !id || (event.target as Element).closest('button, input')) return;
    drag.current = { id, x: event.clientX, y: event.clientY, state: 'ready' };
  }
  function place(x: number, y: number) {
    const box = port.current!.getBoundingClientRect();
    const next = dropAt(rows, x - box.left, y - box.top + port.current!.scrollTop);
    // Una capa no puede caer dentro de sí misma.
    const moving = new Set(selected.has(drag.current!.id) ? chosen : [drag.current!.id]);
    let invalid = false;
    for (let up = rows.find((r) => r.node.id === next.id); up; up = up.parent)
      invalid ||=
        moving.has(up.node.id) && (up.node.id !== next.id || /inside|first/.test(next.position));
    setDrop(invalid ? null : next);
  }
  function move(event: PointerEvent) {
    const now = drag.current;
    if (!now || now.state === 'off') return;
    const { clientX: x, clientY: y } = event;
    if (now.state === 'ready') {
      if (Math.hypot(x - now.x, y - now.y) < 4) return;
      now.state = 'moving';
      event.currentTarget.setPointerCapture(event.pointerId);
      if (!selected.has(now.id)) choose(now.id, event);
    }
    place(x, y);
    cancelAnimationFrame(scrolling.current);
    const box = port.current!.getBoundingClientRect();
    const distance = y < box.top + ROW ? y - box.top - ROW : Math.max(0, y - box.bottom + ROW);
    if (!distance) return;
    const speed = Math.sign(distance) * Math.min(14, Math.ceil(Math.abs(distance) / 3));
    const tick = () => {
      if (drag.current?.state !== 'moving') return;
      port.current!.scrollTop += speed;
      place(x, y);
      scrolling.current = requestAnimationFrame(tick);
    };
    scrolling.current = requestAnimationFrame(tick);
  }
  function up(event: PointerEvent) {
    const now = drag.current;
    drag.current = null;
    cancelAnimationFrame(scrolling.current);
    if (!now || now.state === 'ready') return;
    if (drop && now.state === 'moving' && event.type === 'pointerup') {
      local.current = true;
      moveLayer(now.id, drop.id, drop.position);
    }
    setDrop(null);
    // El clic que llega al soltar no debe cambiar la selección.
    const stop = (e: Event) => e.stopPropagation();
    window.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', stop, true));
  }

  /* --------------------------------------------------------- Teclado --- */

  function keyDown(event: KeyboardEvent) {
    if (event.target !== event.currentTarget) return;
    const index = rows.findIndex((r) => r.node.id === chosen.at(-1));
    const row = rows[index];
    const go = (next: number) => {
      const target = rows[Math.min(rows.length - 1, Math.max(0, next))];
      if (!target) return;
      local.current = true;
      selectAll(event.shiftKey ? [...chosen, target.node.id] : [target.node.id]);
      if (!event.shiftKey) anchor.current = target.node.id;
      const top = Math.max(0, next) * ROW;
      const element = port.current!;
      if (top < element.scrollTop) element.scrollTop = top;
      else if (top + ROW > element.scrollTop + element.clientHeight)
        element.scrollTop = top + ROW - element.clientHeight;
    };
    if (event.key === 'ArrowDown') go(index + 1);
    else if (event.key === 'ArrowUp') go(index - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(rows.length - 1);
    else if (event.key === 'F2' && row) setRenaming(row.node.id);
    else if (event.key === 'ArrowRight' && row?.node.children?.length)
      if (row.open) go(index + 1);
      else toggleRow(row.node.id);
    else if (event.key === 'ArrowLeft' && row)
      if (row.open && row.node.children?.length) toggleRow(row.node.id);
      else if (row.parent) go(rows.indexOf(row.parent));
      else return;
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  const first = Math.max(0, Math.floor(view.top / ROW) - EXTRA_ROWS);
  const last = Math.ceil((view.top + view.height) / ROW) + EXTRA_ROWS;
  return (
    <div
      ref={port}
      className="min-h-0 flex-1 overflow-y-auto"
      onScroll={(e) => {
        const { scrollTop: top, clientHeight: height } = e.currentTarget;
        // Solo hace falta redibujar al pasar de una fila a otra.
        setView((now) =>
          Math.floor(now.top / ROW) === Math.floor(top / ROW) && now.height === height
            ? now
            : { top, height }
        );
      }}
    >
      {!nodes.length && (
        <p className="empty">Aquí verás las capas. Dibuja algo o importa una captura.</p>
      )}
      <div
        hidden={!nodes.length}
        role="tree"
        tabIndex={0}
        aria-label="Capas"
        aria-multiselectable="true"
        data-testid="layer-tree"
        className="layer-tree"
        data-dragging={drop ? true : undefined}
        style={{ height: rows.length * ROW + ROW }}
        onKeyDown={keyDown}
        onMouseDown={(e) => {
          if ((e.target as Element).closest('input')) return;
          // El foco se queda en el lienzo, para que las flechas muevan la capa.
          e.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur?.();
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClick={(e) => {
          const id = rowId(e);
          if (!id) selectAll([]);
          else if (!(e.target as Element).closest('button, input')) choose(id, e);
        }}
        onDoubleClick={(e) => {
          if (!(e.target as Element).closest('button, input')) setRenaming(rowId(e));
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          const id = rowId(e);
          if (!id) return;
          if (!selected.has(id)) choose(id, e);
          ui.set({ menu: { x: e.clientX, y: e.clientY } });
        }}
        onPointerOver={(e) => {
          if (!drag.current) canvas.set({ hover: rowId(e) });
        }}
        onPointerLeave={() => canvas.set({ hover: null })}
      >
        {rows.slice(first, last).map((row, i) => (
          <LayerRow
            key={row.node.id}
            node={row.node}
            depth={row.depth}
            open={row.open}
            top={(first + i) * ROW}
            selected={selected.has(row.node.id)}
            inside={drop?.position === 'inside' && drop.id === row.node.id}
            renaming={renaming === row.node.id}
            onToggle={toggleRow}
            onRename={setRenaming}
          />
        ))}
        {drop?.line !== undefined && (
          <div className="drop-line" style={{ top: drop.line, left: 10 + drop.depth * INDENT }} />
        )}
      </div>
    </div>
  );
}
const rowId = (event: { target: EventTarget }) =>
  (event.target as Element).closest('[data-row]')?.getAttribute('data-row') ?? null;

const LayerRow = memo(function LayerRow({
  node,
  depth,
  open,
  top,
  selected,
  inside,
  renaming,
  onToggle,
  onRename,
}: {
  node: CanvasNode;
  depth: number;
  open: boolean;
  top: number;
  selected: boolean;
  inside: boolean;
  renaming: boolean;
  onToggle: (id: string) => void;
  onRename: (id: string | null) => void;
}) {
  const Icon = ICONS[node.type];
  const parent = !!node.children?.length;
  const rename = (name: string) => {
    if (name.trim() && name.trim() !== node.name) updateNode(node.id, { name: name.trim() });
    onRename(null);
  };
  return (
    <div
      role="treeitem"
      aria-level={depth + 1}
      aria-selected={selected}
      aria-expanded={parent ? open : undefined}
      data-testid={'layer-item-' + node.id}
      data-row={node.id}
      data-hidden={!node.visible || undefined}
      data-inside={inside || undefined}
      className="layer-row"
      style={{ top, paddingLeft: 6 + depth * INDENT }}
    >
      {parent ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label={open ? 'Contraer' : 'Desplegar'}
          onClick={() => onToggle(node.id)}
        >
          <ChevronRight className={'size-3 ' + (open ? 'rotate-90' : '')} />
        </button>
      ) : (
        <span className="w-4.5 shrink-0" />
      )}
      <Icon className="size-3.5 shrink-0 text-subtle" />
      {renaming ? (
        <input
          autoFocus
          aria-label="Nombre de la capa"
          defaultValue={node.name}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => rename(e.currentTarget.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') onRename(null);
          }}
        />
      ) : (
        <span className="min-w-0 flex-1 truncate">{node.name}</span>
      )}
      <button
        type="button"
        tabIndex={-1}
        data-testid={'layer-visibility-toggle-' + node.id}
        data-on={!node.visible || undefined}
        title={node.visible ? 'Ocultar capa' : 'Mostrar capa'}
        aria-label={node.visible ? 'Ocultar capa' : 'Mostrar capa'}
        className="layer-action"
        onClick={() => updateNode(node.id, { visible: !node.visible })}
      >
        {node.visible ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
      </button>
      <button
        type="button"
        tabIndex={-1}
        data-testid={'layer-lock-toggle-' + node.id}
        data-on={node.locked || undefined}
        title={node.locked ? 'Desbloquear capa' : 'Bloquear capa'}
        aria-label={node.locked ? 'Desbloquear capa' : 'Bloquear capa'}
        className="layer-action"
        onClick={() => updateNode(node.id, { locked: !node.locked })}
      >
        {node.locked ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}
      </button>
    </div>
  );
});
