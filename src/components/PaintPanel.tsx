import { useState, type PointerEvent } from 'react';
import { ArrowLeftRight, Circle, Pipette, Square } from 'lucide-react';
import { channels, clamp, rgbHex, type PaintTools } from '../hooks/usePaint';

const input =
  'w-full min-w-0 rounded border border-[var(--border-hairline)] bg-[var(--bg-input)] px-1.5 py-1 text-[var(--text-primary)] font-mono focus:outline-[var(--accent)]';
const button =
  'flex items-center justify-center gap-1.5 rounded px-2 py-1.5 hover:bg-[var(--bg-panel-elevated)] aria-pressed:bg-[var(--accent-muted)] aria-pressed:text-[var(--accent-soft)]';
function NumberField({
  label,
  value,
  max,
  min = 0,
  change,
}: {
  label: string;
  value: number;
  max: number;
  min?: number;
  change: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      aria-label={label}
      min={min}
      max={max}
      className={input}
      value={draft ?? value}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        if (text !== '') change(clamp(Math.round(+text), max, min));
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}

export function BrushControls({ tool: t }: { tool: PaintTools }) {
  return (
    <div className="space-y-2.5 text-[11px] text-[var(--text-muted)]">
      <div className="grid grid-cols-2 gap-1 rounded bg-[var(--bg-input)] p-0.5">
        <button
          className={button}
          aria-pressed={t.shape === 'round'}
          onClick={() => t.setShape('round')}
        >
          <Circle size={13} />
          Circular
        </button>
        <button
          className={button}
          aria-pressed={t.shape === 'square'}
          onClick={() => t.setShape('square')}
        >
          <Square size={13} />
          Cuadrado
        </button>
      </div>
      <div className="grid grid-cols-[1fr_63px_16px] gap-1 items-center">
        <span title="Alt + botón derecho y arrastrar">Tamaño</span>
        <NumberField
          label="Tamaño del pincel"
          value={t.size}
          min={1}
          max={512}
          change={t.setSize}
        />
        px
        <span>Espaciado</span>
        <NumberField label="Espaciado" value={t.spacing} min={1} max={200} change={t.setSpacing} />%
      </div>
      <input
        className="block w-full accent-[var(--accent)]"
        type="range"
        min={1}
        max={200}
        value={t.spacing}
        aria-label="Ajustar espaciado"
        onChange={(e) => t.setSpacing(+e.target.value)}
      />
    </div>
  );
}

export function PaintPanel({ tool: t }: { tool: PaintTools }) {
  const { h, s, l } = t.fg;
  const rgb = channels(t.paint);
  const [hex, setHex] = useState<string | null>(null);
  function choose(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    t.setHsl(
      h,
      clamp((e.clientX - box.left) / box.width, 1),
      1 - clamp((e.clientY - box.top) / box.height, 1)
    );
  }
  return (
    <div className="space-y-3 text-[11px] text-[var(--text-muted)]">
      <div className="flex items-center gap-2">
        <div className="relative w-11 h-9">
          <label
            className="absolute bottom-0 right-0 size-6 rounded border border-[var(--border-hairline)]"
            style={{ background: t.background }}
            title="Color de fondo"
          >
            <input
              type="color"
              className="size-full opacity-0 cursor-pointer"
              aria-label="Color de fondo"
              value={t.background}
              onChange={(e) => t.setBackground(e.target.value)}
            />
          </label>
          <label
            className="absolute top-0 left-0 size-7 rounded border-2 border-[var(--bg-panel)] ring-1 ring-[var(--text-muted)]"
            style={{ background: t.paint }}
            title="Color frontal"
          >
            <input
              type="color"
              className="size-full opacity-0 cursor-pointer"
              aria-label="Color frontal"
              value={t.paint}
              onChange={(e) => t.setPaint(e.target.value)}
              onBlur={() => t.remember()}
            />
          </label>
        </div>
        <button className={button} title="Intercambiar colores (X)" onClick={t.swap}>
          <ArrowLeftRight size={14} /> X
        </button>
        <button
          className={button + ' ml-auto'}
          aria-pressed={t.pick}
          onClick={() => t.setPick(!t.pick)}
        >
          <Pipette size={14} />
          Cuentagotas
        </button>
      </div>
      <div
        aria-label="Saturación y luminosidad"
        role="group"
        tabIndex={0}
        className="relative h-32 cursor-crosshair touch-none rounded focus-visible:outline-[var(--accent)]"
        style={{
          background:
            'linear-gradient(white,transparent 50%,black),linear-gradient(to right,#808080,hsl(' +
            h +
            ' 100% 50%))',
        }}
        onPointerDown={(e) => {
          if (e.button === 0) {
            e.currentTarget.setPointerCapture(e.pointerId);
            choose(e);
          }
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) choose(e);
        }}
        onPointerUp={(e) => {
          if (e.button === 0) t.remember();
        }}
        onKeyDown={(e) => {
          if (!e.key.startsWith('Arrow')) return;
          e.preventDefault();
          e.stopPropagation();
          t.setHsl(
            h,
            clamp(s + (Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')) / 100, 1),
            clamp(l + (Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown')) / 100, 1)
          );
        }}
      >
        <span
          className="absolute pointer-events-none size-3 -translate-1/2 rounded-full border-2 border-white ring-1 ring-black/70"
          style={{ left: s * 100 + '%', top: (1 - l) * 100 + '%' }}
        />
      </div>
      <input
        type="range"
        aria-label="Tono"
        min="0"
        max="360"
        value={Math.round(h)}
        className="block h-3 w-full cursor-pointer appearance-none rounded-full accent-white"
        style={{ background: 'linear-gradient(to right,red,yellow,lime,cyan,blue,magenta,red)' }}
        onChange={(e) => t.setHsl(+e.target.value, s, l)}
        onPointerUp={() => t.remember()}
      />
      <div className="grid grid-cols-[1.65fr_repeat(3,1fr)] gap-1">
        <label>
          HEX
          <input
            aria-label="HEX"
            spellCheck={false}
            className={input}
            value={hex ?? t.paint}
            maxLength={7}
            onChange={(e) => {
              const v = e.target.value.trim();
              setHex(v);
              t.setPaint('#' + v.replace(/^#/, ''));
            }}
            onBlur={() => {
              setHex(null);
              t.remember();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
          />
        </label>
        {['R', 'G', 'B'].map((key, i) => (
          <label key={key}>
            {key}
            <NumberField
              label={key}
              value={rgb[i]}
              max={255}
              change={(n) => t.setPaint(rgbHex(rgb.map((v, j) => (j === i ? n : v))))}
            />
          </label>
        ))}
      </div>
      <div className="grid grid-cols-[auto_1fr_55px_auto] items-center gap-1.5">
        Opacidad
        <input
          className="w-full min-w-0 accent-[var(--accent)]"
          type="range"
          min="0"
          max="100"
          aria-label="Ajustar opacidad"
          value={t.opacity}
          onChange={(e) => t.setOpacity(+e.target.value)}
        />
        <NumberField
          label="Opacidad del pincel"
          value={t.opacity}
          max={100}
          change={t.setOpacity}
        />
        %
      </div>
      <div>
        Recientes
        <div className="mt-1 grid grid-cols-8 gap-1">
          {t.recent.map((color) => (
            <button
              key={color}
              className="h-5 rounded border border-[var(--border-hairline)]"
              style={{ background: color }}
              title={color}
              aria-label={'Usar ' + color}
              onClick={() => t.setPaint(color)}
            />
          ))}
          {!t.recent.length && (
            <span className="col-span-8 text-[var(--text-subtle)]">
              Aquí verás los colores que uses.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
