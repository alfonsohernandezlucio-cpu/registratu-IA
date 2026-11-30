/**
 * Datos FICTICIOS de demostración. Ningún nombre corresponde a personas reales.
 * Compartidos entre el seed del servidor y el modo de demostración estática del navegador.
 */
import type { EmployeeInput, ToolInput } from './schemas';

const T = (toolName: string, provider: string, usageDescription: string, applicationArea: string, frequency: ToolInput['frequency'], infoType: ToolInput['infoType']): ToolInput => ({
  toolName, provider, usageDescription, applicationArea, frequency, infoType,
});

export interface DemoPerson { email: string; employee: EmployeeInput; tools: ToolInput[]; sign: boolean }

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


export const DEMO_ADMIN_EMAIL = 'admin.demo@sumimsa.com.mx';
