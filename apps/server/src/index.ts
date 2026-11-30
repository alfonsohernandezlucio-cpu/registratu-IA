import { loadConfig } from './config/env';
import { openDatabase } from './db/database';
import { purgeExpired } from './db/repositories';
import { createApp } from './app';
import { configureLogger, logger } from './utils/logger';

let cfg: ReturnType<typeof loadConfig>;
try {
  cfg = loadConfig();
} catch (err) {
  // Mensaje claro sin traza: la configuración inválida impide arrancar (fail-safe).
  console.error(`[sumimsa] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
configureLogger(cfg.LOG_LEVEL);
const db = openDatabase(cfg.DATABASE_PATH);
const app = createApp(db, cfg);

purgeExpired(db);
setInterval(() => purgeExpired(db), 15 * 60_000).unref();

const server = app.listen(cfg.PORT, () => {
  logger.info('server_started', { port: cfg.PORT, env: cfg.NODE_ENV, authMode: cfg.AUTH_MODE });
  if (cfg.AUTH_MODE === 'demo') {
    logger.warn('demo_auth_enabled', { note: 'Acceso demostrativo sin verificación de identidad. No usar en producción.' });
  }
});

const shutdown = () => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
