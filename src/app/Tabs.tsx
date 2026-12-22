import { Globe, Home, Plus, X } from 'lucide-react';
import { closeTab } from '../state/session';
import { shallow } from '../state/store';
import { leaveWeb, openDialog, setMode, useUi } from '../state/ui';
import { disconnect, unsavedFiles, useWeb } from '../state/web';
import { activate, isDirty, showHome, useWorkspace } from '../state/workspace';
import { IconButton } from '../ui/controls';

/** Proyectos abiertos. El punto indica cambios sin guardar. */
export function Tabs() {
  const { documents, home, activeId } = useWorkspace(
    ({ documents, home, activeId, saved }) => ({ documents, home, activeId, saved }),
    shallow
  );
  const inWeb = useUi((s) => s.mode === 'proyecto');
  const site = useWeb(
    (s) => ({
      open: s.open,
      name: s.folder?.name || s.title || s.url,
      dirty: s.open && unsavedFiles(s).length > 0,
    }),
    shallow
  );
  return (
    <div data-region className="document-tabs">
      <IconButton
        icon={Home}
        label="Pantalla de inicio y proyectos recientes"
        active={home && !inWeb}
        onClick={() => {
          leaveWeb();
          showHome();
        }}
      />
      <div role="tablist" aria-label="Proyectos abiertos">
        {documents.map((doc) => {
          const active = !home && !inWeb && doc.id === activeId;
          return (
            <div
              key={doc.id}
              className="document-tab"
              data-active={active || undefined}
              // Clic con la rueda, como en los navegadores.
              onAuxClick={(e) => e.button === 1 && void closeTab(doc.id)}
              onMouseDown={(e) => e.button === 1 && e.preventDefault()}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                title={doc.name}
                onClick={() => {
                  leaveWeb();
                  activate(doc.id);
                }}
              >
                {isDirty(doc) && <i title="Cambios sin guardar" />}
                <span>{doc.name}</span>
              </button>
              <button
                type="button"
                title="Cerrar pestaña"
                aria-label={'Cerrar ' + doc.name}
                onClick={() => void closeTab(doc.id)}
              >
                <X className="size-3" />
              </button>
            </div>
          );
        })}
        {site.open && (
          <div className="document-tab" data-active={inWeb || undefined}>
            <button
              type="button"
              role="tab"
              aria-selected={inWeb}
              title={site.name}
              onClick={() => setMode('proyecto')}
            >
              <Globe className="size-3" />
              {site.dirty && <i title="Cambios sin guardar" />}
              <span>{site.name}</span>
            </button>
            <button
              type="button"
              title="Cerrar la web"
              aria-label={'Cerrar ' + site.name}
              onClick={() => void disconnect()}
            >
              <X className="size-3" />
            </button>
          </div>
        )}
      </div>
      <IconButton
        icon={Plus}
        label="Nuevo proyecto"
        shortcut="Ctrl+N"
        onClick={() => openDialog({ type: 'new' })}
      />
    </div>
  );
}
