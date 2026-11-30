/**
 * Carga datos FICTICIOS de demostración. Ningún nombre corresponde a personas reales.
 * Uso: npm run seed   (requiere NODE_ENV distinto de production)
 */
import { deflateSync } from 'node:zlib';
import { loadConfig } from '../config/env';
import { openDatabase, type DB } from './database';
import { audit, getEmployeeByUser, saveRegistration, upsertUser } from './repositories';
import { signDeclaration } from '../services/declarations';
import { DEMO_PEOPLE } from '@sumimsa/shared/demo-data';

export { DEMO_PEOPLE };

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
