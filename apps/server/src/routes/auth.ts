import { Router, type Request } from 'express';
import { demoLoginSchema, type MeResponse } from '@sumimsa/shared';
import type { AppConfig } from '../config/env';
import type { DB } from '../db/database';
import { audit, consumeAuthRequest, saveAuthRequest, upsertUser } from '../db/repositories';
import { endSession, startSession } from '../auth/session';
import { EntraAuth } from '../auth/entra';
import { HttpError, notFound } from '../utils/errors';
import { logger } from '../utils/logger';
import { limiter } from '../middleware/security';

export function authRouter(db: DB, cfg: AppConfig): Router {
  const r = Router();
  const authLimiter = limiter(cfg, { windowMs: 15 * 60_000, limit: 20 });
  const entra = cfg.AUTH_MODE === 'entra' ? new EntraAuth(cfg) : null;

  const me = (req: Request, csrf?: string): MeResponse => ({
    user: req.user
      ? { email: req.user.email, displayName: req.user.displayName, role: req.user.role, authMode: cfg.AUTH_MODE }
      : null,
    csrfToken: csrf ?? req.csrfToken ?? null,
    authMode: cfg.AUTH_MODE,
    allowedDomain: cfg.ALLOWED_EMAIL_DOMAIN,
  });

  r.get('/me', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(me(req));
  });

  /**
   * Acceso DEMOSTRATIVO (solo desarrollo): valida el dominio institucional pero NO verifica identidad.
   * La configuración impide habilitarlo con NODE_ENV=production.
   */
  r.post('/demo-login', authLimiter, (req, res) => {
    if (cfg.AUTH_MODE !== 'demo') throw notFound();
    const { email } = demoLoginSchema(cfg.ALLOWED_EMAIL_DOMAIN).parse(req.body);
    const role = cfg.demoAdmins.has(email) ? 'admin' : 'employee';
    const user = upsertUser(db, email, null, role);
    const csrf = startSession(db, cfg, req, res, user);
    req.user = user;
    audit(db, user, 'auth.login', null, { method: 'demo', role });
    res.json(me(req, csrf));
  });

  r.post('/logout', (req, res) => {
    if (req.user) audit(db, req.user, 'auth.logout');
    endSession(db, cfg, req, res);
    res.json({ ok: true, redirect: entra ? entra.logoutUrl(cfg.APP_BASE_URL) : null });
  });

  // ---- Microsoft Entra ID (producción) ----
  r.get('/login', authLimiter, async (_req, res, next) => {
    try {
      if (!entra) throw notFound();
      const { url, state, nonce, verifier } = await entra.buildLoginUrl();
      saveAuthRequest(db, state, nonce, verifier);
      res.redirect(url);
    } catch (err) {
      next(err);
    }
  });

  r.get('/callback', authLimiter, async (req, res, next) => {
    try {
      if (!entra) throw notFound();
      const state = typeof req.query.state === 'string' ? req.query.state : '';
      const code = typeof req.query.code === 'string' ? req.query.code : '';
      if (!state || !code) throw new HttpError(400, 'Respuesta de autenticación incompleta.');
      const pending = consumeAuthRequest(db, state);
      if (!pending) throw new HttpError(400, 'La sesión de autenticación expiró. Intente nuevamente.');
      const identity = await entra.redeemCode(code, pending.verifier, pending.nonce);
      const user = upsertUser(db, identity.email, identity.displayName, identity.isAdmin ? 'admin' : 'employee', identity.oid);
      startSession(db, cfg, req, res, user);
      audit(db, user, 'auth.login', null, { method: 'entra', role: user.role });
      res.redirect(cfg.APP_BASE_URL + '/');
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('ENTRA_')) {
        logger.warn('entra_login_rejected', { reason: err.message });
        res.redirect(cfg.APP_BASE_URL + '/acceso?error=no_autorizado');
        return;
      }
      next(err);
    }
  });

  return r;
}
