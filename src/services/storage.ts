import type { CanvasNode, ProjectDocument, ProjectSummary } from '../types/editor';
import { fingerprint } from '../core/fingerprint';
import { countLayers } from '../core/layers';
import { createProject, normalizeProject, swapImages, type LoadedProject } from '../core/project';

/**
 * Proyectos guardados en este equipo. Las imágenes van aparte y se escriben una
 * sola vez: guardar cada pocos segundos no vuelve a copiar la captura.
 */
const DB = 'nodra_workspace';
const STORES = ['projects', 'summaries', 'drafts', 'images', 'meta'] as const;
/** Versiones anteriores. Se copian sin modificarlas, por si hay que volver atrás. */
const OLD_DBS = ['nodra_db', 'trazar_studio_db'];

type Stored = ProjectDocument & { images: string[] };
type Rows = Record<string, unknown>;

const wait = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
const finished = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Escritura interrumpida'));
  });

let opened: IDBDatabase | null = null;
let opening: Promise<IDBDatabase> | null = null;
function open() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      for (const name of STORES)
        request.result.createObjectStore(name, name === 'images' ? undefined : { keyPath: 'id' });
    };
    request.onsuccess = () => {
      opened = request.result;
      opened.onclose = opened.onversionchange = () => {
        opened?.close();
        opened = opening = null;
      };
      resolve(opened);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () =>
      reject(new Error('Otra ventana de NODRA impide abrir los proyectos.'));
  }).catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

const fingerprints = new Map<string, string>();
const written = new Set<string>();

function pack(project: ProjectDocument) {
  const images = new Map<string, string>();
  const data = swapImages(project, (value) => {
    let id = fingerprints.get(value);
    if (!id) fingerprints.set(value, (id = fingerprint(value)));
    images.set(id, value);
    return '@' + id;
  });
  return { row: { ...data, images: [...images.keys()] } satisfies Stored, images };
}
function putImages(tx: IDBTransaction, images: Map<string, string>) {
  const store = tx.objectStore('images');
  for (const [id, data] of images) {
    if (!written.has(id)) store.put(data, id);
    else {
      // Otra ventana puede haber limpiado una imagen que esta ya había escrito.
      const known = store.getKey(id);
      known.onsuccess = () => known.result === undefined && store.put(data, id);
    }
  }
}
const remember = (images: Map<string, string>) => {
  for (const id of images.keys()) written.add(id);
};

async function unpack(row: Rows, tx: IDBTransaction): Promise<Rows> {
  const ids = Array.isArray(row.images) ? (row.images as string[]) : [];
  const store = tx.objectStore('images');
  const values = await Promise.all(ids.map((id) => wait(store.get(id))));
  const images = Object.fromEntries(ids.map((id, i) => [id, values[i]]));
  ids.forEach((id, i) => {
    if (typeof values[i] !== 'string') return;
    fingerprints.set(values[i], id);
    written.add(id);
  });
  return { ...row, images };
}

export function summarize(project: ProjectDocument, thumbnail?: string): ProjectSummary {
  const { id, name, artboardWidth, artboardHeight, updatedAt } = project;
  return {
    id,
    name,
    artboardWidth,
    artboardHeight,
    updatedAt,
    layers: countLayers(project.nodes),
    ...(thumbnail && { thumbnail }),
  };
}

/* ------------------------------------------------------------- Proyectos --- */

