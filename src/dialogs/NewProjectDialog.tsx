import { useState } from 'react';
import { RESOLUTION_PRESETS } from '../tokens/designTokens';
import { newDocument } from '../state/session';
import { Button, Segments } from '../ui/controls';
import { NumberField } from '../ui/fields';
import { Modal } from '../ui/Modal';

const BACKGROUNDS = [
  { id: '#FFFFFF', label: 'Blanco' },
  { id: '#17181C', label: 'Oscuro' },
  { id: 'transparent', label: 'Transparente' },
] as const;

export function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [size, setSize] = useState<{ width: number; height: number }>(RESOLUTION_PRESETS[0]);
  const [background, setBackground] = useState<(typeof BACKGROUNDS)[number]['id']>('#FFFFFF');
  const preset = RESOLUTION_PRESETS.find((p) => p.width === size.width && p.height === size.height);
  return (
    <Modal title="Nuevo proyecto" size="small" testId="new-project" onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          newDocument({
            name,
            presetId: preset?.id ?? 'custom',
            width: Math.round(size.width),
            height: Math.round(size.height),
            background,
          });
          onClose();
        }}
      >
        <input
          data-focus
          aria-label="Nombre del proyecto"
          placeholder="Nombre del proyecto"
          className="text-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div role="group" aria-label="Tamaño" className="option-list">
          {RESOLUTION_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={preset === p}
              onClick={() => setSize({ width: p.width, height: p.height })}
            >
              <span>{p.label}</span>
              <small>
                {p.width} × {p.height}
              </small>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <NumberField
            label="Ancho"
            suffix="px"
            min={16}
            max={16384}
            value={size.width}
            onChange={(width) => setSize({ ...size, width })}
          />
          <NumberField
            label="Alto"
            suffix="px"
            min={16}
            max={16384}
            value={size.height}
            onChange={(height) => setSize({ ...size, height })}
          />
        </div>
        <Segments
          label="Fondo del lienzo"
          value={background}
          options={BACKGROUNDS}
          onChange={setBackground}
        />
        <footer>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" kind="primary">
            Crear proyecto
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
