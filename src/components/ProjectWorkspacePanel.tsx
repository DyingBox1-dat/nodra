import { useMemo, useState } from 'react';
import { Check, FileCode2, FolderOpen, GitCompare, X } from 'lucide-react';
import { BrowserLocalRepositoryProvider } from '../services/integrationInterfaces';
import type { PendingCodeDiff, ProjectFileNode } from '../types/editor';
import { renderHighlightedCode } from '../utils/syntaxHighlight';

interface ProjectWorkspacePanelProps {
  files: ProjectFileNode[];
  selectedFilePath: string;
  pendingDiffs: PendingCodeDiff[];
  repoName: string;
  onSelectFile: (path: string) => void;
  onDiffDecision: (diffId: string, decision: 'accepted' | 'rejected') => void;
  onConnectLocalRepo: (rootName: string, files: ProjectFileNode[]) => void;
}

function findFileByPath(nodes: ProjectFileNode[], path: string): ProjectFileNode | null {
  for (const item of nodes) {
    if (item.path === path && item.kind === 'file') return item;
    if (item.children) {
      const found = findFileByPath(item.children, path);
      if (found) return found;
    }
  }
  return null;
}

export function ProjectWorkspacePanel({
  files,
  selectedFilePath,
  pendingDiffs,
  repoName,
  onSelectFile,
  onDiffDecision,
  onConnectLocalRepo,
}: ProjectWorkspacePanelProps) {
  const [subTab, setSubTab] = useState<'codigo' | 'diffs'>('diffs');
  const [repoMessage, setRepoMessage] = useState<string | null>(null);

  const selectedFile = useMemo(
    () => findFileByPath(files, selectedFilePath),
    [files, selectedFilePath]
  );

  const pendingCount = pendingDiffs.filter((d) => d.status === 'pending').length;

  const handleOpenLocalRepo = async () => {
    const result = await BrowserLocalRepositoryProvider.openLocalDirectory();
    if (result && result.files.length > 0) {
      onConnectLocalRepo(result.rootName, result.files);
      const firstFile = result.files.find((f) => f.kind === 'file');
      if (firstFile) onSelectFile(firstFile.path);
      setRepoMessage(`Repositorio "${result.rootName}" cargado en modo lectura.`);
    } else {
      setRepoMessage('Acceso local no disponible o cancelado; se mantiene el proyecto de muestra.');
    }
    window.setTimeout(() => setRepoMessage(null), 3500);
  };

  return (
    <section className="w-[410px] border-r border-[var(--border-hairline)] bg-[var(--bg-panel)] flex flex-col shrink-0 z-10 select-none">
      {/* Cabecera de inspección de código */}
      <div className="flex h-9 items-center justify-between border-b border-[var(--border-hairline)] px-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSubTab('diffs')}
            className={`flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-[11px] font-medium ${
              subTab === 'diffs'
                ? 'bg-[var(--bg-panel-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <GitCompare className="h-3 w-3 text-[var(--accent-soft)]" />
            <span>Diferencias ({pendingCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('codigo')}
            className={`flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-[11px] font-medium ${
              subTab === 'codigo'
                ? 'bg-[var(--bg-panel-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FileCode2 className="h-3 w-3" />
            <span>Archivo fuente</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleOpenLocalRepo}
          title="Conectar carpeta local (File System Access API)"
          className="flex items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
        >
          <FolderOpen className="h-3 w-3 text-[var(--accent-soft)]" />
          <span>Conectar repo</span>
        </button>
      </div>

      {/* Info de repositorio conectado */}
      <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-page)]/60 px-3 py-1.5 flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)]">
        <span className="truncate">Repo: {repoName}</span>
        <span className="truncate text-[var(--accent-soft)]">{selectedFilePath}</span>
      </div>

      {repoMessage && (
        <div className="border-b border-[var(--border-hairline)] bg-[var(--accent-muted)] px-3 py-1.5 text-[11px] text-[var(--accent-soft)]">
          {repoMessage}
        </div>
      )}

      {/* Contenido */}
      <div className="flex-1 overflow-y-auto">
        {subTab === 'diffs' ? (
          <div className="p-3 space-y-2.5">
            {pendingDiffs.map((diff) => (
              <div
                key={diff.id}
                className="overflow-hidden rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-page)]"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-2.5 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-medium text-[var(--text-primary)]">
                      {diff.nodeName}
                    </div>
                    <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                      {diff.filePath}
                    </div>
                  </div>

                  {diff.status === 'pending' ? (
                    <div className="flex items-center gap-1 ml-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onDiffDecision(diff.id, 'accepted')}
                        title="Aceptar modificación"
                        className="flex items-center gap-1 rounded-[4px] border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400 hover:bg-emerald-500/25"
                      >
                        <Check className="h-3 w-3" />
                        <span>Aceptar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDiffDecision(diff.id, 'rejected')}
                        title="Rechazar modificación"
                        className="flex items-center gap-1 rounded-[4px] border border-red-500/35 bg-red-500/15 px-1.5 py-0.5 text-[10px] font-medium text-red-400 hover:bg-red-500/25"
                      >
                        <X className="h-3 w-3" />
                        <span>Rechazar</span>
                      </button>
                    </div>
                  ) : (
                    <span
                      className={`ml-2 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                        diff.status === 'accepted'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-red-500/15 text-red-400'
                      }`}
                    >
                      {diff.status === 'accepted' ? 'Aceptado' : 'Rechazado'}
                    </span>
                  )}
                </div>

                <div className="px-2.5 py-1.5 text-[11px] text-[var(--text-muted)] border-b border-[var(--border-hairline)]">
                  {diff.summary}
                </div>

                <div className="bg-[var(--bg-code)] p-2 font-mono text-[10px] space-y-0.5 overflow-x-auto">
                  {diff.beforeLines.map((line, i) => (
                    <div key={`b-${i}`} className="bg-red-500/10 text-red-300 px-1.5 py-0.5 rounded-xs whitespace-pre">
                      - {line}
                    </div>
                  ))}
                  {diff.afterLines.map((line, i) => (
                    <div key={`a-${i}`} className="bg-emerald-500/10 text-emerald-300 px-1.5 py-0.5 rounded-xs whitespace-pre">
                      + {line}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="h-full overflow-auto bg-[var(--bg-code)] p-3 font-mono text-[11px]">
            {selectedFile ? (
              renderHighlightedCode(selectedFile.content ?? '')
            ) : (
              <p className="text-xs text-[var(--text-muted)]">
                Selecciona un archivo en el explorador del panel izquierdo.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
