import type { CanvasNode, ProjectDocument } from '../types/editor';
import { bounds, scene } from '../core/geometry';
import { isMarkup, nodeText } from '../core/node';
import { escapeHtml, layerHtml } from '../core/view';

/**
 * Convierte capas en píxeles con el mismo HTML y CSS que dibuja la pantalla.
 * El navegador lo pinta dentro de una imagen, así que coincide al detalle.
 */
export interface RenderArea {
  x?: number;
  y?: number;
  width: number;
  height: number;
  /** Píxeles por cada unidad del lienzo. */
  scale?: number;
  background?: string;
  /** Incluir anotaciones y bocetos de pincel. */
  markup?: boolean;
}

/** Un lienzo con más píxeles que estos puede fallar o quedarse en blanco. */
const MAX_SIDE = 16384;
const MAX_PIXELS = 120_000_000;

export function withoutMarkup(nodes: CanvasNode[]): CanvasNode[] {
  return nodes
    .filter((node) => !isMarkup(node))
    .map((node) => (node.children ? { ...node, children: withoutMarkup(node.children) } : node));
}

/* -------------------------------------------------------------- Fuentes --- */

interface Face {
  family: string;
  ranges: [number, number][];
  css: Promise<string>;
}
let faces: Face[] | undefined;

/** Las fuentes incluidas en NODRA, con el archivo dentro del propio texto CSS. */
function bundledFaces() {
  faces ??= [...document.styleSheets].flatMap((sheet) => {
    let rules: CSSRule[];
    try {
      rules = [...sheet.cssRules];
    } catch {
      return [];
    }
    return rules
      .filter((rule) => rule instanceof CSSFontFaceRule)
      .map(({ style, cssText }) => ({
        family: style.getPropertyValue('font-family').replace(/["']/g, ''),
        ranges: [
          ...style.getPropertyValue('unicode-range').matchAll(/([\da-f]+)(?:-([\da-f]+))?/gi),
        ].map(([, from, to]) => [parseInt(from, 16), parseInt(to ?? from, 16)] as [number, number]),
        css: inlineSources(cssText, sheet.href ?? document.baseURI),
      }));
  });
  return faces;
}
async function inlineSources(css: string, base: string) {
  const url = /url\("?([^")]+)"?\)/.exec(css)?.[1];
  if (!url || url.startsWith('data:')) return css;
  const file = await (await fetch(new URL(url, base))).blob();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return css.replace(/url\("?[^")]+"?\)/, `url("${data}")`);
}

/** Solo las fuentes y los juegos de caracteres que de verdad usan estas capas. */
export async function fontCss(nodes: CanvasNode[]) {
  const letters = new Map<string, Set<number>>();
  for (const { node } of scene(nodes).values()) {
    const { label = '' } = node.content ?? {};
    const text = [nodeText(node), node.content?.title ?? '', label, label.toUpperCase()].join('');
    if (!text) continue;
    const family = node.typography.fontFamily;
    const set = letters.get(family) ?? new Set();
    for (const char of text) set.add(char.codePointAt(0)!);
    letters.set(family, set);
  }
  const used = bundledFaces().filter(({ family, ranges }) =>
    [...letters].some(
      ([name, codes]) =>
        name.includes(family) &&
        [...codes].some((code) => ranges.some(([from, to]) => code >= from && code <= to))
    )
  );
  return (await Promise.all(used.map((face) => face.css))).join('');
}

/* ------------------------------------------------------------- Dibujado --- */

export async function loadImage(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}
export function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', { willReadFrequently: true })!;
}

/** Reglas básicas del HTML exportado, para que no dependa de las del navegador. */
export const BASE_CSS = '*{box-sizing:border-box}div,span,p{margin:0}img,svg{vertical-align:top}';

export async function renderCanvas(nodes: CanvasNode[], area: RenderArea) {
  const { x = 0, y = 0, width, height, background, markup = true } = area;
  const scale = Math.min(
    area.scale ?? 1,
    MAX_SIDE / width,
    MAX_SIDE / height,
    Math.sqrt(MAX_PIXELS / (width * height))
  );
  const shown = markup ? nodes : withoutMarkup(nodes);
  const size = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size[0]}" height="${size[1]}" viewBox="${x} ${y} ${width} ${height}">` +
    `<foreignObject x="${x}" y="${y}" width="${width}" height="${height}">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:100%;height:100%;overflow:hidden;-webkit-font-smoothing:antialiased">` +
    `<style>${escapeHtml(BASE_CSS + (await fontCss(shown))).replace(/&quot;/g, '"')}</style>` +
    `<div style="position:absolute;left:${-x}px;top:${-y}px">${shown.map(layerHtml).join('')}</div>` +
    `</div></foreignObject></svg>`;
  // Desde una dirección `data:` el navegador permite volver a leer los píxeles.
  const image = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  const ctx = surface(size[0], size[1]);
  if (background && background !== 'transparent') {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, size[0], size[1]);
  }
  ctx.drawImage(image, 0, 0, size[0], size[1]);
  return ctx.canvas;
}

export function canvasBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('La imagen es demasiado grande.'))),
      type,
      quality
    )
  );
}

/** Capas principales que asoman en una zona, contando hijos, sombras y trazos. */
export function nodesNear(
  nodes: CanvasNode[],
  zone: { x: number; y: number; width: number; height: number }
) {
  const map = scene(nodes);
  const reach = new Map<string, boolean>();
  for (const item of map.values()) {
    const { shadow, strokeWidth } = item.node;
    const extra =
      Math.abs(shadow.x) + Math.abs(shadow.y) + shadow.blur * 2 + shadow.spread + strokeWidth;
    const box = bounds([item.box]);
    if (
      item.visible &&
      box.x - extra < zone.x + zone.width &&
      box.x + box.width + extra > zone.x &&
      box.y - extra < zone.y + zone.height &&
      box.y + box.height + extra > zone.y
    )
      for (let up: typeof item | undefined = item; up && !reach.get(up.node.id); up = up.parent)
        reach.set(up.node.id, true);
  }
  return nodes.filter((node) => reach.get(node.id));
}

/** Imagen pequeña para Inicio. */
export async function projectThumbnail(doc: ProjectDocument) {
  const { nodes, artboardWidth: width, artboardHeight: height, background } = doc;
  const canvas = await renderCanvas(nodes, {
    width,
    height,
    background,
    markup: false,
    scale: Math.min(1, 480 / width, 360 / height),
  });
  return canvas.toDataURL('image/webp', 0.8);
}
