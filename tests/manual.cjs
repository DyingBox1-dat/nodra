const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    p.setDefaultTimeout(7500);
    const press = (k) => p.keyboard.press(k);
    const state = (s) => p.locator('[data-active-state="' + s + '"]').waitFor();
    const id = (k) => p.getByTestId(k);
    await p.addInitScript(() => {
      const timer = window.setInterval;
      window.setInterval = (cb, ms, ...args) => {
        if (ms === 120000) window.recoverNow = cb;
        return timer(cb, ms, ...args);
      };
      const put = IDBObjectStore.prototype.put;
      window.writes = 0;
      window.copies = 0;
      IDBObjectStore.prototype.put = function (value, ...args) {
        if (this.name === 'projects') window.writes++;
        if (value.id === 'recovery') window.copies++;
        return put.call(this, value, ...args);
      };
      const handle = {
        getFile: async () => new File([window.output], 'prueba.json'),
        createWritable: async () => ({
          write: async (data) => {
            window.output = data;
          },
          close: async () => {},
        }),
      };
      window.showSaveFilePicker = async () => handle;
      window.showOpenFilePicker = async () => [handle];
    });
    await p.goto(pathToFileURL(path.resolve('NODRA-v2.8.html')).href);
    await state('saved');
    const title = id('canvas-node-el-header-title');
    await title.click();
    await press('ArrowRight');
    await state('dirty');
    await press('Control+z');
    await state('saved');
    await press('Control+1');
    await title.click();
    await state('saved');
    await press('ArrowRight');
    await press('ArrowDown');
    await state('dirty');
    assert.equal(await p.evaluate(() => window.writes), 0);
    await press('Control+Shift+s');
    await state('saved');
    const saved = await p.evaluate(() => window.output);
    assert.equal(JSON.parse(saved).application, 'NODRA');
    assert.equal(await p.evaluate(() => window.writes), 1);
    await press('ArrowRight');
    await state('dirty');
    assert.equal(await p.evaluate(() => window.output), saved);
    await press('Control+s');
    await state('saved');
    assert.notEqual(await p.evaluate(() => window.output), saved);
    await press('Control+o');
    await p.getByTitle('Cerrar pestaña').nth(1).waitFor();
    await press('ArrowRight');
    await state('dirty');
    p.once('dialog', (d) => d.dismiss());
    await p.getByTitle('Cerrar pestaña').last().click();
    assert.equal(await p.getByTitle('Cerrar pestaña').count(), 2);
    assert.equal(await p.evaluate(() => !!window.recoverNow), false);
    await p.getByRole('button', { name: 'Archivo', exact: true }).click();
    await p.getByText('Recuperación cada 2 min', { exact: true }).click();
    await p.waitForFunction(() => !!window.recoverNow);
    await p.evaluate(() => window.recoverNow());
    await p.waitForFunction(() => window.copies > 0);
    const dialog = (d) => d.accept();
    p.on('dialog', dialog);
    await p.reload();
    await p
      .getByText(/· Recuperado$/)
      .first()
      .waitFor();
    await state('dirty');
    assert.equal(await p.getByTitle('Cerrar pestaña').count(), 3);
    await press('Control+s');
    await state('saved');
    await p.waitForFunction(() => window.copies > 0);
    await p.reload();
    await state('saved');
    assert.equal(await p.getByTitle('Cerrar pestaña').count(), 3);
    console.log(
      'OK sin escrituras por gestos, Ctrl+S, Guardar como, Abrir, aviso y recuperación opcional'
    );
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
