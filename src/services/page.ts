import { host, onHost } from './host';
import {
  declarationsOf,
  editBody,
  linesOf,
  parseCss,
  type Declaration,
  type Edit,
  type Rule,
} from '../core/css';
import type { LiveRule } from '../core/source';
import { originsOf, type Origin } from '../core/sourcemap';

/*
 * La web abierta dentro de NODRA, leída con el inspector del propio navegador. Aquí no se
 * decide nada: se buscan elementos, se leen sus estilos y se prueban cambios sin guardarlos.
 */

const call = async <T = unknown>(method: string, params: object = {}) =>
  (await host<{ result: T }>('page-call', { method, params })).result;

interface RawNode {
  nodeId: number;
  backendNodeId: number;
  nodeType: number;
  localName: string;
  attributes?: string[];
  children?: RawNode[];
}
interface Node {
  nodeId: number;
  backendNodeId: number;
  type: number;
  tag: string;
  attributes: Record<string, string>;
  parent: number;
  children: Node[];
}
interface Range {
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
}
interface Style {
  styleSheetId?: string;
  range?: Range;
  cssText?: string;
}
interface Header {
  styleSheetId: string;
  sourceURL: string;
  isInline: boolean;
  ownerNode?: number;
  sourceMapURL?: string;
}
interface Sheet {
  id: string;
  origin: string;
  text: string;
  rules: Rule[];
  /** Lo que decía cada regla al cargarse. */
  known: Declaration[][];
  /** De qué línea de Sass o Less sale cada una. */
  compiled: (Origin | null)[];
}

const nodes = new Map<number, Node>();
const headers = new Map<string, Header>();
const sheets = new Map<string, Promise<Sheet | null>>();
let root = 0;

/* ------------------------------------------------------------ Elementos --- */

function remember(parent: number, list: RawNode[]) {
  const children = list.map(
    ({ nodeId, backendNodeId, nodeType, localName, attributes = [], children: own }) => {
      const node: Node = {
        nodeId,
        backendNodeId,
        type: nodeType,
        tag: localName,
        attributes: Object.fromEntries(
          attributes.flatMap((name, i) => (i % 2 ? [] : [[name, attributes[i + 1]]]))
        ),
        parent,
        children: nodes.get(nodeId)?.children ?? [],
      };
      nodes.set(nodeId, node);
      if (own) remember(nodeId, own);
      return node;
    }
  );
  const known = nodes.get(parent);
  if (known) known.children = children;
}
/** Nombre corto, como en el inspector: «button#enviar.boton.grande». */
function nameOf({ tag, attributes: { id, class: classes = '' } }: Node) {
  const list = classes.split(/\s+/).filter(Boolean);
  return (
    tag +
    (id ? '#' + id : '') +
    list
      .slice(0, 3)
      .map((c) => '.' + c)
      .join('') +
    (list.length > 3 ? '…' : '')
  );
}
/** Un selector que solo cumple este elemento. */
function selectorOf(node: Node) {
  const parts: string[] = [];
  for (let at: Node | undefined = node; at?.type === 1; at = nodes.get(at.parent)) {
    const { tag, attributes } = at;
    if (/^[a-z][\w-]*$/i.test(attributes.id ?? '')) {
      parts.unshift('#' + attributes.id);
      break;
    }
    const twins = nodes.get(at.parent)?.children.filter((other) => other.tag === tag) ?? [];
    parts.unshift(tag + (twins.length > 1 ? `:nth-of-type(${twins.indexOf(at) + 1})` : ''));
    if (tag === 'body' || tag === 'html') break;
  }
  return parts.join('>');
}

/* ------------------------------------------------------ Hojas de estilo --- */

async function originOf({ sourceURL, isInline, ownerNode }: Header) {
  if (!isInline && sourceURL)
    try {
      return decodeURIComponent(new URL(sourceURL).pathname);
    } catch {
      return sourceURL;
    }
  if (!ownerNode) return '';
  const { node } = await call<{ node: RawNode }>('DOM.describeNode', { backendNodeId: ownerNode });
  const { attributes = [] } = node;
  // Vite apunta aquí de qué archivo sale cada bloque de estilos.
  const at = attributes.indexOf('data-vite-dev-id');
  return at < 0 ? '' : attributes[at + 1].replaceAll('\\', '/').split('?')[0];
}
/** Lee un mapa de origen que no viene dentro de la hoja: está en la carpeta del proyecto. */
let readMap: (sheet: string, map: string) => Promise<string | null> = async () => null;
export const setMapReader = (reader: typeof readMap) => void (readMap = reader);

