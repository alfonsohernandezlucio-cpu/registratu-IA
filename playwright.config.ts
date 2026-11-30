import { defineConfig, devices } from '@playwright/test';
import { randomBytes } from 'node:crypto';

/** Pruebas E2E sobre la aplicación compilada (npm run build) con una BD de prueba y datos ficticios. */
const PORT = 4100;
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, locale: 'es-MX', timezoneId: 'America/Mexico_City' },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } } },
    { name: 'movil', use: { ...devices['Pixel 7'] } },
    { name: 'tableta', use: { ...devices['Galaxy Tab S4'] }, grep: /@responsive/ },
  ],
  webServer: {
    command: 'rm -f data/e2e.db* && node --no-warnings dist/db/seed.js && node --no-warnings dist/index.js',
    cwd: './apps/server',
    port: PORT,
    reuseExistingServer: false,
    env: {
      NODE_ENV: 'development',
      PORT: String(PORT),
      APP_BASE_URL: `http://localhost:${PORT}`,
      DATABASE_PATH: './data/e2e.db',
      SESSION_SECRET: randomBytes(48).toString('base64url'), // generado en cada ejecución
      AUTH_MODE: 'demo',
      DEMO_ADMIN_EMAILS: 'admin.demo@sumimsa.com.mx',
      LOG_LEVEL: 'warn',
    },
  },
});
