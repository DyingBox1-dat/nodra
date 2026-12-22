import { cancelGesture, finishVector } from '../canvas/gestures';
import { canvas } from '../state/canvas';
import { paint } from '../state/paint';
import { setTool, ui } from '../state/ui';
import { pick, web } from '../state/web';
import {
  committedSelection,
  copySelection,
  deleteSelection,
  nudgeSelection,
  pasteLayers,
  selectAll,
  selectedIds,
  workspace,
} from '../state/workspace';
import { nodeText } from '../core/node';
import { available, commandFor } from './commands';
import { importFiles, importImage } from './incoming';

const NAMES: Record<string, string> = {
  Delete: 'Supr',
  Backspace: 'Supr',
  PageUp: 'RePág',
  PageDown: 'AvPág',
};
/** La combinación pulsada, escrita igual que en los menús. */
function keysOf(event: KeyboardEvent) {
  const { key } = event;
  const letter = /^\p{L}$/u.test(key);
  return [
    (event.ctrlKey || event.metaKey) && 'Ctrl',
    event.altKey && 'Alt',
    // En signos como «+» o «?», Mayús ya forma parte de la tecla.
    event.shiftKey && (letter || key.length > 1) && 'Mayús',
    NAMES[key] ?? (letter ? key.toUpperCase() : key),
  ]
    .filter(Boolean)
    .join('+');
}

const focused = () => document.activeElement;
const isTyping = () =>
  !!focused()?.closest(
    'input:not([type=range],[type=color],[type=checkbox],[type=radio],[type=button]),textarea,select,[contenteditable=true]'
  );
/** Botones, casillas y listas que ya usan Espacio, Intro o las flechas. */
const isControl = () => !!focused()?.closest('button,input,select,summary,a[href],[role],dialog');
/** Teclas con las que un control deslizante cambia su valor. */
const MOVES_SLIDER = /^(Arrow|Page|Home|End)/;
const onSlider = () => !!focused()?.matches('input[type=range]');
const onCanvas = () => !workspace.get().home && ui.get().mode !== 'proyecto';
const editing = () => onCanvas() && !ui.get().dialog && !ui.get().preview;

/** Escape sale de lo último que se empezó. */
function escape() {
  if (ui.get().mode === 'proyecto') {
    if (web.get().picking) void pick(false);
    else web.set({ element: null });
    return;
  }
  if (cancelGesture()) return;
  const { path, region, key } = canvas.get();
  const { preview, compare, focus, tool, menu } = ui.get();
  if (menu) ui.set({ menu: null });
  else if (path.length) canvas.set({ path: [] });
  else if (paint.get().picking) paint.set({ picking: false });
  else if (region) canvas.set({ region: null, notice: '' });
  else if (preview || compare) ui.set({ preview: false, compare: false });
  else if (tool !== 'select') setTool('select');
  else if (selectedIds().length) selectAll([]);
  else if (focus) ui.set({ focus: false });
  if (key) canvas.set({ key: null });
}

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** F6 salta entre los paneles y el lienzo, como en otros programas de Windows. */
function nextRegion(back: boolean) {
  const regions = [...document.querySelectorAll<HTMLElement>('[data-region]')].filter(
    (region) => region.offsetWidth
  );
  if (!regions.length) return;
  const now = regions.findIndex((region) => region.contains(focused()));
  const next = regions[(now + (back ? -1 : 1) + regions.length) % regions.length];
  const inner = next.querySelector<HTMLElement>(
    '[aria-selected=true],[aria-pressed=true],button:not(:disabled),input,[tabindex="0"]'
  );
  (next.tagName === 'MAIN' ? next : (inner ?? next)).focus();
}

