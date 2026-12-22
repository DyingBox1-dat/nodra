import { useEffect } from 'react';
import { PanelsTopLeft, X } from 'lucide-react';
import { Canvas } from '../canvas/Canvas';
import { Dialogs } from '../dialogs/Dialogs';
import { Inspector } from '../panels/Inspector';
import { LeftPanel } from '../panels/LeftPanel';
import { useCanvas } from '../state/canvas';
import { shallow } from '../state/store';
import { toggle, useUi } from '../state/ui';
import { activeDocument, isDirty, setFailure, useWorkspace } from '../state/workspace';
import { Button, IconButton } from '../ui/controls';
import { WebWorkspace } from '../web/WebWorkspace';
import { ContextMenu } from './ContextMenu';
import { Home } from './Home';
import { StatusBar } from './StatusBar';
import { Tabs } from './Tabs';
import { Toast } from './Toast';
import { Toolbar } from './Toolbar';
import { TopBar } from './TopBar';

export function App() {
  const { ready, home, name, everything, active } = useWorkspace((s) => {
    const doc = activeDocument(s);
    const state = (dirty: boolean) =>
      s.saving ? 'saving' : s.failure ? 'error' : dirty ? 'dirty' : 'saved';
    return {
      ready: s.ready,
      home: s.home || !doc,
      name: doc?.name ?? '',
      // Las pruebas esperan a este estado para saber que todo está guardado.
      everything: state(s.documents.some((d) => isDirty(d, s))),
      active: state(!!doc && isDirty(doc, s)),
    };
  }, shallow);
  const { focus, web } = useUi((s) => ({ focus: s.focus, web: s.mode === 'proyecto' }), shallow);
  useEffect(() => {
    document.title = home || web || !name ? 'NODRA' : `${name} — NODRA`;
  }, [home, web, name]);
  if (!ready) return <div className="app" />;
  return (
    <div
      className="app"
      data-save-state={everything}
      data-active-state={active}
      data-web={web || undefined}
    >
      <TopBar />
      <Tabs />
      <Failure />
      {web ? (
        <WebWorkspace />
      ) : home ? (
        <Home />
      ) : (
        <div className="workspace">
          {!focus && <Toolbar />}
          {!focus && <LeftPanel />}
          <Canvas />
          {focus ? (
            <Button className="leave-focus" title="Tabulador" onClick={() => toggle('focus')}>
              <PanelsTopLeft className="size-3.5" />
              Mostrar los paneles
            </Button>
          ) : (
            <Inspector />
          )}
        </div>
      )}
      {!home && !web && !focus && <StatusBar />}
      <ContextMenu />
      <Dialogs />
      <Dropping />
      <Toast />
    </div>
  );
}

/** Un problema al guardar se queda a la vista hasta que se resuelve o se cierra. */
function Failure() {
  const text = useWorkspace((s) => s.failure);
  if (!text) return null;
  return (
    <div role="alert" className="failure">
      <span>{text}</span>
      <IconButton icon={X} label="Cerrar el aviso" onClick={() => setFailure('')} />
    </div>
  );
}

function Dropping() {
  const shown = useCanvas((s) => s.dropping);
  return shown ? <div className="dropping">Suelta la imagen o el proyecto para abrirlo</div> : null;
}
