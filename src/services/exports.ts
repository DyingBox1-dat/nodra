import type { ProjectDocument } from '../types/editor';
import { assistantBrief } from '../core/changes';
import { componentName, generate } from '../core/codegen';
import { canvasBlob, loadImage, renderCanvas, surface, withoutMarkup } from './render';
import { projectSvg } from './svg';
import { dataBlob, zip, type ZipEntry } from './zip';

/** Todo lo que se puede sacar de un proyecto. Cada función devuelve el archivo listo. */
export interface ImageOptions {
  scale?: number;
  /** Incluir notas y bocetos. */
  markup?: boolean;
  /** Dejar transparente el fondo del lienzo. */
  transparent?: boolean;
}
const areaOf = (doc: ProjectDocument, { scale, markup, transparent }: ImageOptions = {}) => ({
  width: doc.artboardWidth,
  height: doc.artboardHeight,
  background: transparent ? 'transparent' : doc.background,
  scale,
  markup: !!markup,
});

export const originalOf = (doc: ProjectDocument) =>
  doc.captures.find((capture) => capture.id === doc.source?.captureId);

export async function exportPng(doc: ProjectDocument, options?: ImageOptions) {
  return canvasBlob(await renderCanvas(doc.nodes, areaOf(doc, options)));
}
export const exportSvg = (doc: ProjectDocument, options?: ImageOptions) =>
  projectSvg(doc.nodes, areaOf(doc, options));

/** La captura sin tocar, al tamaño del lienzo. */
export async function exportOriginal(doc: ProjectDocument) {
  const { artboardWidth: width, artboardHeight: height } = doc;
  const ctx = surface(width, height);
  ctx.drawImage(await loadImage(originalOf(doc)!.dataUrl), 0, 0, width, height);
  return canvasBlob(ctx.canvas);
}
/** Las dos versiones, una al lado de la otra. */
export async function exportComparison(doc: ProjectDocument, options?: ImageOptions) {
  const { artboardWidth: width, artboardHeight: height } = doc;
  const [before, after] = await Promise.all([
    loadImage(originalOf(doc)!.dataUrl),
    renderCanvas(doc.nodes, areaOf(doc, options)),
  ]);
  const ctx = surface(width * 2, height);
  ctx.drawImage(before, 0, 0, width, height);
  ctx.drawImage(after, width, 0, width, height);
  return canvasBlob(ctx.canvas);
}

/** Lo que necesita un asistente de código: qué cambiar, cómo es y cómo debe quedar. */
export async function exportBrief(doc: ProjectDocument, options?: ImageOptions) {
  const files: ZipEntry[] = [{ name: 'cambios.md', content: assistantBrief(doc) }];
  if (originalOf(doc)) files.push({ name: 'antes.png', content: await exportOriginal(doc) });
  files.push({ name: 'despues.png', content: await exportPng(doc, options) });
  return zip(files);
}

/** El código del lienzo. Si usa imágenes, van en una carpeta junto a él. */
export async function exportCode(doc: ProjectDocument, format: 'react-tailwind' | 'html-css') {
  const { name, artboardWidth: width, artboardHeight: height, background } = doc;
  const { code, images } = generate(withoutMarkup(doc.nodes), format, {
    name,
    width,
    height,
    background,
  });
  const html = format === 'html-css';
  const text = html ? page(name, code) : code;
  if (!images.length) return { ending: html ? '.html' : '.tsx', content: new Blob([text]) };
  const files: ZipEntry[] = [
    { name: html ? 'index.html' : componentName(name) + '.tsx', content: text },
  ];
  for (const { path, dataUrl } of images)
    files.push({ name: path, content: await dataBlob(dataUrl) });
  return { ending: html ? ' - web.zip' : ' - componente.zip', content: await zip(files) };
}
const page = (title: string, code: string) => {
  const [markup, style] = code.split('\n\n<style>');
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title.replace(/[<&]/g, '')}</title>
<style>${style}</head>
<body>
${markup}
</body>
</html>
`;
};
