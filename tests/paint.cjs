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

    const input = (label) => p.getByLabel(label, { exact: true });
    const button = (name) => p.getByRole('button', { name, exact: true });
    const fill = async (l, v) => {
      await input(l).fill(String(v));
      await input(l).press('Enter');
    };
    const strokes = p.locator('[data-geometry="brush"]');
    const foreground = () => input('Color frontal').inputValue();
    await key('b');
    await button('Cuadrado').click();
    assert.equal(await input('Espaciado').inputValue(), '1');
    await fill('Espaciado', 0);
    assert.equal(await input('Espaciado').inputValue(), '1');
    await fill('Tamaño del pincel', 20);
    await fill('HEX', '#2288AA');
    assert.equal(await input('B').inputValue(), '170');
    await fill('R', 51);
    assert.equal(await foreground(), '#3388aa');
    await input('Color de fondo').fill('#cc9922');
    await key('x');
    assert.equal(await foreground(), '#cc9922');
    await key('x');
    assert.equal(await foreground(), '#3388aa');
    await input('Saturación y luminosidad').click({ position: { x: 105, y: 60 } });
    const chosen = await foreground();
    await input('Tono').press('ArrowRight');
    assert.notEqual(chosen, await foreground());
    await fill('HEX', '#2488AA');
    await fill('Opacidad del pincel', 63);
    await input('Incluir en diseño').check();
    const frame = await id('canvas-element-task-dialog').boundingBox();
    const x = Math.round(frame.x + 60),
      y = Math.round(frame.y + 110);
    await p.mouse.move(x, y);
    await p.keyboard.down('Alt');
    await p.mouse.down({ button: 'right' });
    await p.mouse.move(x + 55, y + 90);
    const preview = id('brush-preview');
    assert.equal(await preview.innerText(), '75 px');
    assert.equal(
      await preview
        .locator('div')
        .first()
        .evaluate((el) => el.style.borderRadius),
      '0px'
    );
    await p.mouse.move(x - 10, y);
    assert.equal(await preview.innerText(), '10 px');
    await p.keyboard.up('Alt');
    await p.mouse.up({ button: 'right' });
    assert.equal(await preview.count(), 0);
    assert.equal(await p.getByText('Duplicar', { exact: true }).count(), 0);
    assert.equal(await strokes.count(), 0);
    assert.equal(await input('Tamaño del pincel').inputValue(), '10');
    await p.mouse.down();
    await p.mouse.move(x + 280, y + 80);
    await p.mouse.up();
    await strokes.waitFor();
    assert.equal(await strokes.locator('svg').evaluate((el) => el.style.opacity), '0.63');
    const shape = strokes.locator('path');
    assert.equal(await shape.getAttribute('fill'), '#2488AA');
    assert.ok((await shape.getAttribute('d')).includes('h10v10'));
    assert.equal(
      await shape.evaluate((el) => {
        const b = el.getBBox();
        for (let i = 0; i < 500; i++) {
          const pt = new DOMPoint(5 + ((b.width - 10) * i) / 500, 5 + ((b.height - 10) * i) / 500);
          if (!el.isPointInFill(pt)) return false;
        }
        return true;
      }),
      true
    );
    await key('Control+z');
    assert.equal(await strokes.count(), 0);
    await key('Control+y');
    await strokes.waitFor();
    await button('Circular').click();
    await fill('Espaciado', 40);
    await button('Cuadrado').click();
    assert.equal(await input('Espaciado').inputValue(), '1');
    await button('Circular').click();
    assert.equal(await input('Espaciado').inputValue(), '40');
    await button('Usar #2488AA').click();
    await p.mouse.click(x, y + 100);
    assert.equal(await strokes.count(), 2);
    assert.match(await strokes.nth(1).locator('path').getAttribute('d'), /a5 5/);
    await key('Control+s');
    await p.locator('[data-active-state="saved"]').waitFor();
    await p.reload();
    await strokes.nth(1).waitFor();
    assert.equal(await strokes.first().locator('path').getAttribute('fill'), '#2488AA');
    console.log(
      'OK colores, X, Alt + botón derecho, tamaño, opacidad, trazo rápido, historial y recarga'
    );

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
