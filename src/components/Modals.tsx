import { useState, type ChangeEvent } from 'react';
import {
  Clipboard,
  Download,
  FileCode2,
  FileImage,
  FileJson,
  Image as ImageIcon,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import { RESOLUTION_PRESETS } from '../tokens/designTokens';
import { decodeImage, instructions, surface } from '../services/capture';
import { serializeProject } from '../utils/projectJson';
import type { CanvasNode, ProjectDocument, ThemeMode } from '../types/editor';
import { generateCodeForNode } from '../utils/codeGenerator';
import {
  buildProjectSvg,
  downloadBlobUrl,
  downloadTextFile,
  exportSvgToPngDataUrl,
} from '../utils/exporters';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  project: ProjectDocument | null;
  nodes: CanvasNode[];
  selectedNode: CanvasNode | null;
  artboardWidth: number;
  artboardHeight: number;
  theme: ThemeMode;
}

export function ExportModal({
  open,
  onClose,
  project,
  nodes,
  selectedNode,
  artboardWidth,
  artboardHeight,
  theme,
}: ExportModalProps) {
  const [annotated, setAnnotated] = useState(false);
  const [error, setError] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  if (!open) return null;

  const original = project?.captures.find((c) => c.id === project.source?.captureId);
  const changes = project ? instructions(project) : '';
  const targetNode = selectedNode ?? nodes[0] ?? null;
  const jsxSnippet = generateCodeForNode(targetNode, 'react-tailwind');
  const jsonProject = project ? serializeProject(project) : '';
  const svgString = buildProjectSvg(
    nodes,
    artboardWidth,
    artboardHeight,
    nodes.some(n=>n.cutMask) ? 'none' : theme === 'dark' ? '#17181C' : '#ECEFF2',
    annotated
  );

  const handlePngDownload = async (mode: 'after' | 'before' | 'both') => {
    setExportingPng(true);
    setError(false);
    try {
      if (mode === 'after') {
        downloadBlobUrl(
          await exportSvgToPngDataUrl(svgString, artboardWidth, artboardHeight),
          'nodra-lienzo.png'
        );
      } else if (original) {
        const both = mode === 'both';
        const ctx = surface(artboardWidth * (both ? 2 : 1), artboardHeight);
        ctx.drawImage(await decodeImage(original.dataUrl), 0, 0, artboardWidth, artboardHeight);
        if (both)
          ctx.drawImage(
            await decodeImage(await exportSvgToPngDataUrl(svgString, artboardWidth, artboardHeight)),
            artboardWidth,
            0
          );
        const png = ctx.canvas.toDataURL();
        if (png === 'data:,') throw Error();
        downloadBlobUrl(png, both ? 'nodra-comparacion.png' : 'nodra-original.png');
      }
    } catch {
      setError(true);
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="studio-animate-in max-h-[92vh] overflow-y-auto w-full max-w-xl rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-panel)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Exportar Proyecto, Gráficos y Código
            </h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              {project?.name} · {artboardWidth}×{artboardHeight} px
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={annotated}
              onChange={(e) => setAnnotated(e.target.checked)}
            />{' '}
            Incluir anotaciones y bocetos en SVG y PNG
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => downloadTextFile(jsonProject, 'nodra-proyecto.json', 'application/json')}
              className="flex flex-col items-start gap-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3 text-left hover:border-[var(--accent)] transition-colors"
            >
              <div className="flex w-full items-center justify-between">
                <FileJson className="h-4 w-4 text-[var(--accent-soft)]" />
                <Download className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </div>
              <span className="text-xs font-medium text-[var(--text-primary)]">Proyecto (.JSON)</span>
              <span className="text-[11px] text-[var(--text-muted)]">
                Reimportable con todas las capas
              </span>
            </button>

            <button
              type="button"
              onClick={() => downloadTextFile(jsxSnippet, 'ComponenteExportado.tsx')}
              className="flex flex-col items-start gap-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3 text-left hover:border-[var(--accent)] transition-colors"
            >
              <div className="flex w-full items-center justify-between">
                <FileCode2 className="h-4 w-4 text-[var(--accent-soft)]" />
                <Download className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </div>
              <span className="text-xs font-medium text-[var(--text-primary)]">
                React + Tailwind (.TSX)
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">Código del componente activo</span>
            </button>

            <button
              type="button"
              onClick={() => downloadTextFile(svgString, 'nodra-lienzo.svg', 'image/svg+xml')}
              className="flex flex-col items-start gap-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3 text-left hover:border-[var(--accent)] transition-colors"
            >
              <div className="flex w-full items-center justify-between">
                <FileImage className="h-4 w-4 text-[var(--accent-soft)]" />
                <Download className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </div>
              <span className="text-xs font-medium text-[var(--text-primary)]">Vectorial (.SVG)</span>
              <span className="text-[11px] text-[var(--text-muted)]">Gráfico vectorial escalable</span>
            </button>

            <button
              type="button"
              disabled={exportingPng}
              onClick={() => handlePngDownload('after')}
              className="flex flex-col items-start gap-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-page)] p-3 text-left hover:border-[var(--accent)] transition-colors disabled:opacity-50"
            >
              <div className="flex w-full items-center justify-between">
                <ImageIcon className="h-4 w-4 text-[var(--accent-soft)]" />
                <Download className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </div>
              <span className="text-xs font-medium text-[var(--text-primary)]">
                {exportingPng ? 'Renderizando PNG…' : 'Imagen Raster (.PNG)'}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                Renderizado cliente a resolución real
              </span>
            </button>
          </div>

          {error && (
            <p role="alert" className="text-xs text-[var(--status-error)]">
              No se pudo exportar la imagen con estas dimensiones.
            </p>
          )}
          {original ? (
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-3">
              <div className="flex items-center gap-2 text-xs">
                <button
                  data-testid="export-original"
                  disabled={exportingPng}
                  onClick={() => handlePngDownload('before')}
                  className="rounded bg-[var(--bg-input)] px-3 py-2"
                >
                  Original PNG
                </button>
                <button
                  data-testid="export-comparison"
                  disabled={exportingPng}
                  onClick={() => handlePngDownload('both')}
                  className="rounded bg-[var(--accent-muted)] px-3 py-2 text-[var(--accent-soft)]"
                >
                  Antes y después PNG
                </button>
                <button
                  disabled={!changes}
                  data-testid="export-notes"
                  className="ml-auto text-[var(--accent-soft)] disabled:opacity-40"
                  onClick={() => downloadTextFile(changes, 'nodra-cambios.txt')}
                >
                  Guardar instrucciones
                </button>
              </div>
              <textarea
                readOnly
                aria-label="Cambios respecto a la captura"
                className="w-full rounded bg-[var(--bg-input)] p-2 text-xs select-text"
                rows={4}
                value={changes}
                placeholder="Sin cambios de posición, contenido o estilo registrados."
              />
            </div>
          ) : (
            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-code)] p-3">
              <div className="mb-1.5 text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                Fragmento TSX del elemento seleccionado
              </div>
              <pre className="max-h-36 overflow-auto font-mono text-[11px] text-[var(--text-primary)]">
                <code>{jsxSnippet}</code>
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface CaptureModalProps {
  open: boolean;
  onClose: () => void;
  onImportFile: (file: File) => void;
}

export function CaptureModal({ open, onClose, onImportFile }: CaptureModalProps) {
  if (!open) return null;

  const handleFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportFile(file);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="studio-animate-in w-full max-w-md rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-panel)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Importar Captura de Interfaz
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[6px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-page)] px-4 py-8 text-center hover:border-[var(--accent)] transition-colors">
            <Upload className="h-6 w-6 text-[var(--accent-soft)]" />
            <span className="text-xs font-medium text-[var(--text-primary)]">
              Seleccionar archivo de imagen desde el equipo
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              Formatos admitidos: PNG, JPG, SVG o WebP
            </span>
            <input type="file" accept="image/*" onChange={handleFile} className="hidden" />
          </label>

          <div className="flex items-center gap-2.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-page)] px-3 py-2.5 text-[11px] text-[var(--text-muted)]">
            <Clipboard className="h-4 w-4 text-[var(--accent-soft)] shrink-0" />
            <span>
              Pulsa <kbd className="font-mono text-[var(--text-primary)]">Ctrl+V</kbd> directamente en el
              lienzo para pegar desde el portapapeles y extraer su paleta de color automáticamente.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, presetId: string, width: number, height: number) => void;
}

