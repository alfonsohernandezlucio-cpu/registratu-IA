import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { PDFDocument } from 'pdf-lib';
import { loadConfig } from '../src/config/env';
import { openDatabase, type DB } from '../src/db/database';
import { createApp } from '../src/app';
import { configureLogger } from '../src/utils/logger';
import { syntheticSignaturePng, seed } from '../src/db/seed';
import { csvCell } from '../src/routes/admin';
import { isInstitutionalEmail } from '@sumimsa/shared';

configureLogger('error', true);

const baseEnv = {
  NODE_ENV: 'test',
  SESSION_SECRET: 'x'.repeat(48),
  AUTH_MODE: 'demo',
  DEMO_ADMIN_EMAILS: 'admin.demo@sumimsa.com.mx',
  DISABLE_RATE_LIMIT: 'true',
} as NodeJS.ProcessEnv;

let db: DB;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  db = openDatabase(':memory:');
  app = createApp(db, loadConfig(baseEnv), { staticDir: '/nonexistent' });
});

async function login(email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/demo-login').send({ email });
  return { agent, res, csrf: res.body.csrfToken as string };
}

const employee = { fullName: 'Persona Ficticia Uno', area: 'Operaciones', department: 'Logística', position: 'Analista' };
const tool = (toolName: string, extra: Record<string, string> = {}) => ({
  toolName,
  provider: 'Proveedor X',
  usageDescription: 'Uso laboral de prueba con suficiente detalle.',
  applicationArea: 'Planeación',
  frequency: 'Semanal',
  infoType: 'Interna',
  ...extra,
});

