import { DECLARATION_PARAGRAPHS, DECLARATION_TITLE, DECLARATION_VERSION, MAX_SIGNATURE_BYTES, type EmployeeDTO } from '@sumimsa/shared';
import { randomBytes } from 'node:crypto';
import type { DB } from '../db/database';
import { getDeclarationByFolio, insertDeclaration } from '../db/repositories';
import { badRequest, conflict } from '../utils/errors';
import { sha256Hex } from '../utils/crypto';
import { buildDeclarationPdf } from './pdf';

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Valida la firma recibida: data URL PNG real (firma binaria), tamaño y dimensiones acotadas.
 * Un trazo vacío produce un PNG muy pequeño; se rechaza por debajo de un umbral mínimo.
 */
export function decodeSignature(dataUrl: string): Uint8Array {
  const b64 = dataUrl.slice('data:image/png;base64,'.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw badRequest('La firma no tiene un formato válido.');
  const bytes = new Uint8Array(Buffer.from(b64, 'base64'));
  if (bytes.length > MAX_SIGNATURE_BYTES) throw badRequest('La imagen de la firma es demasiado grande.');
  if (bytes.length < 24 || !PNG_MAGIC.every((b, i) => bytes[i] === b)) throw badRequest('La firma debe ser una imagen PNG válida.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (width < 100 || height < 50 || width > 4000 || height > 2000) throw badRequest('Las dimensiones de la firma no son válidas.');
  if (bytes.length < 1200) throw badRequest('La firma está vacía o es demasiado simple. Dibuje su firma en el recuadro.');
  return bytes;
}

/** Representación canónica de lo declarado; su hash vincula la firma con el contenido exacto. */
export function canonicalContent(e: EmployeeDTO, acceptedAt: string): string {
  return JSON.stringify({
    documento: { titulo: DECLARATION_TITLE, version: DECLARATION_VERSION, texto: DECLARATION_PARAGRAPHS },
    colaborador: { nombre: e.fullName, correo: e.email, area: e.area, departamento: e.department, puesto: e.position, registro: e.registeredAt },
    herramientas: e.tools.map((t) => ({
      herramienta: t.toolName,
      proveedor: t.provider,
      uso: t.usageDescription,
      area: t.applicationArea,
      frecuencia: t.frequency,
      informacion: t.infoType,
      registro: t.registeredAt,
    })),
    aceptacion: acceptedAt,
  });
}

function newFolio(): string {
  return `SUM-IA-${new Date().getFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`;
}

export async function signDeclaration(
  db: DB,
  employee: EmployeeDTO,
  signatureDataUrl: string,
  evidence: { authMethod: string; ipHash: string; userAgent: string },
): Promise<{ id: number; folio: string; pdfSha256: string; acceptedAt: string }> {
  if (employee.declaration) throw conflict('Su declaración vigente ya está firmada.');
  if (employee.tools.length === 0) throw badRequest('Registre al menos una herramienta antes de firmar.');
  const signature = decodeSignature(signatureDataUrl);

  const acceptedAt = new Date().toISOString();
  let folio = newFolio();
  while (getDeclarationByFolio(db, folio)) folio = newFolio();
  const contentSha256 = sha256Hex(canonicalContent(employee, acceptedAt));

  let pdf: Uint8Array;
  try {
    pdf = await buildDeclarationPdf({ employee, folio, acceptedAt, contentSha256, signaturePng: signature, authMethod: evidence.authMethod });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_SIGNATURE_IMAGE') throw badRequest('No fue posible procesar la imagen de la firma.');
    throw err;
  }
  const pdfSha256 = sha256Hex(pdf);
  try {
    const id = insertDeclaration(db, {
      folio,
      employeeId: employee.id,
      version: DECLARATION_VERSION,
      acceptedAt,
      contentSha256,
      pdfSha256,
      pdf,
      evidence: JSON.stringify({ ...evidence, userAgent: evidence.userAgent.slice(0, 200) }),
    });
    return { id, folio, pdfSha256, acceptedAt };
  } catch (err) {
    if (err instanceof Error && err.message === 'DECLARATION_ALREADY_SIGNED') throw conflict('Su declaración vigente ya está firmada.');
    throw err;
  }
}
