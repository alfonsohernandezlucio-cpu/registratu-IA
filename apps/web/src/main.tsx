import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import { AuthProvider } from './auth';
import { App } from './App';
import './styles/app.css';

import { STATIC_DEMO } from './env';

async function start() {
  // En la demostración estática (GitHub Pages) la API se emula en el navegador.
  if (STATIC_DEMO) await (await import('./api/demoBackend')).installDemoBackend();
  // En la demo se usa un enrutador en memoria: funciona en cualquier hosting estático o marco embebido.
  const Router = STATIC_DEMO ? MemoryRouter : BrowserRouter;
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Router>
        <AuthProvider>
          <App />
        </AuthProvider>
      </Router>
    </StrictMode>,
  );
}
void start();
