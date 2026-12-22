// Editar en el lienzo: guías, escala, giro, grupos, alineación, texto, dibujo y archivo.
const { test } = require('./_app.cjs');
const assert = require('node:assert/strict');

const near = (x, y, limit = 0.15) => assert.ok(Math.abs(x - y) < limit, x + ' ≠ ' + y);
function same(a, b) {
  for (const side of ['x', 'y', 'width', 'height']) near(a[side], b[side]);
}

test(async (app) => {
  const { page, id, key, node, layer, drag, move, status, saved, tabs, home, download } = app;
  const root = node('frame-dialog');
  const header = node('el-header');
  const title = node('el-header-title');
  const badge = node('el-header-badge');
  const field = node('el-title-input');
  const undo = () => key('Control+z');
  const redo = () => key('Control+Shift+z');
  const ctrl = (target) => target.click({ modifiers: ['Control'] });
  const boxes = (...targets) => Promise.all(targets.map((t) => t.boundingBox()));
  const tool = (name) => id('tool-btn-' + name).click();
  const prop = async (name, value) => {
    await id('inspector-input-' + name).fill(String(value));
    await id('inspector-input-' + name).press('Enter');
  };
  await root.waitFor();
  assert.match(await page.title(), /NODRA/);
  await key('Control+1');
  const [a, b] = await boxes(title, badge);
  // Los puntos se dan respecto al panel, para no depender del tamaño de la ventana.
  const panel = await root.boundingBox();
  const at = (x, y) => [panel.x + x, panel.y + y];

  await title.click();
  await page.mouse.move(a.x + 50, a.y + 10);
  await page.mouse.down();
  // Hasta un píxel del borde de la insignia: la guía hace el resto.
  await page.mouse.move(a.x + 50 + (b.x - a.x - a.width) - 1, a.y + 10, { steps: 5 });
  await id('snap-guide-x').waitFor({ state: 'attached' });
  near((await title.boundingBox()).x + a.width, b.x);
  await key('Escape');
  await page.mouse.up();
  same(await title.boundingBox(), a);
  assert.ok(await id('btn-history-undo').isDisabled());
  await move(id('transform-rotate'), 40, -30);
  assert.ok(Math.abs(Number(await id('inspector-input-rotation').inputValue())) > 60);
  await undo();
  await key('Control+c');
  await key('Control+v');
  assert.equal(await header.locator('[data-layer^="el-header-title-copy-"]').count(), 1);
  await undo();
  console.log('OK guías entre hermanos, Escape, tirador de giro y portapapeles');

  // Con Alt se elige una zona aunque empiece sobre el panel.
  await key('Control+d');
  await page.keyboard.down('Alt');
  await drag(a.x - 4, a.y - 1, b.x + b.width - a.x + 6, a.height + 2);
  await page.keyboard.up('Alt');
  assert.match(await status(), /^2 elementos/);
  // Alt durante el arrastre quita el ajuste magnético: el movimiento es exacto.
  await page.mouse.move(a.x + 30, a.y + a.height / 2);
  await page.mouse.down();
  await page.keyboard.down('Alt');
  await page.mouse.move(a.x + 62, a.y + a.height / 2 + 19, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up('Alt');
  const [na, nb] = await boxes(title, badge);
  near(na.x, a.x + 32);
  near(nb.x, b.x + 32);
  near(na.y, a.y + 19);
  near(nb.y, b.y + 19);
  await undo();
  same(await title.boundingBox(), a);
  same(await badge.boundingBox(), b);
  assert.match(await status(), /^2 elementos/);
  await redo();
  same(await title.boundingBox(), na);
  await undo();
  await move(id('transform-handle-se'), 50, 14);
  const [ta, tb] = await boxes(title, badge);
  near(tb.x + tb.width, b.x + b.width + 50, 2.1);
  near(ta.height, a.height + 14, 2.1);
  await undo();
  await prop('rotation', 15);
  assert.ok((await badge.boundingBox()).y > b.y + 10);
  await undo();
  same(await badge.boundingBox(), b);
  console.log('OK zona anidada, mover, escalar, girar y selección al deshacer');

  await key('Control+g');
  assert.equal(await header.locator('[data-layer^="group-"]').count(), 1);
  same(await title.boundingBox(), a);
  same(await badge.boundingBox(), b);
  await prop('rotation', 21);
  const [ga, gb] = await boxes(title, badge);
  await key('Control+Shift+g');
  same(await title.boundingBox(), ga);
  same(await badge.boundingBox(), gb);
  await undo();
  await undo();
  await undo();
  same(await title.boundingBox(), a);
  await title.click();
  await key('Control+j');
  const copy = header.locator('[data-layer^="el-header-title-copy-"]');
  near((await copy.boundingBox()).x, a.x + 24);
  await undo();
  assert.equal(await copy.count(), 0);
  await layer('el-header').click();
  await prop('rotation', 18);
  await layer('el-header-title').click();
  // Dónde queda en la pantalla la esquina superior izquierda de una capa girada.
  const corner = () =>
    title.evaluate((el) => {
      const dot = document.createElement('i');
      dot.style.cssText = 'position:absolute;left:0;top:0';
      el.append(dot);
      const { x, y } = dot.getBoundingClientRect();
      dot.remove();
      return { x, y, width: 0, height: 0 };
    });
  const fixed = await corner();
  await move(id('transform-handle-se'), 40, 35);
  same(await corner(), fixed);
  await undo();
  await undo();
  console.log('OK agrupar, desagrupar, duplicar y escalar una capa girada desde su esquina');

  await layer('el-header-title').click();
  await ctrl(layer('btn-draft'));
  await page.getByTitle('Alinear a la izquierda', { exact: true }).click();
  near((await node('btn-draft').boundingBox()).x, a.x);
  await undo();
  await layer('el-assignee-chip').click();
  await key('Shift+ArrowRight');
  await ctrl(layer('el-status-select'));
  await ctrl(layer('el-completed-check'));
  await page.getByText('Distribuir H', { exact: true }).click();
  const [l, m, r] = await boxes(
    node('el-status-select'),
    node('el-assignee-chip'),
    node('el-completed-check')
  );
  near(m.x - l.x - l.width, r.x - m.x - m.width);
  await undo();
  await undo();
  await id('layer-lock-toggle-el-header').click();
  await layer('el-header-title').click();
  await key('Delete');
  await key('ArrowRight');
  same(await title.boundingBox(), a);
  assert.equal(await id('transform-rotate').count(), 0);
  await id('layer-lock-toggle-el-header').click();
  console.log('OK alineación entre contenedores, distribución y bloqueo heredado');

  await field.click();
  await page.getByText('Sin caja', { exact: true }).click();
  const styled = field.locator(':scope > div').first();
  assert.equal(await styled.evaluate((el) => getComputedStyle(el).boxShadow), 'none');
  await field.dblclick();
  await field.locator('textarea').fill('NODRA prueba');
  await key('Enter');
  assert.equal(await id('inspector-content').inputValue(), 'NODRA prueba');
  await field.dblclick();
  await field.locator('textarea').fill('descartar');
  await key('Escape');
  assert.match(await field.innerText(), /NODRA prueba/);
  await tool('component');
  await drag(...at(20, 400), 180, 112);
  await id('leftpanel-tab-activos').click();
  await page.getByTitle('Insertar en el lienzo').first().click();
  assert.equal(await page.locator('[data-layer^="component-"]').count(), 2);
  await undo();
  await undo();
  await tool('text');
  await page.mouse.click(...at(120, 500));
  await page.locator('[data-layer^="text-"] textarea').fill('Directo');
  await key('Enter');
  assert.match(await page.locator('[data-layer^="text-"]').innerText(), /Directo/);
  await undo();
  await undo();
  await tool('ellipse');
  await drag(...at(35, 410), 90, 40);
  near((await page.locator('[data-layer^="ellipse-"]').boundingBox()).height, 40);
  await undo();
  await tool('annotations');
  await page.mouse.click(...at(120, 510));
  await page.locator('[data-layer^="annotations-"] textarea').fill('Revisar');
  await key('Enter');
  assert.match(await page.locator('[data-layer^="annotations-"]').innerText(), /Revisar/);
  await undo();
  await undo();
  console.log('OK activos reutilizables, texto nuevo, elipse y anotación');

  await tool('rectangle');
  await drag(...at(20, 400), 118, 66);
  const rect = page.locator('[data-layer^="rectangle-"]').last();
  near((await rect.boundingBox()).width, 118);
  await tool('pipette');
  await node('btn-publish').click();
  assert.equal(await id('inspector-input-fill-color').inputValue(), '#8B5CF6');
  await prop('fill-color', '#FF7400');
  assert.equal(
    await rect
      .locator(':scope > div')
      .last()
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    'rgb(255, 116, 0)'
  );
  await tool('brush');
  const brush = page.locator('[data-layer^="brush-"]');
  await drag(...at(20, 520), 91, 36);
  await brush.waitFor();
  await drag(...at(20, 550), 91, 36);
  await tool('eraser');
  await drag(...at(65, 538), 0, 30, { steps: 20 });
  assert.equal(await brush.count(), 0);
  await undo();
  assert.equal(await brush.count(), 2);
  await tool('vector');
  await page.mouse.click(...at(210, 460));
  await page.mouse.click(...at(292, 505));
  await key('Enter');
  const vector = page.locator('[data-layer^="vector-"] path');
  const line = await vector.getAttribute('d');
  await prop('width', 160);
  assert.notEqual(await vector.getAttribute('d'), line);
  console.log('OK rectángulo, cuentagotas, pincel, borrador y pluma');

  await tool('hand');
  await drag(...at(150, 560), 27, 17);
  await tool('select');
  await id('btn-zoom-out').click();
  const place = await title.boundingBox();
  await key('Control+s');
  await saved();
  await key('Control+e');
  const project = await app.exportJson();
  assert.equal(project.application, 'NODRA');
  assert.ok(project.captures.length);
  assert.equal(project.zoom, 0.9);
  const clean = await download(id('export-svg'));
  await page.getByRole('checkbox', { name: /Incluir anotaciones/ }).check();
  const annotated = await download(id('export-svg'));
  assert.ok(annotated.length > clean.length);
  assert.match(clean.fileName, /^Modal de Edición de Tareas.*\.svg$/);
  await page.reload();
  await title.waitFor();
  same(await title.boundingBox(), place);

  await home();
  const toast = page.getByRole('status');
  await app.openProject('{"nodes":[');
  await toast.getByText('El archivo está incompleto o no es un proyecto de NODRA.').waitFor();
  // Un identificador repetido se repara en lugar de rechazar todo el archivo.
  await app.openProject({
    ...project,
    id: 'reparado',
    name: 'Reparado',
    nodes: [...project.nodes, project.nodes[0]],
  });
  await toast.getByText(/^Se han reparado/).waitFor();
  assert.equal(await tabs(), 2);
  await page.getByTitle('Cerrar pestaña').last().click();
  await home();
  await app.openProject({ ...project, id: 'copia', name: 'Copia restaurada' });
  await title.waitFor();
  same(await title.boundingBox(), place);
  assert.match(await field.innerText(), /NODRA prueba/);
  await key('ArrowRight');
  await key('Control+s');
  await saved();
  await page.getByTitle('Cerrar pestaña').last().click();
  await page.reload();
  await title.waitFor();
  assert.equal(await tabs(), 1);
  await home();
  await page.getByText('Copia restaurada', { exact: true }).first().click();
  await title.waitFor();
  near(Number(await id('inspector-input-x').inputValue()), project.nodes.at(-1).x + 1);
  console.log('OK guardar, recargar, exportar, archivos dañados y volver a abrir');
});
