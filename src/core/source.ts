import {
  covers,
  declarationsOf,
  declared,
  editBody,
  editCss,
  isWhole,
  linesOf,
  parseComponent,
  parseCss,
  written,
  type Declaration,
  type Edit,
  type Rule,
} from './css';
import type { Origin } from './sourcemap';
import { tailwindHint } from './tailwind';

/**
 * Un archivo con estilos. Los cambios se cuentan desde `base`; `disk` es lo que hay guardado.
 * En un componente, las reglas son solo las de sus `<style>`: el resto no se toca.
 */
export interface SourceFile {
  base: string;
  disk: string;
  rules: Rule[];
  parse: (text: string) => Rule[];
}
export type Files = Record<string, SourceFile>;
/** Una regla concreta: la número `nth` del archivo entre las que se escriben igual. */
export interface RuleRef {
  path: string;
  key: string;
  nth: number;
}
export type StyleEdit = RuleRef & Edit;

/**
 * Lo que solo afecta a un elemento no tiene un archivo donde escribirse. Se guarda en una hoja
 * inventada por cada página de la web, que después sirve de propuesta para quien programe.
 * Ningún archivo de verdad puede llevar «?» en su nombre.
 */
export const loosePath = (page: string) => '?' + page;
export const isLoose = (path: string) => path.startsWith('?');

export const isComponent = (path: string) => !isLoose(path) && /\.(vue|svelte|astro)$/i.test(path);
export function sourceFile(text: string, path = ''): SourceFile {
  const parse = isComponent(path) ? parseComponent : parseCss;
  return { base: text, disk: text, rules: parse(text), parse };
}
export const idOf = ({ path, key, nth }: RuleRef) => [path, key, nth].join('\n');
export const sameRule = (a: RuleRef | null, b: RuleRef | null) =>
  a === b || (!!a && !!b && a.path === b.path && a.key === b.key && a.nth === b.nth);

const refs = new WeakMap<Rule[], { key: string; nth: number }[]>();
/** Qué puesto ocupa cada regla entre las que se escriben igual. */
function numbered(rules: Rule[]) {
  const known = refs.get(rules);
  if (known) return known;
  const count = new Map<string, number>();
  const list = rules.map(({ key }) => {
    const nth = count.get(key) ?? 0;
    count.set(key, nth + 1);
    return { key, nth };
  });
  refs.set(rules, list);
  return list;
}
/** Las reglas de un archivo, cada una con lo que hace falta para nombrarla. */
export const rulesOf = (files: Files, path: string) =>
  numbered(files[path].rules).map((own, i) => ({
    ref: { path, ...own } satisfies RuleRef,
    rule: files[path].rules[i],
  }));
const like = (rules: Rule[], key: string) => rules.filter((rule) => rule.key === key);
export const ruleOf = (files: Files, { path, key, nth }: RuleRef): Rule | undefined =>
  files[path] && like(files[path].rules, key)[nth];

/** Contenido de la regla con los cambios puestos. */
export function bodyOf(files: Files, edits: StyleEdit[], ref: RuleRef) {
  const rule = ruleOf(files, ref);
  if (!rule) return '';
  return edits
    .filter((edit) => sameRule(edit, ref))
    .reduce((body, edit) => editBody(body, edit), files[ref.path].base.slice(rule.start, rule.end));
}
/** Texto completo del archivo con los cambios puestos. */
export function textOf(files: Files, edits: StyleEdit[], path: string) {
  const groups = new Map<Rule, Edit[]>();
  for (const edit of edits) {
    const rule = edit.path === path && ruleOf(files, edit);
    if (rule) groups.set(rule, [...(groups.get(rule) ?? []), edit]);
  }
  return editCss(
    files[path].base,
    [...groups].map(([rule, own]) => ({ rule, edits: own }))
  );
}
/** Archivos con cambios que todavía no están guardados. */
export const unsaved = (files: Files, edits: StyleEdit[]) =>
  Object.keys(files).filter(
    (path) =>
      !isLoose(path) &&
      (files[path].disk !== files[path].base || edits.some((edit) => edit.path === path)) &&
      textOf(files, edits, path) !== files[path].disk
  );

