import { z } from 'zod';
import {
  AREAS,
  DECLARATION_STATUSES,
  DEFAULT_ALLOWED_DOMAIN,
  DEPARTMENTS,
  FREQUENCIES,
  INFO_TYPES,
} from './catalog';

/**
 * Normaliza texto libre: recorta, colapsa espacios y elimina caracteres de control.
 * (La protección contra XSS se aplica en la salida: React escapa y el PDF se dibuja como texto.)
 */
export function cleanText(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/[ \t]+/g, ' ').trim();
}

const text = (min: number, max: number, label: string) =>
  z
    .string({ required_error: `${label} es obligatorio.`, invalid_type_error: `${label} no es válido.` })
    .transform(cleanText)
    .pipe(
      z
        .string()
        .min(min, min <= 1 ? `${label} es obligatorio.` : `${label} debe tener al menos ${min} caracteres.`)
        .max(max, `${label} no debe exceder ${max} caracteres.`),
    );

/**
 * Valida que un correo pertenezca EXACTAMENTE al dominio institucional.
 * Rechaza subdominios engañosos (p. ej. sumimsa.com.mx.evil.com, evil-sumimsa.com.mx)
 * y cualquier dominio externo (gmail, outlook, hotmail, yahoo, etc.).
 */
export function isInstitutionalEmail(email: string, domain: string = DEFAULT_ALLOWED_DOMAIN): boolean {
  if (typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  if (normalized.length > 254) return false;
  // Formato estricto: parte local permitida + @ + dominio exacto.
  const match = /^([a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?)@([a-z0-9.-]+)$/.exec(normalized);
  if (!match) return false;
  const local = match[1] ?? '';
  if (local.includes('..')) return false;
  return match[2] === domain.toLowerCase();
}

export const institutionalEmail = (domain: string = DEFAULT_ALLOWED_DOMAIN) =>
  z
    .string({ required_error: 'El correo institucional es obligatorio.' })
    .trim()
    .toLowerCase()
    .min(1, 'El correo institucional es obligatorio.')
    .refine((v) => isInstitutionalEmail(v, domain), {
      message: `Solo se permiten correos institucionales @${domain}. No se aceptan cuentas personales (Gmail, Outlook, Hotmail, Yahoo u otras).`,
    });

export const employeeSchema = z.object({
  fullName: text(5, 120, 'El nombre completo').refine((v) => /^[\p{L}][\p{L} .'-]*$/u.test(v), {
    message: 'El nombre completo solo puede contener letras, espacios, puntos, apóstrofos y guiones.',
  }),
  area: z.enum(AREAS, { errorMap: () => ({ message: 'Seleccione un área válida.' }) }),
  department: z.enum(DEPARTMENTS, { errorMap: () => ({ message: 'Seleccione un departamento válido.' }) }),
  position: text(2, 100, 'El puesto'),
});
export type EmployeeInput = z.infer<typeof employeeSchema>;

export const toolSchema = z
  .object({
    toolName: text(2, 80, 'El nombre de la herramienta'),
    provider: text(2, 80, 'El proveedor'),
    usageDescription: text(10, 1000, 'La descripción del uso laboral'),
    applicationArea: text(2, 120, 'El área de aplicación'),
    frequency: z.enum(FREQUENCIES, { errorMap: () => ({ message: 'Seleccione una frecuencia válida.' }) }),
    infoType: z.enum(INFO_TYPES, { errorMap: () => ({ message: 'Seleccione el tipo de información.' }) }),
  })
  .strict();
export type ToolInput = z.infer<typeof toolSchema>;

export const MAX_TOOLS_PER_EMPLOYEE = 30;

export const registrationSchema = z
  .object({
    employee: employeeSchema,
    tools: z
      .array(toolSchema)
      .min(1, 'Registre al menos una herramienta de IA.')
      .max(MAX_TOOLS_PER_EMPLOYEE, `No se pueden registrar más de ${MAX_TOOLS_PER_EMPLOYEE} herramientas.`)
      .refine(
        (tools) => new Set(tools.map((t) => t.toolName.toLowerCase())).size === tools.length,
        'Hay herramientas duplicadas; edite la existente en lugar de agregarla de nuevo.',
      ),
  })
  .strict();
export type RegistrationInput = z.infer<typeof registrationSchema>;

/** Firma: imagen PNG en data URL, tamaño acotado. La validación binaria se completa en el backend. */
export const MAX_SIGNATURE_BYTES = 300_000;
export const signatureSchema = z
  .object({
    accepted: z.literal(true, { errorMap: () => ({ message: 'Debe aceptar la declaración para firmar.' }) }),
    signaturePng: z
      .string()
      .startsWith('data:image/png;base64,', 'La firma debe ser una imagen PNG.')
      .max(Math.ceil((MAX_SIGNATURE_BYTES * 4) / 3) + 32, 'La imagen de la firma es demasiado grande.'),
  })
  .strict();
export type SignatureInput = z.infer<typeof signatureSchema>;

export const demoLoginSchema = (domain: string = DEFAULT_ALLOWED_DOMAIN) =>
  z.object({ email: institutionalEmail(domain) }).strict();

export const adminFilterSchema = z
  .object({
    name: z.string().max(120).optional(),
    department: z.string().max(120).optional(),
    area: z.string().max(120).optional(),
    tool: z.string().max(80).optional(),
    status: z.enum(DECLARATION_STATUSES as unknown as [string, ...string[]]).optional(),
  })
  .partial();
export type AdminFilters = z.infer<typeof adminFilterSchema>;

/** Convierte errores de Zod en un mapa campo → mensaje legible. */
export function flattenIssues(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
