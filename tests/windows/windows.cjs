// Prueba el programa de Windows tal como sale del instalador, sin instalarlo.
//   npm run test:windows                 extrae el MSI y lo prueba
//   npm run test:windows -- --exe        usa windows/build/NODRA.exe, más rápido
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { helpers, results, root, version, watchErrors } = require('../ui/_app.cjs');
const { checkNavigation } = require('../ui/navigation.cjs');
const { BOTONES, site: createSite, PIE } = require('../ui/_site.cjs');

process.chdir(root);
fs.mkdirSync(results, { recursive: true });
const temp = fs.mkdtempSync(path.join(results, 'win-'));
const profile = path.join(temp, 'perfil');
/** Una web con https y un certificado hecho en casa, como la de un servidor de desarrollo. */
async function secureSite() {
  const [key, cert] = ['clave.pem', 'certificado.pem'].map((name) => path.join(temp, name));
  // openssl viene con Git; el certificado solo vive en la carpeta de la prueba.
  const openssl = path.join(process.env.ProgramFiles, 'Git/usr/bin/openssl.exe');
  execFileSync(
    fs.existsSync(openssl) ? openssl : 'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
    ].concat(['-keyout', key, '-out', cert]),
    { stdio: 'ignore', windowsHide: true }
  );
  const server = https.createServer(
    { key: fs.readFileSync(key), cert: fs.readFileSync(cert) },
    (request, response) => {
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end('<!doctype html><title>Web segura</title>Hola');
    }
  );
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  server.unref();
  return `https://localhost:${server.address().port}/`;
}
const PARTS = [
  'NODRA.exe',
  'WebView2Loader.dll',
  'Microsoft.Web.WebView2.WinForms.dll',
  'Microsoft.Web.WebView2.Core.dll',
  'Licencias.txt',
];
const powershell = (args, windowsHide = true) =>
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args], {
    windowsHide,
    stdio: ['ignore', 'inherit', 'inherit'],
    timeout: 30000,
  });

/** Extrae los archivos del instalador. No registra ni instala nada en el equipo. */
function extract() {
  const msi = path.resolve(`release/NODRA-v${version.replace(/\.0$/, '')}-Windows-x64.msi`);
  const folder = path.join(temp, 'programa');
  execFileSync('msiexec.exe', ['/a', `"${msi}"`, '/qn', '/norestart', `TARGETDIR="${folder}"`], {
    windowsHide: true,
    windowsVerbatimArguments: true,
    timeout: 30000,
  });
  const exe = fs
    .readdirSync(folder, { recursive: true })
    .find((file) => path.basename(file) === 'NODRA.exe');
  for (const part of PARTS)
    assert.deepEqual(
      fs.readFileSync(path.join(folder, path.dirname(exe), part)),
      fs.readFileSync(path.join('windows/build', part))
    );
  console.log('OK el instalador lleva los archivos recién hechos');
  // Si se lanza oculto, la pantalla del instalador también nace oculta.
  powershell(['-File', 'tests/windows/installer.ps1'], false);
  return path.join(folder, exe);
}
const HOME = 'https://nodra.invalid/index.html';
const exe = process.argv.includes('--exe') ? path.resolve('windows/build/NODRA.exe') : extract();

const launch = (args) =>
  spawn(exe, args, {
    cwd: path.dirname(exe),
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
        '--remote-debugging-port=0 --remote-debugging-address=127.0.0.1',
    },
  });
