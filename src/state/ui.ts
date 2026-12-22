import type {
  AccentColorId,
  CapturedScreenshot,
  CodeFormat,
  InspectorTab,
  LeftPanelTab,
  ThemeMode,
  ToolId,
  WorkspaceMode,
} from '../types/editor';
import { ACCENT_PRESETS } from '../tokens/designTokens';
import { createStore, useStore, watch } from './store';

/** Preferencias que se recuerdan entre sesiones. */
interface Preferences {
  theme: ThemeMode;
  accentId: AccentColorId;
  leftOpen: boolean;
  rightOpen: boolean;
  leftWidth: number;
  rightWidth: number;
  grid: boolean;
  guides: boolean;
  rulers: boolean;
  snap: boolean;
  recovery: boolean;
}
export type Side = 'left' | 'right';
export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface MenuState {
  x: number;
  y: number;
}
export interface Choice {
  id: string;
  label: string;
  kind?: 'primary' | 'danger';
}
export type Dialog =
  | { type: 'new' }
  | { type: 'capture' }
  | { type: 'export' }
  | { type: 'palette' }
  | { type: 'help' }
  | { type: 'changes' }
  | { type: 'review'; capture: CapturedScreenshot; staged: boolean }
  | {
      type: 'ask';
      title: string;
      text: string;
      choices: Choice[];
      answer: (id: string | null) => void;
    };
interface Ui extends Preferences {
  tool: ToolId;
  mode: WorkspaceMode;
  leftTab: LeftPanelTab;
  inspectorTab: InspectorTab;
  codeFormat: CodeFormat;
  /** Oculta los paneles para trabajar solo con el lienzo. */
  focus: boolean;
  /** La ventana es estrecha: solo cabe uno de los dos paneles, el indicado en `side`. */
  narrow: boolean;
  side: Side;
  preview: boolean;
  compare: boolean;
  dialog: Dialog | null;
  menu: MenuState | null;
  /** Sitio que ocupa el menú abierto. La web del modo Proyecto se dibuja por encima y le hace hueco. */
  covered: Area | null;
  toast: { id: number; text: string } | null;
}

const KEY = 'nodra-ui';
const DEFAULTS: Preferences = {
  theme: 'dark',
  accentId: 'violet',
  leftOpen: true,
  rightOpen: true,
  leftWidth: 264,
  rightWidth: 296,
  grid: true,
  guides: true,
  rulers: true,
  snap: true,
  recovery: true,
};
const PREFERENCES = Object.keys(DEFAULTS) as (keyof Preferences)[];

export function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
export function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Sin almacenamiento local solo se pierden las preferencias. */
  }
}
function savedPreferences(): Preferences {
  const saved = readJson(KEY);
  const result: Record<string, unknown> = { ...DEFAULTS };
  if (saved && typeof saved === 'object')
    for (const [key, value] of Object.entries(saved))
      if (key in DEFAULTS && typeof value === typeof result[key]) result[key] = value;
  return result as unknown as Preferences;
}

export const ui = createStore<Ui>({
  ...savedPreferences(),
  tool: 'select',
  mode: 'lienzo',
  leftTab: 'capas',
  inspectorTab: 'diseno',
  codeFormat: 'react-tailwind',
  focus: false,
  narrow: false,
  side: 'right',
  preview: false,
  compare: false,
  dialog: null,
  menu: null,
  covered: null,
  toast: null,
});
export const useUi = <S>(select: (state: Ui) => S, equal?: (a: S, b: S) => boolean) =>
  useStore(ui, select, equal);

/** Aplica el tema antes del primer dibujo y guarda las preferencias que cambien. */
export function startUi() {
  const paint = () => {
    const { theme, accentId } = ui.get();
    const accent = ACCENT_PRESETS.find((a) => a.id === accentId) ?? ACCENT_PRESETS[0];
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.setProperty('--accent', theme === 'dark' ? accent.dark : accent.light);
    root.style.setProperty('--accent-soft', theme === 'dark' ? accent.darkSoft : accent.light);
    // El tono oscuro se lee bien con letras blancas en los dos temas.
    root.style.setProperty('--accent-fill', accent.light);
    root.style.setProperty('--accent-muted', accent.muted);
  };
  paint();
  watch(ui, (s) => s.theme + s.accentId, paint);
  watch(
    ui,
    (s) => JSON.stringify(Object.fromEntries(PREFERENCES.map((key) => [key, s[key]]))),
    (value) => writeJson(KEY, JSON.parse(value))
  );
  const narrow = matchMedia('(max-width: 1000px)');
  const fit = () => ui.set({ narrow: narrow.matches });
  fit();
  narrow.addEventListener('change', fit);
}

const PANELS = { left: 'leftOpen', right: 'rightOpen' } as const;
export const panelOpen = (state: Ui, side: Side) =>
  state[PANELS[side]] && (!state.narrow || state.side === side);
export const togglePanel = (side: Side) =>
  ui.set((state) =>
    panelOpen(state, side) ? { [PANELS[side]]: false } : { [PANELS[side]]: true, side }
  );

/* -------------------------------------------------------------- Acciones --- */

type Flag = { [K in keyof Ui]: Ui[K] extends boolean ? K : never }[keyof Ui];
export const toggle = (key: Flag) => ui.set((state) => ({ [key]: !state[key] }) as Partial<Ui>);

export const setTool = (tool: ToolId) =>
  ui.set({
    tool,
    // Pincel y recorte tienen sus ajustes en la pestaña Diseño.
    ...((tool === 'brush' || tool === 'extract') && { inspectorTab: 'diseno' as const }),
  });
export const setMode = (mode: WorkspaceMode) =>
  ui.set({
    mode,
    ...(mode !== 'proyecto' && { leftTab: mode === 'captura' ? 'capturas' : 'capas' }),
  });
/** Vuelve del modo Proyecto a los proyectos de NODRA. */
export const leaveWeb = () => ui.get().mode === 'proyecto' && setMode('lienzo');
export const toggleTheme = () =>
  ui.set((state) => ({ theme: state.theme === 'dark' ? 'light' : 'dark' }));

let toasts = 0;
export function toast(text: string) {
  const id = ++toasts;
  ui.set({ toast: { id, text } });
  setTimeout(
    () => ui.set((state) => (state.toast?.id === id ? { toast: null } : {})),
    // Un aviso largo necesita más tiempo para leerse.
    Math.max(3000, text.length * 65)
  );
}

export function openDialog(dialog: Dialog) {
  closeDialog();
  ui.set({ dialog, menu: null });
}
/** Cierra lo que haya abierto. Una pregunta sin contestar cuenta como «Cancelar». */
export function closeDialog() {
  const { dialog } = ui.get();
  ui.set({ dialog: null });
  if (dialog?.type === 'ask') dialog.answer(null);
}
/** Pregunta y espera la respuesta. Devuelve null si se cierra sin elegir. */
export function ask(question: { title: string; text: string; choices: Choice[] }) {
  return new Promise<string | null>((resolve) => {
    openDialog({
      type: 'ask',
      ...question,
      answer: (id) => {
        if (ui.get().dialog?.type === 'ask') ui.set({ dialog: null });
        resolve(id);
      },
    });
  });
}
