import { Fragment, useEffect, useRef, type KeyboardEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ui } from '../state/ui';

export interface MenuItem {
  label: string;
  keys?: string;
  icon?: LucideIcon;
  /** Muestra de color antes del nombre. */
  color?: string;
  /** Muestra una marca cuando está activo. */
  checked?: boolean;
  disabled?: boolean;
  danger?: boolean;
  /** Línea de separación antes de esta opción. */
  divider?: boolean;
  /** Título de la familia que empieza aquí. */
  heading?: string;
  run: () => unknown;
}

/** Lista de opciones con teclado: flechas, Inicio, Fin, primera letra y Escape. */
export function MenuList({
  label,
  items,
  onClose,
  onMove,
  align = 'left',
}: {
  label: string;
  items: MenuItem[];
  onClose: () => void;
  /** Flechas a izquierda y derecha, para pasar al menú de al lado. */
  onMove?: (step: number) => void;
  /** Lado del botón al que se pega. */
  align?: 'left' | 'right';
}) {
  const list = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const node = list.current;
    node?.focus();
    const { x, y, width, height } = node!.getBoundingClientRect();
    ui.set({ covered: { x, y, width, height } });
    const outside = (event: Event) => {
      if (!node?.parentElement?.contains(event.target as Node)) close.current();
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('blur', outside);
    return () => {
      ui.set({ covered: null });
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('blur', outside);
      if (node?.contains(document.activeElement)) before?.focus?.();
    };
  }, []);

  function keyDown(event: KeyboardEvent) {
    const buttons = [...list.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const now = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const go = (index: number) => buttons.at(index % buttons.length)?.focus();
    const { key } = event;
    if (key === 'ArrowDown') go(now + 1);
    else if (key === 'ArrowUp') go(now <= 0 ? -1 : now - 1);
    else if (key === 'Home') go(0);
    else if (key === 'End') go(-1);
    else if (key === 'Escape' || key === 'Tab') onClose();
    else if (key === 'ArrowLeft' || key === 'ArrowRight') onMove?.(key === 'ArrowRight' ? 1 : -1);
    else if (/^\p{L}$/u.test(key) && !event.ctrlKey && !event.altKey) {
      const starts = (b: HTMLButtonElement) =>
        b.textContent?.trim().toLowerCase().startsWith(key.toLowerCase());
      [...buttons.slice(now + 1), ...buttons.slice(0, now + 1)].find(starts)?.focus();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }
  const checks = items.some((item) => item.checked !== undefined);
  return (
    <div
      ref={list}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      className="menu"
      data-checks={checks || undefined}
      data-align={align}
      onKeyDown={keyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item) => (
        <Fragment key={item.label}>
          {item.heading ? (
            <div className="menu-heading">{item.heading}</div>
          ) : (
            item.divider && <hr />
          )}
          <button
            type="button"
            role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={item.checked}
            disabled={item.disabled}
            data-danger={item.danger || undefined}
            onPointerMove={(e) => e.currentTarget.focus()}
            onClick={() => {
              onClose();
              void item.run();
            }}
          >
            {item.icon && <item.icon className="size-3.5" />}
            {item.color && <i className="size-3 rounded-full" style={{ background: item.color }} />}
            <span>{item.label}</span>
            {item.keys && <kbd>{item.keys}</kbd>}
          </button>
        </Fragment>
      ))}
    </div>
  );
}
