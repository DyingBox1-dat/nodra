// Guardar, abrir y no perder nada: archivo, pestañas, cierres inesperados y datos dañados.
const { appUrl, root, test, watchErrors } = require('./_app.cjs');
const { database, draftCount, drafted, fakeFiles, openWindow } = require('./_storage.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test(
  async ({ page, context, errors, id, key, node, saved, dirty, tabs, download }) => {
    const title = node('el-header-title');
    const x = () => id('inspector-input-x').inputValue();
    const writes = () => page.evaluate(() => window.projectWrites);
    await saved();
    await title.click();
    await key('ArrowRight');
    await dirty();
    await key('Control+z');
    await saved();
    await key('Control+1');
    await key('ArrowRight');
    await key('ArrowDown');
    await dirty();
    assert.equal(await writes(), 0, 'Mover no guarda el proyecto');
    await key('Control+Shift+s');
    await saved();
    const output = () => page.evaluate(() => window.output);
    const file = await output();
    assert.equal(JSON.parse(file).application, 'NODRA');
    assert.equal(await writes(), 1);
    // Los proyectos nuevos se guardan como .nodra, que es lo que abre NODRA con doble clic.
    assert.match(await page.evaluate(() => window.suggestedName), /\.nodra$/);
    await key('Control+e');
    assert.match((await download(id('export-json'))).fileName, /\.nodra$/);
    await key('Escape');
    await key('ArrowRight');
    await dirty();
    assert.equal(await output(), file);
    await key('Control+s');
    await saved();
    assert.notEqual(await output(), file);
    await key('Control+o');
    await page.getByText('Ese archivo ya estaba abierto.').waitFor();
    assert.equal(await tabs(), 1);
    console.log('OK guardar, guardar como y no abrir dos veces el mismo archivo');

    await key('ArrowRight');
    const close = page.getByTitle('Cerrar pestaña');
    await close.click();
    await id('ask-cancel').click();
    assert.equal(await tabs(), 1);
    const moved = await x();
    // Un cierre inesperado: la ventana desaparece sin avisar.
    await drafted(page, 1);
    await page.close({ runBeforeUnload: false });
    page = await openWindow(context, errors);
    await page.getByText('Se han recuperado los cambios que quedaron sin guardar.').waitFor();
    assert.equal(await page.getByTestId('inspector-input-x').inputValue(), moved);
    await page.locator('[data-active-state="dirty"]').waitFor();
    await page.keyboard.press('Control+z');
    await page.locator('[data-active-state="saved"]').waitFor();
    assert.equal(await page.getByTestId('inspector-input-x').inputValue(), String(moved - 1));
    await page.keyboard.press('Control+y');
    console.log('OK recuperación tras un cierre inesperado, y se puede deshacer');

    // Otra ventana abierta a la vez no se lleva los cambios de esta.
    const other = await openWindow(context, errors);
    await other.locator('[data-active-state="saved"]').waitFor();
    assert.equal(await other.getByText(/^Se han recuperado/).count(), 0);
    await other.close();

    await page.getByRole('button', { name: 'Archivo', exact: true }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Recuperación automática' }).click();
    for (let i = 0; i < 40 && (await draftCount(page)); i++) await page.waitForTimeout(100);
    assert.equal(await draftCount(page), 0);
    let warned = 0;
    page.on('dialog', (dialog) => {
      warned++;
      void dialog.accept();
    });
    await page.reload();
    await page.locator('[data-active-state="saved"]').waitFor();
    assert.equal(warned, 1, 'Sin recuperación, avisa antes de perder los cambios');
    assert.equal(await page.getByTestId('inspector-input-x').inputValue(), String(moved - 1));
    console.log('OK dos ventanas a la vez y recuperación desactivada');

    // Un proyecto dañado no impide abrir los demás.
    await database(page, {
      run: (tx) => {
        const summary = { artboardWidth: 10, artboardHeight: 10, layers: 1, updatedAt: 5 };
        tx.objectStore('projects').put({ id: 'roto', nodes: 'nada' });
        tx.objectStore('summaries').put({ id: 'roto', name: 'Roto', ...summary });
      },
    });
    await page.evaluate(() => {
      const session = JSON.parse(localStorage['nodra-session']);
      session.tabs.push('roto');
      localStorage['nodra-session'] = JSON.stringify(session);
    });
    await page.reload();
    await page.getByText('Uno de tus proyectos no se puede leer.').waitFor();
    assert.equal(await page.getByTitle('Cerrar pestaña').count(), 1);
    await page.getByTitle('Pantalla de inicio y proyectos recientes').click();
    await page.getByRole('button', { name: /^Roto/ }).click();
    await page.getByText('No se puede abrir «Roto»').first().waitFor();
    const [rescued] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('ask-download').click(),
    ]);
    assert.equal(rescued.suggestedFilename(), 'Roto (dañado).json');
    await page.getByRole('button', { name: 'Eliminar «Roto»' }).click();
    await page.getByTestId('ask-delete').click();
    await page.getByRole('button', { name: /^Roto/ }).waitFor({ state: 'hidden' });
    console.log('OK un proyecto dañado se puede rescatar o eliminar sin afectar al resto');

    await page.close();
    // Los proyectos de la versión anterior aparecen la primera vez.
    const example = fs.readFileSync(path.join(root, 'ejemplos/actividad.json'), 'utf8');
    const clean = await context.browser().newContext();
    const old = await clean.newPage();
    watchErrors(old, errors);
    await old.goto(appUrl.replace(/[^/]+$/, 'package.json'));
    await old.evaluate(
      (project) =>
        new Promise((resolve) => {
          const request = indexedDB.open('nodra_db', 1);
          request.onupgradeneeded = () => {
            for (const name of ['projects', 'session'])
              request.result.createObjectStore(name, { keyPath: 'id' });
          };
          request.onsuccess = () => {
            const tx = request.result.transaction(['projects', 'session'], 'readwrite');
            tx.objectStore('projects').put({ ...project, id: 'antiguo', name: 'De la 2.8' });
            tx.objectStore('session').put({
              id: 'current',
              openTabIds: ['antiguo'],
              activeTabId: 'antiguo',
              theme: 'light',
              accentId: 'violet',
            });
            // Lo que quedó sin guardar: un cambio en ese proyecto y otro que nunca se guardó.
            tx.objectStore('session').put({
              id: 'recovery',
              documents: [
                { ...project, id: 'antiguo', name: 'De la 2.8', nodes: project.nodes.slice(1) },
                { ...project, id: 'nuevo', name: 'Sin guardar' },
              ],
            });
            tx.oncomplete = () => {
              request.result.close();
              resolve();
            };
          };
        }),
      JSON.parse(example)
    );
    await old.goto(appUrl);
    await old.locator('[data-active-state="dirty"]').waitFor();
    await old.getByText('Se han recuperado 2 proyectos con cambios sin guardar.').waitFor();
    assert.match(await old.title(), /De la 2\.8/);
    assert.equal(await old.getByTitle('Cerrar pestaña').count(), 2);
    const first = old.locator(`[data-layer="${JSON.parse(example).nodes[0].id}"]`);
    assert.equal(await first.count(), 0, 'se abre con lo que quedó sin guardar');
    await old.keyboard.press('Control+z');
    await first.waitFor({ state: 'attached' });
    assert.equal(await old.getByTestId('capture-ink').count(), 5);
    assert.equal(
      await old.evaluate(() => document.documentElement.classList.contains('dark')),
      false
    );
    await clean.close();
    console.log('OK los proyectos de la versión 2.8 se conservan, también lo que no se guardó');
  },
  { viewport: { width: 1600, height: 1000 }, init: fakeFiles }
);
