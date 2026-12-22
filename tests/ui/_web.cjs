// Un proyecto web conectado a NODRA. El papel de Windows lo hace la prueba: abre la web en
// otra pestaña, reenvía las órdenes del inspector y lee y escribe en una carpeta temporal.
const { appUrl, results } = require('./_app.cjs');
const { site: createSite } = require('./_site.cjs');
const { connectWindows } = require('./_windows.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function connectWeb({ browser, page, id }) {
  const folder = path.join(results, path.basename(process.argv[1], '.cjs'));
  const { url, file, read, files, pie } = await createSite(folder);

  // En otra ventana: Chrome frena las pestañas que no están delante.
  const other = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  const site = await other.newPage();
  const inspector = await other.newCDPSession(site);
  for (const method of [
    'Overlay.inspectNodeRequested',
    'Overlay.inspectModeCanceled',
    'DOM.setChildNodes',
    'DOM.documentUpdated',
    'CSS.styleSheetAdded',
    'CSS.styleSheetRemoved',
    'CSS.styleSheetChanged',
  ])
    inspector.on(method, (params) => reply({ event: 'page-event', method, params }));
  /** Retrasa la respuesta de una orden, como en un equipo muy ocupado. */
  let slow = () => {};
  const delay = (wait) => (slow = wait);
  const placed = [];
  const opened = [];
  const describe = () => ({ folder: 'ficha', name: 'tienda', index: false, package: true, files });
  const at = (name) => path.join(folder, name);
  const missing = (name) => {
    if (!fs.existsSync(at(name))) throw Error('El archivo ya no está en su sitio.');
  };
  const reply = await connectWindows(page, {
    'page-servers': () => ({ servers: [{ url, title: 'Tienda de prueba' }] }),
    'folder-pick': describe,
    'folder-open': describe,
    'folder-read': ({ path: name }) => {
      missing(name);
      return { text: fs.readFileSync(at(name), 'utf8') };
    },
    'folder-write': ({ path: name, expected, text }) => {
      missing(name);
      assert.equal(fs.readFileSync(at(name), 'utf8'), expected);
      fs.writeFileSync(at(name), text);
      return { copy: 'Copias/tienda' };
    },
    // Una carpeta sin servidor la enseña Windows con una dirección inventada.
    'page-open': async ({ url: address, folder: token, page: name = 'index.html' }) => {
      opened.push(address ?? `${token}/${name}`);
      await site.goto(address ?? url + name);
      await loaded(address ?? 'https://proyecto.nodra.example/' + name);
    },
    'page-place': (place) => void placed.push(place),
    'page-call': async ({ method, params }) => {
      const result = await inspector.send(method, params);
      await slow(method, params);
      return { result };
    },
    'page-close': () => {},
  });
  /** Windows avisa de que la web ha terminado de cargar. */
  const loaded = async (address = url) =>
    void reply({
      event: 'page-state',
      url: address,
      title: await site.title(),
      loading: false,
      error: '',
    });

  const field = (property) => id('css-' + property).first();
  const write = async (property, value) => {
    await field(property).fill(value);
    await field(property).press('Enter');
  };
  const style = (selector, property) =>
    site
      .locator(selector)
      .first()
      .evaluate((el, name) => getComputedStyle(el)[name], property);
  const until = async (get, expected) => {
    for (let i = 0; i < 40; i++) {
      if ((await get()) === expected) return;
      await page.waitForTimeout(50);
    }
    assert.equal(await get(), expected);
  };
  const choose = async (selector) => {
    await id('web-pick').click();
    await page.getByText('Haz clic en la web sobre').waitFor();
    const box = await site.locator(selector).first().boundingBox();
    await site.mouse.move(box.x + 5, box.y + 5);
    await site.mouse.click(box.x + 5, box.y + 5);
    await page.getByText('Lo que cambies a la derecha').waitFor();
    await page.locator('.panel-scroll[aria-busy=false]').waitFor();
  };
  const chosen = () => page.locator('.targets [aria-checked=true] b').innerText();
  /** Vuelve a NODRA después de haber estado en otro programa. */
  const comeBack = () => page.evaluate(() => window.dispatchEvent(new Event('focus')));

  await page.goto(appUrl.replace('#ejemplo', ''));
  await id('home-web').click();
  await page.getByRole('button', { name: 'Elegir la carpeta' }).click();
  await page.getByText(files.length + ' archivos con estilos').waitFor();
  await page.getByRole('button', { name: 'Tienda de prueba' }).click();
  await id('web-slot').waitFor();
  return {
    ...{ url, file, read, pie, site, placed, opened, loaded, delay, reply },
    ...{ field, write, style, until, choose, chosen, comeBack },
  };
}
module.exports = { connectWeb };
