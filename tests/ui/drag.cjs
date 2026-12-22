// Mover capas con el ratón, también dentro de contenedores y a otros aumentos.
const { test } = require('./_app.cjs');
const assert = require('node:assert/strict');

test(
  async ({ page, id, key, node, layer, move, status, saved }) => {
    const root = node('frame-dialog');
    const title = node('el-header-title');
    const header = node('el-header');
    const badge = node('el-header-badge');
    const field = node('el-title-input');
    const footer = node('el-footer-actions');
    const publish = node('btn-publish');
    const draft = node('btn-draft');
    const position = async (target) => {
      const { x, y } = await target.boundingBox();
      return [x, y].map((n) => Math.round(n * 10) / 10);
    };
    const positions = (...targets) => Promise.all(targets.map(position));
    const undo = () => key('Control+z');
    await root.waitFor();
    // Al 100 % un píxel de la pantalla es uno del lienzo.
    await key('Control+1');

    const before = await positions(root, header, title, badge);
    await move(title, 20, 10);
    const after = await positions(root, header, title, badge);
    const delta = after.map(([x, y], i) => [
      Math.round(x - before[i][0]),
      Math.round(y - before[i][1]),
    ]);
    assert.deepEqual(delta, [
      [0, 0],
      [0, 0],
      [20, 10],
      [0, 0],
    ]);
    assert.match(await status(), /Título: Editar Tarea/);
    await undo();
    assert.deepEqual(await position(title), before[2]);
    await key('Control+Shift+z');
    assert.deepEqual(await position(title), after[2]);
    await undo();
    console.log('OK solo se mueve la capa elegida, y se deshace en un paso');

    /** El ajuste magnético puede desviar hasta 2 píxeles. */
    async function expectMove(target, dx, dy, still, fx, fy) {
      const start = await position(target);
      const others = await positions(...still);
      await move(target, dx, dy, fx, fy);
      const end = await position(target);
      const real = [end[0] - start[0], end[1] - start[1]];
      assert.ok(
        Math.abs(real[0] - dx) <= 2 && Math.abs(real[1] - dy) <= 2,
        `Se movió ${real} en lugar de ${[dx, dy]}`
      );
      assert.deepEqual(await positions(...still), others);
      await undo();
      assert.deepEqual(await position(target), start);
    }
    await expectMove(field, 28, -10, [root, header, title]);
    await expectMove(publish, -16, -24, [root, footer, draft]);
    await expectMove(badge, 50, 0, [root, header, title]);
    await expectMove(header, -10, 10, [root, field], 0.9, 0.5);
    await id('btn-zoom-out').click();
    await expectMove(title, 18, 16, [badge, header, root]);
    await id('btn-zoom-in').click();
    console.log('OK campo, botón, insignia, contenedor interno y otro aumento');

    await title.click();
    await badge.click({ modifiers: ['Shift'] });
    assert.match(await status(), /^2 elementos/);
    await badge.click({ modifiers: ['Shift'] });
    assert.match(await status(), /Título: Editar Tarea/);
    for (const name of ['el-header-title', 'el-header', 'frame-dialog']) {
      const lock = id('layer-lock-toggle-' + name);
      await lock.click();
      const start = await positions(root, header, title);
      await move(title, 20, 10);
      assert.deepEqual(await positions(root, header, title), start);
      await lock.click();
    }
    console.log('OK selección con Mayús, bloqueo de la capa y de sus contenedores');

    await id('btn-preview-toggle').click();
    const original = await position(root);
    await field.locator('input').fill('Prueba de edición en vista previa');
    await move(title, 30, 10);
    assert.deepEqual(await position(root), original);
    await id('btn-preview-toggle').click();
    const start = await position(title);
    await title.dblclick();
    const editor = title.locator('textarea');
    await editor.fill('Título de prueba');
    await editor.press('Enter');
    assert.equal(await title.innerText(), 'Título de prueba');
    assert.deepEqual(await position(title), start);
    await undo();
    await move(root, 24, 16, 0.015, 0.5);
    const [movedRoot, movedTitle] = await positions(root, title);
    assert.ok(Math.abs(movedRoot[0] - original[0] - 24) <= 2);
    assert.ok(Math.abs(movedTitle[1] - start[1] - 16) <= 2);
    assert.match(await status(), /Contenedor Principal/);
    await undo();
    assert.deepEqual(await position(root), original);
    console.log('OK vista previa, doble clic para escribir y mover el panel por su margen');

    await layer('el-header-title').click();
    const read = () =>
      Promise.all(['x', 'y'].map((axis) => id('inspector-input-' + axis).inputValue()));
    const old = (await read()).map(Number);
    await move(title, 17, 8);
    const next = await read();
    assert.ok(Number(next[0]) > old[0] && Number(next[1]) > old[1]);
    await key('Control+s');
    await saved();
    await page.reload();
    await root.waitFor();
    assert.deepEqual(await read(), next);
    assert.deepEqual(await position(root), original);
    await layer('el-header').click();
    const rotation = id('inspector-input-rotation');
    await rotation.fill('15');
    await rotation.press('Enter');
    assert.equal(await rotation.inputValue(), '15');
    await expectMove(title, 24, -10, [root, header, badge]);
    console.log('OK inspector, guardado y arrastre dentro de un contenedor girado');
  },
  { viewport: { width: 1366, height: 860 } }
);
