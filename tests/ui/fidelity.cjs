// Lo que se exporta es lo que se ve: compara la pantalla con PNG, SVG, HTML y React.
const { picture, results, root, test, unzip } = require('./_app.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const CELL = { width: 220, height: 130 };
const COLUMNS = 5;
const typography = {
  fontFamily: 'Geist Variable',
  fontWeight: '400',
  fontSize: 14,
  lineHeight: 1.4,
  letterSpacing: 0,
  textAlign: 'left',
};
const all = (value) => ({ top: value, right: value, bottom: value, left: value });
const round = (value) => ({ tl: value, tr: value, br: value, bl: value });
let count = 0;
const layer = (type, values = {}) => ({
  id: 'capa-' + ++count,
  name: 'Capa ' + count,
  type,
  componentType: 'Frame',
  componentState: 'default',
  visible: true,
  locked: false,
  x: 20,
  y: 20,
  width: 180,
  height: 90,
  rotation: 0,
  aspectLocked: false,
  layoutMode: 'none',
  layoutDirection: 'column',
  gap: 0,
  padding: all(0),
  radiusLinked: true,
  borderRadius: round(0),
  fill: 'transparent',
  fillType: 'solid',
  fillAlpha: 100,
  strokeColor: 'transparent',
  strokeWidth: 0,
  strokePosition: 'inside',
  opacity: 100,
  shadow: { x: 0, y: 0, blur: 0, spread: 0, color: 'transparent' },
  backdropBlur: 0,
  ...values,
  typography: { ...typography, ...values.typography },
});
const field = {
  height: 60,
  fill: '#121317',
  strokeColor: '#3B3D4A',
  strokeWidth: 1,
  borderRadius: round(8),
  padding: { top: 8, right: 12, bottom: 8, left: 12 },
};
const long = 'Calle de la Constitución de 1812, número 14, tercera planta, 28013 Madrid';

/** Cada casilla prueba una cosa. `code` indica si el código generado debe verse igual. */
const cells = (image, mask) => [
  [
    'sombra',
    [
      layer('rectangle', {
        fill: '#F4F4F5',
        borderRadius: round(14),
        shadow: { x: 4, y: 10, blur: 18, spread: 2, color: 'rgba(139,92,246,0.9)' },
      }),
    ],
  ],
  [
    'sombra de una caja transparente',
    [
      layer('rectangle', {
        strokeColor: '#F59E0B',
        strokeWidth: 2,
        shadow: { x: 0, y: 6, blur: 0, spread: 3, color: '#10B981' },
      }),
    ],
  ],
  [
    'trazos dentro, centrado y fuera',
    ['inside', 'center', 'outside'].map((strokePosition, i) =>
      layer('rectangle', {
        x: 20 + i * 65,
        width: 48,
        height: 60,
        fill: '#334155',
        strokeColor: '#F472B6',
        strokeWidth: 7,
        strokePosition,
        borderRadius: round(12),
      })
    ),
  ],
  [
    'degradado con opacidad',
    [
      layer('rectangle', {
        fill: '#8B5CF6',
        gradientEndColor: '#F59E0B',
        gradientAngle: 60,
        fillType: 'gradient',
        fillAlpha: 70,
        borderRadius: { tl: 40, tr: 0, br: 24, bl: 8 },
      }),
    ],
  ],
  [
    'elipse',
    [
      layer('ellipse', {
        fill: '#0EA5E9',
        strokeColor: '#FFFFFF',
        strokeWidth: 4,
        shadow: { x: 0, y: 4, blur: 10, spread: 0, color: 'rgba(14,165,233,0.7)' },
      }),
    ],
  ],

  [
    'texto en varias líneas a la derecha',
    [
      layer('text', {
        typography: { fontSize: 17, textAlign: 'right', letterSpacing: 1 },
        content: { title: 'Un párrafo de varias líneas a la derecha', textColor: '#F4F4F5' },
      }),
    ],
  ],
  [
    'texto centrado con saltos',
    [
      layer('text', {
        padding: all(8),
        fill: '#1E2028',
        typography: { fontSize: 13, textAlign: 'center', fontWeight: '700' },
        content: { title: 'Primera línea\nSegunda   línea\n\nCuarta', textColor: '#FDE68A' },
      }),
    ],
  ],
  [
    'letra monoespaciada y palabra larga',
    [
      layer('text', {
        typography: { fontFamily: 'Geist Mono Variable', fontSize: 15 },
        content: { title: 'identificadorLarguísimoSinEspacios = 42', textColor: '#A7F3D0' },
      }),
    ],
  ],
  [
    'símbolos',
    [
      layer('text', {
        content: { title: 'Precio < 100 € & "comillas" {nombre} A > B </p>', textColor: '#EDEDED' },
      }),
    ],
  ],
  [
    'texto que no cabe',
    [
      layer('text', {
        height: 34,
        typography: { fontSize: 16 },
        content: { title: long, textColor: '#EDEDED' },
      }),
    ],
    { code: false },
  ],

  [
    'botón',
    [
      layer('button', {
        height: 44,
        fill: '#7C3AED',
        borderRadius: round(9),
        typography: { textAlign: 'center', fontWeight: '600' },
        content: { title: 'Guardar cambios', textColor: '#FFFFFF' },
      }),
    ],
  ],
  [
    'botón desactivado',
    [
      layer('button', {
        height: 44,
        componentState: 'disabled',
        fill: '#7C3AED',
        borderRadius: round(9),
        typography: { textAlign: 'center' },
        content: { title: 'No disponible', textColor: '#FFFFFF' },
      }),
    ],
  ],
  [
    'botón al pasar y enfocado',
    [
      layer('button', {
        height: 36,
        componentState: 'hover',
        fill: '#7C3AED',
        borderRadius: round(9),
        typography: { textAlign: 'right' },
        padding: all(9),
        content: { title: 'Encima', textColor: '#FFFFFF' },
      }),
      layer('button', {
        y: 70,
        height: 36,
        componentState: 'focus',
        fill: '#2563EB',
        borderRadius: round(9),
        typography: { textAlign: 'center' },
        content: { title: 'Con foco', textColor: '#FFFFFF' },
      }),
    ],
    { code: false },
  ],
  [
    'campo con texto largo',
    [
      layer('input', {
        ...field,
        content: { label: 'Dirección', value: long, textColor: '#EDEDED' },
      }),
    ],
  ],
  [
    'selector',
    [
      layer('select', {
        ...field,
        content: {
          label: 'Estado',
          value: 'En progreso',
          options: ['En progreso', 'Hecho'],
          textColor: '#EDEDED',
        },
      }),
    ],
  ],

  [
    'área de texto',
    [
      layer('textarea', {
        ...field,
        height: 90,
        content: {
          label: 'Notas',
          value: 'Primera nota\n' + long + ' ' + long,
          textColor: '#EDEDED',
        },
      }),
    ],
  ],
  [
    'casillas',
    [
      layer('checkbox', {
        height: 30,
        content: { title: 'Hecha', completed: true, textColor: '#EDEDED' },
      }),
      layer('checkbox', {
        y: 62,
        height: 46,
        content: { label: 'Aviso', title: 'Pendiente', textColor: '#EDEDED' },
      }),
    ],
    { code: 0.03 },
  ],
  [
    'etiquetas',
    [
      layer('tags', {
        gap: 6,
        content: { tags: ['Diseño', 'Producto', 'Una más larga', 'Fin'], textColor: '#C4B5FD' },
        typography: { fontSize: 12 },
      }),
    ],
  ],
  [
    'una etiqueta',
    [
      layer('tags', {
        width: 110,
        height: 26,
        fill: '#2A213F',
        strokeColor: '#8B5CF6',
        strokeWidth: 1,
        borderRadius: round(6),
        padding: { top: 2, right: 8, bottom: 2, left: 8 },
        typography: { fontSize: 11, fontWeight: '500' },
        content: { tags: ['Prioridad'], textColor: '#C4B5FD' },
      }),
    ],
  ],
  [
    'forma con título',
    [
      layer('rectangle', {
        fill: '#134E4A',
        padding: all(10),
        borderRadius: round(10),
        content: { title: 'Un título dentro de la forma', textColor: '#CCFBF1' },
      }),
    ],
  ],

  [
    'imagen con esquinas',
    [
      layer('image', {
        width: 90,
        borderRadius: round(20),
        strokeColor: '#FFFFFF',
        strokeWidth: 3,
        content: { imageUrl: image, title: 'Imagen' },
      }),
      layer('image', { x: 125, width: 70, height: 40, content: { imageUrl: image } }),
    ],
  ],
  [
    'imagen recortada',
    [
      layer('image', {
        width: 120,
        crop: { top: 25, right: 10, bottom: 25, left: 30 },
        content: { imageUrl: image },
      }),
    ],
  ],
  [
    'recorte con contorno',
    [layer('image', { width: 120, cutMask: mask, content: { imageUrl: image } })],
  ],
  [
    'píxeles de una captura',
    [
      layer('input', {
        height: 48,
        fill: '#334155',
        borderRadius: round(8),
        content: { inkUrl: mask },
      }),
    ],
  ],
  [
    'opacidad y desenfoque',
    [
      layer('rectangle', { width: 110, fill: '#EF4444' }),
      layer('rectangle', {
        x: 70,
        y: 40,
        width: 120,
        height: 60,
        fill: '#FFFFFF',
        opacity: 45,
        borderRadius: round(12),
      }),
    ],
  ],

  [
    'trazo vectorial',
    [
      layer('vector', {
        fill: '#22D3EE',
        gradientEndColor: '#6366F1',
        gradientAngle: 90,
        fillType: 'gradient',
        strokeColor: '#FFFFFF',
        strokeWidth: 3,
        points: [
          { x: 0, y: 80 },
          { x: 60, y: 0 },
          { x: 120, y: 80 },
          { x: 170, y: 10 },
        ],
      }),
    ],
  ],
  [
    'pincel del diseño',
    [
      layer('brush', {
        inDesign: true,
        brushShape: 'round',
        brushSpacing: 1,
        strokeColor: '#F97316',
        strokeWidth: 9,
        points: [
          { x: 10, y: 70 },
          { x: 50, y: 15 },
          { x: 95, y: 60 },
          { x: 160, y: 20 },
        ],
      }),
    ],
  ],
  [
    'grupo girado',
    [
      layer('group', {
        rotation: 14,
        opacity: 80,
        width: 150,
        height: 70,
        children: [
          layer('rectangle', {
            x: 0,
            y: 0,
            width: 150,
            height: 70,
            fill: '#4C1D95',
            borderRadius: round(10),
          }),
          layer('text', {
            x: 14,
            y: 20,
            width: 120,
            height: 30,
            rotation: -8,
            content: { title: 'Dentro y girado', textColor: '#FFFFFF' },
          }),
        ],
      }),
    ],
  ],
  [
    'marco en columna',
    [
      layer('frame', {
        layoutMode: 'flex',
        gap: 8,
        padding: all(10),
        fill: '#1A1B20',
        strokeColor: '#3B3D4A',
        strokeWidth: 1,
        borderRadius: round(10),
        children: [
          layer('rectangle', { x: 10, y: 10, width: 160, height: 20, fill: '#8B5CF6' }),
          layer('rectangle', { x: 10, y: 38, width: 160, height: 16, fill: '#10B981' }),
          layer('rectangle', { x: 10, y: 62, width: 160, height: 18, fill: '#F59E0B' }),
        ],
      }),
    ],
  ],
  [
    'marco en fila y capas que se salen',
    [
      layer('frame', {
        layoutMode: 'flex',
        layoutDirection: 'row',
        gap: 12,
        fill: '#1A1B20',
        height: 50,
        children: [
          layer('rectangle', { x: 12, y: 10, width: 60, height: 30, fill: '#8B5CF6' }),
          layer('rectangle', { x: 84, y: 10, width: 60, height: 30, fill: '#10B981' }),
        ],
      }),
      layer('frame', {
        y: 82,
        height: 24,
        fill: '#27272A',
        children: [layer('ellipse', { x: 150, y: -8, width: 44, height: 40, fill: '#EF4444' })],
      }),
    ],
  ],
];

/**
 * Parte de los píxeles que cambian en cada casilla. Con `shift` no cuenta que algo
 * se haya movido hasta un píxel, que es lo que varía al redondear las posiciones.
 */
const compare = (page, before, after, names, board, shift = 0) =>
  page.evaluate(
    async ([before, after, names, board, cell, columns, shift]) => {
      const read = async (url) => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + url;
        await image.decode();
        const canvas = new OffscreenCanvas(board.width, board.height);
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0, board.width, board.height);
        return context.getImageData(0, 0, board.width, board.height).data;
      };
      const [a, b] = [await read(before), await read(after)];
      const apart = (p, q) => Math.max(...[0, 1, 2].map((c) => Math.abs(a[p + c] - b[q + c])));
      return names.map((name, i) => {
        const [x0, y0] = [(i % columns) * cell.width, Math.floor(i / columns) * cell.height];
        let changed = 0;
        for (let y = y0; y < y0 + cell.height; y++)
          for (let x = x0; x < x0 + cell.width; x++) {
            const at = (y * board.width + x) * 4;
            let least = apart(at, at);
            for (let dy = -shift; dy <= shift && least > 40; dy++)
              for (let dx = -shift; dx <= shift; dx++)
                least = Math.min(least, apart(at, at + (dy * board.width + dx) * 4));
            if (least > 40) changed++;
          }
        return { name, changed: changed / (cell.width * cell.height) };
      });
    },
    [before.toString('base64'), after.toString('base64'), names, board, CELL, COLUMNS, shift]
  );

