# Documento de arquitectura

## 1. Contexto y objetivos

SUMIMSA necesita un **inventario centralizado** de las herramientas de IA que usan sus colaboradores, saber **en qué se aplican y qué tipo de información se ingresa en ellas**, y contar con una **declaración individual de responsabilidad** firmada. La solución debe poder evolucionar hacia una plataforma corporativa integrada con Microsoft 365.

Atributos de calidad prioritarios: **seguridad**, **mantenibilidad**, **escalabilidad**, **compatibilidad empresarial** (ecosistema Microsoft) y **usabilidad** para personas sin conocimientos técnicos.

## 2. Vista de componentes

```
┌──────────────────────────── Navegador (escritorio / tableta / teléfono) ───────────────────────────┐
│  SPA React (apps/web)                                                                               │
│   ├─ Acceso (demo | botón Entra ID)        ├─ Asistente de registro (4 pasos)                        │
│   ├─ Visor PDF (pdf.js → canvas)           ├─ Captura de firma (signature_pad, Pointer Events)       │
│   └─ Panel admin (Chart.js) + Auditoría    └─ Validación con esquemas Zod compartidos                │
└───────────────────────────────▲─────────────────────────────────────────────────────────────────────┘
                                │ HTTPS · mismo origen · cookie httpOnly + X-CSRF-Token
┌───────────────────────────────┴──────────── API (apps/server, Express) ─────────────────────────────┐
│  Middleware: Helmet/CSP · request-id · rate limit · JSON obligatorio · sesión · CSRF · errores        │
│  ┌──────────────┐ ┌────────────────────┐ ┌───────────────────────┐ ┌─────────────────────────────┐    │
│  │ auth/        │ │ routes/registration│ │ services/pdf          │ │ routes/admin                │    │
│  │ session.ts   │ │ (colaborador)      │ │ services/declarations │ │ indicadores, filtros, CSV,  │    │
│  │ entra.ts     │ │                    │ │ (pdf-lib, SHA-256)    │ │ verificación, auditoría     │    │
│  └──────┬───────┘ └─────────┬──────────┘ └──────────┬────────────┘ └──────────────┬──────────────┘    │
│         └───────────────────┴────────── db/repositories.ts (consultas parametrizadas) ┘               │
└──────────────────────────────────────────────────┬───────────────────────────────────────────────────┘
                                                   │
                      SQLite (prototipo) ──► Azure SQL / PostgreSQL / Dataverse (producción)
                                                   │
                      Microsoft Entra ID (OIDC)  ◄─┘  (identidad, tenant, App Roles)
```

### Separación de responsabilidades

| Capa | Ubicación | Responsabilidad |
|---|---|---|
| Frontend | `apps/web` | Presentación, UX y validación temprana. No toma decisiones de seguridad. |
| Backend / API | `apps/server/src/routes` | Reglas de negocio, autorización y validación definitiva. |
| Autenticación | `apps/server/src/auth` | Sesiones del servidor, CSRF, RBAC y proveedor Entra ID. |
| Persistencia | `apps/server/src/db` | Esquema, transacciones y repositorios. Es el único punto con SQL. |
| Documentos PDF | `apps/server/src/services` | Generación de la declaración, incrustación de la firma, folio y hashes. |
| Administración y reportes | `apps/server/src/routes/admin.ts` | Indicadores, filtros, exportación, verificación y bitácora. |
| Contratos compartidos | `packages/shared` | Catálogos, esquemas Zod y tipos DTO. |

## 3. Decisiones arquitectónicas (ADR resumidos)

| # | Decisión | Alternativas | Motivo |
|---|---|---|---|
| ADR-01 | **Monorepo con npm workspaces** | Repositorios separados | Un solo origen de verdad para validaciones y tipos; versionado atómico. |
| ADR-02 | **TypeScript en todas las capas** | JavaScript, C#/.NET | Tipado estático; un solo lenguaje. .NET sería igualmente válido para SUMIMSA y la separación en capas facilita migrar el backend si se decide. |
| ADR-03 | **React + Vite** | Angular, Blazor, Power Apps | Ecosistema maduro, buen rendimiento y control total del UX responsive. Power Apps limitaría la firma, el PDF y el control de seguridad. |
| ADR-04 | **Express 4 + Helmet + express-rate-limit** | NestJS, Fastify | Estable y conocido. La modularidad se logra con routers, servicios y repositorios. |
| ADR-05 | **Validación con Zod compartida** | Validaciones duplicadas | Las mismas reglas (dominio, catálogos, longitudes) se aplican en frontend y backend. |
| ADR-06 | **Sesiones del servidor con cookie httpOnly** | JWT en localStorage | Revocables, no accesibles desde JavaScript (mitiga robo de token por XSS) y simples de auditar. |
| ADR-07 | **Entra ID con MSAL Node, Authorization Code + PKCE, tenant único** | Validar solo el dominio del correo | El dominio escrito en un formulario no prueba identidad. Entra ID valida la cuenta, el tenant (`tid`) y los roles. |
| ADR-08 | **RBAC desde App Roles de Entra** | Lista de correos en BD | La administración de permisos queda en el directorio corporativo. En demo se usa `DEMO_ADMIN_EMAILS`. |
| ADR-09 | **PDF generado en el servidor con pdf-lib** | Generarlo en el navegador | El cliente nunca entrega el documento. El servidor lo construye a partir de datos validados y calcula los hashes. |
| ADR-10 | **Hash SHA-256 del contenido y del PDF + folio único** | Sin control de integridad | Permite detectar alteraciones (endpoint de verificación) y vincular la firma al contenido exacto declarado. |
| ADR-11 | **SQLite (`node:sqlite`) detrás de repositorios** | ORM con motor externo | Cero infraestructura para el prototipo. Los repositorios aíslan el SQL para migrar a Azure SQL, PostgreSQL o Dataverse. |
| ADR-12 | **Visor PDF con pdf.js (canvas)** | `<iframe>` nativo | Los visores nativos no funcionan de forma confiable en Android e iOS dentro de un iframe. |
| ADR-13 | **Redeclaración al modificar el inventario** | Permitir editar lo firmado | Si cambian las herramientas, la declaración vigente pasa a «sustituida» y se solicita una nueva firma. Así la firma corresponde siempre al inventario actual. |

