import type {
  CanvasNode,
  CapturedScreenshot,
  ComponentCategory,
  ComponentState,
  Point2D,
  ProjectDocument,
  SourceRegion,
} from '../types/editor';
import { isColor } from './color';
import { scene } from './geometry';
import { createNode, NODE_TYPES, NO_SHADOW, padding, radius, surfaceColors } from './node';

/** Fondo del lienzo en los proyectos anteriores a la versión 2 del formato. */
export const DEFAULT_BACKGROUND = '#17181C';
const FORMAT_VERSION = 2;
/** Campos del contenido de una capa que guardan una imagen. */
const LAYER_IMAGES = ['imageUrl', 'inkUrl', 'iconUrl'] as const;
export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;

/* -------------------------------------------------------------- Creación --- */

export function createProject(values: Partial<ProjectDocument> = {}): ProjectDocument {
  return {
    id: crypto.randomUUID(),
    name: 'Proyecto sin título',
    presetId: 'custom',
    artboardWidth: 960,
    artboardHeight: 760,
    background: DEFAULT_BACKGROUND,
    nodes: [],
    selectedIds: [],
    zoom: 1,
    pan: { x: 0, y: 0 },
    captures: [],
    updatedAt: Date.now(),
    ...values,
  };
}

/** Marco inicial de un proyecto en blanco, centrado y con los colores del fondo. */
export function starterFrame(width: number, height: number, background: string): CanvasNode {
  const colors = surfaceColors(background);
  return createNode('frame', {
    name: 'Contenedor base',
    x: Math.max(20, Math.round((width - 440) / 2)),
    y: Math.min(80, Math.round(height / 10)),
    width: Math.max(40, Math.min(440, width - 40)),
    height: Math.max(40, Math.min(360, height - 120)),
    layoutMode: 'flex',
    gap: 12,
    padding: padding(20),
    borderRadius: radius(10),
    fill: colors.surface,
    fillAlpha: 100,
    strokeColor: colors.stroke,
    strokeWidth: 1,
    shadow: { ...NO_SHADOW, y: 16, blur: 32, color: 'rgba(0,0,0,0.25)' },
    typography: { fontWeight: '500', fontSize: 14 },
    children: [],
  });
}

/* ------------------------------------------------------- Lectura segura --- */

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isSize = (v: unknown): v is number => isNumber(v) && v > 0 && v <= 32768;
const isPoint = (v: unknown): v is Point2D => isObject(v) && isNumber(v.x) && isNumber(v.y);
const isText = (v: unknown): v is string => typeof v === 'string';
const isTextList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isText);
const IMAGE = /^data:image\/[a-z0-9.+-]+[;,]/i;
const MASK = /^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/;
const STATES: ComponentState[] = ['default', 'hover', 'active', 'focus', 'disabled'];
const COMPONENTS: ComponentCategory[] = [
  'Frame',
  'Group',
  'Modal',
  'Input',
  'Button',
  'Badge',
  'Container',
  'Text',
  'Vector',
  'Image',
];
const PARENTS = new Set(['frame', 'group', 'rectangle', 'ellipse']);

class ProjectError extends Error {}

export interface LoadedProject {
  project: ProjectDocument;
  /** Capas con algún dato estropeado que se ha podido completar. */
  repaired: number;
  /** Capas que no se podían interpretar. */
  dropped: number;
}

/**
 * Convierte datos de los que no nos fiamos en un proyecto completo. Un dato
 * que falta o no vale se sustituye por el normal, en lugar de rechazar todo el
 * trabajo o dejar la pantalla en blanco. Solo falla si no hay nada que salvar.
 */
