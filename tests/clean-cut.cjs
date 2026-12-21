const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await browser.newPage({ viewport: { width: 1540, height: 1040 } });
  const id = (k) => p.getByTestId(k);
  const key = (k) => p.keyboard.press(k);
  const errors = [];
  p.setDefaultTimeout(5000);
  p.on('pageerror', (err) => errors.push(err.message));
  try {
    await p.goto(pathToFileURL(path.resolve('NODRA-v2.8.html')).href);
    await id('canvas-element-task-dialog').waitFor();

    const fixture = await browser.newPage({ viewport: { width: 720, height: 460 } });
    await fixture.setContent(
      '<style>body{margin:0;background:white}main{box-sizing:border-box;position:absolute;inset:30px;border:1px solid #e6dbd3;border-radius:22px;background:#fff}b{box-sizing:border-box;position:absolute;left:48px;top:125px;width:152px;height:64px;background:#fff;border:2px solid #e6dbd3;border-radius:22px;display:grid;place-items:center;color:#292929;font:bold 24px Arial}</style><main><b>Recibido</b></main>'
    );
    const buffer = await fixture.screenshot();
    await fixture.close();
    await id('mode-tab-captura').click();
    await p
      .locator('input[accept="image/*"]')
      .first()
      .setInputFiles({ name: 'Prueba.png', mimeType: 'image/png', buffer });
    await id('capture-stage').waitFor();

    await id('create-layers').click();
    const base = p.locator('[data-geometry="image"]').first();
    await base.waitFor();
    const drag = async (x, y, dx, dy) => {
      const b = await base.boundingBox();
      const z = b.width / 720;
      await p.mouse.move(b.x + x * z, b.y + y * z);
      await p.mouse.down();
      await p.mouse.move(b.x + (x + dx) * z, b.y + (y + dy) * z, { steps: 6 });
      await p.mouse.up();
    };
    const piece = p.locator('[data-geometry="image"]').nth(1);
    await key('Control+1');
    await key('m');
    await drag(57, 134, 196, 108);
    await id('extract-region').waitFor();
    await key('Control+d');
    assert.equal(await id('extract-region').count(), 0);
    await key('Control+=');
    await drag(57, 134, 196, 108);
    await key('Control+Shift+j');
    await piece.waitFor();
    await drag(155, 188, 270, 0);
    await key('Control+d');
    await p.mouse.move(10, 10);
    async function check() {
      const b = await base.boundingBox(),
        z = b.width / 720;
      const shot = await p.screenshot({
        clip: { x: b.x + 40 * z, y: b.y + 110 * z, width: 510 * z, height: 150 * z },
      });
      const values = await p.evaluate(
        async ({ src, z }) => {
          const img = new Image();
          img.src = src;
          await img.decode();
          const c = document.createElement('canvas');
          c.width = img.width;
          c.height = img.height;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0);
          function ink(x, y, w, h) {
            const data = ctx.getImageData(x * z, y * z, w * z, h * z).data;
            return data.reduce((n, v, i) => n + Number(i % 4 === 0 && v < 254), 0);
          }
          return {
            old: ink(1, 1, 240, 145),
            label: ink(326, 60, 120, 40),
            corner: ink(310, 47, 5, 4),
            outline: ink(350, 44, 55, 7),
          };
        },
        { src: 'data:image/png;base64,' + shot.toString('base64'), z }
      );
      assert.equal(values.old, 0, 'La zona reparada tiene píxeles residuales');
      assert.equal(values.corner, 0, 'Esquina rectangular artificial');
      assert.ok(
        values.outline > 30 && values.label > 100,
        'Se perdió el contorno original o el texto'
      );
    }
    await check();
    await key('Control+1');
    await check();
    await key('Control+z');
    await key('Control+z');
    await piece.waitFor({ state: 'hidden' });
    await key('Control+y');
    await key('Control+y');
    await key('Control+d');
    await check();
    console.log('OK Recibido, píxeles limpios a dos aumentos, contorno redondo e historial');

    assert.deepEqual(errors, []);
  } catch (err) {
    await p.screenshot({ path: 'test-results/' + path.basename(__filename) + '.png' });
    throw err;
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
