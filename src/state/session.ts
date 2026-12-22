import type { ProjectDocument, ProjectSummary } from '../types/editor';
import { SAMPLE_PROJECT } from '../data/sampleProject';
import {
  createProject,
  isProjectError,
  parseProject,
  starterFrame,
  type LoadedProject,
} from '../core/project';
import {
  attachFile,
  download,
  FileChanged,
  fileName,
  ownerOf,
  pickProject,
  writeProject,
  type ProjectFile,
  type WriteOptions,
} from '../services/files';
import { desktop, host, isCancel, onHost } from '../services/host';
import { projectThumbnail } from '../services/render';
import * as storage from '../services/storage';
import { ask, closeDialog, leaveWeb, readJson, toast, ui, writeJson } from './ui';
import { adoptView, withView } from './views';
import {
  activate,
  activeDocument,
  isDirty,
  openDocument,
  removeDocument,
  setFailure,
  splitDocument,
  workspace,
} from './workspace';
import { watch } from './store';

const TABS = 'nodra-session';
/** Los avisos del navegador vienen en inglés: se cuentan aquí con otras palabras. */
const REASONS: Record<string, string> = {
  NotFoundError: 'El archivo ya no está en su sitio. Elige otro con «Guardar como».',
  NotAllowedError: 'El navegador no ha dado permiso para escribir en ese archivo.',
  QuotaExceededError: 'No queda espacio en el disco para guardar el proyecto.',
};
function message(error: unknown, fallback: string) {
  if (error instanceof DOMException) return REASONS[error.name] ?? fallback;
  return error instanceof Error && error.message ? error.message : fallback;
}
/** Fecha de la versión guardada que conoce esta ventana de cada proyecto. */
const versions = new Map<string, number>();
const dirtyDocuments = () => workspace.get().documents.filter((doc) => isDirty(doc));

/* --------------------------------------------------------------- Inicio --- */

function savedTabs() {
  const saved = readJson(TABS) as { tabs?: unknown; active?: unknown } | null;
  return Array.isArray(saved?.tabs)
    ? {
        tabs: saved.tabs.filter((id): id is string => typeof id === 'string'),
        active: typeof saved.active === 'string' ? saved.active : null,
      }
    : null;
}

/** Abre lo que había la última vez, con los cambios que no dio tiempo a guardar. */
export async function start() {
  try {
    const old = await storage.importOldProjects();
    let damaged = old?.failed ?? 0;
    if (old?.session) {
      const { theme, accentId } = old.session;
      if (theme === 'dark' || theme === 'light') ui.set({ theme });
      if (accentId) ui.set({ accentId: accentId as 'violet' });
    }
    const recents = await storage.listProjects();
    for (const { id, updatedAt } of recents) versions.set(id, updatedAt);
    const { tabs, active } = savedTabs() ??
      old?.session ?? { tabs: recents.slice(0, 1).map(({ id }) => id), active: null };
    const saved: Record<string, ProjectDocument> = {};
    for (const id of tabs) {
      if (!versions.has(id)) continue;
      try {
        saved[id] = (await load(id)).project;
      } catch {
        damaged++;
      }
    }
    workspace.set({ recents, saved, documents: Object.values(saved) });
    // Al reabrir enseguida, la ventana anterior puede estar terminando de cerrarse.
    await storage.onWindowClosed(CLOSING, () => void recover().then(flushDrafts, () => {}));
    await recover(damaged);
    workspace.set((state) => {
      // Los que nunca se habían guardado vuelven también a su sitio.
      const place = ({ id }: ProjectDocument) =>
        tabs.includes(id) ? tabs.indexOf(id) : tabs.length;
      const documents = [...state.documents].sort((a, b) => place(a) - place(b));
      const first = documents.find((doc) => doc.id === active) ?? documents[0];
      return { documents, activeId: first?.id ?? '', home: !first };
    });
    workspace.get().documents.forEach(adoptView);
  } catch {
    setFailure(
      'No se puede guardar dentro de la aplicación en este equipo. Usa «Guardar como» para no perder tu trabajo.'
    );
  }
  if (location.hash === '#ejemplo' && !workspace.get().documents.length) openSample();
  workspace.set({ ready: true });

  watchSession();
  void flushDrafts();
  setTimeout(() => void storage.cleanImages().catch(() => {}), 8000);
}

