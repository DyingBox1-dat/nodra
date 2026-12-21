import { useEffect, useRef, useState } from 'react';
import { Pipette } from 'lucide-react';
import { COLOR_SWATCHES } from '../tokens/designTokens';

interface ColorPickerPopoverProps {
  testId?: string;
  color: string;
  fillType?: 'solid' | 'gradient';
  gradientEndColor?: string;
  gradientAngle?: number;
  alpha: number;
  extractedPalette?: string[];
  onChange: (
    patch: {
      fill?: string;
      fillType?: 'solid' | 'gradient';
      gradientEndColor?: string;
      gradientAngle?: number;
      fillAlpha?: number;
    },
    record?: boolean
  ) => void;
  allowGradient?: boolean;
}

export function ColorPickerPopover({
  color,
  testId,
  fillType = 'solid',
  gradientEndColor = '#4C1D95',
  gradientAngle = 135,
  alpha,
  extractedPalette = [],
  onChange,
  allowGradient = true,
}: ColorPickerPopoverProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const slider = useRef<'start' | 'drag' | null>(null);
  const sliderEvents = {
    onPointerDown: () => {
      slider.current = 'start';
    },
    onLostPointerCapture: () => {
      slider.current = null;
    },
    onBlur: () => {
      slider.current = null;
    },
  };
  function changeRange(patch: { gradientAngle?: number; fillAlpha?: number }) {
    onChange(patch, slider.current !== 'drag');
    if (slider.current) slider.current = 'drag';
  }
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleEyeDropper = async () => {
    const EyeDropperCtor = (
      window as unknown as {
        EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
      }
    ).EyeDropper;

    if (!EyeDropperCtor) return;
    try {
      const dropper = new EyeDropperCtor();
      const res = await dropper.open();
      if (res?.sRGBHex) {
        onChange({ fill: res.sRGBHex.toUpperCase() });
      }
    } catch {
      // Cancelado por el usuario
    }
  };

  const swatchPreviewStyle =
    fillType === 'gradient'
      ? { background: `linear-gradient(${gradientAngle}deg, ${color}, ${gradientEndColor})` }
      : { backgroundColor: color === 'transparent' ? 'transparent' : color };

  return (
    <div ref={popRef} className="relative min-w-0 flex-1">
      <div className="flex items-center gap-2 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 py-1 focus-within:border-[var(--accent)]">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          style={swatchPreviewStyle}
          title="Abrir selector de color avanzado"
          className="h-4 w-4 shrink-0 rounded-[3px] border border-white/15 shadow-inner"
        />
        <input
          data-testid={
            testId ?? (allowGradient ? 'inspector-input-fill-color' : 'inspector-input-stroke-color')
          }
          type="text"
          value={draft ?? color}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => {
            const value = e.target.value.trim();
            if (draft !== null && CSS.supports('color', value) && !value.includes('var('))
              onChange({ fill: value });
            setDraft(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.currentTarget.value = '';
              e.currentTarget.blur();
            }
          }}
          className="min-w-0 w-full bg-transparent font-mono text-[11px] text-[var(--text-primary)] focus:outline-none"
        />
        <button
          type="button"
          onClick={handleEyeDropper}
          title="Cuentagotas del sistema"
          className="text-[var(--text-muted)] hover:text-[var(--accent-soft)]"
        >
          <Pipette className="h-3 w-3" />
        </button>
      </div>

      {open && (
        <div className="studio-animate-in absolute left-0 top-full mt-1.5 z-50 w-60 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-panel)] p-2.5 shadow-2xl space-y-2.5">
          {allowGradient && (
            <div className="grid grid-cols-2 gap-1 rounded-[4px] bg-[var(--bg-input)] p-0.5 border border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => onChange({ fillType: 'solid' })}
                className={`rounded-[3px] py-1 text-[10px] font-medium ${
                  fillType === 'solid'
                    ? 'bg-[var(--bg-panel-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Sólido
              </button>
              <button
                type="button"
                onClick={() => onChange({ fillType: 'gradient' })}
                className={`rounded-[3px] py-1 text-[10px] font-medium ${
                  fillType === 'gradient'
                    ? 'bg-[var(--bg-panel-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Degradado
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#1A1B20'}
              onChange={(e) => onChange({ fill: e.target.value.toUpperCase() })}
              className="h-8 w-10 cursor-pointer rounded border border-[var(--border-hairline)] bg-transparent p-0"
            />
            {fillType === 'gradient' && allowGradient && (
              <>
                <input
                  type="color"
                  value={gradientEndColor}
                  onChange={(e) => onChange({ gradientEndColor: e.target.value.toUpperCase() })}
                  className="h-8 w-10 cursor-pointer rounded border border-[var(--border-hairline)] bg-transparent p-0"
                />
                <div className="flex-1">
                  <div className="text-[9px] text-[var(--text-subtle)] uppercase">
                    Ángulo {gradientAngle}°
                  </div>
                  <input
                    type="range"
                    {...sliderEvents}
                    min={0}
                    max={360}
                    value={gradientAngle}
                    onChange={(e) => changeRange({ gradientAngle: Number(e.target.value) })}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
              </>
            )}
          </div>

          {allowGradient && (
            <div>
              <div className="flex justify-between text-[10px] text-[var(--text-muted)] mb-1">
                <span>Opacidad del relleno</span>
                <span className="font-mono">{alpha}%</span>
              </div>
              <input
                type="range"
                {...sliderEvents}
                min={0}
                max={100}
                value={alpha}
                onChange={(e) => changeRange({ fillAlpha: Number(e.target.value) })}
                className="w-full accent-[var(--accent)]"
              />
            </div>
          )}

          <div>
            <div className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider mb-1">
              Muestras rápidas
            </div>
            <div className="grid grid-cols-7 gap-1">
              {COLOR_SWATCHES.map((sw) => (
                <button
                  key={sw}
                  type="button"
                  onClick={() => onChange({ fill: sw, fillAlpha: 100 })}
                  style={{ backgroundColor: sw }}
                  className="h-5 w-5 rounded-[3px] border border-white/15 hover:scale-110 transition-transform"
                  title={sw}
                />
              ))}
              <button
                type="button"
                onClick={() => onChange({ fill: 'transparent', fillAlpha: 0 })}
                className="h-5 w-5 rounded-[3px] border border-[var(--border-strong)] text-[9px] font-mono text-[var(--text-muted)]"
                title="Transparente"
              >
                Ø
              </button>
            </div>
          </div>

          {extractedPalette.length > 0 && (
            <div>
              <div className="text-[10px] text-[var(--text-subtle)] uppercase tracking-wider mb-1">
                Extraída de captura
              </div>
              <div className="flex flex-wrap gap-1">
                {extractedPalette.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onChange({ fill: hex, fillAlpha: 100 })}
                    style={{ backgroundColor: hex }}
                    className="h-5 w-5 rounded-[3px] border border-white/15 hover:scale-110 transition-transform"
                    title={hex}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
