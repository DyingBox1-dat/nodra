import type { CanvasNode, CapturedScreenshot, ProjectDocument } from '../types/editor';
import Detector from './detect.worker?worker&inline';
import {
  applyText,
  bottom,
  contrast,
  floatsAbove,
  fromSheet,
  grow,
  inside,
  labels,
  overlap,
  parentRegion,
  rgb,
  right,
  sheetOf,
  type Picture,
  type ReadLine,
  type Region,
  type Rect,
} from './detection';
import { desktop, host } from './host';
import { createNode } from '../core/node';
import { createProject } from '../core/project';
import {
  availableFamilies,
  commonFamily,
  channels,
  guessSize,
  inkColor,
  matchLettering,
  textSize,
  type Ink,
  type Lettering,
} from './lettering';
import { loadImage, surface } from './render';
import {
  around,
  depth,
  mend,
  paperColor,
  readShape,
  removeMatte,
  span,
  square,
  toColor,
  type Hole,
  type Shape,
} from './shape';
import { liftShadow, readShadow, shadowColor } from './shadow';

export async function decodeImage(url: string) {
  const img = await loadImage(url);
  if (
    !img.naturalWidth ||
    !img.naturalHeight ||
    img.naturalWidth * img.naturalHeight > 24000000 ||
    Math.max(img.naturalWidth, img.naturalHeight) > 16384
  )
    throw Error('Usa una imagen de hasta 24 megapíxeles y 16 384 px por lado.');
  return img;
}

async function readLines(image: string): Promise<ReadLine[]> {
  try {
    return (await host<{ lines: ReadLine[] }>('read-text', { image })).lines;
  } catch {
    // Sin textos se puede trabajar igual: solo faltan las sugerencias.
    return [];
  }
}
/** Lo que les falta a los controles que se han quedado sin texto. */
async function readAgain(img: HTMLImageElement, regions: Region[]) {
  const sheet = sheetOf(regions);
  if (!desktop || !sheet.slots.length) return [];
  const ctx = surface(sheet.width, sheet.height);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  for (const { from, top } of sheet.slots) {
    const { x, y, width, height } = from;
    ctx.drawImage(img, x, y, width, height, sheet.margin, top, width, height);
  }
  return fromSheet(await readLines(ctx.canvas.toDataURL()), sheet);
}

/** Textos de la captura, que lee Windows. En el navegador no hay lector. */
async function readText(img: HTMLImageElement): Promise<ReadLine[]> {
  if (!desktop) return [];
  let image = img.src;
  // Windows no entiende todos los formatos que abre el navegador.
  if (!/^data:image\/(png|jpeg)/.test(image)) {
    const ctx = surface(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, 0, 0);
    image = ctx.canvas.toDataURL();
  }
  return readLines(image);
}

export async function analyze(capture: CapturedScreenshot, signal: AbortSignal) {
  const img = await decodeImage(capture.dataUrl);
  const reading = readText(img);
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
    const worker = new Detector();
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
    // Sin propuesta se puede seguir: las regiones se dibujan a mano.
    worker.onerror = (e) => {
      stop();
      console.error(e.message);
      resolve([]);
    };
    worker.postMessage({ image, width, height });
  });
  const lines = await reading;
  signal.throwIfAborted();
  const again = await readAgain(img, applyText(regions, lines));
  signal.throwIfAborted();
  if (again.length) lines.push(...again);
  return { img, lines, regions: applyText(regions, lines) };
}

/** Capa sin fondo ni márgenes en el sitio de una región. */
const layer = ({ x, y, width, height }: Rect, name: string, type: CanvasNode['type']) =>
  createNode(type, {
    x,
    y,
    width,
    height,
    name,
    typography: { fontSize: 14, lineHeight: 1.2, textAlign: type === 'button' ? 'center' : 'left' },
  });

/** Los textos dan mejores nombres que un número: «Botón: Guardar». */
function nameOf({ kind, transcription, recognized }: Region, index: number) {
  const text = (transcription || (recognized ?? '')).replace(/\s+/g, ' ').trim();
  if (!text || kind === 'image' || kind === 'frame') return `${labels[kind]} ${index}`;
  return `${kind === 'text' ? 'Texto' : labels[kind]}: ${text.length > 40 ? text.slice(0, 39) + '…' : text}`;
}

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0').toUpperCase();

