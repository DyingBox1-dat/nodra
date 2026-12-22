import { describe, expect, it } from 'vitest';
import {
  covers,
  declarationsOf,
  editBody,
  editCss,
  isWhole,
  linesOf,
  parseCss,
} from '../../src/core/css';
import {
  backgroundOf,
  borderOf,
  overlaps,
  setBorder,
  setSide,
  sidesOf,
  splitValue,
  stepValue,
  variablesIn,
  shownValue,
} from '../../src/core/cssValue';

const CSS = `@charset "utf-8";
@import url("otro.css");
/* Botones { no es una regla } */
:root { --accent: #7c3aed; --caja: { a: b }; }
.btn,
.btn-primary {
  color: white; /* sobre el acento */
  background: url(data:image/svg+xml;utf8,<svg xmlns='x'/>) no-repeat;
  padding: 8px 16px
}
@font-face { font-family: "Rara"; src: url(rara.woff2); }
@media (max-width: 600px) {
  .btn { padding: 4px; }
}
@keyframes gira { from { rotate: 0deg } to { rotate: 1turn } }
.card {
  color: red;
  &:hover { color: blue; }
  @media (min-width: 900px) { gap: 2rem; }
  .title { font-weight: 700 !important; }
}
a[href="x;y"]::before { content: "}{;"; }
`;
const find = (css: string, selector: string) => parseCss(css).find((r) => r.selector === selector)!;

describe('leer', () => {
  it('encuentra las reglas y sus condiciones', () => {
    expect(parseCss(CSS).map((r) => [...r.context, r.selector].join(' › '))).toEqual([
      ':root',
      '.btn, .btn-primary',
      '@media (max-width: 600px) › .btn',
      '.card',
      '.card › &:hover',
      '.card › @media (min-width: 900px) › &',
      '.card › .title',
      'a[href="x;y"]::before',
    ]);
  });
  it('lee valores con cadenas, direcciones y comentarios', () => {
    const [root, button] = parseCss(CSS);
    expect(root.declarations.map((d) => [d.name, d.value])).toEqual([
      ['--accent', '#7c3aed'],
      ['--caja', '{ a: b }'],
    ]);
    expect(button.declarations.map((d) => d.value)).toEqual([
      'white',
      "url(data:image/svg+xml;utf8,<svg xmlns='x'/>) no-repeat",
      '8px 16px',
    ]);
    expect(find(CSS, '.title').declarations[0]).toMatchObject({ value: '700', important: true });
    expect(find(CSS, 'a[href="x;y"]::before').declarations[0].value).toBe('"}{;"');
  });
  it('no se pierde con un archivo a medias', () => {
    expect(parseCss('.a { color: red; .b { color').length).toBe(2);
    expect(parseCss('} } .a{color:red}').length).toBeLessThan(2);
    expect(parseCss('/* sin cerrar .a { }')).toEqual([]);
  });
});

