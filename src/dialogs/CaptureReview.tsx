import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Check, Minus, Plus, SquareDashedMousePointer, Trash2 } from 'lucide-react';
import type { CapturedScreenshot } from '../types/editor';
import { analyze, reconstruct } from '../services/capture';
import {
  area,
  containsRegion,
  crosses,
  labels,
  outline,
  textIn,
  type ReadLine,
  type Region,
  type RegionKind,
} from '../services/detection';
import { closeDialog, toast, ui } from '../state/ui';
import { addCapture, openDocument } from '../state/workspace';
import { Button, IconButton } from '../ui/controls';
import { NumberField, SelectField } from '../ui/fields';
import { Modal } from '../ui/Modal';

const KINDS = Object.entries(labels).map(([id, label]) => ({ id: id as RegionKind, label }));
const SHAPE = ['x', 'y', 'width', 'height', 'kind'] as const;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

/** Regiones que se cruzan sin que una contenga a la otra: no se sabe de quién es cada píxel. */
function conflictsOf(regions: Region[]) {
  const found = new Set<number>();
  regions.forEach((a, i) => {
    for (const b of regions.slice(i + 1))
      if (crosses(a, b)) {
        found.add(a.id);
        found.add(b.id);
      }
  });
  return found;
}

export function CaptureReview({
  capture,
  staged,
}: {
  capture: CapturedScreenshot;
  /** La captura todavía no está en el proyecto: se añade aunque no se separe. */
  staged: boolean;
}) {
  const [img, setImg] = useState<HTMLImageElement>();
  const [regions, setRegions] = useState<Region[]>([]);
  const [lines, setLines] = useState<ReadLine[]>([]);
  const [active, setActive] = useState(0);
  const [drawing, setDrawing] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fit, setFit] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const port = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: 'move' | 'resize' | 'draw'; x: number; y: number; region: Region }>(
    null
  );
  const width = img?.naturalWidth ?? capture.naturalWidth;
  const height = img?.naturalHeight ?? capture.naturalHeight;
  const scale = fit * zoom;
  const included = useMemo(() => regions.filter((r) => r.enabled), [regions]);
  const conflicts = useMemo(() => conflictsOf(included), [included]);
  const rows = useMemo(() => outline(regions), [regions]);
  const current = regions.find((r) => r.id === active);
  const read = current && !current.transcription ? current.recognized : undefined;

  useEffect(() => {
    const control = new AbortController();
    analyze(capture, control.signal).then(
      (result) => {
        if (control.signal.aborted) return;
        setImg(result.img);
        setLines(result.lines);
        setRegions(result.regions);
        setDrawing(!result.regions.length);
      },
      () => {
        if (!control.signal.aborted)
          setError('No se pudo analizar la captura. Prueba con una imagen PNG más pequeña.');
      }
    );
    return () => control.abort();
  }, [capture]);
  useEffect(() => {
    const element = port.current!;
    const observer = new ResizeObserver(() =>
      setFit(
        Math.max(
          0.01,
          Math.min((element.clientWidth - 48) / width, (element.clientHeight - 48) / height, 1)
        )
      )
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [width, height]);
  useEffect(() => {
    list.current
      ?.querySelector(`[data-testid="region-row-${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function close() {
    if (busy) return;
    closeDialog();
    if (staged) addCapture(capture);
  }
  const patch = (changes: Partial<Region>, id = active) =>
    setRegions((all) =>
      all.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...changes };
        // Con otros límites u otro tipo, lo que se lee dentro también cambia.
        const moved = SHAPE.some((key) => next[key] !== r[key]);
        return moved ? { ...next, recognized: textIn(next, lines, all) } : next;
      })
    );

  function point(e: PointerEvent) {
    const rect = stage.current!.getBoundingClientRect();
    return {
      x: clamp((e.clientX - rect.x) / scale, 0, width),
      y: clamp((e.clientY - rect.y) / scale, 0, height),
    };
  }
  function begin(e: PointerEvent, region?: Region, resize = false) {
    if (e.button !== 0 || busy) return;
    e.stopPropagation();
    const p = point(e);
    if (drawing) {
      region = {
        id: Math.max(-1, ...regions.map((r) => r.id)) + 1,
        x: Math.min(p.x, width - 1),
        y: Math.min(p.y, height - 1),
        width: 1,
        height: 1,
        kind: 'image',
        transcription: '',
        enabled: true,
      };
      setRegions([...regions, region]);
    }
    if (!region) return;
    stage.current!.setPointerCapture(e.pointerId);
    setActive(region.id);
    drag.current = { mode: drawing ? 'draw' : resize ? 'resize' : 'move', ...p, region };
  }
  function move(e: PointerEvent) {
    const now = drag.current;
    if (!now) return;
    const { region: r, mode } = now;
    const p = point(e);
    const [dx, dy] = [p.x - now.x, p.y - now.y];
    if (mode === 'draw')
      patch(
        {
          x: Math.min(now.x, p.x, width - 1),
          y: Math.min(now.y, p.y, height - 1),
          width: Math.max(1, Math.abs(dx)),
          height: Math.max(1, Math.abs(dy)),
        },
        r.id
      );
    else if (mode === 'resize')
      patch(
        {
          width: clamp(r.width + dx, 1, width - r.x),
          height: clamp(r.height + dy, 1, height - r.y),
        },
        r.id
      );
    else
      patch(
        { x: clamp(r.x + dx, 0, width - r.width), y: clamp(r.y + dy, 0, height - r.height) },
        r.id
      );
  }
  function end() {
    if (drag.current?.mode === 'draw') {
      setDrawing(false);
      setRegions((all) => all.filter((r) => r.width >= 2 && r.height >= 2));
    }
    drag.current = null;
  }
  async function create() {
    if (!img || busy || conflicts.size) return;
    setBusy(true);
    setError('');
    try {
      openDocument(await reconstruct(capture, img, regions));
      ui.set({
        dialog: null,
        tool: 'select',
        mode: 'captura',
        leftTab: 'capas',
        inspectorTab: 'diseno',
        compare: false,
        preview: false,
      });
      toast('Captura separada en capas. Compara con el original desde «Comparar antes y después».');
    } catch {
      setError(
        'No se pudieron crear las capas. Reduce el tamaño de la imagen o el número de regiones.'
      );
      setBusy(false);
    }
  }
  function remove() {
    const next = regions.filter((r) => r !== current);
    setRegions(next);
    setActive(next[0]?.id ?? 0);
  }

  return (
    <Modal
      title="Revisar captura"
      description={`${capture.name} · ${width} × ${height} px`}
      size="full"
      testId="capture-review"
      onClose={close}
    >
      <div className="review">
        <div className="review-stage">
          <div className="review-tools">
            <Button
              disabled={!img}
              data-testid="draw-region"
              aria-pressed={drawing}
              onClick={() => setDrawing(!drawing)}
            >
              <SquareDashedMousePointer className="size-3.5" />
              Dibujar región
            </Button>
            <span className="flex-1" />
            <IconButton
              icon={Minus}
              label="Alejar"
              onClick={() => setZoom(Math.max(1, zoom / 1.5))}
            />
            <button type="button" title="Encajar" onClick={() => setZoom(1)}>
              {Math.round(scale * 100)}%
            </button>
            <IconButton
              icon={Plus}
              label="Acercar"
              onClick={() => setZoom(Math.min(16, zoom * 1.5))}
            />
          </div>
          <div ref={port} className="review-port">
            {!img ? (
              <p>{error || 'Midiendo superficies y líneas de texto…'}</p>
            ) : (
              <div
                ref={stage}
                data-testid="capture-stage"
                data-drawing={drawing || undefined}
                className="review-image"
                style={{ width: width * scale, height: height * scale }}
                onPointerDown={(e) => begin(e)}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
              >
                <img src={capture.dataUrl} alt="Captura original" draggable={false} />
                {regions
                  .filter((r) => r.enabled || r.id === active)
                  .sort((a, b) => area(b) - area(a))
                  .map((r) => (
                    <div
                      key={r.id}
                      data-testid={'region-' + r.id}
                      data-kind={r.kind}
                      data-active={r.id === active || undefined}
                      data-conflict={conflicts.has(r.id) || undefined}
                      data-disabled={!r.enabled || undefined}
                      className="review-region"
                      style={{
                        left: r.x * scale,
                        top: r.y * scale,
                        width: r.width * scale,
                        height: r.height * scale,
                        // La elegida se pone delante, salvo que tape lo que tiene dentro.
                        zIndex: r.floating
                          ? 2
                          : r.id === active && !regions.some((o) => containsRegion(r, o))
                            ? 1
                            : 'auto',
                      }}
                      onPointerDown={(e) => begin(e, r)}
                    >
                      {r.id === active && <i onPointerDown={(e) => begin(e, r, true)} />}
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>

        <aside className="review-side">
          <div className="flex items-center justify-between p-3">
            <b>
              Regiones · {included.length}/{regions.length}
            </b>
            <Button
              kind="quiet"
              onClick={() => setRegions(regions.map((r) => ({ ...r, enabled: !included.length })))}
            >
              {included.length ? 'Desmarcar todas' : 'Marcar todas'}
            </Button>
          </div>
          <div ref={list} className="review-list">
            {img && !regions.length && (
              <p className="hint p-2">No hay regiones. Arrastra en la captura para definir una.</p>
            )}
            {rows.map(({ region: r, index, depth }) => (
              <div
                key={r.id}
                data-active={r.id === active || undefined}
                data-conflict={conflicts.has(r.id) || undefined}
                style={{ marginLeft: depth * 14 }}
              >
                <input
                  type="checkbox"
                  aria-label={'Incluir región ' + (index + 1)}
                  checked={r.enabled}
                  onChange={(e) => patch({ enabled: e.target.checked }, r.id)}
                />
                <button
                  type="button"
                  data-testid={'region-row-' + r.id}
                  onClick={() => {
                    setActive(r.id);
                    setDrawing(false);
                  }}
                >
                  <span className="truncate">
                    {r.transcription || r.recognized || `${labels[r.kind]} ${index + 1}`}
                  </span>
                  <small>
                    {r.width} × {r.height}
                  </small>
                </button>
              </div>
            ))}
          </div>
          {current && (
            <div className="review-current">
              <div className="flex items-center gap-1.5">
                <SelectField
                  label="Tipo de región"
                  value={current.kind}
                  options={KINDS}
                  onChange={(kind) => patch({ kind })}
                />
                <IconButton
                  icon={Trash2}
                  label="Eliminar región"
                  className="boxed"
                  onClick={remove}
                />
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['x', 'X', 0, width - current.width],
                    ['y', 'Y', 0, height - current.height],
                    ['width', 'Ancho', 1, width - current.x],
                    ['height', 'Alto', 1, height - current.y],
                  ] as const
                ).map(([key, label, min, max]) => (
                  <NumberField
                    key={key}
                    label={label}
                    testId={'region-' + key}
                    min={min}
                    max={max}
                    value={current[key]}
                    onChange={(value) => patch({ [key]: Math.round(value) })}
                  />
                ))}
              </div>
              {current.kind !== 'image' && current.kind !== 'frame' && (
                <label className="field">
                  <span className="field-label">Texto</span>
                  <input
                    data-testid="region-text"
                    className="flex-1 text-left"
                    spellCheck={false}
                    value={current.transcription}
                    placeholder="Conservar los píxeles"
                    onChange={(e) => patch({ transcription: e.target.value })}
                  />
                </label>
              )}
              {read && (
                <Button
                  className="w-full"
                  title="Cambia las letras de la captura por texto de verdad"
                  data-testid="region-use-text"
                  onClick={() => patch({ transcription: read })}
                >
                  <span className="truncate">Usar lo leído: {read}</span>
                </Button>
              )}
              <p className="hint">{HELP[current.kind] ?? HELP.text}</p>
            </div>
          )}
        </aside>
      </div>
      <footer>
        <span role="status" className="hint flex-1">
          {error ||
            (conflicts.size
              ? 'Las regiones en rojo se cruzan. Ajusta sus límites o usa Ficha para que una contenga a las demás.'
              : 'Se abrirá en otra pestaña. La captura original se conserva para comparar.')}
        </span>
        <Button disabled={busy} onClick={close}>
          Cancelar
        </Button>
        <Button
          kind="primary"
          data-testid="create-layers"
          disabled={!img || busy || conflicts.size > 0}
          onClick={() => void create()}
        >
          <Check className="size-3.5" />
          {busy ? 'Creando capas…' : included.length ? 'Crear capas' : 'Abrir como fondo'}
        </Button>
      </footer>
    </Modal>
  );
}

const HELP: Partial<Record<RegionKind, string>> & { text: string } = {
  frame: 'La ficha agrupa lo que tiene dentro: al moverla en el lienzo se mueve todo junto.',
  image: 'El recorte conserva la imagen exacta. Úsalo para fotos y degradados.',
  text: 'Si dejas el texto vacío se conservan las letras de la captura. Si lo escribes, será editable.',
};
