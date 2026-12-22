import { useEffect, useRef } from 'react';
import { ui, useUi } from '../state/ui';
import { watch } from '../state/store';
import { views } from '../state/views';
import { liveSelection, workspace } from '../state/workspace';
import { bounds } from '../core/geometry';
import { currentView, RULER } from './camera';

/** Separaciones entre números que se leen bien. Se usa la primera que quepa. */
const STEPS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500];

/** Reglas dibujadas en un lienzo: decenas de marcas por el coste de una imagen. */
export function Rulers({ host }: { host: React.RefObject<HTMLElement | null> }) {
  const shown = useUi((state) => state.rulers);
  const horizontal = useRef<HTMLCanvasElement>(null);
  const vertical = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const area = host.current;
    if (!shown || !area) return;
    let frame = 0;
    let colors = readColors(area);

    function draw(target: HTMLCanvasElement | null, length: number, across: boolean) {
      const ctx = target?.getContext('2d');
      if (!target || !ctx) return;
      const ratio = window.devicePixelRatio || 1;
      const size = [across ? length : RULER, across ? RULER : length];
      if (target.width !== size[0] * ratio || target.height !== size[1] * ratio) {
        target.width = size[0] * ratio;
        target.height = size[1] * ratio;
        target.style.width = size[0] + 'px';
        target.style.height = size[1] + 'px';
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = colors.background;
      ctx.fillRect(0, 0, size[0], size[1]);
      const view = currentView();
      const offset = across ? view.x : view.y;
      const { box } = liveSelection();
      if (box) {
        const { x, y, width, height } = bounds([box]);
        const [from, long] = across ? [x, width] : [y, height];
        ctx.fillStyle = colors.selection;
        const start = offset + from * view.zoom;
        if (across) ctx.fillRect(start, 0, long * view.zoom, RULER);
        else ctx.fillRect(0, start, RULER, long * view.zoom);
      }
      ctx.fillStyle = colors.text;
      ctx.strokeStyle = colors.line;
      ctx.lineWidth = 1;
      ctx.font = '9px "Geist Mono Variable", Consolas, monospace';
      ctx.textBaseline = 'top';
      const step = STEPS.find((s) => s * view.zoom >= 46) ?? STEPS.at(-1)!;
      const first = Math.floor((RULER - offset) / view.zoom / step) * step;
      ctx.beginPath();
      for (let value = first; offset + value * view.zoom < length; value += step) {
        const at = Math.round(offset + value * view.zoom) + 0.5;
        for (let part = 0; part < 5; part++) {
          const mark = Math.round(offset + (value + (step * part) / 5) * view.zoom) + 0.5;
          const from = part ? RULER - 4 : 4;
          if (across) {
            ctx.moveTo(mark, from);
            ctx.lineTo(mark, RULER);
          } else {
            ctx.moveTo(from, mark);
            ctx.lineTo(RULER, mark);
          }
        }
        if (across) ctx.fillText(String(value), at + 3, 4);
        else {
          ctx.save();
          ctx.translate(4, at + 3);
          ctx.rotate(Math.PI / 2);
          ctx.fillText(String(value), 0, -9);
          ctx.restore();
        }
      }
      ctx.stroke();
      ctx.beginPath();
      if (across) {
        ctx.moveTo(0, RULER - 0.5);
        ctx.lineTo(length, RULER - 0.5);
      } else {
        ctx.moveTo(RULER - 0.5, 0);
        ctx.lineTo(RULER - 0.5, length);
      }
      ctx.stroke();
    }
    const paint = () => {
      frame = 0;
      draw(horizontal.current, area.clientWidth, true);
      draw(vertical.current, area.clientHeight, false);
    };
    const request = () => {
      frame ||= requestAnimationFrame(paint);
    };
    paint();
    const size = new ResizeObserver(request);
    size.observe(area);
    const stop = [
      views.subscribe(request),
      watch(workspace, (s) => liveSelection(s), request),
      watch(
        ui,
        (s) => s.theme + s.accentId,
        () => {
          colors = readColors(area);
          request();
        }
      ),
    ];
    void document.fonts?.ready.then(request);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      for (const off of stop) off();
    };
  }, [shown, host]);

  if (!shown) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      <canvas ref={horizontal} className="absolute left-0 top-0" />
      <canvas ref={vertical} className="absolute left-0 top-0" />
      <div className="absolute left-0 top-0 size-5 border-b border-r border-[var(--border-hairline)] bg-[var(--bg-topbar)]" />
    </div>
  );
}

function readColors(element: HTMLElement) {
  const style = getComputedStyle(element);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    background: read('--bg-topbar'),
    line: read('--border-strong'),
    text: read('--text-muted'),
    selection: read('--accent-muted'),
  };
}
