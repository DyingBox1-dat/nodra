import type { Point2D } from '../types/editor';
import { bounds, scene, type Box } from '../core/geometry';
import { ui } from '../state/ui';
import { clampZoom, setView, views, type CanvasView } from '../state/views';
import { activeDocument, workspace } from '../state/workspace';

/** Grosor de las reglas y márgenes que ocupan las barras flotantes. */
export const RULER = 20;
const MARGIN = { side: 36, top: 60, bottom: 52 };

let area: HTMLElement | null = null;
export const setCanvasArea = (element: HTMLElement | null) => {
  area = element;
};
export const canvasArea = () => area;

export const currentView = (): CanvasView =>
  views.get()[workspace.get().activeId] ?? { zoom: 1, x: 0, y: 0 };
const moveTo = (view: CanvasView) => {
  const { activeId } = workspace.get();
  if (activeId) setView(activeId, view);
};

/** De la ventana al lienzo. */
export function toCanvas(clientX: number, clientY: number): Point2D {
  const rect = area?.getBoundingClientRect();
  const { zoom, x, y } = currentView();
  return rect
    ? { x: (clientX - rect.left - x) / zoom, y: (clientY - rect.top - y) / zoom }
    : { x: 0, y: 0 };
}

export const panBy = (dx: number, dy: number) => {
  const { zoom, x, y } = currentView();
  moveTo({ zoom, x: x + dx, y: y + dy });
};
export const panTo = (x: number, y: number) => moveTo({ zoom: currentView().zoom, x, y });

/** Cambia el zoom sin mover el punto indicado del lienzo. */
export function zoomAt(next: number, anchor: Point2D, from = currentView()) {
  const zoom = clampZoom(next);
  moveTo({
    zoom,
    x: from.x + anchor.x * (from.zoom - zoom),
    y: from.y + anchor.y * (from.zoom - zoom),
  });
}
function visibleArea() {
  if (!area) return null;
  const inset = ui.get().rulers ? RULER : 0;
  return {
    left: inset,
    top: inset,
    width: area.clientWidth - inset,
    height: area.clientHeight - inset,
  };
}
export function zoomBy(factor: number) {
  const view = visibleArea();
  if (!view) return;
  const { zoom, x, y } = currentView();
  zoomAt(zoom * factor, {
    x: (view.left + view.width / 2 - x) / zoom,
    y: (view.top + view.height / 2 - y) / zoom,
  });
}
export const actualSize = () => zoomBy(1 / currentView().zoom);

function fitBox(box: Pick<Box, 'x' | 'y' | 'width' | 'height'>, limit: number) {
  const view = visibleArea();
  if (!view || view.width < 1 || view.height < 1) return;
  const width = Math.max(40, view.width - 2 * MARGIN.side);
  const height = Math.max(40, view.height - MARGIN.top - MARGIN.bottom);
  const zoom = clampZoom(
    Math.min(limit, width / Math.max(box.width, 1), height / Math.max(box.height, 1))
  );
  moveTo({
    zoom,
    x: Math.round(view.left + view.width / 2 - (box.x + box.width / 2) * zoom),
    y: Math.round(view.top + MARGIN.top + height / 2 - (box.y + box.height / 2) * zoom),
  });
}
/** Muestra el lienzo entero y las capas que sobresalen de él. */
export function fitView() {
  const doc = activeDocument();
  if (!doc) return;
  const board = { x: 0, y: 0, width: doc.artboardWidth, height: doc.artboardHeight, rotation: 0 };
  const shown = [...scene(doc.nodes).values()].filter((item) => item.visible);
  fitBox(bounds([board, ...shown.map((item) => item.box)]), 1);
}
/** Acerca lo seleccionado hasta llenar la vista. */
export const fitSelection = (box: Box) => fitBox(bounds([box]), 4);

/** Trae a la vista una capa que se eligió fuera del lienzo, sin cambiar el zoom. */
export function reveal(box: Box) {
  const view = visibleArea();
  if (!view) return;
  const { zoom, x, y } = currentView();
  const { x: bx, y: by, width, height } = bounds([box]);
  const [left, top] = [bx * zoom + x, by * zoom + y];
  const seen =
    left < view.left + view.width - 24 &&
    left + width * zoom > view.left + 24 &&
    top < view.top + view.height - 24 &&
    top + height * zoom > view.top + 24;
  if (!seen)
    moveTo({
      zoom,
      x: Math.round(view.left + view.width / 2 - (bx + width / 2) * zoom),
      y: Math.round(view.top + view.height / 2 - (by + height / 2) * zoom),
    });
}