describe('cambiar', () => {
  const change = (css: string, selector: string, name: string, value: string | null) =>
    editCss(css, [{ rule: find(css, selector), edits: [{ name, value }] }]);
  it('toca solo el valor', () => {
    expect(change(CSS, '.btn', 'padding', '6px')).toBe(CSS.replace('padding: 4px', 'padding: 6px'));
    expect(change(CSS, ':root', '--accent', 'red')).toBe(CSS.replace('#7c3aed', 'red'));
  });
  it('añade con la sangría del archivo y sin robar comentarios', () => {
    expect(change(CSS, '.btn, .btn-primary', 'gap', '4px')).toBe(
      CSS.replace('padding: 8px 16px\n', 'padding: 8px 16px;\n  gap: 4px;\n')
    );
    expect(change('.a {\n\tcolor: red; /* rojo */\n}\n', '.a', 'gap', '4px')).toBe(
      '.a {\n\tcolor: red; /* rojo */\n\tgap: 4px;\n}\n'
    );
  });
  it('respeta el estilo de cada archivo', () => {
    expect(change('.a{color:red}', '.a', 'gap', '4px')).toBe('.a{color:red;gap:4px;}');
    expect(change('.a { color: red; }', '.a', 'gap', '4px')).toBe('.a { color: red; gap: 4px; }');
    expect(change('.a {}', '.a', 'gap', '4px')).toBe('.a { gap: 4px; }');
    expect(change('  .a {\r\n  }', '.a', 'gap', '4px')).toBe('  .a {\r\n    gap: 4px;\r\n  }');
  });
  it('quita la línea entera, y todas las repetidas', () => {
    expect(change(CSS, '.card', 'color', null)).toBe(
      CSS.replace('.card {\n  color: red;\n', '.card {\n')
    );
    expect(change('.a { color: red; color: blue; gap: 1px; }', '.a', 'color', null)).toBe(
      '.a { gap: 1px; }'
    );
    expect(change('.a{color:red}', '.a', 'color', null)).toBe('.a{}');
  });
  it('cambia una regla y las que lleva dentro a la vez', () => {
    const edited = editCss(CSS, [
      {
        rule: find(CSS, '.card'),
        edits: [
          { name: 'color', value: 'green' },
          { name: 'gap', value: '1px' },
        ],
      },
      { rule: find(CSS, '.title'), edits: [{ name: 'font-weight', value: '400' }] },
      { rule: find(CSS, '&:hover'), edits: [{ name: 'color', value: null }] },
    ]);
    expect(find(edited, '.card').declarations.map((d) => d.value)).toEqual(['green', '1px']);
    expect(find(edited, '.title').declarations[0].value).toBe('400');
    expect(find(edited, '&:hover').declarations).toEqual([]);
    expect(edited.endsWith(CSS.slice(CSS.indexOf('a[href')))).toBe(true);
  });
  it('deshacer devuelve el archivo exacto', () => {
    const edited = change(CSS, '.btn', 'padding', '6px');
    expect(change(edited, '.btn', 'padding', '4px')).toBe(CSS);
  });
  it('escribe detrás de un @apply para que mande lo nuevo', () => {
    expect(change('.a {\n  @apply px-4 py-2;\n}\n', '.a', 'color', 'red')).toBe(
      '.a {\n  @apply px-4 py-2;\n  color: red;\n}\n'
    );
    expect(change('.a{@apply px-4}', '.a', 'color', 'red')).toBe('.a{@apply px-4; color: red;}');
    expect(change('.a { @apply px-4; top: 0; }', '.a', 'color', 'red')).toBe(
      '.a { @apply px-4; top: 0; color: red; }'
    );
  });
  it('no mete lo nuevo dentro de otra regla ni se atasca con los comentarios', () => {
    const line = '.a {\n  color: red; /* base */ &:hover { top: 0; /* encima */\n } }\n';
    const edited = change(line, '.a', 'gap', '4px');
    expect(find(edited, '.a').declarations.map((d) => d.name)).toEqual(['color', 'gap']);
    expect(find(edited, '&:hover').declarations.map((d) => d.name)).toEqual(['top']);
    const notes = '/* nota */ '.repeat(400);
    const start = performance.now();
    expect(change(`.a { color: red ${notes}}`, '.a', 'gap', '4px')).toContain('gap: 4px;');
    expect(performance.now() - start).toBeLessThan(500);
  });
  it('distingue un valor entero de otro a medias', () => {
    for (const value of ['red', 'rgb(0 0 0 / 50%)', 'url(a;b.png)', '"a;b"', 'red !important'])
      expect(isWhole('color', value)).toBe(true);
    for (const value of ['rgb(0 0 0', '"a', 'a; b: c', '}', '{', 'a /* b', '\\'])
      expect(isWhole('color', value)).toBe(false);
  });
  it('cambia el valor que manda cuando hay varios', () => {
    expect(
      editBody(' color: red !important; color: blue; ', { name: 'color', value: 'pink' })
    ).toBe(' color: pink; color: blue; ');
  });
});

describe('comparar con la web abierta', () => {
  const same = (live: string, file: string) => covers(declarationsOf(live), declarationsOf(file));
  it('ignora el formato y lo que añade el servidor', () => {
    expect(same('color:#FFF;opacity:.5', 'color: #fff; opacity: 0.5;')).toBe(true);
    expect(same('-webkit-mask: none; mask: none', 'mask: none')).toBe(true);
    expect(same('background: url(/src/a.png)', 'background: url(./a.png)')).toBe(true);
    expect(same('color: red', 'color: blue')).toBe(false);
    expect(same('color: red', 'color: red; gap: 1px')).toBe(false);
  });
  it('escribe igual selectores y condiciones equivalentes', () => {
    const key = (css: string) => parseCss(css)[0].key;
    expect(key('@media (max-width:600px){a>b,c{}}')).toBe(
      key('@media ( max-width : 600px ) { a > b , c {} }')
    );
    expect(key('input[type="text"]{}')).toBe(key('input[type=text]{}'));
    expect(key('.a :hover{}')).not.toBe(key('.a:hover{}'));
  });
  it('pasa de posición a línea y columna', () => {
    const lines = linesOf(CSS);
    for (const at of [0, 18, 60, CSS.length - 1]) {
      const { line, column } = lines.place(at);
      expect(lines.position(line, column)).toBe(at);
    }
  });
});

