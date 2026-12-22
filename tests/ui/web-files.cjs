// Modo Proyecto cuando otro programa toca los mismos archivos: nada se pisa ni se pierde.
const { test } = require('./_app.cjs');
const { AVISO, BASE, BOTONES } = require('./_site.cjs');
const { connectWeb } = require('./_web.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test(
  async ({ browser, page, id, key }) => {
    const { url, file, read, field, write, style, until, choose, chosen, comeBack, ...site } =
      await connectWeb({ browser, page, id });
    const save = async (names) => {
      await key('Control+s');
      await page.getByText(`Guardado en ${names}`).last().waitFor();
    };
    const pending = () => page.evaluate(() => localStorage.getItem('nodra-web-cambios'));

    /* ---- Lo guardado no vuelve a pisar lo que escriba otro programa ---- */
    await choose('.btn-primary');
    await write('color', 'blue');
    await save('botones.css');
    await until(pending, '{}');
    const black = BOTONES.replace('color: white', 'color: black');
    fs.writeFileSync(file('botones.css'), black);
    await comeBack();
    await until(() => field('color').inputValue(), 'black');
    await write('padding-top', '20px');
    await save('botones.css');
    assert.match(read('botones.css'), /color: black;\s+padding-top: 20px/);
    // Deshacer tampoco trae de vuelta el azul, y el panel enseña que falta escribirlo.
    await key('Control+z');
    const panel = page.getByRole('complementary', { name: 'Cambios de la web' });
    await panel.getByText('padding-top: 20px').waitFor();
    assert.equal(await panel.getByText('Sin guardar').count(), 1);
    await save('botones.css');
    assert.equal(read('botones.css').replace(/\s/g, ''), black.replace(/\s/g, ''));

    /* ---- Una regla que desaparece deja su cambio aparte ---- */
    await write('background', '#112233');
    const renamed = read('botones.css').replace('.btn-primary', '.btn-principal');
    fs.writeFileSync(file('botones.css'), renamed);
    await comeBack();
    await panel.getByText('Se han quedado sin sitio').waitFor();
    await panel.getByText('background: #112233').waitFor();
    // Al volver la regla, vuelve el cambio.
    fs.writeFileSync(file('botones.css'), black);
    await comeBack();
    await panel.getByText('Se han quedado sin sitio').waitFor({ state: 'detached' });
    await until(() => style('.btn-primary', 'backgroundColor'), 'rgb(17, 34, 51)');

    /* ---- Un CSS Module se escribe con el nombre de su archivo ---- */
    await choose('p');
    assert.equal(await chosen(), '.aviso');
    await write('margin-top', '5px');
    await until(() => style('p', 'marginTop'), '5px');

    /* ---- Un archivo que falta no impide guardar los demás ---- */
    fs.renameSync(file('botones.css'), file('botones.txt'));
    await key('Control+s');
    await page
      .getByText('Guardado en aviso.module.css. botones.css: El archivo ya no está en su sitio.')
      .waitFor();
    assert.equal(read('aviso.module.css'), AVISO.replace('margin: 20px 0', 'margin: 5px 0 20px'));
    fs.renameSync(file('botones.txt'), file('botones.css'));
    await save('botones.css');
    assert.equal(read('botones.css'), black.replace('var(--accent)', '#112233'));
    assert.equal(read('base.css'), BASE);

    /* ---- Un valor a medias no llega al archivo ---- */
    await choose('.btn-primary');
    await field('color').fill('rgb(0 0 0 / 50%');
    assert.equal(await field('color').getAttribute('aria-invalid'), 'true');
    await field('color').press('Enter');
    assert.equal(await field('color').inputValue(), 'black');

    /* ---- Elegir otra cosa mientras se relee lo anterior ---- */
    let release;
    const late = new Promise((resolve) => (release = resolve));
    let reading = false;
    site.delay((method) => {
      if (reading || method !== 'CSS.getMatchedStylesForNode') return;
      reading = true;
      return late;
    });
    await write('padding-top', '9px');
    await until(() => reading, true);
    await choose('p');
    assert.equal(await chosen(), '.aviso');
    release();
    await page.waitForTimeout(300);
    assert.equal(await chosen(), '.aviso', 'la respuesta que llega tarde no vuelve al anterior');

    /* ---- Una carpeta sin servidor: otra página se le pide a la carpeta, no a la red ---- */
    const bar = page.getByLabel('Dirección de la web');
    for (const [typed, asked] of [
      ['https://proyecto.nodra.example/contacto.html', 'ficha/contacto.html'],
      [url, url],
    ]) {
      await bar.fill(typed);
      await bar.press('Enter');
      await until(() => site.opened.at(-1), asked);
    }
    console.log(
      'OK archivos que cambian en otro programa, reglas que se van y vuelven, CSS Modules y direcciones'
    );
  },
  { open: false }
);
