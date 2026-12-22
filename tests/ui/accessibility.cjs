// Que se pueda usar con un lector de pantalla, en contraste alto y con la letra al 200 %.
const { appUrl, test } = require('./_app.cjs');
const assert = require('node:assert/strict');

/** Controles a la vista que un lector de pantalla no sabría nombrar. */
const unnamed = (page) =>
  page.evaluate(() => {
    const name = (el) =>
      el.getAttribute('aria-label') ||
      el.labels?.[0]?.textContent ||
      (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? '' : el.textContent) ||
      el.getAttribute('title') ||
      el.getAttribute('placeholder');
    const controls = 'button,input,select,textarea,a[href],[role=button],[role=tab],[tabindex="0"]';
    return [...document.querySelectorAll(controls)]
      .filter((el) => el.getClientRects().length && !el.closest('[inert],[aria-hidden=true]'))
      .filter((el) => !(name(el) || '').trim())
      .map((el) => el.outerHTML.slice(0, 120));
  });

const style = (locator, property) =>
  locator.evaluate((el, property) => getComputedStyle(el)[property], property);

test(async ({ browser, page, id, key }) => {
  await id('canvas-node-el-header-title').click();
  for (const [name, open] of [
    ['el editor', async () => {}],
    ['exportar', () => key('Control+e')],
    ['importar', () => key('Control+i')],
    ['proyecto nuevo', () => key('Control+n')],
  ]) {
    await open();
    assert.deepEqual(await unnamed(page), [], 'Sin nombre en ' + name);
    await key('Escape');
  }
  console.log('OK los controles de las tareas principales tienen nombre');

  const high = await browser.newPage({ forcedColors: 'active', colorScheme: 'dark' });
  await high.goto(appUrl);
  await high.getByTestId('canvas-node-el-header-title').click();
  // El diseño conserva sus colores y lo elegido se distingue.
  assert.equal(await style(high.getByTestId('canvas-artboard-root'), 'forcedColorAdjust'), 'none');
  assert.equal(await style(high.locator('.selection-box'), 'outlineStyle'), 'solid');
  assert.equal(await style(high.getByTestId('mode-tab-lienzo'), 'outlineStyle'), 'solid');
  assert.equal(await style(high.getByTestId('mode-tab-captura'), 'outlineStyle'), 'none');
  await high.close();
  console.log('OK en contraste alto se ven el diseño, la selección y la pestaña elegida');

  // La ventana de 1366 × 768 con la letra al 200 %.
  await page.setViewportSize({ width: 683, height: 384 });
  const overlaps = await page.locator('.topbar').evaluate((bar) => {
    const boxes = [...bar.querySelectorAll('button, input, img')]
      .filter((el) => el.getClientRects().length)
      .map((el) => ({ name: el.textContent || el.ariaLabel, r: el.getBoundingClientRect() }));
    return boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter((b) => a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1)
        .map((b) => `${a.name} / ${b.name}`)
        .concat(a.r.right > window.innerWidth + 1 ? [`${a.name} se sale`] : [])
    );
  });
  assert.deepEqual(overlaps, []);
  console.log('OK con la letra al 200 % la barra de arriba no se monta');
});
