import { useId, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** Botón que solo tiene icono. El nombre sirve de ayuda visual y para lectores de pantalla. */
export function IconButton({
  icon: Icon,
  label,
  shortcut,
  active,
  className = '',
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={active}
      className={'icon-button ' + className}
      {...props}
    >
      <Icon className="size-4" />
    </button>
  );
}

export function Button({
  kind = 'plain',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'plain' | 'primary' | 'danger' | 'quiet' }) {
  return <button type="button" className={`button button-${kind} ${className}`} {...props} />;
}

/** Interruptor con texto. */
export function Switch({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id}>{label}</label>
      <button
        type="button"
        id={id}
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        className="switch"
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}

/** Grupo de opciones donde solo se elige una. */
export function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: T;
  options: readonly { id: T; label: ReactNode; title?: string }[];
  onChange: (value: T) => void;
  testId?: (id: T) => string;
}) {
  return (
    <div role="group" aria-label={label} className="segments">
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          title={option.title}
          aria-label={option.title}
          aria-pressed={value === option.id}
          data-testid={testId?.(option.id)}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