/** Una captura grande tarda: de vez en cuando se deja que la ventana responda. */
let rested = 0;
async function pause() {
  if (performance.now() - rested < 40) return;
  // Un temporizador esperaría 4 ms cada vez; un mensaje da paso a la ventana y vuelve.
  const { port1, port2 } = new MessageChannel();
  await new Promise((resolve) => {
    port1.onmessage = resolve;
    port2.postMessage(0);
  });
  port1.close();
  rested = performance.now();
}

/** Copia un trozo de la captura. */
function cutOut({ data, width, height }: Picture, r: Rect): Picture {
  const copy = new Uint8ClampedArray(r.width * r.height * 4);
  const [from, to] = [Math.max(0, r.x), Math.min(width, right(r))];
  for (let y = Math.max(0, r.y); y < Math.min(height, bottom(r)); y++) {
    const row = data.subarray((y * width + from) * 4, (y * width + to) * 4);
    copy.set(row, ((y - r.y) * r.width + from - r.x) * 4);
  }
  return { data: copy, width: r.width, height: r.height };
}
/** Convierte unos píxeles en un PNG. Son cientos por captura: todos pasan por el mismo lienzo. */
let easel: CanvasRenderingContext2D | undefined;
function encode({ data, width, height }: Picture) {
  easel ??= surface(1, 1);
  easel.canvas.width = width;
  easel.canvas.height = height;
  easel.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
  return easel.canvas.toDataURL();
}

/** La tinta de una región y los bordes de lo que hay pintado. */
interface Letters {
  ink: Ink;
  image: Picture;
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** Filas de arriba y de abajo que ocupa una raya de la caja. */
  lines: [number, number];
  /** Si la capa enseña esos píxeles o ya un texto. */
  shown: boolean;
}
interface Piece {
  region: Region;
  node: CanvasNode;
  letters?: Letters;
}

/** Una foto recortada con esquinas redondas, o un dibujo sin el fondo que lo rodea. */
function cutPicture(
  pixels: Picture,
  r: Region,
  image: Picture,
  box: CanvasNode,
  corners: CanvasNode['borderRadius']
) {
  const ground = around(pixels, r, 2);
  if (!ground || ground.flat < 0) return;
  const shape = { x: 0, y: 0, width: r.width, height: r.height };
  const step = Math.max(1, Math.floor(Math.min(r.width, r.height) / 200));
  // Fuera de las esquinas solo hay fondo; justo por dentro del contorno, casi nada de fondo.
  const [outer, inner, edge] = [
    [0, 0],
    [0, 0],
    [0, 0],
  ];
  const last = Math.floor((r.width - 1) / step) * step;
  for (let y = 0; y < r.height; y += step) {
    // Lo de dentro no dice nada y se salta de una vez.
    const [skip, resume] =
      !y || y + step >= r.height ? [r.width, 0] : span(y, shape, corners, -3.1);
    for (let x = 0; x < r.width; x += step) {
      if (x >= skip && x < resume) x = Math.min(last, Math.ceil(resume / step) * step);
      const d = depth(x, y, shape, corners);
      const onEdge = !x || !y || x + step >= r.width || y + step >= r.height;
      if (d > 3 && !onEdge) continue;
      const back = contrast(rgb(image.data, y * r.width + x), ground.flat) <= 9;
      const count = (place: number[], hit: boolean) => (place[0]++, (place[1] += Number(hit)));
      if (d < -0.75) count(outer, back);
      if (d >= 1 && d <= 3) count(inner, !back);
      if (onEdge) count(edge, back);
    }
  }
  const share = ([total, hits]: number[]) => (total ? hits / total : 1);
  if (outer[0] && share(outer) > 0.9 && share(inner) > 0.8) {
    setRadius(box, corners);
    spread(image, corners);
  } else if (share(edge) > 0.5) removeMatte(image, () => channels(ground.flat));
}

/**
 * Lleva los colores de una foto hasta más allá de sus esquinas redondas. El contorno de la
 * captura ya está mezclado con el fondo, y al recortarlo otra vez se vería un filo.
 */
function spread({ data, width, height }: Picture, corners: CanvasNode['borderRadius']) {
  const shape = { x: 0, y: 0, width, height };
  const source = new Uint8ClampedArray(data);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [left, top] = [x < width / 2, y < height / 2];
      const r = top ? (left ? corners.tl : corners.tr) : left ? corners.bl : corners.br;
      const [dx, dy] = [
        left ? r - x - 0.5 : width - r - x - 0.5,
        top ? r - y - 0.5 : height - r - y - 0.5,
      ];
      if ((left ? dx : -dx) <= 0 || (top ? dy : -dy) <= 0) continue;
      const missing = 1.5 - depth(x, y, shape, corners);
      if (missing <= 0) continue;
      const step = missing / Math.hypot(dx, dy);
      const from = Math.round(y + dy * step) * width + Math.round(x + dx * step);
      data.set(source.subarray(from * 4, from * 4 + 4), (y * width + x) * 4);
    }
}

