import { useMemo, useState } from 'react';
import {
  Bot,
  Check,
  ClipboardCopy,
  Code2,
  Columns2,
  FileJson,
  Image as ImageIcon,
  ImageDown,
  PenTool,
  type LucideIcon,
} from 'lucide-react';
import { assistantBrief, instructions } from '../core/changes';
import { isMarkup } from '../core/node';
import { serializeProject } from '../core/project';
import { scene } from '../core/geometry';
import {
  exportBrief,
  exportCode,
  exportComparison,
  exportOriginal,
  exportPng,
  exportSvg,
  originalOf,
} from '../services/exports';
import { copyText, download, fileName } from '../services/files';
import { withView } from '../state/views';
import { useDocument } from '../state/workspace';
import { Button, Segments } from '../ui/controls';
import { Modal } from '../ui/Modal';

const SCALES = [
  { id: '1', label: '1×' },
  { id: '2', label: '2×' },
  { id: '3', label: '3×' },
] as const;

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const doc = useDocument();
  const [scale, setScale] = useState<(typeof SCALES)[number]['id']>('1');
  const [markup, setMarkup] = useState(false);
  const [transparent, setTransparent] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const changes = useMemo(() => (doc ? instructions(doc) : ''), [doc]);
  if (!doc) return null;

  const original = originalOf(doc);
  const notes = [...scene(doc.nodes).values()].some(({ node }) => isMarkup(node));
  const options = { markup, transparent };
  const { artboardWidth: width, artboardHeight: height } = doc;
  const factor = Number(scale);

  /** Hace el archivo y lo descarga con el nombre del proyecto y este final. */
  async function make(
    id: string,
    ending: string,
    content: () => Promise<Blob | string | { ending: string; content: Blob }>
  ) {
    if (busy) return;
    setBusy(id);
    setMessage('');
    try {
      const made = await content();
      const file = typeof made === 'object' && 'content' in made ? made : { ending, content: made };
      download(file.content, fileName(doc!.name, file.ending));
      setMessage('Listo. El archivo está en tus descargas.');
    } catch (error) {
      console.error(error);
      setMessage('No se pudo exportar. Prueba con un tamaño más pequeño.');
    } finally {
      setBusy('');
    }
  }
  async function copy() {
    setMessage(
      (await copyText(assistantBrief(doc!)))
        ? 'Encargo copiado. Pégalo en Claude Code y adjunta las dos imágenes.'
        : 'No se pudo copiar. Usa «Guardar las instrucciones».'
    );
  }
  const card = { busy, disabled: !!busy };
  return (
    <Modal
      title="Exportar"
      description={`${doc.name} · ${width} × ${height} px`}
      size="medium"
      testId="export-dialog"
      onClose={onClose}
    >
      <div className="stack">
        <h3>Imagen</h3>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Segments
            label="Tamaño de la imagen"
            value={scale}
            options={SCALES}
            onChange={setScale}
          />
          <span className="hint">
            {width * factor} × {height * factor} px
          </span>
          {doc.background !== 'transparent' && (
            <label className="check">
              <input
                type="checkbox"
                checked={transparent}
                onChange={(e) => setTransparent(e.target.checked)}
              />
              Fondo transparente
            </label>
          )}
          {notes && (
            <label className="check">
              <input
                type="checkbox"
                checked={markup}
                onChange={(e) => setMarkup(e.target.checked)}
              />
              Incluir anotaciones y bocetos
            </label>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Card
            {...card}
            id="png"
            icon={ImageIcon}
            title="Imagen (.PNG)"
            text="Tal como se ve en el lienzo"
            onClick={() =>
              make('png', factor > 1 ? `@${scale}x.png` : '.png', () =>
                exportPng(doc, { ...options, scale: factor })
              )
            }
          />
          <Card
            {...card}
            id="svg"
            icon={PenTool}
            title="Vectorial (.SVG)"
            text="Se amplía sin perder nitidez"
            onClick={() => make('svg', '.svg', () => exportSvg(doc, options))}
          />
          {original && (
            <>
              <Card
                {...card}
                id="original"
                icon={ImageDown}
                title="Captura original (.PNG)"
                text="La imagen sin tocar"
                onClick={() => make('original', ' - original.png', () => exportOriginal(doc))}
              />
              <Card
                {...card}
                id="comparison"
                icon={Columns2}
                title="Antes y después (.PNG)"
                text="Las dos versiones en una imagen"
                onClick={() =>
                  make('comparison', ' - antes y después.png', () => exportComparison(doc, options))
                }
              />
            </>
          )}
        </div>

        <h3>Código y proyecto</h3>
        <div className="grid grid-cols-3 gap-2">
          <Card
            {...card}
            id="tsx"
            icon={Code2}
            title="React + Tailwind (.TSX)"
            text="Un componente"
            onClick={() => make('tsx', '.tsx', () => exportCode(doc, 'react-tailwind'))}
          />
          <Card
            {...card}
            id="html"
            icon={Code2}
            title="HTML + CSS"
            text="Una página web"
            onClick={() => make('html', '.html', () => exportCode(doc, 'html-css'))}
          />
          <Card
            {...card}
            id="json"
            icon={FileJson}
            title="Proyecto (.NODRA)"
            text="Para seguir editando"
            onClick={() =>
              make('json', '.nodra', () => Promise.resolve(serializeProject(withView(doc))))
            }
          />
        </div>

        <h3>Encargo para Claude Code</h3>
        {changes ? (
          <textarea
            readOnly
            rows={5}
            aria-label="Cambios respecto a la captura"
            className="textarea"
            value={changes}
          />
        ) : (
          <p className="hint">
            {original
              ? 'Todavía no has cambiado nada de la captura.'
              : 'Las notas que dejes en el lienzo aparecerán aquí como instrucciones.'}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            kind="primary"
            disabled={!!busy}
            data-testid="export-brief"
            title="Un ZIP con los cambios escritos y las imágenes de antes y después"
            onClick={() => make('brief', ' - encargo.zip', () => exportBrief(doc, options))}
          >
            <Bot className="size-3.5" />
            {busy === 'brief' ? 'Preparando…' : 'Descargar el encargo'}
          </Button>
          <Button disabled={!!busy} data-testid="export-copy" onClick={() => void copy()}>
            <ClipboardCopy className="size-3.5" />
            Copiar el texto
          </Button>
          <Button
            kind="quiet"
            disabled={!changes || !!busy}
            data-testid="export-notes"
            onClick={() => make('notes', ' - cambios.txt', () => Promise.resolve(changes))}
          >
            Guardar las instrucciones
          </Button>
        </div>
        <p role="status" className="export-status">
          {message && <Check className="size-3.5" />}
          {message}
        </p>
      </div>
    </Modal>
  );
}

function Card({
  id,
  icon: Icon,
  title,
  text,
  busy,
  disabled,
  onClick,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  text: string;
  busy: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="export-card"
      data-testid={'export-' + id}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon className="size-4 text-soft" />
      <span>{busy === id ? 'Preparando…' : title}</span>
      <small>{text}</small>
    </button>
  );
}
