import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import { RotateCw } from 'lucide-react';
import { brushStroke } from '../core/brush';
import { scene, type Box } from '../core/geometry';
import { useCanvas } from '../state/canvas';
import { matches, useMatch } from '../state/match';
import { usePaint } from '../state/paint';
import { shallow } from '../state/store';
import { useUi } from '../state/ui';
import { liveNodes, liveSelection, useDocument, useWorkspace } from '../state/workspace';
import { startResize, startRotate } from './gestures';

/**
 * Adornos sobre el lienzo: selección, guías y zonas en curso. Viven en una capa
 * que no se escala, así que las líneas y los tiradores miden siempre lo mismo.
 * `--z` es el zoom y lo escribe el lienzo directamente, sin pasar por React.
 */
const scaled = (value: number) => `calc(var(--z) * ${Math.round(value * 1000) / 1000}px)`;
const placed = ({
  x,
  y,
  width,
  height,
  rotation = 0,
}: Omit<Box, 'rotation'> & { rotation?: number }) =>
  ({
    left: scaled(x),
    top: scaled(y),
    width: scaled(width),
    height: scaled(height),
    transform: rotation ? `rotate(${rotation}deg)` : undefined,
  }) satisfies CSSProperties;

const HANDLES = [
  { id: 'n', x: 50, y: 0, angle: 0 },
  { id: 'ne', x: 100, y: 0, angle: 45 },
  { id: 'e', x: 100, y: 50, angle: 90 },
  { id: 'se', x: 100, y: 100, angle: 135 },
  { id: 's', x: 50, y: 100, angle: 180 },
  { id: 'sw', x: 0, y: 100, angle: 225 },
  { id: 'w', x: 0, y: 50, angle: 270 },
  { id: 'nw', x: 0, y: 0, angle: 315 },
];
/** El cursor de cada tirador gira con la selección. */
const cursor = (angle: number) =>
  ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'][Math.round((angle + 720) / 45) % 4];

function Selection() {
  const { items, box } = useWorkspace(liveSelection);
  const shown = useUi((s) => s.tool === 'select' && !s.compare && !s.preview);
  const { busy, editing, moving } = useCanvas(
    (s) => ({
      busy: !!s.key,
      editing: !!s.editing,
      moving: s.gesture === 'move' || s.gesture === 'resize' || s.gesture === 'rotate',
    }),
    shallow
  );
  if (!box || !shown || busy) return null;
  const locked = items.some((item) => item.locked);
  const [first] = items;
  return (
    <div
      data-testid="selection-box"
      className="selection-box"
      data-moving={moving || undefined}
      style={placed(box)}
    >
      {!editing && (
        <div className="selection-label">
          <b>{items.length === 1 ? first.node.name : `${items.length} capas`}</b>
          <span>
            {Math.round(box.width)} × {Math.round(box.height)}
          </span>
        </div>
      )}
      {!editing && !locked && (
        <>
          <button
            type="button"
            tabIndex={-1}
            data-testid="transform-rotate"
            title="Girar (con Mayús, de 15 en 15 grados)"
            className="selection-rotate"
            onPointerDown={(e) => grab(e, startRotate)}
          >
            <RotateCw className="size-2.5" />
          </button>
          {HANDLES.map(({ id, x, y, angle }) => (
            <div
              key={id}
              data-testid={'transform-handle-' + id}
              data-x={x}
              data-y={y}
              className="selection-handle"
              style={{ left: x + '%', top: y + '%', cursor: cursor(angle + box.rotation) }}
              onPointerDown={(e) => grab(e, (event) => startResize(event, id))}
            />
          ))}
        </>
      )}
    </div>
  );
}
function grab(event: ReactPointerEvent, start: (event: PointerEvent) => void) {
  if (event.button) return;
  // El lienzo ya tiene el puntero; aquí solo se elige qué gesto empieza.
  event.preventDefault();
  start(event.nativeEvent);
}

function Hover() {
  const id = useCanvas((s) => (s.gesture || s.editing ? null : s.hover));
  const item = useWorkspace((s) => (id ? scene(liveNodes(s)).get(id) : undefined));
  if (!item) return null;
  return <div className="hover-box" style={placed(item.box)} />;
}

function Matches() {
  const state = useMatch((s) => s);
  const nodes = useWorkspace(liveNodes);
  return matches(state, nodes).map(({ node, box }) => (
    <div
      key={node.id}
      className="match-box"
      style={{
        ...placed(box),
        borderRadius: node.type === 'ellipse' ? '50%' : scaled(node.borderRadius.tl),
      }}
    />
  ));
}

function Guides() {
  const { x, y } = useCanvas((s) => s.guides);
  const enabled = useUi((s) => s.guides);
  const doc = useDocument();
  if (!enabled || !doc) return null;
  return (
    <>
      {x !== undefined && (
        <div
          data-testid="snap-guide-x"
          className="guide"
          style={{ left: scaled(x), top: 0, width: 1, height: scaled(doc.artboardHeight) }}
        />
      )}
      {y !== undefined && (
        <div
          data-testid="snap-guide-y"
          className="guide"
          style={{ top: scaled(y), left: 0, height: 1, width: scaled(doc.artboardWidth) }}
        />
      )}
    </>
  );
}

function Areas() {
  const { marquee, creation, region, ellipse } = useCanvas(
    ({ marquee, creation, region, ellipse }) => ({ marquee, creation, region, ellipse }),
    shallow
  );
  const extracting = useUi((s) => s.tool === 'extract' && !s.preview);
  const round = extracting && ellipse ? '50%' : undefined;
  return (
    <>
      {creation && (
        <div
          className="area-box"
          style={{
            ...placed(creation),
            borderRadius: creation.type === 'ellipse' ? '50%' : undefined,
          }}
        />
      )}
      {extracting && region && (
        <div
          data-testid="extract-region"
          className="region-box"
          style={{ ...placed(region), borderRadius: round }}
        />
      )}
      {marquee && <div className="area-box" style={{ ...placed(marquee), borderRadius: round }} />}
    </>
  );
}

function Drawing() {
  const { path, stroke } = useCanvas(({ path, stroke }) => ({ path, stroke }), shallow);
  const { front, size, opacity, shape, spacing } = usePaint((s) => s);
  if (!path.length && !stroke) return null;
  const ink = stroke && brushStroke(stroke, size, shape, spacing[shape]);
  return (
    <svg className="drawing">
      {path.length > 0 && (
        <>
          <polyline points={path.map((p) => `${p.x},${p.y}`).join(' ')} />
          {path.map((p, i) => (
            <path key={i} d={`M${p.x} ${p.y}h0`} />
          ))}
        </>
      )}
      {ink && (
        <path
          className="ink"
          d={ink.d}
          fill={ink.line ? 'none' : front.hex}
          stroke={ink.line ? front.hex : 'none'}
          strokeWidth={size}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={opacity / 100}
        />
      )}
    </svg>
  );
}

export function Overlay() {
  const matching = useUi((s) => s.tool === 'matchColor' && !s.preview && !s.compare);
  return (
    <>
      <Hover />
      {matching && <Matches />}
      <Areas />
      <Drawing />
      <Selection />
      <Guides />
    </>
  );
}