/** Abre un ejemplo nuevo cada vez: lo que se haga con él no toca el anterior. */
export function openSample() {
  const same = workspace.get().documents.find((doc) => doc.nodes === SAMPLE_PROJECT.nodes);
  if (same) activate(same.id);
  else openDocument({ ...SAMPLE_PROJECT, id: crypto.randomUUID() }, { saved: true });
}

/* --------------------------------------------------------- Recuperación --- */

const PAUSE = 2000;
const LONGEST = 10000;
/** Tiempo que se espera a una ventana que se está cerrando. */
const CLOSING = 10000;

let recovering: Promise<void> = Promise.resolve();
/** Una recuperación detrás de otra: dos a la vez podrían traer lo mismo. */
function recover(damaged = 0) {
  const next = () => bringBack(damaged);
  return (recovering = recovering.then(next, next));
}
/** Trae lo que otra ventana dejó sin guardar, sin tapar nada de lo que hay en esta. */
async function bringBack(unreadable: number) {
  const { drafts, damaged } = await storage.abandonedDrafts();
  let apart = false;
  for (const { key, project, base } of drafts) {
    const { id } = project;
    const before =
      workspace.get().saved[id] ??
      (await load(id).then(
        (loaded) => loaded.project,
        () => undefined
      ));
    const { documents, history, saved, draft, activeId } = workspace.get();
    const open = documents.find((doc) => doc.id === id);
    const busy = open && (isDirty(open) || (draft && activeId === id));
    // Si después se guardó otra versión, las dos se conservan.
    const split = busy || (before && base !== undefined && base !== versions.get(id));
    const doc = split
      ? { ...project, id: crypto.randomUUID(), name: `${project.name} (recuperado)` }
      : project;
    adoptView(doc);
    workspace.set({
      documents:
        open && !split ? documents.map((d) => (d === open ? doc : d)) : [...documents, doc],
      ...(before &&
        !split && {
          saved: { ...saved, [id]: before },
          // Deshacer lo recuperado devuelve la última versión guardada.
          history: { ...history, [id]: { past: [before], future: [] } },
        }),
      ...(!documents.length && { activeId: doc.id, home: false }),
    });
    storage.adoptDraft(key);
    apart ||= !!split;
  }
  if (drafts.length)
    toast(
      (drafts.length === 1
        ? 'Se han recuperado los cambios que quedaron sin guardar.'
        : `Se han recuperado ${drafts.length} proyectos con cambios sin guardar.`) +
        (apart ? ' Si el proyecto se guardó después, están en una pestaña aparte.' : '')
    );
  else if (damaged + unreadable === 1)
    toast('Uno de tus proyectos no se puede leer. Sigue guardado sin cambios.');
  else if (damaged + unreadable)
    toast(
      `${damaged + unreadable} de tus proyectos no se pueden leer. Siguen guardados sin cambios.`
    );
}

/** Contenido de cada borrador escrito, para no repetir los que no cambian. */
const drafted = new Map<string, ProjectDocument>();
/** Escrituras de borradores que aún no han terminado. */
let writing: Promise<unknown> = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | undefined;
let waitingSince = 0;
/** Se ha elegido salir sin guardar: ya no se escriben más copias. */
let leaving = false;

const pending = () => dirtyDocuments().filter((doc) => drafted.get(doc.id) !== doc);

function scheduleDrafts() {
  // Si se sigue trabajando es que al final no se ha salido.
  leaving = false;
  if (!ui.get().recovery) return;
  const now = Date.now();
  waitingSince ||= now;
  clearTimeout(timer);
  timer = setTimeout(
    () => void flushDrafts(),
    Math.max(0, Math.min(PAUSE, waitingSince + LONGEST - now))
  );
}
async function flushDrafts() {
  clearTimeout(timer);
  if (leaving) return;
  waitingSince = 0;
  const changed = ui.get().recovery ? pending() : [];
  const keep = new Set(ui.get().recovery ? dirtyDocuments().map((doc) => doc.id) : []);
  const removed = [...drafted.keys()].filter((id) => !keep.has(id));
  for (const doc of changed) drafted.set(doc.id, doc);
  for (const id of removed) drafted.delete(id);
  const write = storage.writeDrafts(
    changed.map((doc) => ({ project: withView(doc), base: versions.get(doc.id) })),
    removed
  );
  writing = Promise.allSettled([writing, write]);
  try {
    await write;
  } catch {
    for (const doc of changed) drafted.delete(doc.id);
    setFailure('No se pudo actualizar la copia de recuperación.');
  }
}
export function toggleRecovery() {
  ui.set((state) => ({ recovery: !state.recovery }));
  void flushDrafts();
}

