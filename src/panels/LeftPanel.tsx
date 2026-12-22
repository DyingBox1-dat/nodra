import type { LeftPanelTab } from '../types/editor';
import { ui, useUi } from '../state/ui';
import { SidePanel } from '../ui/SidePanel';
import { AssetsPanel } from './AssetsPanel';
import { CapturesPanel } from './CapturesPanel';
import { LayersPanel } from './LayersPanel';

const TABS: { id: LeftPanelTab; label: string }[] = [
  { id: 'capas', label: 'Capas' },
  { id: 'activos', label: 'Activos' },
  { id: 'capturas', label: 'Capturas' },
];

export function LeftPanel() {
  const current = useUi((s) => s.leftTab);
  return (
    <SidePanel
      side="left"
      label="Panel izquierdo"
      header={
        <div role="tablist" aria-label="Panel izquierdo" className="tabs">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={current === id}
              data-testid={'leftpanel-tab-' + id}
              onClick={() => ui.set({ leftTab: id })}
            >
              {label}
            </button>
          ))}
        </div>
      }
    >
      {current === 'capas' ? (
        <LayersPanel />
      ) : current === 'activos' ? (
        <AssetsPanel />
      ) : (
        <CapturesPanel />
      )}
    </SidePanel>
  );
}
