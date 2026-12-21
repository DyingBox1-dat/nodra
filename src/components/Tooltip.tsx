import type { ReactNode } from 'react';

interface TooltipProps {
  label: string;
  shortcut?: string;
  side?: 'right' | 'bottom' | 'top';
  children: ReactNode;
}

export function Tooltip({ label, shortcut, side = 'bottom', children }: TooltipProps) {
  const positionClasses =
    side === 'right'
      ? 'left-full top-1/2 -translate-y-1/2 ml-2'
      : side === 'top'
        ? 'bottom-full left-1/2 -translate-x-1/2 mb-1.5'
        : 'top-full left-1/2 -translate-x-1/2 mt-1.5';

  return (
    <div className="relative group/tooltip inline-flex">
      {children}
      <div
        role="tooltip"
        className={`pointer-events-none absolute ${positionClasses} z-50 hidden group-hover/tooltip:flex items-center gap-2 whitespace-nowrap rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-topbar)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] shadow-lg`}
      >
        <span>{label}</span>
        {shortcut && (
          <kbd className="rounded bg-[var(--bg-panel-elevated)] px-1 py-0.5 font-mono text-[10px] text-[var(--text-muted)] border border-[var(--border-hairline)]">
            {shortcut}
          </kbd>
        )}
      </div>
    </div>
  );
}
