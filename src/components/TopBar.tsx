import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Columns2,
  Download,
  Eye,
  LayoutTemplate,
  Maximize2,
  Moon,
  Palette,
  Redo2,
  Sun,
  Undo2,
} from 'lucide-react';
import { ACCENT_PRESETS, WORKSPACE_MODES } from '../tokens/designTokens';
import type { AccentColorId, ThemeMode, WorkspaceMode, WorkspacePreset } from '../types/editor';
import { Tooltip } from './Tooltip';
import nodraIcon from '../assets/nodra.svg?inline';

interface TopBarProps {
  projectName: string;
  onProjectNameChange: (name: string) => void;
  workspaceMode: WorkspaceMode;
  onWorkspaceModeChange: (mode: WorkspaceMode) => void;
  workspacePreset: WorkspacePreset;
  onPresetChange: (preset: WorkspacePreset) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  accentId: AccentColorId;
  onAccentChange: (id: AccentColorId) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  previewMode: boolean;
  onTogglePreview: () => void;
  compareMode: boolean;
  onToggleCompare: () => void;
  onToggleDistractionFree: () => void;
  onOpenCommandPalette: () => void;
  onSave: (as: boolean) => void;
  onOpenFile: () => void;
  recovery: boolean;
  toggleRecovery: () => void;
  onOpenExport: () => void;
  onOpenCaptureModal: () => void;
  onOpenNewProject: () => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  showGuides: boolean;
  onToggleGuides: () => void;
  showRulers: boolean;
  onToggleRulers: () => void;
  snapEnabled: boolean;
  onToggleSnap: () => void;
  onResetZoom: () => void;
  onFitView: () => void;
  saveStatus: 'saved' | 'saving' | 'error' | 'dirty';
}

type MenuKey = 'Archivo' | 'Edición' | 'Vista' | 'Herramientas' | 'Ayuda' | null;

