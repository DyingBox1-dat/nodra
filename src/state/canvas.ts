import type { NodeType, Point2D } from '../types/editor';
import type { Repair } from '../services/extract';
import type { Rect } from '../services/detection';
import { createStore, useStore } from './store';

/** Lo que pasa en el lienzo mientras se trabaja. No se guarda con el proyecto. */
export interface CanvasState {
  /** Gesto en curso. Mientras dura se ocultan los adornos que estorban. */
  gesture: string | null;
  /** Navegación temporal con Espacio, o Ctrl+Espacio para el zoom. */
  key: 'pan' | 'zoom' | null;
  hover: string | null;
  editing: string | null;
  guides: Partial<Point2D>;
  marquee: Rect | null;
  creation: (Rect & { type: NodeType }) | null;
  /** Puntos de la pluma ya colocados. */
  path: Point2D[];
  stroke: Point2D[] | null;
  /** Dónde se muestra el tamaño del pincel al cambiarlo con el ratón. */
  sizing: Point2D | null;
  /** Zona elegida con la herramienta de recorte. */
  region: Rect | null;
  ellipse: boolean;
  repair: Repair;
  notice: string;
  /** Posición del divisor al comparar, en tanto por ciento. */
  split: number;
  dropping: boolean;
}
export const canvas = createStore<CanvasState>({
  gesture: null,
  key: null,
  hover: null,
  editing: null,
  guides: {},
  marquee: null,
  creation: null,
  path: [],
  stroke: null,
  sizing: null,
  region: null,
  ellipse: false,
  repair: 'auto',
  notice: '',
  split: 50,
  dropping: false,
});
export const useCanvas = <S>(select: (state: CanvasState) => S, equal?: (a: S, b: S) => boolean) =>
  useStore(canvas, select, equal);

export const NO_GUIDES: Partial<Point2D> = {};
