const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  const errors = [];
  p.on('pageerror', (err) => errors.push(err.message));
  p.setDefaultTimeout(6000);
  const id = (key) => p.getByTestId(key);
  const key = (k) => p.keyboard.press(k);
  const upload = async (buffer, name = 'actividad.png') => {
    await id('mode-tab-captura').click();
    await p
      .locator('input[accept="image/*"]')
      .first()
      .setInputFiles({ name, mimeType: 'image/png', buffer });
    await id('capture-stage').waitFor();
  };
  const download = async (loc) => {
    const [file] = await Promise.all([p.waitForEvent('download'), loc.click()]);
    return fs.readFile(await file.path());
  };
  const pngSize = (data) => [data.readUInt32BE(16), data.readUInt32BE(20)];
  const rows = p.locator('[data-testid^="region-row-"]');
  try {
    const fixture = await browser.newPage({ viewport: { width: 640, height: 340 } });
    const blank = await fixture.screenshot();
    await fixture.setContent(`<style>body{background:#242730;font:16px Arial;color:white;margin:0}
    div{box-sizing:border-box;position:absolute;left:40px;width:560px;height:48px;border-radius:6px;background:#0a0a0a;padding:13px 15px}
    .title{top:70px;border:2px solid #ee9900}.status{top:140px;width:180px}.area{top:208px;height:102px}
    .action{left:460px;width:140px;top:140px;background:#7946df}
    h2{position:absolute;left:40px;top:22px;margin:0;font-size:20px}</style>
    <h2>Actividad reciente</h2><div class="title">Enviar el contrato de mantenimiento</div>
    <div class="status">Pendiente</div><div class="area">Descripción del contrato</div><div class="action">Confirmar</div>`);
    const png = await fixture.screenshot();
    await fixture.addStyleTag({
      content:
        '.status::after{content:"";position:absolute;right:18px;top:17px;width:9px;height:9px;transform:rotate(45deg);border:solid white;border-width:0 2px 2px 0}',
    });
    const selector = await fixture.screenshot();
    await fixture.addStyleTag({ content: '.status::after{display:none}' });
    const variants = [];
    for (const width of [490, 375]) {
      await fixture.setViewportSize({ width, height: 340 });
      await fixture.addStyleTag({
        content: `.title,.area{width:${width - 80}px} .action{display:none} body{background:#eeeeee;color:#111} div{color:white}`,
      });
      variants.push(await fixture.screenshot());
    }
    await fixture.close();
    await p.goto(process.argv[2] || pathToFileURL(path.resolve('NODRA-v2.8.html')).href);
    await id('canvas-element-task-dialog').waitFor();
    await id('mode-tab-captura').click();
    // Entregar eventos del navegador con archivos de prueba, sin cambiar el portapapeles del equipo.
    for (const kind of ['paste', 'drop']) {
      await id('canvas-viewport').evaluate(
        (target, { kind, bytes }) => {
          const data = new DataTransfer();
          data.items.add(new File([Uint8Array.from(bytes)], kind + '.png', { type: 'image/png' }));
          const ev =
            kind === 'paste'
              ? new ClipboardEvent(kind, { bubbles: true, clipboardData: data })
              : new DragEvent(kind, { bubbles: true, dataTransfer: data });
          target.dispatchEvent(ev);
        },
        { kind, bytes: [...png] }
      );
      await id('capture-stage').waitFor();
      assert.equal(await rows.count(), 5);
      await key('Escape');
      await id('capture-review').waitFor({ state: 'hidden' });
    }
    await p.getByRole('button', { name: 'Detectar regiones', exact: true }).first().click();
    await id('capture-stage').waitFor();
    assert.equal(await rows.count(), 5);
    await key('Escape');
    await id('capture-review').waitFor({ state: 'hidden' });
    console.log('OK rutas de pegado, soltar y reabrir desde la biblioteca');
    await upload(blank, 'blanco.png');
    assert.equal(await rows.count(), 0);
    const rect = await id('capture-stage').boundingBox();
    await p.mouse.move(rect.x + 40, rect.y + 50);
    await p.mouse.down();
    await p.mouse.move(rect.x + 190, rect.y + 120, { steps: 5 });
    await p.mouse.up();
    assert.equal(await rows.count(), 1);
    await p.getByLabel('Región width').fill('170');
    await key('Enter');
    assert.match(await rows.innerText(), /170 × 70/);
    await id('draw-region').click();
    await p.mouse.move(rect.x + 70, rect.y + 75);
    await p.mouse.down();
    await p.mouse.move(rect.x + 190, rect.y + 125, { steps: 4 });
    await p.mouse.up();
    assert.ok(await id('create-layers').isDisabled());
    await p.getByTitle('Eliminar región').click();
    await p.getByLabel('Tipo de región').selectOption('button');
    await id('region-text').fill('Solicitar');
    await id('create-layers').click();
    await id('capture-review').waitFor({ state: 'hidden' });
    assert.equal(await id('inspector-content').inputValue(), 'Solicitar');
    await p.getByTitle('Cerrar pestaña').last().click();
    console.log('OK imagen uniforme sin detecciones, delimitación manual y transcripción');
    for (const small of variants) {
      await upload(small);
      assert.equal(await rows.count(), 4);
      assert.equal(await rows.filter({ hasText: /Campo|Área/ }).count(), 3);
      await key('Escape');
      await id('capture-review').waitFor({ state: 'hidden' });
    }
    console.log('OK capturas de 490 y 375 px, tres cajas sobre fondo claro');
    await upload(selector);
    assert.match(await rows.nth(2).innerText(), /Selector/);
    await key('Escape');
    await id('capture-review').waitFor({ state: 'hidden' });
    await upload(png);
    console.log('OK identificación del selector con flecha');
    await p.screenshot({ path: 'test-results/review.png' });
    assert.equal(await rows.count(), 5);
    assert.match(await rows.first().innerText(), /Línea de texto/);
    assert.match(await rows.nth(1).innerText(), /Campo.*560 × 48/s);
    assert.match(await rows.nth(3).innerText(), /Botón/);
    await rows.nth(2).click();
    await p.getByLabel('Tipo de región').selectOption('select');
    await id('create-layers').click();
    await id('capture-review').waitFor({ state: 'hidden' });
    assert.equal(await id('capture-ink').count(), 5);
    await id('btn-compare-toggle').click();
    await p.screenshot({ path: 'test-results/nodra-ab.png' });
    await id('btn-compare-toggle').click();
    const input = p.locator('[data-geometry="input"]').first();
    await input.click();
    await p.getByText('Sin caja', { exact: true }).click();
    assert.equal(await id('inspector-input-fill-color').inputValue(), 'transparent');
    assert.equal(await id('capture-ink').count(), 5);
    await key('Control+z');
    assert.equal(await id('inspector-input-fill-color').inputValue(), '#0A0A0A');
    await key('Control+Shift+z');
    await key('ArrowRight');
    await key('Control+z');
    await id('btn-compare-toggle').click();
    await p.mouse.move(20, 20);
    await p.screenshot({ path: 'test-results/nodra-ab-edited.png' });
    const original = await id('original-reference').boundingBox();
    assert.deepEqual(original, await p.locator('[data-geometry="image"]').first().boundingBox());
    await id('btn-compare-toggle').click();
    console.log('OK detección de controles y texto, Sin caja, historial y referencia alineada');
    await key('Control+e');
    assert.match(await p.getByLabel('Cambios respecto a la captura').inputValue(), /quita el fondo/);
    const json = JSON.parse(
      (await download(p.getByText('Proyecto (.JSON)', { exact: true }))).toString()
    );
    assert.equal(json.nodes.length, 6);
    assert.equal(json.nodes[2].x, 40);
    assert.equal(json.nodes[2].y, 70);
    assert.equal(json.nodes[3].type, 'select');
    const before = await download(id('export-original'));
    const both = await download(id('export-comparison'));
    await fs.writeFile('test-results/actividad.png', png);
    await fs.writeFile('test-results/actividad.json', JSON.stringify(json, null, 2));
    await fs.writeFile('test-results/actividad-comparacion.png', both);
    assert.deepEqual(pngSize(before), [640, 340]);
    assert.deepEqual(pngSize(both), [1280, 340]);
    const pixels = await p.evaluate(
      async (url) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        const c = document.createElement('canvas');
        c.width = 1280;
        c.height = 340;
        const ctx = c.getContext('2d');
        ctx.drawImage(image, 0, 0);
        const sample = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
        return [
          sample(550, 85),
          sample(1190, 85),
          sample(830, 155),
          sample(1150, 260),
          sample(1200, 155),
        ];
      },
      'data:image/png;base64,' + both.toString('base64')
    );
    assert.deepEqual(pixels, [
      [10, 10, 10],
      [36, 39, 48],
      [10, 10, 10],
      [10, 10, 10],
      [121, 70, 223],
    ]);
    await key('Escape');
    await input.dblclick();
    await input.locator('input').fill('Texto nuevo');
    await key('Enter');
    assert.equal(await id('capture-ink').count(), 4);
    assert.match(await input.innerText(), /Texto nuevo/);
    await key('Control+s');
    await p.getByText('Guardado local', { exact: true }).first().waitFor();
    await p.reload();
    await input.waitFor();
    assert.match(await input.innerText(), /Texto nuevo/);
    await id('btn-compare-toggle').click();
    await id('original-reference').waitFor();
    await id('btn-compare-toggle').click();
    await p.getByTitle('Pantalla de inicio y proyectos recientes').click();
    await p
      .locator('input[accept*="json"]')
      .setInputFiles({
        name: 'prueba.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(json)),
      });
    await id('capture-ink').first().waitFor();
    await id('btn-compare-toggle').click();
    await id('original-reference').waitFor();
    assert.deepEqual(errors, []);
    console.log('OK comparación PNG por píxeles, instrucciones, edición, recarga y JSON');
  } catch (e) {
    console.error(errors);
    await p.screenshot({ path: 'test-results/phase2-failure.png' });
    throw e;
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
