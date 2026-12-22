import type { ProjectDocument } from '../types/editor';
import { MAX_ZOOM, MIN_ZOOM } from '../core/project';
import { createStore } from './store';

/** Zoom y posición de cada documento. Va aparte para que moverse no toque el proyecto. */
export interface CanvasView {
  zoom: number;
  x: number;
  y: number;
}
export const views = createStore<Record<string, CanvasView>>({});

export const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

export function setView(id: string, view: CanvasView) {
  const old = views.get()[id];
  if (old && old.zoom === view.zoom && old.x === view.x && old.y === view.y) return;
  views.set({ [id]: view });
}
/** Recupera la vista con la que se guardó el proyecto. Si no tenía, se encaja al abrirlo. */
export function adoptView({ id, zoom, pan, viewInitialized }: ProjectDocument) {
  if (viewInitialized && !views.get()[id]) setView(id, { zoom, x: pan.x, y: pan.y });
}
export function withView(doc: ProjectDocument): ProjectDocument {
  const view = views.get()[doc.id];
  return view
    ? { ...doc, zoom: view.zoom, pan: { x: view.x, y: view.y }, viewInitialized: true }
    : doc;
}
