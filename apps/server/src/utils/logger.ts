/**
 * Logger estructurado (JSON) minimalista.
 * Política: NO registrar correos, nombres, firmas, contenido de formularios, cookies ni tokens.
 * Solo metadatos técnicos (id de petición, método, ruta sin query, estado, duración).
 */
type Level = 'debug' | 'info' | 'warn' | 'error';
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

let current: Level = 'info';
let silent = false;

export function configureLogger(level: Level, isTest = false): void {
  current = level;
  silent = isTest;
}

const SENSITIVE_KEYS = /(email|correo|name|nombre|signature|firma|token|secret|password|cookie|authorization)/i;

function sanitize(meta: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) out[k] = SENSITIVE_KEYS.test(k) ? '[REDACTED]' : v;
  return out;
}

function write(level: Level, msg: string, meta: Record<string, unknown> = {}): void {
  if (silent || ORDER[level] < ORDER[current]) return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...sanitize(meta) });
  (level === 'error' || level === 'warn' ? process.stderr : process.stdout).write(line + '\n');
}

export const logger = {
  debug: (m: string, meta?: Record<string, unknown>) => write('debug', m, meta),
  info: (m: string, meta?: Record<string, unknown>) => write('info', m, meta),
  warn: (m: string, meta?: Record<string, unknown>) => write('warn', m, meta),
  error: (m: string, meta?: Record<string, unknown>) => write('error', m, meta),
};
