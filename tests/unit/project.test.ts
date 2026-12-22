import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createNode } from '../../src/core/node';
import {
  createProject,
  DEFAULT_BACKGROUND,
  normalizeProject,
  parseProject,
  serializeProject,
  starterFrame,
} from '../../src/core/project';

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const sample = () =>
  createProject({
    name: 'Ficha',
    background: '#FFFFFF',
    nodes: [
      createNode('image', { id: 'fondo', content: { imageUrl: PIXEL } }),
      createNode('frame', {
        id: 'marco',
        children: [createNode('text', { id: 'texto', content: { title: 'Hola' } })],
      }),
    ],
    captures: [
      {
        id: 'cap',
        name: 'captura.png',
        dimensions: '1 × 1',
        naturalWidth: 1,
        naturalHeight: 1,
        createdAt: 'hoy',
        dataUrl: PIXEL,
        palette: ['#FFFFFF'],
      },
    ],
    selectedIds: ['texto'],
    viewInitialized: true,
  });

describe('guardar y abrir', () => {
  it('devuelve el mismo proyecto con otro identificador', () => {
    const project = sample();
    const { project: opened, repaired, dropped } = parseProject(serializeProject(project), 'x');
    expect({ ...opened, id: project.id, updatedAt: project.updatedAt }).toEqual(project);
    expect(opened.id).not.toBe(project.id);
    expect([repaired, dropped]).toEqual([0, 0]);
  });
  it('escribe una sola vez la imagen que usan varias capas', () => {
    const text = serializeProject(sample());
    expect(text.split(PIXEL)).toHaveLength(2);
  });
  it('conserva el icono que acompaña a un texto y no acepta uno de fuera', () => {
    const project = createProject({
      nodes: [createNode('button', { content: { title: 'Nueva', iconUrl: PIXEL } })],
    });
    const text = serializeProject(project);
    expect(parseProject(text, 'x').project.nodes[0].content?.iconUrl).toBe(PIXEL);
    const data = JSON.parse(text);
    data.nodes[0].content.iconUrl = 'https://example.com/espia.png';
    expect(normalizeProject(data).project.nodes[0].content?.iconUrl).toBeUndefined();
  });
  it('conserva la copia inicial de una captura aunque repita identificadores', () => {
    const project = sample();
    project.source = { captureId: 'cap', regions: [], baseline: project.nodes };
    const { project: opened, repaired } = parseProject(serializeProject(project), 'x');
    expect(opened.source?.baseline).toEqual(project.nodes);
    expect(opened.nodes.map((n) => n.id)).toEqual(['fondo', 'marco']);
    expect(repaired).toBe(0);
  });
  it('abre los proyectos de la versión 2.8 sin tocar sus capas', () => {
    const text = readFileSync('ejemplos/actividad.json', 'utf8');
    const { project, repaired, dropped } = parseProject(text, 'actividad.json');
    expect([repaired, dropped]).toEqual([0, 0]);
    // Una captura ya trae su fondo; los cortes se exportaban transparentes.
    expect(project.background).toBe('transparent');
    const old = JSON.parse(text);
    expect(project.nodes).toMatchObject(old.nodes);
    expect(project.captures).toMatchObject(old.captures);
    expect(project.source?.regions).toEqual(old.source.regions);
  });
});

it('las etiquetas antiguas conservan la almohadilla que les ponía el lienzo', () => {
  const tags = (list: string[], version: number) =>
    normalizeProject({
      version,
      nodes: [{ ...createNode('tags'), content: { tags: list } }],
    }).project.nodes[0].content?.tags;
  expect(tags(['Web', '#Color'], 1)).toEqual(['#Web', '#Color']);
  expect(tags(['Prioridad Alta'], 1)).toEqual(['Prioridad Alta']);
  expect(tags(['Web'], 2)).toEqual(['Web']);
});

describe('fondo del lienzo', () => {
  const open = (change: object) => {
    const data = JSON.parse(serializeProject(sample()));
    delete data.background;
    return parseProject(JSON.stringify({ ...data, ...change }), 'x').project.background;
  };
  it('es el oscuro de siempre en los dibujos antiguos', () => {
    expect(open({ source: undefined })).toBe(DEFAULT_BACKGROUND);
  });
  it('es transparente si se había recortado algo', () => {
    const [node] = sample().nodes;
    const cut = { ...node, cutMask: 'data:image/png;base64,AAAA' };
    expect(open({ source: undefined, nodes: [cut] })).toBe('transparent');
  });
});

describe('proyectos dañados', () => {
  const raw = () => JSON.parse(serializeProject(sample()));

  it('completa lo que falta en una capa y lo cuenta', () => {
    const data = raw();
    delete data.nodes[1].shadow;
    data.nodes[1].children[0].fill = 'url(javascript:alert(1))';
    data.nodes[1].children[0].width = null;
    const { project, repaired, dropped } = normalizeProject(data);
    const frame = project.nodes[1];
    expect(frame.shadow.color).toBe('transparent');
    expect(frame.children?.[0].fill).toBe('transparent');
    expect(frame.children?.[0].width).toBeGreaterThan(0);
    expect(frame.children?.[0].content?.title).toBe('Hola');
    expect([repaired, dropped]).toEqual([2, 0]);
  });
  it('aparta solo las capas que no se entienden', () => {
    const data = raw();
    data.nodes.push({ type: 'inventado' }, null, 7);
    const { project, dropped } = normalizeProject(data);
    expect(project.nodes).toHaveLength(2);
    expect(dropped).toBe(3);
  });
  it('separa las capas con el mismo identificador', () => {
    const data = raw();
    data.nodes[1].id = 'fondo';
    const { project } = normalizeProject(data);
    expect(new Set(project.nodes.map((n) => n.id)).size).toBe(2);
  });
  it('quita las imágenes que apuntan fuera del archivo', () => {
    const data = raw();
    data.nodes[0].content.imageUrl = 'https://example.com/espia.png';
    expect(normalizeProject(data).project.nodes[0].content?.imageUrl).toBeUndefined();
    data.nodes[0].content.imageUrl = '@99';
    expect(normalizeProject(data).project.nodes[0].content?.imageUrl).toBeUndefined();
  });
  it.each([
    ['texto suelto', 'hola'],
    ['un proyecto cortado', '{"application":"NODRA","nodes":[{"id"'],
    ['otro JSON', '{"name":"paquete"}'],
    ['otra aplicación', '{"application":"Otra","nodes":[]}'],
    ['una versión futura', '{"application":"NODRA","version":99,"nodes":[]}'],
    ['solo capas ilegibles', '{"application":"NODRA","version":1,"nodes":[{}]}'],
  ])('rechaza %s con una explicación', (_, text) => {
    expect(() => parseProject(text, 'x.json')).toThrow(/NODRA|aplicación|capa/);
  });
});

it('el marco inicial cabe en lienzos pequeños y usa los colores del fondo', () => {
  for (const [width, height] of [
    [320, 200],
    [1440, 900],
    [60, 60],
  ]) {
    const frame = starterFrame(width, height, '#FFFFFF');
    expect(frame.width).toBeGreaterThan(0);
    expect(frame.x).toBeGreaterThanOrEqual(0);
    expect(frame.fill).toBe('#FFFFFF');
  }
  expect(starterFrame(960, 760, '#17181C').fill).toBe('#1A1B20');
});
