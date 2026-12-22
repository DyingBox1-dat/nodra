import type { ToolId } from '../types/editor';
import { TOOLS } from '../tokens/designTokens';
import { actualSize, fitSelection, fitView, zoomBy } from '../canvas/camera';
import { deselect, extractRegion } from '../canvas/gestures';
import { canvas } from '../state/canvas';
import { swapColors } from '../state/paint';
import { keepPiece } from '../state/pieces';
import { copyText } from '../services/files';
import { desktop, host } from '../services/host';
import { openFile, openSample, save, toggleRecovery } from '../state/session';
import { canConvert, convertToText } from '../state/text';
import {
  leaveWeb,
  openDialog,
  setMode,
  setTool,
  toast,
  toggle,
  toggleTheme,
  ui,
} from '../state/ui';
import { pick, redoWeb, saveStyles, undoWeb, unsavedFiles, web } from '../state/web';
import { reloadPage } from '../services/page';
import {
  activeDocument,
  bringToFront,
  committedSelection,
  copySelection,
  deleteSelection,
  duplicateSelection,
  groupSelection,
  pasteLayers,
  redo,
  selectAll,
  selectedIds,
  sendToBack,
  showHome,
  toggleLock,
  undo,
  ungroupSelection,
  workspace,
} from '../state/workspace';
import { captureWeb, reviewSelection } from './incoming';

/**
 * Todo lo que se puede hacer, una sola vez: de aquí salen los menús, los
 * atajos, la paleta de comandos y la lista de la ayuda.
 */
export type Section = 'Archivo' | 'Edición' | 'Vista' | 'Herramientas' | 'Ayuda';
export interface Command {
  id: string;
  label: string;
  section: Section;
  /** Atajo como se enseña, por ejemplo «Ctrl+Mayús+S». */
  keys?: string;
  /** Otros atajos que hacen lo mismo. */
  also?: string[];
  run: () => unknown;
  /** Qué hace falta: un proyecto a la vista o, además, poder editarlo. */
  needs?: 'project' | 'edit';
  enabled?: () => boolean;
  checked?: () => boolean;
  /** Funciona también mientras se escribe en un campo. */
  typing?: boolean;
  /** Solo aparece en la paleta de comandos. */
  paletteOnly?: boolean;
  /** También sirve en el modo Proyecto, donde no hay lienzo. */
  web?: boolean;
}

const inWeb = () => ui.get().mode === 'proyecto';
const webOpen = () => inWeb() && web.get().open;

const chosen = () => selectedIds().length > 0;
const unlocked = () => committedSelection().items.some((item) => !item.locked);
const history = () => workspace.get().history[workspace.get().activeId];

