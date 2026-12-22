// De una imagen a capas editables: importar, revisar, corregir, comparar y exportar.
const { picture, test } = require('./_app.cjs');
const assert = require('node:assert/strict');

test(
  async (app) => {
    const { browser, page, id, key, node, drag, download, importImage, colorsAt, saved, home } =
      app;
    const css = `<style>body{background:#242730;font:16px Arial;color:white;margin:0}
      div{box-sizing:border-box;position:absolute;left:40px;width:560px;height:48px;border-radius:6px;background:#0a0a0a;padding:13px 15px}
      .title{top:70px;border:2px solid #ee9900}.status{top:140px;width:180px}.area{top:208px;height:102px}
      .action{left:460px;width:140px;top:140px;background:#7946df}
      h2{position:absolute;left:40px;top:22px;margin:0;font-size:20px}`;
    const body = `</style><h2>Actividad reciente</h2><div class="title">Enviar el contrato de mantenimiento</div>
      <div class="status">Pendiente</div><div class="area">Descripción del contrato</div><div class="action">Confirmar</div>`;
    const size = { width: 640, height: 340 };
    const narrow = (width) =>
      `.title,.area{width:${width - 80}px} .action{display:none} body{background:#eeeeee;color:#111} div{color:white}`;
    const [blank, png, selector, ...variants] = await Promise.all([
      picture(browser, size, ''),
      picture(browser, size, css + body),
      picture(
        browser,
        size,
        css +
          '.status::after{content:"";position:absolute;right:18px;top:17px;width:9px;height:9px;transform:rotate(45deg);border:solid white;border-width:0 2px 2px 0}' +
          body
      ),
      ...[490, 375].map((width) =>
        picture(browser, { width, height: 340 }, css + narrow(width) + body)
      ),
    ]);
    const rows = page.locator('[data-testid^="region-row-"]');
    const review = id('capture-review');
    const cancel = async () => {
      await key('Escape');
      await review.waitFor({ state: 'hidden' });
    };
    await node('frame-dialog').waitFor();
    await id('mode-tab-captura').click();

    // Eventos del navegador con archivos de prueba, sin tocar el portapapeles del equipo.
    for (const kind of ['paste', 'drop']) {
      await id('canvas-viewport').evaluate(
        (target, { kind, bytes }) => {
          const data = new DataTransfer();
          data.items.add(new File([Uint8Array.from(bytes)], kind + '.png', { type: 'image/png' }));
          target.dispatchEvent(
            kind === 'paste'
              ? new ClipboardEvent(kind, { bubbles: true, clipboardData: data })
              : new DragEvent(kind, { bubbles: true, dataTransfer: data })
          );
        },
        { kind, bytes: [...png] }
      );
      await id('capture-stage').waitFor();
      assert.equal(await rows.count(), 5);
      await cancel();
    }
    await page.getByRole('button', { name: 'Detectar regiones', exact: true }).first().click();
    await id('capture-stage').waitFor();
    assert.equal(await rows.count(), 5);
    await cancel();
    console.log('OK pegar, soltar y volver a abrir desde el proyecto');

    await importImage(blank, 'blanco.png');
    assert.equal(await rows.count(), 0);
    const rect = await id('capture-stage').boundingBox();
    await drag(rect.x + 40, rect.y + 50, 150, 70);
    assert.equal(await rows.count(), 1);
    await id('region-width').fill('170');
    await key('Enter');
    assert.match(await rows.innerText(), /170 × 70/);
    await id('draw-region').click();
    await drag(rect.x + 70, rect.y + 75, 120, 50);
    assert.ok(await id('create-layers').isDisabled(), 'Dos regiones que se cruzan');
    await page.getByTitle('Eliminar región').click();
    await page.getByLabel('Tipo de región').selectOption('button');
    await id('region-text').fill('Solicitar');
    await id('create-layers').click();
    await review.waitFor({ state: 'hidden' });
    assert.equal(await id('inspector-content').inputValue(), 'Solicitar');
    await page.getByTitle('Cerrar pestaña').last().click();
    await id('ask-discard').click();
    console.log('OK imagen lisa, región dibujada a mano y texto escrito');

    for (const small of variants) {
      await importImage(small);
      assert.equal(await rows.count(), 4);
      assert.equal(await rows.filter({ hasText: /Campo|Área/ }).count(), 3);
      await cancel();
    }
    await importImage(selector);
    assert.match(await rows.nth(2).innerText(), /Selector/);
    await cancel();
    console.log('OK capturas de 490 y 375 px sobre fondo claro, y selector con flecha');

    await importImage(png, 'actividad.png');
    assert.equal(await rows.count(), 5);
    assert.match(await rows.first().innerText(), /Línea de texto/);
    assert.match(await rows.nth(1).innerText(), /Campo.*560 × 48/s);
    assert.match(await rows.nth(3).innerText(), /Botón/);
    await rows.nth(2).click();
    await page.getByLabel('Tipo de región').selectOption('select');
    await id('create-layers').click();
    await review.waitFor({ state: 'hidden' });
    const ink = id('capture-ink');
    assert.equal(await ink.count(), 5);
    const input = page.locator('[data-geometry="input"]').first();
    await input.click();
    await page.getByText('Sin caja', { exact: true }).click();
    const fill = id('inspector-input-fill-color');
    assert.equal(await fill.inputValue(), 'Transparente');
    assert.equal(await ink.count(), 5);
    await key('Control+z');
    assert.equal(await fill.inputValue(), '#0A0A0A');
    await key('Control+Shift+z');
    await key('ArrowRight');
    await key('Control+z');
    await id('btn-compare-toggle').click();
    assert.deepEqual(
      await id('original-reference').boundingBox(),
      await page.locator('[data-geometry="image"]').first().boundingBox(),
      'La captura original coincide con el diseño'
    );
    await id('btn-compare-toggle').click();
    console.log('OK controles, Sin caja, historial y comparación alineada');

    await key('Control+e');
    const list = await page.getByLabel('Cambios respecto a la captura').inputValue();
    assert.match(list, /quita el fondo/);
    const project = await app.exportJson();
    assert.equal(project.nodes.length, 6);
    assert.deepEqual([project.nodes[2].x, project.nodes[2].y], [40, 70]);
    assert.equal(project.nodes[3].type, 'select');
    const before = await download(id('export-original'));
    const both = await download(id('export-comparison'));
    await key('Escape');
    const pngSize = (data) => [data.readUInt32BE(16), data.readUInt32BE(20)];
    assert.deepEqual(pngSize(before), [640, 340]);
    assert.deepEqual(pngSize(both), [1280, 340]);
    assert.deepEqual(
      await colorsAt(both, [
        [550, 85],
        [1190, 85],
        [830, 155],
        [1150, 260],
        [1200, 155],
      ]),
      [
        [10, 10, 10, 255],
        [36, 39, 48, 255],
        [10, 10, 10, 255],
        [10, 10, 10, 255],
        [121, 70, 223, 255],
      ]
    );
    console.log('OK lista de cambios, proyecto y comparación exacta por píxeles');

    await input.dblclick();
    await input.locator('textarea').fill('Texto nuevo');
    await key('Enter');
    assert.equal(await ink.count(), 4);
    assert.match(await input.innerText(), /Texto nuevo/);
    await key('Control+s');
    await saved();
    await page.reload();
    await input.waitFor();
    assert.match(await input.innerText(), /Texto nuevo/);
    await id('btn-compare-toggle').click();
    await id('original-reference').waitFor();
    await id('btn-compare-toggle').click();
    await home();
    await app.openProject({ ...project, id: 'otro' });
    await ink.first().waitFor();
    await id('btn-compare-toggle').click();
    await id('original-reference').waitFor();
    console.log('OK texto nuevo, recarga y proyecto abierto desde su archivo');
  },
  { viewport: { width: 1366, height: 800 } }
);
