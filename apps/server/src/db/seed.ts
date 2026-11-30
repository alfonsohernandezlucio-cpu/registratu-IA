/**
 * Carga datos FICTICIOS de demostración. Ningún nombre corresponde a personas reales.
 * Uso: npm run seed   (requiere NODE_ENV distinto de production)
 */
import { deflateSync } from 'node:zlib';
import { loadConfig } from '../config/env';
import { openDatabase, type DB } from './database';
import { audit, getEmployeeByUser, saveRegistration, upsertUser } from './repositories';
import { signDeclaration } from '../services/declarations';
import type { EmployeeInput, ToolInput } from '@sumimsa/shared';

// ---- PNG mínimo (RGBA) para firmas sintéticas
function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
export function syntheticSignaturePng(seed: number, w = 520, h = 160): string {
  const px = new Uint8Array(w * h * 4);
  const dot = (x: number, y: number) => {
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const X = Math.round(x + dx), Y = Math.round(y + dy);
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const i = (Y * w + X) * 4;
        px[i] = 11; px[i + 1] = 42; px[i + 2] = 74; px[i + 3] = 255;
      }
  };
  const a = 1 + (seed % 5) * 0.37, b = 2 + (seed % 3) * 0.51;
  for (let t = 0; t < 1; t += 0.0004) {
    const x = 30 + t * (w - 60);
    const y = h / 2 + Math.sin(t * Math.PI * 2 * (3 + a)) * 35 * Math.sin(t * Math.PI * b) + Math.cos(t * 40 + seed) * 8;
    dot(x, y);
  }
  for (let t = 0; t < 1; t += 0.001) dot(60 + t * 300, h - 30 + Math.sin(t * 9) * 4);
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(px.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', new Uint8Array()),
  ]);
  return 'data:image/png;base64,' + png.toString('base64');
}

const T = (toolName: string, provider: string, usageDescription: string, applicationArea: string, frequency: ToolInput['frequency'], infoType: ToolInput['infoType']): ToolInput => ({
  toolName, provider, usageDescription, applicationArea, frequency, infoType,
});

interface DemoPerson { email: string; employee: EmployeeInput; tools: ToolInput[]; sign: boolean }