export async function listProjects() {
  const db = await open();
  const list = (await wait(
    db.transaction('summaries').objectStore('summaries').getAll()
  )) as ProjectSummary[];
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Otra ventana ha guardado el proyecto y esta no tiene esos cambios. */
export class SavedElsewhere extends Error {}

/**
 * Guarda el proyecto y retira su borrador en la misma escritura. `known` es la fecha de la
 * última versión que conoce esta ventana; con `null` se reemplaza la que haya.
 */
export async function saveProject(
  project: ProjectDocument,
  summary: ProjectSummary,
  known?: number | null
) {
  const db = await open();
  const { row, images } = pack(project);
  const tx = db.transaction(['projects', 'summaries', 'drafts', 'images'], 'readwrite');
  const summaries = tx.objectStore('summaries');
  if (known !== null) {
    const now = (await wait(summaries.get(project.id))) as ProjectSummary | undefined;
    if (now && now.updatedAt !== known) throw new SavedElsewhere();
  }
  putImages(tx, images);
  tx.objectStore('projects').put(row);
  summaries.put(summary);
  const drafts = tx.objectStore('drafts');
  const draft = drafts.get(draftKey(project.id));
  // Un borrador posterior tiene cambios hechos mientras se guardaba.
  draft.onsuccess = () =>
    draft.result?.updatedAt <= project.updatedAt && drafts.delete(draftKey(project.id));
  await finished(tx);
  remember(images);
}
/** Fecha de la última versión guardada, también si la guardó otra ventana. */
export async function savedAt(id: string) {
  const db = await open();
  const row = await wait(db.transaction('summaries').objectStore('summaries').get(id));
  return (row as ProjectSummary | undefined)?.updatedAt;
}
export async function saveThumbnail(id: string, thumbnail: string) {
  const db = await open();
  const tx = db.transaction('summaries', 'readwrite');
  const store = tx.objectStore('summaries');
  const request = store.get(id);
  request.onsuccess = () => request.result && store.put({ ...request.result, thumbnail });
  await finished(tx);
}

/** Datos tal como están guardados, para poder rescatarlos si no se pueden leer. */
export async function readRaw(id: string): Promise<Rows | null> {
  const db = await open();
  const tx = db.transaction(['projects', 'images']);
  const row = (await wait(tx.objectStore('projects').get(id))) as Rows | undefined;
  return row ? unpack(row, tx) : null;
}
export async function loadProject(id: string): Promise<LoadedProject> {
  const raw = await readRaw(id);
  if (!raw) throw new Error('El proyecto ya no está guardado en este equipo.');
  return normalizeProject(raw);
}
export async function deleteProject(id: string) {
  const db = await open();
  const tx = db.transaction(['projects', 'summaries', 'drafts'], 'readwrite');
  for (const store of ['projects', 'summaries']) tx.objectStore(store).delete(id);
  tx.objectStore('drafts').delete(draftKey(id));
  await finished(tx);
}

/* ---------------------------------------------------------------- Piezas --- */

/** Una pieza guardada para usarla en cualquier proyecto. */
export interface Piece {
  id: string;
  name: string;
  node: CanvasNode;
  thumbnail: string;
  createdAt: number;
}
/*
 * Van en «meta» y no en un almacén propio: así no cambia la versión de la base y una versión
 * anterior de NODRA puede seguir abriendo los proyectos.
 */
const PIECE = 'pieza:';
const pieces = () => IDBKeyRange.bound(PIECE, PIECE + '\uffff');

export async function savePiece({ id, name, node, thumbnail, createdAt }: Piece) {
  const db = await open();
  const { row, images } = pack(createProject({ nodes: [node] }));
  const tx = db.transaction(['meta', 'images'], 'readwrite');
  putImages(tx, images);
  tx.objectStore('meta').put({
    id: PIECE + id,
    name,
    thumbnail,
    createdAt,
    nodes: row.nodes,
    images: row.images,
  });
  await finished(tx);
  remember(images);
}
/** Las más nuevas primero. Una que no se pueda leer no esconde las demás. */
export async function listPieces() {
  const db = await open();
  const tx = db.transaction(['meta', 'images']);
  const rows = (await wait(tx.objectStore('meta').getAll(pieces()))) as Rows[];
  const found: Piece[] = [];
  for (const row of await Promise.all(rows.map((row) => unpack(row, tx)))) {
    try {
      const { project } = normalizeProject(row);
      const { id, name, thumbnail, createdAt } = row as unknown as Piece;
      if (project.nodes[0])
        found.push({
          id: id.slice(PIECE.length),
          name,
          thumbnail,
          createdAt,
          node: project.nodes[0],
        });
    } catch {
      /* Dañada: se queda guardada, sin enseñarse. */
    }
  }
  return found.sort((a, b) => b.createdAt - a.createdAt);
}
export async function deletePiece(id: string) {
  const db = await open();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').delete(PIECE + id);
  await finished(tx);
}

/* ---------------------------------------------------------- Recuperación --- */

/** Un proyecto con cambios sin guardar. */
export interface Draft {
  project: ProjectDocument;
  /** Fecha de la versión guardada de la que parte, si se había guardado alguna vez. */
  base?: number;
}
type DraftRow = Stored & { project: string; owner: string; base?: number };

/** Identifica esta ventana. Mientras siga abierta, sus borradores son solo suyos. */
const WINDOW_ID = crypto.randomUUID();
const LOCK = 'nodra-ventana-';
const draftKey = (project: string, owner: string = WINDOW_ID) => owner + '/' + project;
if (typeof navigator !== 'undefined' && navigator.locks)
  void navigator.locks.request(LOCK + WINDOW_ID, () => new Promise(() => {})).catch(() => {});

async function otherWindows() {
  try {
    const { held = [] } = await navigator.locks.query();
    return held
      .map(({ name = '' }) => name)
      .filter((name) => name.startsWith(LOCK) && name !== LOCK + WINDOW_ID)
      .map((name) => name.slice(LOCK.length));
  } catch {
    // Sin Web Locks no se distinguen ventanas: se recupera todo.
    return [];
  }
}
/** Avisa si alguna de las ventanas que hay abiertas termina de cerrarse antes de ese tiempo. */
export async function onWindowClosed(limit: number, closed: () => void) {
  for (const id of await otherWindows())
    navigator.locks
      .request(LOCK + id, { signal: AbortSignal.timeout(limit) }, () => {})
      .then(closed, () => {});
}

/** Borradores de otra ventana que ya están en esta: se borran al escribir los de aquí. */
const adopted = new Set<string>();
export const adoptDraft = (key: string) => void adopted.add(key);

/** Cambios sin guardar que dejaron las ventanas que ya no están abiertas. */
export async function abandonedDrafts() {
  const others = new Set(await otherWindows());
  const db = await open();
  const tx = db.transaction(['drafts', 'images']);
  const rows = ((await wait(tx.objectStore('drafts').getAll())) as DraftRow[]).filter(
    ({ id, owner }) => owner !== WINDOW_ID && !others.has(owner) && !adopted.has(id)
  );
  const drafts: (Draft & { key: string })[] = [];
  let damaged = 0;
  for (const raw of await Promise.all(rows.map((row) => unpack({ ...row }, tx)))) {
    try {
      const { project } = normalizeProject({ ...raw, id: raw.project });
      drafts.push({ key: raw.id as string, project, base: raw.base as number | undefined });
    } catch {
      damaged++;
    }
  }
  return { drafts, damaged };
}

function putDrafts(tx: IDBTransaction, drafts: Draft[], owner?: string) {
  const all = new Map<string, string>();
  for (const { project, base } of drafts) {
    const { row, images } = pack(project);
    putImages(tx, images);
    tx.objectStore('drafts').put({
      ...row,
      id: draftKey(project.id, owner),
      project: project.id,
      owner: owner ?? WINDOW_ID,
      base,
      updatedAt: Date.now(),
    });
    for (const [id, data] of images) all.set(id, data);
  }
  return all;
}
/** Escribe de una vez los borradores que cambiaron y quita los que sobran. */
export async function writeDrafts(changed: Draft[], removed: string[]) {
  const old = [...adopted];
  if (!changed.length && !removed.length && !old.length) return;
  // Con la base ya abierta, la petición sale en el acto aunque se esté cerrando la ventana.
  const db = opened ?? (await open());
  const tx = db.transaction(['drafts', 'images'], 'readwrite');
  const images = putDrafts(tx, changed);
  for (const key of [...removed.map((id) => draftKey(id)), ...old])
    tx.objectStore('drafts').delete(key);
  await finished(tx);
  for (const key of old) adopted.delete(key);
  remember(images);
}

/* --------------------------------------------------------- Mantenimiento --- */

/** Borra las imágenes que ya no usa ningún proyecto, borrador ni pieza. */
export async function cleanImages() {
  const db = await open();
  const tx = db.transaction(['projects', 'drafts', 'meta', 'images'], 'readwrite');
  const used = new Set<string>();
  for (const name of ['projects', 'drafts', 'meta'])
    for (const row of (await wait(tx.objectStore(name).getAll())) as Stored[])
      for (const id of row.images ?? []) used.add(id);
  const store = tx.objectStore('images');
  for (const id of (await wait(store.getAllKeys())) as string[])
    if (!used.has(id)) {
      store.delete(id);
      written.delete(id);
    }
  await finished(tx);
}

export interface OldSession {
  tabs: string[];
  active: string | null;
  theme?: string;
  accentId?: string;
}

/**
 * Trae los proyectos de una versión anterior la primera vez. Devuelve la sesión
 * que tenía abierta y cuántos proyectos no se han podido leer.
 */
export async function importOldProjects() {
  const db = await open();
  const done = await wait(db.transaction('meta').objectStore('meta').get('importado'));
  if (done) return null;
  let session: OldSession | null = null;
  let failed = 0;
  let found = 0;
  const names = new Set((await indexedDB.databases?.())?.map((item) => item.name) ?? []);
  for (const name of OLD_DBS) {
    if (found || !names.has(name)) continue;
    const old = await wait(indexedDB.open(name));
    try {
      if (!old.objectStoreNames.contains('projects') || !old.objectStoreNames.contains('session'))
        continue;
      const before = old.transaction(['projects', 'session']);
      const [projects, current, recovery] = await Promise.all([
        wait(before.objectStore('projects').getAll()),
        wait(before.objectStore('session').get('current')),
        wait(before.objectStore('session').get('recovery')),
      ]);
      for (const raw of projects as Rows[]) {
        try {
          const { project } = normalizeProject({ ...raw, version: 1 });
          await saveProject(project, summarize(project), null);
          found++;
        } catch {
          failed++;
        }
      }
      const drafts: Draft[] = [];
      for (const raw of (recovery?.documents ?? []) as Rows[]) {
        try {
          drafts.push(normalizeProject({ ...raw, version: 1 }));
        } catch {
          failed++;
        }
      }
      const tx = db.transaction(['drafts', 'images'], 'readwrite');
      putDrafts(tx, drafts, 'version-anterior');
      await finished(tx);
      if (current)
        session = {
          tabs: Array.isArray(current.openTabIds) ? current.openTabIds : [],
          active: current.activeTabId ?? null,
          theme: current.theme,
          accentId: current.accentId,
        };
    } finally {
      old.close();
    }
  }
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ id: 'importado', at: Date.now() });
  await finished(tx);
  return { session, failed };
}