const valueIn = (declarations: Declaration[], name: string) => {
  const found = declared(declarations, name);
  return found ? written(found) : null;
};

/** Añade cambios a la lista. Volver al valor original quita el cambio. */
export function mergeEdits(files: Files, edits: StyleEdit[], ref: RuleRef, changes: Edit[]) {
  const rule = ruleOf(files, ref);
  // Un valor a medio escribir estropearía el resto del archivo. En un componente, además,
  // «</style» cerraría sus estilos.
  const safe = changes.filter(
    ({ name, value }) =>
      value === null ||
      (isWhole(name, value) && !(isComponent(ref.path) && /<\/style/i.test(value)))
  );
  if (!rule || !safe.length) return edits;
  const names = new Set(safe.map((change) => change.name));
  const { path, key, nth } = ref;
  return [
    ...edits.filter((edit) => !sameRule(edit, ref) || !names.has(edit.name)),
    ...safe
      .filter(({ name, value }) => valueIn(rule.declarations, name) !== value)
      .map(({ name, value }) => ({ path, key, nth, name, value })),
  ];
}

/* ------------------------------------- Lo que falta por guardar y los cambios de fuera --- */

const saved = new WeakMap<SourceFile, Rule[]>();
function rulesOnDisk(file: SourceFile) {
  const known = file.disk === file.base ? file.rules : saved.get(file);
  if (known) return known;
  const rules = file.parse(file.disk);
  saved.set(file, rules);
  return rules;
}
/** Un cambio por guardar y cómo era su regla, para volver a encontrarla otro día. */
export interface KeptEdit extends StyleEdit {
  /** Contenido de la regla en el disco y cuántas había escritas igual. */
  body: string;
  of: number;
}
/** Lo que en el disco dice otra cosa: lo cambiado y también lo guardado que se ha deshecho. */
export function pendingIn(files: Files, edits: StyleEdit[], path: string): KeptEdit[] {
  const file = files[path];
  const own = edits.filter((edit) => edit.path === path);
  if (!own.length && file.disk === file.base) return [];
  const disk = rulesOnDisk(file);
  // Guardar no añade ni quita reglas: cada una sigue en el mismo puesto.
  return rulesOf(files, path).flatMap(({ ref, rule }, i) => {
    const mine = own.filter((edit) => sameRule(edit, ref));
    const now = disk[i] as Rule | undefined;
    const body = now ? file.disk.slice(now.start, now.end) : '';
    if (!mine.length && body === file.base.slice(rule.start, rule.end)) return [];
    const wanted = (name: string) => {
      const edit = mine.find((item) => item.name === name);
      return edit ? edit.value : valueIn(rule.declarations, name);
    };
    const names = [...mine, ...rule.declarations, ...(now?.declarations ?? [])].map((d) => d.name);
    return [...new Set(names)]
      .filter((name) => wanted(name) !== valueIn(now?.declarations ?? [], name))
      .map((name) => ({
        ...ref,
        name,
        value: wanted(name),
        body,
        of: like(disk, ref.key).length,
      }));
  });
}

/**
 * En qué puesto está ahora una regla. Otro programa puede haber añadido otra igual más arriba:
 * manda lo que dice por dentro. Si no está claro cuál es, ninguna.
 */
