import { Upload } from 'lucide-react';
import { importFiles } from '../app/incoming';
import { Modal } from '../ui/Modal';

export function ImportDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal
      title="Importar una captura"
      description="NODRA la separa en capas que puedes mover y cambiar."
      size="small"
      testId="import-capture"
      onClose={onClose}
    >
      <div className="stack">
        <label className="dropzone dropzone-large">
          <Upload className="size-5 text-soft" />
          <b>Elegir una imagen</b>
          <span className="hint">PNG, JPG, WebP o SVG, de hasta 24 megapíxeles</span>
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => void importFiles([...(e.target.files ?? [])])}
          />
        </label>
        <p className="hint">
          Es más rápido con el teclado: haz la captura con <kbd>Win</kbd> + <kbd>Mayús</kbd> +{' '}
          <kbd>S</kbd> y pégala aquí o en el lienzo con <kbd>Ctrl</kbd> + <kbd>V</kbd>.
        </p>
      </div>
    </Modal>
  );
}