export function NewProjectModal({ open, onClose, onCreate }: NewProjectModalProps) {
  const [name, setName] = useState('Nuevo Diseño de Interfaz');
  const [selectedPreset, setSelectedPreset] = useState(RESOLUTION_PRESETS[0].id);
  const [customW, setCustomW] = useState(RESOLUTION_PRESETS[0].width);
  const [customH, setCustomH] = useState(RESOLUTION_PRESETS[0].height);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="studio-animate-in w-full max-w-md rounded-[8px] border border-[var(--border-strong)] bg-[var(--bg-panel)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">Nuevo Proyecto</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)] mb-1">
              Nombre del documento
            </label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)] mb-1">
              Preset de resolución
            </label>
            <div className="grid grid-cols-1 gap-1.5">
              {RESOLUTION_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedPreset(p.id);
                    setCustomW(p.width);
                    setCustomH(p.height);
                  }}
                  className={`flex items-center justify-between rounded-[5px] border px-3 py-2 text-left text-xs transition-colors ${
                    selectedPreset === p.id
                      ? 'border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-page)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{p.label}</span>
                  <span className="font-mono text-[10px]">
                    {p.width} × {p.height}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-[var(--text-muted)] mb-1">Ancho (px)</label>
              <input
                type="number"
                value={customW || ''}
                onChange={(e) => setCustomW(Number(e.target.value))}
                className="w-full rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 py-1 font-mono text-xs text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[var(--text-muted)] mb-1">Alto (px)</label>
              <input
                type="number"
                value={customH || ''}
                onChange={(e) => setCustomH(Number(e.target.value))}
                className="w-full rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 py-1 font-mono text-xs text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-[5px] border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                const dimension = (n: number) => Math.min(32768, Math.max(200, Math.round(n) || 200));
                onCreate(name, selectedPreset, dimension(customW), dimension(customH));
                onClose();
              }}
              className="flex items-center gap-1.5 rounded-[5px] bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Crear proyecto</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
