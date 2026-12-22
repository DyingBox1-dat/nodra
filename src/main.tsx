import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './app/App';
import { ErrorBoundary } from './app/ErrorBoundary';
import { listen } from './app/shortcuts';
import { start } from './state/session';
import { startUi } from './state/ui';
import { startWeb } from './state/web';

// La letra se prepara mientras se leen los proyectos: así la primera pantalla sale ya con ella.
for (const font of ['Geist Variable', 'Geist Mono Variable'])
  document.fonts.load(`12px "${font}"`).catch(() => {});
startUi();
startWeb();
listen();
void start();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
