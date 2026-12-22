// La lista de capas: elegir, plegar, agrupar y cambiar de sitio arrastrando.
const { test } = require('./_app.cjs');
const assert = require('node:assert/strict');

test(
  async ({ page, id, key, node, layer: row }) => {
    await node('frame-dialog').waitFor();
    const all = (selected = false) =>
      page
        .locator('[data-testid^="layer-item-"]' + (selected ? '[aria-selected="true"]' : ''))
        .evaluateAll((rows) =>
          rows
            .sort((a, b) => a.getBoundingClientRect().y - b.getBoundingClientRect().y)
            .map((item) => item.dataset.testid.slice(11))
        );
    const parent = (name) =>
      node(name).evaluate(
        (item) => item.parentElement.closest('[data-layer]')?.dataset.layer ?? null
      );
    const box = (name) => node(name).boundingBox();
    const same = (a, b) => {
      for (const side in a)
        assert.ok(Math.abs(a[side] - b[side]) < 0.15, `${side}: ${a[side]} ≠ ${b[side]}`);
    };
    /** Arrastra una fila hasta una altura de otra: 0 es su borde superior y 1 el inferior. */
    const dragRow = async (name, target, part) => {
      const [from, to] = [await row(name).boundingBox(), await row(target).boundingBox()];
      await page.mouse.move(from.x + 90, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x + 90, to.y + to.height * part, { steps: 8 });
      await page.mouse.up();
    };
    const title = 'el-header-title';
    const badge = 'el-header-badge';
    const header = 'el-header';
    const footer = 'el-footer-actions';
    const original = await all();
    assert.deepEqual(original.slice(-3), [header, badge, title]);

    await row('frame-dialog').click();
    await page.getByTitle('Duplicar (Ctrl+J)', { exact: true }).waitFor();
    await key('Control+k');
    for (const [label, keys] of [
      ['Duplicar', 'Ctrl+J'],
      ['Deseleccionar', 'Ctrl+D'],
    ])
      assert.equal(
        await page.getByRole('option', { name: label }).first().locator('kbd').innerText(),
        keys
      );
    await key('Escape');
    await key('Control+d');
    assert.deepEqual(await all(true), []);
    await row(badge).click();
    await row(badge).click({ button: 'right' });
    const option = page.getByRole('menuitem', { name: 'Duplicar' });
    assert.equal(await option.locator('kbd').innerText(), 'Ctrl+J');
    await key('Escape');
    await option.waitFor({ state: 'hidden' });
    await key('Control+j');
    assert.equal((await all()).length, original.length + 1);
    await key('Control+z');
    assert.deepEqual(await all(), original);
    console.log('OK menú, buscador de comandos, Ctrl+J y Ctrl+D');

    const ctrl = (name) => row(name).click({ modifiers: ['Control'] });
    const shift = (name) => row(name).click({ modifiers: ['Shift'] });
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
    console.log('OK rangos en los dos sentidos, filas plegadas, alternar capas y grupos');

    await row(header).click();
    const rotation = id('inspector-input-rotation');
    await rotation.fill('22');
    await rotation.press('Enter');
    const [a, b] = [await box(badge), await box(title)];
    await row(badge).click();
    await shift(title);
    // Al centro de un contenedor: las capas entran en él, delante de las que hay.
    await dragRow(title, footer, 0.5);
    assert.equal(await parent(title), footer);
    assert.equal(await parent(badge), footer);
    const inside = await all();
    assert.deepEqual(inside.slice(inside.indexOf(footer) + 1).slice(0, 2), [badge, title]);
    same(await box(title), b);
    same(await box(badge), a);
    await key('Control+z');
    assert.equal(await parent(title), header);
    same(await box(title), b);
    await key('Control+y');
    assert.equal(await parent(title), footer);
    await row(title).click();
    await dragRow(title, header, 0.5);
    assert.equal(await parent(title), header);
    same(await box(title), b);
    console.log('OK varias capas a otro contenedor sin moverse del sitio');

    // Por encima de la primera fila y por debajo de la última se sale a la raíz.
    await row(badge).click();
    await dragRow(badge, 'frame-dialog', 0.05);
    assert.equal((await all())[0], badge);
    assert.equal(await parent(badge), null);
    same(await box(badge), a);
    await row(title).click();
    const last = await row((await all()).at(-1)).boundingBox();
    const from = await row(title).boundingBox();
    await page.mouse.move(from.x + 90, from.y + 14);
    await page.mouse.down();
    await page.mouse.move(last.x + 20, last.y + last.height + 40, { steps: 8 });
    await page.mouse.up();
    assert.equal((await all()).at(-1), title);
    assert.equal(await parent(title), null);
    same(await box(title), b);
    const first = page.locator('[data-testid="canvas-viewport"] [data-layer]').first();
    assert.equal(await first.getAttribute('data-layer'), title, 'Debe quedar al fondo');
    await key('Control+z');
    assert.equal(await parent(title), header);
    await key('Control+y');
    assert.equal(await parent(title), null);
    await dragRow(title, badge, 0.05);
    assert.deepEqual((await all()).slice(0, 2), [title, badge]);
    await dragRow(title, badge, 0.95);
    assert.deepEqual((await all()).slice(0, 2), [badge, title]);
    await dragRow(title, header, 0.5);
    assert.equal(await parent(title), header);
    same(await box(title), b);
    console.log('OK principio, final, salir del contenedor y orden de pintado');

    await page.setViewportSize({ width: 1400, height: 420 });
    const panel = id('layer-tree').locator('..');
    await row(badge).scrollIntoViewIfNeeded();
    const [start, port] = [await row(badge).boundingBox(), await panel.boundingBox()];
    const initial = await panel.evaluate((item) => item.scrollTop);
    await page.mouse.move(start.x + 80, start.y + 13);
    await page.mouse.down();
    await page.mouse.move(start.x + 80, port.y + port.height - 10, { steps: 10 });
    await page.waitForFunction(
      ([selector, y]) => document.querySelector(selector).parentElement.scrollTop > y,
      ['[data-testid="layer-tree"]', initial]
    );
    await key('Escape');
    await page.mouse.up();
    assert.equal((await all())[0], badge, 'Escape cancela el cambio de sitio');
    console.log('OK la lista se desplaza al arrastrar cerca del borde');

    // Con el proyecto vacío, los paneles también se pueden esconder y cambiar.
    await page.setViewportSize({ width: 1540, height: 1040 });
    await page.locator('main').focus();
    await key('Control+a');
    await key('Delete');
    await page.getByText('Aquí verás las capas').waitFor();
    for (const name of ['Activos', 'Capas']) await page.getByRole('tab', { name }).click();
    await page.getByText('Aquí verás las capas').waitFor();
    await key('Control+z');
    assert.equal((await all())[0], badge);
    console.log('OK la lista vacía aguanta cambiar de panel');
  },
  { viewport: { width: 1540, height: 1040 } }
);