export function normalizeProject(data: unknown, fallbackName = 'Proyecto recuperado') {
  if (!isObject(data) || !Array.isArray(data.nodes))
    throw new ProjectError('El archivo no es un proyecto de NODRA.');
  if (data.application !== undefined && data.application !== 'NODRA')
    throw new ProjectError('El archivo es de otra aplicación.');
  if (isNumber(data.version) && data.version > FORMAT_VERSION)
    throw new ProjectError('El proyecto se guardó con una versión más nueva de NODRA.');

  const old = data.version === 1;
  const images = isObject(data.images) ? data.images : {};
  const seen = new Set<string>();
  let repaired = 0;
  let dropped = 0;

  function image(value: unknown, pattern = IMAGE) {
    const found = isText(value) && value.startsWith('@') ? images[value.slice(1)] : value;
    return isText(found) && pattern.test(found) ? found : undefined;
  }

  function readNode(raw: unknown, depth: number): CanvasNode | null {
    if (!isObject(raw) || depth > 64 || !isText(raw.type) || !Object.hasOwn(NODE_TYPES, raw.type)) {
      dropped++;
      return null;
    }
    const type = raw.type as CanvasNode['type'];
    const base = createNode(type);
    let damaged = false;
    // Se avisa solo de lo que falta o está mal, no de los campos opcionales.
    function read<T>(value: unknown, valid: (v: unknown) => v is T, normal: T): T {
      if (valid(value)) return value;
      damaged = true;
      return normal;
    }
    function optional<T>(value: unknown, valid: (v: unknown) => v is T): T | undefined {
      if (value === undefined || value === null) return undefined;
      if (valid(value)) return value;
      damaged = true;
      return undefined;
    }
    const oneOf =
      <T>(list: readonly T[]) =>
      (v: unknown): v is T =>
        list.includes(v as T);
    const between = (value: unknown, min: number, max: number, normal: number) =>
      Math.min(max, Math.max(min, read(value, isNumber, normal)));
    const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';
    const isId = (v: unknown): v is string => isText(v) && !!v && v.isWellFormed() && !seen.has(v);
    function numbers<T extends object>(value: unknown, normal: T): T {
      const source = isObject(value) ? value : {};
      if (source !== value) damaged = true;
      const result: Raw = { ...(normal as Raw) };
      for (const [key, item] of Object.entries(normal))
        if (isNumber(item)) result[key] = read(source[key], isNumber, item);
      return result as T;
    }

    const id = read(raw.id, isId, base.id);
    seen.add(id);
    const rawShadow = isObject(raw.shadow) ? raw.shadow : {};
    const rawType = isObject(raw.typography) ? raw.typography : {};
    const node: CanvasNode = {
      id,
      type,
      name: read(raw.name, isText, base.name),
      componentType: read(raw.componentType, oneOf(COMPONENTS), base.componentType),
      componentState: optional(raw.componentState, oneOf(STATES)) ?? 'default',
      visible: read(raw.visible, isBoolean, true),
      locked: read(raw.locked, isBoolean, false),
      x: read(raw.x, isNumber, 0),
      y: read(raw.y, isNumber, 0),
      width: read(raw.width, isSize, base.width),
      height: read(raw.height, isSize, base.height),
      rotation: read(raw.rotation, isNumber, 0),
      aspectLocked: optional(raw.aspectLocked, isBoolean) ?? false,
      layoutMode: optional(raw.layoutMode, oneOf(['none', 'flex'] as const)) ?? 'none',
      layoutDirection: optional(raw.layoutDirection, oneOf(['column', 'row'] as const)) ?? 'column',
      gap: read(raw.gap, isNumber, 0),
      padding: numbers(raw.padding, base.padding),
      radiusLinked: optional(raw.radiusLinked, isBoolean) ?? true,
      borderRadius: numbers(raw.borderRadius, base.borderRadius),
      fill: read(raw.fill, isColor, base.fill),
      fillType: optional(raw.fillType, oneOf(['solid', 'gradient'] as const)) ?? 'solid',
      fillAlpha: between(raw.fillAlpha, 0, 100, 100),
      strokeColor: read(raw.strokeColor, isColor, base.strokeColor),
      strokeWidth: between(raw.strokeWidth, 0, 32768, 0),
      strokePosition:
        optional(raw.strokePosition, oneOf(['inside', 'center', 'outside'] as const)) ?? 'inside',
      opacity: between(raw.opacity, 0, 100, 100),
      shadow: {
        ...numbers(raw.shadow, base.shadow),
        color: read(rawShadow.color, isColor, 'transparent'),
      },
      backdropBlur: between(raw.backdropBlur, 0, 1000, 0),
      typography: {
        ...numbers(raw.typography, base.typography),
        fontFamily: read(
          rawType.fontFamily,
          (v): v is string => isText(v) && /^[\w\s,.'"-]{1,200}$/.test(v),
          base.typography.fontFamily
        ),
        fontWeight: read(
          rawType.fontWeight,
          oneOf(['400', '500', '600', '700'] as const),
          base.typography.fontWeight
        ),
        textAlign:
          optional(rawType.textAlign, oneOf(['left', 'center', 'right'] as const)) ?? 'left',
      },
    };

    const extras: Partial<CanvasNode> = {
      gradientEndColor: optional(raw.gradientEndColor, isColor),
      gradientAngle: optional(raw.gradientAngle, isNumber),
      points: optional(raw.points, (v): v is Point2D[] => Array.isArray(v) && v.every(isPoint)),
      brushShape: optional(raw.brushShape, oneOf(['round', 'square'] as const)),
      brushSpacing:
        raw.brushSpacing === undefined ? undefined : between(raw.brushSpacing, 1, 200, 10),
      inDesign: optional(raw.inDesign, isBoolean),
      cutMask: raw.cutMask === undefined ? undefined : image(raw.cutMask, MASK),
      reusable: optional(raw.reusable, isBoolean),
      crop: raw.crop ? numbers(raw.crop, padding()) : undefined,
      naturalWidth: optional(raw.naturalWidth, isSize),
      naturalHeight: optional(raw.naturalHeight, isSize),
      referenceLocked: optional(raw.referenceLocked, isBoolean),
      extractedPalette: optional(
        raw.extractedPalette,
        (v): v is string[] => Array.isArray(v) && v.every(isColor)
      ),
      content: readContent(raw.content),
    };
    for (const [key, value] of Object.entries(extras))
      if (value !== undefined) Object.assign(node, { [key]: value });

    function readContent(value: unknown): CanvasNode['content'] {
      const source = optional(value, isObject);
      if (!source) return undefined;
      const content: Raw = {};
      for (const key of ['title', 'badge', 'label', 'value', 'placeholder', 'note', 'recognized'])
        content[key] = optional(source[key], isText);
      content.textColor = optional(source.textColor, isColor);
      content.options = optional(source.options, isTextList);
      const tags = optional(source.tags, isTextList);
      // Hasta la 2.8, la almohadilla no estaba en el texto: la ponía el lienzo al dibujarlas.
      content.tags =
        old && type === 'tags' && String(tags) !== 'Prioridad Alta'
          ? tags?.map((tag) => (tag.startsWith('#') ? tag : '#' + tag))
          : tags;
      content.completed = optional(source.completed, isBoolean);
      for (const key of LAYER_IMAGES) {
        if (source[key] === undefined) continue;
        content[key] = image(source[key]);
        if (!content[key]) damaged = true;
      }
      return Object.fromEntries(Object.entries(content).filter(([, v]) => v !== undefined));
    }

    if (Array.isArray(raw.children)) {
      const children = raw.children
        .map((child) => readNode(child, depth + 1))
        .filter((child): child is CanvasNode => !!child);
      if (PARENTS.has(type) || !children.length) node.children = children;
      else dropped += children.length;
    }
    if (damaged) repaired++;
    return node;
  }

  const readNodes = (list: unknown[]) =>
    list.map((n) => readNode(n, 0)).filter((n): n is CanvasNode => !!n);
  const nodes = readNodes(data.nodes);
  if (data.nodes.length && !nodes.length)
    throw new ProjectError('El archivo no contiene ninguna capa que se pueda abrir.');

  const captures: CapturedScreenshot[] = [];
  for (const raw of Array.isArray(data.captures) ? data.captures : []) {
    const dataUrl = isObject(raw) ? image(raw.dataUrl) : undefined;
    if (!isObject(raw) || !dataUrl || !isText(raw.id)) {
      dropped++;
      continue;
    }
    captures.push({
      id: raw.id,
      name: isText(raw.name) ? raw.name : 'Captura',
      createdAt: isText(raw.createdAt) ? raw.createdAt : '',
      dimensions: isText(raw.dimensions) ? raw.dimensions : '',
      naturalWidth: isSize(raw.naturalWidth) ? raw.naturalWidth : 1,
      naturalHeight: isSize(raw.naturalHeight) ? raw.naturalHeight : 1,
      dataUrl,
      palette: Array.isArray(raw.palette) ? raw.palette.filter(isColor) : [],
    });
  }

  let source: ProjectDocument['source'];
  if (isObject(data.source) && captures.some((c) => c.id === (data.source as Raw).captureId)) {
    const raw = data.source;
    // La copia inicial repite los identificadores de las capas a propósito.
    const [used, before] = [new Set(seen), { repaired, dropped }];
    seen.clear();
    const baseline = Array.isArray(raw.baseline) ? readNodes(raw.baseline) : undefined;
    for (const id of used) seen.add(id);
    ({ repaired, dropped } = before);
    source = {
      captureId: raw.captureId as string,
      regions: (Array.isArray(raw.regions) ? raw.regions : []).filter(isRegion),
      ...(baseline && { baseline }),
    };
  }

  const known = scene(nodes);
  const project = createProject({
    id: isText(data.id) && data.id ? data.id : crypto.randomUUID(),
    name: [data.name, data.projectName].filter(isText).find((name) => name.trim()) ?? fallbackName,
    presetId: isText(data.presetId) ? data.presetId : 'imported',
    artboardWidth: isSize(data.artboardWidth) ? data.artboardWidth : 960,
    artboardHeight: isSize(data.artboardHeight) ? data.artboardHeight : 760,
    background: isColor(data.background)
      ? data.background
      : // Antes no se guardaba, y al exportar solo era transparente si había recortes.
        source || [...known.values()].some(({ node }) => node.cutMask)
        ? 'transparent'
        : DEFAULT_BACKGROUND,
    nodes,
    captures,
    selectedIds: isTextList(data.selectedIds)
      ? [...new Set(data.selectedIds)].filter((id) => known.has(id))
      : [],
    zoom: isNumber(data.zoom) ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, data.zoom)) : 1,
    pan: isPoint(data.pan) ? { x: data.pan.x, y: data.pan.y } : { x: 0, y: 0 },
    updatedAt: isNumber(data.updatedAt) ? data.updatedAt : Date.now(),
    ...(source && { source }),
  });
  // Los proyectos anteriores guardaban siempre una posición, aunque nadie la hubiera elegido.
  if (data.viewInitialized !== false && isPoint(data.pan)) project.viewInitialized = true;
  const result: LoadedProject = { project, repaired, dropped };
  return result;
}

