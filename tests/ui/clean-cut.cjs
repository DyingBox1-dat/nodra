// Cortar un botón de una captura no deja restos en el fondo ni esquinas falsas.
const { picture, test } = require('./_app.cjs');
const assert = require('node:assert/strict');

test(
  async ({ browser, page, id, key, drag: dragAt, importImage }) => {
    const png = await picture(
      browser,
      { width: 720, height: 460 },
      `<style>body{margin:0;background:white}
      main{box-sizing:border-box;position:absolute;inset:30px;border:1px solid #e6dbd3;border-radius:22px;background:#fff}
      b{box-sizing:border-box;position:absolute;left:48px;top:125px;width:152px;height:64px;background:#fff;border:2px solid #e6dbd3;border-radius:22px;display:grid;place-items:center;color:#292929;font:bold 24px Arial}
      </style><main><b>Recibido</b></main>`
    );
    await id('mode-tab-captura').click();
    await importImage(png);
    await id('create-layers').click();
    const base = page.locator('[data-geometry="image"]').first();
    const piece = page.locator('[data-geometry="image"]').nth(1);
    await base.waitFor();
    const drag = async (x, y, dx, dy) => {
      const box = await base.boundingBox();
      const zoom = box.width / 720;
      await dragAt(box.x + x * zoom, box.y + y * zoom, dx * zoom, dy * zoom);
    };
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
    await page.mouse.move(10, 10);

    async function check() {
      const box = await base.boundingBox();
      const zoom = box.width / 720;
      const shot = await page.screenshot({
        clip: {
          x: box.x + 40 * zoom,
          y: box.y + 110 * zoom,
          width: 510 * zoom,
          height: 150 * zoom,
        },
      });
      const values = await page.evaluate(
        async ({ src, zoom }) => {
          const image = new Image();
          image.src = src;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d');
          context.drawImage(image, 0, 0);
          function ink(x, y, w, h) {
            const { data } = context.getImageData(x * zoom, y * zoom, w * zoom, h * zoom);
            return data.reduce((n, v, i) => n + Number(i % 4 === 0 && v < 254), 0);
          }
          return {
            old: ink(1, 1, 240, 145),
            label: ink(326, 60, 120, 40),
            corner: ink(310, 47, 5, 4),
            outline: ink(350, 44, 55, 7),
          };
        },
        { src: 'data:image/png;base64,' + shot.toString('base64'), zoom }
      );
      assert.equal(values.old, 0, 'La zona reparada tiene restos');
      assert.equal(values.corner, 0, 'Esquina rectangular falsa');
      assert.ok(values.outline > 30 && values.label > 100, 'Se perdió el contorno o el texto');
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
    console.log('OK corte limpio a dos aumentos, contorno redondo e historial');
  },
  { viewport: { width: 1540, height: 1040 } }
);
