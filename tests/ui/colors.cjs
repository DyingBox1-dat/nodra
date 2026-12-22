// Botones con relleno liso en una captura, y cambiar un color en todas las capas a la vez.
const { picture, test } = require('./_app.cjs');
const assert = require('node:assert/strict');

test(
  async ({ browser, page, id, key, node, importImage, exportJson }) => {
    const png = await picture(
      browser,
      { width: 743, height: 1047 },
      `<style>body{margin:0;background:#0b0c0e;color:white;font: bold 22px Arial}
      div,b {position:absolute;left:20px;box-sizing:border-box}
      .banner{width:700px;height:286px;top:16px;background:radial-gradient(circle at 70% 30%,#d9a066,#876654 30%,#435468 75%);border-radius:36px}
      .card{width:223px;height:161px;top:323px;background:#967cfe;border-radius:28px;padding:35px 20px}
      .row{width:700px;height:109px;background:#16181a;border:1px solid #2e3135;border-radius:26px;padding:26px}
      b{background:#910bea;border-radius:60px;text-align:center;left:53px;top:206px;width:241px;line-height:63px}
      b:last-child{left:498px;top:929px;width:222px;line-height:84px;background:#920de8}
      </style><div class="banner"></div><b>Ver calendario</b><div class="card">En curso</div>
      <div class="row" style="top:826px">Primera fila</div><div class="row" style="top:950px">Segunda fila</div><b>+ Programar</b>`
    );
    await id('mode-tab-captura').click();
    await importImage(png);
    const buttons = page.locator('.review-region[data-kind="button"]');
    assert.equal(await buttons.count(), 2);
    await buttons.last().click();
    assert.equal(await page.getByLabel('Tipo de región').inputValue(), 'button');
    await id('create-layers').click();
    await id('capture-review').waitFor({ state: 'hidden' });
    const project = await exportJson();
    const found = project.nodes.filter((n) => n.type === 'button');
    assert.equal(found.length, 2);
    assert.equal(project.nodes.at(-1).id, found[1].id, 'El botón flotante queda delante');
    assert.ok(found.every((n) => n.content.inkUrl && n.borderRadius.tl >= 28 && !n.strokeWidth));
    const cards = project.nodes.filter((n) => n.type === 'frame' && n.width < 300);
    assert.equal(cards.length, 1);
    assert.equal(cards[0].children.length, 1);
    assert.equal(project.nodes.filter((n) => n.y < 300 && n.type !== 'image').length, 1);
    console.log('OK botones, esquinas, foto y botón flotante');

    const color = (item) =>
      node(item.id)
        .getByTestId('capture-ink')
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor);
    const colors = () => Promise.all(found.map(color));
    const before = await colors();
    await node(found[1].id).click();
    assert.equal(await id('inspector-input-fill-color').inputValue(), found[1].fill);
    await key('w');
    await node(found[1].id).click();
    const count = id('match-count');
    assert.equal(await count.innerText(), '2 capas');
    await page.getByLabel('Mismo tipo').check();
    const tolerance = page.getByLabel('Tolerancia', { exact: true });
    await tolerance.press('Home');
    assert.equal(await count.innerText(), '1 capa');
    await tolerance.press('PageUp');
    assert.equal(await count.innerText(), '2 capas');
    await page.getByLabel('Color hexadecimal').fill('#0D9488');
    await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
    const after = await colors();
    assert.deepEqual(after, ['rgb(13, 148, 136)', 'rgb(13, 148, 136)']);
    const edited = await exportJson();
    for (const item of project.nodes) {
      const current = edited.nodes.find((n) => n.id === item.id);
      if (item.type === 'button') assert.equal(current.content.inkUrl, item.content.inkUrl);
      else assert.deepEqual(current, item);
    }
    await key('Control+z');
    assert.deepEqual(await colors(), before);
    await key('Control+y');
    assert.deepEqual(await colors(), after);
    console.log('OK selección por color, tolerancia, letras intactas, deshacer y rehacer');
  },
  { viewport: { width: 1600, height: 1000 } }
);
