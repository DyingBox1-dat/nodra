import { useEffect, useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { cloneNodeWithFreshIds, scene } from '../core/geometry';
import { BASIC_ASSETS } from '../data/sampleProject';
import { canvasArea, toCanvas } from '../canvas/camera';
import { keepPiece, loadPieces, removePiece, usePieces } from '../state/pieces';
import { ui } from '../state/ui';
import { activeDocument, addNode, useNodes, useWorkspace, selectedIds } from '../state/workspace';
import type { CanvasNode } from '../types/editor';
import { Button, IconButton } from '../ui/controls';

/** Coloca la pieza en el centro de lo que se está viendo. */
function insert(node: CanvasNode) {
  const doc = activeDocument();
  const rect = canvasArea()?.getBoundingClientRect();
  if (!doc || !rect) return;
  const view = toCanvas(rect.x + rect.width / 2, rect.y + rect.height / 2);
  const within = (value: number, size: number, limit: number) =>
    Math.round(Math.max(0, Math.min(value - size / 2, limit - size)));
  addNode({
    ...node,
    x: within(view.x, node.width, doc.artboardWidth),
    y: within(view.y, node.height, doc.artboardHeight),
  });
  ui.set({ leftTab: 'capas', tool: 'select' });
}

export function AssetsPanel() {
  const nodes = useNodes();
  const own = useMemo(
    () => [...scene(nodes).values()].filter((item) => item.node.reusable),
    [nodes]
  );
  const saved = usePieces();
  const one = useWorkspace((state) => selectedIds(state).length === 1);
  useEffect(() => void loadPieces(), []);
  return (
    <div className="panel-scroll">
      <h3 className="panel-title">De este proyecto</h3>
      {own.length ? (
        own.map(({ node, box }) => (
          <Asset
            key={node.id}
            name={node.name}
            description="Se inserta como una copia independiente"
            onInsert={() =>
              insert({
                ...cloneNodeWithFreshIds({ ...node, ...box }, 0),
                locked: false,
                visible: true,
                reusable: false,
              })
            }
          />
        ))
      ) : (
        <p className="hint px-3">
          Marca «Mostrar en Activos» en cualquier capa y podrás insertarla desde aquí.
        </p>
      )}
      <h3 className="panel-title mt-3">Mis piezas</h3>
      {saved.map((piece) => (
        <div key={piece.id} className="card mx-3 mb-1.5 p-2" data-testid="piece">
          <img src={piece.thumbnail} alt="" className="mb-1.5 max-h-24 w-full object-contain" />
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 truncate font-medium text-ink">{piece.name}</div>
            <IconButton
              icon={Trash2}
              label={`Eliminar ${piece.name}`}
              onClick={() => void removePiece(piece)}
            />
            <IconButton
              icon={Plus}
              label={`Insertar ${piece.name}`}
              onClick={() => insert({ ...cloneNodeWithFreshIds(piece.node, 0), name: piece.name })}
            />
          </div>
        </div>
      ))}
      <div className="mx-3 mb-1.5">
        <Button disabled={!one} onClick={() => void keepPiece()}>
          Guardar la capa elegida
        </Button>
        {!saved.length && <p className="hint mt-1">Sirven en cualquier proyecto de este equipo.</p>}
      </div>
      <h3 className="panel-title mt-3">Piezas básicas</h3>
      {BASIC_ASSETS.map((asset) => (
        <Asset
          key={asset.id}
          name={asset.name}
          description={asset.description}
          onInsert={() => insert(asset.create(activeDocument()?.background ?? '#FFFFFF'))}
        />
      ))}
    </div>
  );
}

function Asset({
  name,
  description,
  onInsert,
}: {
  name: string;
  description: string;
  onInsert: () => void;
}) {
  return (
    <div className="card mx-3 mb-1.5 flex items-center gap-2 p-2">
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium text-ink">{name}</div>
        <p className="hint truncate">{description}</p>
      </div>
      <IconButton icon={Plus} label="Insertar en el lienzo" onClick={onInsert} />
    </div>
  );
}
