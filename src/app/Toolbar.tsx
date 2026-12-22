import { Fragment } from 'react';
import {
  Circle,
  Component,
  Eraser,
  Hand,
  MessageSquare,
  MousePointer2,
  Paintbrush,
  PenTool,
  Pipette,
  Scissors,
  Square,
  SwatchBook,
  Type,
  ZoomIn,
  type LucideIcon,
} from 'lucide-react';
import type { ToolId } from '../types/editor';
import { TOOLS } from '../tokens/designTokens';
import { setTool, useUi } from '../state/ui';
import { IconButton } from '../ui/controls';

const ICONS: Record<ToolId, LucideIcon> = {
  select: MousePointer2,
  hand: Hand,
  zoom: ZoomIn,
  extract: Scissors,
  matchColor: SwatchBook,
  pipette: Pipette,
  rectangle: Square,
  ellipse: Circle,
  text: Type,
  component: Component,
  vector: PenTool,
  brush: Paintbrush,
  eraser: Eraser,
  annotations: MessageSquare,
};

export function Toolbar() {
  const active = useUi((s) => s.tool);
  const disabled = useUi((s) => s.preview);
  return (
    <div
      data-region
      role="toolbar"
      aria-label="Herramientas"
      aria-orientation="vertical"
      className="toolbar"
    >
      {TOOLS.map(({ id, name, keys, group }, i) => (
        <Fragment key={id}>
          {i > 0 && TOOLS[i - 1].group !== group && <hr />}
          <IconButton
            icon={ICONS[id]}
            label={name}
            shortcut={keys}
            active={active === id}
            disabled={disabled}
            data-testid={'tool-btn-' + id}
            onClick={() => setTool(id)}
          />
        </Fragment>
      ))}
    </div>
  );
}