function isRegion(raw: unknown): raw is SourceRegion {
  return (
    isObject(raw) &&
    [raw.id, raw.name, raw.text].every(isText) &&
    isText(raw.type) &&
    Object.hasOwn(NODE_TYPES, raw.type) &&
    isColor(raw.fill) &&
    [raw.x, raw.y, raw.width, raw.height, raw.strokeWidth].every(isNumber)
  );
}

/* --------------------------------------------------------------- Imágenes --- */

/** Una misma captura aparece en varias capas: se escribe una vez y se cita por su número. */
type ImageSwap = (value: string) => string;

function swapInNode(node: CanvasNode, swap: ImageSwap): CanvasNode {
  const next = { ...node };
  if (next.cutMask) next.cutMask = swap(next.cutMask);
  for (const key of LAYER_IMAGES) {
    const image = next.content?.[key];
    if (image) next.content = { ...next.content, [key]: swap(image) };
  }
  if (next.children) next.children = next.children.map((child) => swapInNode(child, swap));
  return next;
}

/** Proyecto con cada imagen sustituida por lo que devuelva `swap`. */
export function swapImages(project: ProjectDocument, swap: ImageSwap): ProjectDocument {
  return {
    ...project,
    nodes: project.nodes.map((node) => swapInNode(node, swap)),
    captures: project.captures.map((c) => ({ ...c, dataUrl: swap(c.dataUrl) })),
    ...(project.source?.baseline && {
      source: {
        ...project.source,
        baseline: project.source.baseline.map((node) => swapInNode(node, swap)),
      },
    }),
  };
}

