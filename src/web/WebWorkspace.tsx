import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  FolderOpen,
  Globe,
  Maximize,
  Monitor,
  MousePointerClick,
  RefreshCw,
  RotateCw,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import { captureWeb } from '../app/incoming';
import { desktop, host } from '../services/host';
import { reloadPage } from '../services/page';
import { shallow } from '../state/store';
import { useUi } from '../state/ui';
import {
  disconnect,
  findServers,
  lastProject,
  openLast,
  openSite,
  pick,
  pickFolder,
  useWeb,
  web,
} from '../state/web';
import { Button, IconButton, Segments } from '../ui/controls';
import { WebInspector } from './WebInspector';
import { WebPanel } from './WebPanel';

/** Modo Proyecto: tu web en el centro, los cambios a la izquierda y los controles a la derecha. */
export function WebWorkspace() {
  const open = useWeb((s) => s.open);
  return (
    <div className="workspace">
      {open && <WebPanel />}
      {open ? <Stage /> : <Start />}
      {open && <WebInspector />}
    </div>
  );
}

const WIDTHS = [
  { id: '0', label: <Maximize className="size-3.5" />, title: 'Todo el espacio' },
  { id: '390', label: <Smartphone className="size-3.5" />, title: 'Móvil, 390 px' },
  { id: '820', label: <Tablet className="size-3.5" />, title: 'Tableta, 820 px' },
  { id: '1440', label: <Monitor className="size-3.5" />, title: 'Escritorio, 1440 px' },
];

function Stage() {
  const { url, opening, error, picking, width, chosen } = useWeb(
    ({ url, loading, ready, error, picking, width, element }) => ({
      url,
      opening: loading || !ready,
      error,
      picking,
      width,
      chosen: !!element,
    }),
    shallow
  );
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <main data-region tabIndex={-1} aria-label="Tu web" className="web">
      <div className="web-bar">
        <Button
          kind={picking ? 'primary' : 'plain'}
          aria-pressed={picking}
          title="Elegir un elemento de la web (Ctrl+Mayús+C)"
          data-testid="web-pick"
          onClick={() => void pick()}
        >
          <MousePointerClick className="size-3.5" />
          Elegir elemento
        </Button>
        <input
          className="text-input web-address"
          aria-label="Dirección de la web"
          spellCheck={false}
          value={draft ?? url}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => setDraft(null)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && draft?.trim()) void openSite(draft);
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
          }}
        />
        <IconButton
          icon={RotateCw}
          label="Recargar"
          shortcut="Ctrl+R"
          onClick={() => void reloadPage().catch(() => {})}
        />
        <Segments
          label="Ancho de la web"
          value={String(width)}
          options={WIDTHS}
          onChange={(id) => web.set({ width: +id })}
        />
        <IconButton
          icon={Camera}
          label="Capturar lo que se ve para separarlo en capas"
          onClick={() => void captureWeb()}
        />
        <IconButton icon={X} label="Cerrar la web" onClick={() => void disconnect()} />
      </div>
      <Slot />
      <footer className="statusbar">
        <span className="flex-1 truncate" data-testid="web-hint">
          {error
            ? error
            : opening
              ? 'Abriendo la web…'
              : picking
                ? 'Haz clic en la web sobre lo que quieras cambiar. Escape para cancelar.'
                : chosen
                  ? 'Lo que cambies a la derecha se ve al momento. Los archivos no se tocan hasta que guardes.'
                  : 'Usa la web con normalidad. Cuando quieras cambiar algo, pulsa «Elegir elemento».'}
        </span>
      </footer>
    </main>
  );
}