async function mapOf({ sourceMapURL, sourceURL }: Header) {
  if (!sourceMapURL) return null;
  if (!sourceMapURL.startsWith('data:')) return readMap(sourceURL, sourceMapURL);
  const at = sourceMapURL.indexOf(',');
  const data = sourceMapURL.slice(at + 1);
  if (!sourceMapURL.slice(0, at).endsWith(';base64')) return decodeURIComponent(data);
  return new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
}
/** Se mira con el texto recién cargado: los cambios de NODRA moverían las posiciones. */
async function compiledFrom(header: Header, text: string, rules: Rule[]) {
  const json = await mapOf(header).catch(() => null);
  if (!json) return rules.map(() => null);
  const at = originsOf(json);
  const lines = linesOf(text);
  return rules.map(({ start, declarations }) => {
    const { line, column } = lines.place(start + (declarations[0]?.start ?? 0));
    return at(line, column);
  });
}
async function load(id: string): Promise<Sheet | null> {
  const header = headers.get(id);
  if (!header) return null;
  try {
    const [{ text }, origin] = await Promise.all([
      call<{ text: string }>('CSS.getStyleSheetText', { styleSheetId: id }),
      originOf(header),
    ]);
    const rules = parseCss(text);
    const known = rules.map((rule) => rule.declarations);
    return { id, origin, text, rules, known, compiled: await compiledFrom(header, text, rules) };
  } catch {
    return null;
  }
}
function sheet(id: string) {
  const found = sheets.get(id) ?? load(id);
  sheets.set(id, found);
  return found;
}
function liveRule({ rules, known, origin, compiled }: Sheet, i: number): LiveRule {
  const { key } = rules[i];
  const same = rules.filter((rule) => rule.key === key);
  return {
    key,
    nth: same.indexOf(rules[i]),
    of: same.length,
    declarations: known[i],
    origin,
    ...(compiled[i] && { compiled: compiled[i] }),
  };
}

async function write(target: Sheet, { start, end }: Rule, body: string) {
  const lines = linesOf(target.text);
  const from = lines.place(start);
  const to = lines.place(end);
  const text = target.text.slice(0, start) + body + target.text.slice(end);
  const whole = () => call('CSS.setStyleSheetText', { styleSheetId: target.id, text });
  const range = {
    startLine: from.line,
    startColumn: from.column,
    endLine: to.line,
    endColumn: to.column,
  };
  // Una regla con otras dentro no se puede cambiar suelta.
  if (body.includes('{')) await whole();
  else
    await call('CSS.setStyleTexts', {
      edits: [{ styleSheetId: target.id, range, text: body }],
    }).catch(whole);
  target.text = text;
  target.rules = parseCss(text);
}
/**
 * Prueba unos valores en las reglas de la web que cumplan `matches`. Antes las descarta con
 * `may`, que solo mira cómo se escriben y es mucho más rápido.
 */
export async function tryRule(
  may: (key: string) => boolean,
  matches: (rule: LiveRule) => boolean,
  edits: Edit[]
) {
  for (const id of [...headers.keys()]) {
    const target = await sheet(id);
    if (!target) continue;
    try {
      for (let i = 0; i < target.rules.length; i++) {
        if (!may(target.rules[i].key) || !matches(liveRule(target, i))) continue;
        const rule = target.rules[i];
        const before = target.text.slice(rule.start, rule.end);
        const body = edits.reduce((now, edit) => editBody(now, edit), before);
        if (body !== before) await write(target, rule, body);
      }
    } catch {
      // Una hoja que ya no está no impide probarlo en las demás.
    }
  }
}
/** Prueba unos valores solo en un elemento. */
export async function tryElement(selector: string, edits: Edit[]) {
  const nodeId = await find(selector);
  if (!nodeId) return;
  const { inlineStyle } = await call<{ inlineStyle?: Style }>('CSS.getInlineStylesForNode', {
    nodeId,
  });
  if (!inlineStyle?.styleSheetId) return;
  const before = inlineStyle.cssText ?? '';
  const text = edits.reduce((now, edit) => editBody(now, edit), before).trim();
  const range = inlineStyle.range ?? { startLine: 0, startColumn: 0, endLine: 0, endColumn: 0 };
  if (text !== before.trim())
    await call('CSS.setStyleTexts', {
      edits: [{ styleSheetId: inlineStyle.styleSheetId, range, text }],
    });
}

