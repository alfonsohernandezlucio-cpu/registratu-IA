# Revisión de seguridad

Fecha de revisión: 30/11/2026 · Alcance: código fuente de `apps/server`, `apps/web` y `packages/shared` · Referencia: OWASP Top 10 (2021) y OWASP ASVS nivel 2 como guía.

## 1. Resumen

El prototipo implementa los controles principales de una aplicación empresarial: autenticación con sesiones del servidor, CSRF, RBAC, validación estricta en el backend, consultas parametrizadas, encabezados de seguridad con CSP estricta, rate limiting, auditoría inmutable, manejo seguro de errores, logs sin datos personales e integridad documental mediante hashes. **No está listo para producción** mientras no se resuelvan los pendientes de la sección 7.

## 2. Controles frente a OWASP Top 10

| Riesgo | Control implementado | Evidencia |
|---|---|---|
| **A01 Control de acceso** | RBAC (`requireRole('admin')`). El colaborador solo accede a su propio registro, resuelto desde la sesión y nunca desde un id del cliente. El correo del registro se toma de la sesión. `registrationSchema.strict()` y `demoLoginSchema.strict()` impiden asignación masiva (p. ej. `role`). | `auth/session.ts`, `routes/*.ts`, pruebas «RBAC» y «mass assignment» |
| **A02 Fallas criptográficas** | HTTPS obligatorio en producción (`APP_BASE_URL` con https, HSTS, cookie `Secure` y prefijo `__Host-`). En la BD solo se guarda el SHA-256 del id de sesión. La IP se guarda como HMAC. Integridad con SHA-256. | `config/env.ts`, `auth/session.ts` |
| **A03 Inyección** | Todas las consultas son sentencias preparadas con parámetros. `LIKE` con escape de `%` y `_`. Validación Zod con catálogos cerrados (enum). CSV con neutralización de fórmulas. XSS: React escapa la salida, no se usa `dangerouslySetInnerHTML` y la CSP sin `unsafe-inline`/`unsafe-eval` bloquea scripts inyectados. En el PDF el texto se dibuja como texto, no se interpreta. | `db/repositories.ts`, `routes/admin.ts`, pruebas «XSS/SQLi», «CSV» |
| **A04 Diseño inseguro** | El dominio escrito no se considera prueba de identidad: en producción es obligatorio Entra ID con tenant único. El modo demo está bloqueado en producción. El PDF lo genera el servidor. Al cambiar el inventario se exige una nueva firma. | `config/env.ts`, ADR-07/09/13 |
| **A05 Configuración incorrecta** | Helmet: CSP estricta, `frame-ancestors 'none'`, `nosniff`, Referrer-Policy, sin `X-Powered-By`. La configuración se valida al arrancar: secreto mínimo de 32 caracteres, rechazo del secreto de ejemplo, GUID de tenant (no `common`). | `middleware/security.ts`, prueba «configuración de producción» |
| **A06 Componentes vulnerables** | Dependencias con versión exacta, `npm audit` en CI y Dependabot configurado. | `.github/workflows/ci.yml`, `.github/dependabot.yml` |
| **A07 Identificación y autenticación** | Sesiones con expiración (`SESSION_TTL_MINUTES`), rotación al iniciar sesión (evita fijación), invalidación en el servidor al cerrar sesión. Rate limit en login (20 cada 15 min). OIDC con `state` de un solo uso, `nonce` y PKCE S256. | `auth/*.ts`, prueba «cierra sesión», «rate limiting» |
| **A08 Integridad de software y datos** | Folio único, `content_sha256` y `pdf_sha256` guardados. Endpoints de verificación de integridad del PDF guardado y de PDFs externos. Lockfile versionado y `npm ci` en CI. | `services/declarations.ts`, prueba «detecta alteraciones» |
| **A09 Registro y monitoreo** | Bitácora `audit_log` de solo inserción (triggers que impiden UPDATE/DELETE) para inicio y cierre de sesión, registro, firma, descargas, consultas y exportaciones administrativas. Logs técnicos JSON con id de petición y **sin datos personales** (ruta sin query string y redacción de claves sensibles). | `db/database.ts`, `utils/logger.ts` |
| **A10 SSRF** | La aplicación no realiza peticiones a URLs proporcionadas por usuarios. La única llamada saliente es a `login.microsoftonline.com/<tenant>` (fija). | — |

### Otros controles

- **CSRF:** token por sesión (*synchronizer token*) en el encabezado `X-CSRF-Token`, comparación en tiempo constante, cookie `SameSite=Lax` y obligatoriedad de `Content-Type: application/json` en mutaciones (un formulario cross-site no puede enviarlo).
- **Validación de la firma:** data URL PNG con *magic bytes*, tamaño máximo de 300 KB, dimensiones acotadas, umbral mínimo contra firmas vacías e imagen decodificada por pdf-lib (rechaza PNG corruptos). Límite de 10 firmas por hora por usuario.
- **Límites de tamaño:** cuerpo JSON de 600 KB como máximo, PDF de verificación de 5 MB, 30 herramientas por colaborador como máximo y longitudes máximas por campo.
- **Errores:** respuesta genérica con `requestId` para correlación, sin trazas ni mensajes internos.
- **Caché:** `Cache-Control: no-store` en datos personales y PDFs.
- **Protección de datos personales:** el registro contiene datos personales (nombre, correo, puesto) y la firma es un dato biométrico-conductual. Se minimizan las evidencias (HMAC de IP, user-agent truncado), no se escriben en logs y el acceso administrativo queda auditado.

## 3. Pruebas de seguridad ejecutadas

