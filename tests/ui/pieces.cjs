// «Mis piezas»: lo que se guarda para usarlo en cualquier proyecto.
const { test } = require('./_app.cjs');
const assert = require('node:assert/strict');

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAAMIM////Z2BgAAAe9gT8qTb0aAAAAABJRU5ErkJggg==';

/** Cuántas imágenes hay guardadas en este equipo. */
const storedImages = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('nodra_workspace');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const all = db.transaction('images').objectStore('images').getAll();
          all.onsuccess = () => {
            db.close();
            resolve(all.result);
          };
        };
      })
  );

/** Deja el equipo sin proyectos ni borradores: la imagen solo la usa ya la pieza. */
const forgetProjects = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open('nodra_workspace');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(['projects', 'summaries', 'drafts'], 'readwrite');
      for (const name of ['projects', 'summaries', 'drafts']) tx.objectStore(name).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
    };
  });

test(
  async ({ page, id, key, layer, tabs, openProject, exportJson }) => {
    await openProject({
      application: 'NODRA',
      version: 2,
      name: 'Con logo',
      nodes: [
        {
          id: 'logo',
          name: 'Logo de prueba',
          type: 'image',
          x: 40,
          y: 40,
          width: 120,
          height: 80,
          content: { imageUrl: PIXEL },
        },
      ],
    });
    await layer('logo').click();
    await id('leftpanel-tab-activos').click();
    const keep = page.getByRole('button', { name: 'Guardar la capa elegida' });
    await keep.click();
    await page.getByText('está en Mis piezas').waitFor();
    assert.equal(await id('piece').count(), 1);
    assert.match(await id('piece').innerText(), /^Logo de prueba$/);

    // Sin el proyecto del que salió, la limpieza de imágenes no puede borrar la de la pieza.
    await page.getByTitle('Cerrar pestaña').first().click();
    if (await id('ask-discard').count()) await id('ask-discard').click();
    await page.evaluate(forgetProjects);
    await page.reload();
    await page.locator('[data-save-state]').waitFor();
    await page.waitForFunction(() => window.cleaned);
    await page.waitForTimeout(400);
    assert((await storedImages(page)).includes(PIXEL), 'La imagen de la pieza sigue guardada');

    await key('Control+n');
    await page.getByRole('button', { name: 'Crear proyecto' }).click();
    await id('leftpanel-tab-activos').click();
    await page.getByRole('button', { name: 'Insertar Logo de prueba' }).click();
    const project = await exportJson();
    const added = project.nodes.at(-1);
    assert.equal(added.name, 'Logo de prueba');
    assert.notEqual(added.id, 'logo');
    assert.equal(project.images[added.content.imageUrl.slice(1)], PIXEL);
    console.log('OK una pieza guardada se inserta en otro proyecto, con su imagen');

    await id('leftpanel-tab-activos').click();
    await page.getByRole('button', { name: 'Eliminar Logo de prueba' }).click();
    await id('ask-remove').click();
    await page.getByText('Sirven en cualquier proyecto').waitFor();
    assert.equal(await id('piece').count(), 0);
    assert((await tabs()) > 0);
    console.log('OK eliminar una pieza pregunta antes y no toca lo ya insertado');
  },
  {
    // La limpieza espera 8 segundos tras abrir: aquí se adelanta.
    init: () => {
      const later = window.setTimeout;
      window.setTimeout = (run, ms, ...rest) =>
        ms === 8000
          ? later(() => {
              run();
              window.cleaned = true;
            }, 50)
          : later(run, ms, ...rest);
    },
  }
);
