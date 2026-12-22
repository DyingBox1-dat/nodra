import { cluster, median, readInk, type Ink } from './ink';
import { clean, contrast, rgb } from './pixels';
import {
  area,
  bottom,
  close,
  crosses,
  gapX,
  gapY,
  grow,
  inside,
  overlap,
  right,
  union,
  type Rect,
  type Region,
  type RegionKind,
} from './regions';
import { findSurfaces, vivid, type Box } from './surfaces';

export function detect(source: ImageData, nativeWidth: number, nativeHeight: number): Region[] {
  const cleaned = clean(source),
    image = cleaned ?? source;
  const { width: w, height: h, data } = image;
  const surfaces = findSurfaces(image, !!cleaned),
    { boxes } = surfaces;
  const { icons, big, unit, ...read } = readInk(image, surfaces);
  let texts = read.texts;
  let drawings = [...icons, ...big.filter((s) => s.toggle)];
  const alive = () => boxes.map((_, n) => n).filter((n) => n && !boxes[n].gone);
  /* --- Grupos de opciones: solo tienen contorno, y el título monta sobre él. --- */
  for (const s of big) {
    if (!s.hollow) continue;
    const { x, y, width, height, owner: parent } = s;
    const title = texts.filter((t) => t.owner === parent && overlap(t, s) && !inside(t, s));
    const items = [...texts, ...drawings, ...big].filter(
      (t) => t !== s && t.owner === parent && inside(t, s)
    );
    if (!items.length) continue;
    const n = boxes.length;
    boxes.push({
      ...union([{ x, y, width, height }, ...title]),
      fill: boxes[parent].fill,
      flat: true,
      border: 1,
      ground: boxes[parent].fill,
      parent,
    });
    for (const t of [...items, ...title]) t.owner = n;
    boxes.forEach((b, k) => {
      if (k < n && b.parent === parent && inside(b, s)) b.parent = n;
    });
  }
  /* --- Fotos y dibujos: trozos sin nada escrito que se tocan. --- */
  const written = new Set<number>();
  // Lo que hay dentro de una casilla o de un aro pequeño es un dibujo.
  const ringed = (t: Ink) => {
    const b = boxes[t.owner];
    return t.owner > 0 && contrast(b.fill, b.ground) <= 6 && b.height < 2.6 * unit && t.letters < 3;
  };
  drawings.push(...texts.filter(ringed));
  texts = texts.filter((t) => !ringed(t));
  for (const { owner } of texts) for (let n = owner; n > 0; n = boxes[n].parent) written.add(n);
  type Piece = Rect & { owner: number; n?: number };
  const pieces: Piece[] = big.filter((s) => !s.hollow && !s.toggle);
  // Barras de un gráfico: vacías, igual de anchas, con la misma base y distinta altura.
  const bare = alive()
    .filter((n) => !written.has(n) && boxes[n].flat)
    .map((n) => ({ ...boxes[n], n }));
  for (const bars of cluster(
    bare,
    (a, b) =>
      a.parent === b.parent &&
      Math.abs(bottom(a) - bottom(b)) <= 2 &&
      Math.abs(a.width - b.width) <= 2 &&
      gapX(a, b) < 3 * a.width
  )) {
    const heights = bars.map((b) => b.height);
    if (bars.length < 3 || Math.max(...heights) < 1.3 * Math.min(...heights)) continue;
    for (const bar of bars) boxes[bar.n].gone = true;
    pieces.push({ ...union(bars), owner: bars[0].parent });
  }
  for (const n of alive()) {
    const b = boxes[n];
    if (written.has(n) || b.flat) continue;
    b.gone = true;
    pieces.push({ x: b.x, y: b.y, width: b.width, height: b.height, owner: b.parent });
  }
  // Muchos dibujos pegados en filas y columnas son una trama, y no iconos.
  for (const mesh of cluster(
    drawings,
    (a, b) => a.owner === b.owner && Math.max(gapX(a, b), gapY(a, b)) < Math.min(a.height, b.height)
  ))
    if (mesh.length > 30) pieces.push({ ...union(mesh), owner: mesh[0].owner });
  while (pieces.some((p) => boxes[p.owner].gone))
    for (const p of pieces) if (boxes[p.owner].gone) p.owner = boxes[p.owner].parent;
  const joint = (a: Piece, b: Piece) => a.owner === b.owner && gapX(a, b) <= 3 && gapY(a, b) <= 3;
  // Las motas y las cajas vacías que tocan una foto son parte de ella.
  const specks: Piece[] = [
    ...drawings,
    ...texts.filter((t) => t.letters < 3),
    ...alive().flatMap((n) => (written.has(n) ? [] : { ...boxes[n], owner: boxes[n].parent, n })),
  ];
  let pictures = cluster([...pieces, ...specks], joint).flatMap((parts): Piece[] => {
    if (!parts.some((p) => pieces.includes(p))) return [];
    for (const { n } of parts) if (n) boxes[n].gone = true;
    return [{ ...union(parts), owner: parts[0].owner }];
  });
  for (let n = 0; n !== pictures.length; ) {
    n = pictures.length;
    pictures = cluster(pictures, joint).map((p) => ({ ...union(p), owner: p[0].owner }));
  }
  const drawn = (r: Rect) => pictures.some((p) => inside(r, p));
  drawings = drawings.filter((d) => !drawn(d));
  texts = texts.filter((t) => !(t.letters < 3 && drawn(t)));

  /* --- Fichas partidas en franjas: foto y cuerpo, filas de una tabla, barra al pie. --- */
  type Part = Rect & { parent: number; n: number };
  const parts = () =>
    alive().flatMap((n): Part[] => (boxes[n].floating ? [] : [{ ...boxes[n], n }]));
  const grids = new Set<number>();
  /** Pasa a otra caja todo lo que tenía una. */
  function move(from: number, to: number) {
    boxes[from].gone = true;
    for (const item of [...texts, ...drawings, ...pictures])
      if (item.owner === from) item.owner = to;
    for (const box of boxes) if (box.parent === from) box.parent = to;
  }
  /** Celdas del mismo color separadas solo por el redondeo de la pantalla. */
  const seam = (a: Part, b: Part) => {
    const { fill, ground } = boxes[a.n];
    const limit = Math.max(4, 0.7 * contrast(fill, ground));
    let marks = 0;
    for (let k = 1; k < 8; k++)
      for (let x = right(a) - 1; x <= b.x; x++) {
        const y = Math.round(a.y + (a.height * k) / 8);
        if (x >= 0 && x < w && y < h && contrast(rgb(data, y * w + x), fill) > limit) marks++;
      }
    return marks < 3;
  };
  // Las celdas de una cuadrícula son una sola ficha, y no un montón de cajas.
  for (const cells of cluster(
    parts(),
    (a, b) =>
      a.parent === b.parent &&
      ((Math.abs(gapX(a, b)) <= 3 && close(a.y, b.y) && close(bottom(a), bottom(b))) ||
        (Math.abs(gapY(a, b)) <= 3 && close(a.x, b.x) && close(right(a), right(b))))
  )) {
    const whole = union(cells);
    const apart = (from: 'x' | 'y') => cells.some((c) => c[from] > cells[0][from] + 3);
    if (!apart('x') || !apart('y') || cells.length < 4) continue;
    const main = cells.reduce((best, c) => (area(c) > area(best) ? c : best)).n;
    for (const { n } of cells) if (n !== main) move(n, main);
    Object.assign(boxes[main], whole);
    grids.add(main);
  }
  for (const row of cluster(
    parts(),
    (a, b) =>
      a.parent === b.parent &&
      close(a.y, b.y) &&
      close(bottom(a), bottom(b)) &&
      close(right(a), b.x) &&
      contrast(boxes[a.n].fill, boxes[b.n].fill) <= 3 &&
      seam(a, b)
  )) {
    for (const cell of row.slice(1)) move(cell.n, row[0].n);
    Object.assign(boxes[row[0].n], union(row));
  }
  for (const stack of cluster(
    [...parts(), ...pictures.map((p): Part => ({ ...p, parent: p.owner, n: 0 }))],
    (a, b) =>
      a.parent === b.parent &&
      close(a.x, b.x) &&
      close(right(a), right(b)) &&
      Math.abs(gapY(a, b)) <= 3
  )) {
    const flats = stack.filter((p) => p.n && boxes[p.n].flat && written.has(p.n));
    if (stack.length < 2 || !flats.length) continue;
    const whole = union(stack);
    if ((whole.x < 1 && right(whole) >= w) || (whole.y < 1 && bottom(whole) >= h)) continue;
    const same = (p: Part) => flats.filter((q) => contrast(boxes[p.n].fill, boxes[q.n].fill) <= 3);
    const weight = (p: Part) =>
      same(p).reduce(
        (sum, q) => sum + area(q) * (1 + texts.filter((t) => t.owner === q.n).length),
        0
      );
    const main = flats.reduce((best, p) => (weight(p) > weight(best) ? p : best));
    for (const p of same(main)) if (p !== main) move(p.n, main.n);
    for (const p of stack) {
      const b: Box | undefined = boxes[p.n];
      if (p.n && !b.gone && p !== main)
        Object.assign(b, { x: whole.x, width: whole.width, parent: main.n });
    }
    for (const p of pictures) if (p.owner === main.parent && inside(p, whole)) p.owner = main.n;
    Object.assign(boxes[main.n], whole);
  }

  /* --- Qué es cada caja, por lo que tiene dentro. --- */
  const kinds = boxes.map((b, n) => (n && !b.gone ? kindOf(b, n) : 'frame'));
  function kindOf(b: Box, n: number): RegionKind {
    const { width, height, flat } = b;
    const own = texts.filter((t) => t.owner === n),
      signs = [...drawings, ...pictures].filter((d) => d.owner === n),
      nested = alive().filter((k) => boxes[k].parent === n);
    if (grids.has(n)) return 'frame';
    // La muestra de un producto o la foto de una ficha, aunque lleve una etiqueta encima.
    const scene = signs.some((s) => area(s) > 0.15 * area(b));
    if (!own.length && nested.every((k) => !written.has(k) || area(boxes[k]) < 0.15 * area(b))) {
      const inner = [...nested.map((k) => boxes[k]), ...signs];
      // Un interruptor es una píldora con un círculo a un lado.
      const knob = inner.length < 2 && width > 1.5 * height && inner[0]?.height > 0.4 * height;
      if (inner.length && Math.max(width, height) < 9 * unit && (knob || height > 2.6 * unit)) {
        for (const k of nested) boxes[k].gone = true;
        return 'button';
      }
      if (scene) {
        for (const k of nested) if (!written.has(k)) boxes[k].gone = true;
        return 'image';
      }
    }
    // Lo que va de lado a lado de la pantalla es una barra, no un campo.
    const bar = b.x < 1 || right(b) >= w;
    if (nested.length || (bar && own.length)) return flat ? 'frame' : 'image';
    if (!own.length && !signs.length)
      return !flat
        ? 'image'
        : b.border && width > 3 * height && height > 2 * unit && height < 8 * unit
          ? 'input'
          : 'rectangle';
    if (!own.length) {
      const long = Math.max(width, height),
        short = Math.min(width, height);
      if (long > 9 * unit || (signs.length > 1 && long > 3 * short))
        return flat ? 'frame' : 'image';
      return short < 2.6 * unit ? 'rectangle' : 'button';
    }
    const content = union([...own, ...signs]);
    const ml = content.x - b.x,
      mr = right(b) - right(content),
      mt = content.y - b.y,
      mb = bottom(b) - bottom(content);
    const centered = Math.abs(ml - mr) <= Math.max(4, 0.15 * (ml + mr));
    const size = median(own.map((t) => t.height));
    const rows = own.filter((t) => !own.some((o) => o !== t && o.y < t.y && gapY(o, t) < 0)).length;
    const level = Math.abs(mt - mb) <= Math.max(4, 0.6 * size);
    const family = () =>
      alive().some((k) => {
        const o = boxes[k];
        return (
          k !== n &&
          o.parent === b.parent &&
          close(o.x, b.x) &&
          close(right(o), right(b)) &&
          contrast(o.fill, b.fill) <= 3
        );
      });
    if (rows === 1 && height < 5.5 * size && level) {
      if (icons.some((d) => d.owner === n && d.arrow === 'down' && d.x > right(own.at(-1)!)))
        return 'select';
      if (own.length > 1) return 'frame';
      if (centered) {
        if (own[0].words < 5 || ml > 2.2 * size) return 'button';
        // Un texto largo que llena su caja no dice nada: manda lo que sean sus hermanas.
        return family() ? 'input' : 'frame';
      }
      if (vivid(b.fill) && !vivid(boxes[b.parent].fill)) return 'button';
      // Varias iguales con un icono delante son botones. Un campo vacío lleva la letra más floja.
      if (
        signs.some((s) => right(s) < own[0].x) &&
        own[0].tone >
          0.7 *
            median(
              texts.map((t) => t.tone),
              0.8
            ) &&
        family()
      )
        return 'button';
      // Una opción marcada de un menú tiene encima o debajo otras que empiezan en su misma columna.
      const sibling = texts.some(
        (t) =>
          t.owner === b.parent &&
          close(t.x, own[0].x) &&
          Math.abs(t.y - own[0].y) < 2.4 * height &&
          Math.abs(t.height - own[0].height) < 0.5 * own[0].height
      );
      return sibling ? 'button' : 'input';
    }
    if (!flat) return 'image';
    const alike = own.every(
      (t) => Math.abs(t.height - size) < 0.4 * size && Math.abs(t.tone - own[0].tone) < 60
    );
    return alike &&
      !signs.length &&
      !vivid(b.fill) &&
      rows < 4 &&
      ml < 2.5 * size &&
      mb > 2 * mt &&
      width > 1.8 * height
      ? 'textarea'
      : 'frame';
  }

  /* --- Propuesta, sin zonas que se crucen. --- */
  const out: Region[] = [];
  function add(box: Rect, kind: RegionKind, floating?: boolean) {
    const { x, y, width, height } = box;
    const r: Region = { x, y, width, height, kind, id: 0, enabled: true, transcription: '' };
    if (floating) r.floating = true;
    return !out.some((o) => crosses(o, r)) && out.push(r) > 0;
  }
  /** Si todo lo que la rodea se propone también, y no es un control que ya la incluye. */
  const shown = (n: number): boolean =>
    n < 1 || (!boxes[n].gone && /frame|image/.test(kinds[n]) && shown(boxes[n].parent));
  for (const n of alive().sort((a, b) => area(boxes[b]) - area(boxes[a])))
    if (shown(boxes[n].parent)) add(boxes[n], kinds[n], boxes[n].floating);
  const place = (r: Ink | Piece, pads: number[], kind: RegionKind) => {
    if (!shown(r.owner) || (kinds[r.owner] === 'image' && boxes[r.owner].flat)) return;
    pads.some((pad) => {
      const box = grow(r, pad),
        x = Math.max(0, box.x),
        y = Math.max(0, box.y);
      const width = Math.min(w, right(box)) - x,
        height = Math.min(h, bottom(box)) - y;
      return add({ x, y, width, height }, kind);
    });
  };
  for (const p of pictures) {
    // Lo que monta a medias sobre una foto manda: la foto se recorta hasta ahí.
    for (const o of out) {
      if (!overlap(o, p) || inside(o, p) || inside(p, o)) continue;
      const cuts = [
        { ...p, height: o.y - p.y },
        { ...p, y: bottom(o), height: bottom(p) - bottom(o) },
        { ...p, width: o.x - p.x },
        { ...p, x: right(o), width: right(p) - right(o) },
      ];
      Object.assign(
        p,
        cuts.reduce((best, c) => (area(c) > area(best) ? c : best))
      );
    }
    place(p, [0], 'image');
  }
  for (const t of texts) place(t, [2, 1, 0], 'text');
  for (const d of drawings)
    if (Math.max(d.width, d.height) >= 0.8 * unit) place(d, [0], d.toggle ? 'button' : 'image');
  const sx = nativeWidth / w,
    sy = nativeHeight / h;
  out.sort((a, b) => a.y - b.y || a.x - b.x || area(b) - area(a));
  // La revisión abre marcada la región 0 y la pone por delante: que no sea el fondo de otras.
  const first = out.findIndex(
    (r) => r.kind !== 'image' || !out.some((o) => o !== r && inside(o, r))
  );
  return out.map((r, i) => {
    const x = Math.round(r.x * sx),
      y = Math.round(r.y * sy),
      width = Math.round(right(r) * sx) - x,
      height = Math.round(bottom(r) * sy) - y;
    return { ...r, x, y, width, height, id: i === first ? 0 : i + Number(i < first) };
  });
}