function watchSession() {
  watch(workspace, (s) => s.documents, scheduleDrafts);
  const tabs = (s = workspace.get()) =>
    JSON.stringify({ tabs: s.documents.map((d) => d.id), active: s.activeId || null });
  const remember = (value: string) => writeJson(TABS, JSON.parse(value));
  remember(tabs());
  watch(workspace, tabs, remember);
  const leave = () => void flushDrafts();
  window.addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => document.hidden && leave());
  if (desktop) {
    onHost('close', () => void leaveApp());
    onHost('open-file', openFromWindows);
    // A partir de aquí Windows puede pasar los archivos que se abran con doble clic.
    void host('ready').catch(() => {});
  } else
    window.addEventListener('beforeunload', (event) => {
      if (workspace.get().saving || (ui.get().recovery ? pending() : dirtyDocuments()).length)
        event.preventDefault();
    });
}

let asking: Promise<boolean> | undefined;
/** La ventana de Windows espera esta respuesta antes de cerrarse. */
async function leaveApp() {
  const reply = (answer: 'wait' | 'yes' | 'no') => host('close', { answer }).catch(() => {});
  void reply('wait');
  // Pulsar otra vez la X no repite la pregunta que ya está a la vista.
  if (asking) return;
  asking = canLeave().finally(() => (asking = undefined));
  void reply((await asking) ? 'yes' : 'no');
}
async function canLeave() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  const dirty = dirtyDocuments();
  if (dirty.length) {
    const [{ name }] = dirty;
    const answer = await ask({
      title:
        dirty.length === 1
          ? `¿Guardar los cambios de «${name}» antes de salir?`
          : `¿Guardar los cambios de ${dirty.length} proyectos antes de salir?`,
      text:
        dirty.length === 1
          ? 'Si no los guardas, se perderán.'
          : `Si no los guardas, se perderán: ${dirty.map((doc) => doc.name).join(', ')}.`,
      choices: [
        { id: 'save', label: 'Guardar y salir', kind: 'primary' },
        { id: 'discard', label: 'Salir sin guardar', kind: 'danger' },
        { id: 'cancel', label: 'Cancelar' },
      ],
    });
    if (answer === 'save') {
      for (const { id } of dirty) {
        activate(id);
        if (!(await save())) return false;
      }
    } else if (answer === 'discard') {
      leaving = true;
      await storage.writeDrafts([], [...drafted.keys()]).catch(() => {});
    } else return false;
  }
  await flushDrafts();
  await writing;
  return true;
}

/* ------------------------------------------------------ Guardar y abrir --- */

