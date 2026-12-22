// Moverse por el lienzo: mano, zoom y teclas. También la usa la prueba de Windows.
const { test } = require('./_app.cjs');
const assert = require('node:assert/strict');

async function checkNavigation(page) {
  const id = (name) => page.getByTestId(name);
  const viewport = id('canvas-viewport');
  const board = id('canvas-artboard-root');
  const title = id('canvas-node-el-header-title');
  const position = (locator) => locator.boundingBox();
  const closeTo = (actual, expected) =>
    assert.ok(Math.abs(actual - expected) < 1, actual + ' ≠ ' + expected);
  const press = (key) => page.keyboard.press(key);
  const zoomLabel = () => id('btn-zoom-reset').innerText();
  const cursor = () => viewport.evaluate((el) => getComputedStyle(el).cursor);
  const status = () => id('statusbar-selection-label').innerText();
  const drag = async (x, y, dx, dy) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
  };

  await title.click();
  const selected = await status();
  let initial = await position(board);
  let target = await position(title);
  await page.keyboard.down('Space');
  assert.equal(await cursor(), 'grab');
  await drag(target.x + 15, target.y + target.height / 2, 52, 34);
  await page.keyboard.up('Space');
  const panned = await position(board);
  closeTo(panned.x, initial.x + 52);
  closeTo(panned.y, initial.y + 34);
  closeTo(panned.width, initial.width);
  closeTo((await position(title)).x, target.x + 52);
  assert.equal(await status(), selected);

  initial = panned;
  target = await position(title);
  const x = target.x + 20;
  const y = target.y + target.height / 2;
  await page.keyboard.down('Space');
  await page.keyboard.down('Control');
  assert.equal(await cursor(), 'zoom-in');
  await drag(x, y, 120, 0);
  const enlarged = await position(board);
  const ratio = enlarged.width / initial.width;
  assert.ok(ratio > 1.4);
  closeTo(enlarged.x + (x - initial.x) * ratio, x);
  closeTo(enlarged.y + (y - initial.y) * ratio, y);
  await drag(x, y, -120, 0);
  const reduced = await position(board);
  closeTo(reduced.width, initial.width);
  closeTo(reduced.x, initial.x);
  closeTo(reduced.y, initial.y);
  await page.keyboard.up('Control');
  assert.equal(await cursor(), 'grab');
  await page.keyboard.up('Space');
  assert.equal(await cursor(), 'default');
  assert.equal(await status(), selected);

  // La rueda desplaza; con Ctrl acerca sin mover el punto que hay bajo el ratón.
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, 40);
  await page.waitForFunction(
    ([y]) =>
      document.querySelector('[data-testid="canvas-artboard-root"]').getBoundingClientRect().y < y,
    [reduced.y - 30]
  );
  await page.mouse.wheel(0, -40);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.waitForFunction(
    ([width]) =>
      document.querySelector('[data-testid="canvas-artboard-root"]').getBoundingClientRect().width >
      width,
    [reduced.width + 10]
  );
  await page.keyboard.up('Control');
  const rolled = await position(board);
  const scale = rolled.width / reduced.width;
  closeTo(rolled.x + (x - reduced.x) * scale, x);

  await press('Control+1');
  assert.equal(await zoomLabel(), '100%');
  await press('Control+=');
  assert.equal(await zoomLabel(), '125%');
  await press('Control+-');
  assert.equal(await zoomLabel(), '100%');
  await press('Control+0');
  const fit = await position(board);
  await press('z');
  assert.equal(await cursor(), 'zoom-in');
  await title.click();
  assert.ok((await position(board)).width > fit.width);
  await press('h');
  assert.equal(await cursor(), 'grab');
  await press('v');
  assert.equal(await cursor(), 'default');

  await press('Control+0');
  await title.dblclick();
  const editor = title.locator('textarea');
  await editor.fill('Título');
  await editor.press('End');
  await editor.press('Space');
  await editor.press('a');
  assert.equal(await editor.inputValue(), 'Título a');
  await editor.press('Escape');

  // La mano manda también sobre las herramientas de dibujo, y se suelta al cambiar de ventana.
  await press('b');
  const count = await viewport.locator('[data-layer]').count();
  const view = await position(viewport);
  await page.keyboard.down('Space');
  await drag(view.x + 90, view.y + 155, 32, 15);
  assert.equal(await viewport.locator('[data-layer]').count(), count);
  await viewport.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.equal(await cursor(), 'crosshair');
  await page.keyboard.up('Space');
  await press('v');
  await press('Control+0');
  console.log('OK mano temporal, zoom anclado, rueda, teclas de vista y edición de texto');
}

if (require.main === module) test(({ page }) => checkNavigation(page));
module.exports = { checkNavigation };