function keyDown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing) return;
  const { dialog } = ui.get();
  const keys = keysOf(event);
  const found = commandFor(keys);
  const typing = isTyping();

  // Los diálogos se cierran solos con Escape; aquí solo se evita lo del navegador.
  if (dialog) {
    if (found?.typing || (found && event.ctrlKey && !typing)) event.preventDefault();
    return;
  }
  if (event.key === ' ' && !typing && !isControl() && onCanvas()) {
    event.preventDefault();
    canvas.set({ key: event.ctrlKey || event.metaKey ? 'zoom' : 'pan', hover: null });
    return;
  }
  if (event.key === 'Control' && canvas.get().key === 'pan') canvas.set({ key: 'zoom' });
  if (event.key === 'F6') {
    event.preventDefault();
    return nextRegion(event.shiftKey);
  }
  if ((typing && !found?.typing) || (onSlider() && MOVES_SLIDER.test(event.key))) return;
  if (event.key === 'Escape') return escape();
  if (event.key === 'Enter' && canvas.get().path.length) {
    event.preventDefault();
    return finishVector();
  }

  const arrow = ARROWS[event.key];
  if (arrow && !isControl() && editing() && selectedIds().length) {
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    return nudgeSelection({ x: arrow[0] * step, y: arrow[1] * step });
  }
  if (!found) return;
  // Tabulador mueve el foco salvo cuando se está en el lienzo.
  if (keys === 'Tab' && focused() !== document.body && !focused()?.matches('main')) return;
  // Copiar y pegar llegan por sus propios eventos, que traen el portapapeles.
  if (['copy', 'paste'].includes(found.id)) return;
  if (!available(found)) {
    if (event.ctrlKey || event.metaKey) event.preventDefault();
    return;
  }
  event.preventDefault();
  const repeats = ['undo', 'redo', 'zoom-in', 'zoom-out'].includes(found.id);
  if (event.repeat && !repeats) return;
  void found.run();
}
function keyUp(event: KeyboardEvent) {
  const { key } = canvas.get();
  if (!key) return;
  if (event.key === ' ') canvas.set({ key: null });
  else if (event.key === 'Control') canvas.set({ key: 'pan' });
}

/* --------------------------------------------------------- Portapapeles --- */

function onCopy(event: ClipboardEvent) {
  if (isTyping() || !editing() || String(getSelection())) return;
  const { items } = committedSelection();
  if (!items.length) return;
  event.preventDefault();
  copySelection();
  // Al dejar texto se sustituye lo que hubiera, así que pegar no trae una imagen antigua.
  event.clipboardData?.setData(
    'text/plain',
    items.map(({ node }) => nodeText(node) || node.name).join('\n')
  );
  if (event.type === 'cut') deleteSelection();
}
function onPaste(event: ClipboardEvent) {
  const { dialog, preview } = ui.get();
  if (isTyping() || (dialog && dialog.type !== 'capture')) return;
  const image = [...(event.clipboardData?.items ?? [])]
    .find((item) => item.type.startsWith('image/'))
    ?.getAsFile();
  if (image && !preview) {
    event.preventDefault();
    if (dialog) ui.set({ dialog: null });
    void importImage(image);
  } else if (editing() && workspace.get().clipboard.length) {
    event.preventDefault();
    pasteLayers();
  }
}

/* ------------------------------------------------------ Soltar archivos --- */

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files');
const canDrop = () => {
  const { dialog } = ui.get();
  return !dialog || dialog.type === 'capture';
};
function onDrag(event: DragEvent) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  event.dataTransfer!.dropEffect = canDrop() ? 'copy' : 'none';
  canvas.set({ dropping: canDrop() });
}
function onDrop(event: DragEvent) {
  if (!hasFiles(event)) return;
  event.preventDefault();
  canvas.set({ dropping: false });
  if (canDrop()) void importFiles([...(event.dataTransfer?.files ?? [])]);
}

/**
 * Pulsar un botón con el ratón no le deja el foco: así los atajos siguen siendo
 * los del lienzo y Espacio no vuelve a pulsarlo.
 */
function onMouseDown(event: MouseEvent) {
  const target = event.target as Element | null;
  const button = target?.closest?.('button');
  if (!button || button.closest('dialog, [data-layer]')) return;
  event.preventDefault();
  if (focused() instanceof HTMLElement) (focused() as HTMLElement).blur();
}

export function listen() {
  const events: [string, (event: never) => void][] = [
    ['keydown', keyDown],
    ['keyup', keyUp],
    ['copy', onCopy],
    ['cut', onCopy],
    ['paste', onPaste],
    ['dragover', onDrag],
    ['drop', onDrop],
    ['mousedown', onMouseDown],
  ];
  const leave = (event: DragEvent) => {
    if (!event.relatedTarget) canvas.set({ dropping: false });
  };
  for (const [name, handler] of events) window.addEventListener(name, handler as EventListener);
  window.addEventListener('dragleave', leave);
  return () => {
    for (const [name, handler] of events)
      window.removeEventListener(name, handler as EventListener);
    window.removeEventListener('dragleave', leave);
  };
}