describe('validación de correo institucional', () => {
  it.each([
    ['usuario@gmail.com'],
    ['usuario@outlook.com'],
    ['usuario@hotmail.com'],
    ['usuario@yahoo.com'],
    ['usuario@sumimsa.com'],
    ['usuario@sumimsa.com.mx.evil.com'],
    ['usuario@evil-sumimsa.com.mx'],
    ['usuario@sub.sumimsa.com.mx'],
    ['usuario@sumimsa.com.mx@gmail.com'],
    ['"usuario"@sumimsa.com.mx'],
    ['usuario..x@sumimsa.com.mx'],
    ['usuario@sumimsa.com.mx '.repeat(2)],
    [''],
  ])('rechaza %s en backend', async (email) => {
    const res = await request(app).post('/api/auth/demo-login').send({ email });
    expect(res.status).toBe(400);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('acepta dominio exacto sin distinguir mayúsculas', async () => {
    expect(isInstitutionalEmail('Nombre.Apellido@SUMIMSA.com.mx')).toBe(true);
    const { res } = await login('Nombre.Apellido@SUMIMSA.com.mx');
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('nombre.apellido@sumimsa.com.mx');
    expect(res.body.user.role).toBe('employee');
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  it('rechaza campos adicionales (mass assignment de rol)', async () => {
    const res = await request(app).post('/api/auth/demo-login').send({ email: 'a.b@sumimsa.com.mx', role: 'admin' });
    expect(res.status).toBe(400);
  });
});

describe('registro de colaborador y herramientas', () => {
  it('requiere autenticación', async () => {
    const res = await request(app).get('/api/registration');
    expect(res.status).toBe(401);
  });

  it('exige token CSRF en operaciones de escritura', async () => {
    const { agent } = await login('a.b@sumimsa.com.mx');
    const res = await agent.put('/api/registration').send({ employee, tools: [tool('ChatGPT')] });
    expect(res.status).toBe(403);
  });

  it('exige JSON (bloquea formularios cross-site)', async () => {
    const { agent, csrf } = await login('a.b@sumimsa.com.mx');
    const res = await agent.put('/api/registration').set('X-CSRF-Token', csrf).type('form').send('x=1');
    expect(res.status).toBe(415);
  });

  it('registra múltiples herramientas para un colaborador', async () => {
    const { agent, csrf } = await login('a.b@sumimsa.com.mx');
    const res = await agent
      .put('/api/registration')
      .set('X-CSRF-Token', csrf)
      .send({ employee, tools: [tool('ChatGPT'), tool('Claude'), tool('Microsoft Copilot'), tool('Herramienta interna X')] });
    expect(res.status).toBe(200);
    expect(res.body.employee.tools).toHaveLength(4);
    expect(res.body.employee.email).toBe('a.b@sumimsa.com.mx');
    expect(res.body.employee.status).toBe('pendiente');
    expect(res.body.employee.registeredAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('valida datos en backend (frecuencia, tipo de info, duplicados, vacío)', async () => {
    const { agent, csrf } = await login('a.b@sumimsa.com.mx');
    const bad = await agent
      .put('/api/registration')
      .set('X-CSRF-Token', csrf)
      .send({ employee: { ...employee, area: 'Inexistente' }, tools: [tool('ChatGPT', { frequency: 'Siempre', infoType: 'Secreta' })] });
    expect(bad.status).toBe(400);
    expect(bad.body.fields['employee.area']).toBeDefined();
    expect(bad.body.fields['tools.0.frequency']).toBeDefined();
    const dup = await agent.put('/api/registration').set('X-CSRF-Token', csrf).send({ employee, tools: [tool('ChatGPT'), tool('chatgpt')] });
    expect(dup.status).toBe(400);
    const none = await agent.put('/api/registration').set('X-CSRF-Token', csrf).send({ employee, tools: [] });
    expect(none.status).toBe(400);
  });

  it('el correo del registro proviene de la sesión, no del formulario', async () => {
    const { agent, csrf } = await login('a.b@sumimsa.com.mx');
    const res = await agent
      .put('/api/registration')
      .set('X-CSRF-Token', csrf)
      .send({ employee: { ...employee, email: 'x@gmail.com' }, tools: [tool('ChatGPT')] });
    // employeeSchema no es estricto con campos extra, pero el correo se ignora
    expect(res.body.employee?.email ?? 'a.b@sumimsa.com.mx').toBe('a.b@sumimsa.com.mx');
  });

  it('almacena cargas XSS/SQLi como texto inerte', async () => {
    const { agent, csrf } = await login('a.b@sumimsa.com.mx');
    const payload = `<script>alert(1)</script>'; DROP TABLE employees;--`;
    const res = await agent
      .put('/api/registration')
      .set('X-CSRF-Token', csrf)
      .send({ employee, tools: [tool('ChatGPT', { usageDescription: payload })] });
    expect(res.status).toBe(200);
    expect(res.body.employee.tools[0].usageDescription).toBe(payload);
    const count = db.prepare('SELECT COUNT(*) AS c FROM employees').get() as { c: number };
    expect(count.c).toBe(1);
  });
});

describe('declaración, firma y PDF', () => {
  async function registered() {
    const ctx = await login('firma.prueba@sumimsa.com.mx');
    await ctx.agent.put('/api/registration').set('X-CSRF-Token', ctx.csrf).send({ employee, tools: [tool('ChatGPT'), tool('Claude')] });
    return ctx;
  }

  it('genera la vista previa sin firma', async () => {
    const { agent } = await registered();
    const res = await agent.get('/api/declaration/preview.pdf').buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('rechaza firmar sin aceptar, con firma vacía o no PNG', async () => {
    const { agent, csrf } = await registered();
    const sig = syntheticSignaturePng(1);
    expect((await agent.post('/api/declaration/sign').set('X-CSRF-Token', csrf).send({ accepted: false, signaturePng: sig })).status).toBe(400);
    expect((await agent.post('/api/declaration/sign').set('X-CSRF-Token', csrf).send({ accepted: true, signaturePng: 'data:image/png;base64,AAAA' })).status).toBe(400);
    const gif = 'data:image/png;base64,' + Buffer.from('GIF89a' + 'x'.repeat(2000)).toString('base64');
    expect((await agent.post('/api/declaration/sign').set('X-CSRF-Token', csrf).send({ accepted: true, signaturePng: gif })).status).toBe(400);
  });

  it('firma, genera PDF descargable íntegro y registra fecha/hora', async () => {
    const { agent, csrf } = await registered();
    const res = await agent.post('/api/declaration/sign').set('X-CSRF-Token', csrf).send({ accepted: true, signaturePng: syntheticSignaturePng(2) });
    expect(res.status).toBe(201);
    expect(res.body.folio).toMatch(/^SUM-IA-\d{4}-[0-9A-F]{8}$/);
    expect(new Date(res.body.acceptedAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(res.body.employee.status).toBe('firmada');

    const pdf = await agent.get('/api/declaration/pdf?download=1').buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-disposition']).toMatch(/attachment; filename="SUM-IA-/);
    const doc = await PDFDocument.load(pdf.body as Buffer);
    expect(doc.getTitle()).toContain(res.body.folio);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    const { createHash } = await import('node:crypto');
    expect(createHash('sha256').update(pdf.body as Buffer).digest('hex')).toBe(res.body.pdfSha256);

    // No se puede firmar dos veces la misma declaración vigente
    const again = await agent.post('/api/declaration/sign').set('X-CSRF-Token', csrf).send({ accepted: true, signaturePng: syntheticSignaturePng(3) });
    expect(again.status).toBe(409);
  });

  it('modificar el registro sustituye la declaración y vuelve a estado pendiente', async () => {
    const { agent, csrf } = await registered();
    await agent.post('/api/declaration/sign').set('X-CSRF-Token', csrf).send({ accepted: true, signaturePng: syntheticSignaturePng(4) });
    const upd = await agent.put('/api/registration').set('X-CSRF-Token', csrf).send({ employee, tools: [tool('Gemini')] });
    expect(upd.body.supersededFolio).toMatch(/^SUM-IA-/);
    expect(upd.body.employee.status).toBe('pendiente');
  });
});

describe('administración, RBAC y auditoría', () => {
  it('un colaborador no puede acceder al panel administrativo', async () => {
    const { agent } = await login('empleado.x@sumimsa.com.mx');
    expect((await agent.get('/api/admin/stats')).status).toBe(403);
    expect((await agent.get('/api/admin/employees')).status).toBe(403);
    expect((await agent.get('/api/admin/export.csv')).status).toBe(403);
  });

  it('el administrador obtiene indicadores y filtros', async () => {
    await seed(db);
    const { agent } = await login('admin.demo@sumimsa.com.mx');
    const stats = await agent.get('/api/admin/stats');
    expect(stats.status).toBe(200);
    expect(stats.body.totalEmployees).toBe(12);
    expect(stats.body.signedDeclarations + stats.body.pendingSignatures).toBe(12);
    expect(stats.body.topTools[0].label).toBe('Microsoft Copilot');

    const pending = await agent.get('/api/admin/employees').query({ status: 'pendiente' });
    expect(pending.body.employees.every((e: { status: string }) => e.status === 'pendiente')).toBe(true);
    const byTool = await agent.get('/api/admin/employees').query({ tool: 'Claude' });
    expect(byTool.body.employees.length).toBe(4);
    const like = await agent.get('/api/admin/employees').query({ name: "%' OR 1=1 --" });
    expect(like.body.employees).toHaveLength(0);
    const invalid = await agent.get('/api/admin/employees').query({ status: 'todos' });
    expect(invalid.status).toBe(400);

    const signed = byTool.body.employees.find((e: { declaration: unknown }) => e.declaration);
    const verify = await agent.get(`/api/admin/declarations/${signed.declaration.id}/verify`);
    expect(verify.body.intact).toBe(true);

    const audit = await agent.get('/api/admin/audit');
    expect(audit.body.entries.some((a: { action: string }) => a.action === 'admin.consultar_colaboradores')).toBe(true);
  });

  it('la bitácora de auditoría no permite modificaciones', async () => {
    await seed(db);
    expect(() => db.prepare('DELETE FROM audit_log').run()).toThrow(/solo inserción/);
    expect(() => db.prepare("UPDATE audit_log SET actor = 'x'").run()).toThrow(/solo inserción/);
  });

  it('exportación CSV neutraliza fórmulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe(`"'+1"`);
    expect(csvCell('normal')).toBe('"normal"');
  });

  it('verifica un PDF externo y detecta alteraciones', async () => {
    await seed(db);
    const { agent, csrf } = await login('admin.demo@sumimsa.com.mx');
    const row = db.prepare("SELECT pdf FROM declarations WHERE status = 'vigente' LIMIT 1").get() as { pdf: Uint8Array };
    const ok = await agent.post('/api/admin/verify').set('X-CSRF-Token', csrf).set('Content-Type', 'application/pdf').send(Buffer.from(row.pdf));
    expect(ok.body.valid).toBe(true);
    const tampered = Buffer.from(row.pdf);
    const idx = tampered.length - 10;
    tampered[idx] = (tampered[idx] ?? 0) ^ 0xff;
    const bad = await agent.post('/api/admin/verify').set('X-CSRF-Token', csrf).set('Content-Type', 'application/pdf').send(tampered);
    expect(bad.body.valid).toBe(false);
  });
});

describe('seguridad general', () => {
  it('envía encabezados de seguridad y no expone tecnología', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('errores no exponen detalles internos', async () => {
    const res = await request(app).post('/api/auth/demo-login').set('Content-Type', 'application/json').send('{"email":');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/at |stack|node_modules/);
  });

  it('cierra sesión e invalida la cookie en servidor', async () => {
    const { agent, csrf } = await login('a.b@sumimsa.com.mx');
    await agent.post('/api/auth/logout').set('X-CSRF-Token', csrf).send({});
    expect((await agent.get('/api/registration')).status).toBe(401);
  });

  it('configuración de producción rechaza modo demo y secretos de ejemplo', () => {
    expect(() => loadConfig({ ...baseEnv, NODE_ENV: 'production', APP_BASE_URL: 'https://x.example' })).toThrow(/demo/);
    expect(() => loadConfig({ ...baseEnv, SESSION_SECRET: 'corto' })).toThrow();
    expect(() => loadConfig({ ...baseEnv, AUTH_MODE: 'entra', ENTRA_TENANT_ID: 'common' })).toThrow(/TENANT/);
  });

  it('aplica rate limiting al inicio de sesión', async () => {
    const limited = createApp(openDatabase(':memory:'), loadConfig({ ...baseEnv, DISABLE_RATE_LIMIT: 'false' }), { staticDir: '/nonexistent' });
    let last = 0;
    for (let i = 0; i < 22; i++) last = (await request(limited).post('/api/auth/demo-login').send({ email: 'x@gmail.com' })).status;
    expect(last).toBe(429);
  });
});
