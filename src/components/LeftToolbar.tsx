import {
  Brush,
  Scan,
  Circle,
  Component,
  Eraser,
  Hand,
  MessageSquareQuote,
  MousePointer,
  PenTool,
  Pipette,
  SwatchBook,
  Square,
  Type,
  ZoomIn,
} from 'lucide-react';
import { TOOLBAR_TOOLS } from '../tokens/designTokens';
import type { ToolId } from '../types/editor';
import { Tooltip } from './Tooltip';

interface LeftToolbarProps {
  activeTool: ToolId;
  onSelectTool: (tool: ToolId) => void;
}

const TOOL_ICON_MAP: Record<ToolId, typeof MousePointer> = {
  select: MousePointer,
  hand: Hand,
  zoom: ZoomIn,
  text: Type,
  rectangle: Square,
  ellipse: Circle,
  vector: PenTool,
  brush: Brush,
  extract: Scan,
  eraser: Eraser,
  annotations: MessageSquareQuote,
  pipette: Pipette,
  matchColor: SwatchBook,
  component: Component,
};

export function LeftToolbar({ activeTool, onSelectTool }: LeftToolbarProps) {
  return (
    <aside
      aria-label="Barra de herramientas"
      className="w-11 border-r border-[var(--border-hairline)] bg-[var(--bg-panel)] flex flex-col items-center py-2 gap-1 shrink-0 z-20 select-none [@media(max-height:700px)]:overflow-y-auto"
    >
      {TOOLBAR_TOOLS.map((tool, index) => {
        const Icon = TOOL_ICON_MAP[tool.id];
        const isActive = activeTool === tool.id;
        const showDivider = index === 2 || index === 8;

        return (
          <div key={tool.id} className="flex flex-col items-center gap-1 w-full">
            <Tooltip label={tool.name} shortcut={tool.shortcut} side="right">
              <button
                type="button"
                data-testid={`tool-btn-${tool.id}`}
                onClick={() => onSelectTool(tool.id)}
                aria-label={tool.name}
                aria-pressed={isActive}
                className={`relative flex h-8 w-8 items-center justify-center rounded-[5px] transition-all ${
                  isActive
                    ? 'bg-[var(--accent-muted)] text-[var(--accent-soft)] border border-[var(--accent)]/40'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4 stroke-[1.75]" />
                {isActive && (
                  <span className="absolute -left-[5px] top-1.5 bottom-1.5 w-[2px] rounded-r bg-[var(--accent)]" />
                )}
              </button>
            </Tooltip>
            {showDivider && <div className="my-0.5 h-px w-5 bg-[var(--border-hairline)]" />}
          </div>
        );
      })}
    </aside>
  );
}
