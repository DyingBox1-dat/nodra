// Modo Proyecto con los estilos escritos dentro de un componente: se cambia solo esa línea.
const { test, results } = require('./_app.cjs');
const { PIE } = require('./_site.cjs');
const { connectWeb } = require('./_web.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test(
  async ({ browser, page, id, key }) => {
    const { pie, field, write, style, until, choose, chosen, comeBack } = await connectWeb({
      browser,
      page,
      id,
    });
    await choose('.pie');
    assert.equal(await chosen(), '.pie');
    await page.getByText('src/Pie.vue:10', { exact: true }).waitFor();

    await write('color', '#0f766e');
    await until(() => style('.pie', 'color'), 'rgb(15, 118, 110)');
    assert.equal(pie(), PIE);
    await key('Control+s');
    await page.getByText('Guardado en Pie.vue').waitFor();
    // El archivo entero queda igual, byte a byte, salvo ese valor.
    const saved = PIE.replace('color: #333333', 'color: #0f766e');
    assert.equal(pie(), saved);

    // Otro programa toca el código del componente: se respeta.
    const edited = saved
      .replace('color: red }', 'color: blue }')
      .replace('padding: 8px', 'padding: 12px');
    fs.writeFileSync(path.join(results, 'web-components/src/Pie.vue'), edited);
    await comeBack();
    await until(() => field('padding-top').inputValue(), '12px');
    await write('margin-top', '4px');
    await key('Control+s');
    await page.getByText('Guardado en Pie.vue').last().waitFor();
    await until(pie, edited.replace('padding: 12px;', 'padding: 12px;\r\n  margin-top: 4px;'));
    console.log('OK estilos dentro de un componente: se cambia solo su línea');
  },
  { open: false }
);
