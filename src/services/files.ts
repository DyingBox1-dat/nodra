import type { ProjectDocument } from '../types/editor';
import { fingerprint } from '../core/fingerprint';
import { serializeProject } from '../core/project';
import { desktop, host } from './host';

/** Archivo elegido por la persona y cómo era la última vez que NODRA lo leyó o lo escribió. */
export interface ProjectFile {
  /** Un permiso del navegador o una ficha de Windows. */
  ref: FileSystemFileHandle | string;
  /** Huella del contenido. Si cambia, lo ha escrito otro programa. */
  stamp?: string;
}
interface PickedFile {
  name: string;
  text: string;
  file?: ProjectFile;
}
/** El archivo tiene cambios que no se han hecho en NODRA. */
export class FileChanged extends Error {}

const browser = window as typeof window & {
  showOpenFilePicker?: (options: object) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options: object) => Promise<FileSystemFileHandle>;
};
const types = [
  { description: 'Proyecto NODRA', accept: { 'application/json': ['.nodra', '.json'] } },
];
/** Deja un texto en el portapapeles. Devuelve si se ha podido. */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const KEY = 'nodra-archivos';
/** En Windows se recuerda dónde se guardó cada proyecto aunque se cierre el programa. */
const files = new Map<string, ProjectFile>(desktop ? remembered() : []);
function remembered(): [string, ProjectFile][] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(saved)
      ? saved.filter((item) => typeof item?.[0] === 'string' && typeof item[1]?.ref === 'string')
      : [];
  } catch {
    return [];
  }
}
export function attachFile(id: string, file: ProjectFile) {
  files.delete(id);
  files.set(id, file);
  if (!desktop) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([...files].slice(-200)));
  } catch {
    /* Sin memoria entre sesiones, Windows vuelve a preguntar dónde guardar. */
  }
}

/** Nombre de archivo a partir del nombre del proyecto. */
export function fileName(name: string, extension: string) {
  const clean = name
    .replace(/[\\/:*?"<>|]+/g, ' ')
    // eslint-disable-next-line no-control-regex -- caracteres que Windows no admite
    .replace(/[\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '')
    .slice(0, 80);
  return (clean || 'Proyecto NODRA') + extension;
}

export async function pickProject(): Promise<PickedFile> {
  if (desktop) {
    const { name, text, file, stamp } = await host<{
      name: string;
      text: string;
      file: string;
      stamp: string;
    }>('open');
    return { name, text, file: { ref: file, stamp } };
  }
  if (browser.showOpenFilePicker) {
    const [ref] = await browser.showOpenFilePicker({ types });
    const { name, text } = await contentOf(ref);
    return { name, text, file: { ref, stamp: fingerprint(text) } };
  }
  const file = await pickFile('.nodra,.json,application/json');
  return { name: file.name, text: await file.text() };
}

async function contentOf(ref: FileSystemFileHandle) {
  const file = await ref.getFile();
  return { name: file.name, text: await file.text() };
}

/** Selector clásico, para navegadores sin acceso a archivos y para imágenes. */
export function pickFile(accept: string) {
  return new Promise<File>((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () =>
      input.files?.[0]
        ? resolve(input.files[0])
        : reject(new DOMException('Cancelado', 'AbortError'));
    input.oncancel = () => reject(new DOMException('Cancelado', 'AbortError'));
    input.click();
  });
}

/** Proyecto que ya tiene ese archivo tal como está ahora, si lo hay. */
export async function ownerOf({ ref, stamp }: ProjectFile) {
  for (const [id, known] of [...files].reverse()) {
    if (known.stamp !== stamp) continue;
    if (known.ref === ref) return id;
    if (
      typeof known.ref !== 'string' &&
      typeof ref !== 'string' &&
      (await known.ref.isSameEntry?.(ref))
    )
      return id;
  }
  return undefined;
}

export interface WriteOptions {
  /** Elegir otro archivo. */
  as?: boolean;
  /** Reemplazar el archivo aunque haya cambiado fuera de NODRA. */
  overFile?: boolean;
}
/**
 * Escribe el archivo del proyecto. En el navegador, un proyecto que nunca se ha
 * guardado como archivo se queda solo en este equipo hasta elegir «Guardar como».
 */
export async function writeProject(doc: ProjectDocument, { as, overFile }: WriteOptions) {
  const known = as ? undefined : files.get(doc.id);
  if (!desktop && !as && !known) return;
  const text = serializeProject(doc);
  const name = fileName(doc.name, '.nodra');
  const expected = overFile ? undefined : known?.stamp;
  if (desktop) {
    const saved = await host<{ file: string; stamp: string; changed?: boolean }>('save', {
      ...{ file: known?.ref, expected, name, text },
    });
    if (saved.changed) throw new FileChanged();
    attachFile(doc.id, { ref: saved.file, stamp: saved.stamp });
    return;
  }
  let handle = known?.ref as FileSystemFileHandle | undefined;
  if (!handle) {
    if (!browser.showSaveFilePicker) return download(text, name, 'application/json');
    handle = await browser.showSaveFilePicker({ types, suggestedName: name });
  } else if (expected && fingerprint((await contentOf(handle)).text) !== expected)
    throw new FileChanged();
  const out = await handle.createWritable();
  try {
    await out.write(text);
    await out.close();
  } catch (error) {
    await out.abort().catch(() => {});
    throw error;
  }
  attachFile(doc.id, { ref: handle, stamp: fingerprint(text) });
}

export function download(content: string | Blob, name: string, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(
    typeof content === 'string' ? new Blob([content], { type }) : content
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // La descarga empieza después de esta función: no se puede liberar ya.
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
