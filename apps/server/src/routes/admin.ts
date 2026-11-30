import express, { Router } from 'express';
import { AREAS, DEPARTMENTS, adminFilterSchema, type EmployeeDTO } from '@sumimsa/shared';
import type { DB } from '../db/database';
import { audit, distinctToolNames, getDeclaration, getEmployeeById, getStats, listAudit, listEmployees } from '../db/repositories';
import { requireRole } from '../auth/session';
import { badRequest, notFound } from '../utils/errors';
import { sha256Hex } from '../utils/crypto';
import { sendPdf } from './registration';

/** Neutraliza inyección de fórmulas en CSV (Excel/Power BI) y escapa comillas. */
export function csvCell(value: unknown): string {
  let v = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return `"${v.replace(/"/g, '""')}"`;
}

function toCsv(employees: EmployeeDTO[]): string {
  const header = [
    'Colaborador', 'Correo', 'Área', 'Departamento', 'Puesto', 'Fecha registro', 'Estado declaración', 'Folio', 'Fecha aceptación',
    'Herramienta', 'Proveedor', 'Uso laboral', 'Área de aplicación', 'Frecuencia', 'Tipo de información', 'Fecha registro herramienta',
  ];
  const rows = employees.flatMap((e) =>
    (e.tools.length ? e.tools : [null]).map((t) =>
      [
        e.fullName, e.email, e.area, e.department, e.position, e.registeredAt, e.status, e.declaration?.folio ?? '', e.declaration?.acceptedAt ?? '',
        t?.toolName ?? '', t?.provider ?? '', t?.usageDescription ?? '', t?.applicationArea ?? '', t?.frequency ?? '', t?.infoType ?? '', t?.registeredAt ?? '',
      ]
        .map(csvCell)
        .join(','),
    ),
  );
  return '﻿' + [header.map(csvCell).join(','), ...rows].join('\r\n');
}

const parseId = (v: string) => {
  const id = Number(v);
  if (!Number.isInteger(id) || id <= 0) throw badRequest('Identificador inválido.');
  return id;
};

export function adminRouter(db: DB): Router {
  const r = Router();
  r.use(requireRole('admin'));
  r.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, private');
    next();
  });

  r.get('/filters', (_req, res) => {
    res.json({ areas: AREAS, departments: DEPARTMENTS, tools: distinctToolNames(db) });
  });

  r.get('/stats', (req, res) => {
    res.json(getStats(db, adminFilterSchema.parse(req.query)));
  });

  r.get('/employees', (req, res) => {
    const filters = adminFilterSchema.parse(req.query);
    const employees = listEmployees(db, filters);
    audit(db, req.user!, 'admin.consultar_colaboradores', null, { resultados: employees.length, filtros: Object.keys(filters) });
    res.json({ employees });
  });

  r.get('/employees/:id', (req, res) => {
    const e = getEmployeeById(db, parseId(req.params.id));
    if (!e) throw notFound();
    audit(db, req.user!, 'admin.ver_colaborador', `employee:${e.id}`);
    res.json({ employee: e });
  });

  r.get('/declarations/:id/pdf', (req, res) => {
    const d = getDeclaration(db, parseId(req.params.id));
    if (!d) throw notFound();
    const download = req.query.download === '1';
    audit(db, req.user!, download ? 'admin.descargar_declaracion' : 'admin.ver_declaracion', d.folio);
    sendPdf(res, d.pdf, `${d.folio}.pdf`, download);
  });

  /** Verifica que el PDF almacenado no haya sido alterado (hash recalculado vs. hash registrado). */
  r.get('/declarations/:id/verify', (req, res) => {
    const d = getDeclaration(db, parseId(req.params.id));
    if (!d) throw notFound();
    const actual = sha256Hex(d.pdf);
    res.json({ folio: d.folio, status: d.status, expected: d.pdfSha256, actual, intact: actual === d.pdfSha256 });
  });

  /** Verifica un PDF externo (p. ej., una copia descargada) contra los registros del sistema. */
  r.post('/verify', express.raw({ type: 'application/pdf', limit: '5mb' }), (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw badRequest('Adjunte un archivo PDF.');
    const hash = sha256Hex(req.body);
    const row = db.prepare('SELECT id, folio, status, accepted_at FROM declarations WHERE pdf_sha256 = ?').get(hash) as
      | { id: number; folio: string; status: string; accepted_at: string }
      | undefined;
    audit(db, req.user!, 'admin.verificar_pdf', row?.folio ?? null, { coincide: Boolean(row) });
    res.json(row ? { valid: true, folio: row.folio, status: row.status, acceptedAt: row.accepted_at, sha256: hash } : { valid: false, sha256: hash });
  });

  r.get('/export.csv', (req, res) => {
    const filters = adminFilterSchema.parse(req.query);
    const employees = listEmployees(db, filters);
    audit(db, req.user!, 'admin.exportar_csv', null, { registros: employees.length });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="inventario-uso-ia.csv"');
    res.send(toCsv(employees));
  });

  r.get('/audit', (req, res) => {
    const limit = Number(req.query.limit ?? 200);
    res.json({ entries: listAudit(db, Number.isFinite(limit) ? limit : 200) });
  });

  return r;
}