## 4. Modelo de datos

```
users (1) ──── (1) employees (1) ──── (N) ai_tools
  │                     │
  │                     └──── (N) declarations [vigente | sustituida]  ← PDF, hashes, evidencias
  ├──── (N) sessions          (solo hash del id de sesión + token CSRF)
  └──── (N) audit_log         (solo inserción; triggers bloquean UPDATE/DELETE)
auth_requests                 (state/nonce/PKCE de un solo uso para OIDC)
```

- `declarations.content_sha256`: hash del JSON canónico con el texto de la declaración, los datos del colaborador, las herramientas y la fecha de aceptación.
- `declarations.pdf_sha256`: hash del archivo PDF exacto almacenado.
- `declarations.evidence`: método de autenticación, HMAC de la IP (seudonimizada) y user-agent truncado.

## 5. Flujo principal

1. El colaborador inicia sesión. En producción lo hace con Entra ID: redirección, *code* con PKCE, validación de `tid`, `nonce` y dominio, y creación de la sesión.
2. Captura sus datos y herramientas. Se validan con Zod en el navegador.
3. En la revisión confirma, y `PUT /api/registration` vuelve a validar y guarda todo en una sola transacción.
4. Consulta la vista previa del PDF (`GET /api/declaration/preview.pdf`).
5. Acepta y firma. `POST /api/declaration/sign` valida la imagen PNG, genera el PDF con la firma, el folio, la fecha y hora (zona horaria del centro de México) y los hashes, lo guarda y lo registra en la auditoría.
6. Ve y descarga el PDF firmado.

## 6. API

| Método y ruta | Rol | Descripción |
|---|---|---|
| `GET /api/auth/me` | público | Sesión actual, token CSRF y modo de autenticación |
| `POST /api/auth/demo-login` | público (solo demo) | Acceso demostrativo por correo institucional |
| `GET /api/auth/login` / `GET /api/auth/callback` | público (solo entra) | Flujo OIDC con Entra ID |
| `POST /api/auth/logout` | autenticado | Cierra la sesión (y la de Entra) |
| `GET/PUT /api/registration` | colaborador | Consulta o guarda el registro y las herramientas |
| `GET /api/declaration/preview.pdf` | colaborador | Vista previa sin firma |
| `POST /api/declaration/sign` | colaborador | Firma la declaración |
| `GET /api/declaration/pdf[?download=1]` | colaborador | PDF firmado propio |
| `GET /api/admin/stats`, `/employees`, `/filters` | admin | Indicadores, listado y catálogos, con filtros `name, department, area, tool, status` |
| `GET /api/admin/declarations/:id/pdf` | admin | Ver o descargar una declaración |
| `GET /api/admin/declarations/:id/verify` | admin | Comprobar la integridad del PDF almacenado |
| `POST /api/admin/verify` (application/pdf) | admin | Comprobar si un PDF externo coincide con uno emitido |
| `GET /api/admin/export.csv` | admin | Exportar el inventario (protegido contra CSV injection) |
| `GET /api/admin/audit` | admin | Bitácora de auditoría |
| `GET /healthz` | público | Estado del servicio (para el balanceador o App Service) |

## 7. Escalabilidad y evolución

- **Sin estado en memoria:** las sesiones están en la base de datos, así que se puede escalar horizontalmente detrás de un balanceador cuando se use una BD compartida.
- **Migración de BD:** reimplementar `db/repositories.ts` y `db/database.ts` con `mssql` o `pg`. El esquema SQL es portable (cambian `AUTOINCREMENT` por `IDENTITY`/`SERIAL` y `BLOB` por `VARBINARY(MAX)`/`BYTEA`). Para volúmenes grandes conviene llevar los PDFs a Azure Blob Storage con *immutability policy* y dejar en la BD solo la referencia y el hash.
- **Catálogos:** áreas, departamentos y herramientas están hoy en `packages/shared`. La evolución natural es una tabla administrable o tomar `department` del perfil de Entra ID (Microsoft Graph).
- Las integraciones con Microsoft 365 se describen en [INTEGRACIONES.md](INTEGRACIONES.md).
