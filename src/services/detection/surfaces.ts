import { findBlobs } from './blobs';
import { contrast, dominant, fitPlane, middle, rgb, type Point } from './pixels';
import { area, bottom, close, gapX, gapY, inside, overlap, right, type Rect } from './regions';

/** Una superficie con forma de caja: botón, campo, ficha, foto lisa… La primera es la página. */
export interface Box extends Rect {
  fill: number;
  /** Un color liso o un degradado recto en casi toda la superficie: se puede pintar igual. */
  flat: boolean;
  border: number;
  /** Color del fondo que tiene justo al lado. */
  ground: number;
  /** En qué caja está. */
  parent: number;
  floating?: boolean;
  /** Se ha unido a otra o ha resultado ser una letra o un trozo de foto. */
  gone?: boolean;
}
const NONE = 65535;

export function vivid(c: number) {
  const channels = [c >> 16, (c >> 8) & 255, c & 255];
  return Math.max(...channels) - Math.min(...channels) > 55;
}

const light = (c: number) => ((c >> 16) + ((c >> 8) & 255) + (c & 255)) / 3;

export type Surfaces = ReturnType<typeof findSurfaces>;

/** Busca las cajas y marca como tinta lo que cada una lleva encima. */
export function findSurfaces(image: ImageData, noisy = false) {
  const { width: w, height: h, data } = image;
  const { ids, list } = findBlobs(
    new Uint32Array(data.buffer, data.byteOffset, w * h),
    w,
    h,
    noisy ? 6 : 2,
    24
  );
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= w || y >= h ? -1 : ids[Math.floor(y) * w + Math.floor(x)];
  const touches = (b: Rect) => !b.x || !b.y || right(b) === w || bottom(b) === h;

  /** Quita las colas finas de una mancha, como el borde de una ficha del color de su foto. */
  function trim(b: Rect, i: number): Rect {
    let { x, y } = b,
      x2 = right(b) - 1,
      y2 = bottom(b) - 1;
    /** Si la mancha llena algo más que una raya en esa fila (o columna). */
    const full = (across: boolean, d: number) => {
      const from = across ? x : y,
        to = across ? x2 : y2;
      let hits = 0;
      for (let k = from; k <= to; k++) if ((across ? at(k, d) : at(d, k)) === i) hits++;
      return hits > 0.08 * (to - from);
    };
    const solid = (across: boolean, d: number, step: number) =>
      [0, 1, 2, 3].every((n) => full(across, d + n * step));
    while (y < y2 && !solid(true, y, 1)) y++;
    while (y < y2 && !solid(true, y2, -1)) y2--;
    while (x < x2 && !solid(false, x, 1)) x++;
    while (x < x2 && !solid(false, x2, -1)) x2--;
    return { x, y, width: x2 - x + 1, height: y2 - y + 1 };
  }
  /** Primera y última columna de la mancha en cada fila. */
  function outline(b: Rect, i: number) {
    const rows: [number, number][] = [];
    for (let y = b.y; y < bottom(b); y++) {
      let from = b.x,
        to = right(b);
      while (from < to && ids[y * w + from] !== i) from++;
      while (from < to && ids[y * w + to - 1] !== i) to--;
      rows.push([from, to]);
    }
    return rows;
  }
  function paint(b: Rect, i: number) {
    const points: Point[] = [];
    const step = Math.max(1, Math.floor(Math.sqrt(area(b) / 900)));
    for (let y = b.y; y < bottom(b); y += step)
      for (let x = b.x; x < right(b); x += step)
        if (ids[y * w + x] === i) points.push({ x, y, color: rgb(data, y * w + x) });
    const fill = dominant(points.map((p) => p.color));
    const most = (near: (p: Point) => boolean, share: number) =>
      points.filter(near).length >= points.length * share;
    let flat = most((p) => contrast(p.color, fill) <= 6, 0.6);
    if (!flat) {
      const plane = fitPlane(points);
      flat = !!plane && most((p) => plane.off(p) <= 5, 0.9);
    }
    return { fill, flat, cover: (points.length * step * step) / area(b) };
  }
  function surface(i: number) {
    const blob = list[i];
    if (Math.min(blob.width, blob.height) < 9 || blob.count < 0.1 * area(blob)) return;
    const b = trim(blob, i),
      side = Math.min(b.width, b.height);
    if (side < 9) return;
    const rows = outline(b, i),
      solid = rows.reduce((sum, [from, to]) => sum + to - from, 0) / area(b);
    if (solid < 0.75) return;
    // Una caja llega recta al centro de sus cuatro lados; las letras casi nunca.
    const inset = Math.min(4, 1 + Math.round(0.04 * side));
    const hits = [0, 0, 0, 0];
    for (let k = 0; k < 9; k++) {
      const x = Math.floor(b.x + b.width * (0.32 + 0.045 * k)),
        [from, to] = rows[Math.floor(b.height * (0.32 + 0.045 * k))];
      if (at(x, b.y + inset) === i) hits[0]++;
      if (at(x, bottom(b) - 1 - inset) === i) hits[1]++;
      if (from - b.x <= inset) hits[2]++;
      if (right(b) - to <= inset) hits[3]++;
    }
    if (Math.min(...hits) < 6) return;
    // Un icono de documento tiene una esquina doblada; un botón, las dos iguales.
    const lean = (y: number) => rows[y][0] - b.x - (right(b) - rows[y][1]);
    const d = Math.round(side * 0.12);
    const bent = Math.abs(lean(d) - lean(b.height - 1 - d)) > Math.max(2, 0.1 * b.width);
    if (bent && side < 40 && b.width < 1.5 * b.height) return;
    const { cover, ...color } = paint(b, i);
    if (cover > 0.2)
      return { ...b, ...color, border: 0, ground: 0, parent: 0, i, rows, cover, solid };
  }
  /**
   * Los colores al alejarse de una caja por el centro de un lado, que así vale también para
   * píldoras y círculos. Lados: 0 arriba, 1 abajo, 2 izquierda, 3 derecha.
   */
  function* rays(b: Rect, side: number) {
    for (let k = 0; k < 9; k++) {
      const along = 0.38 + 0.03 * k;
      yield (d: number) => {
        const x = side < 2 ? b.x + b.width * along : side > 2 ? right(b) - 1 + d : b.x - d,
          y = side > 1 ? b.y + b.height * along : side ? bottom(b) - 1 + d : b.y - d;
        return at(x, y) < 0 ? -1 : rgb(data, Math.floor(y) * w + Math.floor(x));
      };
    }
  }
  /**
   * Lo que le falta a un lado: el grosor de su borde y si lo hay, o el píxel que quedó a medias
   * por el suavizado.
   */
  function rim(b: Rect, side: number) {
    const widths: number[] = [],
      tones: number[] = [];
    for (const look of rays(b, side)) {
      const inner = look(-1),
        colors = [1, 2, 3, 4, 5, 6].map(look).filter((c) => c >= 0);
      const outer = colors.at(-1) ?? inner,
        step = contrast(inner, outer);
      // Una raya se aparta del camino que va de un color al otro.
      const detours = colors.map((c) => contrast(inner, c) + contrast(c, outer) - step);
      const most = Math.max(0, ...detours.slice(0, 4)),
        start = detours.indexOf(most);
      const end = colors.findIndex(
        (c, d) => d > start && contrast(c, colors[start]) > Math.max(4, most / 6)
      );
      // Una raya acaba de golpe; una sombra se va aclarando poco a poco.
      const drop = colors.map((c, d) => (d > start ? contrast(c, colors[d - 1]) : 0));
      const sharp = Math.max(...drop) > 0.45 * contrast(colors[start] ?? outer, outer);
      if (most > 9 && end > 0 && end < 5 && sharp) {
        tones.push(colors[start]);
        widths.push(end);
      } else
        widths.push(step > 9 && detours[0] <= 6 && contrast(colors[0], outer) > step / 2 ? 1 : 0);
    }
    const line = tones.length > 4;
    return { width: widths.sort((a, b) => a - b)[4], line, tone: line ? dominant(tones) : 0 };
  }
  /**
   * El borde de una caja con sombra. Pegados no se distinguen, pero el borde tiene el mismo
   * color en todos los lados y acaba de golpe en alguno. En una imagen con ruido los tonos ya
   * no son exactos, y no se puede saber.
   */
  function ring(b: Rect, fill: number) {
    const sides = [0, 1, 2, 3].flatMap((side) => {
      const looks = [...rays(b, side)];
      const colors = [1, 2, 3, 4, 5, 6].map((d) => looks.map((look) => look(d)));
      return colors.flat().includes(-1) ? [] : [colors.map(middle)];
    });
    if (sides.length < 3) return;
    const tone = sides[0][0];
    const same = (d: number) => sides.every((colors) => contrast(colors[d], tone) <= 2);
    let width = 0;
    while (width < 4 && same(width)) width++;
    if (!width || width > 3) return;
    const apart = sides.some(
      ([, , , , , c]) => contrast(fill, tone) + contrast(tone, c) - contrast(fill, c) > 6
    );
    const sharp = sides.some(
      (colors) => contrast(tone, colors[width]) > 3 + 2 * contrast(colors[width], colors[width + 1])
    );
    if (apart && sharp) return { width, line: true, tone };
  }
  /** Recorre los píxeles que hay al alejarse de una caja por el centro de un lado. */
  function leave<T>(b: Rect, side: number, found: (i: number, steps: number) => T | undefined) {
    const [dx, dy] = [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ][side];
    let x = dx ? (dx < 0 ? b.x : right(b) - 1) : Math.floor(b.x + b.width / 2),
      y = dy ? (dy < 0 ? b.y : bottom(b) - 1) : Math.floor(b.y + b.height / 2);
    for (let steps = 0; at((x += dx), (y += dy)) >= 0; steps++) {
      const result = found(y * w + x, steps);
      if (result !== undefined) return result;
    }
  }

  // El fondo de la página es la mancha más grande de las que tocan el borde.
  let page = 0;
  list.forEach((blob, i) => {
    if (i && touches(blob) && blob.count > list[page].count) page = i;
  });
  const paper = page ? paint(list[page], page).fill : -1;
  const boxes: Box[] = [
    {
      x: 0,
      y: 0,
      width: w,
      height: h,
      fill: paper,
      flat: true,
      border: 0,
      ground: paper,
      parent: -1,
    },
  ];
  /** De qué caja es fondo cada mancha: 0 la página, -1 ninguna y NONE de cualquiera. */
  const backs = new Int32Array(list.length).fill(-1);
  backs[page] = 0;
  const outlines: (Rect & { rows: [number, number][] })[] = [{ ...boxes[0], rows: [] }];
  const found = list.flatMap((_, i) => (i && i !== page && surface(i)) || []);
  found.sort((a, b) => area(b) - area(a));
  for (const [k, { i, rows, cover, solid, ...blob }] of found.entries()) {
    // Tantas superficies son un dibujo de cuadros, como el que representa lo transparente.
    if (k > 500) {
      backs[i] = NONE;
      continue;
    }
    const { x, y, width, height, fill } = blob;
    // Un panel del mismo color que la página y pegado al borde es la misma página.
    if (touches(blob) && contrast(fill, paper) <= 3) {
      backs[i] = 0;
      continue;
    }
    let rims = [0, 1, 2, 3].map((side) => rim(blob, side));
    const lines = rims.filter((r) => r.line);
    const even = (a: (typeof rims)[0], b: (typeof rims)[0], most: number) =>
      a.line && b.line && contrast(a.tone, b.tone) <= most;
    const whole = lines.length < 4 && blob.flat && !noisy ? ring(blob, fill) : undefined;
    if (whole) rims = rims.map(() => whole);
    // Una sombra corta parece una raya, pero cambia de tono de arriba abajo.
    else if (
      lines.length > 2 &&
      !(even(rims[0], rims[1], 6) && even(rims[2], rims[3], 6)) &&
      !lines.some((r) => lines.filter((o) => even(o, r, 3)).length > 2)
    )
      rims = rims.map((r) => (r.line ? { ...r, width: 0, line: false } : r));
    const [top, base, left, end] = rims;
    const box: Box = {
      ...blob,
      x: x - left.width,
      y: y - top.width,
      width: width + left.width + end.width,
      height: height + top.width + base.width,
      border: rims.filter((r) => r.line).length > 2 ? Math.max(...rims.map((r) => r.width)) : 0,
    };
    // Un borde grueso también es una mancha: se queda la caja de dentro, que ya lo incluye.
    const twin = boxes.findIndex(
      (b) =>
        close(b.x, box.x) &&
        close(b.y, box.y) &&
        close(right(b), right(box)) &&
        close(bottom(b), bottom(box))
    );
    if (box.border && twin > 0) {
      Object.assign(boxes[twin], { fill, flat: box.flat, border: box.border });
      outlines[twin] = { ...blob, rows };
      backs[i] = twin;
      continue;
    }
    // Dos cajas pegadas comparten la raya que las separa.
    for (const b of boxes) {
      if (!overlap(b, box) || inside(box, b)) continue;
      if (gapY(b, box) >= -4) {
        if (b.y > box.y) box.height = b.y - box.y;
        else {
          box.height = bottom(box) - bottom(b);
          box.y = bottom(b);
        }
      } else if (gapX(b, box) >= -4) {
        if (b.x > box.x) box.width = b.x - box.x;
        else {
          box.width = right(box) - right(b);
          box.x = right(b);
        }
      }
    }
    const around = boxes.filter((b) => inside(box, b)).at(-1)!;
    box.parent = boxes.indexOf(around);
    const sides = [0, 1, 2, 3],
      short = Math.min(width, height);
    // El fondo que tiene alrededor. Las celdas de una tabla solo lo tienen encima y debajo.
    // El trazo de una letra que rodea su hueco no es un fondo: tiene que ser más grande.
    const near = sides.flatMap(
      (side) =>
        leave(box, side, (p) => {
          const id = ids[p];
          if (id !== i && (backs[id] >= 0 || list[id].count > 12 * area(box))) return rgb(data, p);
        }) ?? []
    );
    near.sort((a, b) => contrast(b, fill) - contrast(a, fill));
    box.ground = near[1] ?? around.fill;
    // El hueco de una letra: lo rodea un trazo grueso de un solo color y al otro lado hay lo mismo.
    // Se compara la claridad: el suavizado de Windows deja flecos de color.
    const step = (c: number) => Math.abs(light(c) - light(fill));
    const strokes: number[] = [];
    const hole = sides.every((side) => {
      let peak = fill,
        thick = 0;
      const back = leave(blob, side, (p) => {
        const c = rgb(data, p);
        if (step(c) > step(peak)) peak = c;
        // Si lo que la rodea es el fondo, es una ficha entre otras.
        if (step(c) > 15 && backs[ids[p]] >= 0 && contrast(c, fill) > step(peak) / 2) return false;
        if (step(c) > 0.7 * step(peak)) thick++;
        return (step(peak) > 15 && contrast(c, fill) < step(peak) / 2) || undefined;
      });
      strokes.push(peak);
      return back && thick > 0.2 * short && thick < 1.5 * short && contrast(peak, strokes[0]) < 60;
    });
    if (hole) continue;
    // Un aro enseña el fondo que tiene detrás: relleno, como el de un reloj, o en todo su centro.
    const middle = [0.35, 0.45, 0.5, 0.55, 0.65];
    const spot = (u: number, v: number) => at(x + width * u, y + height * v);
    const center = rgb(data, Math.floor(y + height / 2) * w + Math.floor(x + width / 2));
    if (
      contrast(fill, box.ground) <= 6
        ? solid < 0.79 && short < 32
        : cover < 0.75 &&
          contrast(center, box.ground) <= 9 &&
          middle.every((u) => middle.every((v) => spot(u, v) !== i))
    )
      continue;
    const crossed = boxes.filter((b) => overlap(b, box) && !inside(box, b));
    if (crossed.length) {
      // Un botón redondeado y de color puede flotar sobre varias cosas más grandes que él.
      if (!vivid(fill) || solid > 0.98 || crossed.some((b) => b.floating || area(b) <= area(box)))
        continue;
      box.floating = true;
    }
    backs[i] = boxes.push(box) - 1;
    outlines.push({ ...blob, rows });
  }

  // De quién es cada píxel. El contorno y lo que asoma por las esquinas no son de nadie.
  const owners = new Uint16Array(w * h);
  boxes.forEach((b, n) => {
    if (!n) return;
    const { rows, y: top } = outlines[n];
    for (let y = Math.max(0, b.y - 2); y < Math.min(h, bottom(b) + 2); y++) {
      const [from, to] = rows[y - top] ?? [0, 0];
      if (from >= to && y >= top && y < top + rows.length) continue;
      owners.fill(NONE, y * w + Math.max(0, b.x - 2), y * w + Math.min(w, right(b) + 2));
      if (to - from > 2) owners.fill(n, y * w + from + 1, y * w + to - 1);
    }
  });
  const ink = new Uint32Array(w * h);
  /** Cuánto destaca cada píxel de tinta sobre el fondo que tiene al lado. */
  const depth = new Uint8Array(w * h);
  const behind = boxes.map((b) => b.fill);
  for (let i = 0; i < ink.length; i++) {
    const owner = owners[i],
      back = backs[ids[i]];
    if (owner === NONE) continue;
    if (back === owner || back === NONE) behind[owner] = rgb(data, i);
    else if ((depth[i] = contrast(rgb(data, i), behind[owner])) > (noisy ? 36 : 24))
      ink[i] = owner + 1;
  }
  return { boxes, ink, depth };
}