function placeOf(rules: Rule[], { key, nth, body, of }: KeptEdit) {
  const own = declarationsOf(body);
  const list = like(rules, key);
  const intact = [...list.keys()].filter((i) => covers(list[i].declarations, own));
  if (intact.length === 1) return intact[0];
  if (list.length === of) return nth;
  if (intact.length) return -1;
  // También ha cambiado por dentro: la que más se parezca.
  const shared = list.map(({ declarations }) =>
    own.reduce(
      (sum, d) => sum + (covers(declarations, [d]) ? 2 : declared(declarations, d.name) ? 1 : 0),
      0
    )
  );
  const most = Math.max(...shared);
  const best = shared.indexOf(most);
  return most > 0 && shared.lastIndexOf(most) === best ? best : -1;
}
/** Vuelve a poner cambios guardados otro día. Los que no tienen sitio se devuelven aparte. */
export function restore(files: Files, edits: StyleEdit[], kept: KeptEdit[]) {
  const lost: KeptEdit[] = [];
  for (const edit of kept) {
    const nth = files[edit.path] ? placeOf(files[edit.path].rules, edit) : -1;
    if (nth < 0) lost.push(edit);
    else edits = mergeEdits(files, edits, { ...edit, nth }, [edit]);
  }
  return { edits, lost };
}

/** Un archivo ha cambiado fuera de NODRA: se respeta lo suyo y se pone encima lo pendiente. */
export function rebase(files: Files, path: string, fresh: string) {
  const file = files[path];
  const disk = rulesOnDisk(file);
  const next: Files = { ...files, [path]: sourceFile(fresh, path) };
  return {
    files: next,
    /** Una lista de cambios, contada desde el archivo nuevo, y los que ya no tienen sitio. */
    carry: (edits: StyleEdit[]) =>
      restore(
        next,
        edits.filter((edit) => edit.path !== path),
        pendingIn(files, edits, path)
      ),
    /** La misma regla en el archivo nuevo. */
    move(ref: RuleRef): RuleRef | null {
      if (ref.path !== path) return ref;
      const rule = like(disk, ref.key)[ref.nth] as Rule | undefined;
      if (!rule) return null;
      const body = file.disk.slice(rule.start, rule.end);
      const of = like(disk, ref.key).length;
      const nth = placeOf(next[path].rules, { ...ref, name: '', value: null, body, of });
      return nth < 0 ? null : { path, key: ref.key, nth };
    },
  };
}

/* ------------------------------------------------- De la web abierta al archivo --- */

/** Lo que se sabe de una regla de la web abierta. */
export interface LiveRule {
  key: string;
  nth: number;
  /** Cuántas hay escritas igual en su hoja. */
  of: number;
  /** Lo que decía al cargarse, antes de probar ningún cambio. */
  declarations: Declaration[];
  /** Dirección de la hoja o archivo que declara el servidor. */
  origin: string;
  /** La ha generado Sass o Less: aquí está escrita de verdad. */
  compiled?: Origin;
}

