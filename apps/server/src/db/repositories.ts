import type { AdminFilters, AuditEntryDTO, EmployeeDTO, Role, StatsDTO, ToolDTO, ToolInput, EmployeeInput } from '@sumimsa/shared';
import { INFO_TYPE_RISK, type InfoType } from '@sumimsa/shared';
import { type DB, nowIso, tx } from './database';

/**
 * Repositorios: único punto de acceso a datos. Consultas SIEMPRE parametrizadas.
 * Para migrar a otra base (Azure SQL, PostgreSQL, Dataverse) se reimplementa este módulo
 * manteniendo las mismas firmas.
 */

type Row = Record<string, unknown>;
const s = (v: unknown) => String(v ?? '');
const n = (v: unknown) => Number(v ?? 0);

// ---------------------------------------------------------------- usuarios
export interface UserRow {
  id: number;
  email: string;
  displayName: string | null;
  role: Role;
}

export function upsertUser(db: DB, email: string, displayName: string | null, role: Role, externalId?: string): UserRow {
  const now = nowIso();
  db.prepare(
    `INSERT INTO users (email, display_name, external_id, role, created_at, last_login_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(email) DO UPDATE SET
       display_name = COALESCE(excluded.display_name, users.display_name),
       external_id  = COALESCE(excluded.external_id, users.external_id),
       role = excluded.role,
       last_login_at = excluded.last_login_at`,
  ).run(email, displayName, externalId ?? null, role, now, now);
  return getUserByEmail(db, email)!;
}

export function getUserByEmail(db: DB, email: string): UserRow | null {
  const r = db.prepare('SELECT id, email, display_name, role FROM users WHERE email = ?').get(email) as Row | undefined;
  return r ? { id: n(r.id), email: s(r.email), displayName: (r.display_name as string) ?? null, role: s(r.role) as Role } : null;
}

export function getUserById(db: DB, id: number): UserRow | null {
  const r = db.prepare('SELECT id, email, display_name, role FROM users WHERE id = ?').get(id) as Row | undefined;
  return r ? { id: n(r.id), email: s(r.email), displayName: (r.display_name as string) ?? null, role: s(r.role) as Role } : null;
}

// ---------------------------------------------------------------- sesiones
export function createSession(db: DB, idHash: string, userId: number, csrf: string, ttlMinutes: number): void {
  const now = new Date();
  db.prepare('INSERT INTO sessions (id_hash, user_id, csrf_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(
    idHash,
    userId,
    csrf,
    now.toISOString(),
    new Date(now.getTime() + ttlMinutes * 60_000).toISOString(),
  );
}

export function getSession(db: DB, idHash: string): { userId: number; csrf: string } | null {
  const r = db
    .prepare('SELECT user_id, csrf_token FROM sessions WHERE id_hash = ? AND expires_at > ?')
    .get(idHash, nowIso()) as Row | undefined;
  return r ? { userId: n(r.user_id), csrf: s(r.csrf_token) } : null;
}

export function deleteSession(db: DB, idHash: string): void {
  db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(idHash);
}

export function purgeExpired(db: DB): void {
  const now = nowIso();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  db.prepare('DELETE FROM auth_requests WHERE expires_at <= ?').run(now);
}

export function saveAuthRequest(db: DB, state: string, nonce: string, verifier: string): void {
  db.prepare('INSERT INTO auth_requests (state, nonce, verifier, expires_at) VALUES (?, ?, ?, ?)').run(
    state,
    nonce,
    verifier,
    new Date(Date.now() + 10 * 60_000).toISOString(),
  );
}

/** Consume (lee y elimina) una solicitud OIDC: protección contra reutilización del state. */
export function consumeAuthRequest(db: DB, state: string): { nonce: string; verifier: string } | null {
  return tx(db, () => {
    const r = db.prepare('SELECT nonce, verifier FROM auth_requests WHERE state = ? AND expires_at > ?').get(state, nowIso()) as
      | Row
      | undefined;
    db.prepare('DELETE FROM auth_requests WHERE state = ?').run(state);
    return r ? { nonce: s(r.nonce), verifier: s(r.verifier) } : null;
  });
}

// ---------------------------------------------------------------- empleados y herramientas
function mapTool(r: Row): ToolDTO {
  return {
    id: n(r.id),
    toolName: s(r.tool_name),
    provider: s(r.provider),
    usageDescription: s(r.usage_description),
    applicationArea: s(r.application_area),
    frequency: s(r.frequency) as ToolDTO['frequency'],
    infoType: s(r.info_type) as ToolDTO['infoType'],
    registeredAt: s(r.registered_at),
  };
}

