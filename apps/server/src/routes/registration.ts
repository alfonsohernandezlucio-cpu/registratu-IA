import { Router, type Request, type Response } from 'express';
import { registrationSchema, signatureSchema } from '@sumimsa/shared';
import type { AppConfig } from '../config/env';
import type { DB } from '../db/database';
import { audit, getDeclaration, getEmployeeByUser, saveRegistration } from '../db/repositories';
import { requireAuth } from '../auth/session';
import { badRequest, notFound } from '../utils/errors';
import { hmacHex } from '../utils/crypto';
import { buildDeclarationPdf } from '../services/pdf';
import { signDeclaration } from '../services/declarations';
import { limiter } from '../middleware/security';

export function sendPdf(res: Response, pdf: Uint8Array, filename: string, download: boolean) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${filename.replace(/[^A-Za-z0-9._-]/g, '_')}"`);
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(Buffer.from(pdf));
}

export const authLabel = (cfg: AppConfig) =>
  cfg.AUTH_MODE === 'entra' ? 'Microsoft Entra ID (cuenta corporativa SUMIMSA)' : 'Acceso demostrativo por correo institucional (sin verificación de identidad)';

export function registrationRouter(db: DB, cfg: AppConfig): Router {
  const r = Router();
  r.use(requireAuth);
  const signLimiter = limiter(cfg, { windowMs: 60 * 60_000, limit: 10, keyGenerator: (req: Request) => `u${req.user?.id}` });

  r.get('/registration', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ employee: getEmployeeByUser(db, req.user!.id) });
  });

  r.put('/registration', (req, res) => {
    const input = registrationSchema.parse(req.body);
    const { supersededFolio } = saveRegistration(db, req.user!, input.employee, input.tools);
    audit(db, req.user!, 'registro.guardar', null, { herramientas: input.tools.length, declaracionSustituida: supersededFolio });
    res.json({ employee: getEmployeeByUser(db, req.user!.id), supersededFolio });
  });

  /** Vista previa (sin firma) con los datos actuales del colaborador. */
  r.get('/declaration/preview.pdf', async (req, res, next) => {
    try {
      const employee = getEmployeeByUser(db, req.user!.id);
      if (!employee) throw notFound('Primero complete y confirme su registro.');
      const pdf = await buildDeclarationPdf({
        employee,
        folio: null,
        acceptedAt: null,
        contentSha256: null,
        signaturePng: null,
        authMethod: authLabel(cfg),
      });
      sendPdf(res, pdf, 'declaracion-vista-previa.pdf', false);
    } catch (err) {
      next(err);
    }
  });

  r.post('/declaration/sign', signLimiter, async (req, res, next) => {
    try {
      const input = signatureSchema.parse(req.body);
      const employee = getEmployeeByUser(db, req.user!.id);
      if (!employee) throw badRequest('Primero complete y confirme su registro.');
      const result = await signDeclaration(db, employee, input.signaturePng, {
        authMethod: authLabel(cfg),
        // Se guarda un HMAC de la IP (seudonimización), no la IP en claro.
        ipHash: hmacHex(cfg.SESSION_SECRET, req.ip ?? ''),
        userAgent: req.get('user-agent') ?? '',
      });
      audit(db, req.user!, 'declaracion.firmar', result.folio, { sha256: result.pdfSha256 });
      res.status(201).json({ ...result, employee: getEmployeeByUser(db, req.user!.id) });
    } catch (err) {
      next(err);
    }
  });

  r.get('/declaration/pdf', (req, res) => {
    const employee = getEmployeeByUser(db, req.user!.id);
    if (!employee?.declaration) throw notFound('No cuenta con una declaración firmada vigente.');
    const d = getDeclaration(db, employee.declaration.id);
    if (!d || d.employeeId !== employee.id) throw notFound();
    const download = req.query.download === '1';
    if (download) audit(db, req.user!, 'declaracion.descargar', d.folio);
    sendPdf(res, d.pdf, `${d.folio}.pdf`, download);
  });

  return r;
}
