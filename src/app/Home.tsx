import { FolderOpen, Globe, ImagePlus, Layers, Plus, Sparkles, Trash2 } from 'lucide-react';
import nodraIcon from '../assets/nodra.svg?inline';
import { RESOLUTION_PRESETS } from '../tokens/designTokens';
import type { ProjectSummary } from '../types/editor';
import { deleteRecent, newDocument, openFile, openRecent, openSample } from '../state/session';
import { openDialog, setMode } from '../state/ui';
import { useWorkspace } from '../state/workspace';
import { Button, IconButton } from '../ui/controls';
import { pickImage } from './incoming';

const when = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });

export function Home() {
  const recents = useWorkspace((s) => s.recents);
  return (
    <main data-region aria-label="Inicio" className="home">
      <div className="home-inner">
        <header>
          <img src={nodraIcon} alt="" className="size-10" draggable={false} />
          <div>
            <h1>NODRA</h1>
            <p>Convierte una captura en capas, cámbiala y llévate el resultado o el código.</p>
          </div>
        </header>

        <section className="home-start">
          <button type="button" className="home-import" onClick={() => void pickImage()}>
            <ImagePlus className="size-6" />
            <b>Importar una captura</b>
            <span>Elige una imagen, suéltala aquí o pégala con Ctrl+V</span>
          </button>
          <div className="home-actions">
            <Button onClick={() => openDialog({ type: 'new' })}>
              <Plus className="size-4" />
              Proyecto en blanco
            </Button>
            <Button onClick={() => void openFile()}>
              <FolderOpen className="size-4" />
              Abrir un proyecto
            </Button>
            <Button data-testid="home-web" onClick={() => setMode('proyecto')}>
              <Globe className="size-4" />
              Conectar una web
            </Button>
            <Button onClick={openSample}>
              <Sparkles className="size-4" />
              Ver el ejemplo
            </Button>
          </div>
        </section>

        {recents.length > 0 && (
          <section>
            <h2>Recientes</h2>
            <div className="recents">
              {recents.map((item) => (
                <Recent key={item.id} item={item} />
              ))}
            </div>
          </section>
        )}

        <section>
          <h2>Empezar con un tamaño</h2>
          <div className="presets">
            {RESOLUTION_PRESETS.map(({ id, label, width, height }) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  newDocument({ name: label, presetId: id, width, height, background: '#FFFFFF' })
                }
              >
                <i style={{ aspectRatio: `${width} / ${height}` }} />
                <b>{label}</b>
                <small>
                  {width} × {height}
                </small>
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

function Recent({ item }: { item: ProjectSummary }) {
  const { name, artboardWidth, artboardHeight, layers, updatedAt, thumbnail } = item;
  return (
    <article className="recent">
      <button type="button" title={name} onClick={() => void openRecent(item)}>
        <span className="recent-image">
          {thumbnail ? (
            <img src={thumbnail} alt="" loading="lazy" />
          ) : (
            <Layers className="size-6" />
          )}
        </span>
        <b>{name}</b>
        <small>
          {artboardWidth} × {artboardHeight} · {layers} {layers === 1 ? 'capa' : 'capas'} ·{' '}
          {when.format(updatedAt)}
        </small>
      </button>
      <IconButton
        icon={Trash2}
        label={`Eliminar «${name}»`}
        className="danger"
        onClick={() => void deleteRecent(item)}
      />
    </article>
  );
}
