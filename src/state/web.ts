import { declarationsOf, declared, keyOf, written, type Edit } from '../core/css';
import { patchOf } from '../core/diff';
import {
  bodyOf,
  finder,
  idOf,
  isLoose,
  loosePath,
  mayBe,
  mergeEdits,
  pendingIn,
  rebase,
  restore,
  ruleOf,
  sameRule,
  sourceFile,
  textOf,
  undone,
  unsaved,
  webBrief,
  type Asked,
  type Files,
  type KeptEdit,
  type RuleRef,
  type StyleEdit,
} from '../core/source';
import { host, isCancel, onHost } from '../services/host';
import * as page from '../services/page';
import type { PageElement, Pseudo } from '../services/page';
import { createStore, useStore, watch } from './store';
import { ask, leaveWeb, readJson, toast, writeJson } from './ui';
import { workspace } from './workspace';

/*
 * Modo Proyecto: una web de este equipo abierta dentro de NODRA y la carpeta con su código.
 * Los cambios se prueban en la web y solo llegan a los archivos cuando la persona los guarda.
 */

export interface Folder {
  /** Ficha que da Windows; la ruta de verdad no llega a la página. */
  folder: string;
  name: string;
  /** Tiene un index.html que se puede ver sin servidor. */
  index: boolean;
  package: boolean;
  files: string[];
}
export interface Server {
  url: string;
  title: string;
}
/** Dónde se escribe lo que cambien los controles. */
export interface Target {
  ref: RuleRef;
  /** Cómo se llama en el archivo y cómo en la web: los CSS Modules cambian los nombres. */
  name: string;
  selector: string;
  context: string[];
}
/** El elemento elegido y la página en la que está. */
export type Chosen = PageElement & { page: string };
/** Lo que hay cambiado: es lo que se recuerda y lo que se guarda. */
interface Work extends Asked {
  files: Files;
  edits: StyleEdit[];
  /** Cambios de reglas que ya no están en su archivo. Se recuerdan por si vuelven. */
  parked: KeptEdit[];
}
interface WebState extends Work {
  folder: Folder | null;
  servers: Server[] | null;
  /** Se está leyendo la carpeta para abrirla. */
  connecting: boolean;
  /** Hay una web abierta en la ventana. */
  open: boolean;
  url: string;
  title: string;
  loading: boolean;
  /** El inspector ya puede leer la página que hay abierta. */
  ready: boolean;
  error: string;
  /** Ancho con el que se ve la web; 0 es todo el espacio. */
  width: number;
  picking: boolean;
  /** Se ha elegido otro elemento y todavía se está leyendo. */
  reading: boolean;
  element: Chosen | null;
  pseudo: Pseudo | null;
  target: RuleRef | null;
  past: StyleEdit[][];
  future: StyleEdit[][];
  busy: boolean;
}
const NOTHING = {
  folder: null,
  reading: false,
  element: null,
  pseudo: null,
  target: null,
  files: {},
  edits: [],
  parked: [],
  past: [],
  future: [],
  notes: {},
  elements: {},
} satisfies Partial<WebState>;
export const web = createStore<WebState>({
  ...NOTHING,
  servers: null,
  connecting: false,
  open: false,
  url: '',
  title: '',
  loading: false,
  ready: false,
  error: '',
  width: 0,
  picking: false,
  busy: false,
});
export const useWeb = <S>(select: (state: WebState) => S, equal?: (a: S, b: S) => boolean) =>
  useStore(web, select, equal);

const problem = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;
const report = (fallback: string) => (error: unknown) => {
  if (!isCancel(error)) toast(problem(error, fallback));
};

/* ------------------------------------------------------- Lo recordado --- */

const LAST = 'nodra-web';
const PENDING = 'nodra-web-cambios';
export interface LastProject {
  folder: string | null;
  name: string;
  url: string;
}
interface Pending extends Asked {
  /** Solo lo que falta por guardar. Los cambios de un solo elemento no tienen regla. */
  edits: (StyleEdit & Partial<KeptEdit>)[];
  /** Hojas inventadas de lo que solo afecta a un elemento, por página. */
  loose: Record<string, string>;
}
export function lastProject(): LastProject | null {
  const saved = readJson(LAST) as LastProject | null;
  return saved && typeof saved.url === 'string' && typeof saved.name === 'string' ? saved : null;
}
const parseUrl = (url: string) => (URL.canParse(url) ? new URL(url) : null);
const pageOf = (url: string) => parseUrl(url)?.pathname ?? '/';
/** Con qué nombre se recuerda un proyecto: su carpeta o, si no hay, la web. */
const place = ({ folder, url }: { folder: Folder | null; url: string }) =>
  folder?.folder ?? parseUrl(url)?.origin ?? '';
