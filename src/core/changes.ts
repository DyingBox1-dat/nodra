import type { CanvasNode, ProjectDocument, SourceRegion } from '../types/editor';
import { pointIn, scene, sub, type Layer } from './geometry';
import { NODE_TYPES, nodeText, TEXT_ANCHOR } from './node';
import { background, hasStroke, isFilled, textColor } from './view';

/** Una capa que ha cambiado respecto a la captura, con lo que hay que hacer. */
export interface Change {
  id: string;
  kind: 'new' | 'edit' | 'remove' | 'note';
  /** A qué elemento se refiere, con su sitio en la captura original. */
  target: string;
  steps: string[];
}

const round = Math.round;
const at = ({ x, y }: { x: number; y: number }) => `${round(x)}, ${round(y)}`;
const size = ({ width, height }: { width: number; height: number }) =>
  `${round(width)} × ${round(height)} px`;
/** Lo que se lee en la capa: el texto escrito o, si no hay, el reconocido en la captura. */
const readable = (node: CanvasNode) =>
  (nodeText(node) || node.content?.recognized || '').replace(/\s+/g, ' ').trim();

/** Un texto de varias líneas, en una: cada cambio ocupa un punto de la lista. */
const quote = (text: string) => `«${text.trim().replace(/\s*\n\s*/g, ' ⏎ ')}»`;

function label(node: CanvasNode) {
  const text = readable(node);
  const type = NODE_TYPES[node.type].label;
  if (text) return `${type} «${text.length > 60 ? text.slice(0, 57) + '…' : text}»`;
  return node.name && node.name !== type ? `${type} «${node.name}»` : type;
}

const corners = ({ borderRadius: { tl, tr, br, bl } }: CanvasNode) =>
  tl === tr && tr === br && br === bl
    ? `${round(tl)}px`
    : [tl, tr, br, bl].map((v) => `${round(v)}px`).join(' ');
const stroke = (node: CanvasNode) =>
  hasStroke(node) ? `${node.strokeWidth}px solid ${node.strokeColor}` : 'none';
const shadow = ({ shadow: { x, y, blur, spread, color } }: CanvasNode) =>
  color === 'transparent' || (!x && !y && !blur && !spread)
    ? 'none'
    : `${x}px ${y}px ${blur}px ${spread}px ${color}`;
const fillOf = (node: CanvasNode) => (isFilled(node) ? background(node) : 'transparent');

/** Aspecto completo de una capa nueva. */
function looks(node: CanvasNode) {
  const steps: string[] = [];
  const text = nodeText(node);
  if (node.type === 'image') return steps;
  if (isFilled(node)) steps.push(`fondo ${fillOf(node)}`);
  if (hasStroke(node)) steps.push(`borde ${stroke(node)}`);
  if (Object.values(node.borderRadius).some(Boolean) && node.type !== 'ellipse')
    steps.push(`esquinas ${corners(node)}`);
  if (shadow(node) !== 'none') steps.push(`sombra ${shadow(node)}`);
  if (text) steps.push(`texto ${typeface(node)}`);
  if (node.opacity < 100) steps.push(`opacidad ${node.opacity} %`);
  return steps;
}
function typeface(node: CanvasNode) {
  const { fontFamily, fontSize, fontWeight, textAlign } = node.typography;
  const align = { left: '', center: ', centrado', right: ', a la derecha' }[textAlign];
  return `${fontFamily.replace(/ Variable$/, '')} ${fontSize}px, grosor ${fontWeight}, color ${textColor(node)}${align}`;
}

function compare(before: Layer, now: Layer) {
  const [a, b] = [before.node, now.node];
  const steps: string[] = [];
  const step = (text: string, changed: unknown) => changed && steps.push(text);
  const differs = (x: unknown, y: unknown) => JSON.stringify(x) !== JSON.stringify(y);

  step(`cambia el tipo a ${NODE_TYPES[b.type].label.toLowerCase()}`, a.type !== b.type);
  const text = nodeText(b);
  // Transcribir el texto que ya se leía no es un cambio del diseño.
  if (nodeText(a) !== text && (a.content?.inkUrl ? text !== a.content.recognized : true))
    step(text ? `usa el texto ${quote(text)}` : 'deja el texto vacío', true);
  step(
    `usa el rótulo «${b.content?.label}»`,
    (a.content?.label ?? '') !== (b.content?.label ?? '')
  );
  step(
    b.content?.completed ? 'déjala marcada' : 'déjala sin marcar',
    !!a.content?.completed !== !!b.content?.completed
  );

  const [oldFill, fill] = [fillOf(a), fillOf(b)];
  const [oldStroke, border] = [stroke(a), stroke(b)];
  if (fill === 'transparent' && border === 'none' && (oldFill !== fill || oldStroke !== border))
    step('quita el fondo y el borde sin cambiar el comportamiento', true);
  else {
    step(fill === 'transparent' ? 'quita el fondo' : `aplica el fondo ${fill}`, oldFill !== fill);
    step(
      border === 'none' ? 'quita el borde' : `ajusta el borde a ${border}`,
      oldStroke !== border || (border !== 'none' && a.strokePosition !== b.strokePosition)
    );
  }
  step(`redondea las esquinas a ${corners(b)}`, differs(a.borderRadius, b.borderRadius));
  step(
    shadow(b) === 'none' ? 'quita la sombra' : `pon la sombra ${shadow(b)}`,
    shadow(a) !== shadow(b)
  );
  step(`usa la letra ${typeface(b)}`, text && typeface(a) !== typeface(b));
  step(`pon la opacidad al ${b.opacity} %`, a.opacity !== b.opacity);
  step('recorta la imagen', differs(a.crop, b.crop));
  step(`muestra el estado «${b.componentState}»`, a.componentState !== b.componentState);

  // Una caja de texto crece sola al escribir en ella. Eso no es un cambio del diseño.
  const grown = b.type === 'text' && nodeText(a) !== text;
  const fixed = { x: TEXT_ANCHOR[b.typography.textAlign], y: 0 };
  const shift = sub(pointIn(before.box, fixed), pointIn(now.box, fixed));
  step(
    `mueve a ${at(now.box)} px`,
    grown ? Math.hypot(shift.x, shift.y) >= 1 : at(before.box) !== at(now.box)
  );
  step(`ajusta el tamaño a ${size(now.box)}`, !grown && size(before.box) !== size(now.box));
  step(`gira ${round(now.box.rotation)}°`, Math.abs(now.box.rotation - before.box.rotation) > 0.5);
  return steps;
}

