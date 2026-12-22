import { ChevronsLeftRight } from 'lucide-react';
import { scene } from '../core/geometry';
import { canvas, useCanvas } from '../state/canvas';
import { useUi } from '../state/ui';
import { useDocument } from '../state/workspace';
import { startSplit } from './gestures';

/** La captura original a la izquierda y el diseño a la derecha, con un divisor que se arrastra. */
export function Compare() {
  const open = useUi((s) => s.compare);
  const split = useCanvas((s) => s.split);
  const doc = useDocument();
  if (!open || !doc) return null;
  const source = doc.captures.find((c) => c.id === doc.source?.captureId);
  // Sin captura de origen se compara con la primera imagen, en el sitio que ocupa.
  const image = source
    ? undefined
    : [...scene(doc.nodes).values()].find((item) => item.node.content?.imageUrl);
  const box = image?.box ?? {
    x: 0,
    y: 0,
    width: doc.artboardWidth,
    height: doc.artboardHeight,
    rotation: 0,
  };
  const url = source?.dataUrl ?? image?.node.content?.imageUrl;
  return (
    <div className="compare">
      <div className="compare-before" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}>
        {url ? (
          <img
            src={url}
            alt="Captura sin editar"
            data-testid="original-reference"
            style={{
              left: `calc(var(--x) + var(--z) * ${box.x}px)`,
              top: `calc(var(--y) + var(--z) * ${box.y}px)`,
              width: `calc(var(--z) * ${box.width}px)`,
              height: `calc(var(--z) * ${box.height}px)`,
              transform: `rotate(${box.rotation}deg)`,
            }}
          />
        ) : (
          <p>Coloca una captura en el lienzo para compararla con tu diseño.</p>
        )}
        <b>Antes</b>
      </div>
      <b className="compare-after">Después</b>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Divisor entre antes y después"
        aria-valuenow={Math.round(split)}
        aria-valuemin={8}
        aria-valuemax={92}
        title="Arrastra para comparar"
        className="compare-divider"
        style={{ left: split + '%' }}
        onPointerDown={(e) => {
          if (!e.button) startSplit(e.currentTarget.parentElement!.getBoundingClientRect());
        }}
        onKeyDown={(e) => {
          const step = { ArrowLeft: -2, ArrowRight: 2 }[e.key];
          if (!step) return;
          e.preventDefault();
          e.stopPropagation();
          canvas.set({ split: Math.min(92, Math.max(8, split + step)) });
        }}
      >
        <ChevronsLeftRight className="size-3.5" />
      </div>
    </div>
  );
}
