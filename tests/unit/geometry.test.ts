import { describe, expect, it } from 'vitest';
import {
  alignNodes,
  bounds,
  copyLayers,
  deleteNodesFromTree,
  findNodeById,
  growBox,
  groupNodes,
  insertCopies,
  localBox,
  marqueeIds,
  moveNodeInTree,
  pointIn,
  resizedBox,
  roots,
  scene,
  selectionBox,
  stackNodes,
  transform,
  translate,
  ungroup,
  updateNodeInTree,
  worldBox,
} from '../../src/core/geometry';
import { createNode } from '../../src/core/node';
import type { CanvasNode } from '../../src/types/editor';

const box = (id: string, x: number, y: number, width = 40, height = 20, rest = {}) =>
  createNode('rectangle', { id, x, y, width, height, ...rest });
const tree = (): CanvasNode[] => [
  createNode('frame', {
    id: 'a',
    x: 100,
    y: 50,
    width: 300,
    height: 200,
    rotation: 30,
    children: [box('a1', 10, 10), box('a2', 80, 40, 60, 60, { rotation: 15 })],
  }),
  createNode('frame', { id: 'b', x: 500, y: 60, children: [box('b1', 5, 5)] }),
  box('c', 700, 300),
];
const world = (nodes: CanvasNode[], id: string) => scene(nodes).get(id)!.box;
function sameBox(a: object, b: object) {
  for (const [key, value] of Object.entries(a))
    expect((b as Record<string, number>)[key], key).toBeCloseTo(value, 6);
}

describe('árbol de capas', () => {
  it('conserva la identidad de las ramas que no cambian', () => {
    const nodes = tree();
    const next = updateNodeInTree(nodes, 'a1', (n) => ({ ...n, x: 99 }));
    expect(findNodeById(next, 'a1')!.x).toBe(99);
    expect(next[0]).not.toBe(nodes[0]);
    expect(next[0].children![1]).toBe(nodes[0].children![1]);
    expect(next[1]).toBe(nodes[1]);
    expect(next[2]).toBe(nodes[2]);
  });
  it('devuelve el mismo árbol si no hay nada que cambiar', () => {
    const nodes = tree();
    expect(updateNodeInTree(nodes, 'a1', (n) => n)).toBe(nodes);
    expect(updateNodeInTree(nodes, 'no-existe', (n) => ({ ...n, x: 1 }))).toBe(nodes);
    expect(deleteNodesFromTree(nodes, new Set(['no-existe']))).toBe(nodes);
  });
  it('borra en cualquier nivel sin tocar lo demás', () => {
    const nodes = tree();
    const next = deleteNodesFromTree(nodes, new Set(['a2', 'c']));
    expect([...scene(next).keys()]).toEqual(['a', 'a1', 'b', 'b1']);
    expect(next[1]).toBe(nodes[1]);
  });
});

describe('coordenadas', () => {
  it('pasa de dentro a fuera de un marco girado y vuelve', () => {
    const parent = { x: 40, y: 90, width: 320, height: 180, rotation: 37 };
    const child = { x: 12, y: 30, width: 50, height: 70, rotation: -12 };
    sameBox(child, localBox(worldBox(child, parent), parent));
  });
  it('mueve lo mismo una capa dentro de un marco girado que fuera', () => {
    const nodes = tree();
    const before = world(nodes, 'a1');
    const items = roots(scene(nodes), ['a1']);
    const after = world(translate(nodes, items, { x: 25, y: -7 }), 'a1');
    sameBox({ ...before, x: before.x + 25, y: before.y - 7 }, after);
  });
  it('no mueve dos veces a un hijo seleccionado junto a su marco', () => {
    const map = scene(tree());
    expect(roots(map, ['a', 'a1', 'c']).map((i) => i.node.id)).toEqual(['a', 'c']);
  });
  it('redimensiona desde la esquina contraria', () => {
    const start = { x: 10, y: 10, width: 100, height: 50, rotation: 0 };
    sameBox(
      { x: 10, y: 10, width: 130, height: 70, rotation: 0 },
      resizedBox(start, 'se', { x: 30, y: 20 }, false)
    );
    const kept = resizedBox(start, 'nw', { x: -100, y: 0 }, true);
    expect(kept.width / kept.height).toBeCloseTo(2, 6);
    expect(kept.x + kept.width).toBeCloseTo(110, 6);
    expect(kept.y + kept.height).toBeCloseTo(60, 6);
  });
});

