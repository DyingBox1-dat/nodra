// Mover un icono, copiarlo o cortarlo de una captura y reparar el hueco.
const { picture, test } = require('./_app.cjs');
const assert = require('node:assert/strict');

const W = 749;
test(
  async ({ browser, page, id, key, drag, download, importImage, exportJson, colorsAt, saved }) => {
    const png = await picture(
      browser,
      { width: W, height: 549 },
      `<style>body{margin:0;background:#0b0c0e;color:#fff;font:22px Arial}
      section{box-sizing:border-box;position:absolute;left:24px;top:16px;width:700px;height:153px;background:#2a261e;border:1px solid #806535;border-radius:22px;padding:20px 90px}
      b{background:#4e4025;position:absolute;left:21px;top:18px;border-radius:50%;width:51px;height:51px;display:grid;place-items:center}
      </style><section>Revisar el registro<b><svg width="26" height="26"><circle cx="13" cy="13" r="10" stroke="orange" fill="none" stroke-width="2"/><path d="M13 6 V13 L18 16" stroke="orange" fill="none" stroke-width="2"/></svg></b></section>`
    );
    await id('mode-tab-captura').click();
    await importImage(png);
    assert.equal(await page.locator('.review-region[data-kind="button"]').count(), 1);
    await id('create-layers').click();
    await id('capture-review').waitFor({ state: 'hidden' });
    const icon = page.locator('[data-geometry="button"]').first();
    const b = await icon.boundingBox();
    const z = b.width / 51;
    await drag(b.x + b.width / 2, b.y + b.height / 2, 0, 50 * z);
    assert.ok(Math.abs((await icon.boundingBox()).y - b.y - 50 * z) < 3);
    await key('Control+z');
    assert.deepEqual(await icon.boundingBox(), b);

    const mark = async () => {
      await key('m');
      await drag(b.x - 5 * z, b.y - 5 * z, 61 * z, 61 * z);
      await id('extract-region').waitFor();
    };
    const comparison = async () => {
      await key('Control+e');
      const image = await download(id('export-comparison'));
      await key('Escape');
      return image;
    };
    const piece = page.locator('[data-geometry="image"]').nth(1);
    const moveDown = async (distance) => {
      const box = await piece.boundingBox();
      await drag(box.x + box.width / 2, box.y + box.height / 2, 0, z * distance);
    };
    await mark();
    await key('Control+j');
    await piece.waitFor();
    await key('Control+z');
    await piece.waitFor({ state: 'hidden' });
    await mark();
    await key('Control+Shift+j');
    await piece.waitFor();
    await moveDown(50);
    const [hole, moved] = await colorsAt(await comparison(), [
      [W + 70, 50],
      [W + 70, 100],
    ]);
    assert.deepEqual(hole, [42, 38, 30, 255], 'El hueco toma el color de alrededor');
    assert.notDeepEqual(moved, hole);
    assert.ok((await exportJson()).nodes[0].cutMask);
    await key('Control+z');
    await key('Control+z');
    await piece.waitFor({ state: 'hidden' });
    console.log('OK mover, copiar y cortar un icono con el fondo reparado');

    await mark();
    for (const mode of ['color', 'transparent']) {
      await page.getByLabel('Reparar fondo').selectOption(mode);
      if (mode === 'color') await page.getByLabel('Color de reparación').fill('#089aba');
      await page.getByRole('button', { name: 'Cortar', exact: true }).click();
      await piece.waitFor();
      await moveDown(60);
      const [pixel] = await colorsAt(await comparison(), [[W + 70, 50]]);
      assert.deepEqual(pixel, mode === 'color' ? [8, 154, 186, 255] : [0, 0, 0, 0]);
      await key('Control+z');
      await key('Control+z');
      await piece.waitFor({ state: 'hidden' });
      await mark();
    }
    await page.getByLabel('Forma de recorte').selectOption('ellipse');
    await page.getByLabel('Reparar fondo').selectOption('brush');
    await page.getByRole('button', { name: 'Cortar', exact: true }).click();
    await piece.waitFor();
    // Queda listo el pincel, con el cuentagotas a mano para igualar el fondo.
    const bar = page.getByRole('group', { name: 'Ajustes de la herramienta' });
    await bar.getByRole('button', { name: 'Cuentagotas' }).click();
    await page.mouse.click(b.x + 58 * z, b.y + 30 * z);
    await page.waitForFunction(
      () => document.querySelector('[aria-label="Color del pincel"]').value === '#2a261e'
    );
    await drag(b.x, b.y, 48 * z, 40 * z);
    const stroke = page.locator('[data-geometry="brush"]');
    await stroke.waitFor();
    await key('Control+s');
    await saved();
    await page.reload();
    await piece.waitFor();
    await stroke.waitFor();
    console.log('OK capa de color, hueco transparente, elipse, reparar con pincel y recarga');
  },
  { viewport: { width: 1600, height: 1000 } }
);
