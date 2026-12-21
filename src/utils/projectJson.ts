import type { CanvasNode, ProjectDocument } from '../types/editor';
import { scene } from './geometry';

const types = new Set([
  'frame',
  'group',
  'input',
  'textarea',
  'select',
  'checkbox',
  'button',
  'tags',
  'text',
  'rectangle',
  'ellipse',
  'vector',
  'brush',
  'image',
  'annotation',
]);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const size = (v: unknown) => finite(v) && v > 0 && v <= 32768;
const string = (v: unknown) => typeof v === 'string';
const strings = (v: unknown) => Array.isArray(v) && v.every(string);
const image = (v: unknown) => typeof v === 'string' && /^data:image\/[a-z0-9.+-]+[;,]/i.test(v);
const color = (v: unknown) =>
  typeof v === 'string' && CSS.supports('color', v) && !/[<>"';]|url\s*\(|var\s*\(/i.test(v);
const point = (p: { x: number; y: number }) => p && finite(p.x) && finite(p.y);

export function parseProject(text: string, fileName: string): ProjectDocument {
  const data = JSON.parse(text);
  const seen = new Set<string>();
  function valid(n: CanvasNode, depth: number): boolean {
    if (
      !n ||
      depth > 64 ||
      !string(n.id) ||
      !n.id ||
      /[\uD800-\uDFFF]/u.test(n.id) ||
      seen.has(n.id) ||
      !types.has(n.type) ||
      (n.cutMask !== undefined &&
        (!string(n.cutMask) || !/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(n.cutMask))) ||
      !string(n.name)
    )
      return false;
    seen.add(n.id);
    const { padding: p, shadow: s, typography: t, borderRadius: r, content: c } = n;
    if (
      !p ||
      !s ||
      !t ||
      !r ||
      !point(n) ||
      !finite(n.width) ||
      n.width <= 0 ||
      !finite(n.height) ||
      n.height <= 0 ||
      ![
        p.top,
        p.right,
        p.bottom,
        p.left,
        s.x,
        s.y,
        s.spread,
        s.blur,
        r.tl,
        r.tr,
        r.br,
        r.bl,
        t.fontSize,
        t.lineHeight,
        t.letterSpacing,
        n.opacity,
        n.rotation,
        n.fillAlpha,
        n.strokeWidth,
        n.gap,
        n.backdropBlur,
      ].every(finite)
    )
      return false;
    if (
      ![n.fill, n.strokeColor, s.color].every(color) ||
      !string(t.fontFamily) ||
      !['400', '500', '600', '700'].includes(t.fontWeight) ||
      !string(n.componentType) ||
      typeof n.visible !== 'boolean' ||
      typeof n.locked !== 'boolean' ||
      (n.gradientEndColor !== undefined && !color(n.gradientEndColor)) ||
      (n.gradientAngle !== undefined && !finite(n.gradientAngle))
    )
      return false;
    if (c !== undefined) {
      if (!c || typeof c !== 'object' || Array.isArray(c)) return false;
      if (
        ![c.title, c.label, c.value, c.note, c.placeholder, c.badge].every(
          (v) => v === undefined || string(v)
        ) ||
        (c.textColor !== undefined && !color(c.textColor)) ||
        (c.inkUrl !== undefined && !image(c.inkUrl)) ||
        (c.imageUrl !== undefined && !image(c.imageUrl)) ||
        (c.options !== undefined && !strings(c.options)) ||
        (c.tags !== undefined && !strings(c.tags))
      )
        return false;
    }
    if (n.crop && ![n.crop.top, n.crop.right, n.crop.bottom, n.crop.left].every(finite))
      return false;
    if (n.brushShape !== undefined && n.brushShape !== 'round' && n.brushShape !== 'square')
      return false;
    if (
      n.brushSpacing !== undefined &&
      (!finite(n.brushSpacing) || n.brushSpacing < 1 || n.brushSpacing > 200)
    )
      return false;
    if (n.points !== undefined && (!Array.isArray(n.points) || !n.points.every(point)))
      return false;
    if (
      n.extractedPalette !== undefined &&
      (!Array.isArray(n.extractedPalette) || !n.extractedPalette.every(color))
    )
      return false;
    return (
      n.children === undefined ||
      (Array.isArray(n.children) &&
        (!n.children.length || ['frame', 'group', 'rectangle', 'ellipse'].includes(n.type)) &&
        n.children.every((child) => valid(child, depth + 1)))
    );
  }
  const {
    nodes,
    artboardWidth = 960,
    artboardHeight = 760,
    captures = [],
    selectedIds = [],
    pan = { x: 0, y: 0 },
    zoom = 1,
  } = data;
  const name = data.name ?? data.projectName ?? fileName.replace(/\.json$/i, '');
  if (
    (data.application === 'NODRA' && data.version !== 1) ||
    !string(name) ||
    !Array.isArray(nodes) ||
    !size(artboardWidth) ||
    !size(artboardHeight) ||
    !nodes.every((n) => valid(n, 0)) ||
    !strings(selectedIds) ||
    !point(pan) ||
    !finite(zoom) ||
    zoom < 0.05 ||
    zoom > 4 ||
    !Array.isArray(captures) ||
    !captures.every(
      (c) =>
        c &&
        [c.id, c.name, c.createdAt, c.dimensions].every(string) &&
        image(c.dataUrl) &&
        size(c.naturalWidth) &&
        size(c.naturalHeight) &&
        Array.isArray(c.palette) &&
        c.palette.every(color)
    )
  ) {
    throw new Error('Proyecto incompatible');
  }
  const source: ProjectDocument['source'] = data.source;
  if (
    source !== undefined &&
    (!source ||
      !captures.some((c) => c.id === source.captureId) ||
      !Array.isArray(source.regions) ||
      !source.regions.every(
        (r) =>
          r &&
          [r.id, r.name, r.text].every(string) &&
          types.has(r.type) &&
          color(r.fill) &&
          [r.x, r.y, r.width, r.height, r.strokeWidth].every(finite)
      ))
  )
    throw Error('Referencia incompatible');
  const selected = scene(nodes);
  return {
    id: crypto.randomUUID(),
    name,
    presetId: typeof data.presetId === 'string' ? data.presetId : 'imported',
    artboardWidth,
    artboardHeight,
    nodes,
    captures,
    pan,
    zoom,
    source,
    viewInitialized: !!data.pan,
    selectedIds: [...new Set<string>(selectedIds)].filter((id) => selected.has(id)),
    updatedAt: Date.now(),
  };
}
export function serializeProject(doc: ProjectDocument) {
  const { name, presetId, artboardWidth, artboardHeight, nodes, selectedIds, zoom, pan, captures } =
    doc;
  return JSON.stringify(
    {
      application: 'NODRA',
      source: doc.source,
      version: 1,
      name,
      presetId,
      artboardWidth,
      artboardHeight,
      nodes,
      selectedIds,
      zoom,
      pan,
      captures,
    },
    null,
    2
  );
}
