import express from 'express';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AppConfig } from './config/env';
import type { DB } from './db/database';
import { csrfProtection, sessionLoader } from './auth/session';
import { errorHandler, limiter, requestContext, requireJsonForMutations, securityHeaders } from './middleware/security';
import { authRouter } from './routes/auth';
import { registrationRouter } from './routes/registration';
import { adminRouter } from './routes/admin';
import { notFound } from './utils/errors';

/** Fábrica de la aplicación (permite pruebas con una BD en memoria). */
export function createApp(db: DB, cfg: AppConfig, opts: { staticDir?: string } = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (cfg.TRUST_PROXY) app.set('trust proxy', 1);

  app.use(requestContext);
  app.use(securityHeaders(cfg));

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });

  const api = express.Router();
  api.use(limiter(cfg, { windowMs: 15 * 60_000, limit: 600 }));
  api.use(requireJsonForMutations(['/admin/verify']));
  api.use(express.json({ limit: '600kb', strict: true }));
  api.use(sessionLoader(db, cfg));
  api.use(csrfProtection);
  api.use('/auth', authRouter(db, cfg));
  api.use('/admin', adminRouter(db));
  api.use('/', registrationRouter(db, cfg));
  api.use(() => {
    throw notFound();
  });
  app.use('/api', api);

  // Frontend compilado (producción): servido por el mismo origen.
  // apps/server/{src|dist}/ → apps/web/dist (independiente del directorio de trabajo)
  const staticDir = opts.staticDir ?? process.env.WEB_DIST_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), '../../web/dist');
  if (existsSync(staticDir)) {
    app.use(express.static(staticDir, { index: false, maxAge: '1h', setHeaders: (res, path) => {
      if (path.includes('/assets/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(resolve(staticDir, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
