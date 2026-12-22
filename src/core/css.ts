/**
 * Lee y cambia hojas de estilo sin reescribirlas: cada cambio toca solo la línea que
 * hace falta y respeta el orden, los espacios y los comentarios del archivo.
 */
export interface Declaration {
  name: string;
  value: string;
  important: boolean;
  /** Posiciones dentro del contenido de la regla: el nombre, el valor y su final. */
  start: number;
  at: number;
  end: number;
}
export interface Rule {
  selector: string;
  /** Lo que la rodea, de fuera adentro: «@media (max-width: 600px)», una regla padre… */
  context: string[];
  /** Selector y contexto escritos siempre igual, para comparar el archivo con la web abierta. */
  key: string;
  /** Contenido de la regla: lo que hay entre las llaves. */
  start: number;
  end: number;
  declarations: Declaration[];
  /** La última orden suelta que lleva dentro, como `@apply`. */
  order?: { start: number; end: number };
}
/** Un valor nuevo para una propiedad, o `null` para quitarla. */
export interface Edit {
  name: string;
  value: string | null;
}

/** Reglas con arroba que solo ponen condiciones a lo que llevan dentro. */
const CONDITIONS = /^@(media|supports|layer|container|scope|starting-style)\b/i;

/** Avanza un carácter, o de una vez un comentario, una cadena o un paréntesis entero. */
function skip(css: string, i: number): number {
  const c = css[i];
  if (c === '\\') return i + 2;
  if (c === '/' && css[i + 1] === '*') {
    const end = css.indexOf('*/', i + 2);
    return end < 0 ? css.length : end + 2;
  }
  if (c === '"' || c === "'") {
    for (i++; i < css.length && css[i] !== c; i++) if (css[i] === '\\') i++;
    return i + 1;
  }
  if (c === '(' || c === '[' || c === '{') {
    const close = c === '(' ? ')' : c === '[' ? ']' : '}';
    // Dentro de url() sin comillas, «/*» o una comilla son parte de la dirección.
    const plain =
      c === '(' && /\burl$/i.test(css.slice(Math.max(0, i - 4), i)) && !/["'\s]/.test(css[i + 1]);
    for (i++; i < css.length && css[i] !== close; ) i = plain ? i + 1 : skip(css, i);
    return i + 1;
  }
  return i + 1;
}

const clean = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, ' ').trim();
/** Lo que puede haber hasta el punto y coma, y un comentario al final de la línea. */
const SEMICOLON = /^(?:\s|\/\*(?:(?!\*\/)[^])*\*\/)*;/;
const LAST_COMMENT = /^[^\S\n]*(\/\*(?:(?!\*\/)[^\n])*\*\/[^\S\r\n]*)?(?=\r?\n|$)/;
function normal(part: string) {
  const text = clean(part)
    .replace(/\s+/g, ' ')
    .replace(/=(["'])([\w-]+)\1/g, '=$2');
  return (text.startsWith('@') ? text.replace(/\s*([:,<>=()])\s*/g, '$1') : text)
    .replace(/\s*([,>+~])\s*/g, '$1')
    .replace(/"/g, "'");
}
export const keyOf = (context: string[], selector: string) =>
  [...context, selector].map(normal).join(' | ');

function read(css: string, from: number, context: string[], owner: Rule | null, rules: Rule[]) {
  let i = from;
  while (i < css.length) {
    if (/[\s;]/.test(css[i]) || css.startsWith('/*', i)) {
      i = skip(css, i);
      continue;
    }
    if (css[i] === '}') return i;
    const start = i;
    const variable = css.startsWith('--', i);
    let last = i;
    // El valor de una variable puede llevar llaves; en lo demás abren una regla.
    while (i < css.length && !/[;}]/.test(css[i]) && (variable || css[i] !== '{')) {
      const comment = css.startsWith('/*', i);
      const next = skip(css, i);
      if (!comment && !/\s/.test(css[i])) last = next;
      i = next;
    }
    const text = css.slice(start, last);
    if (css[i] === '{') {
      const inner = owner ? [...context, owner.selector] : context;
      const condition = CONDITIONS.test(text);
      if (text.startsWith('@') && !condition) {
        i = skip(css, i);
        continue;
      }
      const selector = condition ? '&' : clean(text).replace(/\s+/g, ' ');
      const around = condition ? [...inner, clean(text).replace(/\s+/g, ' ')] : inner;
      const rule: Rule = {
        selector,
        context: around,
        key: keyOf(around, selector),
        start: i + 1,
        end: 0,
        declarations: [],
      };
      // Una condición solo es también una regla cuando está dentro de otra.
      const real = !condition || !!owner;
      if (real) rules.push(rule);
      i = read(css, i + 1, around, real ? rule : null, rules);
      rule.end = Math.min(i, css.length);
      i++;
    } else if (owner && text.startsWith('@')) {
      owner.order = { start: start - owner.start, end: last - owner.start };
    } else if (owner) {
      const colon = text.indexOf(':');
      if (colon < 1) continue;
      const name = clean(text.slice(0, colon));
      const raw = text.slice(colon + 1);
      const at = colon + 1 + (raw.length - raw.trimStart().length);
      const [, value, important] = /^([\s\S]*?)\s*(!\s*important)?$/i.exec(clean(raw))!;
      owner.declarations.push({
        name: variable ? name : name.toLowerCase(),
        value,
        important: !!important,
        start: start - owner.start,
        at: start - owner.start + at,
        end: last - owner.start,
      });
    }
  }
  return i;
}
export function parseCss(css: string) {
  const rules: Rule[] = [];
  read(css, 0, [], null, rules);
  return rules;
}
/* ------------------------------------- Estilos dentro de un componente --- */

/** Comentarios, código y estilos de un componente, por el orden en que aparecen. */
const PARTS = /<!--[\s\S]*?(?:-->|$)|<(script|style)(?=[\s/>])((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
/** En Astro, lo que va arriba entre «---» es código. */
const FRONT = /^\uFEFF?\s*---\r?\n[\s\S]*?\r?\n---/;

/**
 * Dónde está el CSS de un archivo `.vue`, `.svelte` o `.astro`. Lo escrito en Sass o Less no
 * es CSS, y los nombres de un bloque `module` cambian al compilar: esos se dejan.
 */
function styleBlocks(text: string) {
  const blocks: { start: number; end: number }[] = [];
  const parts = new RegExp(PARTS);
  parts.lastIndex = FRONT.exec(text)?.[0].length ?? 0;
  for (let match = parts.exec(text); match; match = parts.exec(text)) {
    const [, tag, attributes] = match;
    if (!tag || attributes.endsWith('/')) continue;
    const close = new RegExp(`</${tag}\\s*>`, 'gi');
    close.lastIndex = parts.lastIndex;
    const end = close.exec(text);
    if (!end) break;
    const language = /\blang\s*=\s*["']?([\w-]*)/i.exec(attributes)?.[1] ?? '';
    const plain =
      /^(css|postcss|pcss)?$/i.test(language) && !/(^|\s)module(?![\w-])/i.test(attributes);
    if (tag.toLowerCase() === 'style' && plain)
      blocks.push({ start: parts.lastIndex, end: end.index });
    parts.lastIndex = close.lastIndex;
  }
  return blocks;
}
/** Las reglas de un componente, con su sitio contado desde el principio del archivo. */
export const parseComponent = (text: string) =>
  styleBlocks(text).flatMap(({ start, end }) =>
    parseCss(text.slice(start, end)).map(
      (rule): Rule => ({
        ...rule,
        start: rule.start + start,
        end: rule.end + start,
      })
    )
  );

/** Lee el contenido de una regla suelta. */
function contentOf(body: string) {
  const rule: Rule = { selector: '', context: [], key: '', start: 0, end: 0, declarations: [] };
  read(body, 0, [], rule, []);
  return rule;
}
export const declarationsOf = (body: string) => contentOf(body).declarations;

/**
 * Si el valor se puede escribir sin romper lo que va detrás: sin paréntesis, comillas ni
 * comentarios a medias, y sin otra propiedad colada.
 */
export function isWhole(name: string, value: string) {
  const around = declarationsOf(`${name.startsWith('--') ? '--a' : 'a'}:${value};b:c`);
  return around.length === 2 && around[1].name === 'b' && around[1].value === 'c';
}

/** El valor que manda dentro de la regla: el último, salvo que uno anterior sea importante. */
export const declared = (declarations: Declaration[], name: string) => {
  const same = declarations.filter((d) => d.name === name);
  return same.filter((d) => d.important).pop() ?? same.pop();
};
export const written = ({ value, important }: Declaration) =>
  value + (important ? ' !important' : '');

/* ------------------------------------------------------------- Cambios --- */

const lineStart = (text: string, at: number) => text.lastIndexOf('\n', at - 1) + 1;
const blank = (text: string) => !text.trim();

/** Aplica un cambio al contenido de una regla. `unit` es la sangría que usa el archivo. */
export function editBody(body: string, { name, value }: Edit, unit = '  '): string {
  const { declarations, order } = contentOf(body);
  const found = declared(declarations, name);
  if (found) {
    if (value !== null) return body.slice(0, found.at) + value + body.slice(found.end);
    const semicolon = SEMICOLON.exec(body.slice(found.end));
    let from = found.start;
    let to = found.end + (semicolon?.[0].length ?? 0);
    const line = lineStart(body, from);
    const rest = /^[^\S\n]*(\r?\n|$)/.exec(body.slice(to));
    if (blank(body.slice(line, from)) && rest && line) {
      // Está sola en su línea: se va la línea entera.
      from = line;
      to += rest[0].length;
    } else if (/\s/.test(body[to] ?? '')) to++;
    // Si había otra igual más arriba, también cuenta como quitada.
    return editBody(body.slice(0, from) + body.slice(to), { name, value }, unit);
  }
  if (value === null) return body;

  const newline = body.includes('\r\n') ? '\r\n' : '\n';
  const property = declarations.at(-1);
  // Detrás de un `@apply`, para que lo nuevo mande sobre lo que trae.
  const last = order && order.start > (property?.start ?? -1) ? order : property;
  if (!last) {
    if (!body.includes('\n')) return ` ${name}: ${value};${body.trim() ? body : ' '}`;
    const closing = body.slice(lineStart(body, body.length));
    return `${newline}${blank(closing) ? closing : ''}${unit}${name}: ${value};${body}`;
  }
  const after = body.slice(last.end);
  const end = SEMICOLON.exec(after);
  const at = last.end + (end?.[0].length ?? 0);
  const head = body.slice(0, at) + (end ? '' : ';');
  const line = lineStart(body, last.start);
  const indent = body.slice(line, last.start);
  if (line && blank(indent)) {
    // Un comentario al final de la línea se queda con su propiedad.
    const comment = LAST_COMMENT.exec(body.slice(at));
    const tail = comment ? comment[0].trimEnd() : '';
    return `${head}${tail}${newline}${indent}${name}: ${value};${body.slice(at + tail.length)}`;
  }
  const space = !property || /\s/.test(body[property.at - 1] ?? '') ? ' ' : '';
  return `${head}${space}${name}:${space}${value};${body.slice(at)}`;
}

/** Sangría de un nivel en este archivo. */
const unitOf = (css: string) => /\{[^\S\n]*\r?\n(\t| {2,8})\S/.exec(css)?.[1] ?? '  ';

/** Aplica los cambios de varias reglas a la vez y devuelve el texto nuevo del archivo. */
export function editCss(css: string, changes: { rule: Rule; edits: Edit[] }[]) {
  const unit = unitOf(css);
  const done: { end: number; grown: number }[] = [];
  // De abajo arriba: así las posiciones de las reglas anteriores siguen valiendo.
  return [...changes]
    .sort((a, b) => b.rule.start - a.rule.start)
    .reduce((text, { rule: { start, end }, edits }) => {
      // Las reglas anidadas que ya han cambiado mueven la llave de cierre de su madre.
      const close = done.reduce((at, inner) => at + (inner.end < end ? inner.grown : 0), end);
      const body = edits.reduce((now, edit) => editBody(now, edit, unit), text.slice(start, close));
      done.push({ end, grown: body.length - (close - start) });
      return text.slice(0, start) + body + text.slice(close);
    }, css);
}

/* --------------------------------------------- El archivo y la web abierta --- */

const plain = (d: Declaration) =>
  `${d.name}:${written(d)}`
    .replace(/\s+/g, ' ')
    .replace(/\s*([,()/:!])\s*/g, '$1')
    .replace(/\b0\.(\d)/g, '.$1')
    .replace(/"/g, "'")
    .replace(/#[\da-f]{3,8}\b/gi, (color) => color.toLowerCase());

/**
 * La regla abierta en la web es la del archivo aunque el servidor le haya añadido prefijos
 * o cambiado la dirección de una imagen.
 */
export function covers(live: Declaration[], file: Declaration[]) {
  const known = new Set(live.map(plain));
  return file.every((d) => /\burl\(/i.test(d.value) || known.has(plain(d)));
}

/** Pasa de una posición del texto a línea y columna, y al revés, contando desde cero. */
export function linesOf(text: string) {
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return {
    position: (line: number, column: number) => (starts[line] ?? text.length) + column,
    place(at: number) {
      let low = 0;
      for (let high = starts.length - 1; low < high; ) {
        const middle = (low + high + 1) >> 1;
        if (starts[middle] <= at) low = middle;
        else high = middle - 1;
      }
      return { line: low, column: at - starts[low] };
    },
  };
}
