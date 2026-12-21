import type { CanvasNode } from '../types/editor';
import { bounds } from '../utils/geometry';
import { buildProjectSvg } from '../utils/exporters';
import { decodeImage, layer, surface } from './capture';
import { overlap, sampleRing, type Rect, rgb, contrast } from './detection';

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

// Renderizar solo el área elegida y su contorno en coordenadas del documento.
export async function pixels(nodes: CanvasNode[], r: Rect, annotated = false) {
  const { width: w, height: h } = r;
  const svg = buildProjectSvg(nodes, w + 6, h + 6, 'none', annotated).replace(
    'viewBox="0 0 ',
    'viewBox="' + (r.x - 3) + ' ' + (r.y - 3) + ' '
  );
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = await decodeImage(url);
    const ctx = surface(w + 6, h + 6);
    ctx.drawImage(img, 0, 0);
    return ctx;
  } finally {
    URL.revokeObjectURL(url);
  }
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
  if (node.cutMask) ctx.drawImage(await decodeImage(node.cutMask), 0, 0, w, h);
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

// Quitar únicamente el fondo conectado al exterior. Las islas interiores
// (por ejemplo, el relleno de una etiqueta con borde) se conservan.
function removeMatte(data: ImageData, bg: number) {
  const { width: w, height: h, data: pixels } = data;
  const queue = new Int32Array(w * h);
  let tail = 0;
  function clear(i: number) {
    const k = 4 * i;
    if (!pixels[k + 3] || contrast(rgb(pixels, i), bg) > 4) return;
    pixels[k + 3] = 0;
    queue[tail++] = i;
  }
  for (let x = 0; x < w; x++) {
    clear(x);
    clear((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    clear(y * w);
    clear(y * w + w - 1);
  }
  for (let p = 0; p < tail; p++) {
    const i = queue[p];
    if (i % w) clear(i - 1);
    if (i % w < w - 1) clear(i + 1);
    if (i >= w) clear(i - w);
    if (i < w * (h - 1)) clear(i + w);
  }
  if (!tail || !pixels.some((v, i) => i % 4 === 3 && v > 0)) return false;
  // Desmezclar el antialias solo en la frontera, si el color se explica
  // por una mezcla del fondo y un píxel interior cercano.
  const base = [bg >> 16, (bg >> 8) & 255, bg & 255];
  for (let i = 0; i < w * h; i++) {
    const k = i * 4;
    if (pixels[k + 3] !== 255) continue;
    const neighbours = [i - w, i + w, i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1];
    if (!neighbours.some((j) => pixels[j * 4 + 3] === 0)) continue;
    const d = contrast(rgb(pixels, i), bg);
    let best = d + 8;
    let ink = -1;
    for (const j of neighbours) {
      if (pixels[j * 4 + 3] !== 255) continue;
      const distance = contrast(rgb(pixels, j), bg);
      if (
        distance > best &&
        base.every(
          (b, ch) => Math.abs(pixels[k + ch] - b - ((pixels[j * 4 + ch] - b) * d) / distance) < 4
        )
      ) {
        best = distance;
        ink = j * 4;
      }
    }
    if (ink >= 0) {
      pixels[k + 3] = (255 * d) / best;
      for (let ch = 0; ch < 3; ch++) pixels[k + ch] = pixels[ink + ch];
    }
  }
  return true;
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
  const bg = sampleRing(source.getImageData(0, 0, w + 6, h + 6), { ...r, x: 3, y: 3 }, -2, -1);
  if (repair === 'auto' && bg >= 0) {
    const data = clip.getImageData(0, 0, w, h);
    if (removeMatte(data, bg)) clip.putImageData(data, 0, 0);
  }
  if (ellipse) {
    clip.globalCompositeOperation = 'destination-in';
    shape(clip, { ...r, x: 0, y: 0 }, true);
    clip.fill();
  }
  if (!clip.getImageData(0, 0, w, h).data.some((value, i) => i % 4 === 3 && value > 0))
    throw Error('La selección está vacía.');
  const piece = layer(r, 'Recorte', 'image');
  piece.naturalWidth = w;
  piece.naturalHeight = h;
  piece.aspectLocked = true;
  const next: CanvasNode[] = [];
  if (repair === 'copy') next.push(...nodes);
  else {
    const opaque = (repair === 'auto' && bg >= 0) || repair === 'color';
    // El borde de la máscara y el de la reparación no deben interpolarse
    // en el mismo píxel. Mantener el solape dentro de la selección.
    const inset = opaque ? Math.min(2, (w - 1) / 2, (h - 1) / 2) : 0;
    const hole = { x: r.x + inset, y: r.y + inset, width: w - 2 * inset, height: h - 2 * inset };
    for (const n of nodes) next.push(await cut(n, hole, ellipse));
    if (opaque) {
      const patch = layer(r, 'Reparación de fondo', ellipse ? 'ellipse' : 'rectangle');
      patch.fillAlpha = 100;
      patch.fill = repair === 'color' ? color : hex(bg);
      next.push(patch);
    }
  }
  piece.content = { imageUrl: clip.canvas.toDataURL() };
  return [...next, piece];
}
