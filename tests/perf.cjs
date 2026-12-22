// Fluidez con muchas capas. Mide el trabajo del procesador en cada paso de un gesto:
// por debajo de 8 ms se mantienen 120 imágenes por segundo; por encima de 16 se nota.
//   npm run perf                     con 100, 500 y 1000 capas
//   npm run perf -- 500 otra.html    otra cantidad y otra versión
const { chromium } = require('playwright');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { htmlPath } = require('./ui/_app.cjs');

const args = process.argv.slice(2);
const file = args.find((arg) => arg.endsWith('.html')) ?? htmlPath;
const amounts = args.filter((arg) => /^\d+$/.test(arg)).map(Number);
const STEPS = 60;

function project(count) {
  const columns = 25;
  const layer = (i) => ({
    id: 'c' + i,
    name: 'Capa ' + i,
    type: i % 3 ? 'rectangle' : 'button',
    componentType: 'Container',
    componentState: 'default',
    visible: true,
    locked: false,
    x: 10 + (i % columns) * 50,
    y: 10 + Math.floor(i / columns) * 34,
    width: 46,
    height: 30,
    rotation: 0,
    aspectLocked: false,
    layoutMode: 'none',
    layoutDirection: 'column',
    gap: 0,
    padding: { top: 6, right: 6, bottom: 6, left: 6 },
    radiusLinked: true,
    borderRadius: { tl: 6, tr: 6, br: 6, bl: 6 },
    fill: '#23242C',
    fillType: 'solid',
    fillAlpha: 100,
    strokeColor: '#2E303A',
    strokeWidth: 1,
    strokePosition: 'inside',
    opacity: 100,
    shadow: { x: 0, y: 0, blur: 0, spread: 0, color: 'transparent' },
    backdropBlur: 0,
    typography: {
      fontFamily: 'Geist Variable',
      fontWeight: '400',
      fontSize: 11,
      lineHeight: 1.4,
      letterSpacing: 0,
      textAlign: 'left',
    },
    content: { title: String(i), textColor: '#EDEDED' },
  });
  return JSON.stringify({
    application: 'NODRA',
    version: 1,
    name: `Carga ${count}`,
    presetId: 'custom',
    artboardWidth: 1280,
    artboardHeight: Math.max(400, Math.ceil(count / columns) * 34 + 20),
    nodes: Array.from({ length: count }, (_, i) => layer(i)),
    selectedIds: [],
    zoom: 0.5,
    pan: { x: 60, y: 60 },
    viewInitialized: true,
    captures: [],
  });
}

async function open(page, text) {
  await page.goto(pathToFileURL(path.resolve(file)).href + '#ejemplo');
  await page.locator('[data-save-state]').waitFor();
  await page.getByTitle('Pantalla de inicio y proyectos recientes').click();
  const input = page.locator('input[accept*="json"]');
  if (await input.count())
    await input.setInputFiles({
      name: 'carga.json',
      mimeType: 'application/json',
      buffer: Buffer.from(text),
    });
  else
    await page.evaluate((text) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([text], 'carga.json', { type: 'application/json' }));
      document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }));
    }, text);
  await page.locator('[data-layer="c0"]').waitFor();
  await page.waitForTimeout(700);
}

(async () => {
  console.log(path.basename(file));
  for (const count of amounts.length ? amounts : [100, 500, 1000]) {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const client = await page.context().newCDPSession(page);
    await client.send('Performance.enable');
    const busy = async () => {
      const { metrics } = await client.send('Performance.getMetrics');
      return metrics.find((metric) => metric.name === 'TaskDuration').value * 1000;
    };
    await open(page, project(count));
    const box = await page.locator('[data-layer="c5"]').boundingBox();
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    /** Un paso por fotograma, como cuando mueve el ratón una persona. */
    async function measure(steps, action) {
      await page.evaluate(() => {
        window.frames = [];
        let last = performance.now();
        const tick = (now) => {
          window.frames.push(now - last);
          last = now;
          window.ticking = requestAnimationFrame(tick);
        };
        window.ticking = requestAnimationFrame(tick);
      });
      const before = await busy();
      await action();
      const work = (await busy()) - before;
      const slow = await page.evaluate(() => {
        cancelAnimationFrame(window.ticking);
        return Math.max(...window.frames.slice(1));
      });
      return `${(work / steps).toFixed(1).padStart(5)} ms/paso (peor imagen ${slow.toFixed(0).padStart(3)} ms)`;
    }
    const drag = async () => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= STEPS; i++) await page.mouse.move(x + i * 3, y + i * 2);
      await page.mouse.up();
    };
    const move = await measure(STEPS, drag);
    await page.keyboard.press('Control+z');
    const pan = await measure(STEPS, async () => {
      await page.keyboard.down('Space');
      await drag();
      await page.keyboard.up('Space');
    });
    const zoom = await measure(STEPS / 2, async () => {
      await page.mouse.move(x, y);
      await page.keyboard.down('Control');
      for (let i = 0; i < STEPS / 2; i++) await page.mouse.wheel(0, i % 2 ? 60 : -60);
      await page.keyboard.up('Control');
    });
    await page.keyboard.press('b');
    // La primera vez, la tarjeta gráfica prepara cómo se dibuja un trazo. Chrome lo recuerda de
    // un día para otro, pero esta prueba siempre estrena navegador: se hace uno antes de medir.
    await drag();
    await page.waitForTimeout(1500);
    // Un garabato largo de una vez: lo ya pintado no debe hacer más lento lo siguiente.
    const paint = await measure(STEPS * 4, async () => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= STEPS * 4; i++)
        await page.mouse.move(700 + Math.cos(i / 9) * (60 + i), 450 + Math.sin(i / 7) * (60 + i));
      await page.mouse.up();
    });
    console.log(`${String(count).padStart(5)} capas`);
    for (const [name, result] of Object.entries({
      mover: move,
      desplazar: pan,
      zoom,
      pintar: paint,
    }))
      console.log(`      ${name.padEnd(10)}${result}`);
    await browser.close();
  }
})();
