// El encargo para un asistente de código: qué cambiar, cómo es la pantalla y cómo debe quedar.
const { root, test, unzip } = require('./_app.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test(async ({ page, id, key, node, importImage, download, colorsAt, exportJson }) => {
  await id('mode-tab-captura').click();
  await importImage(fs.readFileSync(path.join(root, 'ejemplos/actividad.png')), 'actividad.png');
  await id('create-layers').click();
  await page.getByText('Captura separada en capas').waitFor();
  const brief = async () => {
    await key('Control+e');
    const files = unzip(await download(id('export-brief')));
    await key('Escape');
    return { ...files, text: files['cambios.md'].toString() };
  };
  const { nodes } = await exportJson();
  const [area, button, status, , title] = [...nodes].reverse();
  const pick = (layer) => node(layer.id).click({ position: { x: 4, y: 4 } });
  const inspector = (name) => id('inspector-input-' + name);
  const type = async (field, value) => {
    await field.fill(value);
    await field.press('Enter');
  };

  /* ---- Un cambio de cada clase ---- */
  await pick(button);
  await type(inspector('fill-color'), '#0F766E');
  await type(inspector('x'), '300');
  await pick(status);
  await key('Delete');
  await node(area.id).dblclick();
  await page.locator('.layer-editor').fill('Detalle\ndel contrato');
  await key('Control+Enter');
  await page.locator('main').focus();
  await key('r');
  const canvas = await node(title.id).boundingBox();
  await page.mouse.click(canvas.x + 330, canvas.y);
  await page.locator('main').focus();
  await key('c');
  await page.mouse.click(canvas.x + 20, canvas.y + 290);
  await page.locator('.layer-editor').fill('El guardado tiene que ser automático.');
  await key('Enter');

  /* ---- Lo que se entrega ---- */
  const files = await brief();
  assert.deepEqual(Object.keys(files).sort(), ['antes.png', 'cambios.md', 'despues.png', 'text']);
  const lines = files.text.split('\n').filter((text) => text.startsWith('- '));
  const has = (...parts) =>
    assert.ok(
      lines.some((text) => parts.every((part) => text.includes(part))),
      parts.join(' + ') + ' no está en:\n' + files.text
    );
  has('Botón', 'aplica el fondo #0F766E', 'mueve a 300, ');
  has('Quita: ', `en ${status.x}, ${status.y}`);
  has('usa el texto «Detalle ⏎ del contrato»');
  has('Añade: Rectángulo');
  has('El guardado tiene que ser automático');
  assert.match(files.text, /`antes\.png` es la pantalla actual/);
  assert.match(files.text, /pantalla de 640 × 340/);

  const inside = [button.x + 5, button.y + 24];
  const moved = [305, button.y + 24];
  for (const name of ['antes.png', 'despues.png'])
    assert.deepEqual(
      [files[name].readUInt32BE(16), files[name].readUInt32BE(20)],
      [640, 340],
      name
    );
  const [before] = await colorsAt(files['antes.png'], [inside]);
  const [emptied, after] = await colorsAt(files['despues.png'], [inside, moved]);
  assert.deepEqual(before.slice(0, 3), [121, 70, 223]);
  assert.deepEqual(after.slice(0, 3), [15, 118, 110]);
  assert.notDeepEqual(emptied, before, 'el botón ya no está en su sitio de antes');
  console.log('OK encargo con cambios, notas y las imágenes de antes y después');
});
