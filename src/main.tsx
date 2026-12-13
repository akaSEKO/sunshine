import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/montserrat/latin-400.css';
import '@fontsource/montserrat/latin-500.css';
import '@fontsource/montserrat/latin-600.css';
import '@fontsource/montserrat/latin-700.css';
import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
// Tipografías del creador de historias
import '@fontsource/bebas-neue/latin-400.css';
import '@fontsource/anton/latin-400.css';
import '@fontsource/playfair-display/latin-700-italic.css';
import '@fontsource/caveat/latin-700.css';
import '@fontsource/pacifico/latin-400.css';
import '@fontsource/fraunces/latin-400.css';
import '@fontsource/fraunces/latin-700.css';
import '@fontsource/fraunces/latin-400-italic.css';
import '@fontsource/fraunces/latin-700-italic.css';
import '@fontsource/outfit/latin-300.css';
import '@fontsource/outfit/latin-400.css';
import '@fontsource/montserrat/latin-800.css';
// Temas especiales (Ajustes → Temas especiales)
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/im-fell-english/latin-400.css';
import '@fontsource/im-fell-english/latin-400-italic.css';
import '@fontsource/eb-garamond/latin-400.css';
import '@fontsource/libre-baskerville/latin-400.css';
import '@fontsource/libre-baskerville/latin-400-italic.css';
import '@fontsource/libre-baskerville/latin-700.css';
import '@fontsource/pinyon-script/latin-400.css';
import '@fontsource/mrs-saint-delafield/latin-400.css';
import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import '@fontsource/cormorant-garamond/latin-600-italic.css';
import '@fontsource/jost/latin-400.css';
import '@fontsource/jost/latin-500.css';
import '@fontsource/jost/latin-600.css';
import './styles.css';
import './skins.css';
import App from './App';
import { StoreProvider } from './store/store';

// Service worker: notificaciones push y consulta sin conexión (no en la vista previa)
if (import.meta.env.MODE !== 'demo' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'open' && typeof e.data.url === 'string') {
      const h = new URL(e.data.url, location.href).hash;
      if (h) location.hash = h;
    }
  });
}

// Cuando se publica una versión nueva con la app abierta, los trozos antiguos ya no existen
// («Importing a module script failed»): se recarga sola una vez para coger la versión nueva.
const reloadForUpdate = () => {
  try {
    const last = Number(sessionStorage.getItem('sunshine.reload') ?? 0);
    if (Date.now() - last < 30_000) return;
    sessionStorage.setItem('sunshine.reload', String(Date.now()));
  } catch {
    /* nada */
  }
  location.reload();
};
window.addEventListener('vite:preloadError', (e) => {
  e.preventDefault();
  reloadForUpdate();
});
window.addEventListener('unhandledrejection', (e) => {
  const m = String((e.reason as Error)?.message ?? e.reason ?? '');
  if (/Importing a module script failed|dynamically imported module|Failed to fetch dynamically/i.test(m)) reloadForUpdate();
});

/** Si algo de la app falla al pintarse, en vez de quedarse en blanco sale qué ha pasado y cómo repararlo. */
class RootGuard extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    const w = window as unknown as { __sunshineErrors?: string[]; __sunshineShow?: (why: string) => void };
    w.__sunshineErrors?.push(`${error?.name ?? 'Error'}: ${error?.message ?? error}`, (info.componentStack ?? '').trim().split('\n').slice(0, 6).join('\n'));
    w.__sunshineShow?.('Ha habido un error al abrir una pantalla.');
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootGuard>
      <StoreProvider>
        <App />
      </StoreProvider>
    </RootGuard>
  </React.StrictMode>,
);