export const COMMANDS: Command[] = [
  {
    id: 'new',
    label: 'Nuevo proyecto…',
    section: 'Archivo',
    keys: 'Ctrl+N',
    run: () => openDialog({ type: 'new' }),
  },
  {
    id: 'open',
    label: 'Abrir proyecto…',
    section: 'Archivo',
    keys: 'Ctrl+O',
    typing: true,
    run: openFile,
  },
  {
    id: 'save',
    label: 'Guardar',
    section: 'Archivo',
    keys: 'Ctrl+S',
    typing: true,
    needs: 'project',
    web: true,
    enabled: () => !inWeb() || unsavedFiles().length > 0,
    run: () => (inWeb() ? saveStyles() : save()),
  },
  {
    id: 'save-as',
    label: 'Guardar como…',
    section: 'Archivo',
    keys: 'Ctrl+Mayús+S',
    typing: true,
    needs: 'project',
    run: () => save(true),
  },
  {
    id: 'recovery',
    label: 'Recuperación automática',
    section: 'Archivo',
    checked: () => ui.get().recovery,
    run: toggleRecovery,
  },
  {
    id: 'import',
    label: 'Importar captura…',
    section: 'Archivo',
    keys: 'Ctrl+I',
    run: () => openDialog({ type: 'capture' }),
  },
  {
    id: 'export',
    label: 'Exportar…',
    section: 'Archivo',
    keys: 'Ctrl+E',
    needs: 'project',
    run: () => openDialog({ type: 'export' }),
  },
  {
    id: 'home',
    label: 'Ir a Inicio',
    section: 'Archivo',
    needs: 'project',
    web: true,
    run: () => {
      leaveWeb();
      showHome();
    },
  },
  {
    id: 'undo',
    label: 'Deshacer',
    section: 'Edición',
    keys: 'Ctrl+Z',
    needs: 'edit',
    web: true,
    enabled: () => !!(inWeb() ? web.get() : history())?.past.length,
    run: () => (inWeb() ? undoWeb() : undo()),
  },
  {
    id: 'redo',
    label: 'Rehacer',
    section: 'Edición',
    keys: 'Ctrl+Mayús+Z',
    also: ['Ctrl+Y'],
    needs: 'edit',
    web: true,
    enabled: () => !!(inWeb() ? web.get() : history())?.future.length,
    run: () => (inWeb() ? redoWeb() : redo()),
  },
  {
    id: 'copy',
    label: 'Copiar',
    section: 'Edición',
    keys: 'Ctrl+C',
    needs: 'edit',
    enabled: chosen,
    // El evento `copy` deja también el texto en el portapapeles de Windows.
    run: () => document.execCommand('copy') || copySelection(),
  },
  {
    id: 'paste',
    label: 'Pegar',
    section: 'Edición',
    keys: 'Ctrl+V',
    needs: 'edit',
    enabled: () => workspace.get().clipboard.length > 0,
    run: pasteLayers,
  },
  {
    id: 'duplicate',
    label: 'Duplicar',
    section: 'Edición',
    keys: 'Ctrl+J',
    needs: 'edit',
    enabled: () => unlocked() || !!canvas.get().region,
    // Con una zona elegida, el mismo atajo la copia a una capa.
    run: () => (canvas.get().region ? extractRegion(true) : duplicateSelection()),
  },
  {
    id: 'delete',
    label: 'Eliminar',
    section: 'Edición',
    keys: 'Supr',
    needs: 'edit',
    enabled: unlocked,
    run: deleteSelection,
  },
  {
    id: 'keep-piece',
    label: 'Guardar en Mis piezas',
    section: 'Edición',
    needs: 'edit',
    enabled: () => selectedIds().length === 1,
    run: keepPiece,
  },
  {
    id: 'select-all',
    label: 'Seleccionar todo',
    section: 'Edición',
    keys: 'Ctrl+A',
    needs: 'edit',
    run: () =>
      selectAll(
        (activeDocument()?.nodes ?? []).filter((n) => n.visible && !n.locked).map((n) => n.id)
      ),
  },
  {
    id: 'deselect',
    label: 'Deseleccionar',
    section: 'Edición',
    keys: 'Ctrl+D',
    needs: 'edit',
    run: deselect,
  },
  {
    id: 'group',
    label: 'Agrupar selección',
    section: 'Edición',
    keys: 'Ctrl+G',
    needs: 'edit',
    enabled: () => committedSelection().items.length > 1,
    run: groupSelection,
  },
  {
    id: 'ungroup',
    label: 'Desagrupar',
    section: 'Edición',
    keys: 'Ctrl+Mayús+G',
    needs: 'edit',
    enabled: () => {
      const { items } = committedSelection();
      return items.length === 1 && !!items[0].node.children?.length && !items[0].locked;
    },
    run: ungroupSelection,
  },
  {
    id: 'to-text',
    label: 'Convertir en texto editable',
    section: 'Edición',
    needs: 'edit',
    enabled: canConvert,
    run: convertToText,
  },
  {
    id: 'front',
    label: 'Traer al frente',
    section: 'Edición',
    keys: 'RePág',
    needs: 'edit',
    enabled: unlocked,
    run: bringToFront,
  },
  {
    id: 'back',
    label: 'Enviar al fondo',
    section: 'Edición',
    keys: 'AvPág',
    needs: 'edit',
    enabled: unlocked,
    run: sendToBack,
  },
  {
    id: 'lock',
    label: 'Bloquear o desbloquear',
    section: 'Edición',
    needs: 'edit',
    enabled: chosen,
    run: toggleLock,
  },
  {
    id: 'fit',
    label: 'Encajar en pantalla',
    section: 'Vista',
    keys: 'Ctrl+0',
    needs: 'project',
    run: fitView,
  },
  {
    id: 'actual',
    label: 'Zoom al 100 %',
    section: 'Vista',
    keys: 'Ctrl+1',
    needs: 'project',
    run: actualSize,
  },
  {
    id: 'fit-selection',
    label: 'Acercar a la selección',
    section: 'Vista',
    keys: 'Ctrl+2',
    needs: 'project',
    enabled: chosen,
    run: () => {
      const { box } = committedSelection();
      if (box) fitSelection(box);
    },
  },
  {
    id: 'zoom-in',
    label: 'Acercar',
    section: 'Vista',
    keys: 'Ctrl++',
    also: ['Ctrl+='],
    needs: 'project',
    run: () => zoomBy(1.25),
  },
  {
    id: 'zoom-out',
    label: 'Alejar',
    section: 'Vista',
    keys: 'Ctrl+-',
    needs: 'project',
    run: () => zoomBy(1 / 1.25),
  },
  {
    id: 'grid',
    label: 'Cuadrícula de puntos',
    section: 'Vista',
    keys: 'G',
    needs: 'project',
    checked: () => ui.get().grid,
    run: () => toggle('grid'),
  },
  {
    id: 'rulers',
    label: 'Reglas',
    section: 'Vista',
    needs: 'project',
    checked: () => ui.get().rulers,
    run: () => toggle('rulers'),
  },
  {
    id: 'guides',
    label: 'Guías inteligentes',
    section: 'Vista',
    needs: 'project',
    checked: () => ui.get().guides,
    run: () => toggle('guides'),
  },
  {
    id: 'snap',
    label: 'Ajuste magnético',
    section: 'Vista',
    needs: 'project',
    checked: () => ui.get().snap,
    run: () => toggle('snap'),
  },
  {
    id: 'preview',
    label: 'Vista previa interactiva',
    section: 'Vista',
    keys: 'Ctrl+P',
    needs: 'project',
    checked: () => ui.get().preview,
    run: () => togglePreview(),
  },
  {
    id: 'compare',
    label: 'Comparar antes y después',
    section: 'Vista',
    needs: 'project',
    checked: () => ui.get().compare,
    run: () => toggleCompare(),
  },
  {
    id: 'focus',
    label: 'Ocultar los paneles',
    section: 'Vista',
    keys: 'Tab',
    needs: 'project',
    checked: () => ui.get().focus,
    run: () => toggle('focus'),
  },
  {
    id: 'theme',
    label: 'Cambiar entre tema claro y oscuro',
    section: 'Vista',
    run: toggleTheme,
  },
  {
    id: 'palette',
    label: 'Buscar un comando…',
    section: 'Herramientas',
    keys: 'Ctrl+K',
    typing: true,
    run: () => openDialog({ type: 'palette' }),
  },
  {
    id: 'detect',
    label: 'Detectar regiones de la captura',
    section: 'Herramientas',
    needs: 'project',
    run: reviewSelection,
  },
  {
    id: 'mode-captura',
    label: 'Modo Captura',
    section: 'Herramientas',
    keys: '1',
    needs: 'project',
    web: true,
    checked: () => ui.get().mode === 'captura',
    run: () => setMode('captura'),
  },
  {
    id: 'mode-proyecto',
    label: 'Modo Proyecto',
    section: 'Herramientas',
    keys: '2',
    checked: () => ui.get().mode === 'proyecto',
    run: () => setMode('proyecto'),
  },
  {
    id: 'mode-lienzo',
    label: 'Modo Lienzo libre',
    section: 'Herramientas',
    keys: '3',
    needs: 'project',
    web: true,
    checked: () => ui.get().mode === 'lienzo',
    run: () => setMode('lienzo'),
  },
  {
    id: 'web-pick',
    label: 'Elegir un elemento de la web',
    section: 'Herramientas',
    keys: 'Ctrl+Mayús+C',
    paletteOnly: true,
    enabled: webOpen,
    run: () => pick(),
  },
  {
    id: 'web-reload',
    label: 'Recargar la web',
    section: 'Vista',
    keys: 'Ctrl+R',
    paletteOnly: true,
    enabled: webOpen,
    run: reloadPage,
  },
  {
    id: 'web-capture',
    label: 'Capturar la web para separarla en capas',
    section: 'Herramientas',
    paletteOnly: true,
    enabled: webOpen,
    run: captureWeb,
  },
  ...TOOLS.map(
    ({ id, name, keys }): Command => ({
      id: 'tool-' + id,
      label: name,
      section: 'Herramientas',
      keys,
      needs: 'edit',
      paletteOnly: true,
      run: () => setTool(id as ToolId),
    })
  ),
  {
    id: 'cut-region',
    label: 'Cortar la zona elegida a una capa',
    section: 'Herramientas',
    keys: 'Ctrl+Mayús+J',
    needs: 'edit',
    paletteOnly: true,
    enabled: () => !!canvas.get().region,
    run: () => extractRegion(false),
  },
  {
    id: 'swap-colors',
    label: 'Intercambiar los colores del pincel',
    section: 'Herramientas',
    keys: 'X',
    needs: 'edit',
    paletteOnly: true,
    enabled: () => ['brush', 'extract'].includes(ui.get().tool),
    run: swapColors,
  },
  {
    id: 'help',
    label: 'Atajos y consejos',
    section: 'Ayuda',
    keys: 'F1',
    also: ['?'],
    run: () => openDialog({ type: 'help' }),
  },
  { id: 'sample', label: 'Abrir el proyecto de ejemplo', section: 'Ayuda', run: openSample },
  // Solo en el programa de Windows: es el único que apunta los fallos.
  ...(desktop
    ? [
        {
          id: 'help-data',
          label: 'Copiar datos para pedir ayuda',
          section: 'Ayuda' as const,
          run: copyHelpData,
        },
      ]
    : []),
];

