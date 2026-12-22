import { bounds, cloneNodeWithFreshIds } from '../core/geometry';
import { renderCanvas } from '../services/render';
import * as storage from '../services/storage';
import type { Piece } from '../services/storage';
import { createStore, useStore } from './store';
import { ask, toast } from './ui';
import { committedSelection } from './workspace';

/** «Mis piezas»: lo guardado para usarlo en cualquier proyecto. */
const pieces = createStore<{ list: Piece[] }>({ list: [] });
export const usePieces = () => useStore(pieces, (state) => state.list);

export async function loadPieces() {
  try {
    pieces.set({ list: await storage.listPieces() });
  } catch {
    toast('No se pudieron leer tus piezas guardadas.');
  }
}

/** Guarda la capa elegida, con lo que lleva dentro, tal como está ahora. */
export async function keepPiece() {
  const [item, ...more] = committedSelection().items;
  if (!item || more.length) return toast('Elige una sola capa o grupo para guardarlo.');
  const { node, box } = item;
  // Se guarda suelta: en el origen y sin lo que dependía de su sitio en este proyecto.
  const piece = {
    ...cloneNodeWithFreshIds({ ...node, ...box, x: 0, y: 0 }, 0),
    locked: false,
    visible: true,
    reusable: false,
    name: node.name,
  };
  try {
    const { x, y, width, height } = bounds([piece]);
    // Con sitio alrededor para la sombra.
    const margin = 8 + piece.shadow.blur + Math.abs(piece.shadow.y);
    const area = { x: x - margin, y: y - margin };
    const size = { width: width + 2 * margin, height: height + 2 * margin };
    const scale = Math.min(1, 240 / size.width, 160 / size.height);
    const picture = await renderCanvas([piece], { ...area, ...size, scale });
    await storage.savePiece({
      id: crypto.randomUUID(),
      name: node.name,
      node: piece,
      thumbnail: picture.toDataURL('image/webp', 0.8),
      createdAt: Date.now(),
    });
    await loadPieces();
    toast(`«${node.name}» está en Mis piezas, en la pestaña Activos.`);
  } catch {
    toast('No se pudo guardar la pieza.');
  }
}

export async function removePiece({ id, name }: Piece) {
  const answer = await ask({
    title: `¿Eliminar «${name}» de tus piezas?`,
    text: 'Lo que ya hayas insertado en tus proyectos se queda como está.',
    choices: [{ id: 'remove', label: 'Eliminar', kind: 'primary' }],
  });
  if (answer !== 'remove') return;
  try {
    await storage.deletePiece(id);
    await loadPieces();
  } catch {
    toast('No se pudo eliminar la pieza.');
  }
}
