import { transform } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { componentName, flowOf, generate, generateCode } from '../../src/core/codegen';
import { createNode, padding, radius } from '../../src/core/node';
import { SAMPLE_PROJECT } from '../../src/data/sampleProject';

const PIXEL = 'data:image/png;base64,iVBORw0KGgo=';
const text = (title: string, extra = {}) =>
  createNode('text', { width: 300, height: 30, content: { title }, ...extra });
const compile = (code: string) =>
  transform(code, { loader: 'tsx', jsx: 'automatic', charset: 'utf8' });

describe('React y Tailwind', () => {
  it('compila con cualquier texto', async () => {
    for (const title of [
      'Precio < 100 €',
      'A > B',
      'Cierra }',
      '{nombre}',
      '</p>',
      '"',
      "'",
      '\\',
      '`${x}`',
      ' espacios ',
      'dos\nlíneas',
      '*/',
      '<!--',
      '',
    ]) {
      const nodes = [
        createNode('frame', {
          name: title,
          width: 400,
          height: 400,
          children: [
            text(title),
            createNode('input', {
              y: 40,
              name: title,
              content: { label: title, value: title, placeholder: title },
            }),
            createNode('annotation', { y: 200, content: { note: title } }),
            createNode('textarea', { y: 240, content: { value: title } }),
          ],
        }),
      ];
      const { code } = await compile(generateCode(nodes, 'react-tailwind'));
      // El texto llega igual al resultado, no solo compila.
      if (title.trim()) expect(code).toContain(title.split('\n').pop()!.replace('\\', '\\\\'));
    }
  });
  it('compila el proyecto de muestra completo', async () => {
    const { nodes, name } = SAMPLE_PROJECT;
    const board = { name, width: 960, height: 760, background: '#17181C' };
    const { code } = generate(nodes, 'react-tailwind', board);
    await compile(code);
    expect(code).toContain(`export default function ${componentName(name)}()`);
    expect(code).not.toMatch(/undefined|NaN|\[object/);
  });
  it('da un nombre válido al componente', () => {
    expect(componentName('Botón de envío')).toBe('BotonDeEnvio');
    expect(componentName('2 columnas')).toBe('Componente2Columnas');
    expect(componentName('¿?')).toBe('Componente');
  });
});

describe('HTML y CSS', () => {
  it('escribe los textos sin que se interpreten como etiquetas', () => {
    const code = generateCode([text('<b>Precio</b> & "más"')], 'html-css');
    expect(code).toContain('&lt;b&gt;Precio&lt;/b&gt; &amp; &quot;más&quot;');
  });
  it('comparte la clase entre elementos iguales', () => {
    const same = { width: 80, height: 20, fill: '#fff', fillAlpha: 100 };
    const code = generateCode(
      [
        createNode('frame', {
          name: 'Lista',
          width: 200,
          height: 100,
          children: [0, 40].map((y) => createNode('rectangle', { ...same, name: 'Fila', y })),
        }),
      ],
      'html-css'
    );
    expect(code.match(/class="fila"/g)).toHaveLength(2);
    expect(code.match(/^\.fila \{/gm)).toHaveLength(1);
  });
  it('guarda cada imagen una sola vez y con un nombre reconocible', () => {
    const picture = () => createNode('image', { name: 'Logo Kü', content: { imageUrl: PIXEL } });
    const { code, images } = generate([picture(), picture()], 'html-css');
    expect(images).toEqual([{ path: 'imagenes/logo-ku.png', dataUrl: PIXEL }]);
    expect(code.match(/src="imagenes\/logo-ku\.png"/g)).toHaveLength(2);
  });
  it('pone detrás del texto el icono que venía en la captura', () => {
    const button = createNode('button', {
      name: 'Nueva factura',
      fill: '#2563EB',
      fillAlpha: 100,
      content: { title: 'Nueva factura', iconUrl: PIXEL },
    });
    const { code, images } = generate([button], 'html-css');
    expect(images).toEqual([{ path: 'imagenes/nueva-factura-icono.png', dataUrl: PIXEL }]);
    expect(code).toMatch(/background: url\(imagenes\/nueva-factura-icono\.png\)[^;]*#2563EB;/);
    expect(generate([button], 'react-tailwind').code).toMatch(/\[background:url\(/);
  });
});

describe('distribución', () => {
  const box = (x: number, y: number, width: number, height: number) =>
    createNode('rectangle', { x, y, width, height });
  const frame = (children: ReturnType<typeof box>[], extra = {}) =>
    createNode('frame', { width: 200, height: 120, children, ...extra });

  it('reconoce una columna con la misma separación', () => {
    const flow = flowOf(frame([box(10, 10, 180, 20), box(10, 38, 180, 20), box(10, 66, 180, 44)]));
    expect(flow?.style).toMatchObject({ display: 'flex', flexDirection: 'column', gap: '8px' });
    expect(flow?.fills).toBe(true);
  });
  it('reconoce una fila centrada aunque las capas estén en otro orden', () => {
    const flow = flowOf(
      frame([box(70, 10, 20, 20), box(10, 5, 50, 30)], { layoutDirection: 'row' })
    );
    expect(flow?.style).toMatchObject({
      flexDirection: undefined,
      alignItems: 'center',
      gap: '10px',
    });
    expect(flow?.children.map((c) => c.x)).toEqual([10, 70]);
  });
  it('deja las posiciones fijas cuando no hay un orden claro', () => {
    expect(flowOf(frame([box(10, 10, 50, 50), box(40, 30, 50, 50)]))).toBeNull();
    expect(flowOf(frame([box(0, 0, 20, 20), box(0, 30, 20, 20), box(0, 90, 20, 20)]))).toBeNull();
    expect(flowOf(frame([createNode('rectangle', { rotation: 5 })]))).toBeNull();
  });
  it('usa bordes y no posiciones cuando el marco los lleva por dentro', () => {
    const code = generateCode(
      [
        frame([box(11, 11, 178, 20), box(11, 41, 178, 20)], {
          padding: padding(10),
          borderRadius: radius(8),
          strokeColor: '#333333',
          strokeWidth: 1,
        }),
      ],
      'react-tailwind'
    );
    expect(code).toMatch(/border border-\[#333333\]/);
    expect(code).toMatch(/\bgap-2\.5\b/);
    expect(code).not.toContain('absolute');
  });
});