async function copyHelpData() {
  try {
    const { text } = await host<{ text: string }>('help-data');
    toast(
      (await copyText(text))
        ? 'Copiado. Ya puedes pegarlo donde pidas ayuda: no lleva tus proyectos.'
        : 'No se pudo copiar al portapapeles.'
    );
  } catch {
    toast('No se pudo preparar la información.');
  }
}

export function togglePreview() {
  deselect();
  ui.set((state) => ({ preview: !state.preview, compare: false, tool: 'select' }));
}
export const toggleCompare = () =>
  ui.set((state) => ({ compare: !state.compare, preview: false, tool: 'select' }));

const byId = new Map(COMMANDS.map((command) => [command.id, command]));
const byKeys = new Map(
  COMMANDS.flatMap((command) =>
    [command.keys, ...(command.also ?? [])].filter((k) => !!k).map((keys) => [keys!, command])
  )
);
export const command = (id: string) => byId.get(id)!;
export const commandFor = (keys: string) => byKeys.get(keys);

/** Si el comando tiene sentido ahora mismo. */
export function available({ needs, enabled, web: works }: Command) {
  const { home } = workspace.get();
  if (inWeb()) {
    if (needs && !works) return false;
  } else {
    if (needs && (home || !activeDocument())) return false;
    if (needs === 'edit' && ui.get().preview) return false;
  }
  return enabled?.() ?? true;
}
export function run(id: string) {
  const target = command(id);
  if (available(target)) void target.run();
}