describe('ordenar y agrupar', () => {
  it('agrupar y desagrupar deja cada capa donde estaba', () => {
    const nodes = tree();
    const items = roots(scene(nodes), ['a1', 'c']);
    const grouped = groupNodes(nodes, items, createNode('group', { id: 'g' }));
    for (const id of ['a1', 'c']) sameBox(world(nodes, id), world(grouped, id));
    const open = ungroup(grouped, scene(grouped).get('g')!);
    for (const id of ['a1', 'c']) sameBox(world(nodes, id), world(open, id));
  });
  it('mover a otro marco conserva la posición en pantalla', () => {
    const nodes = tree();
    const next = moveNodeInTree(nodes, ['a2'], 'b', 'inside');
    expect(next[1].children!.map((n) => n.id)).toEqual(['b1', 'a2']);
    sameBox(world(nodes, 'a2'), world(next, 'a2'));
  });
  it('no mete un marco dentro de sí mismo', () => {
    const nodes = tree();
    expect(moveNodeInTree(nodes, ['a'], 'a1', 'before')).toBe(nodes);
  });
  it('trae al frente y manda al fondo sin perder capas', () => {
    const ids = (nodes: CanvasNode[]) => nodes.map((n) => n.id);
    expect(ids(stackNodes(tree(), ['a'], true))).toEqual(['b', 'c', 'a']);
    expect(ids(stackNodes(tree(), ['c'], false))).toEqual(['c', 'a', 'b']);
  });
  it('alinea y reparte con el mismo hueco', () => {
    const nodes = [box('x', 0, 0), box('y', 50, 100), box('z', 200, 30)];
    const spread = alignNodes(nodes, ['x', 'y', 'z'], 'distribute-h', 500, 500);
    expect(spread.map((n) => n.x)).toEqual([0, 100, 200]);
    const left = alignNodes(nodes, ['x', 'y', 'z'], 'left', 500, 500);
    expect(left.map((n) => n.x)).toEqual([0, 0, 0]);
    const middle = alignNodes([nodes[0]], ['x'], 'center-h', 500, 500);
    expect(middle[0].x).toBe(230);
  });
  it('las copias tienen identificadores nuevos y quedan desplazadas', () => {
    const nodes = tree();
    const copies = copyLayers(roots(scene(nodes), ['a']));
    const { nodes: next, ids } = insertCopies(nodes, copies);
    expect(scene(next).size).toBe(scene(nodes).size + 3);
    expect(ids[0]).toMatch(/^a-copy-/);
    expect(world(next, ids[0]).x).toBeCloseTo(124, 6);
  });
});

it('el rectángulo de selección usa la forma girada, no su caja', () => {
  const nodes = [box('giro', 0, 0, 200, 10, { rotation: 45 }), box('recta', 0, 200)];
  const map = scene(nodes);
  // Esquina vacía de la caja que rodea a la barra girada.
  const corner = { x: 35, y: 50, width: 20, height: 20, rotation: 0 };
  expect(marqueeIds(map, corner)).toEqual([]);
  expect(marqueeIds(map, { x: 90, y: -10, width: 20, height: 30, rotation: 0 })).toEqual(['giro']);
});

it('escalar varias capas mantiene sus proporciones dentro del conjunto', () => {
  const nodes = [box('x', 0, 0, 100, 50), box('y', 100, 50, 100, 50)];
  const items = roots(scene(nodes), ['x', 'y']);
  const from = selectionBox(items);
  const next = transform(nodes, items, from, { ...from, width: 400, height: 200 });
  sameBox({ x: 0, y: 0, width: 400, height: 200 }, bounds(next));
  sameBox({ x: 200, y: 100, width: 200, height: 100 }, next[1]);
});

describe('cambiar el tamaño sin mover un punto', () => {
  const box = { x: 40, y: 20, width: 100, height: 30, rotation: 0 };
  it('crece hacia el lado contrario al punto fijo', () => {
    expect(growBox(box, 160, 50, { x: 0, y: 0 })).toMatchObject({ x: 40, y: 20 });
    expect(growBox(box, 160, 50, { x: 0.5, y: 0 })).toMatchObject({ x: 10, y: 20 });
    expect(growBox(box, 160, 50, { x: 1, y: 1 })).toMatchObject({ x: -20, y: 0 });
  });
  it('también si la caja está girada', () => {
    const turned = { ...box, rotation: 37 };
    for (const fixed of [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]) {
      const before = pointIn(turned, fixed);
      const after = pointIn(growBox(turned, 210, 44, fixed), fixed);
      expect(after.x).toBeCloseTo(before.x);
      expect(after.y).toBeCloseTo(before.y);
    }
  });
});
