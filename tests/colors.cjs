const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const id = (k) => p.getByTestId(k);
  const errors = [];
  p.on('pageerror', (err) => errors.push(err.message));
  p.setDefaultTimeout(12000);
  const download = async (loc) => {
    const [file] = await Promise.all([p.waitForEvent('download'), loc.click()]);
    return fs.readFile(await file.path());
  };
  try {
    await fs.mkdir('test-results', { recursive: true });
    // Optional external image stays local. The bundled fixture contains no user data.
    const real = !!process.argv[2];

    const fixture = await browser.newPage({ viewport: { width: 743, height: 1047 } });
    await fixture.setContent(`<style>body{margin:0;background:#0b0c0e;color:white;font: bold 22px Arial}
    div,b {position:absolute;left:20px;box-sizing:border-box}
    .banner{width:700px;height:286px;top:16px;background:linear-gradient(25deg,#876654,#435468);border-radius:36px}
    .card{width:223px;height:161px;top:323px;background:#967cfe;border-radius:28px;padding:35px 20px}
    .row{width:700px;height:109px;background:#16181a;border:1px solid #2e3135;border-radius:26px;padding:26px}
    b{background:#910bea;border-radius:60px;text-align:center;left:53px;top:206px;width:241px;line-height:63px}
    b:last-child{left:498px;top:929px;width:222px;line-height:84px;background:#920de8}
    </style><div class="banner"></div><b>Ver calendario</b><div class="card">En curso</div>
    <div class="row" style="top:826px">Primera fila</div><div class="row" style="top:950px">Segunda fila</div><b>+ Programar</b>`);
    const png = real ? await fs.readFile(process.argv[2]) : await fixture.screenshot();
    await fixture.close();
    await p.goto(pathToFileURL(path.resolve('NODRA-v2.8.html')).href);
    await id('mode-tab-captura').click();
    await p
      .locator('input[accept="image/*"]')
      .first()
      .setInputFiles({ name: 'prueba.png', mimeType: 'image/png', buffer: png });
    await id('capture-stage').waitFor();

    const buttons = p.locator('[data-kind="button"]');
    const regions = p.locator('[data-testid^="region-row-"]');
    console.log('Regiones', await regions.count());
    assert.equal(await buttons.count(), real ? 5 : 2);
    if (real) assert.equal(await regions.count(), 31);
    await buttons.last().click();
    assert.equal(await p.getByLabel('Tipo de región').inputValue(), 'button');
    assert.ok(await id('create-layers').isEnabled());
    await id('create-layers').click();
    await id('capture-review').waitFor({ state: 'hidden' });
    const exportJson = async () =>
      JSON.parse((await download(p.getByText('Proyecto (.JSON)', { exact: true }))).toString());
    await p.keyboard.press('Control+e');
    const project = await exportJson();

    const suffix = real ? 'real' : 'fixture';
    if (real) await fs.writeFile('test-results/limpieza.json', JSON.stringify(project));
    await p.keyboard.press('Escape');
    const found = project.nodes.filter((n) => n.type === 'button');
    console.log(found.map((n) => [n.name, n.fill, n.x, n.y, n.borderRadius.tl, n.strokeWidth]));
    assert.equal(found.length, 2);
    assert.equal(project.nodes.at(-1).id, found[1].id);
    assert.ok(found.every((n) => n.content.inkUrl && n.borderRadius.tl >= 28 && !n.strokeWidth));
    const cards = project.nodes.filter((n) => n.type === 'frame' && n.width < 300);
    assert.equal(cards.length, real ? 3 : 1);
    for (const n of cards) assert.equal(n.children.length, real ? 3 : 1);
    assert.equal(project.nodes.filter((n) => n.y < 300 && n.type !== 'image').length, 1);
    const elem = (n) => id('canvas-node-' + n.id);
    const color = (n) =>
      elem(n)
        .getByTestId('capture-ink')
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor);
    const before = await Promise.all(found.map(color));
    await elem(found[1]).click();
    assert.equal(await id('inspector-input-fill-color').inputValue(), found[1].fill);
    await p.keyboard.press('w');
    await elem(found[1]).click();
    const count = id('match-count');
    assert.equal(await count.innerText(), '2 capas');
    await p.getByLabel('Mismo tipo').check();
    await p.getByLabel('Tolerancia', { exact: true }).press('Home');
    assert.equal(await count.innerText(), real ? '2 capas' : '1 capa');
    await p.getByLabel('Tolerancia', { exact: true }).press('PageUp');
    assert.equal(await count.innerText(), '2 capas');
    await p.getByLabel('Color hexadecimal').fill('#0D9488');
    await p.screenshot({ path: 'test-results/match-' + suffix + '.png' });
    await p.getByRole('button', { name: 'Aplicar', exact: true }).click();
    const after = await Promise.all(found.map(color));
    assert.deepEqual(after, ['rgb(13, 148, 136)', 'rgb(13, 148, 136)']);
    await p.keyboard.press('Control+e');
    const edited = await exportJson();
    const both = await download(id('export-comparison'));
    await fs.writeFile('test-results/compare-' + suffix + '.png', both);
    await p.keyboard.press('Escape');
    for (const n of project.nodes) {
      const current = edited.nodes.find((a) => a.id === n.id);
      if (n.type === 'button') assert.equal(current.content.inkUrl, n.content.inkUrl);
      else assert.deepEqual(current, n);
    }
    await p.keyboard.press('Control+z');
    assert.deepEqual(await Promise.all(found.map(color)), before);
    await p.keyboard.press('Control+y');
    assert.deepEqual(await Promise.all(found.map(color)), after);
    if (real) {
      const row = project.nodes.find((n) => n.type === 'frame' && n.width > 600);
      const icon = row.children.find((n) => n.type === 'button');
      await id('tool-btn-matchColor').click();
      await elem(icon).click();
      assert.equal(await count.innerText(), '3 capas');
      await p.getByLabel('Color hexadecimal').fill('#AABBCC');
      await p.getByRole('button', { name: 'Aplicar', exact: true }).click();
      for (const row of project.nodes.filter((n) => n.type === 'frame' && n.width > 600)) {
        const child = row.children.find((n) => n.type === 'button');
        assert.equal(await color(child), 'rgb(170, 187, 204)');
      }
    }
    console.log(
      'OK esquinas, foto, botón flotante, selección por color, tolerancia, tinta y deshacer/rehacer'
    );
    assert.deepEqual(errors, []);
  } catch (err) {
    await p.screenshot({ path: 'test-results/colors-failure.png' });
    throw err;
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
