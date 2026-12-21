export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type RegionKind =
  | 'frame'
  | 'rectangle'
  | 'input'
  | 'textarea'
  | 'button'
  | 'select'
  | 'text'
  | 'image';
export const labels: Record<RegionKind, string> = {
  frame: 'Ficha',
  input: 'Campo',
  textarea: 'Área de texto',
  button: 'Botón',
  select: 'Selector',
  rectangle: 'Rectángulo',
  text: 'Línea de texto',
  image: 'Recorte',
};
export interface Region extends Rect {
  kind: RegionKind;
  id: number;
  enabled: boolean;
  transcription: string;
  floating?: boolean;
}
export const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
export const area = (r: Rect) => r.width * r.height;
export const inside = (a: Rect, b: Rect) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

export function containsRegion(parent: Region, child: Region) {
  return parent.kind === 'frame' && area(parent) > area(child) && inside(child, parent);
}
export function parentRegion(child: Region, regions: Region[]) {
  let nearest: Region | undefined;
  for (const r of regions)
    if (r.enabled && containsRegion(r, child) && (!nearest || area(r) < area(nearest))) nearest = r;
  return nearest;
}

export function rgb(data: Uint8ClampedArray, i: number) {
  return (data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2];
}
export function contrast(a: number, b: number) {
  return Math.max(
    Math.abs((a >> 16) - (b >> 16)),
    Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)),
    Math.abs((a & 255) - (b & 255))
  );
}
export function dominant(colors: number[]) {
  const buckets = new Map<number, number>();
  let max = 0,
    result = 0;
  for (const c of colors) {
    const key = c & 0xf8f8f8;
    const count = (buckets.get(key) ?? 0) + 1;
    buckets.set(key, count);
    if (count > max) {
      result = c;
      max = count;
    }
  }
  return result;
}
export function sampleRing(image: ImageData, r: Rect, inset: number, empty = 0) {
  const colors: number[] = [];
  const x1 = r.x + inset,
    x2 = r.x + r.width - 1 - inset,
    y1 = r.y + inset,
    y2 = r.y + r.height - 1 - inset;
  function sample(x: number, y: number) {
    if (
      x >= 0 &&
      x < image.width &&
      y >= 0 &&
      y < image.height &&
      image.data[4 * (y * image.width + x) + 3]
    )
      colors.push(rgb(image.data, y * image.width + x));
  }
  for (let i = 1; i < 32; i++) {
    const x = Math.round(x1 + ((x2 - x1) * i) / 32),
      y = Math.round(y1 + ((y2 - y1) * i) / 32);
    sample(x, y1);
    sample(x, y2);
    sample(x1, y);
    sample(x2, y);
  }
  return colors.length ? dominant(colors) : empty;
}

// La diagonal entra en el arco a r(1 - 1/√2). No depende de una fila
// superior que a menudo está mezclada con la sombra o el contorno.
export function cornerRadius(pixels: ImageData, r: Rect, fill: number, edge: number) {
  const max = Math.floor(Math.min(r.width, r.height) / 2);
  const factor = 1 - Math.SQRT1_2;
  // Una etiqueta blanca sobre blanco solo delata su radio al cruzar el borde.
  // Exigir el mismo arco en al menos dos esquinas para no confundirlo con letras.
  if (edge > 0 && contrast(sampleRing(pixels, r, -2), fill) <= 6) {
    const stroke = sampleRing(pixels, r, 0);
    const threshold = Math.max(5, contrast(stroke, fill) * 0.28);
    for (let d = 0; d <= Math.ceil(max * factor); d++) {
      let hits = 0;
      for (const x of [r.x + d, r.x + r.width - 1 - d])
        for (const y of [r.y + d, r.y + r.height - 1 - d]) {
          const pixel = rgb(pixels.data, y * pixels.width + x);
          if (
            contrast(pixel, fill) >= threshold &&
            contrast(pixel, stroke) < contrast(fill, stroke)
          )
            hits++;
        }
      if (hits >= 2) return Math.min(max, Math.round(d / factor));
    }
  }
  for (let d = edge; d <= Math.min(96, max); d++) {
    const color = rgb(pixels.data, (r.y + d) * pixels.width + r.x + d);
    if (contrast(color, fill) <= 4) {
      if (d === edge) return 0;
      return Math.min(max, Math.round((d - edge * Math.SQRT1_2) / factor));
    }
  }
  return 0;
}
// Un degradado suave también puede pasar el umbral de la inundación.
// Buscar un tono repetido en una muestra distribuida por todo el componente.
function uniformSurface(data: Uint8ClampedArray, indices: Int32Array, size: number) {
  const step = Math.max(1, Math.ceil(size / 512));
  const threshold = Math.ceil((size / step) * 0.3);
  const counts = new Map<number, number>();
  for (let k = 0; k < size; k += step) {
    const color = rgb(data, indices[k]);
    const n = (counts.get(color) ?? 0) + 1;
    if (n >= threshold) return true;
    counts.set(color, n);
  }
  return false;
}

