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
    const fixture = await browser.newPage({ viewport: { width: 741, height: 1257 } });
    const blocks = [281, 623, 923]
      .map(
        (top, i) => `<section style="top:${top}px;height:${[324, 282, 360][i]}px">
    <strong>Entrada ${i + 1}</strong><b>Activa</b>
    <p>Revisar el estado de la instalación</p>
    <p>Zona norte &nbsp; &nbsp; 12/05/2026 &nbsp; &nbsp; Equipo</p>
    <span>•••</span><footer>Actualizar estado</footer>
    </section>`
      )
      .join('');
    await fixture.setContent(`<style>body{margin:0;background:#0b0c0e;color:#fffff5;font:22px Arial}
   h1{position:absolute;left:28px;top:28px;margin:0;font:900 44px Arial}
   section{position:absolute;left:28px;width:696px;background:#16181a;border:1px solid #2e3135;border-radius:30px;padding:26px;box-sizing:border-box;overflow:hidden}
   b{background:#452627;color:#ffaba5;font-size:16px;position:absolute;right:24px;top:21px;padding:10px 24px;border-radius:30px}
   span{position:absolute;right:33px;bottom:86px;font-size:15px;letter-spacing:4px}
   footer{position:absolute;left:0;right:0;bottom:0;background:#212428;color:#bd62ed;font-weight:bold;text-align:center;line-height:68px;border-top:1px solid #2e3135}
   </style><h1>Desperfectos</h1>${blocks}`);
    const png = real ? await fs.readFile(process.argv[2]) : await fixture.screenshot();
    await fixture.close();
    await p.goto(pathToFileURL(path.resolve('NODRA-v2.8.html')).href);
    await id('mode-tab-captura').click();
    await p
      .locator('input[accept="image/*"]')
      .first()
      .setInputFiles({ name: 'prueba.png', mimeType: 'image/png', buffer: png });
    await id('capture-stage').waitFor();
    const frames = p.locator('[data-kind="frame"]');
    await p.screenshot({ path: 'test-results/cards-review.png' });
    assert.equal(await frames.count(), real ? 4 : 3);
    assert.equal(await id('region-0').getAttribute('data-kind'), 'text');
    const firstFrame = frames.nth(real ? 1 : 0);
    await firstFrame.click({ position: { x: 12, y: 14 } });
    assert.equal(await p.getByLabel('Tipo de región').inputValue(), 'frame');
    await id('create-layers').click();
    await id('capture-review').waitFor({ state: 'hidden' });
    const exportJson = async () =>
      JSON.parse((await download(p.getByText('Proyecto (.JSON)', { exact: true }))).toString());
    await p.keyboard.press('Control+e');
    const project = await exportJson();
    const both = await download(id('export-comparison'));
    await fs.writeFile('test-results/cards-comparison.png', both);
    await p.keyboard.press('Escape');
    const cards = project.nodes.filter((n) => n.type === 'frame' && n.width > 600);
    console.log(
      'Fichas',
      cards.map((c) => [
        c.x,
        c.y,
        c.width,
        c.height,
        c.fill,
        c.strokeWidth,
        c.borderRadius.tl,
        c.children?.length,
      ])
    );
    assert.equal(cards.length, 3);
    const title = project.nodes.find((n) => n.type === 'text' && n.y < 60);
    assert.ok(title.width > 235 && title.width < (real ? 290 : 340) && title.x > 20);
    assert.equal(project.nodes.filter((n) => n.type === 'rectangle' && n.y < 80).length, 0);
    for (const card of cards.slice(0, 2)) {
      assert.equal(card.fill, '#16181A');
      assert.ok(card.borderRadius.tl > 17);
      assert.ok(
        card.children.some(
          (c) => c.type === 'button' && c.width === card.width && c.y + c.height === card.height
        )
      );
      assert.ok(
        card.children.some((c) => c.width < 48 && c.x > 580),
        'Se deben poder seleccionar los tres puntos'
      );
    }
    const metrics = await p.evaluate(
      async (url) => {
        const im = new Image();
        im.src = url;
        await im.decode();
        const c = document.createElement('canvas');
        c.width = im.width;
        c.height = im.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(im, 0, 0);
        const w = im.width / 2,
          h = im.height;
        const a = ctx.getImageData(0, 0, w, h).data,
          b = ctx.getImageData(w, 0, w, h).data;
        function stats(left, top, right, bottom) {
          let changed = 0,
            bright = 0,
            missing = 0;
          for (let y = top; y < bottom; y++)
            for (let x = left; x < right; x++) {
              const k = (y * w + x) * 4;
              if (Math.max(...[0, 1, 2].map((j) => Math.abs(a[k + j] - b[k + j]))) > 24) changed++;
              if (a[k] > 150) {
                bright++;
                if (b[k] < 80) missing++;
              }
            }
          return { changed, bright, missing };
        }
        return [stats(18, 20, 350, 87), stats(28, 281, 724, 605), stats(0, 0, w, h)];
      },
      'data:image/png;base64,' + both.toString('base64')
    );
    console.log('Píxeles con diferencia por encima de 24 niveles, letras y pérdidas', metrics);
    assert.ok(metrics[0].changed < 25 && metrics[0].missing === 0);
    assert.ok(metrics[1].missing < 20);
    if (real) await fs.writeFile('test-results/cards-project.json', JSON.stringify(project));
    const node = (n) => id('canvas-node-' + n.id);
    const card = cards[0],
      child = card.children.find((c) => c.type === 'text' && c.x < 80);
    const frame = node(card);
    const b = await frame.boundingBox();
    const before = await node(child).boundingBox();
    const next = await node(cards[1]).boundingBox();
    const x = b.x + b.width * 0.6,
      y = b.y + b.height * 0.63;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + 98, y + 10, { steps: 9 });
    await p.mouse.up();
    const moved = await frame.boundingBox(),
      after = await node(child).boundingBox();
    assert.ok(Math.abs(moved.x - b.x - 98) < 3);
    assert.ok(Math.abs(after.x - before.x - (moved.x - b.x)) < 1);
    assert.deepEqual(next, await node(cards[1]).boundingBox());
    const fill = id('inspector-input-fill-color');
    assert.equal(await fill.inputValue(), '#16181A');
    await fill.fill('#385581');
    await fill.press('Enter');
    assert.equal(
      await frame
        .locator(':scope > div')
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgb(56, 85, 129)'
    );
    await frame.click({ position: { x: 50, y: 10 } });
    await p.keyboard.press('Control+z');
    assert.equal(await fill.inputValue(), '#16181A');
    await p.screenshot({ path: 'test-results/cards-drag.png' });
    await p.keyboard.press('Control+z');
    assert.deepEqual(b, await frame.boundingBox());
    await node(child).dblclick();
    await node(child).locator('input').fill('Revisado');
    await p.keyboard.press('Enter');
    assert.equal(await node(child).innerText(), 'Revisado');
    await p.keyboard.press('Control+z');
    await node(child).getByTestId('capture-ink').waitFor();
    await p.getByTitle('Pantalla de inicio y proyectos recientes').click();
    await p
      .locator('input[accept*="json"]')
      .setInputFiles({
        name: 'fichas.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(project)),
      });
    await frame.waitFor();
    assert.ok(await node(child).isVisible());
    assert.deepEqual(errors, []);
    console.log(
      'OK título, fondo editable, barra de acciones, menú, movimiento conjunto, edición de hijos, deshacer y JSON'
    );
  } catch (err) {
    await p.screenshot({ path: 'test-results/cards-failure.png' });
    throw err;
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