/** Borra unas capas de lo que tienen detrás: primero sus sombras y después sus cajas. */
function closeHoles(image: Picture, holes: Hole[], limits?: Rect, otherwise?: number) {
  for (const hole of holes)
    if (hole.shadow)
      liftShadow(
        image,
        hole,
        hole.shadow,
        holes.filter((o) => o !== hole)
      );
  holes.forEach((hole, k) => mend(image, hole, holes.slice(k + 1), limits, otherwise));
}

function setRadius(node: CanvasNode, corners: CanvasNode['borderRadius']) {
  node.borderRadius = corners;
  node.radiusLinked = new Set(Object.values(corners)).size < 2;
}

function extract(pixels: Picture, r: Region, index: number, shape: Shape, holes: Hole[]): Piece {
  const { x, y, width: w, height: h, kind, transcription, recognized } = r;
  const box = layer(r, nameOf(r, index), kind);
  const image = cutOut(pixels, r);
  const frame = kind === 'frame';
  const { edge, lines } = shape;
  // Lo que se llevan otras capas no debe quedar también aquí. Una ficha se cierra con su
  // propio color, y una foto, con lo que hay alrededor del hueco.
  const limits = grow({ x: 0, y: 0, width: w, height: h }, frame ? -edge - 2 : 0);
  closeHoles(image, holes, limits, shape.fill);
  if (kind === 'image') {
    cutPicture(pixels, r, image, box, shape.radius);
    box.content = { imageUrl: encode(image) };
    box.naturalWidth = w;
    box.naturalHeight = h;
    return { region: r, node: box };
  }

  const glyph = kind === 'text' || shape.odd;
  const ground = glyph ? around(pixels, r, kind === 'text' ? 0 : 2) : null;
  // Sobre un degradado o una foto se compara cada píxel con lo que tendría detrás.
  const behind = glyph ? (ground && ground.flat < 0 ? ground : undefined) : shape.gradient;
  const fill = !ground
    ? shape.fill
    : ground.flat >= 0
      ? ground.flat
      : toColor(ground.at(x + w / 2, y + h / 2));
  const base = channels(fill);
  if (!glyph) {
    box.fill = hex(fill);
    box.fillAlpha = 100;
    setRadius(box, shape.radius);
    if (shape.gradient) {
      box.fillType = 'gradient';
      box.fill = hex(shape.gradient.from);
      box.gradientEndColor = hex(shape.gradient.to);
      box.gradientAngle = shape.gradient.angle;
    }
    if (edge) {
      box.strokeWidth = edge;
      box.strokeColor = hex(shape.stroke);
    }
    if (shape.shadow) {
      const { x, y, blur, spread } = shape.shadow;
      box.shadow = { x, y, blur, spread, color: shadowColor(shape.shadow) };
    }
  }
  const { data } = image;
  const under = (i: number) => behind?.at(x + (i % w), y + Math.floor(i / w)) ?? base;

  // El contorno lo pinta la capa. Junto a él solo es tinta la raya que tengan algunos lados y
  // lo que sigue igual hacia dentro, como las celdas que tocan el borde de su tabla.
  const pad = glyph ? 0 : Math.min(edge + 2, Math.floor(Math.min(w, h) / 5));
  const [top, right, bottom, left] = lines.map((line) => (line ? 0 : pad));
  const whole = { x: 0, y: 0, width: w, height: h };
  const body = { x: left, y: top, width: w - left - right, height: h - top - bottom };
  const corners = glyph ? square : shape.radius;
  const { tl, tr, br, bl } = corners;
  const round = {
    tl: Math.max(0, tl - Math.min(top, left)),
    tr: Math.max(0, tr - Math.min(top, right)),
    br: Math.max(0, br - Math.min(bottom, right)),
    bl: Math.max(0, bl - Math.min(bottom, left)),
  };
  const least = behind ? 6 : frame ? 9 : 13;
  const reach = { left: w, right: 0, top: h, bottom: 0 };
  /** Dónde hay tinta, y qué parte es una raya de la caja. */
  const inked: number[] = [];
  let alone: Uint8Array | undefined;
  const colors: number[] = [];
  /** Lo que destaca un píxel de lo que tendría detrás. */
  const stands = (pos: number) => contrast(rgb(data, pos), behind ? toColor(under(pos)) : fill);
  // Casi todos los píxeles de una ficha son de su color liso: así se reconocen de una vez.
  const words = new Uint32Array(data.buffer);
  const plain = behind ? 0 : ((255 << 24) | (base[2] << 16) | (base[1] << 8) | base[0]) >>> 0;
  // Con unos miles de muestras basta para saber de qué color es la tinta. Si hay más, se deja
  // una de cada dos; así un texto pequeño en una ficha grande cuenta entero.
  let every = 1;
  for (let j = 0; j < h; j++) {
    const [from, to] = span(j, body, round);
    const [first, last] = pad ? span(j, whole, corners) : [from, to];
    // La fila de dentro que le toca a una que está junto al borde.
    const row = Math.max(top, Math.min(h - bottom - 1, j)),
      [start, end] = row === j ? [from, to] : span(row, body, round);
    const goesOn = (i: number, c: number) => {
      const next = row * w + Math.max(start, Math.min(end - 1, i));
      return contrast(c, rgb(data, next)) <= 6 && stands(next) >= least;
    };
    for (let i = 0; i < w; i++) {
      const pos = j * w + i;
      if (words[pos] === plain) {
        data[pos * 4 + 3] = 0;
        continue;
      }
      const c = rgb(data, pos);
      const off = data[pos * 4 + 3] && i >= first && i < last ? stands(pos) : 0;
      const ink =
        off >= least &&
        ((i >= from && i < to) ||
          ((depth(i, j, whole, corners) > edge || contrast(c, shape.stroke) > 6) && goesOn(i, c)));
      if (!ink) {
        data[pos * 4 + 3] = 0;
        continue;
      }
      if (j < lines[0] || i >= w - lines[1] || j >= h - lines[2] || i < lines[3]) {
        (alone ??= new Uint8Array(w * h))[pos] = 1;
        continue;
      }
      if (inked.push(pos) % every === 0 && off > 38 && colors.push(c) >= 16000) {
        every *= 2;
        for (let k = 0; k < 8000; k++) colors[k] = colors[k * 2 + 1];
        colors.length = 8000;
      }
      reach.left = Math.min(i, reach.left);
      reach.right = Math.max(i + 1, reach.right);
      reach.top = Math.min(j, reach.top);
      reach.bottom = Math.max(j + 1, reach.bottom);
    }
  }
  const fg = inkColor(colors, fill);
  const textColor = colors.length
    ? hex(fg)
    : base.reduce((sum, v) => sum + v) > 380
      ? '#151515'
      : '#FFFFFF';
  box.content = { textColor };
  let letters: Letters | undefined;
  const count = inked.length;
  if (alone && !frame) {
    // Las rayas se quedan aunque la persona escriba otro texto.
    const rules = new Uint8ClampedArray(data);
    alone.forEach((line, i) => line || (rules[i * 4 + 3] = 0));
    box.content.iconUrl = encode({ data: rules, width: w, height: h });
  }
  if (count || alone) {
    const alpha = new Uint8ClampedArray(frame ? 0 : w * h);
    const target = channels(fg);
    // El suavizado subpíxel de un rótulo claro puede mezclar cada canal
    // con una cobertura diferente. Recuperar la cobertura sin teñir la letra.
    const lightLabel = kind === 'button' && target.every((channel) => channel > 235);
    // En una ficha puede haber otros colores planos parecidos a una mezcla.
    const slack = frame ? 4 : 10;
    // De qué color a qué color va el suavizado de las letras.
    const between = (own: number[]) => target.map((c, k) => c - own[k]);
    let [own, way] = [base, between(base)];
    let long = Math.hypot(...way);
    for (const pos of inked) {
      const p = pos * 4;
      if (behind) {
        own = under(pos);
        way = between(own);
        long = Math.hypot(...way);
      }
      let cover = 0;
      for (let k = 0; k < 3; k++) cover += (data[p + k] - own[k]) * way[k];
      cover /= long * long || 1;
      const a = Math.round(Math.max(0, Math.min(1, cover)) * 255);
      if (!frame) alpha[pos] = a;
      // Invertir la mezcla con el fondo cerca del color de la tinta evita
      // conservar un halo oscuro al quitar la caja de un campo.
      if (!colors.length || long < 40 || !a) continue;
      let [mixed, lighter] = [true, lightLabel];
      for (let k = 0; k < 3; k++) {
        const now = data[p + k];
        if (Math.abs(own[k] + (way[k] * a) / 255 - now) >= slack) mixed = false;
        if (now < own[k] - 4) lighter = false;
      }
      if (!mixed && !lighter) continue;
      for (let k = 0; k < 3; k++) data[p + k] = target[k];
      data[p + 3] = a;
    }
    const shown = !transcription || frame;
    if (!frame && count) {
      if (recognized && !transcription) box.content.recognized = recognized;
      letters = {
        ink: { width: w, height: h, alpha, color: fg, background: fill },
        image,
        ...reach,
        lines: [lines[0], lines[2]],
        shown,
      };
    } else if (shown) box.content.inkUrl = encode(image);
  }
  if (kind === 'text' || kind === 'button' || (kind === 'rectangle' && transcription))
    box.content.title = transcription;
  else if (['input', 'select', 'textarea'].includes(kind)) box.content.value = transcription;
  if (kind === 'select' && transcription) box.content.options = [transcription];
  box.typography.fontSize = Math.max(8, Math.min(64, Math.round(h * 0.45)));
  if (kind !== 'button' && kind !== 'rectangle' && !frame)
    box.padding.left = count ? reach.left : Math.min(8, Math.floor(w / 4));
  return { region: r, node: box, letters };
}

