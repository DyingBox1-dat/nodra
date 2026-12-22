// Alguien que toca todo sin pensar: herramientas, teclas, menús y campos al azar.
// Pase lo que pase, deshacerlo todo tiene que devolver el proyecto a como estaba, rehacerlo
// tiene que llegar al mismo sitio y lo exportado tiene que abrirse igual.
//   npm run test:ui -- random            unas pocas semillas
//   node tests/ui/random.cjs 100 40 90   desde la semilla 100, cuarenta, con 90 pasos cada una
const { test, helpers } = require('./_app.cjs');
const { openWindow } = require('./_storage.cjs');
const assert = require('node:assert/strict');

const [FROM = 1, SEEDS = 3, STEPS = 40] = process.argv.slice(2).map(Number);

/** Números al azar que se pueden repetir con la misma semilla. */
function dice(seed) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    number: (min, max) => Math.round(min + next() * (max - min)),
    pick: (list) => list[Math.floor(next() * list.length)],
  };
}

/** Primer dato distinto entre dos proyectos, sin mirar el orden en que están escritos. */
function difference(a, b, at = '') {
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const found = difference(a[key], b[key], `${at}/${key}`);
      if (found) return found;
    }
    return '';
  }
  return a === b ? '' : `${at}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`.slice(0, 300);
}

function actions(page, { key, drag }, { number, pick }) {
  const point = () => [number(330, 1090), number(130, 800)];
  const holding = async (keys, action) => {
    for (const name of keys) await page.keyboard.down(name);
    await action();
    for (const name of keys) await page.keyboard.up(name);
    return keys;
  };
  const leave = () => page.locator('main').focus();
  return {
    async herramienta() {
      const name = pick([...'vvvrotkpbechzimw']);
      await key(name);
      return name;
    },
    async arrastrar() {
      const [x, y] = point();
      const by = [number(-200, 200), number(-160, 160)];
      const keys = await holding(pick([[], [], [], ['Shift'], ['Alt'], ['Control']]), () =>
        drag(x, y, ...by, { steps: number(2, 8) })
      );
      return [x, y, ...by, ...keys];
    },
    async clic() {
      const [x, y] = point();
      const keys = await holding(pick([[], [], ['Shift'], ['Control']]), () =>
        page.mouse.click(x, y)
      );
      return [x, y, ...keys];
    },
    async capa() {
      const rows = page.locator('[data-testid^="layer-item-"]');
      const count = await rows.count();
      if (!count) return 'ninguna';
      const index = number(0, count - 1);
      const modifiers = pick([[], [], ['Shift'], ['Control']]);
      await rows.nth(index).click({ modifiers, position: { x: 60, y: 12 } });
      return [index, ...modifiers];
    },
    async escribir() {
      const [x, y] = point();
      await page.mouse.dblclick(x, y);
      if (!(await page.locator('.layer-editor').count())) return [x, y];
      const text = pick(['Hola', 'a, b', '<b>&"x"</b>', '  ', 'línea 1']);
      await page.keyboard.type(text);
      await key(pick(['Enter', 'Control+Enter', 'Escape']));
      return [x, y, text];
    },
    async tecla() {
      const name = pick([
        ...['ArrowLeft', 'ArrowDown', 'Shift+ArrowRight', 'PageUp', 'PageDown', 'Escape', 'Enter'],
        ...['Control+j', 'Control+g', 'Control+Shift+g', 'Control+a', 'Control+c', 'Control+v'],
        ...['Delete', 'Control+z', 'Control+Shift+z', 'Control+0', 'Control+2', 'Tab', 'x', 'g'],
        'Control+p',
      ]);
      await key(name);
      // Los paneles escondidos y la vista previa se dejan como estaban.
      if (name === 'Tab' || name === 'Control+p') await key(name);
      return name;
    },
    async campo() {
      const fields = page.locator('.inspector input:not([type=checkbox], [type=range]):visible');
      const count = await fields.count();
      if (!count) return 'ninguno';
      const index = number(0, count - 1);
      const value = pick(['0', '12', '-40', '300', '1e9', 'abc', '#ff0000', '', '50%', '2*30']);
      await fields
        .nth(index)
        .fill(value, { timeout: 1000 })
        .catch(() => {});
      await key(pick(['Enter', 'Escape', 'Tab']));
      await leave();
      return [index, value];
    },
    async panel() {
      const name = pick(['Capas', 'Capas', 'Activos', 'Capturas', 'Diseño', 'Diseño', 'Código']);
      await page.getByRole('tab', { name, exact: true }).click();
      return name;
    },
    async ventana() {
      const name = pick(['Control+e', 'Control+k', 'F1', 'Control+n']);
      await key(name);
      await page.waitForTimeout(30);
      await key('Escape');
      return name;
    },
    async vista() {
      const name = pick(['btn-compare-toggle', 'btn-preview-toggle', 'btn-theme-toggle']);
      for (let i = 0; i < 2; i++) await page.getByTestId(name).click();
      return name;
    },
    async menú() {
      await page.mouse.click(...point(), { button: 'right' });
      await page.waitForTimeout(30);
      const items = page.locator('[role="menuitem"]:visible:not(:disabled)');
      const names = await items.allInnerTexts();
      const index = number(0, Math.max(0, names.length - 1));
      // Lo que abre ventanas o cambia de proyecto ya tiene sus pruebas.
      if (!names.length || /Guardar|Exportar|Abrir|Nuevo|Importar|Cerrar/.test(names[index])) {
        await key('Escape');
        return 'nada';
      }
      await items.nth(index).click();
      return names[index].split('\n')[0];
    },
  };
}
const TURNS = [
  ...['herramienta', 'arrastrar', 'arrastrar', 'clic', 'capa', 'capa', 'escribir'],
  ...['tecla', 'tecla', 'tecla', 'campo', 'campo', 'menú', 'panel', 'panel', 'ventana', 'vista'],
];