describe('valores compuestos', () => {
  const d = declarationsOf;
  it('separa sin romper funciones', () => {
    expect(splitValue('calc(1px + 2px) var(--a, 3px)  auto')).toEqual([
      'calc(1px + 2px)',
      'var(--a, 3px)',
      'auto',
    ]);
  });
  it('lee y cambia cada lado donde está escrito', () => {
    expect(sidesOf(d('padding: 1px 2px'), 'padding')).toEqual(['1px', '2px', '1px', '2px']);
    expect(sidesOf(d('padding: 1px; padding-left: 9px'), 'padding')).toEqual([
      '1px',
      '1px',
      '1px',
      '9px',
    ]);
    expect(sidesOf(d('margin-inline: 1px 2px'), 'margin')).toEqual(['', '2px', '', '1px']);
    expect(setSide(d('padding: 1px 2px'), 'padding', 3, '5px')).toEqual({
      name: 'padding',
      value: '1px 2px 1px 5px',
    });
    expect(setSide(d('padding: 1px 2px'), 'padding', 0, '5px')).toEqual({
      name: 'padding',
      value: '5px 2px 1px',
    });
    expect(setSide(d('padding: 1px; padding-left: 9px'), 'padding', 3, '5px')).toEqual({
      name: 'padding-left',
      value: '5px',
    });
    expect(setSide(d('margin-inline: auto'), 'margin', 1, '5px')).toEqual({
      name: 'margin-inline',
      value: 'auto 5px',
    });
    expect(setSide([], 'margin', 0, '5px')).toEqual({ name: 'margin-top', value: '5px' });
  });
  it('lee y cambia el borde', () => {
    expect(borderOf(d('border: 1px solid rgb(0 0 0 / 0.1); border-color: red'))).toEqual({
      width: '1px',
      style: 'solid',
      color: 'red',
    });
    expect(setBorder(d('border: 1px solid #ccc'), 'color', 'red')).toEqual({
      name: 'border',
      value: '1px solid red',
    });
    expect(setBorder(d('border: none'), 'width', '2px')).toEqual({
      name: 'border',
      value: '2px solid currentColor',
    });
    expect(setBorder([], 'color', 'red')).toEqual({ name: 'border', value: '1px solid red' });
  });
  it('no toca un fondo con degradado', () => {
    expect(backgroundOf(d('background: linear-gradient(red, blue)')).complex).toBe(true);
    expect(backgroundOf(d('background: #fff'))).toEqual({
      name: 'background',
      value: '#fff',
      complex: false,
    });
    expect(backgroundOf([])).toEqual({ name: 'background-color', value: '', complex: false });
  });
  it('sube y baja conservando la unidad', () => {
    expect(stepValue('16px', 1)).toBe('17px');
    expect(stepValue('1.5rem', -1)).toBe('1.4rem');
    expect(stepValue('0', 1)).toBe('1px');
    expect(stepValue('1.4', 1)).toBe('1.5');
    expect(stepValue('600', 100)).toBe('700');
    expect(stepValue('auto', 1)).toBe('auto');
  });
  it('sabe qué anula a qué', () => {
    expect(overlaps('padding-left', 'padding')).toBe(true);
    expect(overlaps('--a', '--a-b')).toBe(false);
    expect(variablesIn('1px solid var(--line, var( --otra ))')).toEqual(['--line', '--otra']);
  });
});

describe('valores calculados por el navegador', () => {
  it('se escriben como los escribiría una persona', () => {
    const computed = {
      color: 'rgb(17, 34, 51)',
      'background-color': 'rgba(0, 0, 0, 0)',
      'font-size': '13.3333px',
      'text-align': 'start',
      'row-gap': '12px',
      'column-gap': '12px',
      'border-top-left-radius': '8px',
      'border-top-right-radius': '8px',
      'border-bottom-right-radius': '0px',
      'border-bottom-left-radius': '0px',
    };
    const all = ['color', 'background', 'font-size', 'text-align', 'gap', 'border-radius', 'width'];
    expect(all.map((name) => shownValue(name, computed))).toEqual([
      '#112233',
      'transparent',
      '13.33px',
      'left',
      '12px',
      '8px 8px 0px 0px',
      '',
    ]);
  });
});
