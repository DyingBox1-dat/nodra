import { useEffect, useRef } from 'react';
import {
  AlignCenterHorizontal,
  ArrowDownToLine,
  ArrowUpToLine,
  Copy,
  CopyPlus,
  Group,
  Lock,
  Scissors,
  SquareDashed,
  Trash2,
  Ungroup,
} from 'lucide-react';
import type { AlignmentAction, CanvasNode, ContextMenuState } from '../types/editor';

interface ContextMenuProps {
  menu: ContextMenuState | null;
  selectedNodes: CanvasNode[];
  hasClipboard: boolean;
  onClose: () => void;
  onDeselect: () => void;
  onDuplicate: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  onBringFront: () => void;
  onSendBack: () => void;
  onToggleLock: () => void;
  onDelete: () => void;
}

export function ContextMenu({
  menu,
  selectedNodes,
  hasClipboard,
  onClose,
  onDeselect,
  onDuplicate,
  onCopy,
  onPaste,
  onGroup,
  onUngroup,
  onBringFront,
  onSendBack,
  onToggleLock,
  onDelete,
}: ContextMenuProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const closeOnDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', closeOnDown);
    return () => document.removeEventListener('mousedown', closeOnDown);
  }, [onClose]);

  if (!menu) return null;

  const canGroup = selectedNodes.length >= 2;
  const canUngroup =
    selectedNodes.length === 1 &&
    (selectedNodes[0].type === 'group' || selectedNodes[0].type === 'frame') &&
    (selectedNodes[0].children?.length ?? 0) > 0;
  const hasSelection = selectedNodes.length > 0;
  const isLocked = selectedNodes.length > 0 && selectedNodes.every((n) => n.locked);

  const items: {
    label: string;
    shortcut?: string;
    icon: typeof Copy;
    disabled?: boolean;
    danger?: boolean;
    action: () => void;
  }[] = [
    { label: 'Copiar', shortcut: 'Ctrl+C', icon: Copy, disabled: !hasSelection, action: onCopy },
    {
      label: 'Pegar',
      shortcut: 'Ctrl+V',
      icon: Scissors,
      disabled: !hasClipboard,
      action: onPaste,
    },
    {
      label: 'Duplicar',
      shortcut: 'Ctrl+J',
      icon: CopyPlus,
      disabled: !hasSelection,
      action: onDuplicate,
    },
    { label: 'Deseleccionar', shortcut: 'Ctrl+D', icon: SquareDashed, action: onDeselect },
    {
      label: 'Agrupar selección',
      shortcut: 'Ctrl+G',
      icon: Group,
      disabled: !canGroup,
      action: onGroup,
    },
    {
      label: 'Desagrupar',
      shortcut: 'Ctrl+Shift+G',
      icon: Ungroup,
      disabled: !canUngroup,
      action: onUngroup,
    },
    {
      label: 'Traer al frente',
      icon: ArrowUpToLine,
      disabled: !hasSelection,
      action: onBringFront,
    },
    {
      label: 'Enviar al fondo',
      icon: ArrowDownToLine,
      disabled: !hasSelection,
      action: onSendBack,
    },
    {
      label: isLocked ? 'Desbloquear' : 'Bloquear capa',
      icon: Lock,
      disabled: !hasSelection,
      action: onToggleLock,
    },
    {
      label: 'Eliminar',
      shortcut: 'Supr',
      icon: Trash2,
      disabled: !hasSelection,
      danger: true,
      action: onDelete,
    },
  ];

  return (
    <div
      ref={ref}
      style={{
        left: Math.max(0, Math.min(menu.x, innerWidth - 230)),
        top: Math.max(0, Math.min(menu.y, innerHeight - 290)),
      }}
      className="studio-animate-in fixed z-50 w-56 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-panel)] py-1 shadow-2xl"
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.label}
            type="button"
            disabled={item.disabled}
            onClick={() => {
              item.action();
              onClose();
            }}
            className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-[12px] transition-colors disabled:opacity-35 disabled:pointer-events-none ${
              item.danger
                ? 'text-[var(--status-error)] hover:bg-red-500/10'
                : 'text-[var(--text-primary)] hover:bg-[var(--accent-muted)]'
            }`}
          >
            <span className="flex items-center gap-2">
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </span>
            {item.shortcut && (
              <kbd className="font-mono text-[10px] text-[var(--text-muted)]">{item.shortcut}</kbd>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface FloatingToolbarProps {
  x: number;
  y: number;
  count: number;
  canUngroup: boolean;
  isLocked: boolean;
  onDuplicate: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  onAlign: (action: AlignmentAction) => void;
  onToggleLock: () => void;
  onDelete: () => void;
}

export function FloatingSelectionToolbar({
  x,
  y,
  count,
  canUngroup,
  isLocked,
  onDuplicate,
  onGroup,
  onUngroup,
  onAlign,
  onToggleLock,
  onDelete,
}: FloatingToolbarProps) {
  return (
    <div
      style={{
        left: `${Math.max(12, x)}px`,
        top: `${Math.max(46, y - 42)}px`,
      }}
      onMouseDown={(e) => e.stopPropagation()}
      className="studio-animate-in absolute z-30 flex items-center gap-0.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-topbar)]/95 px-1.5 py-1 shadow-xl backdrop-blur-sm"
    >
      <span className="px-1.5 font-mono text-[10px] font-medium text-[var(--accent-soft)]">
        {count} sel.
      </span>
      <div className="mx-0.5 h-3.5 w-px bg-[var(--border-hairline)]" />
      <button
        type="button"
        onClick={onDuplicate}
        title="Duplicar (Ctrl+J)"
        className="rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
      >
        <CopyPlus className="h-3.5 w-3.5" />
      </button>
      {count >= 2 && (
        <button
          type="button"
          onClick={onGroup}
          title="Agrupar (Ctrl+G)"
          className="rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
        >
          <Group className="h-3.5 w-3.5" />
        </button>
      )}
      {canUngroup && (
        <button
          type="button"
          onClick={onUngroup}
          title="Desagrupar (Ctrl+Shift+G)"
          className="rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
        >
          <Ungroup className="h-3.5 w-3.5" />
        </button>
      )}
      <button
        type="button"
        onClick={() => onAlign('center-h')}
        title="Centrar horizontalmente"
        className="rounded-[4px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)]"
      >
        <AlignCenterHorizontal className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onToggleLock}
        title={isLocked ? 'Desbloquear' : 'Bloquear'}
        className={`rounded-[4px] p-1 hover:bg-[var(--bg-panel-elevated)] ${
          isLocked
            ? 'text-[var(--accent-soft)]'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Lock className="h-3.5 w-3.5" />
      </button>
      <div className="mx-0.5 h-3.5 w-px bg-[var(--border-hairline)]" />
      <button
        type="button"
        onClick={onDelete}
        title="Eliminar (Supr)"
        className="rounded-[4px] p-1 text-[var(--status-error)] hover:bg-red-500/10"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
