import { Component, type ReactNode } from 'react';
import { serializeProject } from '../core/project';
import { download, fileName } from '../services/files';
import { logError } from '../services/host';
import { canvas } from '../state/canvas';
import { ui } from '../state/ui';
import { activeDocument, showHome, undo } from '../state/workspace';
import { Button } from '../ui/controls';

/**
 * Última red: si algo falla al dibujar, en lugar de una ventana en blanco se
 * ofrece deshacer, guardar una copia o volver a Inicio.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    logError(error);
  }
  private retry = (change?: () => void) => {
    canvas.set({ editing: null, gesture: null });
    ui.set({ dialog: null, menu: null, preview: false, compare: false, tool: 'select' });
    change?.();
    this.setState({ error: null });
  };
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const doc = activeDocument();
    return (
      <div role="alert" className="crash">
        <h1>Algo ha fallado al dibujar la ventana</h1>
        <p>Tu trabajo sigue aquí. Prueba a deshacer el último cambio.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button kind="primary" onClick={() => this.retry(undo)}>
            Deshacer y continuar
          </Button>
          <Button onClick={() => this.retry()}>Volver a intentar</Button>
          <Button onClick={() => this.retry(showHome)}>Ir a Inicio</Button>
          {doc && (
            <Button
              onClick={() =>
                download(
                  serializeProject(doc),
                  fileName(doc.name, ' (copia).nodra'),
                  'application/json'
                )
              }
            >
              Descargar una copia
            </Button>
          )}
        </div>
        <details>
          <summary>Detalle técnico</summary>
          <pre>{error.stack ?? error.message}</pre>
        </details>
      </div>
    );
  }
}
