import { useRef, useState } from 'react';
import { Columns2, Download, Eye, Menu, Moon, Redo2, Save, Search, Sun, Undo2 } from 'lucide-react';
import nodraIcon from '../assets/nodra.svg?inline';
import { ACCENT_PRESETS, MODES } from '../tokens/designTokens';
import { shallow } from '../state/store';
import { openDialog, setMode, toggleTheme, ui, useUi } from '../state/ui';
import { saveStyles, unsavedFiles, useWeb } from '../state/web';
import { activeDocument, renameProject, useWorkspace } from '../state/workspace';
import { Button, IconButton } from '../ui/controls';
import { MenuList, type MenuItem } from '../ui/menu';
import { available, COMMANDS, run, toggleCompare, togglePreview, type Section } from './commands';

const SECTIONS: Section[] = ['Archivo', 'Edición', 'Vista', 'Herramientas', 'Ayuda'];
/** Comandos que abren una familia nueva dentro de su menú. */
const DIVIDERS = new Set([
  'save',
  'import',
  'home',
  'copy',
  'select-all',
  'group',
  'grid',
  'preview',
  'theme',
  'mode-captura',
]);

function itemsOf(section: Section): MenuItem[] {
  return COMMANDS.filter((c) => c.section === section && !c.paletteOnly).map((command) => ({
    label: command.label,
    keys: command.keys,
    checked: command.checked?.(),
    disabled: !available(command),
    divider: DIVIDERS.has(command.id),
    run: command.run,
  }));
}

export function TopBar() {
  const { theme, mode, preview, compare } = useUi(
    ({ theme, mode, preview, compare }) => ({ theme, mode, preview, compare }),
    shallow
  );
  const inWeb = mode === 'proyecto';
  const project = useWorkspace((s) => {
    const history = s.history[s.activeId];
    return {
      open: !s.home && !!activeDocument(s),
      canUndo: !!history?.past.length,
      canRedo: !!history?.future.length,
    };
  }, shallow);
  const site = useWeb(
    (s) => ({ open: s.open, canUndo: !!s.past.length, canRedo: !!s.future.length }),
    shallow
  );
  const { canUndo, canRedo } = inWeb ? site : project;
  const open = project.open && !inWeb;
  return (
    <header data-region aria-label="Barra principal" className="topbar">
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <img src={nodraIcon} alt="NODRA" className="size-6 shrink-0" draggable={false} />
        <Menus />
        {open && <ProjectName />}
      </div>
      {(open || inWeb) && (
        <div role="tablist" aria-label="Modo de trabajo" className="tabs tabs-boxed">
          {MODES.map(({ id, label, keys, title }) => (
            <button
              key={id}
              type="button"
              role="tab"
              title={`${title} (${keys})`}
              aria-selected={mode === id}
              data-testid={'mode-tab-' + id}
              onClick={() => setMode(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-1 items-center justify-end gap-1">
        {(open || (inWeb && site.open)) && (
          <>
            <IconButton
              icon={Undo2}
              label="Deshacer"
              shortcut="Ctrl+Z"
              data-testid="btn-history-undo"
              disabled={!canUndo || preview}
              onClick={() => run('undo')}
            />
            <IconButton
              icon={Redo2}
              label="Rehacer"
              shortcut="Ctrl+Mayús+Z"
              data-testid="btn-history-redo"
              disabled={!canRedo || preview}
              onClick={() => run('redo')}
            />
            <span className="separator" />
          </>
        )}
        {open && (
          <>
            <IconButton
              icon={Eye}
              label="Vista previa interactiva"
              shortcut="Ctrl+P"
              data-testid="btn-preview-toggle"
              active={preview}
              onClick={togglePreview}
            />
            <IconButton
              icon={Columns2}
              label="Comparar antes y después"
              data-testid="btn-compare-toggle"
              active={compare}
              onClick={toggleCompare}
            />
          </>
        )}
        <IconButton
          icon={Search}
          label="Buscar un comando"
          shortcut="Ctrl+K"
          onClick={() => openDialog({ type: 'palette' })}
        />
        <Theme />
        <IconButton
          icon={theme === 'dark' ? Sun : Moon}
          label={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
          data-testid="btn-theme-toggle"
          onClick={toggleTheme}
        />
        {open && (
          <Button
            kind="primary"
            className="ml-1"
            data-testid="btn-export-trigger"
            onClick={() => openDialog({ type: 'export' })}
          >
            <Download className="size-3.5" />
            Exportar
          </Button>
        )}
        {inWeb && site.open && <SaveStyles />}
      </div>
    </header>
  );
}

function SaveStyles() {
  const pending = useWeb((s) => unsavedFiles(s).length);
  return (
    <Button
      kind="primary"
      className="ml-1"
      title="Guardar los cambios en los archivos (Ctrl+S)"
      disabled={!pending}
      onClick={() => void saveStyles()}
    >
      <Save className="size-3.5" />
      Guardar
    </Button>
  );
}

/** Menús de siempre. En ventanas estrechas se juntan en un solo botón. */
function Menus() {
  const [open, setOpen] = useState<string | null>(null);
  const nav = useRef<HTMLElement>(null);
  const close = () => setOpen(null);
  const move = (step: number) =>
    setOpen((now) => {
      const next = SECTIONS.indexOf(now as Section) + step;
      return SECTIONS[(next + SECTIONS.length) % SECTIONS.length];
    });
  return (
    <nav ref={nav} aria-label="Menú principal" className="menus">
      {['Menú', ...SECTIONS].map((name) => (
        <div key={name} className="relative" data-compact={name === 'Menú' || undefined}>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={open === name}
            onClick={() => setOpen(open === name ? null : name)}
            onPointerEnter={() => open && open !== 'Menú' && setOpen(name)}
          >
            {name === 'Menú' && <Menu className="size-3.5" />}
            {name}
          </button>
          {open === name && (
            <MenuList
              key={name}
              label={name}
              onClose={close}
              onMove={name === 'Menú' ? undefined : move}
              items={
                name === 'Menú'
                  ? SECTIONS.flatMap((section) =>
                      itemsOf(section).map((item, i) => ({
                        ...item,
                        heading: i ? undefined : section,
                      }))
                    )
                  : itemsOf(name as Section)
              }
            />
          )}
        </div>
      ))}
    </nav>
  );
}

function ProjectName() {
  const name = useWorkspace((s) => activeDocument(s)?.name ?? '');
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <>
      <span className="separator" />
      <input
        data-testid="topbar-project-name-input"
        aria-label="Nombre del proyecto"
        spellCheck={false}
        className="project-name"
        value={draft ?? name}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => {
          const next = e.currentTarget.value.trim();
          if (draft !== null && next) renameProject(next);
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.value = '';
          if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </>
  );
}

function Theme() {
  const [open, setOpen] = useState(false);
  const accentId = useUi((s) => s.accentId);
  const accent = ACCENT_PRESETS.find((a) => a.id === accentId) ?? ACCENT_PRESETS[0];
  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Color de la interfaz"
        title="Color de la interfaz"
        aria-haspopup="menu"
        aria-expanded={open}
        className="icon-button"
        onClick={() => setOpen(!open)}
      >
        <span className="size-3 rounded-full" style={{ background: accent.dark }} />
      </button>
      {open && (
        <MenuList
          label="Color de la interfaz"
          align="right"
          onClose={() => setOpen(false)}
          items={ACCENT_PRESETS.map(({ id, label, dark }) => ({
            label,
            color: dark,
            checked: id === accentId,
            run: () => ui.set({ accentId: id }),
          }))}
        />
      )}
    </div>
  );
}