export function TopBar({
  projectName,
  onProjectNameChange,
  workspaceMode,
  onWorkspaceModeChange,
  workspacePreset,
  onPresetChange,
  theme,
  onToggleTheme,
  accentId,
  onAccentChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  previewMode,
  onTogglePreview,
  compareMode,
  onToggleCompare,
  onToggleDistractionFree,
  onOpenCommandPalette,
  onSave,
  onOpenFile,
  recovery,
  toggleRecovery,
  onOpenExport,
  onOpenCaptureModal,
  onOpenNewProject,
  showGrid,
  onToggleGrid,
  showGuides,
  onToggleGuides,
  showRulers,
  onToggleRulers,
  snapEnabled,
  onToggleSnap,
  onResetZoom,
  onFitView,
  saveStatus,
}: TopBarProps) {
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const [presetOpen, setPresetOpen] = useState(false);
  const [accentOpen, setAccentOpen] = useState(false);
  const barRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setPresetOpen(false);
        setAccentOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const menuDefinitions: Record<
    Exclude<MenuKey, null>,
    { label: string; shortcut?: string; action: () => void; active?: boolean }[]
  > = {
    Archivo: [
      { label: 'Nuevo proyecto...', shortcut: 'Ctrl+N', action: onOpenNewProject },
      { label: 'Abrir proyecto…', shortcut: 'Ctrl+O', action: onOpenFile },
      { label: 'Guardar', shortcut: 'Ctrl+S', action: () => onSave(false) },
      { label: 'Guardar como…', shortcut: 'Ctrl+Shift+S', action: () => onSave(true) },
      { label: 'Recuperación cada 2 min', active: recovery, action: toggleRecovery },
      { label: 'Importar captura de pantalla...', shortcut: 'Ctrl+I', action: onOpenCaptureModal },
      { label: 'Exportar JSON / SVG / PNG / TSX...', shortcut: 'Ctrl+E', action: onOpenExport },
    ],
    Edición: [
      { label: 'Deshacer', shortcut: 'Ctrl+Z', action: onUndo },
      { label: 'Rehacer', shortcut: 'Ctrl+Shift+Z', action: onRedo },
    ],
    Vista: [
      { label: 'Encajar en pantalla', shortcut: 'Ctrl+0', action: onFitView },
      { label: 'Zoom al 100%', shortcut: 'Ctrl+1', action: onResetZoom },
      {
        label: 'Mostrar cuadrícula de puntos',
        shortcut: 'G',
        action: onToggleGrid,
        active: showGrid,
      },
      { label: 'Mostrar reglas de píxeles', action: onToggleRulers, active: showRulers },
      { label: 'Guías inteligentes', action: onToggleGuides, active: showGuides },
      { label: 'Ajuste magnético (Snap)', action: onToggleSnap, active: snapEnabled },
      { label: 'Vista previa interactiva', action: onTogglePreview, active: previewMode },
      { label: 'Comparación A/B', action: onToggleCompare, active: compareMode },
      { label: 'Modo sin distracciones', shortcut: 'Tab', action: onToggleDistractionFree },
    ],
    Herramientas: [
      { label: 'Paleta de comandos', shortcut: 'Ctrl+K', action: onOpenCommandPalette },
      { label: 'Modo Captura', shortcut: '1', action: () => onWorkspaceModeChange('captura') },
      { label: 'Modo Proyecto', shortcut: '2', action: () => onWorkspaceModeChange('proyecto') },
      { label: 'Modo Lienzo libre', shortcut: '3', action: () => onWorkspaceModeChange('lienzo') },
    ],
    Ayuda: [
      { label: 'Importar imagen', shortcut: 'Ctrl+I', action: onOpenCaptureModal },
      { label: 'Abrir paleta de comandos', shortcut: 'Ctrl+K', action: onOpenCommandPalette },
    ],
  };

  return (
    <header
      ref={barRef}
      className="h-10 border-b border-[var(--border-hairline)] bg-[var(--bg-topbar)] flex items-center justify-between px-3 shrink-0 z-30 select-none"
    >
      {/* Izquierda */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-2 pr-1">
          <img src={nodraIcon} alt="NODRA" className="h-6 w-6 shrink-0" draggable={false} />
          <span className="hidden xl:inline text-xs font-semibold tracking-tight text-[var(--text-primary)]">
            NODRA
          </span>
        </div>

        <div className="h-4 w-px bg-[var(--border-hairline)]" />

        <input
          data-testid="topbar-project-name-input"
          type="text"
          value={nameDraft ?? projectName}
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={(e) => {
            if (nameDraft !== null && e.target.value.trim())
              onProjectNameChange(e.target.value.trim());
            setNameDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.currentTarget.value = '';
              e.currentTarget.blur();
            }
          }}
          aria-label="Nombre del proyecto"
          className="w-40 lg:w-52 truncate rounded-[4px] border border-transparent bg-transparent px-1.5 py-0.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-hairline)] focus:border-[var(--accent)] focus:bg-[var(--bg-input)] focus:outline-none transition-colors"
        />

        <span className="hidden 2xl:inline font-mono text-[10px] text-[var(--text-subtle)]">
          {saveStatus === 'dirty'
            ? 'Sin guardar'
            : saveStatus === 'error'
              ? 'Sin guardar'
              : saveStatus === 'saving'
                ? 'Guardando…'
                : 'Guardado'}
        </span>

        <nav className="hidden md:flex items-center gap-0.5 ml-1" aria-label="Menú principal">
          {(Object.keys(menuDefinitions) as Exclude<MenuKey, null>[]).map((menuKey) => (
            <div key={menuKey} className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu((prev) => (prev === menuKey ? null : menuKey))}
                className={`rounded-[4px] px-2 py-1 text-[11px] font-medium transition-colors ${
                  openMenu === menuKey
                    ? 'bg-[var(--bg-panel-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                {menuKey}
              </button>

              {openMenu === menuKey && (
                <div className="studio-animate-in absolute left-0 top-full mt-1 w-64 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-panel)] py-1 shadow-xl z-50">
                  {menuDefinitions[menuKey].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        item.action();
                        setOpenMenu(null);
                      }}
                      className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[12px] text-[var(--text-primary)] hover:bg-[var(--accent-muted)] transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            item.active ? 'bg-[var(--accent)]' : 'bg-transparent'
                          }`}
                        />
                        {item.label}
                      </span>
                      {item.shortcut && (
                        <kbd className="font-mono text-[10px] text-[var(--text-muted)]">
                          {item.shortcut}
                        </kbd>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>
      </div>

      {/* Centro: Selector de Modos */}
      <div className="flex items-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-page)] p-0.5">
        {WORKSPACE_MODES.map((mode) => {
          const isActive = workspaceMode === mode.id;
          return (
            <Tooltip key={mode.id} label={mode.description} shortcut={mode.shortcut}>
              <button
                type="button"
                data-testid={`mode-tab-${mode.id}`}
                onClick={() => onWorkspaceModeChange(mode.id)}
                className={`flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-[11px] font-medium transition-all ${
                  isActive
                    ? 'bg-[var(--bg-active-mode)] text-[var(--text-active-mode)] shadow-sm border border-[var(--accent)]/30'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                <span>{mode.label}</span>
              </button>
            </Tooltip>
          );
        })}
      </div>

      {/* Derecha */}
      <div className="flex items-center gap-1">
        <Tooltip label="Paleta de comandos" shortcut="Ctrl+K">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="hidden sm:flex items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-page)] px-2 py-1 text-[10px] font-mono text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] transition-colors mr-1"
          >
            <span>Ctrl +</span>
            <span>K</span>
          </button>
        </Tooltip>

        <div className="flex items-center gap-0.5">
          <Tooltip label="Deshacer" shortcut="Ctrl+Z">
            <button
              type="button"
              data-testid="btn-history-undo"
              onClick={onUndo}
              disabled={!canUndo}
              className="rounded-[4px] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
          <Tooltip label="Rehacer" shortcut="Ctrl+Shift+Z">
            <button
              type="button"
              data-testid="btn-history-redo"
              onClick={onRedo}
              disabled={!canRedo}
              className="rounded-[4px] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)] disabled:opacity-35 disabled:pointer-events-none transition-colors"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
        </div>

        <div className="h-4 w-px bg-[var(--border-hairline)] mx-0.5" />

        <Tooltip label="Vista previa interactiva">
          <button
            type="button"
            data-testid="btn-preview-toggle"
            onClick={onTogglePreview}
            className={`flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-[11px] font-medium border transition-colors ${
              previewMode
                ? 'border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent-soft)]'
                : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Vista previa</span>
          </button>
        </Tooltip>

        <Tooltip label="Comparar Antes / Después (A/B)">
          <button
            type="button"
            data-testid="btn-compare-toggle"
            onClick={onToggleCompare}
            className={`flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-[11px] font-medium border transition-colors ${
              compareMode
                ? 'border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent-soft)]'
                : 'border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Comparar A/B</span>
          </button>
        </Tooltip>

        <button
          type="button"
          data-testid="btn-export-trigger"
          onClick={onOpenExport}
          className="ml-1 flex items-center gap-1.5 rounded-[5px] bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-[var(--on-accent)] hover:opacity-90 transition-opacity"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Exportar</span>
        </button>

        <div className="h-4 w-px bg-[var(--border-hairline)] mx-1" />

        {/* Selector de color de acento */}
        <div className="relative">
          <Tooltip label="Color de acento del estudio">
            <button
              type="button"
              onClick={() => setAccentOpen((o) => !o)}
              className="rounded-[4px] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
            >
              <Palette className="h-3.5 w-3.5" />
            </button>
          </Tooltip>
          {accentOpen && (
            <div className="studio-animate-in absolute right-0 top-full mt-1 w-40 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-2 shadow-xl z-50">
              <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-[var(--text-subtle)]">
                Acento
              </div>
              <div className="flex items-center justify-between gap-1">
                {ACCENT_PRESETS.map((ac) => (
                  <button
                    key={ac.id}
                    type="button"
                    title={ac.label}
                    onClick={() => {
                      onAccentChange(ac.id);
                      setAccentOpen(false);
                    }}
                    style={{ backgroundColor: ac.dark }}
                    className={`h-5 w-5 rounded-full transition-transform hover:scale-110 ${
                      accentId === ac.id
                        ? 'ring-2 ring-white ring-offset-1 ring-offset-[#121316]'
                        : ''
                    }`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <Tooltip label={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}>
          <button
            type="button"
            data-testid="btn-theme-toggle"
            onClick={onToggleTheme}
            className="rounded-[4px] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)] transition-colors"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </Tooltip>

        <Tooltip label="Modo sin distracciones" shortcut="Tab">
          <button
            type="button"
            onClick={onToggleDistractionFree}
            className="rounded-[4px] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)] transition-colors"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </Tooltip>

        <div className="relative">
          <Tooltip label="Distribución del espacio">
            <button
              type="button"
              onClick={() => setPresetOpen((prev) => !prev)}
              className="flex items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              <LayoutTemplate className="h-3 w-3" />
              <ChevronDown className="h-3 w-3" />
            </button>
          </Tooltip>
          {presetOpen && (
            <div className="studio-animate-in absolute right-0 top-full mt-1 w-48 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-panel)] py-1 shadow-xl z-50">
              {(
                [
                  { id: 'completo', label: 'Estudio Completo' },
                  { id: 'lienzo', label: 'Enfoque Lienzo' },
                  { id: 'inspector', label: 'Modo Inspector Código' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onPresetChange(preset.id);
                    setPresetOpen(false);
                  }}
                  className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-[12px] hover:bg-[var(--accent-muted)] ${
                    workspacePreset === preset.id
                      ? 'text-[var(--accent-soft)] font-medium'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  <span>{preset.label}</span>
                  {workspacePreset === preset.id && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
