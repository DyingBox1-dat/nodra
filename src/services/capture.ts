import type { CanvasNode, CapturedScreenshot, ProjectDocument } from '../types/editor';
import Detector from './detect.worker?worker&inline';
import {
  contrast,
  cornerRadius,
  overlap,
  floatsAbove,
  detect,
  dominant,
  labels,
  parentRegion,
  rgb,
  sampleRing,
  type Region,
  type Rect,
} from './detection';
import { scene } from '../utils/geometry';

export function surface(width: number, height: number) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw Error('El navegador no pudo preparar el lienzo.');
  return ctx;
}
export async function decodeImage(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  if (
    !img.naturalWidth ||
    !img.naturalHeight ||
    img.naturalWidth * img.naturalHeight > 24000000 ||
    Math.max(img.naturalWidth, img.naturalHeight) > 16384
  )
    throw Error('Usa una imagen de hasta 24 megapíxeles y 16 384 px por lado.');
  return img;
}
export async function analyze(capture: CapturedScreenshot, signal: AbortSignal) {
  const img = await decodeImage(capture.dataUrl);
  const width = img.naturalWidth,
    height = img.naturalHeight;
  const ratio = Math.min(1, Math.sqrt(4_000_000 / (width * height)));
  const ctx = surface(
    Math.max(1, Math.round(width * ratio)),
    Math.max(1, Math.round(height * ratio))
  );
  ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height);
  const image = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  signal.throwIfAborted();
  const regions = await new Promise<Region[]>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Detector();
    } catch {
      resolve(detect(image, width, height));
      return;
    }
    const stop = () => {
      worker.terminate();
      signal.removeEventListener('abort', cancel);
    };
    const cancel = () => {
      stop();
      reject(signal.reason);
    };
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = (e) => {
      stop();
      resolve(e.data);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      stop();
      resolve(detect(image, width, height));
    };
    worker.postMessage({ image, width, height });
  });
  return { img, regions };
}

