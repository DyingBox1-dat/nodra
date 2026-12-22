import { ImagePlus, Trash2, Upload } from 'lucide-react';
import type { CapturedScreenshot } from '../types/editor';
import { importImage } from '../app/incoming';
import { openDialog } from '../state/ui';
import { placeCapture, removeCapture, useDocument } from '../state/workspace';
import { Button, IconButton } from '../ui/controls';

const NONE: CapturedScreenshot[] = [];

export function CapturesPanel() {
  const doc = useDocument();
  const captures = doc?.captures ?? NONE;
  return (
    <div className="panel-scroll">
      <label className="dropzone mx-3">
        <Upload className="size-4 text-soft" />
        <span>Elegir una imagen</span>
        <span className="hint">También puedes pegarla o soltarla aquí</span>
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void importImage(file);
          }}
        />
      </label>
      {captures.length > 0 && <h3 className="panel-title mt-3">En este proyecto</h3>}
      {captures.map((capture) => (
        <article key={capture.id} className="card mx-3 mb-2 overflow-hidden">
          <img
            src={capture.dataUrl}
            alt={capture.name}
            loading="lazy"
            className="h-24 w-full border-b border-line object-cover object-top"
          />
          <div className="space-y-2 p-2">
            <div className="flex items-center gap-1">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-ink">{capture.name}</div>
                <div className="hint">{capture.dimensions}</div>
              </div>
              <IconButton
                icon={ImagePlus}
                label="Colocar en el lienzo"
                onClick={() => placeCapture(capture)}
              />
              {capture.id !== doc?.source?.captureId && (
                <IconButton
                  icon={Trash2}
                  label="Quitar del proyecto"
                  onClick={() => removeCapture(capture.id)}
                />
              )}
            </div>
            <Button
              className="w-full"
              data-testid={'analyze-' + capture.id}
              onClick={() => openDialog({ type: 'review', capture, staged: false })}
            >
              Detectar regiones
            </Button>
            <div className="flex gap-1">
              {capture.palette.map((color) => (
                <span
                  key={color}
                  title={color}
                  className="swatch pointer-events-auto"
                  style={{ background: color }}
                />
              ))}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
