import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { isLight } from '../core/color';
import { scene } from '../core/geometry';
import { canvas, useCanvas } from '../state/canvas';
import { usePaint } from '../state/paint';
import { shallow, useStore } from '../state/store';
import { ui, useUi } from '../state/ui';
import { views } from '../state/views';
import { activeDocument, liveNodes, select, selectedIds, useWorkspace } from '../state/workspace';
import { IconButton } from '../ui/controls';
import { actualSize, currentView, fitView, setCanvasArea, zoomBy } from './camera';
import { Compare } from './Compare';
import { ContextBar } from './ContextBar';
import {
  cancelGesture,
  doublePress,
  endGesture,
  gestureActive,
  hoverAt,
  layerAt,
  moveGesture,
  press,
  startPan,
  startSizing,
  startZoom,
  wheel,
} from './gestures';
import { LayerView, PreviewMode } from './LayerView';
import { Overlay } from './Overlay';
import { Rulers } from './Rulers';
import { SelectionToolbar } from './SelectionToolbar';

/** Todas las capas. Solo se vuelven a dibujar las que cambian. */
const Layers = memo(function Layers() {
  const nodes = useWorkspace(liveNodes);
  const live = useUi((state) => state.preview);
  return (
    <PreviewMode.Provider value={live}>
      {nodes.map((node) => (
        <LayerView key={node.id} node={node} />
      ))}
    </PreviewMode.Provider>
  );
});

/** Separación de la cuadrícula: siempre entre 14 y 28 píxeles en pantalla. */
const gridStep = (zoom: number) => 20 * zoom * 2 ** Math.ceil(Math.log2(14 / (20 * zoom)));

/**
 * El lienzo. Desplazar y acercar escriben directamente la posición en la página,
 * sin volver a dibujar nada con React, así que cuesta lo mismo con 10 capas que
 * con 1000.
 */
export function Canvas() {
  const area = useRef<HTMLElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const floating = useRef<HTMLDivElement>(null);
  /** El botón derecho se usó para otra cosa y no debe abrir el menú. */
  const skipMenu = useRef(false);
  const { id, width, height, background } = useWorkspace((state) => {
    const doc = activeDocument(state);
    return {
      id: doc?.id ?? '',
      width: doc?.artboardWidth ?? 0,
      height: doc?.artboardHeight ?? 0,
      background: doc?.background ?? 'transparent',
    };
  }, shallow);
  const grid = useUi((state) => state.grid);
  const cursor = useCursor();

  useLayoutEffect(() => {
    const element = area.current;
    if (!element) return;
    setCanvasArea(element);
    const place = () => {
      const { zoom, x, y } = currentView();
      const move = `translate(${x}px, ${y}px)`;
      stage.current!.style.transform = `${move} scale(${zoom})`;
      board.current!.style.transform = move;
      board.current!.style.width = `${width * zoom}px`;
      board.current!.style.height = `${height * zoom}px`;
      board.current!.style.setProperty('--grid', `${gridStep(zoom)}px`);
      const style = floating.current!.style;
      style.setProperty('--x', `${x}px`);
      style.setProperty('--y', `${y}px`);
      style.setProperty('--z', String(zoom));
    };
    const show = () => {
      if (id && !views.get()[id] && element.clientWidth) fitView();
      place();
    };
    show();
    const stop = views.subscribe(place);
    const resized = new ResizeObserver(show);
    resized.observe(element);
    // React escucha la rueda sin poder frenar el zoom de la propia página.
    const roll = (event: WheelEvent) => {
      if ((event.target as Element).closest('[data-ui]')) return;
      event.preventDefault();
      wheel(event);
    };
    element.addEventListener('wheel', roll, { passive: false });
    return () => {
      stop();
      resized.disconnect();
      element.removeEventListener('wheel', roll);
      setCanvasArea(null);
    };
  }, [id, width, height]);

  useEffect(() => {
    const leave = () => {
      canvas.set({ key: null, hover: null });
      cancelGesture();
    };
    window.addEventListener('blur', leave);
    return () => window.removeEventListener('blur', leave);
  }, []);

  function down(e: PointerEvent<HTMLElement>) {
    const event = e.nativeEvent;
    const target = event.target as Element;
    if (target.closest('[data-ui]')) return;
    skipMenu.current = false;
    const { tool, preview, compare } = ui.get();
    const { key } = canvas.get();
    if (!gestureActive()) {
      if (event.button === 1 || (event.button === 0 && (key === 'pan' || tool === 'hand'))) {
        e.preventDefault();
        startPan(event);
      } else if (event.button === 0 && (key === 'zoom' || tool === 'zoom')) startZoom(event);
      else if (event.button === 2 && event.altKey && tool === 'brush' && !preview && !compare) {
        skipMenu.current = true;
        const rect = e.currentTarget.getBoundingClientRect();
        startSizing(event, { x: event.clientX - rect.left, y: event.clientY - rect.top });
      } else if (event.button === 0) {
        // Lo que se estaba escribiendo se aplica a la capa a la que pertenece.
        if (!preview && document.activeElement instanceof HTMLElement)
          document.activeElement.blur();
        press(event);
      }
    }
    if (gestureActive()) e.currentTarget.setPointerCapture(event.pointerId);
  }

  function menu(e: MouseEvent<HTMLElement>) {
    if ((e.target as Element).closest('input, textarea, [data-ui]')) return;
    e.preventDefault();
    if (skipMenu.current || gestureActive() || ui.get().preview || ui.get().compare) {
      skipMenu.current = false;
      return;
    }
    const item = layerAt(e.target);
    const map = scene(liveNodes());
    const chosen = selectedIds();
    let inside = false;
    for (let up = item; up; up = up.parent && map.get(up.parent.node.id))
      inside ||= chosen.includes(up.node.id);
    if (item && !inside) select(item.node.id);
    ui.set({ menu: { x: e.clientX, y: e.clientY } });
  }

  return (
    <main
      ref={area}
      tabIndex={-1}
      aria-label="Lienzo"
      data-region
      data-testid="canvas-viewport"
      className={'canvas ' + cursor}
      onPointerDown={down}
      onPointerMove={(e) => (gestureActive() ? moveGesture(e.nativeEvent) : hoverAt(e.nativeEvent))}
      onPointerUp={(e) => endGesture(e.nativeEvent)}
      onPointerCancel={cancelGesture}
      onPointerLeave={() => canvas.set({ hover: null })}
      onDoubleClick={(e) => doublePress(e.nativeEvent)}
      onContextMenu={menu}
    >
      <div
        ref={board}
        className="board"
        data-grid={grid || undefined}
        data-light={isLight(background) || undefined}
        data-empty={background === 'transparent' || undefined}
        style={{ backgroundColor: background }}
      />
      <div
        ref={stage}
        data-testid="canvas-artboard-root"
        className="stage"
        style={{ width, height }}
      >
        <Layers key={id} />
      </div>
      <div ref={floating} className="floating">
        <Compare />
        <div className="overlay">
          <Overlay />
        </div>
        <SelectionToolbar />
        <BrushSize />
      </div>
      <Rulers host={area} />
      <ContextBar />
      <ZoomControls />
    </main>
  );
}

