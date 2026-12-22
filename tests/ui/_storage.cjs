// Archivos y datos guardados para las pruebas de guardar, abrir y recuperar.
const { appUrl, watchErrors } = require('./_app.cjs');
const assert = require('node:assert/strict');

/** Sustituye los selectores de archivo del navegador por un archivo en memoria. */
function fakeFiles() {
  const put = IDBObjectStore.prototype.put;
  window.projectWrites = 0;
  IDBObjectStore.prototype.put = function (...args) {
    if (this.name === 'projects') window.projectWrites++;
    return put.apply(this, args);
  };
  const handle = {
    getFile: async () => new File([window.output], 'prueba.json'),
    createWritable: async () => ({
      write: async (data) => void (window.output = data),
      close: async () => {},
      abort: async () => {},
    }),
  };
  window.showSaveFilePicker = async (options) => {
    window.suggestedName = options.suggestedName;
    return handle;
  };
  window.showOpenFilePicker = async () => [handle];
}
/** Lee o cambia lo guardado sin pasar por la aplicación. */
const database = (page, change) =>
  page.evaluate(
    ([source, args]) =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('nodra_workspace');
        request.onerror = () => reject(request.error);
        request.onsuccess = async () => {
          const db = request.result;
          const run = new Function('return ' + source)();
          const tx = db.transaction([...db.objectStoreNames], 'readwrite');
          const wait = (r) => new Promise((ok) => (r.onsuccess = () => ok(r.result)));
          const result = await run(tx, wait, ...args);
          tx.oncomplete = () => {
            db.close();
            resolve(result);
          };
        };
      }),
    [change.run.toString(), change.args ?? []]
  );
const draftCount = (page) =>
  database(page, { run: (tx, wait) => wait(tx.objectStore('drafts').count()) });
/** Espera a que haya esos borradores escritos. */
async function drafted(page, count) {
  for (let i = 0; i < 60 && (await draftCount(page)) !== count; i++) await page.waitForTimeout(100);
  assert.equal(await draftCount(page), count, 'Borradores escritos');
}
/** Abre otra ventana de NODRA con los mismos datos. */
async function openWindow(context, errors, hash = '') {
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  watchErrors(page, errors);
  await page.addInitScript(fakeFiles);
  await page.goto(appUrl.replace('#ejemplo', '') + hash);
  await page.locator('[data-save-state]').waitFor();
  return page;
}
module.exports = { database, draftCount, drafted, fakeFiles, openWindow };