| Prueba | Resultado |
|---|---|
| Correos de gmail, outlook, hotmail, yahoo, `sumimsa.com`, `sumimsa.com.mx.evil.com`, `evil-sumimsa.com.mx`, `sub.sumimsa.com.mx`, `x@sumimsa.com.mx@gmail.com`, comillas, `..` y vacío, rechazados en backend (13 casos) y en UI (5 casos, 3 dispositivos) | ✅ |
| Escritura sin token CSRF → 403. Formulario `x-www-form-urlencoded` → 415 | ✅ |
| Colaborador hacia endpoints de admin → 403. Ruta `/admin` en UI redirige | ✅ |
| Carga `<script>` y `'; DROP TABLE` almacenada como texto inerte. Filtro `%' OR 1=1 --` → 0 resultados | ✅ |
| Firma no aceptada, PNG falso o vacío → 400. Doble firma → 409 | ✅ |
| PDF alterado (1 byte) → verificación `valid: false` | ✅ |
| UPDATE y DELETE sobre `audit_log` → error | ✅ |
| CSV con `=HYPERLINK(...)` → neutralizado | ✅ |
| Más de 20 intentos de login → 429 | ✅ |
| JSON malformado → 400 sin traza | ✅ |
| Arranque con `NODE_ENV=production` + `AUTH_MODE=demo`, secreto corto o tenant `common` → rechazado | ✅ |
| Revisión de secretos en el repositorio (escaneo con gitleaks en CI y revisión manual) | ✅ sin secretos |

## 4. Hallazgos corregidos durante la revisión

| Hallazgo | Corrección |
|---|---|
| Caracteres fuera de WinAnsi (emoji, CJK) podían provocar un error al generar el PDF (denegación de la firma) | Se agregó una función de saneamiento (`pdfSafe`) para todo el texto dibujado |
| El bloque final de firma se podía partir entre páginas y separar la firma de sus avisos y hash | Se reserva espacio para mantener juntos firma, fecha, avisos y huella |
| Un filtro `name` con `%` o `_` podía alterar la semántica de LIKE | Se escapan los comodines con `ESCAPE '\\'` |
| Los visores PDF nativos en iframe fallan en móviles | Se renderiza con pdf.js (`isEvalSupported: false`, compatible con la CSP) |

## 5. Gestión de secretos

- Ningún secreto está en el repositorio. `.env` está en `.gitignore`. `.env.example` contiene solo valores de ejemplo.
- En producción: **Azure Key Vault** con referencias desde App Service (`@Microsoft.KeyVault(...)`) o los *secrets* del entorno de GitHub Actions. Para Entra ID se prefiere un **certificado** o **identidad administrada con credencial federada** en lugar de un *client secret*.
- Rotación: `SESSION_SECRET` (invalida evidencias HMAC futuras, no las sesiones) y `ENTRA_CLIENT_SECRET` según la política corporativa.

## 6. Riesgos residuales

| Riesgo | Nivel | Mitigación propuesta |
|---|---|---|
| El modo demo no verifica identidad | Alto (solo en dev) | Bloqueado en producción por configuración. No exponer instancias demo a internet. |
| La firma dibujada no es una firma electrónica avanzada (no prueba identidad por sí misma) | Alto | Ver la sección 7. La identidad la aporta la sesión Entra ID y la evidencia queda en la BD. |
| SQLite en un solo nodo: sin alta disponibilidad, y el archivo contiene datos personales | Medio | Migrar a Azure SQL con TDE, respaldos y Private Endpoint |
| El *rate limit* se guarda en memoria (por instancia) | Bajo | Usar un store Redis compartido al escalar horizontalmente |
| La bitácora es inmutable a nivel de aplicación, pero un DBA puede eliminar los triggers | Medio | Exportar la auditoría a Microsoft Sentinel o Log Analytics, o usar almacenamiento WORM |
| El PDF no lleva firma digital PAdES. La integridad depende del hash registrado en el sistema | Medio | Firmar el PDF con un certificado de la organización (PAdES-B-LT) y sello de tiempo RFC 3161 |
| Dependencias de terceros (pdf.js, Chart.js, etc.) | Bajo | Dependabot, `npm audit` y revisiones periódicas |

## 7. Limitaciones y pendientes para producción

1. **Entra ID:** el módulo `auth/entra.ts` está implementado **pero no se ha probado contra el tenant real de SUMIMSA**. Hay que registrar la app, crear el App Role `Admin`, asignar usuarios y grupos, y probar el flujo completo (ver DESPLIEGUE.md).
2. **Firma electrónica:** sustituir o complementar la firma dibujada por un mecanismo con identidad verificable, por ejemplo un proveedor de firma electrónica avanzada (e.firma o FIEL, o un servicio de firma con certificado), sello de tiempo confiable (RFC 3161) y PDF firmado digitalmente (PAdES). Validar con el área Jurídica el cumplimiento con el Código de Comercio y la NOM-151-SCFI-2016 sobre conservación de mensajes de datos, si aplica.
3. **Base de datos administrada** (Azure SQL o PostgreSQL) con cifrado en reposo, respaldos, retención y red privada. PDFs en Blob Storage inmutable.
4. **Privacidad:** aviso de privacidad para colaboradores (LFPDPPP), política de retención y supresión, y evaluación de impacto por el tratamiento de la firma.
5. **Operación:** WAF o Front Door, monitoreo (Application Insights sin datos personales), alertas, pruebas de penetración externas y un *threat model* formal.
6. **Rate limiting distribuido** si se escala a varias instancias.
7. **Accesibilidad:** se aplicaron etiquetas, roles ARIA y foco gestionado; queda pendiente una auditoría WCAG 2.1 AA formal.
8. **Lineamientos de uso de IA:** la declaración hace referencia a «los lineamientos de seguridad y confidencialidad de SUMIMSA». Conviene enlazar la política oficial dentro de la aplicación.
