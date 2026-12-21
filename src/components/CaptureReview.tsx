import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Check, Minus, Plus, Scan, SquareDashedMousePointer, Trash2, X } from 'lucide-react';
import type { CapturedScreenshot, ProjectDocument } from '../types/editor';
import { analyze, reconstruct } from '../services/capture';
import {
  area,
  containsRegion,
  floatsAbove,
  parentRegion,
  labels,
  overlap,
  type Region,
  type RegionKind,
} from '../services/detection';

type Props = {
  capture: CapturedScreenshot;
  onClose: () => void;
  onCreate: (project: ProjectDocument) => void;
};
type Handle = 'move' | 'resize' | 'draw';
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));
const btn =
  'inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs border border-[var(--border-hairline)] hover:border-[var(--accent)] disabled:opacity-40';
const field =
  'w-full min-w-0 rounded border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 py-1.5 text-xs focus:outline-[var(--accent)]';
export function CaptureReview({ capture, onClose, onCreate }: Props) {
  const [img, setImg] = useState<HTMLImageElement>();
  const [regions, setRegions] = useState<Region[]>([]);
  const [active, setActive] = useState(0);
  const [drawing, setDrawing] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fit, setFit] = useState(1);
  const main = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{
    mode: Handle;
    x: number;
    y: number;
    region: Region;
  } | null>(null);
  const current = regions.find((r) => r.id === active);
  const width = img?.naturalWidth ?? capture.naturalWidth,
    height = img?.naturalHeight ?? capture.naturalHeight;
  const scale = fit * zoom;
  const included = regions.filter((r) => r.enabled);
  const conflicts = new Set<number>();
  for (let i = 0; i < included.length; i++)
    for (let j = i + 1; j < included.length; j++)
      if (
        overlap(included[i], included[j]) &&
        !floatsAbove(included[i], included[j]) &&
        !floatsAbove(included[j], included[i]) &&
        !containsRegion(included[i], included[j]) &&
        !containsRegion(included[j], included[i])
      ) {
        conflicts.add(included[i].id);
        conflicts.add(included[j].id);
      }
  const conflict = conflicts.size > 0;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const ctrl = new AbortController();
    analyze(capture, ctrl.signal)
      .then((result) => {
        if (ctrl.signal.aborted) return;
        setImg(result.img);
        setRegions(result.regions);
        setDrawing(!result.regions.length);
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          setError('No se pudo analizar la captura. Prueba con una imagen PNG más pequeña.');
      });
    return () => {
      ctrl.abort();
      el.close();
    };
  }, [capture]);
  useEffect(() => {
    const el = main.current!;
    const observer = new ResizeObserver(() =>
      setFit(
        Math.max(0.01, Math.min((el.clientWidth - 48) / width, (el.clientHeight - 48) / height, 1))
      )
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [width, height]);
  useEffect(() => {
    dialog.current
      ?.querySelector('[data-testid="region-row-' + active + '"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  function patch(changes: Partial<Region>, id = active) {
    setRegions((prev) => prev.map((r) => (r.id === id ? { ...r, ...changes } : r)));
  }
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
    drag.current = {
      mode: drawing ? 'draw' : resize ? 'resize' : 'move',
      ...p,
      region,
    };
  }
  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const r = d.region,
      p = point(e),
      dx = p.x - d.x,
      dy = p.y - d.y;
    if (d.mode === 'draw') {
      patch(
        {
          x: Math.min(d.x, p.x, width - 1),
          y: Math.min(d.y, p.y, height - 1),
          width: Math.max(1, Math.abs(dx)),
          height: Math.max(1, Math.abs(dy)),
        },
        r.id
      );
    } else if (d.mode === 'resize') {
      patch(
        {
          width: clamp(r.width + dx, 1, width - r.x),
          height: clamp(r.height + dy, 1, height - r.y),
        },
        r.id
      );
    } else
      patch(
        {
          x: clamp(r.x + dx, 0, width - r.width),
          y: clamp(r.y + dy, 0, height - r.height),
        },
        r.id
      );
  }
  function end() {
    if (drag.current?.mode === 'draw') {
      setDrawing(false);
      setRegions((prev) => prev.filter((r) => r.width >= 2 && r.height >= 2));
    }
    drag.current = null;
  }
  async function create() {
    if (!img || busy || conflict) return;
    setBusy(true);
    setError('');
    try {
      onCreate(await reconstruct(capture, img, regions));
    } catch {
      setError(
        'No se pudieron crear las capas. Reduce el tamaño de la imagen o el número de regiones.'
      );
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      data-testid="capture-review"
      aria-label="Revisar captura"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      style={{ width: 'min(1380px,96vw)', height: 'min(940px,94vh)' }}
      className="m-auto rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] shadow-2xl backdrop:bg-black/70"
    >
      <div className="flex h-full flex-col select-none">
        <div className="flex shrink-0 items-center gap-3 border-b border-[var(--border-hairline)] px-4 py-3">
          <Scan className="size-4 text-[var(--accent-soft)]" />
          <h2 className="text-sm font-semibold">Revisar captura</h2>
          <span className="min-w-0 flex-1 truncate text-xs text-[var(--text-muted)]">
            {capture.name} · {width} × {height}
          </span>
          <button title="Cerrar" disabled={busy} onClick={onClose}>
            <X className="size-4" />
          </button>
        </div>
        <div className="flex flex-1 min-h-0">
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-2 px-3 py-2">
              <button
                disabled={!img}
                data-testid="draw-region"
                aria-pressed={drawing}
                onClick={() => setDrawing(!drawing)}
                className={
                  btn + (drawing ? ' bg-[var(--accent-muted)] text-[var(--accent-soft)]' : '')
                }
              >
                <SquareDashedMousePointer className="size-3.5" />
                Dibujar región
              </button>
              <div className="flex-1" />
              <button
                className={btn}
                title="Alejar"
                onClick={() => setZoom(Math.max(1, zoom / 1.5))}
              >
                <Minus className="size-3" />
              </button>
              <button title="Encajar" className="font-mono text-xs" onClick={() => setZoom(1)}>
                {Math.round(scale * 100)}%
              </button>
              <button
                className={btn}
                title="Acercar"
                onClick={() => setZoom(Math.min(16, zoom * 1.5))}
              >
                <Plus className="size-3" />
              </button>
            </div>
            <div ref={main} className="flex min-h-0 flex-1 overflow-auto bg-[var(--bg-canvas)] p-6">
              {!img ? (
                <p className="m-auto text-xs">
                  {error || 'Midiendo superficies y líneas de texto…'}
                </p>
              ) : (
                <div
                  ref={stage}
                  data-testid="capture-stage"
                  className="relative m-auto shrink-0 touch-none shadow-lg"
                  style={{
                    width: width * scale,
                    height: height * scale,
                    cursor: drawing ? 'crosshair' : 'default',
                  }}
                  onPointerDown={(e) => begin(e)}
                  onPointerMove={move}
                  onPointerUp={end}
                  onPointerCancel={end}
                >
                  <img
                    src={capture.dataUrl}
                    alt="Captura original"
                    draggable={false}
                    className="h-full w-full pointer-events-none"
                  />
                  {regions
                    .filter((r) => r.enabled || r.id === active)
                    .sort((a, b) => area(b) - area(a))
                    .map((r) => (
                      <div
                        key={r.id}
                        data-testid={'region-' + r.id}
                        data-kind={r.kind}
                        onPointerDown={(e) => begin(e, r)}
                        className="absolute"
                        style={{
                          left: r.x * scale,
                          top: r.y * scale,
                          width: r.width * scale,
                          height: r.height * scale,
                          outline:
                            (r.id === active ? '2px solid ' : '1px dashed ') +
                            (conflicts.has(r.id)
                              ? 'var(--status-error)'
                              : r.enabled
                                ? 'var(--accent-soft)'
                                : '#aaa'),
                          background: r.id === active ? 'var(--accent-muted)' : '',
                          zIndex: r.floating
                            ? 2
                            : r.id === active && r.kind !== 'frame'
                              ? 1
                              : 'auto',
                          cursor: drawing ? 'crosshair' : 'move',
                        }}
                      >
                        {r.id === active && (
                          <div
                            onPointerDown={(e) => begin(e, r, true)}
                            className="absolute z-10 -bottom-1 -right-1 size-2.5 cursor-nwse-resize rounded-sm border border-[var(--accent)] bg-white"
                          />
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
          <aside className="flex w-[286px] shrink-0 flex-col overflow-y-auto border-l border-[var(--border-hairline)] text-xs">
            <div className="flex items-center justify-between p-3">
              <strong>
                Regiones · {included.length}/{regions.length}
              </strong>
              <button
                className="text-[var(--accent-soft)]"
                onClick={() =>
                  setRegions(regions.map((r) => ({ ...r, enabled: !included.length })))
                }
              >
                {included.length ? 'Desmarcar todas' : 'Marcar todas'}
              </button>
            </div>
            <div className="min-h-24 flex-1 overflow-y-auto px-2">
              {img && !regions.length && (
                <p className="p-2 text-[var(--text-muted)]">
                  No hay regiones. Arrastra en la captura para definir una.
                </p>
              )}
              {regions.map((r, i) => (
                <div
                  key={r.id}
                  style={{ marginLeft: parentRegion(r, regions) ? 14 : 0 }}
                  className={
                    'flex items-center gap-2 rounded px-2 ' +
                    (conflicts.has(r.id) ? 'text-[var(--status-error)] ' : '') +
                    (active === r.id
                      ? 'bg-[var(--accent-muted)]'
                      : 'hover:bg-[var(--bg-panel-elevated)]')
                  }
                >
                  <input
                    aria-label={'Incluir región ' + (i + 1)}
                    type="checkbox"
                    className="accent-[var(--accent)]"
                    checked={r.enabled}
                    onChange={(e) => patch({ enabled: e.target.checked }, r.id)}
                  />
                  <button
                    data-testid={'region-row-' + r.id}
                    onClick={() => {
                      setActive(r.id);
                      setDrawing(false);
                    }}
                    className="flex flex-1 items-center justify-between py-2 text-left"
                  >
                    {labels[r.kind]} {i + 1}
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">
                      {r.width} × {r.height}
                    </span>
                  </button>
                </div>
              ))}
            </div>
            {current && (
              <div className="space-y-3 border-t border-[var(--border-hairline)] p-3">
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Tipo de región"
                    className={field}
                    value={current.kind}
                    onChange={(e) => patch({ kind: e.target.value as RegionKind })}
                  >
                    {Object.entries(labels).map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <button
                    title="Eliminar región"
                    className={btn}
                    onClick={() => {
                      const next = regions.filter((r) => r !== current);
                      setRegions(next);
                      setActive(next[0]?.id ?? 0);
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['x', 'y', 'width', 'height'] as const).map((key, i) => (
                    <label
                      key={current.id + key + current[key]}
                      className="flex items-center gap-2"
                    >
                      <span className="w-4 text-[var(--text-muted)]">
                        {['X', 'Y', 'W', 'H'][i]}
                      </span>
                      <input
                        type="number"
                        aria-label={'Región ' + key}
                        className={field}
                        defaultValue={current[key]}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.currentTarget.blur();
                        }}
                        onBlur={(e) => {
                          const n = e.target.valueAsNumber;
                          const limit = [
                            width - current.width,
                            height - current.height,
                            width - current.x,
                            height - current.y,
                          ][i];
                          const value = Number.isFinite(n)
                            ? clamp(n, i < 2 ? 0 : 1, limit)
                            : current[key];
                          e.target.value = String(value);
                          patch({ [key]: value });
                        }}
                      />
                    </label>
                  ))}
                </div>
                {current.kind !== 'image' && current.kind !== 'frame' && (
                  <label className="block space-y-1.5">
                    <span>Transcripción opcional</span>
                    <input
                      data-testid="region-text"
                      value={current.transcription}
                      placeholder="Conservar píxeles originales"
                      className={field}
                      onChange={(e) => patch({ transcription: e.target.value })}
                    />
                  </label>
                )}
                <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                  {current.kind === 'frame'
                    ? 'La ficha agrupa las regiones de su interior. En el lienzo, arrastra un espacio libre para moverla con todo su contenido.'
                    : current.kind === 'image'
                      ? 'El recorte conserva la imagen exacta.'
                      : 'El tipo es una sugerencia. Separa el fondo de la tinta en superficies uniformes. Usa Recorte para fotos o degradados.'}
                </p>
              </div>
            )}
          </aside>
        </div>
        <footer className="flex items-center gap-2 border-t border-[var(--border-hairline)] px-4 py-3">
          <span className="flex-1 text-[11px] text-[var(--text-muted)]" role="status">
            {error ||
              (conflict
                ? 'Las regiones en rojo se solapan. Ajusta sus límites o usa Ficha para contener otras regiones.'
                : 'Se abrirá otra pestaña con la captura original disponible en A/B.')}
          </span>
          <button className={btn} disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button
            data-testid="create-layers"
            className={btn + ' bg-[var(--accent)] text-white'}
            disabled={!img || busy || conflict}
            onClick={create}
          >
            <Check className="size-3.5" />
            {busy ? 'Creando capas…' : included.length ? 'Crear capas' : 'Abrir como fondo'}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
