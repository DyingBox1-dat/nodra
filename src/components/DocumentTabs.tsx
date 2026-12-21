import { Home, Plus, X } from 'lucide-react';
import type { ProjectDocument } from '../types/editor';

interface DocumentTabsProps {
  documents: ProjectDocument[];
  dirtyIds: Set<string>;
  activeDocId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewProject: () => void;
  onOpenWelcome: () => void;
}

export function DocumentTabs({
  documents,
  dirtyIds,
  activeDocId,
  onSelectTab,
  onCloseTab,
  onNewProject,
  onOpenWelcome,
}: DocumentTabsProps) {
  return (
    <div className="h-8 border-b border-[var(--border-hairline)] bg-[var(--bg-page)] flex items-center justify-between px-2 shrink-0 select-none overflow-x-auto">
      <div className="flex items-center gap-1 min-w-0">
        <button
          type="button"
          onClick={onOpenWelcome}
          title="Pantalla de inicio y proyectos recientes"
          className="flex h-6 items-center gap-1.5 rounded-[4px] border border-transparent px-2 text-[11px] font-medium text-[var(--text-muted)] hover:border-[var(--border-hairline)] hover:bg-[var(--bg-panel)] hover:text-[var(--text-primary)] transition-colors"
        >
          <Home className="h-3 w-3" />
          <span className="hidden sm:inline">Inicio</span>
        </button>

        <div className="h-3.5 w-px bg-[var(--border-hairline)] mx-0.5" />

        {documents.map((doc) => {
          const isActive = doc.id === activeDocId;
          return (
            <div
              key={doc.id}
              onClick={() => onSelectTab(doc.id)}
              className={`group flex h-6 max-w-52 cursor-pointer items-center gap-2 rounded-[4px] border px-2.5 text-[11px] transition-all ${
                isActive
                  ? 'border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] shadow-xs'
                  : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-panel)]/60 hover:text-[var(--text-primary)]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                  isActive ? 'bg-[var(--accent)]' : 'bg-[var(--text-subtle)]'
                }`}
              />
              <span className="truncate font-medium">
                {dirtyIds.has(doc.id) ? '• ' : ''}
                {doc.name}
              </span>
              <span className="hidden md:inline font-mono text-[9px] text-[var(--text-subtle)] shrink-0">
                {doc.artboardWidth}×{doc.artboardHeight}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(doc.id);
                }}
                title="Cerrar pestaña"
                className="ml-0.5 rounded p-0.5 opacity-60 hover:bg-[var(--bg-panel-elevated)] hover:opacity-100"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </div>
          );
        })}

        <button
          type="button"
          onClick={onNewProject}
          title="Nuevo proyecto"
          className="flex h-6 w-6 items-center justify-center rounded-[4px] text-[var(--text-muted)] hover:bg-[var(--bg-panel)] hover:text-[var(--text-primary)] transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