export const DEMO_PEOPLE: DemoPerson[] = [
  { email: 'laura.ficticia@sumimsa.com.mx', sign: true, employee: { fullName: 'Laura Ficticia Ramírez', area: 'Administración y Finanzas', department: 'Contabilidad', position: 'Analista contable' },
    tools: [T('Microsoft Copilot', 'Microsoft', 'Resumen de reportes contables y apoyo en fórmulas de Excel.', 'Cierre contable mensual', 'Diaria', 'Interna'),
            T('ChatGPT', 'OpenAI', 'Redacción de borradores de correos a proveedores.', 'Comunicación con proveedores', 'Semanal', 'Pública')] },
  { email: 'carlos.ejemplo@sumimsa.com.mx', sign: true, employee: { fullName: 'Carlos Ejemplo Torres', area: 'Tecnologías de la Información', department: 'Desarrollo de Sistemas', position: 'Desarrollador senior' },
    tools: [T('Claude', 'Anthropic', 'Revisión de código y generación de pruebas unitarias sin datos productivos.', 'Desarrollo de software', 'Diaria', 'Interna'),
            T('Microsoft Copilot', 'Microsoft', 'Asistencia en documentación técnica dentro de Microsoft 365.', 'Documentación', 'Semanal', 'Interna'),
            T('Perplexity', 'Perplexity AI', 'Investigación de librerías y buenas prácticas.', 'Investigación técnica', 'Semanal', 'Pública')] },
  { email: 'sofia.prueba@sumimsa.com.mx', sign: false, employee: { fullName: 'Sofía Prueba Hernández', area: 'Comercial', department: 'Mercadotecnia', position: 'Coordinadora de contenido' },
    tools: [T('ChatGPT', 'OpenAI', 'Ideas para campañas y redacción de publicaciones.', 'Marketing digital', 'Diaria', 'Pública'),
            T('Gemini', 'Google', 'Generación de propuestas de imágenes para presentaciones.', 'Diseño de presentaciones', 'Mensual', 'Pública')] },
  { email: 'miguel.demo@sumimsa.com.mx', sign: true, employee: { fullName: 'Miguel Demo Castillo', area: 'Operaciones', department: 'Logística', position: 'Supervisor de rutas' },
    tools: [T('Microsoft Copilot', 'Microsoft', 'Análisis de tiempos de entrega en hojas de cálculo.', 'Planeación de rutas', 'Semanal', 'Confidencial')] },
  { email: 'andrea.simulada@sumimsa.com.mx', sign: true, employee: { fullName: 'Andrea Simulada López', area: 'Capital Humano', department: 'Reclutamiento', position: 'Especialista de atracción de talento' },
    tools: [T('ChatGPT', 'OpenAI', 'Redacción de descripciones de vacantes genéricas.', 'Publicación de vacantes', 'Semanal', 'Pública'),
            T('Microsoft Copilot', 'Microsoft', 'Resumen de reuniones de Teams con candidatos (datos anonimizados).', 'Entrevistas', 'Semanal', 'Datos personales')] },
  { email: 'jorge.ficticio@sumimsa.com.mx', sign: false, employee: { fullName: 'Jorge Ficticio Mendoza', area: 'Operaciones', department: 'Producción', position: 'Jefe de turno' },
    tools: [T('DeepSeek', 'DeepSeek', 'Consultas generales sobre mantenimiento preventivo.', 'Mantenimiento', 'Ocasional', 'Pública')] },
  { email: 'paola.ejemplo@sumimsa.com.mx', sign: true, employee: { fullName: 'Paola Ejemplo Vargas', area: 'Jurídico', department: 'Legal Corporativo', position: 'Abogada corporativa' },
    tools: [T('Claude', 'Anthropic', 'Análisis preliminar de cláusulas en contratos tipo, sin datos de terceros.', 'Revisión contractual', 'Semanal', 'Confidencial'),
            T('Microsoft Copilot', 'Microsoft', 'Búsqueda de documentos en SharePoint.', 'Gestión documental', 'Diaria', 'Interna')] },
  { email: 'ricardo.prueba@sumimsa.com.mx', sign: false, employee: { fullName: 'Ricardo Prueba Silva', area: 'Comercial', department: 'Ventas', position: 'Ejecutivo de cuenta' },
    tools: [T('ChatGPT', 'OpenAI', 'Preparación de argumentos de venta.', 'Prospección', 'Diaria', 'Interna'),
            T('Grok', 'xAI', 'Seguimiento de tendencias del sector.', 'Inteligencia de mercado', 'Ocasional', 'Pública')] },
  { email: 'elena.demo@sumimsa.com.mx', sign: true, employee: { fullName: 'Elena Demo Ortiz', area: 'Calidad', department: 'Aseguramiento de Calidad', position: 'Auditora interna' },
    tools: [T('Microsoft Copilot', 'Microsoft', 'Elaboración de borradores de informes de auditoría.', 'Auditorías internas', 'Mensual', 'Interna'),
            T('Gemini', 'Google', 'Comparación de normas publicadas.', 'Normatividad', 'Ocasional', 'Pública')] },
  { email: 'tomas.simulado@sumimsa.com.mx', sign: true, employee: { fullName: 'Tomás Simulado Reyes', area: 'Tecnologías de la Información', department: 'Seguridad de la Información', position: 'Analista de ciberseguridad' },
    tools: [T('Claude', 'Anthropic', 'Apoyo en redacción de políticas y análisis de registros anonimizados.', 'Gobierno de seguridad', 'Semanal', 'Confidencial'),
            T('ChatGPT', 'OpenAI', 'Explicación de vulnerabilidades públicas (CVE).', 'Gestión de vulnerabilidades', 'Semanal', 'Pública'),
            T('Perplexity', 'Perplexity AI', 'Investigación de amenazas emergentes.', 'Inteligencia de amenazas', 'Diaria', 'Pública')] },
  { email: 'gabriela.ficticia@sumimsa.com.mx', sign: false, employee: { fullName: 'Gabriela Ficticia Navarro', area: 'Administración y Finanzas', department: 'Tesorería', position: 'Analista de tesorería' },
    tools: [T('Microsoft Copilot', 'Microsoft', 'Conciliaciones y proyecciones de flujo en Excel.', 'Flujo de efectivo', 'Diaria', 'Confidencial')] },
  { email: 'daniel.ejemplo@sumimsa.com.mx', sign: true, employee: { fullName: 'Daniel Ejemplo Cruz', area: 'Dirección General', department: 'Planeación Estratégica', position: 'Gerente de planeación' },
    tools: [T('ChatGPT', 'OpenAI', 'Estructuración de presentaciones ejecutivas.', 'Planeación anual', 'Semanal', 'Interna'),
            T('Microsoft Copilot', 'Microsoft', 'Resúmenes de reuniones directivas en Teams.', 'Seguimiento de acuerdos', 'Semanal', 'Confidencial'),
            T('Claude', 'Anthropic', 'Análisis de escenarios con datos agregados.', 'Análisis estratégico', 'Mensual', 'Interna')] },
];

export async function seed(db: DB, adminEmail = 'admin.demo@sumimsa.com.mx'): Promise<void> {
  const admin = upsertUser(db, adminEmail, 'Administrador Demo', 'admin');
  let i = 0;
  for (const p of DEMO_PEOPLE) {
    i++;
    const user = upsertUser(db, p.email, p.employee.fullName, 'employee');
    if (getEmployeeByUser(db, user.id)) continue; // idempotente
    saveRegistration(db, user, p.employee, p.tools);
    if (p.sign) {
      const employee = getEmployeeByUser(db, user.id)!;
      await signDeclaration(db, employee, syntheticSignaturePng(i), {
        authMethod: 'Datos de demostración (seed)',
        ipHash: 'seed',
        userAgent: 'seed',
      });
    }
  }
  audit(db, admin, 'sistema.seed', null, { registros: DEMO_PEOPLE.length });
}

// Ejecución directa
if (process.argv[1] && /seed\.(ts|js)$/.test(process.argv[1])) {
  const cfg = loadConfig();
  if (cfg.isProd) throw new Error('No se cargan datos de demostración en producción.');
  const db = openDatabase(cfg.DATABASE_PATH);
  const admin = [...cfg.demoAdmins][0] ?? 'admin.demo@sumimsa.com.mx';
  seed(db, admin)
    .then(() => {
      console.log(`Datos ficticios cargados (${DEMO_PEOPLE.length} colaboradores). Administrador demo: ${admin}`);
      db.close();
    })
    .catch((err) => {
      console.error('Error al cargar datos de demostración:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