/* -------------------------------------------------------------- Archivos --- */

export function serializeProject(project: ProjectDocument) {
  const images: Record<string, string> = {};
  const numbers = new Map<string, string>();
  const packed = swapImages(project, (value) => {
    let number = numbers.get(value);
    if (!number) {
      number = String(numbers.size + 1);
      numbers.set(value, number);
      images[number] = value;
    }
    return '@' + number;
  });
  const { name, presetId, artboardWidth, artboardHeight, background } = packed;
  const { nodes, selectedIds, zoom, pan, captures, source } = packed;
  return JSON.stringify(
    {
      application: 'NODRA',
      version: FORMAT_VERSION,
      name,
      presetId,
      artboardWidth,
      artboardHeight,
      background,
      zoom,
      pan,
      selectedIds,
      nodes,
      source,
      captures,
      images,
    },
    null,
    2
  );
}

/** Abre el texto de un archivo. Siempre recibe un identificador nuevo. */
export function parseProject(text: string, fileName: string): LoadedProject {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ProjectError('El archivo está incompleto o no es un proyecto de NODRA.');
  }
  const loaded = normalizeProject(data, fileName.replace(/\.(nodra|json)$/i, ''));
  return { ...loaded, project: { ...loaded.project, id: crypto.randomUUID() } };
}

export const isProjectError = (error: unknown): error is ProjectError =>
  error instanceof ProjectError;