export function layer(rect: Rect, name: string, type: CanvasNode['type']): CanvasNode {
  return {
    id: crypto.randomUUID(),
    name,
    type,
    componentType:
      type === 'image'
        ? 'Image'
        : type === 'text'
          ? 'Text'
          : type === 'button'
            ? 'Button'
            : type === 'rectangle' || type === 'frame'
              ? 'Frame'
              : 'Input',
    componentState: 'default',
    visible: true,
    locked: false,
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    rotation: 0,
    aspectLocked: false,
    layoutDirection: 'column',
    layoutMode: 'none',
    gap: 0,
    padding: { top: 0, right: 0, bottom: 0, left: 0 },
    radiusLinked: true,
    borderRadius: { tl: 0, tr: 0, br: 0, bl: 0 },
    fill: 'transparent',
    fillType: 'solid',
    fillAlpha: 0,
    strokeColor: 'transparent',
    strokeWidth: 0,
    strokePosition: 'inside',
    opacity: 100,
    shadow: { x: 0, y: 0, blur: 0, spread: 0, color: 'transparent' },
    backdropBlur: 0,
    typography: {
      fontFamily: 'Geist Variable',
      fontWeight: '400',
      fontSize: 14,
      lineHeight: 1.2,
      letterSpacing: 0,
      textAlign: type === 'button' ? 'center' : 'left',
    },
  };
}

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0').toUpperCase();
function extract(pixels: ImageData, r: Region, index: number, children: Region[], parent?: Region) {
  const { x, y, width: w, height: h, kind, transcription } = r;
  const box = layer(r, labels[kind] + ' ' + index, kind);
  const crop = surface(w, h);
  crop.putImageData(pixels, -x, -y, x, y, w, h);
  const frame = kind === 'frame';
  const footer = parent && y + h === parent.y + parent.height && w === parent.width && y > parent.y;
  if (kind === 'image') {
    box.content = { imageUrl: crop.canvas.toDataURL() };
    box.naturalWidth = w;
    box.naturalHeight = h;
    return box;
  }
  const glyph = kind === 'text';
  const inner = sampleRing(pixels, r, Math.min(5, Math.floor(Math.min(w, h) / 4)));
  // Para los textos contenidos el color de la propia ficha es más fiable
  // que una muestra que cruza el borde de una etiqueta vecina.
  const fill = glyph
    ? sampleRing(pixels, r, 0)
    : footer
      ? sampleRing(pixels, r, Math.min(16, Math.floor(h / 3)))
      : inner;
  const stroke = sampleRing(pixels, r, 0);
  let edge = 0;
  // En las píldoras gran parte del perímetro rectangular está fuera de
  // la forma. El color de esa zona no es un trazo.
  if (!glyph && contrast(fill, stroke) > 10 && contrast(stroke, sampleRing(pixels, r, -2)) > 6) {
    while (edge < Math.min(6, w / 3, h / 3) && contrast(sampleRing(pixels, r, edge), stroke) < 12)
      edge++;
    box.strokeWidth = edge;
    box.strokeColor = hex(stroke);
  }
  if (!glyph) {
    box.fill = hex(fill);
    box.fillAlpha = 100;
    const v = cornerRadius(pixels, r, fill, edge);
    const clipped = (frame || kind === 'textarea') && y + h === pixels.height;
    box.borderRadius = {
      tl: v,
      tr: v,
      br: clipped ? 0 : v,
      bl: clipped ? 0 : v,
    };
    box.radiusLinked = !clipped;
    if (footer) {
      const panelColor = sampleRing(pixels, parent, 5);
      const round = Math.min(cornerRadius(pixels, parent, panelColor, edge), Math.floor(h / 2));
      box.borderRadius = { tl: 0, tr: 0, bl: round, br: round };
      box.radiusLinked = false;
    }
  }
  // Eliminar la huella de cada hijo de la tinta de su padre. La copia
  // original no se modifica y las zonas no reconocidas viajan con la ficha.
  for (const child of children) {
    if (floatsAbove(child, r)) {
      const color = sampleRing(pixels, child, 5);
      const radius = cornerRadius(pixels, child, color, 0);
      crop.save();
      crop.beginPath();
      crop.roundRect(
        child.x - x - 1,
        child.y - y - 1,
        child.width + 2,
        child.height + 2,
        radius + 1
      );
      crop.clip();
      crop.clearRect(0, 0, w, h);
      crop.restore();
    } else {
      const bleed =
        child.kind !== 'text' &&
        contrast(sampleRing(pixels, child, 0), sampleRing(pixels, child, 3)) > 10
          ? 1
          : 0;
      crop.clearRect(
        child.x - x - bleed,
        child.y - y - bleed,
        child.width + 2 * bleed,
        child.height + 2 * bleed
      );
    }
  }
  const ink = crop.getImageData(0, 0, w, h);
  let count = 0,
    left = w,
    top = h,
    bottom = 0;
  const colors: number[] = [];
  const pad = glyph ? 0 : Math.min(edge + 2, Math.floor(Math.min(w, h) / 5));
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const pos = j * w + i,
        c = rgb(ink.data, pos);
      const dx = Math.min(i, w - 1 - i),
        dy = Math.min(j, h - 1 - j);
      const distance = contrast(c, fill);
      if (!ink.data[pos * 4 + 3]) continue;
      const radius = j < h / 2 ? box.borderRadius.tl : box.borderRadius.bl;
      // Una esquina redonda no es un cuadrado. Conservar, por ejemplo, la I
      // inicial de una etiqueta y el punto de estado dentro de una píldora.
      const corner =
        dx < radius &&
        dy < radius &&
        Math.hypot(radius - dx - 0.5, radius - dy - 0.5) > radius - pad;
      const bottomCut = y + h === pixels.height && j >= h - pad;
      if (dx < pad || (dy < pad && !bottomCut) || corner || distance < (frame ? 9 : 13)) {
        ink.data[pos * 4 + 3] = 0;
        continue;
      }
      count++;
      if (colors.length < 12000 && distance > 38) colors.push(c);
      left = Math.min(i, left);
      top = Math.min(j, top);
      bottom = Math.max(j, bottom);
    }
  const textColor = colors.length
    ? hex(dominant(colors))
    : (fill >> 16) + ((fill >> 8) & 255) + (fill & 255) > 380
      ? '#151515'
      : '#FFFFFF';
  box.content = { textColor };
  if (count && (!transcription || frame)) {
    // Invertir la mezcla con el fondo cerca del color de la tinta evita
    // conservar un halo oscuro al quitar la caja de un campo.
    if (colors.length) {
      const fg = dominant(colors);
      const bgChannels = [fill >> 16, (fill >> 8) & 255, fill & 255];
      const target = [fg >> 16, (fg >> 8) & 255, fg & 255];
      const v = target.map((c, k) => c - bgChannels[k]);
      // El suavizado subpíxel de un rótulo claro puede mezclar cada canal
      // con una cobertura diferente. Recuperar la cobertura sin teñir la letra.
      const lightLabel = kind === 'button' && target.every((channel) => channel > 235);
      const norm = v.reduce((s, d) => s + d * d, 0);
      if (norm > 1600)
        for (let k = 0; k < ink.data.length; k += 4) {
          if (!ink.data[k + 3]) continue;
          const alpha =
            ((ink.data[k] - bgChannels[0]) * v[0] +
              (ink.data[k + 1] - bgChannels[1]) * v[1] +
              (ink.data[k + 2] - bgChannels[2]) * v[2]) /
            norm;
          if (
            alpha > 0 &&
            alpha <= 1 &&
            (v.every((d, i) => Math.abs(bgChannels[i] + d * alpha - ink.data[k + i]) < 10) ||
              (lightLabel && v.every((_, i) => ink.data[k + i] >= bgChannels[i] - 4)))
          ) {
            ink.data.set(target, k);
            ink.data[k + 3] = 255 * alpha;
          }
        }
    }
    crop.putImageData(ink, 0, 0);
    box.content.inkUrl = crop.canvas.toDataURL();
  }
  if (kind === 'text' || kind === 'button' || (kind === 'rectangle' && transcription))
    box.content.title = transcription;
  else if (['input', 'select', 'textarea'].includes(kind)) box.content.value = transcription;
  if (kind === 'select' && transcription) box.content.options = [transcription];
  box.typography.fontSize = Math.max(
    8,
    Math.min(64, count ? Math.round((bottom - top + 1) * 1.12) : Math.round(h * 0.45))
  );
  if (kind !== 'button' && kind !== 'rectangle' && !frame)
    box.padding.left = left < w ? left : Math.min(8, Math.floor(w / 4));
  return box;
}

