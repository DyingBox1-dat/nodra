import { ArrowRight, Pipette, Scissors, Copy, X } from 'lucide-react';
import type { Repair } from '../services/extract';
import { canvas, useCanvas } from '../state/canvas';
import { applyMatch, matches, refineMatch, sampleColor, match, useMatch } from '../state/match';
import { paint, setBrushSize, setFront, usePaint } from '../state/paint';
import { shallow } from '../state/store';
import { openDialog, setTool, useUi } from '../state/ui';
import { useNodes } from '../state/workspace';
import { reviewSelection } from '../app/incoming';
import { Button, IconButton } from '../ui/controls';
import { extractRegion } from './gestures';

/** Ajustes de la herramienta en uso, en la esquina del lienzo. */
export function ContextBar() {
  const { tool, mode } = useUi(
    (s) => ({ tool: s.preview || s.compare ? null : s.tool, mode: s.mode }),
    shallow
  );
  const content =
    tool === 'extract' ? (
      <ExtractBar />
    ) : tool === 'brush' ? (
      <BrushBar />
    ) : tool === 'matchColor' ? (
      <MatchBar />
    ) : tool === 'select' && mode === 'captura' ? (
      <>
        <span>Pega una captura con Ctrl+V</span>
        <Button onClick={() => openDialog({ type: 'capture' })}>Importar</Button>
        <Button kind="primary" onClick={reviewSelection}>
          Detectar regiones
        </Button>
      </>
    ) : null;
  return (
    content && (
      <div data-ui role="group" aria-label="Ajustes de la herramienta" className="context-bar">
        {content}
      </div>
    )
  );
}

function PaintColor({ label }: { label: string }) {
  const color = usePaint((s) => s.front.hex);
  const picking = usePaint((s) => s.picking);
  return (
    <>
      <input
        type="color"
        aria-label={label}
        className="color-input"
        value={color}
        onChange={(e) => setFront(e.target.value)}
      />
      <Button
        aria-pressed={picking}
        onClick={() => {
          paint.set({ picking: !picking });
          canvas.set({ notice: '' });
        }}
      >
        <Pipette className="size-3.5" />
        {picking ? 'Haz clic en el color' : 'Cuentagotas'}
      </Button>
    </>
  );
}
function Notice() {
  const text = useCanvas((s) => s.notice);
  return (
    <>
      <span role="status">{text}</span>
      <Button onClick={() => setTool('select')}>Listo</Button>
    </>
  );
}

function ExtractBar() {
  const { ellipse, repair, region } = useCanvas(
    ({ ellipse, repair, region }) => ({ ellipse, repair, region }),
    shallow
  );
  return (
    <>
      <select
        aria-label="Forma de recorte"
        className="select"
        value={ellipse ? 'ellipse' : 'rect'}
        onChange={(e) => canvas.set({ ellipse: e.target.value === 'ellipse' })}
      >
        <option value="rect">Rectángulo</option>
        <option value="ellipse">Elipse</option>
      </select>
      <select
        aria-label="Reparar fondo"
        className="select"
        value={repair}
        onChange={(e) => canvas.set({ repair: e.target.value as Repair })}
      >
        <option value="auto">Fondo automático</option>
        <option value="color">Capa de color</option>
        <option value="transparent">Transparente</option>
        <option value="brush">Reparar con pincel</option>
      </select>
      {(repair === 'color' || repair === 'brush') && <PaintColor label="Color de reparación" />}
      {region ? (
        <>
          <span className="tabular-nums">
            {region.width} × {region.height}
          </span>
          <Button title="Copiar a una capa (Ctrl+J)" onClick={() => void extractRegion(true)}>
            <Copy className="size-3.5" />
            Copiar
          </Button>
          <Button
            kind="primary"
            title="Cortar a una capa (Ctrl+Mayús+J)"
            onClick={() => void extractRegion(false)}
          >
            <Scissors className="size-3.5" />
            Cortar
          </Button>
        </>
      ) : (
        <span>Arrastra sobre la imagen</span>
      )}
      <Notice />
    </>
  );
}

function BrushBar() {
  const { size, inDesign } = usePaint(({ size, inDesign }) => ({ size, inDesign }), shallow);
  return (
    <>
      <label>
        <input
          type="checkbox"
          checked={inDesign}
          onChange={(e) => paint.set({ inDesign: e.target.checked })}
        />
        Incluir en diseño
      </label>
      <input
        type="range"
        aria-label="Grosor del pincel"
        title="También con Alt + botón derecho y arrastrar"
        min="1"
        max="512"
        value={size}
        onChange={(e) => setBrushSize(+e.target.value)}
      />
      <span className="w-12 tabular-nums">{size} px</span>
      <PaintColor label="Color del pincel" />
      <Notice />
    </>
  );
}

function MatchBar() {
  const state = useMatch((s) => s);
  const nodes = useNodes();
  const { tolerance, sameType, replacement } = state;
  const found = matches(state, nodes).length;
  const valid = /^#[0-9a-f]{6}$/i.test(replacement);
  const original = sampleColor();
  const close = () => setTool('select');
  if (!found)
    return (
      <>
        <span>Haz clic en una capa con relleno liso</span>
        <Button onClick={close}>Listo</Button>
      </>
    );
  return (
    <>
      <span aria-live="polite" data-testid="match-count">
        {found} {found === 1 ? 'capa' : 'capas'}
      </span>
      <label>
        <input
          type="checkbox"
          checked={sameType}
          onChange={(e) => refineMatch({ sameType: e.target.checked })}
        />
        Mismo tipo
      </label>
      <label title="Diferencia máxima entre colores. Usa 0 para un color exacto.">
        Tolerancia
        <input
          type="range"
          aria-label="Tolerancia"
          min="0"
          max="40"
          value={tolerance}
          onChange={(e) => refineMatch({ tolerance: +e.target.value })}
        />
        <span className="w-4 tabular-nums">{tolerance}</span>
      </label>
      <span className="swatch" title={original} style={{ background: original }} />
      <ArrowRight className="size-3.5" />
      <input
        type="color"
        aria-label="Nuevo color"
        className="color-input"
        value={valid ? replacement : original}
        onChange={(e) => match.set({ replacement: e.target.value.toUpperCase() })}
      />
      <input
        aria-label="Color hexadecimal"
        maxLength={7}
        aria-invalid={!valid}
        className="text-input w-18 font-mono"
        value={replacement}
        onChange={(e) => match.set({ replacement: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && valid) applyMatch();
          if (e.key === 'Escape') close();
        }}
      />
      <Button kind="primary" disabled={!valid} onClick={applyMatch}>
        Aplicar
      </Button>
      <IconButton icon={X} label="Cerrar selección por color" onClick={close} />
    </>
  );
}
