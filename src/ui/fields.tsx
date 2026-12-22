import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { ChevronDown, Pipette } from 'lucide-react';
import { COLOR_SWATCHES } from '../tokens/designTokens';
import { isColor, parseColor, toHex } from '../core/color';
import { calculate } from '../core/calculate';
import { Segments } from './controls';

const clean = (value: number) => Math.round(value * 100) / 100;

/**
 * Número editable. Admite cuentas como «120/2», flechas para subir y bajar (con
 * Mayús, de 10 en 10) y arrastrar la etiqueta a los lados.
 */
export function NumberField({
  label,
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  suffix,
  testId,
  title,
}: {
  label: ReactNode;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  testId?: string;
  title?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const drag = useRef<{ x: number; value: number } | null>(null);
  const apply = (next: number | null) => {
    if (next === null) return;
    const limited = clean(Math.min(max, Math.max(min, next)));
    if (limited !== clean(value)) onChange(limited);
  };
  return (
    <label className="field" title={title}>
      <span
        className="field-label"
        onPointerDown={(e: PointerEvent<HTMLSpanElement>) => {
          if (e.button) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, value };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const moved = Math.trunc((e.clientX - drag.current.x) / 2);
          if (moved) apply(drag.current.value + moved * step * (e.shiftKey ? 10 : 1));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {label}
      </span>
      <input
        data-testid={testId}
        aria-label={typeof label === 'string' ? label : title}
        inputMode="decimal"
        spellCheck={false}
        value={draft ?? String(clean(value))}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => {
          if (draft !== null) apply(calculate(e.target.value));
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          else if (e.key === 'Escape') {
            e.currentTarget.value = '';
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const now = calculate(e.currentTarget.value) ?? value;
            const change = step * (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
            setDraft(null);
            apply(now + change);
          }
        }}
      />
      {suffix && <span className="field-suffix">{suffix}</span>}
    </label>
  );
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { id: T; label: string; font?: string }[];
  onChange: (value: T) => void;
}) {
  const known = options.some((option) => option.id === value);
  return (
    <select
      aria-label={label}
      title={label}
      className="select"
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
    >
      {!known && <option value={value}>{value || '—'}</option>}
      {options.map((option) => (
        <option key={option.id} value={option.id} style={{ fontFamily: option.font }}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

interface ColorValue {
  fill: string;
  fillType?: 'solid' | 'gradient';
  gradientEndColor?: string;
  gradientAngle?: number;
  fillAlpha?: number;
}
const solid = (color: string) => {
  const parsed = parseColor(color);
  return parsed ? toHex({ ...parsed, a: 1 }) : '#1A1B20';
};
const eyeDropper = (
  window as unknown as { EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> } }
).EyeDropper;

const NO_COLOR = 'Transparente';

/** Color con muestra, texto y ajustes que se despliegan debajo. */
export function ColorField({
  label,
  value,
  onChange,
  testId,
  gradient = false,
  palette = [],
}: {
  label: string;
  value: ColorValue;
  onChange: (change: Partial<ColorValue>) => void;
  testId?: string;
  /** Permite degradado y opacidad propia. */
  gradient?: boolean;
  palette?: string[];
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { fill, fillType = 'solid', gradientEndColor = '#4C1D95', gradientAngle = 135 } = value;
  const alpha = value.fillAlpha ?? 100;
  const empty = fill === 'transparent' && fillType === 'solid';
  const sample =
    fillType === 'gradient'
      ? `linear-gradient(${gradientAngle}deg, ${fill}, ${gradientEndColor})`
      : fill;
  const pick = (color: string) =>
    onChange({ fill: color, ...(gradient && { fillAlpha: color === 'transparent' ? 0 : 100 }) });
  return (
    <div className="min-w-0">
      <div className="field">
        <button
          type="button"
          aria-label={`${label}: ajustes de color`}
          title="Ajustes de color"
          aria-expanded={open}
          className={'swatch ' + (empty ? 'swatch-none' : '')}
          style={
            empty
              ? undefined
              : { background: sample, opacity: alpha < 100 ? Math.max(alpha, 10) / 100 : 1 }
          }
          onClick={() => setOpen(!open)}
        />
        <input
          data-testid={testId}
          aria-label={label}
          spellCheck={false}
          className="flex-1 text-left"
          value={draft ?? (fill === 'transparent' ? NO_COLOR : fill)}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => {
            const text = e.target.value.trim();
            const color = /^[\da-f]{3,8}$/i.test(text)
              ? '#' + text
              : text === NO_COLOR
                ? 'transparent'
                : text;
            if (draft !== null && isColor(color) && color !== fill) onChange({ fill: color });
            setDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.currentTarget.value = '';
              e.currentTarget.blur();
            }
          }}
        />
        {gradient && <span className="field-suffix">{Math.round(alpha)} %</span>}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          className="text-subtle hover:text-ink"
          onClick={() => setOpen(!open)}
        >
          <ChevronDown className={'size-3.5 ' + (open ? 'rotate-180' : '')} />
        </button>
      </div>
      {open && (
        <div className="color-panel">
          {gradient && (
            <Segments
              label="Tipo de relleno"
              value={fillType}
              options={[
                { id: 'solid', label: 'Liso' },
                { id: 'gradient', label: 'Degradado' },
              ]}
              onChange={(type) => onChange({ fillType: type })}
            />
          )}
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label={label}
              className="color-input"
              value={solid(fill)}
              onChange={(e) => onChange({ fill: e.target.value.toUpperCase() })}
            />
            {fillType === 'gradient' && (
              <input
                type="color"
                aria-label="Color final del degradado"
                className="color-input"
                value={solid(gradientEndColor)}
                onChange={(e) => onChange({ gradientEndColor: e.target.value.toUpperCase() })}
              />
            )}
            {eyeDropper && (
              <button
                type="button"
                className="button button-plain ml-auto"
                title="Tomar un color de cualquier parte de la pantalla"
                onClick={() =>
                  void new eyeDropper()
                    .open()
                    .then(({ sRGBHex }) => onChange({ fill: solid(sRGBHex) }))
                    .catch(() => {})
                }
              >
                <Pipette className="size-3.5" />
                Pantalla
              </button>
            )}
          </div>
          {fillType === 'gradient' && (
            <Slider
              label="Ángulo"
              value={gradientAngle}
              max={360}
              suffix="°"
              onChange={(angle) => onChange({ gradientAngle: angle })}
            />
          )}
          {gradient && (
            <Slider
              label="Opacidad"
              value={alpha}
              max={100}
              suffix=" %"
              onChange={(fillAlpha) => onChange({ fillAlpha })}
            />
          )}
          <Swatches colors={COLOR_SWATCHES} onPick={pick} transparent />
          {palette.length > 0 && (
            <>
              <span className="hint">De la captura</span>
              <Swatches colors={palette} onPick={pick} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function Slider({
  label,
  value,
  min = 0,
  max,
  suffix = '',
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
      />
      <output>
        {Math.round(value)}
        {suffix}
      </output>
    </label>
  );
}

export function Swatches({
  colors,
  onPick,
  transparent,
}: {
  colors: string[];
  onPick: (color: string) => void;
  transparent?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {colors.map((color) => (
        <button
          key={color}
          type="button"
          className="swatch"
          aria-label={'Usar ' + color}
          title={color}
          style={{ background: color }}
          onClick={() => onPick(color)}
        />
      ))}
      {transparent && (
        <button
          type="button"
          className="swatch swatch-none"
          aria-label="Sin color"
          title="Sin color"
          onClick={() => onPick('transparent')}
        />
      )}
    </div>
  );
}
