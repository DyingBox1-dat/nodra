import type { CanvasNode } from '../types/editor';
import { growBox, updateMultipleNodesInTree } from '../core/geometry';
import { patchLayer } from '../core/layers';
import { nodeText, TEXT_ANCHOR, withText } from '../core/node';
import { textSize } from '../services/lettering';
import { commit, committedSelection, updateNode } from './workspace';

/** Lo que cambia en una capa al escribir en ella. */
function written(node: CanvasNode, text: string): Partial<CanvasNode> {
  const content = withText(node, text);
  if (node.type !== 'text' || !text) return { content };
  // Una caja de texto crece para que quepa lo escrito. No encoge: su tamaño puede
  // tener un motivo.
  const { typography, padding, width, height } = node;
  const sides = padding.left + padding.right;
  const before = textSize(nodeText(node) || (node.content?.recognized ?? ''), typography);
  const wraps = before.width > width - sides + 1;
  const now = textSize(text, typography, wraps ? width - sides : undefined);
  const wider = wraps ? width : Math.max(width, Math.ceil(now.width) + sides + 1);
  const higher = Math.max(height, Math.ceil(now.height) + padding.top + padding.bottom);
  const box = growBox(node, wider, higher, { x: TEXT_ANCHOR[typography.textAlign], y: 0 });
  return {
    content,
    // En píxeles enteros, para que las letras no salgan borrosas.
    x: node.x + Math.round(box.x - node.x),
    y: node.y + Math.round(box.y - node.y),
    width: wider,
    height: higher,
  };
}

export const setText = (node: CanvasNode, text: string) => updateNode(node.id, written(node, text));

/** Capas elegidas, y las que llevan dentro, con un texto leído que sigue siendo una imagen. */
function readable() {
  const found = new Set<string>();
  const visit = (node: CanvasNode) => {
    if (node.locked) return;
    if (node.content?.inkUrl && node.content.recognized && !nodeText(node)) found.add(node.id);
    node.children?.forEach(visit);
  };
  committedSelection().items.forEach((item) => !item.locked && visit(item.node));
  return found;
}
export const canConvert = () => readable().size > 0;
/** Cambia los píxeles de la captura por el texto que se ha leído en ellos. */
export function convertToText() {
  const ids = readable();
  if (!ids.size) return;
  commit((nodes) =>
    updateMultipleNodesInTree(nodes, ids, (node) =>
      patchLayer(node, written(node, node.content?.recognized ?? ''), node)
    )
  );
}
