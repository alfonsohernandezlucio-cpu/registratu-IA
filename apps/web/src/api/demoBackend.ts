/**
 * MODO DE DEMOSTRACIÓN ESTÁTICA (solo se incluye cuando VITE_STATIC_DEMO=true).
 *
 * Emula la API del servidor dentro del navegador para publicar la aplicación en un hosting estático
 * (GitHub Pages) sin backend. Reutiliza los mismos esquemas de validación y el mismo generador de PDF.
 * Los datos son FICTICIOS y se guardan únicamente en el navegador de cada persona (localStorage).
 * NO ofrece seguridad real: no hay autenticación, todo es manipulable por el usuario. Solo para demostración.
 */
import {
  AREAS,
  DECLARATION_PARAGRAPHS,
  DECLARATION_TITLE,
  DECLARATION_VERSION,
  DEPARTMENTS,
  INFO_TYPE_RISK,
  adminFilterSchema,
  demoLoginSchema,
  flattenIssues,
  registrationSchema,
  signatureSchema,
  type AdminFilters,
  type AuditEntryDTO,
  type EmployeeDTO,
  type MeResponse,
  type StatsDTO,
  type ToolDTO,
} from '@sumimsa/shared';
import { DEMO_ADMIN_EMAIL, DEMO_PEOPLE } from '@sumimsa/shared/demo-data';
import { buildDeclarationPdf } from '@sumimsa/shared/pdf';
import { ZodError } from 'zod';

const KEY = 'registratu-ia-demo-v1';
const DOMAIN = 'sumimsa.com.mx';
const AUTH_LABEL = 'Demostración estática en navegador (sin verificación de identidad)';

interface Decl {
  id: number;
  folio: string;
  employeeId: number;
  status: 'vigente' | 'sustituida';
  acceptedAt: string;
  contentSha256: string;
  pdfSha256: string;
  pdfB64: string;
}
interface Emp {
  id: number;
  userEmail: string;
  fullName: string;
  email: string;
  area: string;
  department: string;
  position: string;
  registeredAt: string;
  updatedAt: string;
  tools: ToolDTO[];
}
interface State {
  v: 1;
  session: string | null;
  csrf: string | null;
  employees: Emp[];
  declarations: Decl[];
  audit: AuditEntryDTO[];
  seq: number;
}

let state: State;

// ------------------------------------------------------------------ utilidades
const now = () => new Date().toISOString();
const nextId = () => ++state.seq;
const rnd = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');

async function sha256(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
const toB64 = (u: Uint8Array) => {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* almacenamiento no disponible: la demo sigue funcionando en memoria */
  }
}

