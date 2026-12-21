// Launch only the administrative image extracted from our MSI. No product registration.
const { chromium } = require('playwright');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { checkNavigation } = require('./navigation.cjs');

fs.mkdirSync('test-results', { recursive: true });
const temp = fs.mkdtempSync(path.resolve('test-results/win-'));
const profile = path.join(temp, 'profile');
const msi = path.resolve('release/NODRA-v2.8-Windows-x64.msi');
const folder = path.join(temp, 'image');
execFileSync(
  'msiexec.exe',
  [
    '/a',
    '"' + msi + '"',
    '/qn',
    '/norestart',
    'TARGETDIR="' + folder + '"',
    '/L*v',
    '"' + path.join(temp, 'extract.log') + '"',
  ],
  { windowsHide: true, windowsVerbatimArguments: true, timeout: 15000 }
);
const files = fs.readdirSync(folder, { recursive: true });
const exe = path.join(
  folder,
  files.find((f) => path.basename(f) === 'NODRA.exe')
);
for (const f of [
  'NODRA.exe',
  'WebView2Loader.dll',
  'Microsoft.Web.WebView2.WinForms.dll',
  'Microsoft.Web.WebView2.Core.dll',
  'Licencias.txt',
]) {
  assert.deepEqual(
    fs.readFileSync(path.join(path.dirname(exe), f)),
    fs.readFileSync(path.join('windows/build', f))
  );
}
console.log('OK MSI extraído y comprobado', temp);

async function run(check) {
  const child = spawn(exe, [], {
    cwd: path.dirname(exe),
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
        '--remote-debugging-port=0 --remote-debugging-address=127.0.0.1',
    },
  });
  const errors = [];
  let browser;
  try {
    for (let i = 0; i < 120 && !browser; i++) {
      await delay(150);
      if (child.exitCode !== null)
        throw Error('NODRA se cerró al iniciar. Cierra otras instancias antes de probar.');
      const file = path.join(profile, 'EBWebView', 'DevToolsActivePort');
      if (!fs.existsSync(file)) continue;
      const [port, endpoint] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
      if (!port || !endpoint) continue;
      try {
        browser = await chromium.connectOverCDP('ws://127.0.0.1:' + port + endpoint, {
          timeout: 1500,
          noDefaults: true,
        });
      } catch {}
    }
    assert.ok(browser, 'WebView2 no se ha iniciado');
    const ctx = browser.contexts()[0];
    const page = ctx.pages()[0] || (await ctx.waitForEvent('page', { timeout: 5000 }));
    page.setDefaultTimeout(7500);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 200));
    });
    await page.locator('[data-save-state="saved"]').waitFor();
    assert.equal(page.url(), 'https://nodra.invalid/index.html');
    assert.match(await page.title(), /NODRA/);
    await check(page, child.pid);
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error(error.message);
    throw error;
  } finally {
    if (browser) await browser.close();
    if (child.exitCode === null) {
      execFileSync(
        'powershell.exe',
        ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', '(Get-Process -Id ' + child.pid + ').CloseMainWindow()'],
        { windowsHide: true }
      );
      for (let i = 0; i < 75 && child.exitCode === null; i++) await delay(100);
      if (child.exitCode === null) {
        child.kill();
        throw Error('NODRA no confirmó el cierre');
      }
      assert.equal(child.exitCode, 0);
    }
  }
}