const pendingAll = () => (readJson(PENDING) ?? {}) as Record<string, Pending>;

function rememberPending() {
  const state = web.get();
  const key = place(state);
  if (!key) return;
  const { files, edits, parked, notes, elements } = state;
  const all = pendingAll();
  delete all[key];
  const pending = [
    ...edits.filter((edit) => isLoose(edit.path)),
    ...unsaved(files, edits).flatMap((path) => pendingIn(files, edits, path)),
    ...parked,
  ];
  const loose = Object.entries(files).flatMap(([path, { base }]) =>
    isLoose(path) ? [[path, base]] : []
  );
  if (pending.length || Object.keys(notes).length)
    all[key] = { edits: pending, loose: Object.fromEntries(loose), notes, elements };
  // Solo los últimos proyectos: es una red de seguridad, no un archivo.
  writeJson(PENDING, Object.fromEntries(Object.entries(all).slice(-8)));
}
const tellLost = (lost: KeptEdit[]) => {
  const paths = [...new Set(lost.map(({ path }) => `«${path}»`))].join(' y ');
  toast(`En ${paths} ya no está alguna regla que habías cambiado. NODRA lo guarda aparte.`);
};
/** Añade lo que quedó sin guardar la última vez que se abrió este proyecto. */
function withPending(key: string, now: Work): Work {
  const saved = pendingAll()[key];
  if (!saved || !Array.isArray(saved.edits)) return now;
  const files = { ...now.files };
  for (const [path, text] of Object.entries(saved.loose ?? {}))
    if (isLoose(path)) files[path] = sourceFile((files[path]?.base ?? '') + String(text));
  const loose = saved.edits
    .filter((edit) => isLoose(edit.path))
    .reduce((list, edit) => mergeEdits(files, list, edit, [edit]), now.edits);
  const kept = saved.edits
    .filter((edit) => !isLoose(edit.path))
    .map((edit): KeptEdit => ({ ...edit, body: edit.body ?? '', of: edit.of ?? 1 }));
  const { edits, lost } = restore(files, loose, kept);
  const found = edits.length - now.edits.length;
  if (lost.length) tellLost(lost);
  else if (found > 0)
    toast(
      found === 1
        ? 'Se ha recuperado un cambio que quedó sin guardar.'
        : `Se han recuperado ${found} cambios que quedaron sin guardar.`
    );
  return {
    files,
    edits,
    parked: lost,
    notes: { ...saved.notes, ...now.notes },
    elements: { ...saved.elements, ...now.elements },
  };
}

/* ------------------------------------------------------------- Conectar --- */

