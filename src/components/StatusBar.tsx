import { Grid, Ruler } from 'lucide-react';
import type { CanvasNode } from '../types/editor';

interface StatusBarProps {
  selectedNode: CanvasNode | null;
  selectedCount: number;
  zoom: number;
  onResetZoom: () => void;
  saveStatus: 'saved' | 'saving' | 'error' | 'dirty';
  showRulers: boolean;
  onToggleRulers: () => void;
  snapEnabled: boolean;
  onToggleSnap: () => void;
}

export function StatusBar({
  selectedNode,
  selectedCount,
  zoom,
  onResetZoom,
  saveStatus,
  showRulers,
  onToggleRulers,
  snapEnabled,
  onToggleSnap,
}: StatusBarProps) {
  return (
    <footer className="h-7 border-t border-[var(--border-hairline)] bg-[var(--bg-topbar)] flex items-center justify-between px-3 text-[11px] font-mono text-[var(--text-muted)] shrink-0 z-30 select-none">
      <div className="flex items-center gap-3 min-w-0">
        <span data-testid="statusbar-selection-label" className="truncate">
          {selectedCount > 1
            ? `${selectedCount} elementos seleccionados`
            : selectedNode
              ? `1 elemento seleccionado: ${selectedNode.name}`
              : 'Ningún elemento seleccionado'}
        </span>

        {selectedNode && (
          <>
            <span className="text-[var(--border-strong)]">|</span>
            <span data-testid="statusbar-dimensions-label" className="tabular-nums">
              {Math.round(selectedNode.width)} × {Math.round(selectedNode.height)} px
            </span>
            <span className="hidden sm:inline text-[var(--border-strong)]">|</span>
            <span className="hidden sm:inline tabular-nums">
              X: {Math.round(selectedNode.x)} Y: {Math.round(selectedNode.y)}
            </span>
          </>
        )}
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleRulers}
          title="Alternar reglas"
          className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] transition-colors ${
            showRulers ? 'text-[var(--accent-soft)]' : 'text-[var(--text-subtle)]'
          }`}
        >
          <Ruler className="h-3 w-3" />
          <span className="hidden lg:inline">Reglas</span>
        </button>

        <button
          type="button"
          onClick={onToggleSnap}
          title="Alternar ajuste magnético (Snap)"
          className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] transition-colors ${
            snapEnabled ? 'text-[var(--accent-soft)]' : 'text-[var(--text-subtle)]'
          }`}
        >
          <Grid className="h-3 w-3" />
          <span className="hidden lg:inline">Snap</span>
        </button>

        <span className="hidden md:inline text-[var(--border-strong)]">|</span>

        <button
          type="button"
          data-testid="statusbar-zoom-level"
          onClick={onResetZoom}
          title="Restablecer zoom a 100%"
          className="tabular-nums hover:text-[var(--text-primary)] transition-colors"
        >
          Zoom: {Math.round(zoom * 100)}%
        </button>

        <span className="hidden sm:inline text-[var(--border-strong)]">|</span>
        <span className="hidden sm:inline">
          {saveStatus === 'dirty'
            ? 'Sin guardar'
            : saveStatus === 'error'
              ? 'Sin guardar · Exporta JSON'
              : saveStatus === 'saving'
                ? 'Guardando…'
                : 'Guardado local'}
        </span>
        <span className="hidden md:inline text-[var(--border-strong)]">|</span>
        <span className="hidden md:inline">ES</span>
      </div>
    </footer>
  );
}
