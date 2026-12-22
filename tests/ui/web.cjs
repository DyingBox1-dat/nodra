// Modo Proyecto con una web de verdad: elegir, cambiar, guardar en los archivos y encargar.
const { test } = require('./_app.cjs');
const { BASE, BOTONES } = require('./_site.cjs');
const { connectWeb } = require('./_web.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test(
  async ({ browser, page, context, id, key, errors }) => {
    const { url, file, read, site, placed, loaded, field, write, style, until, choose, chosen } =
      await connectWeb({ browser, page, id });
    assert.equal(placed.at(-1).visible, true);
    assert.ok(placed.at(-1).width > 400);

    /* ---- Elegir y probar un cambio ---- */
    await choose('.btn-primary');
    assert.equal(await page.locator('.panel-heading b').innerText(), 'button.btn.btn-primary');
    assert.equal(await chosen(), '.btn-primary');
    await page.getByText('css/botones.css:7', { exact: true }).waitFor();
    await write('background', '#112233');
    await until(() => style('.btn-primary', 'backgroundColor'), 'rgb(17, 34, 51)');
    assert.equal(read('botones.css'), BOTONES);
    await key('Control+z');
    await until(() => style('.btn-primary', 'backgroundColor'), 'rgb(124, 58, 237)');
    await key('Control+Shift+z');
    await until(() => style('.btn-primary', 'backgroundColor'), 'rgb(17, 34, 51)');

    // Un valor que el navegador no entiende no cambia nada.
    await field('color').fill('rojo');
    assert.equal(await field('color').getAttribute('aria-invalid'), 'true');
    await field('color').press('Enter');
    assert.equal(await field('color').inputValue(), 'white');

    // La regla compartida avisa de a cuántos afecta, y los lados se cambian por separado.
    await page.locator('.targets button', { hasText: 'css/botones.css:2' }).click();
    await page.getByText('Cambia 2 elementos').waitFor();
    await write('padding-left', '24px');
    await until(() => style('.btn:not(.btn-primary)', 'paddingLeft'), '24px');
    await field('border-radius').focus();
    await field('border-radius').press('Shift+ArrowUp');
    await until(() => style('.btn', 'borderTopLeftRadius'), '16px');

    /* ---- Guardar en los archivos ---- */
    await page.getByRole('button', { name: 'Ver las líneas que cambian' }).click();
    assert.deepEqual(
      (await page.locator('.diff [data-kind]').allInnerTexts()).map((line) =>
        line.replace(/^\s*\d+\s*/, '')
      ),
      [
        '-   border-radius: 6px;',
        '-   padding: 8px 16px;',
        '+   border-radius: 16px;',
        '+   padding: 8px 16px 8px 24px;',
        '-   background: var(--accent);',
        '+   background: #112233;',
      ]
    );
    assert.equal(placed.at(-1).visible, false);
    await key('Escape');
    await until(() => placed.at(-1).visible, true);
    // Mientras tanto alguien cambia otra línea del mismo archivo.
    fs.writeFileSync(file('botones.css'), BOTONES.replace('opacity: 0.8', 'opacity: 0.7'));
    await key('Control+s');
    await page.getByText('Guardado en botones.css').waitFor();
    const saved = BOTONES.replace('opacity: 0.8', 'opacity: 0.7')
      .replace('border-radius: 6px', 'border-radius: 16px')
      .replace('padding: 8px 16px', 'padding: 8px 16px 8px 24px')
      .replace('background: var(--accent)', 'background: #112233');
    assert.equal(read('botones.css'), saved);
    await until(() => id('web-save').isDisabled(), true);
    // Deshacer después de guardar vuelve a dejar el archivo como estaba.
    await key('Control+z');
    await key('Control+s');
    await until(
      () => read('botones.css'),
      saved.replace('border-radius: 16px', 'border-radius: 6px')
    );
    await key('Control+Shift+z');
    await key('Control+s');
    await until(() => read('botones.css'), saved);

    /* ---- Variables, estados y condiciones ---- */
    await page.getByTitle('Elegir div.acciones').click();
    await write('--hueco', '30px');
    await until(() => style('.acciones', 'columnGap'), '30px');
    await choose('.btn-primary');
    await page.getByRole('button', { name: 'Encima', exact: true }).click();
    await page.locator('.targets button', { hasText: '.btn:hover' }).click();
    await write('opacity', '0.5');
    await until(() => style('.btn-primary', 'opacity'), '0.5');
    await page.getByRole('button', { name: 'Normal', exact: true }).click();
    await until(() => style('.btn-primary', 'opacity'), '1');

    // Al recargar la web, lo que no está guardado se vuelve a poner.
    await site.reload();
    await loaded();
    await until(() => style('.acciones', 'columnGap'), '30px');
    // Y se puede seguir cambiando la página nueva.
    await choose('.btn-primary');
    await page.getByTitle('Elegir div.acciones').click();
    await write('gap', '3px');
    await until(() => style('.acciones', 'columnGap'), '3px');
    await key('Control+z');
    await until(() => style('.acciones', 'columnGap'), '30px');

    /* ---- Solo un elemento: al encargo ---- */
    await choose('.titulo');
    await page.getByText('Hay otra regla que no está').waitFor();
    assert.equal(await chosen(), 'Solo este elemento');
    await write('letter-spacing', '4px');
    await until(() => style('.titulo', 'letterSpacing'), '4px');
    await page.getByText('Nota para el encargo').click();
    await page.getByLabel('Nota sobre este elemento').fill('Que se quede fijo arriba al bajar.');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await id('web-brief').click();
    await page.getByText('Encargo copiado').waitFor();
    const brief = await page.evaluate(() => navigator.clipboard.readText());
    for (const part of [
      '# Cambios en tienda',
      'h1.titulo.suelto «Alta de clientes»',
      '<h1 class="titulo suelto">',
      '`letter-spacing: 4px`',
      'Que se quede fijo arriba',
      '`--hueco`: 12px → 30px',
    ])
      assert.ok(brief.includes(part), part + ' no está en:\n' + brief);

    /* ---- Otra página de la misma web: lo pedido en la primera no le afecta ---- */
    await site.goto(url + 'otra');
    await loaded(url + 'otra');
    await until(() => style('.acciones', 'columnGap'), '30px');
    assert.equal(await style('.titulo', 'letterSpacing'), '1px');
    await site.goto(url);
    await loaded();
    await until(() => style('.titulo', 'letterSpacing'), '4px');

    /* ---- Capturar la web ---- */
    await page.getByRole('button', { name: 'Capturar lo que se ve' }).click();
    await id('create-layers').waitFor();
    await key('Escape');

    /* ---- Cerrar NODRA y volver ---- */
    await page.reload();
    await id('home-web').click();
    await page.getByRole('button', { name: 'Seguir con «tienda»' }).click();
    await page.getByText('Se han recuperado 3 cambios').waitFor();
    await until(() => style('.acciones', 'columnGap'), '30px');
    await until(() => style('.titulo', 'letterSpacing'), '4px');
    await page.getByRole('button', { name: 'Cerrar tienda' }).click();
    await id('ask-save').click();
    await page.getByRole('heading', { name: 'Conecta tu web' }).waitFor();
    assert.equal(read('base.css'), BASE.replace('12px', '30px'));
    assert.equal(read('botones.css'), saved.replace('opacity: 0.7', 'opacity: 0.5'));
    assert.deepEqual(errors, []);
    console.log(
      'OK conectar una web, cambiar estilos, guardarlos en sus archivos y preparar el encargo'
    );
  },
  { open: false }
);
