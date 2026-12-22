// Pincel: color, tamaño con el ratón, punta, opacidad, historial y recarga.
const { test } = require('./_app.cjs');
const assert = require('node:assert/strict');

test(
  async ({ page, id, key, node, saved }) => {
    await node('frame-dialog').waitFor();
    const input = (label) => page.getByLabel(label, { exact: true });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const fill = async (label, value) => {
      await input(label).fill(String(value));
      await input(label).press('Enter');
    };
    const strokes = page.locator('[data-geometry="brush"]');
    const front = () => input('Color frontal').inputValue();

    await key('b');
    await button('Cuadrada').click();
    assert.equal(await input('Espaciado').inputValue(), '1');
    await fill('Tamaño del pincel', 20);
    await fill('HEX', '#2288AA');
    assert.equal(await input('B').inputValue(), '170');
    await fill('R', 51);
    assert.equal(await front(), '#3388aa');
    await input('Color de fondo').fill('#cc9922');
    await key('x');
    assert.equal(await front(), '#cc9922');
    await key('x');
    assert.equal(await front(), '#3388aa');
    await input('Saturación y luminosidad').click({ position: { x: 105, y: 60 } });
    const chosen = await front();
    await input('Tono').press('ArrowRight');
    assert.notEqual(chosen, await front());
    await fill('HEX', '#2488AA');
    await fill('Opacidad', 63);
    await input('Incluir en diseño').check();

    const frame = await node('frame-dialog').boundingBox();
    const x = Math.round(frame.x + 60);
    const y = Math.round(frame.y + 110);
    await page.mouse.move(x, y);
    await page.keyboard.down('Alt');
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(x + 55, y + 90);
    const preview = id('brush-preview');
    assert.equal(await preview.innerText(), '75 px');
    const tip = preview.locator('div').first();
    assert.equal(await tip.evaluate((el) => el.style.borderRadius), '0px');
    await page.mouse.move(x - 10, y);
    assert.equal(await preview.innerText(), '10 px');
    await page.keyboard.up('Alt');
    await page.mouse.up({ button: 'right' });
    assert.equal(await preview.count(), 0);
    assert.equal(await page.getByRole('menu').count(), 0, 'No debe abrirse el menú');
    assert.equal(await strokes.count(), 0);
    assert.equal(await input('Tamaño del pincel').inputValue(), '10');

    await page.mouse.down();
    await page.mouse.move(x + 280, y + 80);
    await page.mouse.up();
    await strokes.waitFor();
    assert.equal(await strokes.locator('svg').evaluate((el) => el.style.opacity), '0.63');
    const shape = strokes.locator('path');
    assert.equal(await shape.getAttribute('fill'), '#2488AA');
    assert.ok((await shape.getAttribute('d')).includes('h10v10'));
    const solid = await shape.evaluate((path) => {
      const { width, height } = path.getBBox();
      return Array.from({ length: 500 }, (_, i) => i / 500).every((t) =>
        path.isPointInFill(new DOMPoint(5 + (width - 10) * t, 5 + (height - 10) * t))
      );
    });
    assert.ok(solid, 'Un trazo rápido no puede tener huecos');
    await key('Control+z');
    assert.equal(await strokes.count(), 0);
    await key('Control+y');
    await strokes.waitFor();

    await button('Redonda').click();
    await fill('Espaciado', 40);
    await button('Cuadrada').click();
    assert.equal(await input('Espaciado').inputValue(), '1', 'Cada punta recuerda el suyo');
    await button('Redonda').click();
    assert.equal(await input('Espaciado').inputValue(), '40');
    await button('Usar #2488AA').click();
    await page.mouse.click(x, y + 100);
    assert.equal(await strokes.count(), 2);
    assert.match(await strokes.nth(1).locator('path').getAttribute('d'), /a5 5/);
    await key('Control+s');
    await saved();
    await page.reload();
    await strokes.nth(1).waitFor();
    assert.equal(await strokes.first().locator('path').getAttribute('fill'), '#2488AA');
    console.log('OK colores, X, Alt y botón derecho, punta, opacidad, historial y recarga');
  },
  { viewport: { width: 1540, height: 1040 } }
);
