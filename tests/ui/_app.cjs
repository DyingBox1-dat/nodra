// Lo que comparten las pruebas que manejan la aplicación en Chrome.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '../..');
const results = path.join(root, 'test-results');
const { version } = require(path.join(root, 'package.json'));
const htmlPath = path.join(root, `NODRA-v${version.replace(/\.0$/, '')}.html`);
// NODRA_URL permite probar otra versión: NODRA_URL=http://localhost:5173 npm run test:ui
// «#ejemplo» abre el proyecto de muestra en un equipo sin proyectos.
const appUrl = (process.env.NODRA_URL ?? pathToFileURL(htmlPath).href) + '#ejemplo';

/** Atajos para que cada prueba se lea como lo que hace una persona. */
function helpers(page) {
  const id = (name) => page.getByTestId(name);
  const key = (keys) => page.keyboard.press(keys);
  const drag = async (x, y, dx, dy, { steps = 10 } = {}) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps });
    await page.mouse.up();
  };
  const download = async (target) => {
    const [file] = await Promise.all([page.waitForEvent('download'), target.click()]);
    return Object.assign(fs.readFileSync(await file.path()), {
      fileName: file.suggestedFilename(),
    });
  };
  return {
    page,
    id,
    key,
    drag,
    download,
    node: (name) => id('canvas-node-' + name),
    layer: (name) => id('layer-item-' + name),
    /** Arrastra un elemento desde su centro o desde otro punto de su caja. */
    move: async (target, dx, dy, fx = 0.5, fy = 0.5) => {
      const box = await target.boundingBox();
      await drag(box.x + box.width * fx, box.y + box.height * fy, dx, dy);
    },
    status: () => id('statusbar-selection-label').innerText(),
    saved: () => page.locator('[data-active-state="saved"]').waitFor(),
    dirty: () => page.locator('[data-active-state="dirty"]').waitFor(),
    tabs: () => page.getByTitle('Cerrar pestaña').count(),
    home: () => page.getByTitle('Pantalla de inicio y proyectos recientes').click(),
    /** Entrega una imagen a NODRA como si se eligiera del disco. */
    importImage: async (buffer, name = 'captura.png') => {
      const input = page.locator('input[accept="image/*"]').first();
      if (!(await input.count()))
        await page.getByRole('button', { name: 'Importar', exact: true }).click();
      await input.setInputFiles({ name, mimeType: 'image/png', buffer });
      await id('capture-stage').waitFor();
    },
    /** Suelta un proyecto sobre la ventana. */
    openProject: (data, name = 'proyecto.json') =>
      page.evaluate(
        ([text, name]) => {
          const dataTransfer = new DataTransfer();
          dataTransfer.items.add(new File([text], name, { type: 'application/json' }));
          document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }));
        },
        [typeof data === 'string' ? data : JSON.stringify(data), name]
      ),
    /** Descarga el proyecto abierto y lo devuelve como objeto. */
    exportJson: async () => {
      const open = await id('export-dialog').isVisible();
      if (!open) await key('Control+e');
      const project = JSON.parse((await download(id('export-json'))).toString());
      if (!open) await key('Escape');
      return project;
    },
    /** Colores [r, g, b, a] de una imagen en los puntos indicados. */
    colorsAt: (png, points) =>
      page.evaluate(
        async ([url, points]) => {
          const image = new Image();
          image.src = url;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          return points.map(([x, y]) => [...context.getImageData(x, y, 1, 1).data]);
        },
        ['data:image/png;base64,' + png.toString('base64'), points]
      ),
  };
}

/** Los archivos de un ZIP sin comprimir, como los que hace NODRA. */
function unzip(buffer) {
  const files = {};
  for (let at = 0; buffer.readUInt32LE(at) === 0x04034b50; ) {
    const [size, nameSize, extra] = [18, 26, 28].map((offset, i) =>
      i ? buffer.readUInt16LE(at + offset) : buffer.readUInt32LE(at + offset)
    );
    const start = at + 30 + nameSize + extra;
    files[buffer.toString('utf8', at + 30, at + 30 + nameSize)] = buffer.subarray(
      start,
      start + size
    );
    at = start + size;
  }
  return files;
}

/** Dibuja una página de prueba y devuelve su imagen. */
async function picture(browser, viewport, html) {
  const page = await browser.newPage({ viewport });
  await page.setContent(html);
  const png = await page.screenshot();
  await page.close();
  return png;
}

/** Apunta los errores de la página, también los que React recoge y solo escribe en la consola. */
function watchErrors(page, errors) {
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push('Consola: ' + message.text());
  });
}

/**
 * Abre la aplicación, hace la prueba y cierra el navegador. También falla si la
 * página tuvo errores, y en ese caso deja una imagen en test-results.
 */
async function test(
  check,
  { viewport = { width: 1440, height: 900 }, init, open = true, args } = {}
) {
  fs.mkdirSync(results, { recursive: true });
  const name = path.basename(process.argv[1], '.cjs');
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args });
  const errors = [];
  let page;
  try {
    const context = await browser.newContext({
      viewport,
      acceptDownloads: true,
      // Sin animaciones, para que las medidas no dependan del momento.
      reducedMotion: 'reduce',
    });
    page = await context.newPage();
    page.setDefaultTimeout(8000);
    watchErrors(page, errors);
    if (init) await page.addInitScript(init);
    if (open) {
      await page.goto(appUrl);
      await page.locator('[data-save-state]').waitFor();
    }
    await check({ browser, context, errors, ...helpers(page) });
    if (errors.length) throw Error('La página tuvo errores.');
  } catch (error) {
    await page?.screenshot({ path: path.join(results, name + '-fallo.png') }).catch(() => {});
    console.error(error);
    if (errors.length) console.error('Errores en la página:\n' + errors.join('\n'));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
module.exports = {
  root,
  results,
  version,
  htmlPath,
  appUrl,
  helpers,
  picture,
  unzip,
  watchErrors,
  test,
};
