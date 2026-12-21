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

    const row = (n) => id('layer-item-' + n);
    const node = (n) => id('canvas-node-' + n);
    const all = (onlySelected = false) =>
      p
        .locator('[data-testid^="layer-item-"]' + (onlySelected ? '[aria-selected="true"]' : ''))
        .evaluateAll((els) => els.map((e) => e.dataset.testid.slice(11)));
    const parent = (n) =>
      node(n).evaluate((el) => el.parentElement.closest('[data-layer]')?.dataset.layer ?? null);
    const box = (n) => node(n).boundingBox();
    const same = (a, b) => {
      for (const k in a) assert.ok(Math.abs(a[k] - b[k]) < 0.15, k + ': ' + a[k] + ' ' + b[k]);
    };
    const title = 'el-header-title',
      badge = 'el-header-badge',
      header = 'el-header',
      footer = 'el-footer-actions';
    const original = await all();
    assert.deepEqual(original.slice(-3), [header, badge, title]);
    await row('frame-dialog').click();
    await p.getByTitle('Duplicar (Ctrl+J)', { exact: true }).waitFor();
    await key('Control+k');
    for (const [label, k] of [
      ['Duplicar selección', 'Ctrl+J'],
      ['Deseleccionar', 'Ctrl+D'],
    ])
      assert.equal(
        await p
          .getByRole('button', { name: new RegExp(label) })
          .locator('kbd')
          .innerText(),
        k
      );
    await key('Escape');
    await key('Control+d');
    assert.deepEqual(await all(true), []);
    assert.deepEqual(await all(), original);
    await row(badge).click();
    await row(badge).click({ button: 'right' });
    await p.getByText('Duplicar', { exact: true }).waitFor();
    await p.getByText('Ctrl+J', { exact: true }).waitFor();
    await key('Escape');
    await key('Control+j');
    assert.equal((await all()).length, original.length + 1);
    await key('Control+z');
    assert.deepEqual(await all(), original);
    console.log('OK menú, paleta, tooltip, Ctrl+J y Ctrl+D');
    const ctrl = (n) => row(n).click({ modifiers: ['Control'] });
    const shift = (n) => row(n).click({ modifiers: ['Shift'] });
    await row('el-status-row').getByRole('button').first().click();
    const visible = await all();
    assert.ok(!visible.includes('el-assignee-chip'));
    await row(title).click();
    await shift('el-tags-row');
    assert.deepEqual(await all(true), visible.slice(visible.indexOf('el-tags-row')));
    await shift(header);
    assert.deepEqual(await all(true), [header, badge, title]);
    await ctrl(header);
    assert.deepEqual(await all(true), [badge, title]);
    await ctrl(badge);
    assert.deepEqual(await all(true), [title]);
    await ctrl(badge);
    await key('Control+g');
    const group = await parent(title);
    assert.equal(await parent(badge), group);
    await key('Control+Shift+g');
    assert.equal(await parent(title), header);
    console.log('OK rangos inversos, filas plegadas, alternar capas y grupos');
    await row(header).click();
    const rotation = id('inspector-input-rotation');
    await rotation.fill('22');
    await rotation.press('Enter');
    const a = await box(badge),
      b = await box(title);
    await row(badge).click();
    await shift(title);
    await row(title).dragTo(id('layer-last-' + footer));
    assert.equal(await parent(title), footer);
    assert.equal(await parent(badge), footer);
    assert.deepEqual((await all()).slice(5, 7), [badge, title]);
    same(await box(title), b);
    same(await box(badge), a);
    await key('Control+z');
    assert.equal(await parent(title), header);
    same(await box(title), b);
    await key('Control+y');
    assert.equal(await parent(title), footer);
    await row(title).dragTo(id('layer-first-' + header));
    assert.equal(await parent(title), header);
    same(await box(title), b);
    await row(badge).click();
    await row(badge).dragTo(id('layer-first-root'));
    assert.equal((await all())[0], badge);
    assert.equal(await parent(badge), null);
    same(await box(badge), a);
    await row(title).click();
    await row(title).dragTo(id('layer-last-root'));
    assert.equal((await all()).at(-1), title);
    assert.equal(await parent(title), null);
    same(await box(title), b);
    assert.equal(
      await p
        .locator('[data-testid="canvas-viewport"] [data-layer]')
        .first()
        .getAttribute('data-layer'),
      title
    );
    await key('Control+z');
    assert.equal(await parent(title), header);
    await key('Control+y');
    assert.equal(await parent(title), null);
    await row(title).dragTo(row(badge), { targetPosition: { x: 80, y: 3 } });
    assert.equal((await all())[0], title);
    await row(title).dragTo(row(badge), { targetPosition: { x: 80, y: 26 } });
    assert.deepEqual((await all()).slice(0, 2), [badge, title]);
    await row(title).dragTo(row(header));
    assert.equal(await parent(title), header);
    same(await box(title), b);
    console.log(
      'OK arrastre múltiple, principio y final, extracción del último hijo y orden visual'
    );
    await p.setViewportSize({ width: 1400, height: 530 });
    const panel = id('layer-tree').locator('..');
    await row(badge).scrollIntoViewIfNeeded();
    const start = await row(badge).boundingBox(),
      port = await panel.boundingBox();
    const scroll = () => panel.evaluate((el) => el.scrollTop);
    const initial = await scroll();
    await p.mouse.move(start.x + 80, start.y + 13);
    await p.mouse.down();
    await p.mouse.move(start.x + 80, port.y + port.height - 10, { steps: 10 });
    await p.waitForFunction(
      ([selector, y]) => document.querySelector(selector).parentElement.scrollTop > y,
      ['[data-testid="layer-tree"]', initial]
    );
    await key('Escape');
    await p.mouse.up();
    console.log('OK desplazamiento al arrastrar cerca del borde');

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
