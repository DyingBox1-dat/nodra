import { describe, expect, it } from 'vitest';
import { assistantBrief, changesOf, instructions } from '../../src/core/changes';
import { createNode, radius } from '../../src/core/node';
import { createProject } from '../../src/core/project';
import type { CanvasNode, ProjectDocument } from '../../src/types/editor';

const region = (node: CanvasNode) => ({
  id: node.id,
  name: node.name,
  type: node.type,
  x: node.x,
  y: node.y,
  width: node.width,
  height: node.height,
  text: '',
  fill: node.fill,
  strokeWidth: node.strokeWidth,
});
function captured(): ProjectDocument {
  const background = createNode('image', { id: 'fondo', width: 800, height: 600 });
  const button = createNode('button', {
    id: 'boton',
    name: 'Botón 1',
    x: 40,
    y: 60,
    width: 120,
    height: 40,
    fill: '#8B5CF6',
    fillAlpha: 100,
    borderRadius: radius(6),
    content: { title: '', inkUrl: 'data:,', recognized: 'Guardar' },
  });
  const title = createNode('text', {
    id: 'titulo',
    x: 40,
    y: 20,
    height: 24,
    content: { title: 'Tareas' },
  });
  const nodes = [background, title, button];
  return createProject({
    name: 'Pantalla',
    artboardWidth: 800,
    artboardHeight: 600,
    nodes,
    source: { captureId: 'c', regions: [title, button].map(region), baseline: nodes },
  });
}
const patch = (doc: ProjectDocument, id: string, values: Partial<CanvasNode>) => ({
  ...doc,
  nodes: doc.nodes.map((node) => (node.id === id ? { ...node, ...values } : node)),
});

describe('cambios respecto a la captura', () => {
  it('no hay ninguno al empezar', () => {
    expect(changesOf(captured())).toEqual([]);
    expect(instructions(captured())).toBe('');
  });
  it('nombra el elemento por lo que se lee en él', () => {
    const doc = patch(captured(), 'boton', { x: 60, fill: '#10B981' });
    expect(changesOf(doc)).toEqual([
      {
        id: 'boton',
        kind: 'edit',
        target: 'Botón «Guardar» en 40, 60 (120 × 40 px)',
        steps: ['aplica el fondo #10B981', 'mueve a 60, 60 px'],
      },
    ]);
  });
  it('transcribir el texto de la captura no es un cambio; escribir otro, sí', () => {
    const typed = (title: string) => patch(captured(), 'boton', { content: { title } });
    expect(changesOf(typed('Guardar'))).toEqual([]);
    expect(changesOf(typed('Enviar'))[0].steps).toEqual(['usa el texto «Enviar»']);
  });
  it('cuenta lo que se añade, se quita y se anota', () => {
    const start = captured();
    const doc = {
      ...start,
      nodes: [
        ...start.nodes.filter((node) => node.id !== 'titulo'),
        createNode('input', {
          id: 'nuevo',
          x: 200,
          y: 60,
          width: 200,
          height: 40,
          content: { value: 'Buscar' },
        }),
        createNode('annotation', { x: 5, y: 9, content: { note: 'Más aire aquí' } }),
        createNode('brush', { points: [] }),
      ],
    };
    expect(changesOf(doc).map(({ kind, target }) => [kind, target])).toEqual([
      ['remove', 'Texto «Tareas» en 40, 20 (160 × 24 px)'],
      ['new', 'Campo «Buscar» en 200, 60, 200 × 40 px'],
      ['note', 'Nota en 5, 9'],
    ]);
    expect(assistantBrief(doc)).toContain('- Nota en 5, 9: Más aire aquí.');
  });
  it('cada cambio ocupa un punto de la lista aunque el texto tenga varias líneas', () => {
    const doc = patch(captured(), 'titulo', { content: { title: 'Uno\n  dos\n' } });
    doc.nodes.push(
      createNode('annotation', { x: 5, y: 6, content: { note: 'Primero.\nDespués.' } })
    );
    const text = instructions(doc);
    expect(text).toContain('usa el texto «Uno ⏎ dos»');
    expect(text).toContain('- Nota en 5, 6: Primero.\n  Después.\n');
  });

  it('que una caja de texto crezca al escribir en ella no es un cambio del diseño', () => {
    const doc = captured();
    const { typography } = doc.nodes[1];
    const content = { title: 'Tareas de toda la semana' };
    expect(instructions(patch(doc, 'titulo', { content, width: 311 }))).not.toMatch(/mueve|tamaño/);
    // Un texto centrado crece hacia los dos lados; moverlo además sí cuenta.
    const centered = { ...typography, textAlign: 'center' as const };
    const start = patch(doc, 'titulo', { typography: centered });
    start.source!.baseline = start.nodes;
    const { x, width } = start.nodes[1];
    const wider = { content, width: width + 61, x: x - 30 };
    expect(instructions(patch(start, 'titulo', wider))).not.toMatch(/mueve|tamaño/);
    expect(instructions(patch(start, 'titulo', { ...wider, x: x - 10 }))).toMatch(/mueve a 30, 20/);
  });

  it('una capa oculta cuenta como quitada', () => {
    const doc = patch(captured(), 'boton', { visible: false });
    expect(instructions(doc)).toMatch(/^- Quita: Botón «Guardar»/);
  });
});
