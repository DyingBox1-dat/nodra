import { describe, expect, it } from 'vitest';
import { declarationsOf, keyOf } from '../../src/core/css';
import {
  bodyOf,
  changesByFile,
  finder,
  idOf,
  loosePath,
  mergeEdits,
  pendingIn,
  rebase,
  requestsOf,
  restore,
  sourceFile,
  textOf,
  unsaved,
  webBrief,
  type Files,
  type LiveRule,
  type RuleRef,
  type StyleEdit,
} from '../../src/core/source';

const A = '.btn {\n  color: red;\n  padding: 4px 8px;\n}\n.btn { margin: 0 }\n';
const B = '/* otro archivo */\n.btn {\n  color: blue;\n}\n';
const files: Files = { 'css/a.css': sourceFile(A), 'css/b.css': sourceFile(B) };
const ref = (path: string, nth = 0, selector = '.btn'): RuleRef => ({
  path,
  key: keyOf([], selector),
  nth,
});
const live = (body: string, origin: string, nth = 0, of = 1, selector = '.btn'): LiveRule => ({
  key: keyOf([], selector),
  nth,
  of,
  declarations: declarationsOf(body),
  origin,
});

describe('cambios sobre archivos de estilos', () => {
  const change = (edits: StyleEdit[], at: RuleRef, name: string, value: string | null) =>
    mergeEdits(files, edits, at, [{ name, value }]);

  it('un cambio sustituye al anterior y volver al valor original lo quita', () => {
    let edits = change([], ref('css/a.css'), 'color', 'green');
    edits = change(edits, ref('css/a.css'), 'color', 'black');
    expect(edits).toHaveLength(1);
    expect(textOf(files, edits, 'css/a.css')).toBe(A.replace('red', 'black'));
    expect(unsaved(files, edits)).toEqual(['css/a.css']);
    expect(change(edits, ref('css/a.css'), 'color', 'red')).toEqual([]);
    expect(change([], ref('css/a.css'), 'width', null)).toEqual([]);
  });

  it('distingue dos reglas que se escriben igual', () => {
    const edits = change([], ref('css/a.css', 1), 'margin', '9px');
    expect(textOf(files, edits, 'css/a.css')).toBe(A.replace('margin: 0', 'margin: 9px'));
    expect(bodyOf(files, edits, ref('css/a.css', 0))).toContain('padding: 4px 8px');
  });

  it('respeta lo que haya cambiado otra persona en el archivo', () => {
    const edits = [
      ...change([], ref('css/a.css'), 'color', 'green'),
      ...change([], ref('css/a.css', 1), 'margin', '9px'),
      ...change([], ref('css/b.css'), 'color', 'pink'),
    ];
    // Ha añadido una línea, ha puesto ya uno de los valores y ha borrado la segunda regla.
    const fresh = '.nueva { top: 0 }\n.btn {\n  color: green;\n  padding: 1px;\n}\n';
    const next = rebase(files, 'css/a.css', fresh);
    const now = next.carry(edits);
    expect(now.lost.map((edit) => edit.name)).toEqual(['margin']);
    expect(now.edits.map((edit) => edit.path)).toEqual(['css/b.css']);
    expect(textOf(next.files, now.edits, 'css/a.css')).toBe(fresh);
    expect(next.move(ref('css/a.css', 1))).toBeNull();
    expect(next.move(ref('css/b.css'))).toEqual(ref('css/b.css'));
  });

  it('lo ya guardado no vuelve a pisar lo que escriba otro programa', () => {
    // Azul guardado en el disco; el margen, todavía no.
    const blue = change([], ref('css/a.css'), 'color', 'blue');
    const saved = {
      ...files,
      'css/a.css': { ...files['css/a.css'], disk: A.replace('red', 'blue') },
    };
    const edits = mergeEdits(saved, blue, ref('css/a.css', 1), [{ name: 'margin', value: '9px' }]);
    const fresh = A.replace('red', 'black');
    const next = rebase(saved, 'css/a.css', fresh);
    expect(textOf(next.files, next.carry(edits).edits, 'css/a.css')).toBe(
      fresh.replace('margin: 0', 'margin: 9px')
    );
    // Deshacer tampoco lo trae de vuelta.
    expect(next.carry(blue).edits).toEqual([]);
  });

  it('recuerda que se ha deshecho algo que ya estaba guardado', () => {
    const saved = {
      ...files,
      'css/a.css': { ...files['css/a.css'], disk: A.replace('red', 'blue') },
    };
    expect(pendingIn(saved, [], 'css/a.css')).toMatchObject([{ name: 'color', value: 'red' }]);
    expect(changesByFile(saved, []).get('css/a.css')![0].changes).toEqual([
      { name: 'color', from: 'blue', to: 'red' },
    ]);
    const kept = pendingIn(saved, [], 'css/a.css');
    const later: Files = { 'css/a.css': sourceFile(A.replace('red', 'blue')) };
    expect(textOf(later, restore(later, [], kept).edits, 'css/a.css')).toBe(A);
  });

  it('encuentra su regla aunque añadan otra igual más arriba', () => {
    const edits = change([], ref('css/b.css'), 'color', 'green');
    const kept = pendingIn(files, edits, 'css/b.css');
    const after = (text: string) => {
      const next: Files = { 'css/b.css': sourceFile(text) };
      const { edits: now, lost } = restore(next, [], kept);
      return lost.length ? 'sin sitio' : textOf(next, now, 'css/b.css');
    };
    const extra = '.btn { display: flex; }\n';
    expect(after(extra + B)).toBe(extra + B.replace('blue', 'green'));
    expect(after(extra + B.replace('blue', 'black'))).toBe(extra + B.replace('blue', 'green'));
    expect(after(B.replace('blue', 'black'))).toBe(B.replace('blue', 'green'));
    // Si no hay forma de saber cuál es, no se toca ninguna.
    expect(after('.btn { color: black }\n.btn { color: white }')).toBe('sin sitio');
    expect(after('.boton { color: blue }')).toBe('sin sitio');
  });

  it('no deja escribir un valor que rompa el archivo', () => {
    for (const value of ['rgb(0 0 0 / 50%', '"hola', 'red; margin: 0', 'red }', 'red /* nota'])
      expect(change([], ref('css/a.css'), 'color', value)).toEqual([]);
    expect(change([], ref('css/a.css'), '--caja', '{ a: b; c: d }')).toHaveLength(1);
    expect(change([], ref('css/a.css'), '--caja', '}')).toEqual([]);
  });
});

