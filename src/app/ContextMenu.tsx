import { useLayoutEffect, useRef } from 'react';
import { canConvert } from '../state/text';
import { ui, useUi } from '../state/ui';
import { committedSelection } from '../state/workspace';
import { MenuList, type MenuItem } from '../ui/menu';
import { available, command } from './commands';

const GROUPS = [
  ['copy', 'paste', 'duplicate', 'deselect'],
  ['group', 'ungroup'],
  ['front', 'back', 'lock'],
  ['delete'],
];

/** Menú del botón derecho, en el lienzo y en la lista de capas. */
export function ContextMenu() {
  const at = useUi((s) => s.menu);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = box.current;
    if (!at || !element) return;
    // Se mide para que quepa entero en la ventana.
    const { width, height } = element.getBoundingClientRect();
    element.style.left = Math.max(4, Math.min(at.x, innerWidth - width - 4)) + 'px';
    element.style.top = Math.max(4, Math.min(at.y, innerHeight - height - 4)) + 'px';
  }, [at]);
  if (!at) return null;
  const { items } = committedSelection();
  const locked = items.length > 0 && items.every((item) => item.node.locked);
  // Solo aparece si hay textos de una captura sin convertir.
  const groups = canConvert() ? [['to-text'], ...GROUPS] : GROUPS;
  const options = groups.flatMap((ids, group) =>
    ids.map((id, i): MenuItem => {
      const target = command(id);
      return {
        label: id === 'lock' ? (locked ? 'Desbloquear' : 'Bloquear capa') : target.label,
        keys: target.keys,
        disabled: !available(target),
        danger: id === 'delete',
        divider: group > 0 && i === 0,
        run: target.run,
      };
    })
  );
  return (
    <div ref={box} className="context-menu">
      <MenuList label="Acciones" items={options} onClose={() => ui.set({ menu: null })} />
    </div>
  );
}
