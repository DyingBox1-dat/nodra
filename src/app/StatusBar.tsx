import { TOOLS } from '../tokens/designTokens';
import { useCanvas } from '../state/canvas';
import { shallow, useStore } from '../state/store';
import { useUi } from '../state/ui';
import { views } from '../state/views';
import { activeDocument, isDirty, useSelection, useWorkspace } from '../state/workspace';

export function StatusBar() {
  const { items } = useSelection();
  const { id, width, height, state } = useWorkspace((s) => {
    const doc = activeDocument(s);
    return {
      id: doc?.id ?? '',
      width: doc?.artboardWidth ?? 0,
      height: doc?.artboardHeight ?? 0,
      state: s.saving ? 'Guardando…' : doc && isDirty(doc, s) ? 'Sin guardar' : 'Guardado local',
    };
  }, shallow);
  const zoom = useStore(views, (s) => s[id]?.zoom ?? 1);
  const hint = useHint();
  return (
    <footer data-region aria-label="Barra de estado" className="statusbar">
      <span data-testid="statusbar-selection-label">
        {items.length === 0
          ? 'Ningún elemento seleccionado'
          : items.length === 1
            ? `1 elemento seleccionado: ${items[0].node.name}`
            : `${items.length} elementos seleccionados`}
      </span>
      <span className="flex-1 truncate text-center">{hint}</span>
      <span data-testid="statusbar-dimensions-label">
        {width} × {height} px
      </span>
      <span data-testid="statusbar-zoom-level">{Math.round(zoom * 100)}%</span>
      <span>{state}</span>
    </footer>
  );
}

/** Una frase sobre lo que se puede hacer con lo que hay en la mano. */
function useHint() {
  const { tool, preview, compare } = useUi(
    ({ tool, preview, compare }) => ({ tool, preview, compare }),
    shallow
  );
  const { editing, gesture, path } = useCanvas(
    (s) => ({ editing: !!s.editing, gesture: s.gesture, path: s.path.length }),
    shallow
  );
  if (preview) return 'Vista previa: prueba los campos y botones. Escape para volver.';
  if (compare) return 'Arrastra el divisor para comparar. Escape para volver.';
  if (editing) return 'Intro para aceptar, Mayús+Intro para otra línea, Escape para descartar';
  if (gesture === 'move') return 'Alt: sin ajuste magnético · Mayús: en línea recta';
  if (gesture === 'resize') return 'Alt: sin ajuste magnético · Mayús: mantener la proporción';
  if (gesture === 'rotate') return 'Mayús: girar de 15 en 15 grados';
  if (path) return 'Intro o doble clic para terminar, Escape para descartar';
  return TOOLS.find((t) => t.id === tool)?.hint ?? '';
}