export async function reconstruct(
  capture: CapturedScreenshot,
  img: HTMLImageElement,
  regions: Region[]
): Promise<ProjectDocument> {
  const width = img.naturalWidth,
    height = img.naturalHeight;
  const background = surface(width, height);
  background.drawImage(img, 0, 0);
  const pixels = background.getImageData(0, 0, width, height);
  const layers: CanvasNode[] = [];
  // Construir primero los paneles y al final los controles superpuestos.
  const included = regions
    .filter((r) => r.enabled)
    .sort((a, b) => Number(!!a.floating) - Number(!!b.floating));
  const parents = new Map(included.map((r) => [r, parentRegion(r, included)]));
  const created = new Map<Region, CanvasNode>();
  for (const [i, r] of included.entries()) {
    const parent = parents.get(r);
    const children = included.filter(
      (child) => parents.get(child) === r || (floatsAbove(child, r) && overlap(child, r))
    );
    const node = extract(pixels, r, regions.indexOf(r) + 1, children, parent);
    created.set(r, node);
    if (!parent) layers.push(node);
    if ((i + 1) % 12 === 0) await new Promise(requestAnimationFrame);
  }
  // Limpiar de delante hacia atrás. La base no debe conservar una segunda
  // copia del botón al moverlo ni tapar la foto que asoma por las esquinas.
  for (const node of [...layers].reverse()) {
    const radius = node.type === 'button' ? node.borderRadius.tl : 0;
    background.fillStyle = hex(sampleRing(pixels, node, -3));
    if (radius) {
      background.beginPath();
      background.roundRect(node.x - 1, node.y - 1, node.width + 2, node.height + 2, radius + 1);
      background.fill();
    } else background.fillRect(node.x, node.y, node.width, node.height);
  }
  // La geometría inicial de las instrucciones está en coordenadas del
  // documento, aunque el árbol editable guarde las relativas al padre.
  const initial = [...created.values()].map((n) => ({
    id: n.id,
    name: n.name,
    type: n.type,
    x: n.x,
    y: n.y,
    width: n.width,
    height: n.height,
    fill: n.fill,
    strokeWidth: n.strokeWidth,
    text: n.content?.value ?? n.content?.title ?? '',
  }));
  for (const [r, node] of created) {
    const parent = parents.get(r);
    if (!parent) continue;
    node.x -= parent.x;
    node.y -= parent.y;
    (created.get(parent)!.children ??= []).push(node);
  }
  const base = layer({ x: 0, y: 0, width, height }, 'Fondo de captura', 'image');
  base.locked = true;
  base.referenceLocked = true;
  base.aspectLocked = true;
  base.naturalWidth = width;
  base.naturalHeight = height;
  base.content = { imageUrl: background.canvas.toDataURL() };
  const original = {
    ...capture,
    naturalWidth: width,
    naturalHeight: height,
    dimensions: width + ' × ' + height,
  };
  return {
    id: crypto.randomUUID(),
    name: capture.name.replace(/\.[^.]+$/, '') + ' · Capas',
    presetId: 'capture',
    artboardWidth: width,
    artboardHeight: height,
    captures: [original],
    nodes: [base, ...layers],
    selectedIds: layers.length ? [layers[0].id] : [],
    zoom: 1,
    pan: { x: 0, y: 0 },
    updatedAt: Date.now(),
    source: {
      captureId: capture.id,
      regions: initial,
    },
  };
}