function useCursor() {
  const tool = useUi((s) => (s.preview ? 'select' : s.tool));
  const picking = usePaint((s) => s.picking);
  const { key, gesture } = useCanvas(({ key, gesture }) => ({ key, gesture }), shallow);
  if (gesture === 'pan') return 'cursor-grabbing';
  if (key === 'pan' || tool === 'hand') return 'cursor-grab';
  if (key === 'zoom' || tool === 'zoom') return 'cursor-zoom-in';
  if (gesture === 'move') return 'cursor-move';
  return tool === 'select' && !picking ? 'cursor-default' : 'cursor-crosshair';
}

function ZoomControls() {
  const id = useWorkspace((s) => s.activeId);
  const zoom = useStore(views, (s) => s[id]?.zoom ?? 1);
  const step = (change: number) => zoomBy((Math.round((zoom + change) * 10) / 10 || 0.05) / zoom);
  return (
    <div data-ui className="zoom-controls">
      <IconButton
        icon={Minus}
        label="Alejar"
        data-testid="btn-zoom-out"
        onClick={() => step(-0.1)}
      />
      <button
        type="button"
        data-testid="btn-zoom-reset"
        title="Zoom al 100 % (Ctrl+1)"
        onClick={actualSize}
      >
        {Math.round(zoom * 100)}%
      </button>
      <IconButton icon={Plus} label="Acercar" data-testid="btn-zoom-in" onClick={() => step(0.1)} />
      <IconButton
        icon={Maximize2}
        label="Encajar en pantalla"
        shortcut="Ctrl+0"
        onClick={fitView}
      />
    </div>
  );
}

/** Tamaño real del pincel mientras se cambia con el ratón. */
function BrushSize() {
  const at = useCanvas((s) => s.sizing);
  const { size, shape, front, opacity } = usePaint((s) => s);
  if (!at) return null;
  const side = `calc(var(--z) * ${size}px)`;
  return (
    <div data-testid="brush-preview" className="brush-size" style={{ left: at.x, top: at.y }}>
      <div style={{ width: side, height: side, borderRadius: shape === 'round' ? '50%' : 0 }}>
        <i style={{ background: front.hex, opacity: Math.max(0.15, opacity / 200) }} />
      </div>
      <span>{size} px</span>
    </div>
  );
}