/** Los proyectos anteriores a la 2.9 solo guardaban unos pocos datos de cada región. */
function compareRegion(region: SourceRegion, { node, box }: Layer) {
  const steps: string[] = [];
  const text = node.content?.value ?? node.content?.title ?? '';
  if (node.type !== region.type)
    steps.push(`cambia el tipo a ${NODE_TYPES[node.type].label.toLowerCase()}`);
  if (text !== region.text) steps.push(`usa el texto ${quote(text)}`);
  if (
    node.fill === 'transparent' &&
    !node.strokeWidth &&
    (region.fill !== 'transparent' || region.strokeWidth)
  )
    steps.push('quita el fondo y el borde sin cambiar el comportamiento');
  else {
    if (node.fill !== region.fill) steps.push(`aplica el fondo ${fillOf(node)}`);
    if (node.strokeWidth !== region.strokeWidth) steps.push(`ajusta el borde a ${stroke(node)}`);
  }
  if (at(box) !== at(region)) steps.push(`mueve a ${at(box)} px`);
  if (size(box) !== size(region)) steps.push(`ajusta el tamaño a ${size(box)}`);
  if (Math.abs(box.rotation) > 0.5) steps.push(`gira ${round(box.rotation)}°`);
  return steps;
}

export function changesOf(doc: ProjectDocument): Change[] {
  const { source } = doc;
  const now = scene(doc.nodes);
  const before = scene(source?.baseline ?? []);
  const changes: Change[] = [];
  const known = new Set(source ? [doc.nodes[0]?.id] : []);
  const visible = (id: string) => {
    const item = now.get(id);
    return item?.visible ? item : undefined;
  };
  const gone = new Set<string>();

  for (const region of source?.regions ?? []) {
    const { id } = region;
    known.add(id);
    const old = before.get(id);
    const current = visible(id);
    const place = `en ${at(region)} (${size(region)})`;
    const target = `${old ? label(old.node) : region.name} ${place}`;
    if (!current) {
      gone.add(id);
      // Si se quita una ficha entera, no hace falta nombrar cada pieza.
      if (!(old?.parent && gone.has(old.parent.node.id)))
        changes.push({ id, kind: 'remove', target, steps: ['quítalo'] });
      continue;
    }
    const steps = old ? compare(old, current) : compareRegion(region, current);
    if (steps.length) changes.push({ id, kind: 'edit', target, steps });
  }

  for (const { node, box, parent, visible: shown } of now.values()) {
    if (!shown) continue;
    if (node.type === 'annotation') {
      if (node.content?.note)
        changes.push({
          id: node.id,
          kind: 'note',
          target: `Nota en ${at(box)}`,
          steps: [node.content.note.trim().replace(/\n/g, '\n  ')],
        });
      continue;
    }
    if (!source || known.has(node.id) || (node.type === 'brush' && !node.inDesign)) continue;
    // Los grupos solo ordenan las capas; lo que cuenta es lo que llevan dentro.
    if (node.type === 'group' && !isFilled(node) && !hasStroke(node)) continue;
    const container =
      parent && parent.node.type !== 'group' ? ` dentro de ${label(parent.node)}` : '';
    changes.push({
      id: node.id,
      kind: 'new',
      target: `${label(node)} en ${at(box)}, ${size(box)}${container}`,
      steps: looks(node),
    });
  }
  return changes;
}

const VERBS = { new: 'Añade: ', edit: '', remove: 'Quita: ', note: '' };

/** Los cambios en una lista que entiende una persona o un asistente de código. */
export function instructions(doc: ProjectDocument) {
  const changes = changesOf(doc);
  if (!changes.length) return '';
  const lines = changes.map(({ kind, target, steps }) => {
    const detail = kind !== 'remove' && steps.length ? `: ${steps.join('; ')}` : '';
    const text = `- ${VERBS[kind]}${target}${detail}`;
    return /[.!?…]$/.test(text) ? text : text + '.';
  });
  return `${lines.join('\n')}\n\nConserva el resto de la interfaz como está.`;
}

/** Encargo completo para Claude Code u otro asistente. */
export function assistantBrief(doc: ProjectDocument) {
  const { name, artboardWidth, artboardHeight, source } = doc;
  return `# Cambios de interfaz: ${name}

Aplica en el código de este proyecto los cambios de la lista. ${
    source
      ? '`antes.png` es la pantalla actual y `despues.png` es el resultado que busco.'
      : '`despues.png` es el diseño que busco.'
  }

- Las posiciones y tamaños están en píxeles sobre una pantalla de ${artboardWidth} × ${artboardHeight}, contando desde la esquina superior izquierda.
- Busca primero el componente que pinta cada elemento y usa sus estilos, variables y piezas; no copies las medidas como posiciones fijas.
- No cambies textos, comportamiento ni otros elementos que no aparezcan aquí.
- Al terminar, compara el resultado con \`despues.png\`.

## Lista de cambios

${instructions(doc) || 'Sin cambios anotados: compara las dos imágenes.'}
`;
}
