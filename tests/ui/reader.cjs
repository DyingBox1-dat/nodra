// Textos leídos en una captura: ayudan a entenderla sin cambiar sus píxeles.
const { appUrl, root, test } = require('./_app.cjs');
const { connectWindows } = require('./_windows.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

/** Lo que devuelve el lector de Windows: líneas con sus palabras y el sitio de cada una. */
const line = (x, y, height, ...words) => {
  let left = x;
  const found = words.map(([text, width]) => {
    const word = { text, x: left, y, width, height };
    left += width + 5;
    return word;
  });
  return { text: words.map(([text]) => text).join(' '), words: found };
};
const LINES = [
  line(40, 25, 15, ['Actividad', 84], ['reciente', 80]),
  line(
    57,
    86,
    14,
    ['Enviar', 44],
    ['el', 12],
    ['contrato', 58],
    ['de', 17],
    ['mantenimiento', 101]
  ),
  line(55, 154, 13, ['Pendiente', 71]),
  line(475, 154, 13, ['Confirmar', 70]),
  line(55, 222, 14, ['Descripción', 82], ['del', 21], ['contrato', 58]),
];

test(
  async ({ page, id, key, importImage, exportJson }) => {
    const sent = [];
    await connectWindows(page, {
      'read-text': ({ image }) => {
        sent.push(image);
        // Como hace Windows a veces, la primera vez se salta el texto de un botón.
        const skipped = (text) => text === 'Confirmar';
        if (sent.length === 1) return { lines: LINES.filter(({ text }) => !skipped(text)) };
        // La segunda solo van los botones sin texto, recortados y juntos.
        return { lines: [line(36, 32, 13, ['Confirmar', 70])] };
      },
    });
    await page.goto(appUrl);
    await id('mode-tab-captura').click();
    await importImage(fs.readFileSync(path.join(root, 'ejemplos/actividad.png')));

    /* ---- La revisión enseña lo leído ---- */
    const rows = page.locator('[data-testid^="region-row-"]');
    await rows.filter({ hasText: 'Confirmar' }).waitFor();
    assert.match(sent[0], /^data:image\/png/);
    // A lo que se quedó sin texto se le pide otra vez, todo junto y en una sola llamada.
    assert.equal(sent.length, 2);
    for (const { text } of LINES) assert.equal(await rows.filter({ hasText: text }).count(), 1);
    // Con otros límites se lee otra cosa.
    await rows.filter({ hasText: 'Descripción del contrato' }).click();
    const width = await id('region-width').inputValue();
    const suggestion = id('region-use-text');
    for (const [size, text] of [
      ['95', 'Descripción'],
      [width, 'Descripción del contrato'],
    ]) {
      await id('region-width').fill(size);
      await key('Enter');
      assert.equal(await suggestion.innerText(), 'Usar lo leído: ' + text);
    }
    // No sustituye a los píxeles hasta que se pide.
    await rows.filter({ hasText: 'Pendiente' }).click();
    assert.equal(await id('region-text').inputValue(), '');
    await id('region-use-text').click();
    assert.equal(await id('region-text').inputValue(), 'Pendiente');
    await id('create-layers').click();
    await page.getByText('Captura separada en capas').waitFor();

    /* ---- Las capas llevan su nombre y conservan las letras de la captura ---- */
    const layers = page.locator('[data-testid^="layer-item-"]');
    const button = layers.filter({ hasText: 'Botón: Confirmar' });
    await button.click();
    assert.equal(await id('capture-ink').count(), 4);
    assert.equal(await id('inspector-content').inputValue(), '');

    /* ---- Doble clic: se escribe a partir de lo leído ---- */
    const onCanvas = page.locator('[data-geometry="button"]').first();
    await onCanvas.dblclick();
    const editor = page.locator('.layer-editor');
    assert.equal(await editor.inputValue(), 'Confirmar');
    await key('Enter');
    assert.equal(
      await id('capture-ink').count(),
      4,
      'aceptar sin cambiar nada no toca los píxeles'
    );
    await onCanvas.dblclick();
    await editor.fill('Aceptar');
    await key('Enter');
    assert.equal(await id('capture-ink').count(), 3);
    assert.equal(await id('inspector-content').inputValue(), 'Aceptar');
    await key('Control+z');

    /* ---- Convertir en texto editable ---- */
    await id('use-recognized').click();
    assert.equal(await id('inspector-content').inputValue(), 'Confirmar');
    assert.equal(await id('capture-ink').count(), 3);

    /* ---- Se guarda con el proyecto ---- */
    const { nodes } = await exportJson();
    const all = nodes.flatMap(function flat(node) {
      return [node, ...(node.children ?? []).flatMap(flat)];
    });
    const read = all.map((node) => node.content?.recognized).filter(Boolean);
    assert.deepEqual(
      read.sort(),
      LINES.map(({ text }) => text)
        .filter((text) => text !== 'Pendiente')
        .sort()
    );
    console.log('OK textos leídos en la revisión, en las capas, al escribir y en el proyecto');
  },
  { open: false }
);