(async () => {
  await run(async (p, pid) => {
    const saveDialog = async (name) => {
      await p.keyboard.press('Control+Shift+s');
      const target = path.join(temp, name);
      execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          'tests/windows-ui.ps1',
          '-EditorProcess',
          String(pid),
          '-Destination',
          target,
          '-Manual',
        ],
        { windowsHide: true, stdio: 'inherit', timeout: 20000 }
      );
      await p.locator('[data-active-state="saved"]').waitFor();
      return target;
    };
    await p.getByTestId('canvas-element-task-dialog').waitFor();
    await checkNavigation(p);
    await p.getByTestId('layer-item-el-header-title').click();
    await p.keyboard.press('Control+j');
    const copy = p.locator('[data-layer^="el-header-title-copy-"]');
    await copy.waitFor();
    await p.keyboard.press('Control+d');
    assert.equal(await p.locator('[role="treeitem"][aria-selected="true"]').count(), 0);
    await p.keyboard.press('Control+z');
    await copy.waitFor({ state: 'hidden' });
    console.log('OK atajos Ctrl+J y Ctrl+D en Windows');
    await p.getByTestId('mode-tab-captura').click();
    await p
      .locator('input[accept="image/*"]')
      .first()
      .setInputFiles(path.resolve('ejemplos/actividad.png'));
    await p.getByTestId('capture-stage').waitFor();
    await p.getByTestId('create-layers').click();
    await p.locator('[data-geometry="input"]').first().click();
    await p.getByText('Sin caja', { exact: true }).click();
    assert.equal(await p.getByTestId('inspector-input-fill-color').inputValue(), 'transparent');
    const file = await saveDialog('manual.json');
    const before = fs.readFileSync(file, 'utf8');
    await p.keyboard.press('ArrowRight');
    await p.locator('[data-active-state="dirty"]').waitFor();
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    await p.keyboard.press('Control+s');
    await p.locator('[data-active-state="saved"]').waitFor();
    assert.equal(fs.readFileSync(file + '.nodra.bak', 'utf8'), before);
    assert.notEqual(fs.readFileSync(file, 'utf8'), before);
    await p.evaluate(() => {
      window.confirm = () => true;
    });
    await p.getByTitle('Cerrar pestaña').first().click();
    await p.locator('[data-save-state="saved"]').waitFor();
    await p.keyboard.press('Control+o');
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        'tests/windows-ui.ps1',
        '-EditorProcess',
        String(pid),
        '-Destination',
        file,
        '-OpenProject',
      ],
      { windowsHide: true, stdio: 'inherit', timeout: 20000 }
    );
    await p.getByTitle('Cerrar pestaña').nth(1).waitFor();
    await p.getByTitle('Cerrar pestaña').last().click();
    console.log('OK detección, Guardar como, Ctrl+S, Ctrl+O y respaldo del proyecto anterior');
  });
  await run(async (p, pid) => {
    await p.getByTestId('capture-ink').first().waitFor();
    assert.equal(await p.getByTestId('capture-ink').count(), 5);
    assert.equal(await p.getByTestId('inspector-input-fill-color').inputValue(), 'transparent');
    await p.getByRole('button', { name: 'Exportar', exact: true }).click();
    assert.match(
      await p.getByLabel('Cambios respecto a la captura').inputValue(),
      /quita el fondo/
    );
    console.log('OK persistencia en WebView2 y diálogo de exportación');
    const destination = path.join(temp, 'salida.json');
    await p.getByText('Proyecto (.JSON)', { exact: true }).click();
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        'tests/windows-ui.ps1',
        '-EditorProcess',
        String(pid),
        '-Destination',
        destination,
      ],
      { windowsHide: true, stdio: 'inherit', timeout: 20000 }
    );
    for (let i = 0; i < 60 && !fs.existsSync(destination); i++) await delay(100);
    const json = JSON.parse(fs.readFileSync(destination, 'utf8'));
    assert.equal(json.nodes.length, 6);
    console.log('OK Guardar como de Windows y lectura del JSON');
    if (process.argv[2] === '--clock') {
      await p.keyboard.press('Escape');
      await p.getByTestId('mode-tab-captura').click();
      await p
        .locator('input[accept="image/*"]')
        .first()
        .setInputFiles(path.resolve(process.argv[3]));
      await p.getByTestId('capture-stage').waitFor();
      assert.equal(await p.locator('[data-kind="button"]').count(), 2);
      await p.getByTestId('create-layers').click();
      await p.getByTestId('capture-review').waitFor({ state: 'hidden' });
      const button = p.locator('[data-geometry="button"]').first();
      const b = await button.boundingBox();
      await p.keyboard.press('m');
      await p.mouse.move(b.x - 2, b.y - 2);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width + 2, b.y + b.height + 2, { steps: 5 });
      await p.mouse.up();
      await p.keyboard.press('Control+Shift+j');
      await p.locator('[data-geometry="image"]').nth(1).waitFor();
      console.log('OK reloj y extracción en Windows');
    } else if (process.argv[2] === '--colors') {
      await p.keyboard.press('Escape');
      await p.getByTestId('mode-tab-captura').click();
      await p
        .locator('input[accept="image/*"]')
        .first()
        .setInputFiles(path.resolve(process.argv[3]));
      await p.getByTestId('capture-stage').waitFor();
      await p.getByTestId('create-layers').click();
      await p.getByTestId('capture-review').waitFor({ state: 'hidden' });
      const pills = p.locator('[data-geometry="button"]:not([data-sublayer])');
      assert.equal(await pills.count(), 2);
      await p.keyboard.press('w');
      await pills.last().click();
      assert.equal(await p.getByTestId('match-count').innerText(), '2 capas');
      await p.getByLabel('Color hexadecimal').fill('#0D9488');
      await p.getByRole('button', { name: 'Aplicar', exact: true }).click();
      for (const pill of await pills.all()) {
        const color = await pill
          .getByTestId('capture-ink')
          .evaluate((el) => getComputedStyle(el).backgroundColor);
        assert.equal(color, 'rgb(13, 148, 136)');
      }
      console.log('OK botón flotante y cambio conjunto por color en WebView2');
    } else if (process.argv[2]) {
      await p.keyboard.press('Escape');
      await p.getByTestId('mode-tab-captura').click();
      await p
        .locator('input[accept="image/*"]')
        .first()
        .setInputFiles(path.resolve(process.argv[2]));
      await p.getByTestId('capture-stage').waitFor();
      assert.equal(await p.getByTestId('region-0').getAttribute('data-kind'), 'text');
      await p.getByTestId('create-layers').click();
      await p.getByTestId('capture-review').waitFor({ state: 'hidden' });
      const card = p.locator('[data-geometry="frame"]').nth(1);
      await card.click({ position: { x: 12, y: 12 } });
      assert.equal(await p.getByTestId('inspector-input-fill-color').inputValue(), '#16181A');
      assert.equal(await card.locator('[data-sublayer]').count(), 11);
      console.log(
        'OK captura externa en Windows, título y selección de la ficha con sus 11 elementos'
      );
    }
    if (process.argv[2]) {
      await p.evaluate(() => {
        window.confirm = () => true;
      });
      while (await p.getByTitle('Cerrar pestaña').count())
        await p.getByTitle('Cerrar pestaña').last().click();
    }
  });
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
