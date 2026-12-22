// Fichas de una captura: se reconocen, agrupan su contenido y se mueven con él.
const { picture, test } = require('./_app.cjs');
const assert = require('node:assert/strict');

test(
  async ({
    browser,
    page,
    id,
    key,
    node: byId,
    download,
    drag,
    home,
    importImage,
    openProject,
    exportJson,
  }) => {
    const blocks = [281, 623, 923].map(
      (top, i) => `<section style="top:${top}px;height:${[324, 282, 360][i]}px">
        <strong>Entrada ${i + 1}</strong><b>Activa</b>
        <p>Revisar el estado de la instalación</p>
        <p>Zona norte &nbsp; &nbsp; 12/05/2026 &nbsp; &nbsp; Equipo</p>
        <span>•••</span><footer>Actualizar estado</footer></section>`
    );
    const png = await picture(
      browser,
      { width: 741, height: 1257 },
      `<style>body{margin:0;background:#0b0c0e;color:#fffff5;font:22px Arial}
      h1{position:absolute;left:28px;top:28px;margin:0;font:900 44px Arial}
      section{position:absolute;left:28px;width:696px;background:#16181a;border:1px solid #2e3135;border-radius:30px;padding:26px;box-sizing:border-box;overflow:hidden}
      b{background:#452627;color:#ffaba5;font-size:16px;position:absolute;right:24px;top:21px;padding:10px 24px;border-radius:30px}
      span{position:absolute;right:33px;bottom:86px;font-size:15px;letter-spacing:4px}
      footer{position:absolute;left:0;right:0;bottom:0;background:#212428;color:#bd62ed;font-weight:bold;text-align:center;line-height:68px;border-top:1px solid #2e3135}
      </style><h1>Desperfectos</h1>${blocks.join('')}`
    );
    await id('mode-tab-captura').click();
    await importImage(png);
    const frames = page.locator('.review-region[data-kind="frame"]');
    assert.equal(await frames.count(), 3);
    assert.equal(await id('region-0').getAttribute('data-kind'), 'text');
    await frames.first().click({ position: { x: 12, y: 14 } });
    assert.equal(await page.getByLabel('Tipo de región').inputValue(), 'frame');
    await id('create-layers').click();
    await id('capture-review').waitFor({ state: 'hidden' });

    const project = await exportJson();
    await key('Control+e');
    const both = await download(id('export-comparison'));
    await key('Escape');
    const cards = project.nodes.filter((n) => n.type === 'frame' && n.width > 600);
    assert.equal(cards.length, 3);
    const title = project.nodes.find((n) => n.type === 'text' && n.y < 60);
    assert.ok(title.width > 235 && title.width < 340 && title.x > 20);
    assert.equal(project.nodes.filter((n) => n.type === 'rectangle' && n.y < 80).length, 0);
    for (const card of cards.slice(0, 2)) {
      assert.equal(card.fill, '#16181A');
      assert.ok(card.borderRadius.tl > 17);
      const bar = card.children.find(
        (c) => c.type === 'button' && c.width === card.width && c.y + c.height === card.height
      );
      assert.ok(bar, 'La barra de acciones ocupa el pie de la ficha');
      assert.ok(
        card.children.some((c) => c.width < 48 && c.x > 580),
        'Se deben poder elegir los tres puntos'
      );
    }
    const metrics = await page.evaluate(
      async (url) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        const [w, h] = [image.width / 2, image.height];
        const a = context.getImageData(0, 0, w, h).data;
        const b = context.getImageData(w, 0, w, h).data;
        function stats(left, top, right, bottom) {
          let [changed, missing] = [0, 0];
          for (let y = top; y < bottom; y++)
            for (let x = left; x < right; x++) {
              const k = (y * w + x) * 4;
              if ([0, 1, 2].some((j) => Math.abs(a[k + j] - b[k + j]) > 24)) changed++;
              if (a[k] > 150 && b[k] < 80) missing++;
            }
          return { changed, missing };
        }
        return [stats(18, 20, 350, 87), stats(28, 281, 724, 605)];
      },
      'data:image/png;base64,' + both.toString('base64')
    );
    console.log('Píxeles distintos y letras perdidas', JSON.stringify(metrics));
    assert.ok(metrics[0].changed < 25 && metrics[0].missing === 0);
    assert.ok(metrics[1].missing < 20);
    console.log('OK fichas, título, barra de acciones y menú de puntos');

    const node = (item) => byId(item.id);
    const [card, below] = cards;
    const child = card.children.find((c) => c.type === 'text' && c.x < 80);
    const frame = node(card);
    const box = await frame.boundingBox();
    const [before, next] = [await node(child).boundingBox(), await node(below).boundingBox()];
    await drag(box.x + box.width * 0.6, box.y + box.height * 0.63, 98, 10);
    const [moved, after] = [await frame.boundingBox(), await node(child).boundingBox()];
    assert.ok(Math.abs(moved.x - box.x - 98) < 3);
    assert.ok(Math.abs(after.x - before.x - (moved.x - box.x)) < 1);
    assert.deepEqual(next, await node(below).boundingBox());
    const fill = id('inspector-input-fill-color');
    assert.equal(await fill.inputValue(), '#16181A');
    await fill.fill('#385581');
    await fill.press('Enter');
    const styled = frame.locator(':scope > div').first();
    assert.equal(
      await styled.evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgb(56, 85, 129)'
    );
    await frame.click({ position: { x: 50, y: 10 } });
    await key('Control+z');
    assert.equal(await fill.inputValue(), '#16181A');
    await key('Control+z');
    assert.deepEqual(box, await frame.boundingBox());
    await node(child).dblclick();
    await node(child).locator('textarea').fill('Revisado');
    await key('Enter');
    assert.equal(await node(child).innerText(), 'Revisado');
    await key('Control+z');
    await node(child).getByTestId('capture-ink').waitFor();
    console.log('OK movimiento conjunto, fondo editable, texto nuevo y deshacer');

    await home();
    await openProject({ ...project, id: 'copia', name: 'Fichas' });
    await frame.waitFor();
    assert.ok(await node(child).isVisible());
    assert.match(await page.title(), /^Fichas/);
    console.log('OK el proyecto se vuelve a abrir desde su archivo');
  },
  { viewport: { width: 1600, height: 1000 } }
);
