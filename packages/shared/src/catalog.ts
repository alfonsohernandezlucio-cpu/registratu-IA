/**
 * Catálogos de negocio compartidos entre frontend y backend.
 * Mantener aquí garantiza que ambas capas validen contra los mismos valores.
 */

export const DEFAULT_ALLOWED_DOMAIN = 'sumimsa.com.mx';

export interface AiToolCatalogItem {
  name: string;
  provider: string;
}

/** Herramientas de IA consideradas inicialmente. "Otra" permite capturar herramientas adicionales. */
export const AI_TOOLS: readonly AiToolCatalogItem[] = [
  { name: 'ChatGPT', provider: 'OpenAI' },
  { name: 'Microsoft Copilot', provider: 'Microsoft' },
  { name: 'Claude', provider: 'Anthropic' },
  { name: 'Gemini', provider: 'Google' },
  { name: 'Grok', provider: 'xAI' },
  { name: 'Perplexity', provider: 'Perplexity AI' },
  { name: 'DeepSeek', provider: 'DeepSeek' },
] as const;

export const OTHER_TOOL = 'Otra';

export const FREQUENCIES = ['Diaria', 'Semanal', 'Quincenal', 'Mensual', 'Ocasional'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const INFO_TYPES = ['Pública', 'Interna', 'Confidencial', 'Datos personales'] as const;
export type InfoType = (typeof INFO_TYPES)[number];

/** Nivel de riesgo asociado al tipo de información (para indicadores de gobierno). */
export const INFO_TYPE_RISK: Record<InfoType, 'bajo' | 'medio' | 'alto'> = {
  Pública: 'bajo',
  Interna: 'medio',
  Confidencial: 'alto',
  'Datos personales': 'alto',
};

/**
 * Áreas y departamentos de ejemplo. Son ficticios/genéricos para el prototipo;
 * en producción deberían provenir de Microsoft Entra ID (atributo department) o de un catálogo maestro.
 */
export const AREAS = [
  'Administración y Finanzas',
  'Operaciones',
  'Comercial',
  'Tecnologías de la Información',
  'Capital Humano',
  'Jurídico',
  'Calidad',
  'Dirección General',
] as const;

export const DEPARTMENTS = [
  'Contabilidad',
  'Tesorería',
  'Compras',
  'Almacén',
  'Logística',
  'Producción',
  'Ventas',
  'Mercadotecnia',
  'Atención a Clientes',
  'Infraestructura',
  'Desarrollo de Sistemas',
  'Seguridad de la Información',
  'Reclutamiento',
  'Nómina',
  'Legal Corporativo',
  'Aseguramiento de Calidad',
  'Planeación Estratégica',
] as const;

export const DECLARATION_VERSION = '1.0';

export const DECLARATION_TITLE =
  'DECLARACIÓN DE USO RESPONSABLE DE INTELIGENCIA ARTIFICIAL – SUMIMSA';

export const DECLARATION_PARAGRAPHS: readonly string[] = [
  'Declaro que soy consciente del uso responsable que debo dar a las herramientas de Inteligencia Artificial en el desempeño de mis actividades laborales. Asumo la responsabilidad por la información que ingreso en dichas herramientas, así como por la revisión, validación y uso de los resultados que genere y presente como parte de mi trabajo, reconociendo los posibles riesgos, errores o consecuencias que pudieran derivarse de su utilización.',
  'Me comprometo a utilizar estas herramientas de manera ética, responsable y conforme a los lineamientos de seguridad y confidencialidad de SUMIMSA.',
  'Al firmar, manifiesto mi aceptación y compromiso con esta declaración.',
];

export const DEMO_SIGNATURE_NOTICE =
  'FIRMA DEMOSTRATIVA — Prototipo sin validez de firma electrónica avanzada.';

export type DeclarationStatus = 'firmada' | 'pendiente';
export const DECLARATION_STATUSES: readonly DeclarationStatus[] = ['firmada', 'pendiente'];

export type Role = 'employee' | 'admin';