const fontsCss = () =>
  ['geist', 'geist-mono']
    .map((name) => {
      const folder = path.join(root, 'node_modules/@fontsource-variable', name, 'files');
      const url = pathToFileURL(path.join(folder, `${name}-latin-wght-normal.woff2`)).href;
      const family = name === 'geist' ? 'Geist Variable' : 'Geist Mono Variable';
      const data = fs.readFileSync(new URL(url)).toString('base64');
      return `@font-face{font-family:'${family}';font-weight:100 900;src:url(data:font/woff2;base64,${data})}`;
    })
    .join('');

/** Sustituye las rutas de las imágenes por su contenido, para abrir la página sin carpeta. */
const inlined = (text, files) =>
  Object.entries(files).reduce(
    (out, [name, data]) => out.replaceAll(name, `data:image/png;base64,${data.toString('base64')}`),
    text
  );

/** Compila el componente como lo haría un proyecto con React y Tailwind. */
async function renderTsx(source) {
  const esbuild = require('esbuild');
  const { compile } = await import('@tailwindcss/node');
  const { Scanner } = await import('@tailwindcss/oxide');
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const { code } = await esbuild.transform(source, {
    loader: 'tsx',
    format: 'cjs',
    jsx: 'automatic',
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, require);
  const markup = renderToStaticMarkup(React.createElement(module.exports.default));
  const compiler = await compile('@import "tailwindcss";', { base: root, onDependency() {} });
  const candidates = new Scanner({ sources: [] }).scanFiles([
    { content: source, extension: 'tsx' },
  ]);
  return `<style>${compiler.build(candidates)}</style>${markup}`;
}

test(
  async ({ browser, page, id, key, download, openProject }) => {
    const image = await picture(
      browser,
      { width: 90, height: 60 },
      '<style>body{margin:0;background:linear-gradient(90deg,#ef4444 33%,#f59e0b 33% 66%,#3b82f6 66%)}</style><div style="position:absolute;left:20px;top:15px;width:50px;height:30px;background:#111"></div>'
    );
    const mask = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 180;
      canvas.height = 48;
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.beginPath();
      context.ellipse(60, 24, 55, 20, 0, 0, 7);
      context.fill();
      return canvas.toDataURL();
    });
    const list = cells('data:image/png;base64,' + image.toString('base64'), mask);
    const names = list.map(([name]) => name);
    const board = {
      width: CELL.width * COLUMNS,
      height: CELL.height * Math.ceil(list.length / COLUMNS),
    };
    const nodes = list.flatMap(([, layers], i) =>
      layers.map((node) => ({
        ...node,
        x: node.x + (i % COLUMNS) * CELL.width,
        y: node.y + Math.floor(i / COLUMNS) * CELL.height,
      }))
    );
    await openProject({
      application: 'NODRA',
      version: 2,
      name: 'Muestrario',
      artboardWidth: board.width,
      artboardHeight: board.height,
      background: '#17181C',
      nodes,
    });
    await id('canvas-node-' + nodes[0].id).waitFor();
    await key('Control+1');
    const box = await id('canvas-artboard-root').boundingBox();
    assert.deepEqual([box.width, box.height].map(Math.round), [board.width, board.height]);
    // La vista puede quedar a media altura de un píxel; así cada punto coincide con el suyo.
    await page.addStyleTag({
      content: `.board { background-image: none !important } .stage, .board { translate: ${Math.round(box.x) - box.x}px ${Math.round(box.y) - box.y}px }`,
    });
    await page.addStyleTag({
      content: '.canvas > :not(.board, .stage), .toast { visibility: hidden !important }',
    });
    const shot = () =>
      page.screenshot({ clip: { x: Math.round(box.x), y: Math.round(box.y), ...board } });
    const screen = await shot();
    const save = (name, data) => fs.writeFileSync(path.join(results, name), data);
    save('muestrario-pantalla.png', screen);

    const failures = [];
    const check = async (kind, image, limit, shift) => {
      save(`muestrario-${kind.replace(' ', '-')}.png`, image);
      const found = await compare(page, screen, image, names, board, shift);
      const bad = found
        .map((cell, i) => ({ ...cell, limit: limit(list[i][2] ?? {}) }))
        .filter((cell) => cell.limit !== null && cell.changed > cell.limit);
      const worst = found.reduce((a, b) => (b.changed > a.changed ? b : a));
      console.log(
        `${bad.length ? 'MAL' : 'OK'} ${kind}: lo que más cambia es «${worst.name}», ${(worst.changed * 100).toFixed(2)} %`
      );
      for (const { name, changed } of bad)
        failures.push(`${kind} · ${name}: ${(changed * 100).toFixed(2)} %`);
    };
    const show = (html, transparent) =>
      picture(
        browser,
        board,
        `<!doctype html><meta charset="utf-8"><style>${fontsCss()}</style><style>body{margin:0;background:${transparent ? '#fff' : '#17181C'};-webkit-font-smoothing:antialiased}svg{display:block}</style>${html}`
      );

    // El tema de la aplicación no puede cambiar los colores del diseño.
    await page.evaluate(() => document.documentElement.classList.toggle('dark'));
    await check('tema claro', await shot(), () => 0);
    await page.evaluate(() => document.documentElement.classList.toggle('dark'));

    // El margen es para los bordes de las curvas, que cada formato suaviza a su manera.
    await key('Control+e');
    await check('png', await download(id('export-png')), () => 0.005);
    const svg = (await download(id('export-svg'))).toString();
    save('muestrario.svg', svg);
    await check('svg', await show(svg), () => 0.01);

    const code = ({ code = 0.006 }) => (code === false ? null : code);
    const html = await download(id('export-html'));
    assert.match(html.fileName, /^Muestrario - web\.zip$/);
    const { 'index.html': index, ...pictures } = unzip(html);
    save('muestrario.html', inlined(index.toString(), pictures));
    await check('html', await show(inlined(index.toString(), pictures)), code, 1);

    const tsx = await download(id('export-tsx'));
    const { 'Muestrario.tsx': component, ...images } = unzip(tsx);
    save('muestrario.tsx', component);
    await check(
      'react',
      await show(await renderTsx(inlined(component.toString(), images))),
      code,
      1
    );

    await page.getByRole('button', { name: '2×', exact: true }).click();
    const double = await download(id('export-png'));
    assert.equal(double.fileName, 'Muestrario@2x.png');
    assert.deepEqual(
      [double.readUInt32BE(16), double.readUInt32BE(20)],
      [board.width * 2, board.height * 2]
    );
    await page.getByLabel('Fondo transparente').check();
    const clear = await download(id('export-png'));
    assert.equal(clear[25], 6, 'PNG con transparencia');
    assert.deepEqual(failures, []);
    console.log('OK tamaño doble y fondo transparente');
  },
  {
    viewport: { width: 1840, height: 1100 },
    // Letras suavizadas en grises, como en un PNG: el color depende de cada monitor.
    args: ['--disable-lcd-text'],
  }
);
