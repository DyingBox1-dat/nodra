import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, SwatchBook, X } from 'lucide-react';
import type { CanvasNode } from '../types/editor';
import { contrast } from '../services/detection';
import { updateMultipleNodesInTree, type Layer } from '../utils/geometry';

function editableFills(layers: Map<string, Layer>) {
  const colors = new Map<string, number>();
  const hidden = new Set<string>();
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  for (const { node, parent, visible, locked } of layers.values()) {
    if (!visible || locked || node.opacity <= 0 || (parent && hidden.has(parent.node.id))) {
      hidden.add(node.id);
      continue;
    }
    if (node.fillType !== 'solid' || node.fillAlpha <= 0 || ['image', 'brush'].includes(node.type))
      continue;
    // Normalizar también colores CSS escritos en el inspector.
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = 'transparent';
    ctx.fillStyle = node.fill;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    if (a) colors.set(node.id, (r << 16) | (g << 8) | b);
  }
  return colors;
}

const hex = (color: number) => '#' + color.toString(16).padStart(6, '0').toUpperCase();

export function useMatchColor(
  active: boolean,
  layers: Map<string, Layer>,
  select: (ids: string[]) => void
) {
  const colors = useMemo(
    () => (active ? editableFills(layers) : new Map<string, number>()),
    [active, layers]
  );
  const [sample, setSample] = useState('');
  const [tolerance, setTolerance] = useState(6);
  const [sameType, setSameType] = useState(false);
  const [replacement, setReplacement] = useState('');
  useEffect(() => {
    if (!active) setSample('');
  }, [active]);

  function find(id: string, delta: number, restrict: boolean) {
    const source = colors.get(id);
    if (source === undefined) return [];
    return [...colors]
      .filter(
        ([key, color]) =>
          (!restrict || layers.get(key)?.node.type === layers.get(id)?.node.type) &&
          contrast(color, source) <= delta
      )
      .map(([key]) => layers.get(key)!);
  }
  function choose(id: string, delta: number, restrict: boolean) {
    setSample(id);
    setTolerance(delta);
    setSameType(restrict);
    select(find(id, delta, restrict).map((item) => item.node.id));
  }
  function pick(node?: CanvasNode) {
    let item = node && layers.get(node.id);
    // Una etiqueta transparente permite tomar el relleno de su contenedor.
    while (item && !colors.has(item.node.id)) item = item.parent;
    const id = item?.node.id ?? '';
    setReplacement(hex(colors.get(id) ?? 0));
    choose(id, tolerance, sameType);
  }
  const matches = find(sample, tolerance, sameType);
  function recolor(nodes: CanvasNode[]) {
    const ids = new Set(matches.map((item) => item.node.id));
    return updateMultipleNodesInTree(nodes, ids, (node) => ({
      ...node,
      fill: replacement.toUpperCase(),
    }));
  }
  return {
    pick,
    matches,
    recolor,
    tolerance,
    sameType,
    replacement,
    setReplacement,
    original: hex(colors.get(sample) ?? 0),
    refine: (delta: number, restrict: boolean) => choose(sample, delta, restrict),
  };
}

export function MatchColorBar({
  tool,
  apply,
  close,
}: {
  tool: ReturnType<typeof useMatchColor>;
  apply: () => void;
  close: () => void;
}) {
  const { matches, tolerance, sameType, replacement, original, refine, setReplacement } = tool;
  const valid = /^#[0-9a-f]{6}$/i.test(replacement);
  return (
    <div
      role="group"
      aria-label="Seleccionar por color"
      onMouseDown={(e) => e.stopPropagation()}
      className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-[5px] border border-[var(--border-hairline)] bg-[var(--bg-topbar)] p-2 text-[11px] text-[var(--text-primary)] shadow-lg"
    >
      <SwatchBook size={15} className="text-[var(--accent-soft)]" />
      {matches.length ? (
        <>
          <span aria-live="polite" data-testid="match-count">
            {matches.length} {matches.length === 1 ? 'capa' : 'capas'}
          </span>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={sameType}
              onChange={(e) => refine(tolerance, e.target.checked)}
            />
            Mismo tipo
          </label>
          <label
            title="Diferencia máxima por canal RGB. Usa 0 para un color exacto."
            className="flex items-center gap-1"
          >
            Tolerancia
            <input
              aria-label="Tolerancia"
              className="w-16 accent-[var(--accent)]"
              type="range"
              min="0"
              max="40"
              value={tolerance}
              onChange={(e) => refine(+e.target.value, sameType)}
            />
            <span className="w-4 tabular-nums">{tolerance}</span>
          </label>
          <span
            title={original}
            style={{ background: original }}
            className="size-4 rounded-sm border border-white/20"
          />
          <ArrowRight size={12} />
          <label className="flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-input)] px-1">
            <input
              type="color"
              aria-label="Nuevo color"
              value={valid ? replacement : original}
              className="size-6 cursor-pointer"
              onChange={(e) => setReplacement(e.target.value.toUpperCase())}
            />
            <input
              aria-label="Color hexadecimal"
              maxLength={7}
              aria-invalid={!valid}
              className="w-14 font-mono outline-none aria-invalid:text-red-400"
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && valid) apply();
                if (e.key === 'Escape') close();
              }}
            />
          </label>
          <button
            type="button"
            className="rounded bg-[var(--accent)] px-2 py-1 font-medium text-white disabled:opacity-40"
            disabled={!valid}
            onClick={apply}
          >
            Aplicar
          </button>
        </>
      ) : (
        <span>Seleccionar por color · Haz clic en un relleno sólido desbloqueado</span>
      )}
      <button type="button" aria-label="Cerrar selección por color" onClick={close}>
        <X size={14} />
      </button>
    </div>
  );
}