/**
 * Da a cada capa la letra de la captura. Así, al convertir sus píxeles en texto,
 * no cambia de tamaño, de grosor ni de sitio.
 */
async function matchLetters(pieces: Piece[]) {
  const texts = pieces.flatMap(({ region, letters }) => {
    const text = region.recognized || region.transcription;
    return letters && text ? [{ ink: letters.ink, text }] : [];
  });
  const family = texts.length ? commonFamily(texts, await availableFamilies()) : '';
  for (const { region, node, letters } of pieces) {
    if (!letters) continue;
    await pause();
    const text = region.recognized || region.transcription;
    const found = text ? matchLettering({ ink: letters.ink, text }, family) : null;
    if (found) place(node, letters, found);
    else {
      node.typography.fontSize = guessSize(letters.ink, text) ?? node.typography.fontSize;
      if (letters.shown) node.content!.inkUrl = encode(letters.image);
    }
  }
}

/** Coloca el texto donde estaba y separa lo que no son letras, como un icono. */
function place(
  node: CanvasNode,
  { ink, image, left, top, right, bottom, lines, shown }: Letters,
  { typography, box, letters }: Lettering
) {
  const { abs, ceil, max, min, round } = Math;
  const { type, width, height, padding } = node;
  const middle = box.y + box.height / 2;
  let [dx, dy] = [0, 0];
  Object.assign(node.typography, typography);

  if (type === 'text') {
    // Una caja de texto normal: con la altura de sus líneas y ancho de sobra para las letras.
    const half = max(box.height / 2, middle - top, bottom - middle);
    dx = letters && left < letters.left ? 0 : round(box.x);
    dy = round(middle - half);
    padding.left = round(box.x) - dx;
    node.width = max(ceil(box.x + box.width) + 1, letters ? right : 0) - dx;
    node.height = ceil(half * 2);
    node.x += dx;
    node.y += dy;
  } else {
    const middled = type === 'button' || type === 'rectangle';
    const aside = box.x + box.width / 2 - width / 2;
    const centered = middled && abs(aside) <= max(2, width * 0.02);
    node.typography.textAlign = centered ? 'center' : 'left';
    padding.left = centered ? 0 : max(0, round(box.x));
    if (centered && abs(aside) >= 1) padding[aside > 0 ? 'left' : 'right'] = round(abs(aside) * 2);
    // El navegador lo centra a lo alto. Si estaba en otro sitio, se corrige con el margen.
    const top = type === 'textarea' ? 4 : height / 2 + (middled ? 0 : 1) - box.height / 2;
    const shift = round((box.y - top) * (type === 'textarea' ? 1 : 2));
    if (round(top) !== round(box.y)) padding[shift > 0 ? 'top' : 'bottom'] = abs(shift);
  }

  const content = (node.content ??= {});
  if (type === 'text' && content.title)
    node.width = max(
      node.width,
      padding.left + ceil(textSize(content.title, node.typography).width) + 1
    );
  const moved = dx || dy || node.width !== width || node.height !== height;
  const picture = moved
    ? cutOut(image, { x: dx, y: dy, width: node.width, height: node.height })
    : image;
  if (shown) content.inkUrl = encode(picture);
  if (!letters || type === 'checkbox') return;
  // Las letras se quitan de los píxeles: lo que queda es el icono.
  const { data } = picture;
  const [from, to] = [letters.left - dx, letters.right - dx];
  const colors: number[] = [];
  for (let y = 0; y < node.height; y++) {
    const row = y * node.width;
    for (let i = row + from; i < row + to; i++)
      if (data[i * 4 + 3] > 200) colors.push(rgb(data, i));
    if (y >= lines[0] && y < node.height - lines[1])
      data.fill(0, (row + max(0, from - 1)) * 4, (row + min(node.width, to + 1)) * 4);
  }
  if (colors.length) content.textColor = hex(inkColor(colors, ink.background));
  content.iconUrl = encode(picture);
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
  const source = background.getImageData(0, 0, width, height);
  const pixels: Picture = { data: source.data, width, height };
  const layers: CanvasNode[] = [];
  // Construir primero los paneles y al final los controles superpuestos.
  const included = regions
    .filter((r) => r.enabled)
    .sort((a, b) => Number(!!a.floating) - Number(!!b.floating));
  const parents = new Map(included.map((r) => [r, parentRegion(r, included)]));
  /** Lo que tapa a cada región: su contenido, lo que flota encima y lo que hay sobre una foto. */
  const cover = (r: Region) =>
    included.filter(
      (o) =>
        o !== r &&
        overlap(o, r) &&
        (parents.get(o) === r ||
          floatsAbove(o, r) ||
          (r.kind === 'image' && o.width * o.height < r.width * r.height))
    );
  const shapes = new Map<Region, Shape>();
  for (const r of included) {
    shapes.set(r, readShape(pixels, r, cover(r), r.kind === 'text'));
    await pause();
  }
  const free = included.filter((r) => !parents.get(r));
  const paper = paperColor(pixels, free);
  // Las fichas iguales tienen la misma sombra: se busca una vez para todas.
  const alike = Map.groupBy(
    [...shapes].filter(([r, { odd }]) => !odd && r.kind !== 'text' && r.kind !== 'image'),
    ([r, { fill, radius }]) => [parents.get(r)?.id, r.kind, fill, radius.tl].join()
  );
  for (const group of alike.values()) {
    const [first, { radius }] = group[0],
      parent = parents.get(first);
    const boxes = group.map(([r]) => r);
    const behind = parent ? shapes.get(parent)!.fill : paper;
    const shadow = readShadow(pixels, boxes, radius, included, behind);
    for (const [, shape] of group) shape.shadow = shadow;
    await pause();
  }
  /** Los huecos que dejan unas regiones. Lo que está dentro de otra se va con ella. */
  const holes = (over: Region[], { x, y }: Rect): Hole[] =>
    over
      .filter((r) => !over.some((o) => o !== r && inside(r, o)))
      .map((r) => {
        const { radius: corners, edge, shadow } = shapes.get(r)!;
        const round = r.kind === 'text' || r.kind === 'image' ? square : corners;
        const place = { x: r.x - x, y: r.y - y, width: r.width, height: r.height };
        return { ...place, radius: round, bleed: edge ? 1 : 0, shadow };
      });
  const created = new Map<Region, CanvasNode>();
  const pieces: Piece[] = [];
  for (const r of included) {
    const piece = extract(pixels, r, regions.indexOf(r) + 1, shapes.get(r)!, holes(cover(r), r));
    pieces.push(piece);
    created.set(r, piece.node);
    if (!parents.get(r)) layers.push(piece.node);
    await pause();
  }
  // El fondo tampoco debe conservar una segunda copia de lo que se separa.
  closeHoles(pixels, holes(free, { x: 0, y: 0, width, height }));
  await pause();
  background.putImageData(source, 0, 0);
  await matchLetters(pieces);
  // Es tan grande como la última capa: no hace falta guardarlo.
  easel = undefined;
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
  return createProject({
    name: capture.name.replace(/\.[^.]+$/, '') + ' · Capas',
    presetId: 'capture',
    artboardWidth: width,
    artboardHeight: height,
    // La captura ya trae su fondo: lo que se corta queda transparente de verdad.
    background: 'transparent',
    captures: [original],
    nodes: [base, ...layers],
    selectedIds: layers.length ? [layers[0].id] : [],
    source: { captureId: capture.id, regions: initial, baseline: layers },
  });
}