export function instructions(doc: ProjectDocument) {
  if (!doc.source) return '';
  const map = scene(doc.nodes),
    changes: string[] = [];
  for (const initial of doc.source.regions) {
    const current = map.get(initial.id);
    const label = initial.name + ' (' + initial.x + ', ' + initial.y + ' px)';
    if (!current || !current.visible) {
      changes.push('Oculta ' + label + '.');
      continue;
    }
    const { node, box } = current;
    const edits: string[] = [];
    const text = node.content?.value ?? node.content?.title ?? '';
    if (node.type !== initial.type) edits.push('cambia el tipo a ' + node.type);
    if (text !== initial.text) edits.push('usa el texto «' + text + '»');
    if (
      node.fill === 'transparent' &&
      !node.strokeWidth &&
      (initial.fill !== 'transparent' || initial.strokeWidth)
    )
      edits.push('quita el fondo y el borde sin cambiar el comportamiento');
    else {
      if (node.fill !== initial.fill) edits.push('aplica el fondo ' + node.fill);
      if (node.strokeWidth !== initial.strokeWidth)
        edits.push('ajusta el borde a ' + node.strokeWidth + ' px');
    }
    if (Math.round(box.x) !== initial.x || Math.round(box.y) !== initial.y)
      edits.push('mueve a ' + Math.round(box.x) + ', ' + Math.round(box.y) + ' px');
    if (Math.round(box.width) !== initial.width || Math.round(box.height) !== initial.height)
      edits.push('ajusta a ' + Math.round(box.width) + ' × ' + Math.round(box.height) + ' px');
    if (Math.abs(box.rotation) > 0.01) edits.push('gira ' + Math.round(box.rotation) + '°');
    if (edits.length) changes.push(label + ' — ' + edits.join(', ') + '.');
  }
  for (const { node, visible } of map.values())
    if (visible && node.type === 'annotation' && node.content?.note)
      changes.push('Nota — ' + node.content.note);
  return changes.length ? changes.join('\n') + '\nConserva el resto de la interfaz.' : '';
}