describe('de la web abierta al archivo', () => {
  const find = finder(files, []);
  it('elige el archivo del que sale la hoja aunque haya reglas iguales', () => {
    const both: Files = { 'css/a.css': sourceFile(B), 'css/b.css': sourceFile(B) };
    const rule = live('color: blue', 'http://localhost:3000/css/b.css');
    expect(finder(both, [])(rule)?.path).toBe('css/b.css');
  });
  it('entre dos archivos con el mismo nombre, el de la misma carpeta', () => {
    const both: Files = { 'style.css': sourceFile(B), 'admin/style.css': sourceFile(B) };
    const from = (origin: string) => finder(both, [])(live('color: blue', origin))?.path;
    expect(from('/admin/style.css')).toBe('admin/style.css');
    expect(from('/style.css')).toBe('style.css');
    // La carpeta del proyecto puede servir una de dentro como raíz.
    const inside: Files = { 'public/css/a.css': sourceFile(B), 'viejo/a.css': sourceFile(B) };
    expect(finder(inside, [])(live('color: blue', '/css/a.css'))?.path).toBe('public/css/a.css');
    // Sin ninguna pista no se escribe en ninguno.
    expect(from('')).toBeUndefined();
  });
  it('no confunde lo que un archivo importa de otro', () => {
    const both: Files = {
      'index.css': sourceFile('@import "reset.css";\n.btn { color: red }'),
      'reset.css': sourceFile('.btn { color: inherit }'),
    };
    const find = finder(both, []);
    expect(find(live('color: inherit', '/src/index.css', 0, 2))?.path).toBe('reset.css');
    expect(find(live('color: red', '/src/index.css', 1, 2))?.path).toBe('index.css');
    // Traída y además transformada: por el sitio parecería del archivo que no es.
    expect(find(live('color: initial', '/src/index.css', 0, 2))).toBeNull();
  });
  it('reconoce los nombres que cambian al compilar', () => {
    const css = '.aviso { color: red; animation: entra 1s; }\n.aviso .cerrar:hover { gap: 1px }';
    const modules: Files = {
      'src/Aviso.module.css': sourceFile(css),
      'src/Otro.module.css': sourceFile('.aviso { color: red }\n:global(.js) .aviso { gap: 2px }'),
      'src/app.component.css': sourceFile('.aviso { color: red }\n:host { gap: 3px }'),
    };
    const find = finder(modules, []);
    const at = (selector: string, body: string, origin = '') =>
      find(live(body, origin, 0, 1, selector))?.path;
    // Vite dice de qué archivo sale; Next lo pone en el nombre.
    expect(at('._aviso_1x2y3_1', 'color: red', '/src/Aviso.module.css')).toMatch(/Aviso/);
    expect(at('.Aviso_aviso__x1y2z', 'color: red; animation: Aviso_entra__q 1s')).toMatch(/Aviso/);
    expect(at('.Otro-module__x1y2zW__aviso', 'color: red')).toMatch(/Otro/);
    expect(at('.Aviso_aviso__x1y2z .Aviso_cerrar__a-b_c:hover', 'gap: 1px')).toMatch(/Aviso/);
    expect(at('.js ._aviso_9z8y7_2', 'gap: 2px')).toMatch(/Otro/);
    // Puede ser de los dos y nadie dice de cuál.
    expect(at('._aviso_1x2y3_1', 'color: red')).toBeUndefined();
    expect(at('._avisos_1x2y3_1', 'color: red', '/src/Aviso.module.css')).toBeUndefined();
    // Angular marca cada regla con su componente.
    expect(at('.aviso[_ngcontent-ng-c12]', 'color: red')).toMatch(/component/);
    expect(at('[_nghost-ng-c12]', 'gap: 3px')).toMatch(/component/);
  });
  it('sin dirección, se guía por lo que dice la regla', () => {
    expect(find(live('color: blue', ''))?.path).toBe('css/b.css');
    expect(find(live('margin: 0', '', 1))?.nth).toBe(1);
    expect(find(live('color: purple', ''))).toBeNull();
  });
  it('reconoce la regla aunque el archivo tenga ya otra versión', () => {
    expect(find(live('color: purple', '/css/b.css'))?.path).toBe('css/b.css');
  });
  it('reconoce una regla que ya tiene cambios de NODRA', () => {
    const edits = mergeEdits(files, [], ref('css/b.css'), [{ name: 'color', value: 'pink' }]);
    expect(finder(files, edits)(live('color: pink', ''))?.path).toBe('css/b.css');
  });
});

