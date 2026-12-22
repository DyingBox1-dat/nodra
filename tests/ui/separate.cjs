// Separar una captura en capas no debe cambiar lo que se ve, y al apartar una capa tiene que
// aparecer lo que había detrás, no una copia ni un parche.
const { appUrl, helpers, picture, root, test, watchErrors } = require('./_app.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

/** Pantallas del detector y el máximo de píxeles muy distintos que se acepta, en %. */
const SCREENS = [
  ['ajuste/5-tienda', 0.5],
  ['ajuste/6-tabla', 0.2],
  ['ajuste/21-hoja-calculo', 0.1],
  ['control/12-cabecera-degradada', 0.2],
  ['control/15-banca-movil', 0.2],
];

/** Pieza a pieza, las formas que más cuesta distinguir. Con «extra» se esconden algunas. */
const parts = (
  extra = ''
) => `<style>*{box-sizing:border-box}body{margin:0;font:16px/1.3 Arial;color:#111827;background:#f3f4f6}
  header{height:150px;background:linear-gradient(90deg,#4f46e5,#0ea5e9);color:#fff;padding:30px 40px}h1{margin:0;font-size:32px}
  body>:not(header){position:absolute}
  .card{left:40px;top:190px;width:360px;height:210px;background:#fff;border:1px solid #d1d5db;border-radius:14px;padding:24px;box-shadow:0 6px 20px rgba(15,23,42,.2)}
  .soft{left:40px;top:440px;width:360px;height:130px;background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:24px;box-shadow:0 1px 3px rgba(0,0,0,.1)}
  .pill{left:460px;top:190px;padding:7px 18px;border-radius:99px;background:#dcfce7;color:#166534;font-size:14px}
  .go{left:460px;top:250px;width:180px;height:46px;display:grid;place-items:center;border-radius:10px;background:linear-gradient(90deg,#db2777,#f59e0b);color:#fff;font-weight:700}
  .tab{left:460px;top:330px;width:170px;height:48px;display:grid;place-items:center;background:#e0e7ff;border-bottom:3px solid #4338ca;color:#312e81}
  ${extra}</style><header><h1>Panel de contratos</h1></header>
  <div class="card">Contrato de mantenimiento</div><div class="soft">Contrato de limpieza</div><div class="pill">Pagado</div><div class="go">Continuar</div><div class="tab">Facturas</div>`;

const close = (a, b, slack) => a.every((v, k) => Math.abs(v - b[k]) <= slack);

test(
  async ({ browser, page, errors, id, key, importImage, exportJson, colorsAt }) => {
    /** Porcentaje de píxeles que cambian más de `step` niveles entre dos imágenes. */
    const compare = (a, b, step = 24) =>
      page.evaluate(
        async ([step, ...urls]) => {
          const [one, two] = await Promise.all(
            urls.map(async (url) => {
              const image = new Image();
              image.src = url;
              await image.decode();
              const canvas = document.createElement('canvas');
              canvas.width = image.width;
              canvas.height = image.height;
              const context = canvas.getContext('2d');
              context.drawImage(image, 0, 0);
              return context.getImageData(0, 0, image.width, image.height).data;
            })
          );
          let changed = 0;
          for (let i = 0; i < one.length; i += 4)
            if ([0, 1, 2].some((k) => Math.abs(one[i + k] - two[i + k]) > step)) changed++;
          return (400 * changed) / one.length;
        },
        [
          step,
          ...[a, b].map((png) =>
            typeof png === 'string' ? png : 'data:image/png;base64,' + png.toString('base64')
          ),
        ]
      );

    /* ---- Pantallas completas ---- */
    const separate = async ([name, most]) => {
      const file = path.join(root, 'tests/detector', name + '.html');
      const [, width, height] = /data-vista="(\d+)x(\d+)"/.exec(fs.readFileSync(file, 'utf8'));
      const view = { width: +width, height: +height };
      const shot = await browser.newPage({ viewport: view });
      await shot.goto(pathToFileURL(file).href);
      const png = await shot.screenshot();
      await shot.close();
      const other = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      other.setDefaultTimeout(30000);
      watchErrors(other, errors);
      const app = helpers(other);
      await other.goto(appUrl);
      await app.id('mode-tab-captura').click();
      await app.importImage(png);
      await app.id('create-layers').click();
      await app.id('capture-review').waitFor({ state: 'hidden' });
      await app.key('Control+e');
      const made = await app.download(app.id('export-png'));
      await other.close();
      const changed = await compare(png, made);
      assert.ok(changed < most, `${name}: cambia el ${changed.toFixed(2)} % (máximo ${most} %)`);
      return `${name.split('/')[1]} ${changed.toFixed(2)} %`;
    };
    const seen = [];
    for (const screen of SCREENS) seen.push(await separate(screen));
    console.log('OK separar pantallas sin que cambie lo que se ve: ' + seen.join(', '));

    /* ---- Cada pieza, con su forma ---- */
    const view = { width: 720, height: 610 };
    await id('mode-tab-captura').click();
    await importImage(await picture(browser, view, parts()));
    await id('create-layers').click();
    await id('capture-review').waitFor({ state: 'hidden' });
    const project = await exportJson();
    const image = (url) => (url.startsWith('@') ? project.images[url.slice(1)] : url);
    const nodes = project.nodes.flatMap((n) => [n, ...(n.children ?? [])]);
    const at = (x, y) =>
      nodes.find((n) => !n.locked && Math.abs(n.x - x) < 2 && Math.abs(n.y - y) < 2);
    const rgb = (color) => [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16));

    /** Un degradado de izquierda a derecha entre dos colores. */
    const ramp = (n, from, to) => {
      assert.equal(n.fillType, 'gradient');
      assert.ok(close(rgb(n.fill), from, 4), n.fill);
      assert.ok(close(rgb(n.gradientEndColor), to, 4), n.gradientEndColor);
      assert.ok(Math.abs(n.gradientAngle - 90) <= 1);
    };
    const top = at(0, 0);
    ramp(top, [79, 70, 229], [14, 165, 233]);
    assert.equal(top.children.length, 1, 'El título se mueve con su cabecera');

    /** Una ficha blanca con borde de un píxel, esquinas redondas y sombra. */
    const card = (n, stroke, corner, [y, blur], ink, force) => {
      assert.deepEqual([n.fill, n.strokeColor, n.strokeWidth], ['#FFFFFF', stroke, 1]);
      // Un píxel de margen: cómo se suavizan los bordes cambia de un equipo a otro.
      const radius = Object.values(n.borderRadius);
      assert.ok(
        radius.every((value) => Math.abs(value - corner) <= 1),
        'Esquinas: ' + radius
      );
      const { shadow } = n;
      const [r, g, b, alpha] = shadow.color.match(/[\d.]+/g).map(Number);
      assert.deepEqual([shadow.x, shadow.spread], [0, 0]);
      assert.ok(Math.abs(shadow.y - y) <= 1 && Math.abs(shadow.blur - blur) <= 3, 'Sombra');
      assert.ok(close([r, g, b], ink, 25) && Math.abs(alpha - force) < 0.04, shadow.color);
    };
    card(at(40, 190), '#D1D5DB', 14, [6, 20], [15, 23, 42], 0.2);
    // Donde la sombra toca este borde, los dos tienen casi el mismo gris.
    card(at(40, 440), '#E5E7EB', 12, [1, 3], [0, 0, 0], 0.1);
    const pill = at(460, 190);
    assert.equal(pill.shadow.color, 'transparent', 'La píldora no tiene sombra');
    assert.ok(Math.abs(pill.borderRadius.tl - pill.height / 2) <= 1, 'La píldora sigue redonda');
    ramp(at(460, 250), [219, 39, 119], [245, 158, 11]);
    const tab = at(460, 330);
    assert.deepEqual([tab.fill, tab.strokeWidth], ['#E0E7FF', 0]);
    const line = [85, 46];
    const png = Buffer.from(image(tab.content.iconUrl).split(',')[1], 'base64');
    assert.deepEqual((await colorsAt(png, [line]))[0], [67, 56, 202, 255], 'Conserva su raya');
    console.log('OK cabecera y botón en degradado, fichas con sombra, píldora y pestaña con raya');

    /* ---- Detrás no queda rastro ---- */
    const behind = await picture(browser, view, parts('body>*{visibility:hidden}'));
    const base = image(nodes.find((n) => n.name === 'Fondo de captura').content.imageUrl);
    // Una sombra se nota poco, pero se nota: aquí se mira casi al nivel exacto.
    const trace = await compare(behind, base, 4);
    assert.ok(trace < 0.05, `En el fondo queda el ${trace.toFixed(2)} % de lo que se separó`);
    console.log('OK el fondo queda limpio');

    /* ---- Recortar sobre un degradado ---- */
    await key('Escape');
    const frame = page.locator('[data-layer]').first();
    const box = await frame.boundingBox();
    const z = box.width / view.width;
    await key('m');
    await page.mouse.move(box.x + 30 * z, box.y + 20 * z);
    await page.mouse.down();
    await page.mouse.move(box.x + 380 * z, box.y + 80 * z, { steps: 5 });
    await page.mouse.up();
    await id('extract-region').waitFor();
    await key('Control+Shift+j');
    const patch = page.locator('[data-geometry="image"]').last();
    await patch.waitFor();
    await key('Delete');
    await key('Control+e');
    const [file] = await Promise.all([page.waitForEvent('download'), id('export-png').click()]);
    const points = [60, 120, 200, 300, 360].map((x) => [x, 50]);
    const clean = await picture(browser, view, parts('h1{visibility:hidden}'));
    const [wanted, got] = [
      await colorsAt(clean, points),
      await colorsAt(fs.readFileSync(await file.path()), points),
    ];
    points.forEach((p, i) =>
      assert.ok(close(wanted[i], got[i], 5), `En ${p}: ${got[i]} en vez de ${wanted[i]}`)
    );
    console.log('OK al cortar un texto sobre un degradado, el hueco sigue el degradado');
  },
  { viewport: { width: 1440, height: 900 } }
);
