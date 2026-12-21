const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const near = (x, y, t = 0.15) => assert.ok(Math.abs(x - y) < t, x + ' ≠ ' + y);
function same(a, b) {
  for (const key of ['x', 'y', 'width', 'height']) near(a[key], b[key]);
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(4500);
  const errors = [];
  p.on('pageerror', (err) => errors.push(err.message));
  const id = (s) => p.getByTestId(s),
    node = (s) => id('canvas-node-' + s),
    layer = (s) => id('layer-item-' + s);
  const title = node('el-header-title'),
    badge = node('el-header-badge'),
    header = node('el-header');
  const field = node('el-title-input'),
    root = id('canvas-element-task-dialog');
  const press = (k) => p.keyboard.press(k),
    undo = () => press('Control+z'),
    redo = () => press('Control+Shift+z');
  const status = () => id('statusbar-selection-label').innerText();
  const ctrl = (loc) => loc.click({ modifiers: ['Control'] });
  const prop = async (key, value) => {
    const input = id('inspector-input-' + key);
    await input.fill(String(value));
    await input.press('Enter');
  };
  const drag = async (x, y, dx, dy) => {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 10 });
    await p.mouse.up();
  };
  const move = async (loc, dx, dy) => {
    const b = await loc.boundingBox();
    await drag(b.x + b.width / 2, b.y + b.height / 2, dx, dy);
  };
  const boxes = async (...locs) => Promise.all(locs.map((l) => l.boundingBox()));
  const tool = (name) => id('tool-btn-' + name).click();
  const download = async (label) => {
    const [file] = await Promise.all([
      p.waitForEvent('download'),
      p.getByText(label, { exact: true }).click(),
    ]);
    return fs.readFile(await file.path(), 'utf8');
  };
  try {
    await p.goto(process.argv[2] || pathToFileURL(path.resolve('NODRA-v2.8.html')).href);
    await root.waitFor();
    await p.getByText('Guardado local', { exact: true }).first().waitFor();
    assert.match(await p.title(), /NODRA/);
    const [a, b] = await boxes(title, badge);
    await title.click();
    await p.mouse.move(a.x + 50, a.y + 10);
    await p.mouse.down();
    await p.mouse.move(a.x + 61, a.y + 10, { steps: 5 });
    await id('snap-guide-x').waitFor();
    near((await title.boundingBox()).x + a.width, b.x);
    await press('Escape');
    await p.mouse.up();
    same(await title.boundingBox(), a);
    assert.ok(await id('btn-history-undo').isDisabled());
    await move(id('transform-rotate'), 40, 30);
    assert.ok(Math.abs(Number(await id('inspector-input-rotation').inputValue())) > 60);
    await undo();
    await press('Control+c');
    await press('Control+v');
    assert.equal(await header.locator('[data-layer^="el-header-title-copy-"]').count(), 1);
    await undo();
    console.log('OK guías entre hermanos, Escape, tirador de rotación y portapapeles');
    await p.keyboard.down('Alt');
    await drag(a.x - 4, a.y - 1, b.x + b.width - a.x + 6, a.height + 2);
    await p.keyboard.up('Alt');
    assert.match(await status(), /^2 elementos/);
    await move(title, 32, 19);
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
    near(tb.x + tb.width, b.x + b.width + 50);
    near(ta.height, a.height + 14);
    await undo();
    await prop('rotation', 15);
    assert.ok((await badge.boundingBox()).y > b.y + 10);
    await undo();
    same(await badge.boundingBox(), b);
    console.log('OK área anidada, movimiento, escala, rotación y selección al deshacer');
    await press('Control+g');
    assert.equal(await header.locator('[data-layer^="group-"]').count(), 1);
    same(await title.boundingBox(), a);
    same(await badge.boundingBox(), b);
    await prop('rotation', 21);
    const [ga, gb] = await boxes(title, badge);
    await press('Control+Shift+g');
    same(await title.boundingBox(), ga);
    same(await badge.boundingBox(), gb);
    await undo();
    await undo();
    await undo();
    same(await title.boundingBox(), a);
    await title.click();
    await press('Control+j');
    const copy = header.locator('[data-layer^="el-header-title-copy-"]');
    near((await copy.boundingBox()).x, a.x + 24);
    await undo();
    assert.equal(await copy.count(), 0);
    await layer('el-header').click();
    await prop('rotation', 18);
    const [rotated] = await boxes(title);
    await layer('el-header-title').dragTo(layer('el-footer-actions'));
    await node('el-footer-actions').locator('[data-layer="el-header-title"]').waitFor();
    same(await title.boundingBox(), rotated);
    await undo();
    same(await title.boundingBox(), rotated);
    await layer('el-header-title').click();
    const [corner] = await boxes(id('transform-handle-nw'));
    await move(id('transform-handle-se'), 40, 35);
    same(await id('transform-handle-nw').boundingBox(), corner);
    await undo();
    await undo();
    console.log('OK agrupación, desagrupación, duplicado, cambio de padre y pivote girado');
    await layer('el-header-title').click();
    await ctrl(layer('btn-draft'));
    await p.getByTitle('Alinear a la izquierda', { exact: true }).click();
    near((await node('btn-draft').boundingBox()).x, a.x);
    await undo();
    await layer('el-assignee-chip').click();
    await press('Shift+ArrowRight');
    await ctrl(layer('el-status-select'));
    await ctrl(layer('el-completed-check'));
    await p.getByText('Distribuir H', { exact: true }).click();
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
    await press('Delete');
    await press('ArrowRight');
    same(await title.boundingBox(), a);
    assert.equal(await id('transform-rotate').count(), 0);
    await id('layer-lock-toggle-el-header').click();
    console.log('OK alineación entre padres, distribución y bloqueo heredado');
    await field.click();
    await p.getByText('Sin caja', { exact: true }).click();
    assert.equal(
      await field
        .locator(':scope > div')
        .first()
        .evaluate((el) => getComputedStyle(el).boxShadow),
      'none'
    );
    await field.dblclick();
    await field.locator('input').fill('NODRA prueba');
    await press('Enter');
    assert.equal(await id('inspector-content').inputValue(), 'NODRA prueba');
    await field.dblclick();
    await field.locator('input').fill('descartar');
    await press('Escape');
    assert.match(await field.innerText(), /NODRA prueba/);
    await tool('component');
    await drag(540, 444, 180, 112);
    await id('leftpanel-tab-activos').click();
    await p.getByTitle('Insertar en el lienzo').first().click();
    assert.equal(await p.locator('[data-layer^="component-"]').count(), 2);
    await undo();
    await undo();
    await tool('text');
    await p.mouse.click(634, 550);
    await p.locator('[data-layer^="text-"] input').fill('Directo');
    await press('Enter');
    assert.match(await p.locator('[data-layer^="text-"]').innerText(), /Directo/);
    await undo();
    await undo();
    await tool('ellipse');
    await drag(555, 458, 90, 40);
    near((await p.locator('[data-layer^="ellipse-"]').boundingBox()).height, 40);
    await undo();
    await tool('annotations');
    await p.mouse.click(640, 556);
    await p.locator('[data-layer^="annotations-"] textarea').fill('Revisar');
    await press('Enter');
    assert.match(await p.locator('[data-layer^="annotations-"]').innerText(), /Revisar/);
    await undo();
    await undo();
    console.log('OK activos reutilizables, texto nuevo, elipse y anotación');
    await tool('rectangle');
    await drag(540, 444, 118, 66);
    const rect = p.locator('[data-layer^="rectangle-"]').last();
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
    await drag(540, 585, 91, 36);
    const brush = p.locator('[data-layer^="brush-"]');
    await brush.waitFor();
    await drag(540, 615, 91, 36);
    await tool('eraser');
    await p.mouse.move(585, 603);
    await p.mouse.down();
    await p.mouse.move(585, 633, { steps: 20 });
    await p.mouse.up();
    assert.equal(await brush.count(), 0);
    await undo();
    assert.equal(await brush.count(), 2);
    await tool('vector');
    await p.mouse.click(731, 511);
    await p.mouse.click(813, 555);
    await press('Enter');
    const vector = p.locator('[data-layer^="vector-"] path');
    const d = await vector.getAttribute('d');
    await prop('width', 160);
    assert.notEqual(await vector.getAttribute('d'), d);
    console.log(
      'OK edición, cancelación, Sin caja, dibujo sobre capas, cuentagotas, borrador y vectores'
    );
    await tool('hand');
    await drag(679, 620, 27, 17);
    await tool('select');
    await id('btn-zoom-out').click();
    const beforeReload = await title.boundingBox();
    await press('Control+s');
    await p.locator('[data-active-state="saved"]').waitFor();
    await press('Control+e');
    const project = JSON.parse(await download('Proyecto (.JSON)'));
    assert.equal(project.application, 'NODRA');
    assert.ok(project.captures.length);
    assert.equal(project.zoom, 0.9);
    const clean = await download('Vectorial (.SVG)');
    await p.getByRole('checkbox', { name: /Incluir anotaciones/ }).check();
    const annotated = await download('Vectorial (.SVG)');
    assert.ok(annotated.length > clean.length);
    await p.reload();
    await title.waitFor();
    same(await title.boundingBox(), beforeReload);
    await p.getByTitle('Pantalla de inicio y proyectos recientes').click();
    const upload = (data) =>
      p
        .locator('input[accept*="json"]')
        .setInputFiles({
          name: 'proyecto.json',
          mimeType: 'application/json',
          buffer: Buffer.from(JSON.stringify(data)),
        });
    await upload({ ...project, nodes: [...project.nodes, project.nodes[0]] });
    await p.getByText('Archivo JSON no válido').waitFor();
    await upload({ ...project, name: 'Copia restaurada' });
    await title.waitFor();
    same(await title.boundingBox(), beforeReload);
    assert.match(await field.innerText(), /NODRA prueba/);
    assert.equal(await p.getByTitle('Cerrar pestaña').count(), 2);
    await press('ArrowRight');
    await press('Control+s');
    await p.locator('[data-active-state="saved"]').waitFor();
    await p.getByTitle('Cerrar pestaña').last().click();
    await p.reload();
    await title.waitFor();
    assert.equal(await p.getByTitle('Cerrar pestaña').count(), 1);
    await p.getByTitle('Pantalla de inicio y proyectos recientes').click();
    await p.getByText('Copia restaurada', { exact: true }).first().click();
    await title.waitFor();
    near(Number(await id('inspector-input-x').inputValue()), project.nodes.at(-1).x + 1);
    console.log(
      'OK persistencia, recarga, cierre inmediato, JSON completo, rechazo de duplicados y SVG limpio'
    );
    assert.deepEqual(errors, []);
  } catch (e) {
    await p.screenshot({ path: 'test-results/phase1-failure.png' });
    console.error(errors);
    throw e;
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
