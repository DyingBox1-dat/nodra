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
  /** Lo que escribe la persona: sustituye a los píxeles de la captura. */
  transcription: string;
  /** Lo que se ha leído dentro. Es solo una pista: los píxeles no cambian. */
  recognized?: string;
  floating?: boolean;
}

export const right = (r: Rect) => r.x + r.width;
export const bottom = (r: Rect) => r.y + r.height;
export const area = (r: Rect) => r.width * r.height;
export const overlap = (a: Rect, b: Rect) =>
  a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);
export const inside = (a: Rect, b: Rect) =>
  a.x >= b.x && a.y >= b.y && right(a) <= right(b) && bottom(a) <= bottom(b);
/** Hueco entre dos cajas; es negativo si se pisan en ese sentido. */
export const gapX = (a: Rect, b: Rect) => Math.max(a.x, b.x) - Math.min(right(a), right(b));
export const gapY = (a: Rect, b: Rect) => Math.max(a.y, b.y) - Math.min(bottom(a), bottom(b));
/** Si dos bordes están alineados. */
export const close = (a: number, b: number) => Math.abs(a - b) <= 3;
export const grow = ({ x, y, width, height }: Rect, pad: number): Rect => ({
  x: x - pad,
  y: y - pad,
  width: width + 2 * pad,
  height: height + 2 * pad,
});
/** La caja más pequeña que las contiene todas. */
export function union(boxes: Rect[]): Rect {
  const x = Math.min(...boxes.map((b) => b.x)),
    y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map(right)) - x,
    height: Math.max(...boxes.map(bottom)) - y,
  };
}

/** Una ficha agrupa lo que tiene dentro. Sobre una foto o un degradado también puede haber cosas. */
export function containsRegion(parent: Region, child: Region) {
  return (
    (parent.kind === 'frame' || parent.kind === 'image') &&
    area(parent) > area(child) &&
    inside(child, parent)
  );
}
export function parentRegion(child: Region, regions: Region[]) {
  let nearest: Region | undefined;
  for (const r of regions)
    if (
      r.enabled &&
      r.kind === 'frame' &&
      containsRegion(r, child) &&
      (!nearest || area(r) < area(nearest))
    )
      nearest = r;
  return nearest;
}
/** Las regiones como un esquema: detrás de cada ficha, lo que tiene dentro. */
export function outline(regions: Region[]) {
  const rows: { region: Region; index: number; depth: number }[] = [];
  const all = regions.map((region, index) => ({ region, index }));
  const inner = Map.groupBy(all, ({ region }) => parentRegion(region, regions));
  const add = (parent: Region | undefined, depth: number) =>
    inner.get(parent)?.forEach((item) => {
      rows.push({ ...item, depth });
      add(item.region, depth + 1);
    });
  add(undefined, 0);
  return rows;
}
export function floatsAbove(a: Region, b: Region) {
  return a.floating && a.kind === 'button' && !b.floating && area(a) < area(b) && !inside(a, b);
}
/** Si se pisan sin que una contenga a la otra: no se sabría de quién es cada píxel. */
export const crosses = (a: Region, b: Region) =>
  overlap(a, b) &&
  !floatsAbove(a, b) &&
  !floatsAbove(b, a) &&
  !containsRegion(a, b) &&
  !containsRegion(b, a);
