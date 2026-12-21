import type { AccentColorId, ProjectDocument, ThemeMode } from '../types/editor';

const DB_NAME = 'nodra_db';
const LEGACY_DB = 'trazar_studio_db'; // Solo lectura para recuperar la versión anterior.
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_SESSION = 'session';

export interface StudioSessionState {
  id: 'current';
  openTabIds: string[];
  activeTabId: string | null;
  theme: ThemeMode;
  accentId: AccentColorId;
  updatedAt: number;
}

function openDatabase(name = DB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = indexedDB.open(name, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SESSION)) {
        db.createObjectStore(STORE_SESSION, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveWorkspace(
  docs: ProjectDocument[],
  session: StudioSessionState
): Promise<boolean> {
  try {
    const db = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([STORE_PROJECTS, STORE_SESSION], 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onerror = tx.onabort = () => reject(tx.error);
        for (const doc of docs) tx.objectStore(STORE_PROJECTS).put(doc);
        tx.objectStore(STORE_SESSION).put(session);
      });
    } finally {
      db.close();
    }
    return true;
  } catch {
    return false;
  }
}

// Copia temporal independiente del último proyecto guardado.
export async function recoveryDrafts(write?: ProjectDocument[]) {
  const db = await openDatabase();
  try {
    return await new Promise<ProjectDocument[]>((resolve, reject) => {
      const tx = db.transaction(STORE_SESSION, write ? 'readwrite' : 'readonly');
      const store = tx.objectStore(STORE_SESSION);
      const request = write
        ? store.put({ id: 'recovery', documents: write })
        : store.get('recovery');
      tx.oncomplete = () => resolve(write ?? request.result?.documents ?? []);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function restoreWorkspace() {
  const session = await loadSessionFromDB();
  const projects = await loadAllProjectsFromDB();
  if (!session && !projects.length && typeof indexedDB !== 'undefined' && indexedDB.databases) {
    try {
      if ((await indexedDB.databases()).some((db) => db.name === LEGACY_DB)) {
        const old = await loadAllProjectsFromDB(LEGACY_DB);
        const previous = await loadSessionFromDB(LEGACY_DB);
        if (old.length) {
          await saveWorkspace(
            old,
            previous ?? {
              id: 'current',
              openTabIds: [old[0].id],
              activeTabId: old[0].id,
              theme: 'dark',
              accentId: 'violet',
              updatedAt: Date.now(),
            }
          );
          return { projects: old, session: previous };
        }
      }
    } catch {
      /* El navegador puede impedir enumerar bases de datos. */
    }
  }
  return { projects, session };
}

async function loadAllProjectsFromDB(name = DB_NAME): Promise<ProjectDocument[]> {
  try {
    const db = await openDatabase(name);
    const list = await new Promise<ProjectDocument[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => resolve((req.result as ProjectDocument[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function deleteProjectFromDB(projectId: string): Promise<boolean> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

async function loadSessionFromDB(name = DB_NAME): Promise<StudioSessionState | null> {
  try {
    const db = await openDatabase(name);
    const session = await new Promise<StudioSessionState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_SESSION, 'readonly');
      const req = tx.objectStore(STORE_SESSION).get('current');
      req.onsuccess = () => resolve((req.result as StudioSessionState) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return session;
  } catch {
    return null;
  }
}