function loadEmployee(db: DB, r: Row): EmployeeDTO {
  const id = n(r.id);
  const tools = (db.prepare('SELECT * FROM ai_tools WHERE employee_id = ? ORDER BY id').all(id) as Row[]).map(mapTool);
  const d = db
    .prepare("SELECT id, folio, version, accepted_at, pdf_sha256 FROM declarations WHERE employee_id = ? AND status = 'vigente'")
    .get(id) as Row | undefined;
  return {
    id,
    fullName: s(r.full_name),
    email: s(r.email),
    area: s(r.area),
    department: s(r.department),
    position: s(r.position),
    registeredAt: s(r.registered_at),
    updatedAt: s(r.updated_at),
    tools,
    declaration: d
      ? { id: n(d.id), folio: s(d.folio), version: s(d.version), acceptedAt: s(d.accepted_at), sha256: s(d.pdf_sha256) }
      : null,
    status: d ? 'firmada' : 'pendiente',
  };
}

export function getEmployeeByUser(db: DB, userId: number): EmployeeDTO | null {
  const r = db.prepare('SELECT * FROM employees WHERE user_id = ?').get(userId) as Row | undefined;
  return r ? loadEmployee(db, r) : null;
}

export function getEmployeeById(db: DB, id: number): EmployeeDTO | null {
  const r = db.prepare('SELECT * FROM employees WHERE id = ?').get(id) as Row | undefined;
  return r ? loadEmployee(db, r) : null;
}

/**
 * Crea o reemplaza el registro del colaborador y sus herramientas en una transacción.
 * Si ya existía una declaración vigente, se marca como "sustituida": el inventario cambió
 * y el colaborador debe firmar nuevamente.
 */