export async function save(as = false) {
  // Terminar de escribir un texto cuenta como parte de lo que se guarda.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  const doc = activeDocument();
  if (!doc || workspace.get().saving) return false;
  workspace.set({ saving: true, failure: '' });
  try {
    return await write(doc, { as });
  } catch (error) {
    if (!isCancel(error)) setFailure(message(error, 'No se pudo guardar el proyecto.'));
    return false;
  } finally {
    workspace.set({ saving: false });
  }
}
interface SaveOptions extends WriteOptions {
  /** Reemplazar lo que haya guardado otra ventana. */
  overSaved?: boolean;
}
/** Escribe el archivo y la copia de este equipo. Antes de tapar otra versión, pregunta. */
async function write(doc: ProjectDocument, options: SaveOptions): Promise<boolean> {
  const { id, name } = doc;
  const current = { ...withView(doc), updatedAt: Date.now() };
  const known = workspace.get().recents.find((item) => item.id === id);
  const summary = storage.summarize(current, known?.thumbnail);
  try {
    await writeProject(current, options);
    await storage.saveProject(current, summary, options.overSaved ? null : versions.get(id));
  } catch (error) {
    if (error instanceof FileChanged) {
      const answer = await ask({
        title: `El archivo de «${name}» ha cambiado fuera de NODRA`,
        text: 'Lo ha modificado otro programa u otro equipo después de abrirlo aquí. Si lo reemplazas, se pierden esos cambios.',
        choices: [
          { id: 'as', label: 'Guardar como…', kind: 'primary' },
          { id: 'replace', label: 'Reemplazar', kind: 'danger' },
          { id: 'cancel', label: 'Cancelar' },
        ],
      });
      if (answer === 'as') return write(doc, { ...options, as: true });
      return answer === 'replace' && write(doc, { ...options, overFile: true });
    }
    if (error instanceof storage.SavedElsewhere) {
      const answer = await ask({
        title: `«${name}» se ha guardado también en otra ventana`,
        text: 'Aquella versión y esta tienen cambios distintos. Puedes conservar las dos o quedarte solo con esta.',
        choices: [
          { id: 'both', label: 'Conservar las dos', kind: 'primary' },
          { id: 'replace', label: 'Quedarme con esta', kind: 'danger' },
          { id: 'cancel', label: 'Cancelar' },
        ],
      });
      if (answer === 'both') {
        const copy = splitDocument(doc, `${name} (copia)`);
        adoptView({ ...withView(doc), id: copy.id });
        return write(copy, options);
      }
      return answer === 'replace' && write(doc, { ...options, overSaved: true });
    }
    throw error;
  }
  versions.set(id, current.updatedAt);
  // Lo que se haya cambiado mientras se guardaba parte ya de esta versión.
  if (drafted.has(id)) drafted.set(id, doc);
  workspace.set((state) => ({
    saved: { ...state.saved, [id]: doc },
    recents: [summary, ...state.recents.filter((item) => item.id !== id)],
  }));
  void flushDrafts();
  void refreshThumbnail(current);
  return true;
}
async function refreshThumbnail(doc: ProjectDocument) {
  try {
    const thumbnail = await projectThumbnail(doc);
    await storage.saveThumbnail(doc.id, thumbnail);
    workspace.set((state) => ({
      recents: state.recents.map((item) => (item.id === doc.id ? { ...item, thumbnail } : item)),
    }));
  } catch {
    /* La miniatura es un adorno: sin ella se ve el nombre y el tamaño. */
  }
}

function show({ project, repaired, dropped }: LoadedProject) {
  adoptView(project);
  openDocument(project, { saved: true });
  if (dropped)
    toast(
      `El archivo tenía daños: ${dropped} ${dropped === 1 ? 'capa no se ha podido' : 'capas no se han podido'} recuperar.`
    );
  else if (repaired)
    toast(`Se han reparado datos dañados en ${repaired} ${repaired === 1 ? 'capa' : 'capas'}.`);
}
/** Copia en este equipo lo que se abre, para que aparezca en Inicio. */
async function keep(project: ProjectDocument) {
  const { id, updatedAt } = project;
  const summary = storage.summarize(project);
  await storage.saveProject(project, summary, versions.get(id));
  versions.set(id, updatedAt);
  workspace.set((state) => ({
    recents: [summary, ...state.recents.filter((item) => item.id !== id)],
  }));
  void refreshThumbnail(project);
}
async function load(id: string) {
  const loaded = await storage.loadProject(id);
  versions.set(id, loaded.project.updatedAt);
  return loaded;
}

export async function openFile() {
  try {
    await openPicked(await pickProject());
  } catch (error) {
    if (!isCancel(error)) toast(message(error, 'No se pudo abrir el archivo.'));
  }
}
async function openPicked({ name, text, file }: Awaited<ReturnType<typeof pickProject>>) {
  const owner = file && (await ownerOf(file));
  if (owner && workspace.get().documents.some((doc) => doc.id === owner)) {
    activate(owner);
    toast('Ese archivo ya estaba abierto.');
  } else await openText(text, name, file, owner);
}

