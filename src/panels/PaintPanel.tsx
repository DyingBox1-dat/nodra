import { useState, type PointerEvent } from 'react';
import { ArrowLeftRight, Circle, Pipette, Square } from 'lucide-react';
import {
  channels,
  clamp,
  paint,
  rememberColor,
  rgbHex,
  setBack,
  setBrushSize,
  setFront,
  setFrontHsl,
  setSpacing,
  swapColors,
  usePaint,
} from '../state/paint';
import { Button, Segments } from '../ui/controls';
import { NumberField, Slider, Swatches } from '../ui/fields';

/** Color, grosor y punta del pincel. */
export function BrushSettings() {
  const { size, shape, spacing } = usePaint((s) => s);
  return (
    <>
      <Segments
        label="Punta"
        value={shape}
        options={[
          {
            id: 'round',
            label: (
              <>
                <Circle className="size-3" /> Redonda
              </>
            ),
          },
          {
            id: 'square',
            label: (
              <>
                <Square className="size-3" /> Cuadrada
              </>
            ),
          },
        ]}
        onChange={(value) => paint.set({ shape: value })}
      />
      <NumberField
        label="Tamaño del pincel"
        suffix="px"
        min={1}
        max={512}
        value={size}
        onChange={setBrushSize}
      />
      <Slider
        label="Espaciado"
        suffix=" %"
        min={1}
        max={200}
        value={spacing[shape]}
        onChange={setSpacing}
      />
    </>
  );
}

export function PaintSettings() {
  const { front, back, opacity, recent, picking } = usePaint((s) => s);
  const [draft, setDraft] = useState<string | null>(null);
  const { h, s, l, hex } = front;
  const rgb = channels(hex);
  function choose(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    setFrontHsl(
      h,
      clamp((e.clientX - box.left) / box.width, 1),
      1 - clamp((e.clientY - box.top) / box.height, 1)
    );
  }
  return (
    <>
      <div className="flex items-center gap-2">
        <div className="paint-pair">
          <input
            type="color"
            aria-label="Color de fondo"
            title="Color de fondo"
            value={back.hex}
            onChange={(e) => setBack(e.target.value)}
          />
          <input
            type="color"
            aria-label="Color frontal"
            title="Color frontal"
            value={hex}
            onChange={(e) => setFront(e.target.value)}
            onBlur={() => rememberColor()}
          />
        </div>
        <Button title="Intercambiar colores (X)" onClick={swapColors}>
          <ArrowLeftRight className="size-3.5" />
        </Button>
        <Button
          className="ml-auto"
          aria-pressed={picking}
          onClick={() => paint.set({ picking: !picking })}
        >
          <Pipette className="size-3.5" />
          Cuentagotas
        </Button>
      </div>
      <div
        role="group"
        aria-label="Saturación y luminosidad"
        tabIndex={0}
        className="color-field"
        style={{
          background: `linear-gradient(white, transparent 50%, black), linear-gradient(to right, #808080, hsl(${h} 100% 50%))`,
        }}
        onPointerDown={(e) => {
          if (e.button) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          choose(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) choose(e);
        }}
        onPointerUp={() => rememberColor()}
        onKeyDown={(e) => {
          if (!e.key.startsWith('Arrow')) return;
          e.preventDefault();
          e.stopPropagation();
          const by = (more: string, less: string) =>
            (Number(e.key === more) - Number(e.key === less)) / 100;
          setFrontHsl(
            h,
            clamp(s + by('ArrowRight', 'ArrowLeft'), 1),
            clamp(l + by('ArrowUp', 'ArrowDown'), 1)
          );
        }}
      >
        <span style={{ left: s * 100 + '%', top: (1 - l) * 100 + '%' }} />
      </div>
      <input
        type="range"
        aria-label="Tono"
        min="0"
        max="360"
        className="hue"
        value={Math.round(h)}
        onChange={(e) => setFrontHsl(+e.target.value, s, l)}
        onPointerUp={() => rememberColor()}
      />
      <label className="field">
        <span className="field-label">HEX</span>
        <input
          aria-label="HEX"
          spellCheck={false}
          maxLength={7}
          value={draft ?? hex}
          onChange={(e) => {
            const text = e.target.value.trim();
            setDraft(text);
            setFront('#' + text.replace(/^#/, ''));
          }}
          onBlur={() => {
            setDraft(null);
            rememberColor();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
      </label>
      <div className="grid grid-cols-3 gap-1.5">
        {['R', 'G', 'B'].map((name, i) => (
          <NumberField
            key={name}
            label={name}
            min={0}
            max={255}
            value={rgb[i]}
            onChange={(n) => setFront(rgbHex(rgb.map((v, j) => (j === i ? Math.round(n) : v))))}
          />
        ))}
      </div>
      <Slider
        label="Opacidad"
        suffix=" %"
        max={100}
        value={opacity}
        onChange={(value) => paint.set({ opacity: value })}
      />
      {recent.length > 0 ? (
        <Swatches colors={recent} onPick={setFront} />
      ) : (
        <p className="hint">Aquí verás los colores que uses.</p>
      )}
    </>
  );
}
