import type { ReactNode } from 'react';
import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { shallow } from '../state/store';
import { panelOpen, togglePanel, useUi, type Side } from '../state/ui';
import { IconButton } from './controls';
import { PanelEdge } from './PanelEdge';

const LOOK = {
  left: {
    icons: [PanelLeftOpen, PanelLeftClose],
    title: 'el panel izquierdo',
    border: 'border-r',
    // En una ventana pequeña el panel cede sitio al lienzo.
    limit: '26vw',
    edge: { side: 'right', min: 200, max: 440, name: 'leftWidth' },
  },
  right: {
    icons: [PanelRightOpen, PanelRightClose],
    title: 'el inspector',
    border: 'border-l',
    limit: '30vw',
    edge: { side: 'left', min: 256, max: 480, name: 'rightWidth' },
  },
} as const;

/** Panel de un lado, que se puede plegar y ensanchar. */
export function SidePanel({
  side,
  label,
  header,
  children,
}: {
  side: Side;
  label: string;
  header: ReactNode;
  children: ReactNode;
}) {
  const { open, width } = useUi(
    (s) => ({ open: panelOpen(s, side), width: side === 'left' ? s.leftWidth : s.rightWidth }),
    shallow
  );
  const { icons, title, border, limit, edge } = LOOK[side];
  const button = (
    <IconButton
      icon={icons[open ? 1 : 0]}
      label={(open ? 'Ocultar ' : 'Mostrar ') + title}
      data-testid={`btn-toggle-${side}-panel`}
      onClick={() => togglePanel(side)}
    />
  );
  if (!open)
    return (
      <aside data-region aria-label={label} className={'panel-closed ' + border}>
        {button}
      </aside>
    );
  return (
    <aside
      data-region
      aria-label={label}
      className={'panel ' + border}
      style={{ width: `min(${width}px, ${limit})` }}
    >
      <header className="panel-header">
        {header}
        {button}
      </header>
      {children}
      <PanelEdge {...edge} width={width} />
    </aside>
  );
}

/** Apartado plegable de un panel. */
export function Section({
  title,
  open = true,
  children,
}: {
  title: ReactNode;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="section" open={open}>
      <summary>{title}</summary>
      <div>{children}</div>
    </details>
  );
}
