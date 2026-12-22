import { describe, expect, it } from 'vitest';
import { scene } from '../../src/core/geometry';
import { patchLayer, sameValue, selectionOf } from '../../src/core/layers';
import { createNode, NO_SHADOW, padding } from '../../src/core/node';

const node = (values = {}) => createNode('rectangle', { id: 'r', ...values });

describe('cambios del inspector', () => {
  it('en varias capas copia solo el valor que cambió', () => {
    const primary = node({ padding: padding(4) });
    const other = node({ id: 'o', padding: padding(9) });
    const next = patchLayer(other, { padding: { ...primary.padding, left: 20 } }, primary);
    expect(next.padding).toEqual({ ...padding(9), left: 20 });
  });
  it('hace visible el relleno o el trazo que se acaba de elegir', () => {
    const empty = node();
    expect(patchLayer(empty, { fill: '#FF0000' }, empty).fillAlpha).toBe(100);
    expect(patchLayer(empty, { fill: 'transparent' }, empty).fillAlpha).toBe(0);
    expect(patchLayer(empty, { fillType: 'gradient' }, empty).fillAlpha).toBe(100);
    expect(patchLayer(empty, { strokeColor: '#FF0000' }, empty).strokeWidth).toBe(1);
    expect(patchLayer(empty, { strokeWidth: 3 }, empty).strokeColor).toBe('#8B5CF6');
  });
  it('escribir texto sustituye a los píxeles de la captura; cambiar su color no', () => {
    const ink = createNode('text', { id: 't', content: { title: 'Hola', inkUrl: 'data:' } });
    const edited = patchLayer(ink, { content: { ...ink.content, title: 'Adiós' } }, ink);
    expect(edited.content).toEqual({ title: 'Adiós' });
    const tinted = patchLayer(ink, { content: { ...ink.content, textColor: '#FFFFFF' } }, ink);
    expect(tinted.content?.inkUrl).toBe('data:');
  });
  it('el hueco recoloca los hijos y respeta los bloqueados', () => {
    const frame = createNode('frame', {
      id: 'f',
      padding: padding(10),
      children: [
        node({ id: 'a', width: 50, height: 20 }),
        node({ id: 'b', width: 50, height: 20, x: 300, y: 300, locked: true }),
        node({ id: 'c', width: 50, height: 20 }),
      ],
    });
    const next = patchLayer(frame, { gap: 5 }, frame);
    expect(next.children!.map((c) => [c.x, c.y])).toEqual([
      [10, 10],
      [300, 300],
      [10, 60],
    ]);
  });
  it('unir las esquinas las iguala a la primera', () => {
    const corners = node({ borderRadius: { tl: 8, tr: 1, br: 2, bl: 3 }, radiusLinked: false });
    expect(patchLayer(corners, { radiusLinked: true }, corners).borderRadius).toEqual({
      tl: 8,
      tr: 8,
      br: 8,
      bl: 8,
    });
  });
});

it('compara por contenido', () => {
  expect(sameValue(node(), node())).toBe(true);
  expect(sameValue(node(), node({ shadow: { ...NO_SHADOW, y: 1 } }))).toBe(false);
  expect(sameValue({ a: undefined }, { b: undefined })).toBe(false);
});

it('la selección conserva la capa principal y descarta las que van dentro de otra', () => {
  const nodes = [
    node({ id: 'x' }),
    createNode('frame', { id: 'f', x: 200, children: [node({ id: 'hija' })] }),
  ];
  const ids = ['f', 'hija', 'x'];
  const selection = selectionOf(nodes, ids);
  expect(selection.items.map((i) => i.node.id)).toEqual(['x', 'f']);
  expect(selection.primary?.id).toBe('f');
  expect(selection.box).toMatchObject({ x: 0, width: 360 });
  expect(selectionOf(nodes, ids)).toBe(selection);
  expect(scene(nodes)).toBe(scene(nodes));
});