/** El hueco donde Windows dibuja la web. Aquí solo se dice dónde y de qué tamaño. */
function Slot() {
  const slot = useRef<HTMLDivElement>(null);
  const { width, error, url } = useWeb(({ width, error, url }) => ({ width, error, url }), shallow);
  const { hidden, covered } = useUi(
    (s) => ({ hidden: !!s.dialog || !!s.menu, covered: s.covered }),
    shallow
  );
  useEffect(() => {
    const node = slot.current;
    if (!node) return;
    const place = () => {
      const box = node.getBoundingClientRect();
      // Un ancho mayor que el hueco se ve reducido, como en una maqueta.
      const zoom = width > box.width ? box.width / width : 1;
      const shown = width ? Math.min(box.width, width * zoom) : box.width;
      void host('page-place', {
        visible: !hidden && !error && box.width > 0,
        x: box.x + (box.width - shown) / 2,
        y: box.y,
        width: shown,
        height: box.height,
        zoom,
        scale: devicePixelRatio,
        hole: covered,
      }).catch(() => {});
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(node);
    return () => resized.disconnect();
  }, [width, hidden, error, covered]);
  useEffect(() => () => void host('page-place', { visible: false }).catch(() => {}), []);
  return (
    <div ref={slot} className="web-slot" data-testid="web-slot">
      {error && (
        <div className="web-error">
          <b>{error}</b>
          <span>{url}</span>
          <Button onClick={() => void openSite(url)}>
            <RotateCw className="size-3.5" />
            Probar otra vez
          </Button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- Conectar --- */

const DOWNLOAD = 'https://github.com/DyingBox1-dat/nodra/releases/latest';

function Start() {
  const { folder, servers, connecting } = useWeb(
    ({ folder, servers, connecting }) => ({ folder, servers, connecting }),
    shallow
  );
  const [last] = useState(lastProject);
  const [address, setAddress] = useState('');
  useEffect(() => {
    if (desktop) void findServers();
  }, []);
  if (!desktop)
    return (
      <main data-region tabIndex={-1} aria-label="Conectar tu web" className="web-start">
        <Globe className="size-8" />
        <h1>Edita una web de verdad</h1>
        <p>
          El programa de Windows abre la web que tienes en este equipo, te deja elegir cualquier
          elemento y guarda los cambios en sus archivos de estilos. Un navegador no tiene permiso
          para hacerlo.
        </p>
        <a className="button button-primary" href={DOWNLOAD} target="_blank" rel="noreferrer">
          <Download className="size-3.5" />
          Descargar NODRA para Windows
        </a>
      </main>
    );
  return (
    <main data-region tabIndex={-1} aria-label="Conectar tu web" className="web-start">
      <Globe className="size-8" />
      <h1>{folder ? folder.name : 'Conecta tu web'}</h1>
      <p>
        {folder
          ? `${folder.files.length} ${folder.files.length === 1 ? 'archivo' : 'archivos'} con estilos. Ahora elige cómo verla.`
          : 'Elige la carpeta de tu proyecto. NODRA abre la web, te deja elegir cualquier elemento y guarda los cambios en sus archivos de estilos.'}
      </p>
      <div className="flex gap-2">
        <Button kind={folder ? 'plain' : 'primary'} onClick={() => void pickFolder()}>
          <FolderOpen className="size-4" />
          {folder ? 'Cambiar de carpeta' : 'Elegir la carpeta'}
        </Button>
        {folder?.index && (
          <Button kind="primary" data-testid="web-open-index" onClick={() => void openSite()}>
            Abrir index.html
          </Button>
        )}
        {!folder && last && (
          <Button title={last.url} disabled={connecting} onClick={() => void openLast(last)}>
            Seguir con «{last.name}»
          </Button>
        )}
      </div>
      <section className="web-servers">
        <h2>
          En marcha en este equipo
          <IconButton icon={RefreshCw} label="Buscar otra vez" onClick={() => void findServers()} />
        </h2>
        {servers?.map((server) => (
          <button key={server.url} type="button" onClick={() => void openSite(server.url)}>
            <b>{server.title || 'Web sin título'}</b>
            <span>{server.url}</span>
          </button>
        ))}
        {!servers ? (
          <p className="hint">Buscando…</p>
        ) : (
          !servers.length && (
            <p className="hint">
              {folder?.package
                ? 'No hay ninguna. Arranca tu proyecto como siempre (por ejemplo, con npm run dev) y busca otra vez.'
                : 'No hay ninguna web en marcha ahora mismo.'}
            </p>
          )
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (address.trim()) void openSite(address);
          }}
        >
          <input
            className="text-input"
            aria-label="Otra dirección de este equipo"
            placeholder="localhost:3000"
            spellCheck={false}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <Button type="submit" disabled={!address.trim()}>
            Abrir
          </Button>
        </form>
      </section>
    </main>
  );
}