export function saveRegistration(
  db: DB,
  user: UserRow,
  employee: EmployeeInput,
  tools: ToolInput[],
): { employeeId: number; supersededFolio: string | null } {
  return tx(db, () => {
    const now = nowIso();
    const existing = db.prepare('SELECT id FROM employees WHERE user_id = ?').get(user.id) as Row | undefined;
    let employeeId: number;
    if (existing) {
      employeeId = n(existing.id);
      db.prepare('UPDATE employees SET full_name = ?, area = ?, department = ?, position = ?, updated_at = ? WHERE id = ?').run(
        employee.fullName,
        employee.area,
        employee.department,
        employee.position,
        now,
        employeeId,
      );
    } else {
      const res = db
        .prepare(
          'INSERT INTO employees (user_id, full_name, email, area, department, position, registered_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(user.id, employee.fullName, user.email, employee.area, employee.department, employee.position, now, now);
      employeeId = Number(res.lastInsertRowid);
    }

    // Conserva la fecha de registro original de herramientas que se mantienen.
    const previous = new Map(
      (db.prepare('SELECT tool_name, registered_at FROM ai_tools WHERE employee_id = ?').all(employeeId) as Row[]).map((r) => [
        s(r.tool_name).toLowerCase(),
        s(r.registered_at),
      ]),
    );
    db.prepare('DELETE FROM ai_tools WHERE employee_id = ?').run(employeeId);
    const insert = db.prepare(
      'INSERT INTO ai_tools (employee_id, tool_name, provider, usage_description, application_area, frequency, info_type, registered_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const t of tools) {
      insert.run(
        employeeId,
        t.toolName,
        t.provider,
        t.usageDescription,
        t.applicationArea,
        t.frequency,
        t.infoType,
        previous.get(t.toolName.toLowerCase()) ?? now,
      );
    }

    const vigente = db
      .prepare("SELECT id, folio FROM declarations WHERE employee_id = ? AND status = 'vigente'")
      .get(employeeId) as Row | undefined;
    if (vigente) {
      db.prepare("UPDATE declarations SET status = 'sustituida', superseded_at = ? WHERE id = ?").run(now, n(vigente.id));
    }
    return { employeeId, supersededFolio: vigente ? s(vigente.folio) : null };
  });
}

// ---------------------------------------------------------------- declaraciones
export interface NewDeclaration {
  folio: string;
  employeeId: number;
  version: string;
  acceptedAt: string;
  contentSha256: string;
  pdfSha256: string;
  pdf: Uint8Array;
  evidence: string;
}

export function insertDeclaration(db: DB, d: NewDeclaration): number {
  return tx(db, () => {
    const vigente = db.prepare("SELECT id FROM declarations WHERE employee_id = ? AND status = 'vigente'").get(d.employeeId);
    if (vigente) throw new Error('DECLARATION_ALREADY_SIGNED');
    const res = db
      .prepare(
        `INSERT INTO declarations (folio, employee_id, version, status, accepted_at, content_sha256, pdf_sha256, pdf, evidence)
         VALUES (?, ?, ?, 'vigente', ?, ?, ?, ?, ?)`,
      )
      .run(d.folio, d.employeeId, d.version, d.acceptedAt, d.contentSha256, d.pdfSha256, d.pdf, d.evidence);
    return Number(res.lastInsertRowid);
  });
}

export interface StoredDeclaration {
  id: number;
  folio: string;
  employeeId: number;
  status: string;
  acceptedAt: string;
  pdfSha256: string;
  contentSha256: string;
  pdf: Uint8Array;
}

export function getDeclaration(db: DB, id: number): StoredDeclaration | null {
  const r = db.prepare('SELECT * FROM declarations WHERE id = ?').get(id) as Row | undefined;
  if (!r) return null;
  return {
    id: n(r.id),
    folio: s(r.folio),
    employeeId: n(r.employee_id),
    status: s(r.status),
    acceptedAt: s(r.accepted_at),
    pdfSha256: s(r.pdf_sha256),
    contentSha256: s(r.content_sha256),
    pdf: r.pdf as Uint8Array,
  };
}

export function getDeclarationByFolio(db: DB, folio: string): StoredDeclaration | null {
  const r = db.prepare('SELECT id FROM declarations WHERE folio = ?').get(folio) as Row | undefined;
  return r ? getDeclaration(db, n(r.id)) : null;
}

// ---------------------------------------------------------------- administración
function escapeLike(v: string): string {
  return v.replace(/[\\%_]/g, (c) => '\\' + c);
}

/** Construye la cláusula WHERE con parámetros a partir de filtros validados. */
function filterClause(f: AdminFilters): { where: string; params: (string | number)[] } {
  const parts: string[] = [];
  const params: (string | number)[] = [];
  if (f.name) {
    parts.push("e.full_name LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLike(f.name.trim())}%`);
  }
  if (f.department) {
    parts.push('e.department = ?');
    params.push(f.department);
  }
  if (f.area) {
    parts.push('e.area = ?');
    params.push(f.area);
  }
  if (f.tool) {
    parts.push('EXISTS (SELECT 1 FROM ai_tools tf WHERE tf.employee_id = e.id AND tf.tool_name = ?)');
    params.push(f.tool);
  }
  if (f.status === 'firmada') {
    parts.push("EXISTS (SELECT 1 FROM declarations df WHERE df.employee_id = e.id AND df.status = 'vigente')");
  } else if (f.status === 'pendiente') {
    parts.push("NOT EXISTS (SELECT 1 FROM declarations df WHERE df.employee_id = e.id AND df.status = 'vigente')");
  }
  return { where: parts.length ? `WHERE ${parts.join(' AND ')}` : '', params };
}

export function listEmployees(db: DB, f: AdminFilters): EmployeeDTO[] {
  const { where, params } = filterClause(f);
  const rows = db.prepare(`SELECT e.* FROM employees e ${where} ORDER BY e.full_name LIMIT 5000`).all(...params) as Row[];
  return rows.map((r) => loadEmployee(db, r));
}

export function getStats(db: DB, f: AdminFilters): StatsDTO {
  const employees = listEmployees(db, f);
  const toolsFlat = employees.flatMap((e) => e.tools.map((t) => ({ ...t, department: e.department, area: e.area })));
  const signed = employees.filter((e) => e.status === 'firmada').length;

  const countBy = <T>(items: T[], key: (i: T) => string) => {
    const m = new Map<string, number>();
    for (const i of items) m.set(key(i), (m.get(key(i)) ?? 0) + 1);
    return [...m.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  };

  return {
    totalEmployees: employees.length,
    totalTools: toolsFlat.length,
    signedDeclarations: signed,
    pendingSignatures: employees.length - signed,
    sensitiveTools: toolsFlat.filter((t) => INFO_TYPE_RISK[t.infoType as InfoType] === 'alto').length,
    topTools: countBy(toolsFlat, (t) => t.toolName),
    toolsByDepartment: countBy(toolsFlat, (t) => t.department),
    employeesByArea: countBy(employees, (e) => e.area),
    infoTypes: countBy(toolsFlat, (t) => t.infoType),
  };
}

export function distinctToolNames(db: DB): string[] {
  return (db.prepare('SELECT DISTINCT tool_name FROM ai_tools ORDER BY tool_name').all() as Row[]).map((r) => s(r.tool_name));
}

// ---------------------------------------------------------------- auditoría
export function audit(db: DB, actor: UserRow | null, action: string, target?: string | null, details?: Record<string, unknown>): void {
  db.prepare('INSERT INTO audit_log (at, actor_id, actor, action, target, details) VALUES (?, ?, ?, ?, ?, ?)').run(
    nowIso(),
    actor?.id ?? null,
    actor?.email ?? 'sistema',
    action,
    target ?? null,
    details ? JSON.stringify(details) : null,
  );
}

export function listAudit(db: DB, limit = 200): AuditEntryDTO[] {
  return (db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?').all(Math.min(Math.max(limit, 1), 1000)) as Row[]).map((r) => ({
    id: n(r.id),
    at: s(r.at),
    actor: s(r.actor),
    action: s(r.action),
    target: (r.target as string) ?? null,
    details: (r.details as string) ?? null,
  }));
}
