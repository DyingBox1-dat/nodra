import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  CopyPlus,
  Group,
  Lock,
  Trash2,
  Ungroup,
  Unlock,
} from 'lucide-react';
import { bounds } from '../core/geometry';
import { useCanvas } from '../state/canvas';
import { useUi } from '../state/ui';
import {
  alignSelection,
  deleteSelection,
  duplicateSelection,
  groupSelection,
  toggleLock,
  ungroupSelection,
  useSelection,
} from '../state/workspace';
import { IconButton } from '../ui/controls';

/** Acciones frecuentes junto a lo seleccionado. Se aparta durante los gestos. */
export function SelectionToolbar() {
  const { items, box } = useSelection();
  const idle = useCanvas((s) => !s.gesture && !s.key && !s.editing);
  const shown = useUi((s) => s.tool === 'select' && !s.compare && !s.preview);
  if (!box || !idle || !shown) return null;
  const [first] = items;
  // En una capa interior taparía a sus vecinas; sus acciones están en el inspector.
  if (items.length === 1 && first.parent && first.node.type !== 'group') return null;
  const { x, y, width, height } = bounds([box]);
  const locked = items.every((item) => item.node.locked);
  return (
    <div
      data-ui
      role="toolbar"
      aria-label="Acciones de la selección"
      className="selection-toolbar"
      style={
        {
          '--left': `calc(var(--x) + var(--z) * ${x + width / 2}px)`,
          '--top': `calc(var(--y) + var(--z) * ${y}px)`,
          '--bottom': `calc(var(--y) + var(--z) * ${y + height}px)`,
        } as React.CSSProperties
      }
    >
      <IconButton
        icon={CopyPlus}
        label="Duplicar"
        shortcut="Ctrl+J"
        disabled={locked}
        onClick={duplicateSelection}
      />
      {items.length > 1 && (
        <IconButton icon={Group} label="Agrupar" shortcut="Ctrl+G" onClick={groupSelection} />
      )}
      {items.length === 1 && !!first.node.children?.length && (
        <IconButton
          icon={Ungroup}
          label="Desagrupar"
          shortcut="Ctrl+Mayús+G"
          onClick={ungroupSelection}
        />
      )}
      <IconButton
        icon={AlignCenterVertical}
        label="Centrar en horizontal"
        disabled={locked}
        onClick={() => alignSelection('center-h')}
      />
      <IconButton
        icon={AlignCenterHorizontal}
        label="Centrar en vertical"
        disabled={locked}
        onClick={() => alignSelection('center-v')}
      />
      <IconButton
        icon={locked ? Unlock : Lock}
        label={locked ? 'Desbloquear' : 'Bloquear'}
        onClick={toggleLock}
      />
      <IconButton
        icon={Trash2}
        label="Eliminar"
        shortcut="Supr"
        disabled={locked}
        className="danger"
        onClick={deleteSelection}
      />
    </div>
  );
}