/** Abre NODRA otra vez, como un doble clic con el programa ya abierto. */
const again = (...args) =>
  new Promise((resolve, reject) => {
    const other = launch(args);
    const timer = setTimeout(() => {
      other.kill();
      reject(new Error('La segunda copia no se ha cerrado.'));
    }, 15000);
    other.on('exit', (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });

/** Abre el programa, hace la prueba y lo cierra como una persona: con la X. */
async function run(name, check, args = []) {
  const started = Date.now();
  const child = launch(args);
  const ended = new Promise((resolve) => child.on('exit', resolve));
  const errors = [];
  let browser;
  let page;
  /** Se conecta a la página del editor y espera a que esté lista. */
  async function reach() {
    browser = await connect(child);
    const context = browser.contexts()[0];
    // Con una web conectada hay dos páginas, y no siempre en el mismo orden.
    const editor = () => context.pages().find((page) => page.url() === HOME);
    for (let i = 0; i < 50 && !editor(); i++) await delay(100);
    page = editor();
    assert.ok(page, 'El editor no se ha abierto');
    page.setDefaultTimeout(8000);
    watchErrors(page, errors);
    await page.locator('[data-save-state]').waitFor();
    return { ...helpers(page), page, context };
  }
  /** Mata un proceso del navegador que lleva dentro esta copia de NODRA: la página, la web o el motor. */
  async function crash(what) {
    powershell([
      '-Command',
      `$all = Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'"
      $engine = $all | Where-Object { $_.ParentProcessId -eq ${child.pid} }
      $page, $web = $all | Where-Object { $_.ParentProcessId -eq $engine.ProcessId -and $_.CommandLine -match 'type=renderer' } | Sort-Object CreationDate
      Stop-Process -Force -Id $${what}.ProcessId`,
    ]);
    if (what !== 'web') await browser.close().catch(() => {});
  }
  try {
    const app = await reach();
    const close = () =>
      powershell(['-Command', `[void](Get-Process -Id ${child.pid}).CloseMainWindow()`]);
    /** El ratón y el teclado de verdad se mezclarían con los de la prueba. */
    const realInput = (on) =>
      powershell([
        '-Command',
        `$w = Add-Type -PassThru -Name W -MemberDefinition '[DllImport("user32.dll")] public static extern bool EnableWindow(IntPtr h, bool on);'; [void]$w::EnableWindow((Get-Process -Id ${child.pid}).MainWindowHandle, [bool]${Number(on)})`,
      ]);
    const finish = await check({
      ...app,
      errors,
      reach,
      crash,
      close,
      realInput,
      /** Acepta un aviso de Windows de NODRA. */
      accept: () =>
        powershell(['-File', 'tests/windows/dialogs.ps1', '-Process', String(child.pid)]),
      /** Responde a una ventana de Windows abierta por NODRA. */
      dialog: (title, file) =>
        powershell([
          '-File',
          'tests/windows/dialogs.ps1',
          '-Process',
          String(child.pid),
          '-Title',
          title,
          '-Path',
          file,
        ]),
    });
    if (!finish) close();
    const code = await Promise.race([ended, delay(9000, 'sigue abierto')]);
    assert.equal(code, 0, 'El programa no se ha cerrado bien');
    assert.deepEqual(errors, []);
    console.log(`OK ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  } catch (error) {
    await page?.screenshot({ path: path.join(results, 'windows-fallo.png') }).catch(() => {});
    console.error(`MAL ${name}`);
    throw error;
  } finally {
    await browser?.close().catch(() => {});
    if (child.exitCode === null) child.kill();
  }
}
async function connect(child) {
  const file = path.join(profile, 'EBWebView', 'DevToolsActivePort');
  for (let i = 0; i < 120; i++) {
    await delay(150);
    if (child.exitCode !== null) throw Error('NODRA se ha cerrado al empezar.');
    if (!fs.existsSync(file)) continue;
    const [port, address] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
    try {
      return await chromium.connectOverCDP(`ws://127.0.0.1:${port}${address}`, {
        timeout: 1500,
        noDefaults: true,
      });
    } catch {
      /* El archivo puede ser el de la vez anterior: se vuelve a mirar. */
    }
  }
  throw Error('La ventana de NODRA no ha respondido.');
}

const file = path.join(temp, 'Actividad.json');
const read = () => fs.readFileSync(file, 'utf8');
const saveTitle = 'Guardar proyecto NODRA';