describe('encargo', () => {
  const title = 'main>h1:nth-of-type(1)';
  const all: Files = {
    ...files,
    [loosePath('/')]: sourceFile(`${title} { color: red }\n`),
    [loosePath('/otra')]: sourceFile(`${title} { }\n`),
  };
  const home = ref(loosePath('/'), 0, title);
  const other = ref(loosePath('/otra'), 0, title);
  const info = (page: string) => ({
    label: 'h1 «Alta»',
    html: '<h1 class="t">',
    page,
    selector: title,
  });
  const elements = { [idOf(home)]: info('/'), [idOf(other)]: info('/otra') };
  const site = { project: 'tienda', url: 'http://localhost:3000/' };

  it('explica lo que falta por hacer y lo que ya está hecho', () => {
    const edits = [
      ...mergeEdits(all, [], home, [{ name: 'color', value: 'green' }]),
      ...mergeEdits(all, [], ref('css/a.css'), [{ name: 'padding', value: null }]),
    ];
    const text = webBrief(site, all, edits, {
      notes: { [idOf(home)]: 'Que diga\n«Hola»' },
      elements,
    });
    for (const part of [
      '1. **h1 «Alta»**',
      'en la página `/`',
      '<h1 class="t">',
      'Poner `color: green`',
      'Que diga «Hola»',
      '`css/a.css`',
      'línea 1',
      '`padding`: 4px 8px → quitado',
    ])
      expect(text).toContain(part);
    expect(unsaved(all, edits)).toEqual(['css/a.css']);
  });
  it('pide lo que se ha quedado sin regla y avisa de lo que falta por guardar', () => {
    const edits = mergeEdits(all, [], ref('css/a.css'), [{ name: 'color', value: 'green' }]);
    const parked = pendingIn(all, edits, 'css/a.css');
    const text = webBrief(site, all, edits, { notes: {}, elements: {}, parked });
    expect(text).toContain('1. **.btn**\n   - Estaba en `css/a.css`');
    expect(text).toContain('Poner `color: green`');
    expect(text).toContain('`css/a.css` (falta guardarlo desde NODRA)');
  });
  it('separa el mismo sitio en dos páginas distintas', () => {
    const edits = mergeEdits(all, [], home, [{ name: 'color', value: 'green' }]);
    const list = requestsOf(all, edits, { notes: { [idOf(other)]: 'Más corto' }, elements });
    expect(list.map(({ page, note, rule }) => [page, note, !!rule])).toEqual([
      ['/', '', true],
      ['/otra', 'Más corto', false],
    ]);
  });
  it('no inventa nada cuando no hay cambios', () => {
    expect(webBrief(site, all, [], { notes: {}, elements })).toBe('');
  });
  it('agrupa los cambios por archivo y en orden', () => {
    const edits = [
      ...mergeEdits(files, [], ref('css/a.css', 1), [{ name: 'margin', value: '1px' }]),
      ...mergeEdits(files, [], ref('css/a.css'), [{ name: 'color', value: 'pink' }]),
    ];
    const rules = changesByFile(files, edits).get('css/a.css')!;
    expect(rules.map((rule) => rule.line)).toEqual([1, 5]);
    expect(rules[0].changes).toEqual([{ name: 'color', from: 'red', to: 'pink' }]);
  });
});

