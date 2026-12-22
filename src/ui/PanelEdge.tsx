import { useRef } from 'react';
import { ui } from '../state/ui';

/** Borde que se arrastra para cambiar el ancho de un panel. */
export function PanelEdge({
  side,
  width,
  min,
  max,
  name,
}: {
  side: 'left' | 'right';
  width: number;
  min: number;
  max: number;
  name: 'leftWidth' | 'rightWidth';
}) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const direction = side === 'right' ? 1 : -1;
  const resize = (value: number) =>
    ui.set({ [name]: Math.round(Math.min(max, Math.max(min, value))) });
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="Ancho del panel"
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      className={'panel-edge ' + (side === 'right' ? 'right-0' : 'left-0')}
      onPointerDown={(e) => {
        if (e.button) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, width: e.currentTarget.parentElement!.offsetWidth };
      }}
      onPointerMove={(e) => {
        if (start.current) resize(start.current.width + (e.clientX - start.current.x) * direction);
      }}
      onPointerUp={() => (start.current = null)}
      onPointerCancel={() => (start.current = null)}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -16, ArrowRight: 16 }[e.key];
        if (!step) return;
        e.preventDefault();
        e.stopPropagation();
        resize(width + step * direction);
      }}
    />
  );
}