(async () => {
  await run('primer uso: ejemplo, captura, lector de textos y archivos', async (app) => {
    const { page, id, key, dialog, saved, dirty, tabs, importImage, close, realInput } = app;
    await page.getByRole('button', { name: 'Ver el ejemplo' }).click();
    await id('canvas-node-frame-dialog').waitFor();
    realInput(false);
    await checkNavigation(page);
    realInput(true);

    await id('mode-tab-captura').click();
    await importImage(fs.readFileSync('ejemplos/actividad.png'), 'Actividad.png');
    // Windows lee los textos y dan nombre a las regiones y a las capas.
    await page.locator('[data-testid^="region-row-"]').filter({ hasText: 'Confirmar' }).waitFor();
    await id('create-layers').click();
    await page.locator('[data-testid^="layer-item-"]').filter({ hasText: 'Confirmar' }).waitFor();
    await page.locator('[data-geometry="input"]').first().click();
    await page.getByText('Sin caja', { exact: true }).click();
    await key('Control+Shift+s');
    dialog(saveTitle, file);
    await saved();
    const before = read();
    await key('ArrowRight');
    await dirty();
    assert.equal(read(), before);
    await key('Control+s');
    await saved();
    assert.equal(fs.readFileSync(file + '.nodra.bak', 'utf8'), before);
    assert.notEqual(read(), before);
    await key('Control+o');
    dialog('Abrir proyecto NODRA', file);
    await page.getByText('Ese archivo ya estaba abierto.').waitFor();
    assert.equal(await tabs(), 2);

    // Lo que otro programa ha cambiado en el archivo no se pisa sin preguntar.
    const theirs = read() + '\n';
    fs.writeFileSync(file, theirs);
    await key('ArrowRight');
    await key('Control+s');
    await id('ask-cancel').click();
    await dirty();
    assert.equal(read(), theirs);
    await key('Control+s');
    await id('ask-replace').click();
    await saved();
    assert.equal(fs.readFileSync(file + '.nodra.bak', 'utf8'), theirs);

    // Cerrar con cambios pregunta, y se puede seguir trabajando.
    const last = read();
    await key('ArrowRight');
    await dirty();
    close();
    await id('ask-cancel').waitFor();
    // Insistir con la X no cambia nada mientras la pregunta está a la vista.
    close();
    await id('ask-cancel').click();
    await dirty();
    close();
    await id('ask-save').click();
    await delay(300);
    assert.notEqual(read(), last);
    return true;
  });

  await run('segunda vez: pestañas, archivo recordado y exportar', async (app) => {
    const { page, id, key, dialog, saved, dirty, tabs } = app;
    await saved();
    // El ejemplo sin tocar no se guarda: solo vuelve el proyecto de la persona.
    assert.equal(await tabs(), 1);
    assert.equal(await id('capture-ink').count(), 5);
    await page.locator('[data-geometry="input"]').first().click();
    assert.equal(await id('inspector-input-fill-color').inputValue(), 'Transparente');
    const before = read();
    await key('ArrowLeft');
    await dirty();
    await key('Control+s');
    await saved();
    assert.notEqual(read(), before);

    await key('Control+e');
    assert.match(
      await page.getByLabel('Cambios respecto a la captura').inputValue(),
      /quita el fondo/
    );
    const target = path.join(temp, 'salida.png');
    await id('export-png').click();
    dialog('Exportar desde NODRA', target);
    for (let i = 0; i < 60 && !fs.existsSync(target); i++) await delay(100);
    assert.equal(fs.readFileSync(target).toString('latin1', 1, 4), 'PNG');
    await key('Escape');
    assert.match(fs.readFileSync(path.join(profile, 'ajustes.json'), 'utf8'), /Actividad\.json/);
  });

  await run('modo Proyecto: carpeta, web en marcha, cambio y guardado', async (app) => {
    const { dialog, home, reach, crash } = app;
    let { page, context, id, key } = app;
    // Uno de los puertos en los que NODRA busca webs en marcha.
    const shop = await createSite(path.join(temp, 'tienda'), 8087);
    await home();
    await id('home-web').click();
    await page.getByRole('button', { name: 'Elegir la carpeta' }).click();
    dialog('Elige la carpeta de tu proyecto web', path.join(temp, 'tienda'));
    await page.getByText('5 archivos con estilos').waitFor();
    const opened = context.waitForEvent('page');
    await page.getByRole('button', { name: 'Tienda de prueba' }).click();
    const web = await opened;
    await page.getByText('Usa la web con normalidad').waitFor();
    const size = () => web.evaluate(() => [innerWidth, innerHeight]);
    const slot = await id('web-slot').boundingBox();
    const near = (a, b) => Math.abs(a - b) <= 2;
    const [width, height] = await size();
    assert.ok(near(width, slot.width) && near(height, slot.height), `${width}×${height}`);
    assert.equal(await web.evaluate(() => document.visibilityState), 'visible');

    await id('web-pick').click();
    await page.getByText('Haz clic en la web sobre').waitFor();
    const button = await web.locator('.btn-primary').boundingBox();
    await web.mouse.move(button.x + 6, button.y + 6);
    await web.mouse.click(button.x + 6, button.y + 6);
    await page.getByText('Lo que cambies a la derecha').waitFor();
    await id('css-background').first().fill('#0f766e');
    await key('Enter');
    await web.waitForFunction(
      () =>
        getComputedStyle(document.querySelector('.btn-primary')).backgroundColor ===
        'rgb(15, 118, 110)'
    );
    await page.getByTitle('Móvil, 390 px').click();
    await web.waitForFunction(() => innerWidth === 390);
    await key('Control+s');
    await page.getByText('Guardado en botones.css').waitFor();
    assert.equal(
      shop.read('botones.css'),
      BOTONES.replace('background: var(--accent)', 'background: #0f766e')
    );
    const copies = fs.readdirSync(path.join(profile, 'Copias'), { recursive: true });
    assert.ok(copies.some((name) => name.endsWith('botones.css')));

    // Si la web se cae, NODRA sigue: avisa y, al volver a cargarla, los cambios siguen ahí.
    await id('css-background').first().fill('#7c3aed');
    await key('Enter');
    await page.getByText('Sin guardar', { exact: true }).waitFor();
    await crash('web');
    await page.getByText('La web se ha cerrado por un fallo').first().waitFor();
    await page.getByRole('button', { name: 'Probar otra vez' }).click();
    // Para la herramienta de pruebas, una página caída lo está para siempre: se conecta de nuevo.
    ({ page, context, id, key } = await reach());
    await page.getByText('Usa la web con normalidad').waitFor();
    await context
      .pages()
      .find((other) => other !== page)
      .waitForFunction(
        () =>
          getComputedStyle(document.querySelector('.btn-primary')).backgroundColor ===
          'rgb(124, 58, 237)'
      );
    assert.match(shop.read('botones.css'), /background: #0f766e/);
    await key('Control+s');
    await page.getByText('Guardado', { exact: true }).waitFor();
    assert.match(shop.read('botones.css'), /background: #7c3aed/);

    // La carpeta también se puede ver sin servidor, y al cerrarla se libera la vista.
    fs.writeFileSync(path.join(temp, 'tienda', '.env'), 'CLAVE=secreta');
    await page.getByRole('button', { name: 'Cerrar tienda' }).click();
    await page.getByRole('button', { name: 'Elegir la carpeta' }).click();
    dialog('Elige la carpeta de tu proyecto web', path.join(temp, 'tienda'));
    const folderView = context.waitForEvent('page');
    await id('web-open-index').click();
    const local = await folderView;
    await page.getByText('Usa la web con normalidad').waitFor();
    assert.equal(await local.title(), 'Tienda de prueba');
    assert.equal(
      await local.locator('.btn-primary').evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgb(124, 58, 237)'
    );
    const status = (address) =>
      local.evaluate((url) => fetch(url).then((reply) => reply.status), address);
    assert.deepEqual(
      [await status('/css/base.css'), await status('/.env'), await status('/no-existe.js')],
      [200, 404, 404]
    );
    // Otra página de la carpeta, escrita en la barra de direcciones.
    fs.writeFileSync(path.join(temp, 'tienda', 'contacto.html'), '<title>Contacto</title>Hola');
    const bar = page.getByLabel('Dirección de la web');
    await bar.fill((await bar.inputValue()).replace('index', 'contacto'));
    await key('Enter');
    await local.waitForFunction(() => document.title === 'Contacto');

    // De un componente solo se escriben sus estilos; la marca y los finales de línea se quedan.
    const ask = (action, data) =>
      page.evaluate(
        (message) =>
          new Promise((done) => {
            const listen = ({ data: reply }) => {
              if (reply.request !== 'prueba') return;
              window.chrome.webview.removeEventListener('message', listen);
              done(reply);
            };
            window.chrome.webview.addEventListener('message', listen);
            window.chrome.webview.postMessage({ ...message, request: 'prueba' });
          }),
        { ...data, action }
      );
    const { folder } = JSON.parse(await page.evaluate(() => localStorage.getItem('nodra-web')));
    const component = path.join(temp, 'tienda', 'src', 'Pie.vue');
    const bytes = (text) => Buffer.from('\uFEFF' + text);
    fs.writeFileSync(component, bytes(PIE));
    const place = { folder, path: 'src/Pie.vue' };
    assert.equal((await ask('folder-read', place)).text, PIE);
    const teal = PIE.replace('#333333', '#0f766e');
    await ask('folder-write', { ...place, expected: PIE, text: teal });
    assert.deepEqual(fs.readFileSync(component), bytes(teal));
    const sneaky = teal.replace('<template>', '<template><script></script>');
    const refused = await ask('folder-write', { ...place, expected: teal, text: sneaky });
    assert.match(refused.error, /solo cambia sus estilos/);
    assert.deepEqual(fs.readFileSync(component), bytes(teal));
    await page.getByRole('button', { name: 'Cerrar tienda' }).click();

    // Un servidor de desarrollo con https y certificado propio se abre igual.
    const secure = await secureSite();
    const secureView = context.waitForEvent('page');
    await page.getByLabel('Otra dirección de este equipo').fill(secure);
    await key('Enter');
    await (await secureView).waitForFunction(() => document.title === 'Web segura');
  });

  const input = '[data-geometry="input"]';
  const left = (page) =>
    page
      .locator(input)
      .first()
      .evaluate((el) => el.style.left);
  let moved;
  await run('si se cae la página, vuelve sola con los cambios', async (app) => {
    await app.page.locator(input).first().click();
    await app.key('ArrowRight');
    await app.dirty();
    moved = await left(app.page);
    // El borrador se guarda al momento de dejar de trabajar.
    await delay(1500);
    await app.crash('page');
    await delay(1000);
    const again = await app.reach();
    await again.dirty();
    assert.equal(await left(again.page), moved);

    // Si se cae el motor entero no hay dónde volver a abrirla: avisa y se cierra.
    await app.crash('engine');
    app.accept();
    return true;
  });
  await run(
    'y si se cae el motor, están al abrirla otra vez',
    async ({ page, dirty, close, id }) => {
      await dirty();
      assert.equal(await left(page), moved);
      close();
      await id('ask-save').click();
      return true;
    }
  );
  // Doble clic en un proyecto: Windows abre NODRA con la ruta, esté cerrado o abierto.
  const named = (name) => {
    const project = path.join(temp, name + '.nodra');
    fs.writeFileSync(project, JSON.stringify({ ...JSON.parse(read()), name }));
    return project;
  };
  const cold = named('Diseño con doble clic');
  const warm = named('Segundo diseño');
  await run(
    'doble clic en un .nodra, con el programa cerrado y abierto',
    async ({ page, key, tabs, saved, dirty, dialog }) => {
      const shown = (name) => page.waitForFunction((name) => document.title.includes(name), name);
      await shown('Diseño con doble clic');
      assert.equal(await tabs(), 2);
      await page.evaluate(() => {
        window.fromWindows = [];
        window.chrome.webview.addEventListener('message', ({ data }) =>
          window.fromWindows.push(JSON.stringify(data))
        );
      });
      assert.equal(await again(warm), 0);
      await shown('Segundo diseño');
      assert.equal(await tabs(), 3);
      // Abrirlo otra vez solo lo enseña.
      assert.equal(await again(cold), 0);
      await shown('Diseño con doble clic');
      await page.getByText('Ese archivo ya estaba abierto.').waitFor();
      assert.equal(await tabs(), 3);
      // Lo que no es un proyecto que exista no llega a la página.
      await again(path.join(temp, 'no-existe.nodra'), path.join(temp, 'salida.png'));
      await delay(500);
      assert.equal(await tabs(), 3);
      // La página recibe el contenido y una ficha, nunca la ruta.
      const known = await page.evaluate(
        () => window.fromWindows.join() + JSON.stringify(localStorage)
      );
      assert.ok(!known.includes(path.basename(temp)), 'La página ha recibido una ruta');

      // Guardar escribe en el mismo archivo, sin preguntar dónde.
      const before = fs.readFileSync(cold, 'utf8');
      await page.locator('[data-geometry="input"]').first().click();
      await key('ArrowRight');
      await dirty();
      await key('Control+s');
      await saved();
      assert.notEqual(fs.readFileSync(cold, 'utf8'), before);
      // Y «Guardar como» propone la terminación .nodra.
      await key('Control+Shift+s');
      dialog(saveTitle, path.join(temp, 'Copia'));
      await saved();
      assert.ok(fs.existsSync(path.join(temp, 'Copia.nodra')));
    },
    [cold]
  );
  await run('registro de fallos: sin rutas ni nombres, y datos para pedir ayuda', async (app) => {
    const { page, errors } = app;
    // Un fallo a propósito, con lo que no debe salir nunca: un nombre y una ruta.
    await page.evaluate(() =>
      setTimeout(() => {
        throw new Error(
          "no se pudo abrir 'Presupuesto secreto' en C:\\Users\\Persona Privada\\Clientes\\a.nodra"
        );
      })
    );
    await delay(500);
    errors.length = 0;
    await page.evaluate(() => {
      navigator.clipboard.writeText = async (text) => (window.copied = text);
    });
    await page.getByRole('button', { name: 'Ayuda', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Copiar datos para pedir ayuda' }).click();
    await page.getByText('Copiado. Ya puedes pegarlo').waitFor();
    const report = await page.evaluate(() => window.copied);
    assert.match(
      report,
      /^NODRA \d+\.\d+\.\d+\r?\nWindows 1[01] \(compilación \d+, 64 bits\)\r?\nWebView2 \d+\./
    );
    assert.match(report, /\[editor\] Error: no se pudo abrir … en \(ruta\)/);
    // Las caídas de las pruebas anteriores también quedaron apuntadas.
    assert.match(report, /\[vista\] RenderProcessExited/);
    const log = fs.readFileSync(path.join(profile, 'registro.txt'), 'utf8');
    for (const secret of [
      'Presupuesto',
      'Persona',
      'Clientes',
      path.basename(temp),
      os.userInfo().username,
    ]) {
      assert.ok(!report.includes(secret), 'En los datos para pedir ayuda sale ' + secret);
      assert.ok(!log.includes(secret), 'En el registro sale ' + secret);
    }
  });
  // Si algo falla, la carpeta se queda para poder mirarla.
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
