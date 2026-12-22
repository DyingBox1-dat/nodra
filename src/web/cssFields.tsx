import { useRef, useState, type PointerEvent } from 'react';
import { parseColor, toHex } from '../core/color';
import { isWhole } from '../core/css';
import { stepValue } from '../core/cssValue';

/** Si el navegador entiende el valor y se puede escribir sin romper el archivo. */
export const valid = (property: string, value: string) =>
  isWhole(property, value) && CSS.supports(property, value.replace(/\s*!important$/i, ''));

/**
 * Valor de una propiedad de estilo, con su unidad. Las flechas suben y bajan el número
 * (con Mayús, de 10 en 10) y la etiqueta se puede arrastrar. Vacío quita la propiedad.
 */
export function CssField({
  label,
  property,
  value,
  inherited,
  note,
  onChange,
}: {
  label: string;
  property: string;
  /** Lo que dice la regla elegida; vacío si no dice nada. */
  value: string;
  /** Lo que se ve ahora mismo en el elemento, venga de donde venga. */
  inherited?: string;
  note?: string;
  onChange: (value: string | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const drag = useRef<{ x: number; value: string } | null>(null);
  const wrong = !!draft?.trim() && !valid(property, draft.trim());
  const commit = (text: string) => {
    const next = text.trim();
    if (next !== value && (!next || valid(property, next))) onChange(next || null);
  };
  const step = (from: string, steps: number) => {
    const next = stepValue(from, steps);
    if (next !== from && valid(property, next)) onChange(next);
  };
  return (
    <label className="field" data-overridden={!!note || undefined} title={note}>
      <span
        className="field-label"
        onPointerDown={(e: PointerEvent<HTMLSpanElement>) => {
          if (e.button) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, value: value || inherited || '0' };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const moved = Math.trunc((e.clientX - drag.current.x) / 3);
          if (moved) step(drag.current.value, moved * (e.shiftKey ? 10 : 1));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {label}
      </span>
      <input
        aria-label={label}
        aria-invalid={wrong || undefined}
        data-testid={'css-' + property}
        spellCheck={false}
        placeholder={inherited}
        value={draft ?? value}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== null) commit(draft);
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          else if (e.key === 'Escape') {
            setDraft(value);
            requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur());
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            setDraft(null);
            step(
              draft?.trim() || value || inherited || '0',
              (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)
            );
          }
        }}
      />
    </label>
  );
}

/** Color con muestra. Admite cualquier forma de escribirlo, también una variable. */
export function CssColor({
  label,
  property,
  value,
  shown,
  note,
  onChange,
}: {
  label: string;
  property: string;
  value: string;
  /** Color que se ve de verdad, ya calculado por el navegador. */
  shown: string;
  note?: string;
  onChange: (value: string | null) => void;
}) {
  const color = parseColor(shown);
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="color"
        aria-label={label + ': elegir'}
        className="color-input"
        value={color ? toHex({ ...color, a: 1 }) : '#000000'}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="min-w-0 flex-1">
        <CssField {...{ label, property, value, note, onChange }} inherited={shown} />
      </div>
    </div>
  );
}

export function CssSelect({
  label,
  property,
  value,
  inherited = '',
  options,
  onChange,
}: {
  label: string;
  property: string;
  value: string;
  inherited?: string;
  options: readonly (readonly [value: string, label: string])[];
  onChange: (value: string | null) => void;
}) {
  const known = options.some(([id]) => id === value);
  const now = options.find(([id]) => id === inherited)?.[1] ?? inherited;
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select
        aria-label={label}
        data-testid={'css-' + property}
        value={value}
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">{now ? `(${now})` : 'Sin valor'}</option>
        {value && !known && <option value={value}>{value}</option>}
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