class HttpErr extends Error {
  constructor(
    public status: number,
    msg: string,
    public fields?: Record<string, string>,
  ) {
    super(msg);
  }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const pdfResponse = (bytes: Uint8Array) => new Response(bytes as BodyInit, { status: 200, headers: { 'Content-Type': 'application/pdf' } });

function audit(action: string, target: string | null = null, details?: Record<string, unknown>) {
  state.audit.unshift({ id: nextId(), at: now(), actor: state.session ?? 'sistema', action, target, details: details ? JSON.stringify(details) : null });
  state.audit = state.audit.slice(0, 500);
}

function toDTO(e: Emp): EmployeeDTO {
  const d = state.declarations.find((x) => x.employeeId === e.id && x.status === 'vigente');
  const { userEmail: _u, ...rest } = e;
  return {
    ...rest,
    declaration: d ? { id: d.id, folio: d.folio, version: DECLARATION_VERSION, acceptedAt: d.acceptedAt, sha256: d.pdfSha256 } : null,
    status: d ? 'firmada' : 'pendiente',
  };
}

const role = (email: string) => (email === DEMO_ADMIN_EMAIL ? 'admin' : 'employee');
const me = (): MeResponse => ({
  user: state.session ? { email: state.session, displayName: null, role: role(state.session), authMode: 'demo' } : null,
  csrfToken: state.csrf,
  authMode: 'demo',
  allowedDomain: DOMAIN,
});
const requireUser = () => {
  if (!state.session) throw new HttpErr(401, 'Debe iniciar sesión.');
  return state.session;
};
const requireAdmin = () => {
  if (role(requireUser()) !== 'admin') throw new HttpErr(403, 'No tiene permisos para realizar esta acción.');
};
const myEmployee = () => state.employees.find((e) => e.userEmail === requireUser()) ?? null;

// ------------------------------------------------------------------ firma y PDF
function syntheticSignature(seed: number): string {
  const c = document.createElement('canvas');
  c.width = 520;
  c.height = 160;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#0b2a4a';
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.beginPath();
  const a = 1 + (seed % 5) * 0.37;
  const b = 2 + (seed % 3) * 0.51;
  for (let t = 0; t <= 1; t += 0.002) {
    const x = 30 + t * 460;
    const y = 80 + Math.sin(t * Math.PI * 2 * (3 + a)) * 35 * Math.sin(t * Math.PI * b) + Math.cos(t * 40 + seed) * 8;
    if (t === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.moveTo(60, 130);
  g.lineTo(360, 128);
  g.stroke();
  return c.toDataURL('image/png');
}

function canonical(e: EmployeeDTO, acceptedAt: string) {
  return JSON.stringify({
    documento: { titulo: DECLARATION_TITLE, version: DECLARATION_VERSION, texto: DECLARATION_PARAGRAPHS },
    colaborador: { nombre: e.fullName, correo: e.email, area: e.area, departamento: e.department, puesto: e.position, registro: e.registeredAt },
    herramientas: e.tools.map((t) => [t.toolName, t.provider, t.usageDescription, t.applicationArea, t.frequency, t.infoType, t.registeredAt]),
    aceptacion: acceptedAt,
  });
}

async function sign(emp: Emp, signatureDataUrl: string): Promise<Decl> {
  const dto = toDTO(emp);
  if (dto.declaration) throw new HttpErr(409, 'Su declaración vigente ya está firmada.');
  const sig = fromB64(signatureDataUrl.slice('data:image/png;base64,'.length));
  if (sig.length < 800) throw new HttpErr(400, 'La firma está vacía o es demasiado simple. Dibuje su firma en el recuadro.');
  const acceptedAt = now();
  const folio = `SUM-IA-${new Date().getFullYear()}-${rnd(4).toUpperCase()}`;
  const contentSha256 = await sha256(canonical(dto, acceptedAt));
  const pdf = await buildDeclarationPdf({ employee: dto, folio, acceptedAt, contentSha256, signaturePng: sig, authMethod: AUTH_LABEL });
  const d: Decl = { id: nextId(), folio, employeeId: emp.id, status: 'vigente', acceptedAt, contentSha256, pdfSha256: await sha256(pdf), pdfB64: toB64(pdf) };
  state.declarations.push(d);
  return d;
}

// ------------------------------------------------------------------ administración
function filterEmployees(f: AdminFilters): EmployeeDTO[] {
  return state.employees
    .map(toDTO)
    .filter((e) => !f.name || e.fullName.toLowerCase().includes(f.name.trim().toLowerCase()))
    .filter((e) => !f.department || e.department === f.department)
    .filter((e) => !f.area || e.area === f.area)
    .filter((e) => !f.tool || e.tools.some((t) => t.toolName === f.tool))
    .filter((e) => !f.status || e.status === f.status)
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
}

function stats(f: AdminFilters): StatsDTO {
  const emps = filterEmployees(f);
  const tools = emps.flatMap((e) => e.tools.map((t) => ({ ...t, department: e.department })));
  const countBy = <T,>(items: T[], key: (i: T) => string) => {
    const m = new Map<string, number>();
    for (const i of items) m.set(key(i), (m.get(key(i)) ?? 0) + 1);
    return [...m].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  };
  const signed = emps.filter((e) => e.status === 'firmada').length;
  return {
    totalEmployees: emps.length,
    totalTools: tools.length,
    signedDeclarations: signed,
    pendingSignatures: emps.length - signed,
    sensitiveTools: tools.filter((t) => INFO_TYPE_RISK[t.infoType] === 'alto').length,
    topTools: countBy(tools, (t) => t.toolName),
    toolsByDepartment: countBy(tools, (t) => t.department),
    employeesByArea: countBy(emps, (e) => e.area),
    infoTypes: countBy(tools, (t) => t.infoType),
  };
}

function csv(emps: EmployeeDTO[]): string {
  const cell = (v: unknown) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const head = ['Colaborador', 'Correo', 'Área', 'Departamento', 'Puesto', 'Estado', 'Folio', 'Herramienta', 'Proveedor', 'Uso laboral', 'Área de aplicación', 'Frecuencia', 'Tipo de información'];
  const rows = emps.flatMap((e) =>
    e.tools.map((t) =>
      [e.fullName, e.email, e.area, e.department, e.position, e.status, e.declaration?.folio ?? '', t.toolName, t.provider, t.usageDescription, t.applicationArea, t.frequency, t.infoType].map(cell).join(','),
    ),
  );
  return '﻿' + [head.map(cell).join(','), ...rows].join('\r\n');
}

// ------------------------------------------------------------------ enrutador
async function handle(method: string, path: string, query: URLSearchParams, body: unknown): Promise<Response> {
  if (path === '/api/auth/me') return json(200, me());
  if (path === '/api/auth/demo-login' && method === 'POST') {
    const { email } = demoLoginSchema(DOMAIN).parse(body);
    state.session = email;
    state.csrf = rnd(16);
    audit('auth.login', null, { method: 'demo-estatica', role: role(email) });
    return json(200, me());
  }
  if (path === '/api/auth/logout' && method === 'POST') {
    if (state.session) audit('auth.logout');
    state.session = null;
    state.csrf = null;
    return json(200, { ok: true, redirect: null });
  }

  if (path === '/api/registration' && method === 'GET') {
    requireUser();
    const e = myEmployee();
    return json(200, { employee: e ? toDTO(e) : null });
  }
  if (path === '/api/registration' && method === 'PUT') {
    const email = requireUser();
    const input = registrationSchema.parse(body);
    const t = now();
    let e = myEmployee();
    if (!e) {
      e = { id: nextId(), userEmail: email, email, registeredAt: t, updatedAt: t, tools: [], ...input.employee };
      state.employees.push(e);
    } else Object.assign(e, input.employee, { updatedAt: t });
    const prev = new Map(e.tools.map((x) => [x.toolName.toLowerCase(), x.registeredAt]));
    e.tools = input.tools.map((x) => ({ id: nextId(), ...x, registeredAt: prev.get(x.toolName.toLowerCase()) ?? t }));
    const vig = state.declarations.find((d) => d.employeeId === e!.id && d.status === 'vigente');
    if (vig) vig.status = 'sustituida';
    audit('registro.guardar', null, { herramientas: input.tools.length, declaracionSustituida: vig?.folio ?? null });
    return json(200, { employee: toDTO(e), supersededFolio: vig?.folio ?? null });
  }
  if (path === '/api/declaration/preview.pdf') {
    requireUser();
    const e = myEmployee();
    if (!e) throw new HttpErr(404, 'Primero complete y confirme su registro.');
    return pdfResponse(await buildDeclarationPdf({ employee: toDTO(e), folio: null, acceptedAt: null, contentSha256: null, signaturePng: null, authMethod: AUTH_LABEL }));
  }
  if (path === '/api/declaration/sign' && method === 'POST') {
    requireUser();
    const input = signatureSchema.parse(body);
    const e = myEmployee();
    if (!e) throw new HttpErr(400, 'Primero complete y confirme su registro.');
    const d = await sign(e, input.signaturePng);
    audit('declaracion.firmar', d.folio, { sha256: d.pdfSha256 });
    return json(201, { id: d.id, folio: d.folio, pdfSha256: d.pdfSha256, acceptedAt: d.acceptedAt, employee: toDTO(e) });
  }
  if (path === '/api/declaration/pdf') {
    requireUser();
    const e = myEmployee();
    const d = e && state.declarations.find((x) => x.employeeId === e.id && x.status === 'vigente');
    if (!d) throw new HttpErr(404, 'No cuenta con una declaración firmada vigente.');
    if (query.get('download') === '1') audit('declaracion.descargar', d.folio);
    return pdfResponse(fromB64(d.pdfB64));
  }

  if (path.startsWith('/api/admin/')) {
    requireAdmin();
    const f = adminFilterSchema.parse(Object.fromEntries(query));
    if (path === '/api/admin/filters') return json(200, { areas: AREAS, departments: DEPARTMENTS, tools: [...new Set(state.employees.flatMap((e) => e.tools.map((t) => t.toolName)))].sort() });
    if (path === '/api/admin/stats') return json(200, stats(f));
    if (path === '/api/admin/employees') {
      const list = filterEmployees(f);
      audit('admin.consultar_colaboradores', null, { resultados: list.length });
      return json(200, { employees: list });
    }
    if (path === '/api/admin/export.csv') {
      const list = filterEmployees(f);
      audit('admin.exportar_csv', null, { registros: list.length });
      return new Response(csv(list), { status: 200, headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
    }
    if (path === '/api/admin/audit') return json(200, { entries: state.audit.slice(0, 300) });
    const m = /^\/api\/admin\/declarations\/(\d+)\/(pdf|verify)$/.exec(path);
    if (m) {
      const d = state.declarations.find((x) => x.id === Number(m[1]));
      if (!d) throw new HttpErr(404, 'Recurso no encontrado.');
      const bytes = fromB64(d.pdfB64);
      if (m[2] === 'pdf') {
        audit(query.get('download') === '1' ? 'admin.descargar_declaracion' : 'admin.ver_declaracion', d.folio);
        return pdfResponse(bytes);
      }
      const actual = await sha256(bytes);
      return json(200, { folio: d.folio, status: d.status, expected: d.pdfSha256, actual, intact: actual === d.pdfSha256 });
    }
  }
  throw new HttpErr(404, 'Recurso no encontrado.');
}

async function seed(): Promise<State> {
  state = { v: 1, session: null, csrf: null, employees: [], declarations: [], audit: [], seq: 0 };
  let i = 0;
  for (const p of DEMO_PEOPLE) {
    i++;
    const t = new Date(Date.now() - (DEMO_PEOPLE.length - i) * 86_400_000).toISOString();
    const e: Emp = { id: nextId(), userEmail: p.email, email: p.email, registeredAt: t, updatedAt: t, ...p.employee, tools: p.tools.map((x) => ({ id: nextId(), ...x, registeredAt: t })) };
    state.employees.push(e);
    if (p.sign) await sign(e, syntheticSignature(i));
  }
  state.audit.push({ id: nextId(), at: now(), actor: 'sistema', action: 'sistema.seed', target: null, details: JSON.stringify({ registros: DEMO_PEOPLE.length }) });
  return state;
}

export async function resetDemo(): Promise<void> {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* sin almacenamiento */
  }
  await seed();
  save();
}

export async function installDemoBackend(): Promise<void> {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as State) : null;
    state = parsed?.v === 1 ? parsed : await seed();
  } catch {
    state = await seed();
  }
  save();

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.href);
    const idx = url.pathname.indexOf('/api/');
    if (idx < 0) return realFetch(input, init);
    const path = url.pathname.slice(idx);
    const method = (init?.method ?? 'GET').toUpperCase();
    let body: unknown;
    try {
      body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    } catch {
      return json(400, { error: 'Solicitud con formato inválido.' });
    }
    try {
      const res = await handle(method, path, url.searchParams, body);
      save();
      return res;
    } catch (err) {
      if (err instanceof ZodError) return json(400, { error: 'Revise los datos capturados.', fields: flattenIssues(err) });
      if (err instanceof HttpErr) return json(err.status, { error: err.message, ...(err.fields ? { fields: err.fields } : {}) });
      return json(500, { error: 'Ocurrió un error inesperado en la demostración.' });
    }
  };
}
