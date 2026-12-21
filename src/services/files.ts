import type { ProjectDocument } from '../types/editor';
import { parseProject, serializeProject } from '../utils/projectJson';
import { downloadTextFile } from '../utils/exporters';

type FileHandle = {
  getFile(): Promise<File>;
  createWritable(): Promise<{
    write(text: string): Promise<void>;
    close(): Promise<void>;
    abort(): Promise<void>;
  }>;
};
type Reply = { id: string; error?: string; cancelled?: boolean; text: string; name: string };
type Host = {
  postMessage(message: unknown): void;
  addEventListener(event: 'message', listener: (e: MessageEvent<Reply>) => void): void;
  removeEventListener(event: 'message', listener: (e: MessageEvent<Reply>) => void): void;
};
const platform = window as typeof window & {
  chrome?: { webview?: Host };
  showOpenFilePicker?: (options: unknown) => Promise<FileHandle[]>;
  showSaveFilePicker?: (options: unknown) => Promise<FileHandle>;
};
const host = platform.chrome?.webview;
const handles = new Map<string, FileHandle>();
const types = [{ description: 'Proyecto NODRA', accept: { 'application/json': ['.json'] } }];
export const desktop = !!host;
function request(action: string, id: string, text = '') {
  return new Promise<Reply>((resolve, reject) => {
    const reply = (e: MessageEvent<Reply>) => {
      if (e.data.id !== id) return;
      host!.removeEventListener('message', reply);
      if (e.data.cancelled) reject(new DOMException('Cancelado', 'AbortError'));
      else if (e.data.error) reject(new Error(e.data.error));
      else resolve(e.data);
    };
    host!.addEventListener('message', reply);
    host!.postMessage({ action, id, text });
  });
}
export async function openFile() {
  if (host) {
    const id = crypto.randomUUID();
    const result = await request('open', id);
    return { ...parseProject(result.text, result.name), id };
  }
  if (!platform.showOpenFilePicker) return null;
  const [handle] = await platform.showOpenFilePicker({ types });
  const file = await handle.getFile();
  const doc = parseProject(await file.text(), file.name);
  handles.set(doc.id, handle);
  return doc;
}
export async function writeFile(doc: ProjectDocument, as: boolean) {
  if (!host && !as && !handles.has(doc.id)) return;
  const text = serializeProject(doc);
  if (host) {
    await request(as ? 'saveAs' : 'save', doc.id, text);
    return;
  }
  let handle = as ? undefined : handles.get(doc.id);
  if (!handle) {
    if (!platform.showSaveFilePicker) {
      downloadTextFile(text, 'nodra-proyecto.json', 'application/json');
      return;
    }
    handle = await platform.showSaveFilePicker({ types, suggestedName: 'nodra-proyecto.json' });
  }
  const out = await handle.createWritable();
  try {
    await out.write(text);
    await out.close();
  } catch (error) {
    await out.abort().catch(() => {});
    throw error;
  }
  handles.set(doc.id, handle);
}
