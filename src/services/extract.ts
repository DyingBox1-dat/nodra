import type { CanvasNode } from '../types/editor';
import { bounds } from '../core/geometry';
import { createNode } from '../core/node';
import { overlap, type Rect } from './detection';
import { loadImage, nodesNear, renderCanvas, surface } from './render';
import { around, removeMatte, type Ground } from './shape';

export type Repair = 'auto' | 'color' | 'transparent' | 'brush';

function shape(ctx: CanvasRenderingContext2D, r: Rect, ellipse: boolean) {
  ctx.beginPath();
  if (ellipse)
    ctx.ellipse(
      r.x + r.width / 2,
      r.y + r.height / 2,
      r.width / 2,
      r.height / 2,
      0,
      0,
      Math.PI * 2
    );
  else ctx.rect(r.x, r.y, r.width, r.height);
}

/** La zona elegida y 3 píxeles más por cada lado, tal como se ve en el lienzo. */
async function pixels(nodes: CanvasNode[], { x, y, width, height }: Rect, markup = false) {
  const area = { x: x - 3, y: y - 3, width: width + 6, height: height + 6 };
  const canvas = await renderCanvas(nodesNear(nodes, area), { ...area, markup });
  return canvas.getContext('2d', { willReadFrequently: true })!;
}

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0').toUpperCase();
export async function samplePoint(nodes: CanvasNode[], x: number, y: number) {
  const ctx = await pixels(
    nodes,
    { x: Math.floor(x), y: Math.floor(y), width: 1, height: 1 },
    true
  );
  const [r, g, b, a] = ctx.getImageData(3, 3, 1, 1).data;
  if (!a) throw Error('Elige un píxel visible.');
  return hex((r << 16) | (g << 8) | b);
}

// La máscara viaja con la capa y conserva la imagen original y el historial.
async function cut(node: CanvasNode, r: Rect, ellipse: boolean) {
  if (!node.visible || !overlap(bounds([node]), r)) return node;
  if (node.locked && !node.referenceLocked) throw Error('Desbloquea la capa antes de cortar.');
  const w = Math.max(1, Math.round(node.width)),
    h = Math.max(1, Math.round(node.height));
  if (w * h > 24000000 || Math.max(w, h) > 16384) throw Error('Capa demasiado grande para cortar.');
  const ctx = surface(w, h);
  if (node.cutMask) ctx.drawImage(await loadImage(node.cutMask), 0, 0, w, h);
  else {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.translate(w / 2, h / 2);
  ctx.scale(w / node.width, h / node.height);
  ctx.rotate((-node.rotation * Math.PI) / 180);
  ctx.translate(-node.x - node.width / 2, -node.y - node.height / 2);
  ctx.globalCompositeOperation = 'destination-out';
  shape(ctx, r, ellipse);
  ctx.fill();
  return { ...node, cutMask: ctx.canvas.toDataURL() };
}

/** Tapa el hueco con lo que debía de haber detrás: un color liso o una transición. */
function repairNode(r: Rect, ellipse: boolean, ground: Ground | null, color: string) {
  const name = 'Reparación de fondo';
  if (!ground || ground.flat >= 0)
    return createNode(ellipse ? 'ellipse' : 'rectangle', {
      ...r,
      name,
      fill: ground ? hex(ground.flat) : color,
      fillAlpha: 100,
    });
  const { width: naturalWidth, height: naturalHeight } = r;
  const ctx = surface(naturalWidth, naturalHeight);
  const image = ctx.createImageData(naturalWidth, naturalHeight);
  for (let y = 0; y < naturalHeight; y++)
    for (let x = 0; x < naturalWidth; x++)
      image.data.set([...ground.at(x + 3, y + 3), 255], (y * naturalWidth + x) * 4);
  ctx.putImageData(image, 0, 0);
  if (ellipse) {
    ctx.globalCompositeOperation = 'destination-in';
    shape(ctx, { ...r, x: 0, y: 0 }, true);
    ctx.fill();
  }
  const content = { imageUrl: ctx.canvas.toDataURL() };
  return createNode('image', { ...r, name, naturalWidth, naturalHeight, content });
}

export async function extractArea(
  nodes: CanvasNode[],
  r: Rect,
  ellipse: boolean,
  repair: Repair | 'copy',
  color: string
) {
  const { width: w, height: h } = r;
  const source = await pixels(nodes, r);
  const clip = surface(w, h);
  clip.drawImage(source.canvas, -3, -3);
  const ground =
    repair === 'auto'
      ? around(source.getImageData(0, 0, w + 6, h + 6), { ...r, x: 3, y: 3 }, 2)
      : null;
  if (ground) {
    const data = clip.getImageData(0, 0, w, h);
    if (removeMatte(data, (x, y) => ground.at(x + 3, y + 3))) clip.putImageData(data, 0, 0);
  }
  if (ellipse) {
    clip.globalCompositeOperation = 'destination-in';
    shape(clip, { ...r, x: 0, y: 0 }, true);
    clip.fill();
  }
  if (!clip.getImageData(0, 0, w, h).data.some((value, i) => i % 4 === 3 && value > 0))
    throw Error('La selección está vacía.');
  const piece = createNode('image', {
    ...r,
    name: 'Recorte',
    naturalWidth: w,
    naturalHeight: h,
    aspectLocked: true,
    content: { imageUrl: clip.canvas.toDataURL() },
  });
  const next: CanvasNode[] = [];
  if (repair === 'copy') next.push(...nodes);
  else {
    const opaque = !!ground || repair === 'color';
    // El borde de la máscara y el de la reparación no deben interpolarse
    // en el mismo píxel. Mantener el solape dentro de la selección.
    const inset = opaque ? Math.min(2, (w - 1) / 2, (h - 1) / 2) : 0;
    const hole = { x: r.x + inset, y: r.y + inset, width: w - 2 * inset, height: h - 2 * inset };
    for (const n of nodes) next.push(await cut(n, hole, ellipse));
    if (opaque) next.push(repairNode(r, ellipse, ground, color));
  }
  return [...next, piece];
}