/** Lo que manda Windows al abrir un archivo con doble clic. */
interface FromWindows {
  name: string;
  text: string;
  file: string;
  stamp: string;
  error?: string;
}
let opening: Promise<unknown> = Promise.resolve();
/** Los archivos se abren de uno en uno, en el orden en que llegan. */
function openFromWindows({ name, text, file, stamp, error }: FromWindows) {
  opening = opening.then(async () => {
    if (error) return toast(error);
    await free();
    // Lo que se estaba escribiendo en el lienzo se guarda antes de cambiar de pestaña.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    leaveWeb();
    await openPicked({ name, text, file: { ref: file, stamp } });
  });
  opening = opening.catch(() => toast('No se pudo abrir el archivo.'));
}
/** Una revisión o una pregunta a medias se terminan antes. Otra ventana abierta se cierra. */
function free() {
  const busy = () => {
    const type = ui.get().dialog?.type;
    return type === 'review' || type === 'ask';
  };
  if (!busy()) {
    closeDialog();
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    const stop = watch(
      ui,
      (s) => s.dialog,
      () => {
        if (busy()) return;
        stop();
        resolve();
      }
    );
  });
}
/** Abre un proyecto escrito. Si su archivo ya se conocía, ocupa el mismo sitio en Inicio. */
export async function openText(text: string, name: string, file?: ProjectFile, owner?: string) {
  try {
    const { project, ...loaded } = parseProject(text, name);
    const free = owner && (await storage.savedAt(owner).catch(() => 0)) === versions.get(owner);
    const doc = { ...project, id: free ? owner : project.id, updatedAt: Date.now() };
    if (file) attachFile(doc.id, file);
    show({ project: doc, ...loaded });
    await keep(doc).catch(() =>
      setFailure('El proyecto está abierto, pero no se pudo guardar una copia en este equipo.')
    );
  } catch (error) {
    toast(isProjectError(error) ? error.message : 'No se pudo abrir el archivo.');
  }
}

export async function openRecent({ id, name }: ProjectSummary) {
  if (workspace.get().documents.some((doc) => doc.id === id)) return activate(id);
  try {
    show(await load(id));
  } catch (error) {
    const raw = await storage.readRaw(id).catch(() => null);
    const answer = await ask({
      title: `No se puede abrir «${name}»`,
      text: `${message(error, 'Los datos guardados están dañados.')} Puedes descargar lo que queda para intentar rescatarlo.`,
      choices: [
        ...(raw ? [{ id: 'download', label: 'Descargar datos', kind: 'primary' as const }] : []),
        { id: 'close', label: 'Cerrar' },
      ],
    });
    if (answer === 'download')
      download(JSON.stringify(raw), fileName(name, ' (dañado).json'), 'application/json');
  }
}

export function newDocument(values: {
  name: string;
  presetId: string;
  width: number;
  height: number;
  background: string;
}) {
  const { name, presetId, width, height, background } = values;
  const doc = createProject({
    name: name.trim() || 'Proyecto sin título',
    presetId,
    artboardWidth: width,
    artboardHeight: height,
    background,
    nodes: [starterFrame(width, height, background)],
  });
  openDocument(doc, { saved: true });
}

/** Cierra una pestaña. Devuelve falso si la persona prefiere seguir con ella. */
export async function closeTab(id: string) {
  const doc = workspace.get().documents.find((d) => d.id === id);
  if (!doc || workspace.get().saving) return false;
  if (isDirty(doc)) {
    const answer = await ask({
      title: `¿Guardar los cambios de «${doc.name}»?`,
      text: 'Si no los guardas, se perderán al cerrar la pestaña.',
      choices: [
        { id: 'save', label: 'Guardar', kind: 'primary' },
        { id: 'discard', label: 'No guardar', kind: 'danger' },
        { id: 'cancel', label: 'Cancelar' },
      ],
    });
    if (answer === 'save') {
      activate(id);
      if (!(await save())) return false;
    } else if (answer !== 'discard') return false;
  }
  removeDocument(id);
  void flushDrafts();
  return true;
}

export async function deleteRecent({ id, name }: ProjectSummary) {
  const answer = await ask({
    title: `¿Eliminar «${name}» de este equipo?`,
    text: 'No se puede deshacer. Si lo guardaste también como archivo, el archivo no se borra.',
    choices: [
      { id: 'delete', label: 'Eliminar', kind: 'danger' },
      { id: 'cancel', label: 'Cancelar' },
    ],
  });
  if (answer !== 'delete') return;
  removeDocument(id);
  try {
    await storage.deleteProject(id);
    drafted.delete(id);
    versions.delete(id);
    workspace.set((state) => ({ recents: state.recents.filter((item) => item.id !== id) }));
  } catch {
    setFailure('No se pudo eliminar el proyecto.');
  }
}