export async function findServers() {
  web.set({ servers: null });
  const { servers } = await host<{ servers: Server[] }>('page-servers').catch(() => ({
    servers: [],
  }));
  web.set({ servers });
}
async function readFile(folder: string, path: string) {
  return (await host<{ text: string }>('folder-read', { folder, path })).text;
}
/** El mapa de una hoja generada está junto a ella, en la carpeta del proyecto. */
page.setMapReader(async (sheet, map) => {
  const { folder } = web.get();
  const from = parseUrl(sheet)?.pathname;
  if (!folder || !from) return null;
  // La hoja de la web puede servirse desde una subcarpeta: manda el final de la ruta.
  const same = folder.files.filter(
    (path) => path.endsWith('.css') && from.endsWith('/' + path.split('/').pop())
  );
  const file = same.find((path) => from.endsWith('/' + path)) ?? (same.length === 1 && same[0]);
  if (!file) return null;
  const beside = decodeURIComponent(new URL(map, 'http://carpeta/' + file).pathname.slice(1));
  return readFile(folder.folder, beside).catch(() => null);
});
async function adopt(folder: Folder) {
  const texts = await Promise.all(
    folder.files.slice(0, 400).map(async (path) => {
      try {
        return [path, sourceFile(await readFile(folder.folder, path), path)] as const;
      } catch {
        // Un archivo que no se puede leer no impide trabajar con los demás.
        return null;
      }
    })
  );
  const { folder: before, open, files, edits, parked, notes, elements } = web.get();
  // Si la web ya estaba abierta sin carpeta, lo que se había pedido se conserva.
  const kept = open && !before ? { files, edits, parked, notes, elements } : NOTHING;
  start(folder, {
    ...kept,
    files: { ...kept.files, ...Object.fromEntries(texts.filter((item) => item !== null)) },
  });
}
function start(folder: Folder | null, work: Work) {
  const { url } = web.get();
  touched.clear();
  wanted = null;
  const next = withPending(place({ folder, url }), work);
  web.set({ ...NOTHING, ...next, folder });
  touch(next.edits);
}
export async function pickFolder() {
  try {
    await adopt(await host<Folder>('folder-pick'));
    void findServers();
  } catch (error) {
    report('No se pudo abrir la carpeta.')(error);
  }
}
/** Dirección con la que Windows enseña una carpeta que no necesita servidor. */
const FOLDER_SITE = 'https://proyecto.nodra.example/';
/** Abre una web de este equipo o, si no hay dirección, la carpeta elegida. */
export async function openSite(url?: string) {
  const { folder } = web.get();
  try {
    let address = url?.trim();
    if (address && !/^https?:\/\//i.test(address)) address = 'http://' + address;
    wanted = null;
    web.set({
      open: true,
      loading: true,
      ready: false,
      error: '',
      reading: false,
      element: null,
      url: address ?? '',
    });
    // Otra página de esa carpeta se le pide a la carpeta, que es quien la tiene.
    const inside = !address || (folder && address.startsWith(FOLDER_SITE));
    await host(
      'page-open',
      inside
        ? { folder: folder?.folder, page: address?.slice(FOLDER_SITE.length) }
        : { url: address }
    );
    if (!folder) start(null, NOTHING);
    writeJson(LAST, {
      folder: folder?.folder ?? null,
      name: folder?.name ?? address ?? '',
      url: address ?? '',
    } satisfies LastProject);
  } catch (error) {
    web.set({ open: false, loading: false });
    report('No se pudo abrir la web.')(error);
  }
}
export async function openLast({ folder, url }: LastProject) {
  if (web.get().connecting) return;
  web.set({ connecting: true });
  try {
    if (folder) await adopt(await host<Folder>('folder-open', { folder }));
    await openSite(url || undefined);
  } catch (error) {
    report('No se pudo abrir la carpeta.')(error);
  } finally {
    web.set({ connecting: false });
  }
}
export async function disconnect() {
  const pending = unsavedFiles();
  if (pending.length) {
    const answer = await ask({
      title: '¿Guardar los cambios en los archivos antes de cerrar la web?',
      text: 'Si no los guardas ahora, NODRA los recordará para la próxima vez.',
      choices: [
        { id: 'save', label: 'Guardar y cerrar', kind: 'primary' },
        { id: 'later', label: 'Cerrar sin guardar' },
      ],
    });
    if (!answer || (answer === 'save' && !(await saveStyles()))) return;
  }
  void host('page-close').catch(() => {});
  page.forget();
  touched.clear();
  wanted = null;
  web.set({
    ...NOTHING,
    open: false,
    ready: false,
    url: '',
    title: '',
    error: '',
    picking: false,
  });
}

/* ------------------------------------------------------------- Elegir --- */

/** Lectura en marcha. Si se piden varias seguidas, solo cuenta la última. */
let wanted: { nodeId: number; chosen: boolean } | null = null;
let failed = false;

export async function pick(on = !web.get().picking) {
  // Si la web aún se está abriendo, se empieza a elegir en cuanto esté lista.
  if (web.get().ready) await page.pick(on).catch(() => (on = false));
  web.set({ picking: on });
}
/** Las reglas que se pueden cambiar porque se sabe en qué archivo están. */
export const editable = (
  element: PageElement,
  files: Files,
  edits: StyleEdit[]
): (Target | null)[] => {
  const source = finder(files, edits);
  return element.rules.map((rule) => {
    const ref = source(rule);
    if (!ref) return null;
    const { selector, context } = rule;
    return { ref, name: ruleOf(files, ref)?.selector ?? selector, selector, context };
  });
};
/** «Solo este elemento»: no se escribe en ningún archivo, va al encargo. */
export const looseRef = ({ page: at, selector }: Chosen): RuleRef => ({
  path: loosePath(at),
  key: keyOf([], selector),
  nth: 0,
});

/** Lee un elemento. El panel cambia de golpe cuando está todo, sin mezclarlo con el anterior. */
async function readInto(nodeId: number, chosen: boolean) {
  const mine = (wanted = { nodeId, chosen });
  const read = await page.readElement(nodeId).catch(() => null);
  if (wanted !== mine) return;
  wanted = null;
  // Si ya estaba elegido, la web se habrá recargado o lo habrá vuelto a crear: se busca una vez más.
  const again = !read && !chosen && !failed;
  failed = !read;
  if (again) return settle();
  if (!read) return web.set({ element: null, reading: false });
  const { files, edits, target, url } = web.get();
  const element = { ...read, page: pageOf(url) };
  const targets = editable(element, files, edits).filter((item) => item !== null);
  const still =
    !chosen &&
    target &&
    [...targets.map((t) => t.ref), looseRef(element)].find((ref) => sameRule(ref, target));
  // Una regla como «button» o «*» cambiaría media web: hay que elegirla a propósito.
  const own = targets.find(({ selector }) => /[.#[]/.test(selector));
  web.set({
    element,
    target: still || own?.ref || looseRef(element),
    reading: false,
    ...(chosen && { pseudo: null }),
  });
}
export async function choose(nodeId: number | null) {
  web.set({ picking: false, reading: nodeId !== null });
  if (nodeId === null) return;
  const { element, pseudo } = web.get();
  if (element && pseudo) void page.forceState(element.nodeId, null);
  void page.pick(false).catch(() => {});
  await readInto(nodeId, true);
}
export const setTarget = (target: RuleRef) => web.set({ target });
export async function setPseudo(pseudo: Pseudo | null) {
  const { element } = web.get();
  if (!element) return;
  web.set({ pseudo });
  await page.forceState(element.nodeId, pseudo);
  refresh(0);
}

/* ------------------------------------------------------------- Cambiar --- */

/** Propiedades probadas en cada regla. Al deshacer hay que devolverlas a su valor. */
const touched = new Map<string, { ref: RuleRef; names: Set<string> }>();
function touch(edits: StyleEdit[]) {
  for (const { path, key, nth, name } of edits) {
    const ref = { path, key, nth };
    const known = touched.get(idOf(ref)) ?? { ref, names: new Set() };
    known.names.add(name);
    touched.set(idOf(ref), known);
  }
}

const waiting = new Set<string>();
let painting = false;
/** Lleva los cambios a la web abierta. Si llegan muy seguidos solo se pinta el último. */
async function paint(ids: Iterable<string>) {
  for (const id of ids) waiting.add(id);
  if (painting || !web.get().open) return;
  painting = true;
  try {
    for (const id of waiting) {
      waiting.delete(id);
      const known = touched.get(id);
      if (!known) continue;
      const { files, edits } = web.get();
      const now = declarationsOf(bodyOf(files, edits, known.ref));
      const values: Edit[] = [...known.names].map((name) => {
        const found = declared(now, name);
        return { name, value: found ? written(found) : null };
      });
      const { ref } = known;
      if (isLoose(ref.path)) {
        if (ref.path === loosePath(pageOf(web.get().url))) await page.tryElement(ref.key, values);
      } else {
        const source = finder(files, edits);
        await page.tryRule(mayBe(ref), (rule) => sameRule(source(rule), ref), values);
      }
    }
  } catch {
    /* La web se está recargando: al terminar se vuelve a pintar todo. */
  } finally {
    painting = false;
  }
  refresh();
}
let refreshing: ReturnType<typeof setTimeout> | undefined;
/** Vuelve a leer el elemento elegido, o el que se acaba de elegir, cuando los cambios se calman. */
function refresh(delay = 180) {
  clearTimeout(refreshing);
  refreshing = setTimeout(() => {
    const { element, open } = web.get();
    if (!open) return;
    if (wanted) void readInto(wanted.nodeId, wanted.chosen);
    else if (element) void readInto(element.nodeId, false);
  }, delay);
}

let last = { id: '', at: 0 };
function commit(edits: StyleEdit[], id = '') {
  const { edits: before, past } = web.get();
  // Arrastrar un control o escribir seguido cuenta como un solo paso.
  const now = performance.now();
  const joined = !!id && id === last.id && now - last.at < 800;
  last = { id, at: now };
  web.set({ edits, past: joined ? past : [...past.slice(-199), before], future: [] });
  touch(edits);
  void paint(touched.keys());
}
export function change(ref: RuleRef, changes: Edit[]) {
  const { element } = web.get();
  if (isLoose(ref.path) && element) keepElement(element);
  const { files, edits } = web.get();
  const next = mergeEdits(files, edits, ref, changes);
  touch(changes.map((edit) => ({ ...ref, ...edit })));
  if (next.length !== edits.length || next.some((edit, i) => edit !== edits[i]))
    commit(next, idOf(ref) + changes.map((edit) => edit.name).join());
}
/** Guarda cómo era el elemento la primera vez que se cambia o se anota algo en él. */
function keepElement(element: Chosen) {
  const { files, elements } = web.get();
  const { name, classes, text, html, page: at, selector, inline, rules } = element;
  const sources = rules.flatMap(({ selector: own, compiled }) =>
    compiled ? [`\`${own}\` en \`${compiled.source}\`, línea ${compiled.line}`] : []
  );
  const ref = looseRef(element);
  const id = idOf(ref);
  const label = name + (text ? ` «${text}»` : '');
  const base = files[ref.path]?.base ?? '';
  web.set({
    elements: elements[id]
      ? elements
      : { ...elements, [id]: { label, html, page: at, selector, sources, classes } },
    files: ruleOf(files, ref)
      ? files
      : { ...files, [ref.path]: sourceFile(`${base}${selector} { ${inline} }\n`) },
  });
}
const without = (record: Record<string, string>, key: string) =>
  Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
export function setNote(element: Chosen, text: string) {
  keepElement(element);
  const id = idOf(looseRef(element));
  web.set(({ notes }) => ({
    notes: text.trim() ? { ...notes, [id]: text } : without(notes, id),
  }));
}
export const removeNote = (id: string) => web.set((state) => ({ notes: without(state.notes, id) }));
/** Quita un cambio o todos los de una regla. */
export function revert(ref: RuleRef, name?: string) {
  const { files, edits } = web.get();
  const own = (edit: StyleEdit) =>
    sameRule(edit, ref) && (name === undefined || edit.name === name);
  const left = edits.filter((edit) => !own(edit));
  // Si lo que se quita es haber deshecho algo ya guardado, se queda lo guardado.
  const back = undone(files, edits)
    .filter(own)
    .map((edit) => {
      const saved = declared(declarationsOf(edit.body), edit.name);
      return { name: edit.name, value: saved ? written(saved) : null };
    });
  touch(back.map((edit) => ({ ...ref, ...edit })));
  commit(back.length && left.length === edits.length ? mergeEdits(files, edits, ref, back) : left);
}
export const forgetParked = (edit: KeptEdit) =>
  web.set(({ parked }) => ({ parked: parked.filter((item) => item !== edit) }));
function travel(from: 'past' | 'future', to: 'past' | 'future') {
  const state = web.get();
  const next = state[from].at(-1);
  if (!next) return;
  last = { id: '', at: 0 };
  web.set({ edits: next, [from]: state[from].slice(0, -1), [to]: [...state[to], state.edits] });
  touch(next);
  void paint(touched.keys());
}
export const undoWeb = () => travel('past', 'future');
export const redoWeb = () => travel('future', 'past');

/* ------------------------------------------------------------- Guardar --- */

type Written = Pick<WebState, 'files' | 'edits'>;
export const unsavedFiles = ({ files, edits }: Written = web.get()) => unsaved(files, edits);
export const patches = ({ files, edits }: Written = web.get()) =>
  unsaved(files, edits)
    .map((path) => patchOf(path, files[path].disk, textOf(files, edits, path)))
    .join('');
export const brief = ({ folder, url, files, edits, parked, notes, elements } = web.get()) =>
  webBrief({ project: folder?.name ?? '', url }, files, edits, { notes, elements, parked });

/** Vuelve a leer un archivo del disco. Si alguien lo ha cambiado, se respeta lo suyo. */
async function reread(path: string) {
  const { folder } = web.get();
  if (!folder) return;
  const fresh = await readFile(folder.folder, path);
  const { files, edits, past, future, target, parked } = web.get();
  if (files[path]?.disk === fresh) return;
  const before: Files = files[path] ? files : { ...files, [path]: sourceFile('', path) };
  const next = rebase(before, path, fresh);
  const now = next.carry(edits);
  // Lo que se quedó sin sitio puede volver a tenerlo.
  const back = restore(
    next.files,
    now.edits,
    parked.filter((edit) => edit.path === path)
  );
  if (now.lost.length) tellLost(now.lost);
  const known = [...touched.values()];
  touched.clear();
  for (const { ref, names } of known) {
    const moved = next.move(ref);
    if (moved) touch([...names].map((name) => ({ ...moved, name, value: null })));
  }
  touch(back.edits);
  web.set({
    files: next.files,
    edits: back.edits,
    past: past.map((list) => next.carry(list).edits),
    future: future.map((list) => next.carry(list).edits),
    target: target && next.move(target),
    parked: [...parked.filter((edit) => edit.path !== path), ...back.lost, ...now.lost],
  });
  void paint(touched.keys());
}
/** Escribe un archivo. Devuelve si hacía falta. */
async function saveFile(folder: string, path: string) {
  await reread(path);
  const { files, edits } = web.get();
  if (!unsaved(files, edits).includes(path)) return false;
  const text = textOf(files, edits, path);
  await host('folder-write', { folder, path, expected: files[path].disk, text });
  web.set((state) => ({
    files: { ...state.files, [path]: { ...state.files[path], disk: text } },
  }));
  return true;
}
const nameOf = (path: string) => path.split('/').pop()!;
export async function saveStyles() {
  const { folder, busy } = web.get();
  if (!folder || busy) return false;
  web.set({ busy: true });
  const done: string[] = [];
  const failed: string[] = [];
  for (const path of unsavedFiles()) {
    try {
      if (await saveFile(folder.folder, path)) done.push(nameOf(path));
    } catch (error) {
      failed.push(`${nameOf(path)}: ${problem(error, 'No se pudo guardar.')}`);
    }
  }
  web.set({ busy: false });
  const saved = done.length ? `Guardado en ${done.join(', ')}.` : '';
  if (failed.length) toast([saved, ...failed].filter(Boolean).join(' '));
  else if (saved) toast(`${saved} NODRA conserva una copia de antes.`);
  return !failed.length;
}

/* --------------------------------------------------------- Escuchar la web --- */

interface PageState {
  url: string;
  title: string;
  loading: boolean | null;
  error: string;
}
/** Después de cargar: preparar el inspector, repetir los cambios y volver al elemento. */
let settling: ReturnType<typeof setTimeout> | undefined;
function settle() {
  clearTimeout(settling);
  settling = setTimeout(() => {
    void (async () => {
      const { element, open, ready } = web.get();
      if (!open) return;
      try {
        if (!ready) {
          await page.attach();
          if (web.get().picking) await page.pick(true);
          web.set({ ready: true });
        }
        // En otra página, lo que hay en el mismo sitio ya no es el elemento elegido.
        const same = element?.page === pageOf(web.get().url);
        const nodeId = element && same && (await page.find(element.selector));
        if (element) web.set({ element: nodeId ? { ...element, nodeId } : null });
        await paint(touched.keys());
      } catch {
        /* La página se ha ido mientras tanto; otra carga lo repetirá. */
      }
    })();
  }, 120);
}

export function startWeb() {
  onHost<PageState>('page-state', ({ url, title, loading, error }) => {
    if (!web.get().open) return;
    const loaded = loading === false && !error;
    // Muchas webs cambian de página sin volver a cargar.
    const moved = pageOf(url) !== pageOf(web.get().url);
    web.set((state) => ({
      url,
      title,
      loading: loading ?? state.loading,
      ready: state.ready && !loaded,
      error,
    }));
    if (loaded || moved) settle();
  });
  onHost<{ url: string }>('page-blocked', ({ url }) =>
    toast(`NODRA solo abre webs de este equipo. Ese enlace va a ${new URL(url).host || url}.`)
  );
  // Atajos pulsados mientras el teclado estaba en la web.
  onHost<{ key: string; shift: boolean }>('page-key', ({ key, shift }) =>
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey: shift, cancelable: true })
    )
  );
  page.listenPage({ picked: (nodeId) => void choose(nodeId), changed: settle });
  // Abrir un proyecto de NODRA desde aquí lleva a su lienzo.
  watch(workspace, (s) => s.activeId, leaveWeb);
  for (const part of ['edits', 'files', 'parked', 'notes'] as const)
    watch(web, (s) => s[part], rememberPending);
  // Al volver a NODRA pueden haber cambiado los archivos en otro programa.
  window.addEventListener('focus', () => {
    const { edits, target, parked, busy } = web.get();
    const paths = [...edits, ...parked, ...(target ? [target] : [])]
      .map(({ path }) => path)
      .filter((path) => !isLoose(path));
    if (!busy) for (const path of new Set(paths)) void reread(path).catch(() => {});
  });
}
