import type { NextFunction, Request, Response } from 'express';
import type { AppConfig } from '../config/env';
import type { DB } from '../db/database';
import { createSession, deleteSession, getSession, getUserById, type UserRow } from '../db/repositories';
import { randomToken, safeEqual, sha256Hex } from '../utils/crypto';
import { forbidden, unauthorized } from '../utils/errors';
import type { Role } from '@sumimsa/shared';

/**
 * Sesiones del lado del servidor:
 *  - Cookie httpOnly + SameSite=Lax (+ Secure y prefijo __Host- en producción).
 *  - En la base se guarda solo el SHA-256 del identificador (una fuga de la BD no permite secuestrar sesiones).
 *  - Token CSRF por sesión (patrón synchronizer token), enviado en el encabezado X-CSRF-Token.
 *  - Rotación del identificador al iniciar sesión (previene fijación de sesión).
 */

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserRow;
      csrfToken?: string;
      sessionIdHash?: string;
    }
  }
}

export const cookieName = (cfg: AppConfig) => (cfg.isProd ? '__Host-sumimsa_sid' : 'sumimsa_sid');

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) {
      const v = part.slice(idx + 1).trim();
      return /^[A-Za-z0-9_-]{20,100}$/.test(v) ? v : null;
    }
  }
  return null;
}

export function startSession(db: DB, cfg: AppConfig, req: Request, res: Response, user: UserRow): string {
  // Elimina cualquier sesión previa del navegador (rotación).
  const old = readCookie(req, cookieName(cfg));
  if (old) deleteSession(db, sha256Hex(old));

  const sid = randomToken(32);
  const csrf = randomToken(32);
  createSession(db, sha256Hex(sid), user.id, csrf, cfg.SESSION_TTL_MINUTES);
  res.cookie(cookieName(cfg), sid, {
    httpOnly: true,
    secure: cfg.isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: cfg.SESSION_TTL_MINUTES * 60_000,
  });
  return csrf;
}

export function endSession(db: DB, cfg: AppConfig, req: Request, res: Response): void {
  if (req.sessionIdHash) deleteSession(db, req.sessionIdHash);
  res.clearCookie(cookieName(cfg), { httpOnly: true, secure: cfg.isProd, sameSite: 'lax', path: '/' });
}

/** Carga el usuario de la sesión si existe (no exige autenticación). */
export function sessionLoader(db: DB, cfg: AppConfig) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const sid = readCookie(req, cookieName(cfg));
    if (sid) {
      const hash = sha256Hex(sid);
      const session = getSession(db, hash);
      if (session) {
        const user = getUserById(db, session.userId);
        if (user) {
          req.user = user;
          req.csrfToken = session.csrf;
          req.sessionIdHash = hash;
        }
      }
    }
    next();
  };
}

export const requireAuth = (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user) return next(unauthorized());
  next();
};

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Verificación CSRF para métodos que modifican estado en peticiones autenticadas. */
export const csrfProtection = (req: Request, _res: Response, next: NextFunction) => {
  if (SAFE_METHODS.has(req.method) || !req.user) return next();
  const header = req.get('x-csrf-token') ?? '';
  if (!req.csrfToken || !safeEqual(header, req.csrfToken)) {
    return next(forbidden('Token de seguridad (CSRF) inválido o ausente. Recargue la página.'));
  }
  next();
};
