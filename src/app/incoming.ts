import type { CapturedScreenshot } from '../types/editor';
import { decodeImage } from '../services/capture';
import { pickFile } from '../services/files';
import { isCancel } from '../services/host';
import { imagePalette } from '../services/palette';
import { newId } from '../core/ids';
import { openText } from '../state/session';
import { screenshot } from '../services/page';
import { closeDialog, leaveWeb, openDialog, setMode, toast, ui } from '../state/ui';
import { web } from '../state/web';
import { activeDocument, committedSelection, placeCapture, workspace } from '../state/workspace';

/* Imágenes y proyectos que llegan pegados, soltados o elegidos. */

const read = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });

async function captureOf(dataUrl: string, name: string): Promise<CapturedScreenshot> {
  const image = await decodeImage(dataUrl);
  const { naturalWidth, naturalHeight } = image;
  return {
    id: newId('captura'),
    name: name.replace(/\.\w+$/, '') || 'Captura',
    dimensions: `${naturalWidth} × ${naturalHeight}`,
    naturalWidth,
    naturalHeight,
    createdAt: new Date().toLocaleDateString('es'),
    dataUrl,
    palette: imagePalette(image),
  };
}

/** Lleva la imagen a la revisión de regiones o la coloca en el proyecto abierto. */
export async function importImage(file: File) {
  try {
    const capture = await captureOf(await read(file), file.name);
    leaveWeb();
    const { home } = workspace.get();
    if (home || !activeDocument() || ui.get().mode === 'captura')
      openDialog({ type: 'review', capture, staged: !home && !!activeDocument() });
    else {
      placeCapture(capture);
      ui.set({ leftTab: 'capturas' });
      toast('Imagen añadida al lienzo. Usa «Detectar regiones» para separarla en capas.');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    toast(
      /^(Usa |No se pudo leer)/.test(message)
        ? message
        : 'No se pudo abrir la imagen. Comprueba que sea PNG, JPG, WebP o SVG.'
    );
  }
}
/** Congela lo que se ve en la web conectada y lo lleva a la revisión de regiones. */
export async function captureWeb() {
  const { title, url } = web.get();
  try {
    const capture = await captureOf(await screenshot(), title || url);
    setMode('captura');
    openDialog({ type: 'review', capture, staged: false });
  } catch {
    toast('No se pudo capturar la web. Prueba otra vez cuando termine de cargar.');
  }
}
/** Va directo a elegir el archivo: en Inicio ya se explica que también se puede pegar o soltar. */
export async function pickImage() {
  try {
    await importImage(await pickFile('image/*'));
  } catch (error) {
    if (!isCancel(error)) toast('No se pudo abrir la imagen.');
  }
}

/** Abre el primer archivo que NODRA sepa leer. */
export async function importFiles(files: File[]) {
  const image = files.find((file) => file.type.startsWith('image/'));
  const project = files.find((file) => /\.(json|nodra)$/i.test(file.name));
  if (image) {
    closeDialog();
    await importImage(image);
  } else if (project) {
    closeDialog();
    await openText(await project.text(), project.name);
  } else if (files.length) toast('NODRA abre imágenes y proyectos en formato JSON.');
}

/** Detecta las regiones de la imagen elegida o, si no hay, de la última captura. */
export function reviewSelection() {
  const doc = activeDocument();
  if (!doc) return openDialog({ type: 'capture' });
  const { primary } = committedSelection();
  const isSource = !!doc.source && primary?.id === doc.nodes[0]?.id;
  const url = primary?.type === 'image' && !isSource ? primary.content?.imageUrl : undefined;
  const capture: CapturedScreenshot | undefined = url
    ? (doc.captures.find((c) => c.dataUrl === url) ?? {
        id: newId('captura'),
        name: primary!.name,
        dataUrl: url,
        naturalWidth: primary!.naturalWidth ?? primary!.width,
        naturalHeight: primary!.naturalHeight ?? primary!.height,
        dimensions: '',
        createdAt: new Date().toLocaleDateString('es'),
        palette: primary!.extractedPalette ?? [],
      })
    : (doc.captures.find((c) => c.id === doc.source?.captureId) ?? doc.captures[0]);
  if (capture) openDialog({ type: 'review', capture, staged: false });
  else {
    setMode('captura');
    openDialog({ type: 'capture' });
  }
}