/* --------------------------------------------------- Leer un elemento --- */

export interface PageRule extends LiveRule {
  selector: string;
  context: string[];
}
export interface PageElement {
  nodeId: number;
  selector: string;
  name: string;
  classes: string[];
  text: string;
  html: string;
  /** Los elementos que lo contienen, de fuera adentro. */
  parents: { nodeId: number; name: string }[];
  width: number;
  height: number;
  /** De la que más manda a la que menos. */
  rules: PageRule[];
  /** Estilos escritos en el propio elemento. */
  inline: string;
  computed: Record<string, string>;
}
interface Matched {
  inlineStyle?: Style;
  matchedCSSRules?: {
    rule: { origin: string; styleSheetId?: string; selectorList: { text: string }; style: Style };
  }[];
}

export async function readElement(nodeId: number): Promise<PageElement | null> {
  const node = nodes.get(nodeId);
  if (!node) return null;
  const [matched, style, box, html] = await Promise.all([
    call<Matched>('CSS.getMatchedStylesForNode', { nodeId }),
    call<{ computedStyle: { name: string; value: string }[] }>('CSS.getComputedStyleForNode', {
      nodeId,
    }),
    call<{ model: { width: number; height: number } }>('DOM.getBoxModel', { nodeId }).catch(
      () => null
    ),
    call<{ outerHTML: string }>('DOM.getOuterHTML', { nodeId }),
  ]);
  const rules: PageRule[] = [];
  for (const { rule } of matched.matchedCSSRules ?? []) {
    if (rule.origin !== 'regular' || !rule.styleSheetId) continue;
    const from = await sheet(rule.styleSheetId);
    const { range, cssText = '' } = rule.style;
    const at = from && range ? linesOf(from.text).position(range.startLine, range.startColumn) : -1;
    const i = from ? from.rules.findIndex((own) => own.start === at) : -1;
    const live = from && i >= 0;
    rules.push({
      ...(live
        ? liveRule(from, i)
        : {
            key: '',
            nth: 0,
            of: 0,
            declarations: declarationsOf(cssText),
            origin: from?.origin ?? '',
          }),
      selector: live ? from.rules[i].selector : rule.selectorList.text,
      context: live ? from.rules[i].context : [],
    });
  }
  const parents: PageElement['parents'] = [];
  for (let at = nodes.get(node.parent); at?.type === 1; at = nodes.get(at.parent))
    parents.unshift({ nodeId: at.nodeId, name: nameOf(at) });
  const opening = /^<[^>]*>/.exec(html.outerHTML)?.[0] ?? '';
  const text = html.outerHTML
    .replace(/<(script|style|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    nodeId,
    selector: selectorOf(node),
    name: nameOf(node),
    classes: (node.attributes.class ?? '').split(/\s+/).filter(Boolean),
    text: text.length > 60 ? text.slice(0, 57) + '…' : text,
    html: opening.length > 400 ? opening.slice(0, 397) + '…' : opening,
    parents,
    width: box?.model.width ?? 0,
    height: box?.model.height ?? 0,
    rules: rules.reverse(),
    inline: matched.inlineStyle?.cssText ?? '',
    computed: Object.fromEntries(style.computedStyle.map(({ name, value }) => [name, value])),
  };
}
async function document() {
  if (!root) {
    const { root: raw } = await call<{ root: RawNode }>('DOM.getDocument', { depth: 0 });
    root = raw.nodeId;
    remember(0, [raw]);
  }
  return root;
}
export async function find(selector: string) {
  const nodeId = await document();
  const { nodeId: found } = await call<{ nodeId: number }>('DOM.querySelector', {
    nodeId,
    selector,
  });
  return found;
}
/** Cuántos elementos cumplen un selector; -1 si no se puede saber. */
export async function countOf(selector: string) {
  try {
    const nodeId = await document();
    const params = { nodeId, selector };
    return (await call<{ nodeIds: number[] }>('DOM.querySelectorAll', params)).nodeIds.length;
  } catch {
    return -1;
  }
}

/* -------------------------------------------------------- Señalar y elegir --- */

const color = (r: number, g: number, b: number, a: number) => ({ r, g, b, a });
const LOOK = {
  showInfo: true,
  contentColor: color(139, 92, 246, 0.28),
  paddingColor: color(52, 211, 153, 0.28),
  borderColor: color(251, 191, 36, 0.45),
  marginColor: color(244, 114, 182, 0.24),
};
export const pick = (on: boolean) =>
  call('Overlay.setInspectMode', { mode: on ? 'searchForNode' : 'none', highlightConfig: LOOK });
export const highlight = (target: { nodeId: number; selector?: string } | null) =>
  (target
    ? call('Overlay.highlightNode', {
        highlightConfig: { ...LOOK, showInfo: !target.selector },
        ...target,
      })
    : call('Overlay.hideHighlight')
  ).catch(() => {});

export type Pseudo = 'hover' | 'focus' | 'active';
export const forceState = (nodeId: number, pseudo: Pseudo | null) =>
  call('CSS.forcePseudoState', {
    nodeId,
    forcedPseudoClasses: pseudo === 'focus' ? ['focus', 'focus-visible'] : pseudo ? [pseudo] : [],
  }).catch(() => {});

export async function screenshot() {
  await highlight(null);
  const { data } = await call<{ data: string }>('Page.captureScreenshot', { format: 'png' });
  return 'data:image/png;base64,' + data;
}
export const reloadPage = () => call('Page.reload', { ignoreCache: true });

/* ----------------------------------------------------------------- Avisos --- */

export interface PageEvents {
  /** Se ha hecho clic en un elemento, o se ha cancelado con Escape. */
  picked(nodeId: number | null): void;
  /** Hay una página nueva o han cambiado sus estilos. */
  changed(what: 'document' | 'styles'): void;
}
export function forget() {
  nodes.clear();
  headers.clear();
  sheets.clear();
  root = 0;
}
/** Las hojas de una página que ya no está dejan de existir sin avisar. */
const prune = () =>
  Promise.all(
    [...headers.keys()].map((styleSheetId) =>
      call('CSS.getStyleSheetText', { styleSheetId }).catch(() => {
        headers.delete(styleSheetId);
        sheets.delete(styleSheetId);
      })
    )
  );
/** Prepara el inspector. Se puede repetir sin problema después de cada carga. */
export async function attach() {
  for (const domain of ['DOM', 'CSS', 'Overlay']) await call(domain + '.enable');
  await document();
}
export function listenPage({ picked, changed }: PageEvents) {
  const handlers: Record<string, (params: never) => void> = {
    'DOM.setChildNodes': ({ parentId, nodes: list }: { parentId: number; nodes: RawNode[] }) =>
      remember(parentId, list),
    'DOM.documentUpdated': () => {
      nodes.clear();
      root = 0;
      // Puede llegar después de las hojas de la página nueva: no se olvidan todas de golpe.
      void prune();
      changed('document');
    },
    'CSS.styleSheetAdded': ({ header }: { header: Header }) => {
      headers.set(header.styleSheetId, header);
      changed('styles');
    },
    'CSS.styleSheetRemoved': ({ styleSheetId }: { styleSheetId: string }) => {
      headers.delete(styleSheetId);
      sheets.delete(styleSheetId);
    },
    'CSS.styleSheetChanged': async ({ styleSheetId }: { styleSheetId: string }) => {
      // Los cambios que hace NODRA también avisan: solo interesan los de fuera.
      const known = await sheets.get(styleSheetId);
      if (!known) return;
      const { text } = await call<{ text: string }>('CSS.getStyleSheetText', { styleSheetId });
      if (text === known.text) return;
      sheets.delete(styleSheetId);
      changed('styles');
    },
    'Overlay.inspectNodeRequested': async ({ backendNodeId }: { backendNodeId: number }) => {
      await document();
      const { nodeIds } = await call<{ nodeIds: number[] }>('DOM.pushNodesByBackendIdsToFrontend', {
        backendNodeIds: [backendNodeId],
      });
      picked(nodeIds[0]);
    },
    'Overlay.inspectModeCanceled': () => picked(null),
  };
  return onHost<{ method: string; params: never }>('page-event', ({ method, params }) => {
    void Promise.resolve(handlers[method]?.(params)).catch(() => {});
  });
}
