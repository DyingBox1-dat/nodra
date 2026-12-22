import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './controls';

/**
 * Ventana sobre el editor. Usa el diálogo del navegador, que ya retiene el foco,
 * deja quieto lo de detrás y se cierra con Escape.
 */
export function Modal({
  title,
  description,
  size = 'medium',
  onClose,
  children,
  testId,
  bare,
}: {
  title: string;
  description?: ReactNode;
  size?: 'small' | 'medium' | 'wide' | 'full';
  onClose: () => void;
  children: ReactNode;
  testId?: string;
  /** Sin cabecera: el contenido pone la suya. El título queda para lectores de pantalla. */
  bare?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    const element = dialog.current;
    const before = document.activeElement as HTMLElement | null;
    if (element && !element.open) element.showModal();
    // El foco empieza en lo que marque `data-focus`, no en el botón de cerrar.
    (body.current?.querySelector<HTMLElement>('[data-focus]') ?? body.current)?.focus();
    return () => {
      element?.close();
      before?.focus?.();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      data-testid={testId}
      className={'modal modal-' + size}
      onCancel={(e) => {
        // Un selector de color o de archivo dentro también avisa al cancelarse.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => {
        pressed.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        // Solo cuenta si se pulsó y se soltó fuera: arrastrar un texto no cierra.
        if (e.target === e.currentTarget && pressed.current) onClose();
      }}
    >
      <div ref={body} tabIndex={-1} className="modal-body">
        {!bare && (
          <header>
            <div className="min-w-0">
              <h2>{title}</h2>
              {description && <p>{description}</p>}
            </div>
            <IconButton icon={X} label="Cerrar" onClick={onClose} />
          </header>
        )}
        {children}
      </div>
    </dialog>
  );
}