function vivid(fill: number) {
  const channels = [fill >> 16, (fill >> 8) & 255, fill & 255];
  return Math.max(...channels) - Math.min(...channels) > 55;
}

export function floatsAbove(a: Region, b: Region) {
  return a.floating && a.kind === 'button' && !b.floating && area(a) < area(b) && !inside(a, b);
}

// Comprobar si a la derecha hay una marca pequeña en V, separada del texto.
function hasChevron(image: ImageData, b: Rect, fill: number) {
  const inset = Math.max(3, Math.floor(b.height * 0.12));
  const mid = Math.round(b.y + b.height / 2);
  const hits: number[] = [];
  let gap = 0;
  for (let i = inset; i < b.height; i++) {
    const x = b.x + b.width - 1 - i;
    let sum = 0,
      count = 0;
    for (let y = mid - Math.floor(b.height * 0.28); y <= mid + Math.floor(b.height * 0.28); y++) {
      if (contrast(rgb(image.data, y * image.width + x), fill) > 45) {
        sum += y;
        count++;
      }
    }
    if (count) {
      if (gap || count > b.height * 0.28) return false;
      hits.push(sum / count);
    } else if (hits.length && ++gap >= inset) break;
  }
  if (hits.length < 5 || hits.length > b.height * 0.6 || gap < inset) return false;
  const center = hits[Math.floor(hits.length / 2)];
  return center - Math.max(hits[0], hits.at(-1)!) > 1 && Math.abs(hits[0] - hits.at(-1)!) < 2;
}

