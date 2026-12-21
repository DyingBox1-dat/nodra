import type { ChangeEvent } from 'react';
import { Clock, FileJson, FolderOpen, Layers, Plus, Trash2, Upload } from 'lucide-react';
import { RESOLUTION_PRESETS } from '../tokens/designTokens';
import type { ProjectDocument, ResolutionPreset } from '../types/editor';
import nodraIcon from '../assets/nodra.svg?inline';

interface WelcomeScreenProps {
  recentProjects: ProjectDocument[];
  onOpenProject: (doc: ProjectDocument) => void;
  onDeleteProject: (id: string) => void;
  onCreateFromPreset: (preset: ResolutionPreset) => void;
  onOpenNewModal: () => void;
  onImportJsonFile: (file: File) => void;
  onBackToEditor?: () => void;
  hasOpenDocuments: boolean;
}

export function WelcomeScreen({
  recentProjects,
  onOpenProject,
  onDeleteProject,
  onCreateFromPreset,
  onOpenNewModal,
  onImportJsonFile,
  onBackToEditor,
  hasOpenDocuments,
}: WelcomeScreenProps) {
  const handleJsonUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportJsonFile(file);
      e.target.value = '';
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-page)] p-8 select-none">
      <div className="mx-auto max-w-5xl space-y-8">
        {/* Cabecera */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-5">
          <div className="flex items-center gap-3">
            <img src={nodraIcon} alt="" className="h-9 w-9 shrink-0" draggable={false} />
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">NODRA</h1>
              <p className="text-xs text-[var(--text-muted)]">
                Editor visual de interfaces · Proyectos guardados localmente
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasOpenDocuments && onBackToEditor && (
              <button
                type="button"
                onClick={onBackToEditor}
                className="rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
              >
                Volver al editor
              </button>
            )}
            <label className="flex cursor-pointer items-center gap-1.5 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]">
              <Upload className="h-3.5 w-3.5 text-[var(--accent-soft)]" />
              <span>Importar JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleJsonUpload}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={onOpenNewModal}
              className="flex items-center gap-1.5 rounded-[5px] bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nuevo proyecto</span>
            </button>
          </div>
        </div>

        {/* Plantillas de resolución */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Crear desde preset de resolución
            </h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
            {RESOLUTION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onCreateFromPreset(preset)}
                className="group flex flex-col items-start gap-2 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-3 text-left hover:border-[var(--accent)] transition-colors"
              >
                <div className="flex w-full items-center justify-between">
                  <span className="rounded bg-[var(--bg-panel-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                    {preset.category}
                  </span>
                  <Plus className="h-3.5 w-3.5 text-[var(--text-subtle)] group-hover:text-[var(--accent-soft)]" />
                </div>
                <div>
                  <div className="text-xs font-medium text-[var(--text-primary)]">{preset.label}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                    {preset.width} × {preset.height} px
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Proyectos recientes persistidos en IndexedDB */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Proyectos Recientes (Persistencia Local IndexedDB)
            </h2>
          </div>

          {recentProjects.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[6px] border border-dashed border-[var(--border-hairline)] bg-[var(--bg-panel)] py-12 text-center">
              <FileJson className="h-6 w-6 text-[var(--text-subtle)]" />
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                No hay proyectos guardados todavía.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {recentProjects.map((proj) => (
                <div
                  key={proj.id}
                  onClick={() => onOpenProject(proj)}
                  className="group cursor-pointer overflow-hidden rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] hover:border-[var(--accent)] transition-all"
                >
                  <div className="relative h-36 w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                    {proj.thumbnailDataUrl ? (
                      <img
                        src={proj.thumbnailDataUrl}
                        alt={proj.name}
                        className="h-full w-full object-contain p-2 transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[var(--text-subtle)]">
                        <Layers className="h-6 w-6" />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (window.confirm('¿Eliminar “' + proj.name + '” del almacenamiento local?'))
                          onDeleteProject(proj.id);
                      }}
                      title="Eliminar proyecto local"
                      className="absolute top-2 right-2 hidden group-hover:flex h-6 w-6 items-center justify-center rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-muted)] hover:text-[var(--status-error)]"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between px-3 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {proj.name}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-[var(--text-muted)]">
                        <span>
                          {proj.artboardWidth}×{proj.artboardHeight}
                        </span>
                        <span>·</span>
                        <span>{proj.nodes.length} capas raíz</span>
                      </div>
                    </div>
                    <FolderOpen className="h-3.5 w-3.5 text-[var(--text-subtle)] group-hover:text-[var(--accent-soft)] shrink-0" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
