// La interfaz en sí: ventanas pequeñas, menús, diálogos, teclado y portapapeles.
const { picture, results, test } = require('./_app.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');

test(async ({ browser, page, id, key, node, home, tabs }) => {
  const photo = (name) => page.screenshot({ path: path.join(results, `interfaz-${name}.png`) });
  /** Botones a la vista que quedan cortados o tapados por el borde de la ventana. */
  const cut = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.topbar button, .toolbar button, .document-tabs button')]
        .filter((button) => button.offsetWidth)
        .map((button) => [button.getBoundingClientRect(), button.ariaLabel ?? button.textContent])
        .filter(([box]) => box.left < 0 || box.right > innerWidth + 0.5 || box.top < 0)
        .map(([, name]) => name)
    );
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  /* ---- Ventanas pequeñas ---- */
  for (const [width, height] of [
    [800, 540],
    [1024, 640],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(80);
    assert.deepEqual(await cut(), [], `botones cortados a ${width} px`);
    assert.ok((await wide()) <= 0, `la página se desborda a ${width} px`);
    const main = await page.locator('main').boundingBox();
    assert.ok(main.width >= 240 && main.height >= 300, `lienzo de ${main.width}×${main.height}`);
    await photo(width);
  }

  /* ---- Menús ---- */
  await page.setViewportSize({ width: 800, height: 540 });
  const inside = async (locator) => {
    const box = await locator.boundingBox();
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 800 && box.y + box.height <= 540);
  };
  const main = await page.locator('main').boundingBox();
  await page.mouse.click(main.x + main.width - 6, main.y + main.height - 6, { button: 'right' });
  await inside(page.getByRole('menu', { name: 'Acciones' }));
  await key('Escape');
  assert.equal(await page.getByRole('menu').count(), 0);
  for (const keys of ['Control+e', 'Control+k', 'Control+n', 'Control+i', 'F1']) {
    await key(keys);
    await inside(page.getByRole('dialog'));
    await key('Escape');
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Archivo', exact: true }).click();
  await key('ArrowDown');
  assert.match(await page.locator(':focus').innerText(), /Nuevo proyecto/);
  await key('ArrowRight');
  await page.getByRole('menu', { name: 'Edición' }).waitFor();
  await key('Escape');

  /* ---- Diálogos: foco dentro, Escape los cierra y el foco vuelve ---- */
  const search = page.getByRole('button', { name: 'Buscar un comando' });
  await search.focus();
  await key('Enter');
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  assert.ok(await dialog.getAttribute('aria-label'));
  assert.ok(await dialog.evaluate((el) => el.contains(document.activeElement)));
  await key('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert.ok(await search.evaluate((el) => el === document.activeElement));
  await key('Control+k');
  await page.keyboard.type('tema claro');
  await key('Enter');
  await page.locator('html:not(.dark)').waitFor();
  await photo('claro');
  await key('Control+k');
  await page.keyboard.type('tema oscuro');
  await key('Enter');
  await page.locator('html.dark').waitFor();

  /* ---- Teclado ---- */
  await page.locator('main').focus();
  const panels = () => page.locator('aside:visible').count();
  const before = await panels();
  await key('Tab');
  assert.ok((await panels()) < before, 'Tabulador en el lienzo oculta los paneles');
  await key('Tab');
  assert.equal(await panels(), before);
  await search.focus();
  await key('Tab');
  assert.equal(await panels(), before, 'fuera del lienzo Tabulador solo mueve el foco');
  await node('frame-dialog').waitFor();

  /* ---- Una imagen desde la pantalla de inicio: elegida o pegada ---- */
  const png = await picture(browser, { width: 320, height: 200 }, '<h1>Hola</h1>');
  const open = await tabs();
  await home();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: /Importar una captura/ }).click(),
  ]);
  await chooser.setFiles({ name: 'elegida.png', mimeType: 'image/png', buffer: png });
  await id('capture-stage').waitFor();
  await key('Escape');
  await page.evaluate((data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([bytes], 'pegada.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, clipboardData }));
  }, png.toString('base64'));
  await id('capture-stage').waitFor();
  await id('create-layers').click();
  await page.getByText('Captura separada en capas').waitFor();
  assert.equal(await tabs(), open + 1);
  console.log('OK ventanas pequeñas, menús, diálogos, teclado y pegar en Inicio');
});
