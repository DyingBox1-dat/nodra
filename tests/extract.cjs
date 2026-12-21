const { chromium } = require('playwright');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const id = (k) => p.getByTestId(k);
  const key = (k) => p.keyboard.press(k);
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on('pageerror', (err) => errors.push(err.message));
  try {
    await fs.mkdir('test-results', { recursive: true });
    const real = process.argv[2];
    const fixture = await browser.newPage({ viewport: { width: 749, height: 549 } });
    await fixture.setContent(`<style>body{margin:0;background:#0b0c0e;color:#fff;font:22px Arial}
 section{box-sizing:border-box;position:absolute;left:24px;top:16px;width:700px;height:153px;background:#2a261e;border:1px solid #806535;border-radius:22px;padding:20px 90px}
 b{background:#4e4025;position:absolute;left:21px;top:18px;border-radius:50%;width:51px;height:51px;display:grid;place-items:center}
 </style><section>Revisar el registro<b><svg width="26" height="26"><circle cx="13" cy="13" r="10" stroke="orange" fill="none" stroke-width="2"/><path d="M13 6 V13 L18 16" stroke="orange" fill="none" stroke-width="2"/></svg></b></section>`);
    const png = real ? await fs.readFile(real) : await fixture.screenshot();
    await fixture.close();
    await p.goto(pathToFileURL(path.resolve('NODRA-v2.8.html')).href);
    await id('mode-tab-captura').click();
    await p
      .locator('input[accept="image/*"]')
      .first()
      .setInputFiles({ name: 'Reloj.png', mimeType: 'image/png', buffer: png });
    await id('capture-stage').waitFor();
    assert.equal(await p.locator('[data-kind="button"]').count(), real ? 2 : 1);
    await id('create-layers').click();
    await id('capture-review').waitFor({ state: 'hidden' });
    const icon = p.locator('[data-geometry="button"]').first();
    const b = await icon.boundingBox();
    const z = b.width / 51;
    const drag = async (x, y, dx, dy) => {
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x + dx, y + dy, { steps: 10 });
      await p.mouse.up();
    };
    await drag(b.x + b.width / 2, b.y + b.height / 2, 0, 50 * z);
    assert.ok(Math.abs((await icon.boundingBox()).y - b.y - 50 * z) < 3);
    const download = async (loc) => {
      const [file] = await Promise.all([p.waitForEvent('download'), loc.click()]);
      return fs.readFile(await file.path());
    };
    if (real) {
      await key('Control+e');
      await fs.writeFile('test-results/reloj-movido.png', await download(id('export-comparison')));
      const doc = JSON.parse(await download(p.getByText('Proyecto (.JSON)', { exact: true })));
      doc.name = 'Reloj · Avisos';
      const button = doc.nodes
        .find((n) => n.type === 'frame')
        .children.find((n) => n.type === 'button');
      button.name = 'Reloj';
      doc.source.regions.find((n) => n.id === button.id).name = 'Reloj';
      await fs.writeFile('test-results/reloj-movido.json', JSON.stringify(doc));
      await key('Escape');
    }
    await key('Control+z');
    assert.deepEqual(await icon.boundingBox(), b);
    const mark = async () => {
      await key('m');
      await drag(b.x - 5 * z, b.y - 5 * z, 61 * z, 61 * z);
      await id('extract-region').waitFor();
    };
    const piece = p.locator('[data-geometry="image"]').nth(1);
    await mark();
    await key('Control+j');
    await piece.waitFor();
    await key('Control+z');
    await piece.waitFor({ state: 'hidden' });
    await mark();
    await key('Control+Shift+j');
    await piece.waitFor();
    const box = await piece.boundingBox();
    await drag(box.x + box.width / 2, box.y + box.height / 2, 0, z * 50);
    await key('Control+e');
    const comparison = await download(id('export-comparison'));
    const result = await download(p.getByText('Proyecto (.JSON)', { exact: true }));
    await key('Escape');
    if (real) await fs.writeFile('test-results/reloj-cortado.png', comparison);
    const colors = await p.evaluate(
      async (url) => {
        const im = new Image();
        im.src = url;
        await im.decode();
        const c = document.createElement('canvas');
        c.width = im.width;
        c.height = im.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(im, 0, 0);
        return [50, 100].map((y) =>
          Array.from(ctx.getImageData(749 + 70, y, 1, 1).data).slice(0, 3)
        );
      },
      'data:image/png;base64,' + comparison.toString('base64')
    );
    console.log('Fondo reparado e icono movido', colors);
    assert.deepEqual(colors[0], [42, 38, 30]);
    assert.notDeepEqual(colors[1], colors[0]);
    assert.ok(JSON.parse(result).nodes[0].cutMask);
    await key('Control+z');
    await key('Control+z');
    await piece.waitFor({ state: 'hidden' });
    await mark();
    for (const mode of ['color', 'transparent']) {
      await p.getByLabel('Reparar fondo').selectOption(mode);
      if (mode === 'color') await p.getByLabel('Color de reparación').fill('#089aba');
      await p.getByRole('button', { name: 'Cortar', exact: true }).click();
      await piece.waitFor();
      const cut = await piece.boundingBox();
      await drag(cut.x + cut.width / 2, cut.y + cut.height / 2, 0, z * 60);
      await key('Control+e');
      const both = await download(id('export-comparison'));
      await key('Escape');
      const px = await p.evaluate(
        async (url) => {
          const img = new Image();
          img.src = url;
          await img.decode();
          const ctx = document.createElement('canvas').getContext('2d');
          ctx.drawImage(img, -749, 0);
          return [...ctx.getImageData(70, 50, 1, 1).data];
        },
        'data:image/png;base64,' + both.toString('base64')
      );
      assert.deepEqual(px, mode === 'color' ? [8, 154, 186, 255] : [0, 0, 0, 0]);
      await key('Control+z');
      await key('Control+z');
      await piece.waitFor({ state: 'hidden' });
      await mark();
    }
    await p.getByLabel('Forma de recorte').selectOption('ellipse');
    await p.getByLabel('Reparar fondo').selectOption('brush');
    await p.getByRole('button', { name: 'Cortar', exact: true }).click();
    await piece.waitFor();
    await p.getByRole('button', { name: 'Cuentagotas', exact: true }).last().click();
    await p.mouse.click(b.x + 58 * z, b.y + 30 * z);
    await p.waitForFunction(
      () => document.querySelector('[aria-label="Color de reparación"]').value === '#2a261e'
    );
    await drag(b.x, b.y, 48 * z, 40 * z);
    await p.locator('[data-geometry="brush"]').waitFor();
    await key('Control+s');
    await p.locator('[data-active-state="saved"]').waitFor();
    await p.reload();
    await piece.waitFor();
    await p.locator('[data-geometry="brush"]').waitFor();
    assert.deepEqual(errors, []);
    console.log('OK reloj independiente, copiar, cortar, reparar, pincel y persistencia');
  } catch (e) {
    await p.screenshot({ path: 'test-results/extract-error.png' });
    throw e;
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