describe('estilos dentro de un componente', () => {
  const VUE = [
    '<template><p class="pie">Hola</p></template>',
    "<script setup>const x = '<style>.pie { color: red }</style>';</script>",
    '<!-- <style>.pie { color: red }</style> -->',
    '<style scoped>',
    '.pie {',
    '  color: #333333;',
    '}',
    '.caja :deep(.titulo) { margin: 0 }',
    '</style>',
    '<style lang="scss">.pie { color: red }</style>',
    '<style module>.pie { color: red }</style>',
    '',
  ].join('\r\n');
  const own: Files = { 'src/Pie.vue': sourceFile(VUE, 'src/Pie.vue') };
  const found = (selector: string, body: string, origin = '') =>
    finder(own, [])(live(body, origin, 0, 1, selector));

  it('solo cuentan las reglas de los estilos escritos en CSS', () => {
    expect(own['src/Pie.vue'].rules.map((rule) => rule.selector)).toEqual([
      '.pie',
      '.caja :deep(.titulo)',
    ]);
  });
  it('cambia esa línea y el resto queda igual', () => {
    const target = ref('src/Pie.vue', 0, '.pie');
    const edits = mergeEdits(own, [], target, [{ name: 'color', value: 'blue' }]);
    expect(textOf(own, edits, 'src/Pie.vue')).toBe(VUE.replace('#333333', 'blue'));
  });
  it('encuentra la regla aunque el compilador le añada sus marcas', () => {
    for (const selector of [
      '.pie[data-v-7ba5bd90]',
      '.pie.svelte-1tky8bj',
      '.pie:where(.astro-J7PV25F6)',
      '.pie[data-astro-cid-j7pv25f6]',
    ])
      expect(found(selector, 'color: #333333')?.path).toBe('src/Pie.vue');
    expect(found('.caja[data-v-7ba5bd90] .titulo', 'margin: 0')?.path).toBe('src/Pie.vue');
    expect(found('[data-v-7ba5bd90] .otra', 'margin: 0')).toBeNull();
  });
  it('un valor no puede cerrar los estilos y colar otra cosa', () => {
    const target = ref('src/Pie.vue', 0, '.pie');
    const value = '"</style><script>"';
    expect(mergeEdits(own, [], target, [{ name: 'content', value }])).toEqual([]);
  });
  it('en Astro lo de arriba es código', () => {
    const page =
      "---\nconst a = '<style>.x { color: red }</style>';\n---\n<style>.y { top: 0 }</style>\n";
    expect(sourceFile(page, 'Pagina.astro').rules.map((rule) => rule.selector)).toEqual(['.y']);
  });
});
