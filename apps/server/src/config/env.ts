import { z } from 'zod';
import { DEFAULT_ALLOWED_DOMAIN } from '@sumimsa/shared';

/**
 * Configuración centralizada. Los secretos se leen EXCLUSIVAMENTE de variables de entorno
 * (archivo .env local no versionado, o el gestor de secretos del hosting / Azure Key Vault).
 */
const boolish = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_BASE_URL: z.string().url().default('http://localhost:5173'),
  DATABASE_PATH: z.string().default('./data/sumimsa.db'),
  ALLOWED_EMAIL_DOMAIN: z
    .string()
    .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i)
    .default(DEFAULT_ALLOWED_DOMAIN),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET debe tener al menos 32 caracteres.'),
  SESSION_TTL_MINUTES: z.coerce.number().int().min(5).max(24 * 60).default(480),
  AUTH_MODE: z.enum(['demo', 'entra']).default('demo'),
  DEMO_ADMIN_EMAILS: z.string().default(''),
  ENTRA_TENANT_ID: z.string().default(''),
  ENTRA_CLIENT_ID: z.string().default(''),
  ENTRA_CLIENT_SECRET: z.string().default(''),
  ENTRA_REDIRECT_URI: z.string().default(''),
  ENTRA_ADMIN_ROLE: z.string().default('Admin'),
  TRUST_PROXY: boolish,
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  /** Solo pruebas automatizadas: desactiva rate limiting. Ignorado fuera de NODE_ENV=test. */
  DISABLE_RATE_LIMIT: boolish,
});

export type AppConfig = z.infer<typeof schema> & { demoAdmins: Set<string>; isProd: boolean };

const PLACEHOLDER_SECRET = 'reemplazar-por-un-valor-aleatorio-de-al-menos-32-caracteres';
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuración inválida: ${msg}`);
  }
  const c = parsed.data;
  const isProd = c.NODE_ENV === 'production';

  if (isProd) {
    if (c.AUTH_MODE === 'demo') {
      throw new Error('AUTH_MODE=demo no está permitido en producción. Configure Microsoft Entra ID (AUTH_MODE=entra).');
    }
    if (c.SESSION_SECRET === PLACEHOLDER_SECRET) {
      throw new Error('SESSION_SECRET contiene el valor de ejemplo. Genere un secreto aleatorio.');
    }
    if (!c.APP_BASE_URL.startsWith('https://')) {
      throw new Error('APP_BASE_URL debe usar HTTPS en producción.');
    }
  }
  if (c.AUTH_MODE === 'entra') {
    if (!GUID.test(c.ENTRA_TENANT_ID)) throw new Error('ENTRA_TENANT_ID debe ser el GUID del tenant de SUMIMSA (no "common"/"organizations").');
    if (!GUID.test(c.ENTRA_CLIENT_ID)) throw new Error('ENTRA_CLIENT_ID inválido.');
    if (!c.ENTRA_CLIENT_SECRET) throw new Error('ENTRA_CLIENT_SECRET es obligatorio en modo entra.');
    if (!c.ENTRA_REDIRECT_URI) throw new Error('ENTRA_REDIRECT_URI es obligatorio en modo entra.');
  }

  return {
    ...c,
    ALLOWED_EMAIL_DOMAIN: c.ALLOWED_EMAIL_DOMAIN.toLowerCase(),
    DISABLE_RATE_LIMIT: c.NODE_ENV === 'test' && c.DISABLE_RATE_LIMIT,
    demoAdmins: new Set(
      c.DEMO_ADMIN_EMAILS.split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ),
    isProd,
  };
}
