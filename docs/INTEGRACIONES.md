# Integraciones futuras con Microsoft 365

> **Ninguna de estas integraciones está conectada en el prototipo**, salvo el módulo de Entra ID, que está implementado pero no probado contra el tenant real. Este documento describe cómo se integrarían.

| Integración | Propósito | Enfoque propuesto | Punto de extensión en el código |
|---|---|---|---|
| **Microsoft Entra ID** | Identidad, tenant y roles | OIDC (implementado en `auth/entra.ts`). App Roles `Admin`. *Assignment required*. | `auth/entra.ts`, `routes/auth.ts` |
| **Microsoft Graph** | Prellenar nombre, puesto, departamento y área desde el directorio; validar que la cuenta esté activa | Permiso delegado `User.Read`; leer `displayName`, `jobTitle`, `department`, `officeLocation` al iniciar sesión | Nuevo `services/graph.ts`, invocado tras `redeemCode` |
| **SharePoint** | Conservar los PDFs firmados en una biblioteca documental con retención | Graph `Sites.Selected` (permiso de aplicación limitado a un sitio). Subir `folio.pdf` con metadatos (folio, hash, colaborador) | Tras `insertDeclaration` en `services/declarations.ts` (cola asíncrona) |
| **Dataverse** | Sustituir la BD por tablas de Power Platform | Web API de Dataverse con *application user*. Reimplementar `db/repositories.ts` con las mismas firmas | `db/repositories.ts` |
| **Power Automate** | Recordatorios a pendientes de firma, notificación a jefes y aprobación de herramientas de alto riesgo | Webhook saliente firmado (HMAC) hacia un flujo con desencadenador HTTP, o flujo programado que consulta una vista | Nuevo `services/events.ts` (eventos `registro.guardado`, `declaracion.firmada`) |
| **Power BI** | Tableros ejecutivos | Inmediato: exportación CSV (`/api/admin/export.csv`). Después: vista SQL de solo lectura o *dataflow* desde Azure SQL o Dataverse con RLS | `routes/admin.ts` |
| **Microsoft Purview / Sentinel** | Gobierno de datos y monitoreo de seguridad | Exportar `audit_log` a Log Analytics; etiquetas de sensibilidad en los PDFs de SharePoint | `db/repositories.ts#audit` |

## Consideraciones

- Usar **identidad administrada** y permisos mínimos (`Sites.Selected` en lugar de `Sites.ReadWrite.All`).
- Las llamadas a servicios externos deben ser asíncronas y con reintentos. La firma no debe fallar si SharePoint no está disponible (patrón *outbox*).
- Evitar duplicar datos personales en múltiples repositorios sin una política de retención común.
