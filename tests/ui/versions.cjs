// Dos versiones del mismo proyecto: ninguna tapa a la otra sin preguntar.
const { helpers, test } = require('./_app.cjs');
const { database, drafted, fakeFiles, openWindow } = require('./_storage.cjs');
const assert = require('node:assert/strict');

/** Los proyectos guardados en este equipo, con la posición de su título. */
const stored = (page) =>
  database(page, {
    run: async (tx, wait) => {
      const find = (nodes, id) => {
        for (const node of nodes) {
          const found = node.id === id ? node : find(node.children ?? [], id);
          if (found) return found;
        }
      };
      const rows = await wait(tx.objectStore('projects').getAll());
      return rows.map(({ name, nodes }) => ({ name, x: find(nodes, 'el-header-title').x }));
    },
  });

test(
  async ({ page, context, errors, id, key, node, saved, dirty, tabs }) => {
    const title = node('el-header-title');
    const x = (on = page) => on.getByTestId('inspector-input-x').inputValue();
    const run = async (command) => {
      await key('Control+k');
      await page.keyboard.type(command);
      await key('Enter');
      // La orden sale cuando la paleta ya se ha cerrado.
      await page.waitForTimeout(50);
    };
    const sorted = async (on = page) =>
      (await stored(on)).map((project) => project.x).sort((a, b) => a - b);

    await title.click();
    const start = +(await x());
    await key('ArrowRight');
    await key('Control+s');
    await saved();
    await run('proyecto de ejemplo');
    assert.equal(await tabs(), 2);
    await title.click();
    assert.equal(+(await x()), start, 'El ejemplo se abre como nuevo');
    await run('proyecto de ejemplo');
    assert.equal(await tabs(), 2, 'Sin tocar no hace falta otro');
    await title.click();
    await key('ArrowLeft');
    await key('Control+s');
    await saved();
    assert.deepEqual(await sorted(), [start - 1, start + 1]);
    console.log('OK abrir el ejemplo no tapa lo que ya se hizo con él');

    /* ---- El archivo cambia fuera de NODRA ---- */
    const output = (text) =>
      page.evaluate((value) => (value ? (window.output = value) : window.output), text);
    const outside = () => page.getByText('ha cambiado fuera de NODRA').first();
    await key('Control+Shift+s');
    await saved();
    const mine = await output();
    const theirs = mine.replace(/"name": "[^"]+"/, '"name": "Desde otro equipo"');
    await output(theirs);
    await key('ArrowLeft');
    await key('Control+s');
    await outside().waitFor();
    await id('ask-cancel').click();
    await dirty();
    assert.equal(await output(), theirs);
    // Al abrirlo se ve lo que hay en el archivo, en otra pestaña.
    await key('Control+o');
    await page.waitForFunction(() => document.title.startsWith('Desde otro equipo'));
    assert.equal(await tabs(), 3);
    await page.getByTitle('Cerrar pestaña').nth(1).click();
    await id('ask-discard').click();
    const count = (await stored(page)).length;
    // Abrir otra vez un archivo que no ha cambiado no lo repite en Inicio.
    await page.getByTitle('Cerrar pestaña').nth(1).click();
    await key('Control+o');
    await page.waitForFunction(() => document.title.startsWith('Desde otro equipo'));
    assert.equal((await stored(page)).length, count);
    await output(mine);
    await title.click();
    await key('ArrowRight');
    await key('Control+s');
    await outside().waitFor();
    await id('ask-replace').click();
    await saved();
    assert.equal(JSON.parse(await output()).name, 'Desde otro equipo');
    await key('ArrowRight');
    await key('Control+s');
    await saved();
    console.log('OK un archivo cambiado por otro programa no se pisa sin preguntar');

    /* ---- Dos ventanas con el mismo proyecto ---- */
    const other = await openWindow(context, errors);
    const second = helpers(other);
    await second.node('el-header-title').click();
    const both = +(await x(other));
    await key('ArrowRight');
    await key('Control+s');
    await saved();
    await second.key('ArrowDown');
    await second.key('Control+s');
    await other.getByText('se ha guardado también en otra ventana').first().waitFor();
    await second.id('ask-both').click();
    await second.saved();
    assert.match(await other.title(), /^Desde otro equipo \(copia\)/);
    const named = (await stored(page)).filter(({ name }) => name.startsWith('Desde otro equipo'));
    assert.deepEqual(named.map((project) => project.x).sort(), [both, both + 1]);
    await second.key('Control+z');
    assert.equal(await other.title(), 'Desde otro equipo — NODRA', 'Conserva su historial');
    await second.key('Control+y');
    await second.saved();
    await other.close({ runBeforeUnload: false });
    console.log('OK dos ventanas con el mismo proyecto conservan las dos versiones');

    /* ---- Reabrir mientras la ventana anterior se cierra ---- */
    // La última pestaña usada es la que se abre la próxima vez.
    await page.getByRole('tab', { name: /^Modal de/ }).click();
    await page.getByRole('tab', { name: 'Desde otro equipo' }).click();
    await title.click();
    await key('ArrowRight');
    await drafted(page, 1);
    const left = await x();
    const next = await openWindow(context, errors);
    await helpers(next).node('el-header-title').click();
    assert.notEqual(await x(next), left);
    await page.close({ runBeforeUnload: false });
    await next.getByText('Se han recuperado los cambios que quedaron sin guardar.').waitFor();
    assert.equal(await x(next), left);
    await helpers(next).dirty();
    await drafted(next, 1);

    /* ---- Un borrador de antes de la última versión guardada ---- */
    await database(next, {
      run: async (tx, wait) => {
        const drafts = tx.objectStore('drafts');
        const [draft] = await wait(drafts.getAll());
        const summary = await wait(tx.objectStore('summaries').get(draft.project));
        const project = await wait(tx.objectStore('projects').get(draft.project));
        for (const row of [summary, project]) row.updatedAt++;
        tx.objectStore('summaries').put(summary);
        tx.objectStore('projects').put(project);
      },
    });
    await next.close({ runBeforeUnload: false });
    const last = await openWindow(context, errors);
    await last.getByText('están en una pestaña aparte').waitFor();
    const third = helpers(last);
    const names = await last.getByRole('tab').allInnerTexts();
    assert.ok(
      names.some((name) => name.includes('Desde otro equipo (recuperado)')),
      names.join()
    );
    await last.getByRole('tab', { name: /recuperado/ }).click();
    await third.node('el-header-title').click();
    assert.equal(await x(last), left);
    await last.getByRole('tab', { name: 'Desde otro equipo', exact: true }).click();
    await third.node('el-header-title').click();
    assert.notEqual(await x(last), left);
    await drafted(last, 1);
    console.log('OK lo que quedó sin guardar vuelve siempre, y nunca encima de otra versión');
  },
  { init: fakeFiles }
);