async function play(page, seed, errors) {
  const random = dice(seed);
  const app = helpers(page);
  const { key, exportJson } = app;
  const can = actions(page, app, random);
  const done = [];
  const steps = async (name) => {
    const button = page.getByRole('button', { name }).first();
    let count = 0;
    for (; count < 200 && (await button.isEnabled()); count++) await button.click();
    return count;
  };
  try {
    const start = await exportJson();
    for (let i = 0; i < STEPS; i++) {
      const turn = random.pick(TURNS);
      done.push(`${turn} ${JSON.stringify(await can[turn]())}`);
      assert.deepEqual(errors, []);
    }
    for (const name of ['Escape', 'Escape', 'v']) await key(name);
    await page.locator('main').focus();
    const end = await exportJson();

    const undone = await steps(/^Deshacer/);
    assert.equal(difference((await exportJson()).nodes, start.nodes), '', 'deshacer todo');
    // Si se había deshecho algo por el camino, queda más por rehacer: se vuelve a donde estaba.
    const extra = (await steps(/^Rehacer/)) - undone;
    for (let i = 0; i < extra; i++) await key('Control+z');
    assert.equal(difference((await exportJson()).nodes, end.nodes), '', 'rehacer');

    const tabs = await app.tabs();
    await app.openProject(end, 'copia.json');
    await page.getByTitle('Cerrar pestaña').nth(tabs).waitFor();
    assert.equal(difference((await exportJson()).nodes, end.nodes), '', 'abrir lo exportado');
    assert.deepEqual(errors, []);
    return undone;
  } catch (error) {
    error.message = `Semilla ${seed}: ${error.message}\nLo último que hizo:\n  ${done.slice(-8).join('\n  ')}`;
    throw error;
  }
}

test(
  async ({ browser, errors }) => {
    let changes = 0;
    for (let seed = FROM; seed < FROM + SEEDS; seed++) {
      // Cada semilla empieza en un equipo sin proyectos.
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        acceptDownloads: true,
        reducedMotion: 'reduce',
      });
      changes += await play(await openWindow(context, errors, '#ejemplo'), seed, errors);
      await context.close();
    }
    console.log(`OK ${SEEDS} semillas de ${STEPS} pasos, ${changes} cambios deshechos y rehechos`);
  },
  { open: false }
);