const MODULE = /\.module\.css$/i;
const literal = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
/** Clases e identificadores, y lo que en un `.module.css` se escribe tal cual o a propósito. */
const NAMES =
  /:global\(([^()]*)\)|:local\(([^()]*)\)|([.#])(-?(?:\\.|[a-z_]|[^\0-\x7f])(?:\\.|[\w-]|[^\0-\x7f])*)|\[[^\]]*\]|[^]/gi;
/**
 * Al compilar un `.module.css` sus nombres cambian: «.aviso» puede acabar siendo
 * «._aviso_1x2y3_5» (Vite), «.Ficha_aviso__x1y2z» (Next) o «.x1y2z_aviso» (Lightning CSS).
 */
function compiled(path: string, key: string): string {
  const [folder, name] = path.replace(MODULE, '').split('/').slice(-2);
  const file = literal(name === 'index' ? folder : (name ?? folder));
  return key.replace(NAMES, (text, outer?: string, inner?: string, mark?: string, own = '') => {
    if (outer !== undefined) return literal(outer);
    if (inner !== undefined) return compiled(path, inner);
    if (!mark) return literal(text);
    const local = literal(own);
    const shapes = [
      `_${local}_\\w{1,8}_\\d+`,
      `[\\w-]*${file}(?:-module)?_+(?:[\\w-]{4,10}__)?${local}(?:_+[\\w-]{4,12})?`,
      `[\\w-]{5,10}_${local}`,
      `${local}_+[\\w-]{5,10}`,
    ];
    return `\\${mark}(?:${shapes.join('|')})`;
  });
}
/** Angular, Vue y otros añaden a cada selector una marca del componente al que pertenece. */
const unmarked = (key: string) =>
  key
    .replace(/\[_nghost-[\w-]+\]/g, ':host')
    .replace(/\[(?:_ngcontent|data-v|data-astro-cid)-[\w-]+\]/g, '');

/** Svelte y Astro marcan también con clases, y al quitar una marca pueden sobrar espacios. */
const unscoped = (key: string) =>
  unmarked(key)
    .replace(/:where\(\.(?:svelte|astro)-[\w-]+\)/g, '')
    .replace(/\.(?:svelte-[a-z0-9]+|astro-[a-zA-Z0-9]{8})(?![\w-])/g, '')
    .replace(/ +/g, ' ')
    .split(' | ')
    .map((part) => part.trim())
    .join(' | ');
/** En un componente, sin lo que solo entiende su compilador: «:deep(.a)» sale como «.a». */
const built = (key: string) =>
  key.replace(/(?::global|::?v-deep|:deep|::?v-slotted|:slotted|::v-global)\(([^()]*)\)/g, '$1');

/** Si una regla de la web puede ser la del archivo, mirando solo cómo se escribe. */
export function mayBe({ path, key }: Pick<RuleRef, 'path' | 'key'>) {
  if (isComponent(path)) {
    const own = built(key);
    return (live: string) =>
      live === key || live === own || unmarked(live) === own || unscoped(live) === own;
  }
  if (!MODULE.test(path)) return (live: string) => live === key || unmarked(live) === key;
  const pattern = new RegExp(`^${compiled(path, key)}$`);
  return (live: string) => live === key || pattern.test(live);
}

interface Entry {
  ref: RuleRef;
  rule: Rule;
}
interface Index {
  rules: Map<string, Entry[]>;
  modules: (Entry & { may: (live: string) => boolean })[];
}
const indexes = new WeakMap<Files, Index>();
function indexOf(files: Files) {
  const known = indexes.get(files);
  if (known) return known;
  const index: Index = { rules: new Map(), modules: [] };
  for (const path of Object.keys(files)) {
    if (isLoose(path)) continue;
    for (const entry of rulesOf(files, path)) {
      const { key } = entry.ref;
      if (MODULE.test(path)) index.modules.push({ ...entry, may: mayBe(entry.ref) });
      else {
        const own = isComponent(path) ? built(key) : key;
        index.rules.set(own, [...(index.rules.get(own) ?? []), entry]);
      }
    }
  }
  indexes.set(files, index);
  return index;
}
/** Lo que al compilar desaparece o cambia de nombre no sirve para comparar. */
const comparable = (path: string, declarations: Declaration[]) => {
  if (MODULE.test(path))
    return declarations.filter(({ name }) => !/^(composes|animation(-name)?)$/.test(name));
  // Vue cambia «v-bind(color)» por una variable suya, y los nombres de las animaciones.
  if (isComponent(path))
    return declarations.filter(
      ({ name, value }) => !/^animation(-name)?$/.test(name) && !value.includes('v-bind(')
    );
  return declarations;
};

/** Cuánto se parece la dirección de una hoja a la de un archivo: carpetas iguales desde el final. */
function nearness(origin: string, path: string) {
  const [from, own] = [origin.split('/').reverse(), path.split('/').reverse()];
  let same = 0;
  while (same < own.length && own[same] === from[same]) same++;
  return { same, whole: same === own.length };
}

/** Devuelve cómo encontrar en los archivos una regla de la web abierta. */
export function finder(files: Files, edits: StyleEdit[]) {
  const { rules, modules } = indexOf(files);
  /** Las reglas de componentes a las que se llega quitando las marcas de Svelte o Astro. */
  const scoped = (key: string) => {
    const found = rules.get(unscoped(key))?.filter(({ ref }) => isComponent(ref.path));
    return found?.length ? found : undefined;
  };
  return ({ key, nth, of, declarations, origin, compiled }: LiveRule): RuleRef | null => {
    // Lo escrito en un CSS generado se perdería la próxima vez que se generase.
    if (compiled) return null;
    const alike = (
      rules.get(key) ??
      rules.get(unmarked(key)) ??
      scoped(key) ??
      modules.filter((entry) => key && entry.may(key))
    ).map(({ ref, rule }) => {
      const { same, whole } = nearness(origin, ref.path);
      const says = (own: Declaration[]) => covers(declarations, comparable(ref.path, own));
      return {
        ref,
        score: same * 4 + (whole ? 2 : 0) + (ref.nth === nth ? 1 : 0),
        intact: says(rule.declarations) || says(declarationsOf(bodyOf(files, edits, ref))),
        // El mismo sitio del mismo archivo, aunque la web tenga abierta la versión de antes.
        inPlace: whole && ref.nth === nth && like(files[ref.path].rules, ref.key).length === of,
      };
    });
    const intact = alike.filter((item) => item.intact);
    const [best, next] = (intact.length ? intact : alike.filter((item) => item.inPlace)).sort(
      (a, b) => b.score - a.score
    );
    // Si puede ser de dos archivos, mejor no escribir en ninguno que hacerlo en el que no es.
    return !best || (next?.score === best.score && next.ref.path !== best.ref.path)
      ? null
      : best.ref;
  };
}

/** Todos los cambios, agrupados por archivo y regla, para enseñarlos y para el encargo. */
export interface RuleChange {
  ref: RuleRef;
  selector: string;
  context: string[];
  line: number;
  changes: { name: string; from: string | null; to: string | null }[];
}
/** Lo guardado que después se ha deshecho: falta devolverlo al archivo. */
export const undone = (files: Files, edits: StyleEdit[]) =>
  unsaved(files, edits)
    .flatMap((path) => pendingIn(files, edits, path))
    .filter((item) => !edits.some((edit) => sameRule(edit, item) && edit.name === item.name));
export function changesByFile(files: Files, edits: StyleEdit[]) {
  const result = new Map<string, RuleChange[]>();
  const add = (edit: StyleEdit, before?: Declaration[]) => {
    const rule = ruleOf(files, edit);
    if (!rule) return;
    const list = result.get(edit.path) ?? [];
    result.set(edit.path, list);
    let group = list.find((item) => sameRule(item.ref, edit));
    if (!group) {
      const { path, key, nth } = edit;
      const { selector, context, start } = rule;
      const { line } = linesOf(files[path].base).place(start);
      group = { ref: { path, key, nth }, selector, context, line: line + 1, changes: [] };
      list.push(group);
    }
    group.changes.push({
      name: edit.name,
      from: valueIn(before ?? rule.declarations, edit.name),
      to: edit.value,
    });
  };
  edits.forEach((edit) => add(edit));
  undone(files, edits).forEach((edit) => add(edit, declarationsOf(edit.body)));
  for (const list of result.values()) list.sort((a, b) => a.line - b.line);
  return result;
}

/* ------------------------------------------------- Encargo para una IA --- */

export interface ElementInfo {
  /** Cómo se nombra a la persona: «button.primary «Guardar»». */
  label: string;
  /** Principio de su HTML, para localizarlo en el código. */
  html: string;
  /** Página en la que se eligió y selector que solo cumple él. */
  page: string;
  selector: string;
  /** Dónde están escritos sus estilos cuando los genera Sass o Less. */
  sources?: string[];
  /** Sus clases, por si son de Tailwind. */
  classes?: string[];
}
/** Lo que no se puede escribir en un archivo de estilos, por elemento. */
export interface Asked {
  notes: Record<string, string>;
  elements: Record<string, ElementInfo>;
}
export interface Request extends ElementInfo {
  id: string;
  rule?: RuleChange;
  note: string;
}
export function requestsOf(files: Files, edits: StyleEdit[], { notes, elements }: Asked) {
  const rules = [...changesByFile(files, edits)].flatMap(([path, list]) =>
    isLoose(path) ? list : []
  );
  const ids = new Set([...rules.map((rule) => idOf(rule.ref)), ...Object.keys(notes)]);
  return [...ids].flatMap((id): Request[] => {
    const rule = rules.find(({ ref }) => idOf(ref) === id);
    return elements[id] ? [{ ...elements[id], id, rule, note: notes[id]?.trim() ?? '' }] : [];
  });
}

/** Los cambios que se han quedado sin sitio, por regla. */
export function parkedRules(parked: KeptEdit[]) {
  const rules = new Map<string, KeptEdit[]>();
  for (const edit of parked) rules.set(idOf(edit), [...(rules.get(idOf(edit)) ?? []), edit]);
  return [...rules].map(([id, edits]) => ({
    id,
    path: edits[0].path,
    selector: edits[0].key.replaceAll(' | ', ' › '),
    edits,
  }));
}
const order = ({ name, value }: Edit) =>
  value === null ? `Quitar \`${name}\`.` : `Poner \`${name}: ${value}\`.`;

const contextOf = (context: string[]) =>
  context.length ? ` dentro de \`${context.join(' › ')}\`` : '';

/** Lo que NODRA no puede escribir solo, explicado para que lo haga quien programe o una IA. */
export function webBrief(
  { project, url }: { project: string; url: string },
  files: Files,
  edits: StyleEdit[],
  asked: Asked & { parked?: KeptEdit[] }
) {
  const requests = requestsOf(files, edits, asked);
  const displaced = parkedRules(asked.parked ?? []);
  const written = [...changesByFile(files, edits)].filter(([path]) => !isLoose(path));
  if (!requests.length && !displaced.length && !written.length) return '';
  const parts = [`# Cambios en ${project || 'la web'}`, `Vistos en ${url}.`];
  if (requests.length || displaced.length) {
    parts.push('## Por hacer');
    requests.forEach(({ label, html, page, selector, sources, classes = [], rule, note }, i) => {
      parts.push(
        [
          `${i + 1}. **${label}**`,
          `   - Está en la página \`${page}\`, en \`${selector}\`.`,
          ...(sources ?? []).map((from) => `   - Sus estilos salen de ${from}.`),
          ...(html
            ? ['   - Su HTML empieza así:', '', '     ```html', `     ${html}`, '     ```', '']
            : []),
          ...(rule?.changes ?? []).map(({ name, to }) => {
            const hint = tailwindHint(classes, name, to);
            return `   - ${order({ name, value: to })}${hint ? ` En Tailwind, ${hint}.` : ''}`;
          }),
          ...(note ? [`   - ${note.replace(/\s*\n\s*/g, ' ')}`] : []),
        ].join('\n')
      );
    });
    displaced.forEach(({ path, selector, edits: own }, i) =>
      parts.push(
        [
          `${requests.length + i + 1}. **${selector}**`,
          `   - Estaba en \`${path}\`, pero esa regla ya no existe o ha cambiado de nombre.`,
          ...own.map((edit) => `   - ${order(edit)}`),
        ].join('\n')
      )
    );
    parts.push(
      'Busca el componente que dibuja cada elemento y haz el cambio con el sistema de estilos que ya usa el proyecto (clases, variables o tokens). No añadas estilos en línea ni cambies su comportamiento. Si el componente se repite en otros sitios, dímelo antes de cambiarlo.'
    );
  }
  if (written.length) {
    const waiting = unsaved(files, edits);
    parts.push('## Ya cambiado en los estilos', 'No hace falta repetirlo; sirve de contexto.');
    for (const [path, rules] of written)
      parts.push(
        [
          `- \`${path}\`${waiting.includes(path) ? ' (falta guardarlo desde NODRA)' : ''}`,
          ...rules.flatMap(({ selector, context, line, changes }) => [
            `  - \`${selector}\`${contextOf(context)}, línea ${line}:`,
            ...changes.map(
              ({ name, from, to }) =>
                `    - \`${name}\`: ${from ?? 'sin valor'} → ${to ?? 'quitado'}`
            ),
          ]),
        ].join('\n')
      );
  }
  return parts.join('\n\n') + '\n';
}
