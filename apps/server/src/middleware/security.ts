import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { rateLimit, type Options } from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';
import { flattenIssues } from '@sumimsa/shared';
import type { AppConfig } from '../config/env';
import { HttpError } from '../utils/errors';
import { logger } from '../utils/logger';

/** Encabezados de seguridad (CSP estricta, HSTS, nosniff, frame-ancestors, etc.). */
export function securityHeaders(cfg: AppConfig) {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'"],
        'img-src': ["'self'", 'data:', 'blob:'],
        'font-src': ["'self'"],
        'connect-src': ["'self'"],
        'worker-src': ["'self'", 'blob:'],
        'frame-src': ["'self'", 'blob:'],
        'frame-ancestors': ["'none'"],
        'object-src': ["'none'"],
        'base-uri': ["'self'"],
        'form-action': ["'self'", 'https://login.microsoftonline.com'],
        'upgrade-insecure-requests': cfg.isProd ? [] : null,
      },
    },
    strictTransportSecurity: cfg.isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false,
  });
}

export function requestContext(req: Request, res: Response, next: NextFunction) {
  const id = randomUUID();
  res.locals.requestId = id;
  res.setHeader('X-Request-Id', id);
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    logger.info('http', {
      rid: id,
      method: req.method,
      path: req.path, // sin query string: puede contener filtros con nombres
      status: res.statusCode,
      ms: Number((process.hrtime.bigint() - start) / 1_000_000n),
    });
  });
  next();
}

/** Las peticiones que modifican estado deben ser JSON (impide CSRF vía formularios HTML simples). */
export function requireJsonForMutations(allowed: string[] = []) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !allowed.includes(req.path)) {
      if (!req.is('application/json')) return next(new HttpError(415, 'El contenido debe enviarse como JSON.'));
    }
    next();
  };
}

export function limiter(cfg: AppConfig, opts: Partial<Options>) {
  return rateLimit({
    windowMs: 15 * 60_000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => cfg.DISABLE_RATE_LIMIT,
    handler: (_req, res) => {
      res.status(429).json({ error: 'Demasiadas solicitudes. Espere unos minutos e intente de nuevo.' });
    },
    ...opts,
  });
}

/** Manejo centralizado de errores: nunca expone trazas ni detalles internos al cliente. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.publicMessage, ...(err.fields ? { fields: err.fields } : {}) });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'Revise los datos capturados.', fields: flattenIssues(err) });
    return;
  }
  const e = err as { type?: string; status?: number };
  if (e?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Solicitud con formato inválido.' });
    return;
  }
  if (e?.type === 'entity.too.large') {
    res.status(413).json({ error: 'La solicitud excede el tamaño permitido.' });
    return;
  }
  logger.error('unhandled_error', {
    rid: res.locals.requestId,
    error: err instanceof Error ? err.message : 'unknown',
  });
  res.status(500).json({ error: 'Ocurrió un error inesperado. Intente más tarde.', requestId: res.locals.requestId });
}