// Componentes de cuatro vecinos. La tolerancia se mide contra la semilla
// para que un degradado largo no una superficies de colores distintos.
export function detect(image: ImageData, nativeWidth: number, nativeHeight: number) {
  const { width: w, height: h, data } = image;
  const seen = new Uint8Array(w * h),
    queue = new Int32Array(w * h);
  const boxes: Rect[] = [];
  const badges = new Set<Rect>();
  let tail = 0,
    seed = 0;
  function enqueue(i: number) {
    if (!seen[i] && data[i * 4 + 3] > 100 && contrast(seed, rgb(data, i)) <= 6) {
      queue[tail++] = i;
      seen[i] = 1;
    }
  }
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || data[start * 4 + 3] <= 100) continue;
    seed = rgb(data, start);
    tail = 0;
    enqueue(start);
    let x = w,
      y = h,
      right = 0,
      bottom = 0;
    for (let k = 0; k < tail; k++) {
      const i = queue[k],
        col = i % w,
        row = Math.floor(i / w);
      x = Math.min(x, col);
      y = Math.min(y, row);
      right = Math.max(right, col);
      bottom = Math.max(bottom, row);
      if (col) enqueue(i - 1);
      if (col + 1 < w) enqueue(i + 1);
      if (row) enqueue(i - w);
      if (row + 1 < h) enqueue(i + w);
    }
    const width = right - x + 1,
      height = bottom - y + 1,
      rect = { x, y, width, height };
    if (tail < 3 || area(rect) > 0.94 * w * h) continue;
    if (width >= 20 && height >= 10 && tail / area(rect) > 0.52 && boxes.length < 1500) {
      if (!uniformSurface(data, queue, tail)) continue;
      const outside = sampleRing(image, rect, -1);
      // Un glifo grueso puede ocupar más de la mitad de su caja. Comprobar
      // el área compacta y el color interior en vez de contar letras como cajas.
      const inner = sampleRing(image, rect, Math.min(5, Math.floor(height / 4)));
      // Un disco con un pictograma tiene menos relleno que una caja. Exigir
      // un anillo de color continuo para no confundirlo con letras o cifras.
      const badge =
        width >= 32 &&
        Math.abs(width - height) <= 2 &&
        // Los iconos sobre fondos teñidos pueden tener poca saturación.
        (vivid(inner) || contrast(inner, outside) >= 24) &&
        cornerRadius(image, rect, inner, 0) >= height * 0.44 &&
        Array.from({ length: 24 }, (_, k) => (k * Math.PI) / 12).every((angle) => {
          const px = x + Math.floor(width * (0.5 + 0.41 * Math.cos(angle)));
          const py = y + Math.floor(height * (0.5 + 0.41 * Math.sin(angle)));
          return contrast(rgb(data, py * w + px), inner) <= 6;
        });
      if (!badge && width < height * 1.6 && height <= 144 && tail / area(rect) < 0.73) continue;
      if (contrast(inner, outside) < 8 && contrast(inner, sampleRing(image, rect, -3)) < 9)
        continue;
      if (
        width < 90 &&
        height < 70 &&
        [6, 10, 14].some((d) => contrast(inner, sampleRing(image, rect, -d)) < 9)
      )
        continue;
      // Buscar el contorno uniforme que rodea la superficie interior.
      let box = rect;
      for (let d = 1; d <= 4 && d < height / 3; d++) {
        if (x < d || y < d || right + d >= w || bottom + d > h) break;
        const c = sampleRing(image, rect, -d);
        if (contrast(c, outside) > 9) break;
        const beyond = sampleRing(image, rect, -d - 1);
        if (contrast(beyond, c) > 9 && contrast(inner, c) >= 10) {
          box = {
            x: x - d,
            y: y - d,
            width: width + d * 2,
            height: Math.min(h - y + d, height + d * 2),
          };
          break;
        }
      }
      if (badge) badges.add(box);
      boxes.push(box);
    }
  }

  // Solo las superficies que comparten borde y ancho pueden formar una ficha
  // con una barra de acciones. Dos filas separadas siguen siendo independientes.
  const surfaces: Rect[] = [],
    floating = new Set<Rect>(),
    frames = new Set<Rect>(),
    footers = new Set<Rect>();
  // En imágenes escaladas la sombra puede partir la franja de acciones
  // en varias bandas. Medir su continuidad en cuatro columnas interiores.
  const colorAt = (body: Rect, y: number) =>
    dominant(
      [0.1, 0.2, 0.8, 0.9].map((f) => rgb(data, y * w + body.x + Math.floor(body.width * f)))
    );
  const candidates = boxes.sort((a, b) => area(b) - area(a));
  for (const box of candidates) {
    if (surfaces.length >= 200) break;
    // Una píldora compacta puede flotar sobre varias filas independientes.
    const crossed = surfaces.filter((s) => overlap(s, box) && !inside(box, s) && !adjacent(s, box));
    if (crossed.length) {
      const fill = sampleRing(image, box, 5);
      if (
        box.height < 18 ||
        box.height > 160 ||
        box.width < 1.3 * box.height ||
        !vivid(fill) ||
        cornerRadius(image, box, fill, 0) < box.height * 0.18 ||
        crossed.some((s) => area(s) <= area(box) || floating.has(s))
      )
        continue;
      floating.add(box);
    }
    surfaces.push(box);
  }
  function adjacent(body: Rect, bar: Rect) {
    return (
      body.height >= 75 &&
      bar.height >= 15 &&
      bar.height <= body.height * 0.6 &&
      Math.abs(body.x - bar.x) <= 3 &&
      Math.abs(body.width - bar.width) <= 5 &&
      Math.abs(body.y + body.height - bar.y) <= 2
    );
  }
  for (const body of surfaces) {
    if (body.width < 65 || floating.has(body) || badges.has(body)) continue;
    if (footers.has(body)) continue;
    const contains = surfaces.some(
      (s) => s !== body && inside(s, body) && area(s) < area(body) * 0.85
    );
    if (!contains && (body.height < 130 || body.width / body.height > 4)) continue;
    frames.add(body);
    let bar = surfaces.find((s) => adjacent(body, s));
    if (!bar && contains && body.height > 75 && body.y + body.height < h && surfaces.length < 200) {
      const base = sampleRing(image, body, 6);
      const bg = colorAt(body, Math.max(0, body.y - 5));
      let y = body.y + body.height - 1;
      const limit = Math.max(body.y + Math.floor(body.height * 0.58), body.y + body.height - 180);
      while (y > limit && contrast(colorAt(body, y), base) > 5) y--;
      const start = y + 1;
      let end = start;
      while (
        end < h &&
        end - start <= Math.min(190, body.height * 0.65) &&
        contrast(colorAt(body, end), bg) > 5
      )
        end++;
      if (
        end - start >= 15 &&
        end >= body.y + body.height - 2 &&
        end - start <= Math.min(190, body.height * 0.65) &&
        contrast(colorAt(body, Math.floor((start + end) / 2)), base) > 7
      ) {
        const band = {
          x: body.x,
          width: body.width,
          y: start,
          height: end - start,
        };
        if (!surfaces.some((s) => s !== body && overlap(s, band) && !inside(body, s))) {
          bar = band;
          surfaces.push(bar);
        }
      }
    }
    if (bar && !surfaces.some((s) => s !== body && s !== bar && inside(s, bar))) {
      const merged = { ...body, height: bar.y + bar.height - body.y };
      if (
        surfaces.some(
          (s) =>
            s !== body &&
            s !== bar &&
            overlap(s, merged) &&
            !inside(s, merged) &&
            !inside(merged, s)
        )
      )
        continue;
      body.height = merged.height;
      bar.x = body.x;
      bar.width = body.width;
      footers.add(bar);
    }
  }

  // Una misma superficie puede producir varios contornos casi idénticos.
  // Solo una ficha admite regiones interiores. Las propuestas iniciales
  // no deben bloquear la creación de capas por solapamiento.
  const kept: Rect[] = [];
  for (const rect of surfaces.sort((a, b) => area(b) - area(a))) {
    if (
      kept.some(
        (parent) =>
          overlap(parent, rect) &&
          !floating.has(rect) &&
          !(frames.has(parent) && inside(rect, parent) && area(rect) < area(parent))
      )
    )
      continue;
    kept.push(rect);
  }
  surfaces.splice(0, surfaces.length, ...kept);
  // Separar los píxeles de texto de su fondo local antes de agrupar líneas.
  // El mapa de propietarios excluye los controles y evita leer su tinta dos veces.
  const lines: Rect[] = [];
  const owners = new Uint16Array(w * h);
  const ordered = [...surfaces].sort((a, b) => area(b) - area(a));
  const page = { x: 0, y: 0, width: w, height: h };
  const fields = [page, ...ordered];
  for (let id = 1; id < fields.length; id++) {
    const b = fields[id];
    for (let y = b.y; y < b.y + b.height; y++) owners.fill(id, y * w + b.x, y * w + b.x + b.width);
  }
  for (let id = 0; id < fields.length && lines.length < 150; id++) {
    const b = fields[id];
    if (id !== 0 && !frames.has(b)) continue;
    const inset = id
      ? Math.min(5, Math.round(b.height * 0.07))
      : Math.min(2, Math.floor(Math.min(w, h) / 4));
    const left = b.x + inset,
      right = b.x + b.width - inset,
      top = b.y + inset,
      bottom = b.y + b.height - inset;
    const samples: number[] = [];
    const stride = Math.max(1, Math.floor(Math.sqrt(area(b) / 10000)));
    for (let y = top; y < bottom; y += stride)
      for (let x = left; x < right; x += stride) {
        const i = y * w + x;
        if (owners[i] === id && data[i * 4 + 3] > 100) samples.push(rgb(data, i));
      }
    if (!samples.length) continue;
    const bg = dominant(samples);
    const radius = id ? cornerRadius(image, b, bg, 0) : 0;
    const occupied = (x: number, y: number) => {
      const i = y * w + x;
      // El exterior del arco y su antialias pertenecen al contorno, no a la tinta.
      if (radius) {
        const dx = Math.min(x - b.x, b.x + b.width - 1 - x);
        const dy = Math.min(y - b.y, b.y + b.height - 1 - y);
        if (dx < radius && dy < radius && Math.hypot(radius - dx, radius - dy) > radius - 2)
          return false;
      }
      return owners[i] === id && data[i * 4 + 3] > 100 && contrast(rgb(data, i), bg) > 34;
    };
    // Proyección de la tinta por filas, después por columnas. Un acento o
    // el punto de una i puede estar separado del cuerpo de la letra.
    const counts = new Uint32Array(bottom - top);
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) if (occupied(x, y)) counts[y - top]++;
    }
    let from = top;
    while (from < bottom && lines.length < 150) {
      if (counts[from - top] < 3) {
        from++;
        continue;
      }
      let end = from;
      for (let y = from + 1; y < bottom && y - end <= 3; y++) if (counts[y - top] >= 3) end = y;
      const start = from;
      from = end + 1;
      const height = end - start + 1;
      if (height < 2 || height > 144) continue;
      const maxSpace = Math.max(5, Math.round(height * 0.81));
      let first = -1,
        last = -1,
        highest = h,
        lowest = 0,
        ink = 0;
      function emit() {
        if (first < 0 || lines.length >= 150) return;
        const span = last - first + 1,
          hh = lowest - highest + 1;
        if (span < Math.max(5, hh * 0.55) || hh < 2 || ink < 6 || ink > span * hh * 0.91) return;
        for (let pad = 2; pad >= 0; pad--) {
          const x = Math.max(left, first - pad),
            y = Math.max(top, highest - pad);
          const line = {
            x,
            y,
            width: Math.min(right, last + 1 + pad) - x,
            height: Math.min(bottom, lowest + 1 + pad) - y,
          };
          if (
            !surfaces.some((s) => overlap(s, line) && !(frames.has(s) && inside(line, s))) &&
            !lines.some((s) => overlap(s, line))
          ) {
            lines.push(line);
            break;
          }
        }
      }
      for (let x = left; x < right; x++) {
        if (first >= 0 && x - last > maxSpace + 1) {
          emit();
          first = -1;
          highest = h;
          lowest = ink = 0;
        }
        for (let y = start; y <= end; y++)
          if (occupied(x, y)) {
            if (first < 0) first = x;
            last = x;
            highest = Math.min(highest, y);
            lowest = Math.max(lowest, y);
            ink++;
          }
      }
      emit();
    }
  }
  const sx = nativeWidth / w,
    sy = nativeHeight / h;
  return [...surfaces, ...lines]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((b, id): Region => {
      const fill = sampleRing(image, b, Math.min(4, Math.floor(b.height / 4)));
      const saturated = vivid(fill);
      const ratio = b.width / b.height;
      const kind = frames.has(b)
        ? 'frame'
        : footers.has(b) || floating.has(b) || badges.has(b)
          ? 'button'
          : lines.includes(b)
            ? 'text'
            : ratio >= 2 && b.height >= 18 && b.height <= 86 && hasChevron(image, b, fill)
              ? 'select'
              : saturated && ratio > 1.3 && b.height < 160
                ? 'button'
                : ratio >= 2 && b.height >= 18 && b.height < 160
                  ? b.height > 78
                    ? 'textarea'
                    : 'input'
                  : 'rectangle';
      const x = Math.round(b.x * sx),
        y = Math.round(b.y * sy);
      return {
        x,
        y,
        width: Math.round((b.x + b.width) * sx) - x,
        height: Math.round((b.y + b.height) * sy) - y,
        kind,
        id,
        enabled: true,
        ...(floating.has(b) && { floating: true }),
        transcription: '',
      };
    });
}
