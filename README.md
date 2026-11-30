# SUMIMSA | Registro y Gobierno del Uso de Inteligencia Artificial

Aplicación web empresarial para que los colaboradores de SUMIMSA registren las herramientas de Inteligencia Artificial que utilizan en su trabajo, y para que firmen una **Declaración de Uso Responsable de IA**. Incluye un panel administrativo con indicadores, filtros, exportación y bitácora de auditoría.

> **Estado: prototipo funcional (MVP).** Es apto para demostración y piloto controlado. Antes de pasar a producción hay que atender los pendientes de [`docs/SEGURIDAD.md`](docs/SEGURIDAD.md#7-limitaciones-y-pendientes-para-producción). En particular: conectar Microsoft Entra ID contra el tenant real, usar una base de datos administrada y contar con una firma electrónica con identidad verificable.

## Funcionalidades

| Módulo | Descripción |
|---|---|
| Acceso | Solo cuentas `@sumimsa.com.mx`, validadas en frontend y backend. En producción el acceso es por **Microsoft Entra ID** (OIDC + PKCE, tenant único). |
| Registro del colaborador | Nombre, correo (tomado de la sesión), área, departamento, puesto y fecha de registro automática. |
| Herramientas de IA | Varias por colaborador: ChatGPT, Microsoft Copilot, Claude, Gemini, Grok, Perplexity, DeepSeek u otra. Se pueden agregar, editar y eliminar antes de confirmar. |
| Revisión | Resumen completo, con la opción de regresar a corregir. |
| Declaración y firma | Visor PDF en ventana modal, casilla de aceptación, firma con mouse, pantalla táctil o panel táctil, botón para limpiar la firma, PDF firmado con folio, fecha y hora, y hash SHA-256. Se puede ver y descargar. |
| Panel administrativo | Indicadores, gráficas (herramientas más usadas, por departamento, por área, por tipo de información), filtros, tabla de detalle, visor del PDF, verificación de integridad y exportación CSV (Power BI/Excel). |
| Auditoría | Bitácora de solo inserción con accesos y acciones administrativas. |

## Arquitectura en breve

```
apps/web        → React 18 + TypeScript + Vite (SPA, estilo Microsoft 365)
apps/server     → Node.js 22 + Express + TypeScript (API REST, auth, PDF, admin)
packages/shared → Esquemas Zod y catálogos compartidos (misma validación en front y back)
e2e/            → Pruebas end-to-end con Playwright (escritorio, móvil, tableta)
docs/           → Arquitectura, seguridad, despliegue y GitHub
```

Más detalle en [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md).

## Requisitos

- Node.js **22.12 o superior** (usa el módulo integrado `node:sqlite`; no requiere compilaciones nativas).
- npm 10 o superior.

## Instalación y ejecución local

```bash
git clone https://github.com/<organizacion>/sumimsa-registro-uso-ia.git
```

```bash
cd sumimsa-registro-uso-ia && npm ci
```

```bash
cp .env.example .env
```

Genere un `SESSION_SECRET` aleatorio y péguelo en `.env`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Cargue los datos ficticios de demostración (12 colaboradores):

```bash
npm run seed
```

Modo desarrollo (API en :4000 y frontend en :5173 con recarga en caliente):

```bash
npm run dev
```

Abra http://localhost:5173.

| Cuenta demo | Rol |
|---|---|
| `admin.demo@sumimsa.com.mx` | Administrador (panel y auditoría) |
| `laura.ficticia@sumimsa.com.mx` | Colaborador con declaración firmada |
| `sofia.prueba@sumimsa.com.mx` | Colaborador pendiente de firma |
| cualquier `nombre@sumimsa.com.mx` | Colaborador nuevo |

> En modo demo **no hay contraseña ni verificación de identidad**. Ese modo existe solo para desarrollo, y la aplicación se niega a arrancar con `AUTH_MODE=demo` cuando `NODE_ENV=production`.

### Ejecución compilada (como en producción)

```bash
npm run build
```

```bash
npm start
```

El servidor sirve la API y el frontend compilado en http://localhost:4000. Para que las URLs funcionen, ajuste `APP_BASE_URL=http://localhost:4000` en `.env`.

## Pruebas

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run build && npm run test:e2e
```

- **API (Vitest + Supertest, 36 pruebas):** bloqueo de dominios externos y subdominios engañosos, CSRF, RBAC, validaciones, múltiples herramientas, firma, PDF, integridad, auditoría inmutable, CSV injection, rate limiting, encabezados de seguridad y configuración de producción.
- **E2E (Playwright, 9 pruebas):** flujo completo en escritorio (1366×900), móvil (Pixel 7) y tableta (Galaxy Tab S4), que incluye dibujar, limpiar y volver a hacer la firma, ver y descargar el PDF, comprobar que no hay desplazamiento horizontal, filtros del panel y acceso denegado al panel para colaboradores. Las capturas quedan en `e2e/screenshots/` y no se versionan.

## Documentación

- [Arquitectura y decisiones técnicas](docs/ARQUITECTURA.md)
- [Revisión de seguridad, riesgos y limitaciones](docs/SEGURIDAD.md)
- [Despliegue (Azure App Service, Docker y Entra ID)](docs/DESPLIEGUE.md)
- [Publicación y gestión en GitHub](docs/GITHUB.md)
- [Integraciones futuras con Microsoft 365](docs/INTEGRACIONES.md)

## Datos

Todos los datos de demostración son **ficticios**. No use datos reales de empleados en desarrollo ni en pruebas. Los archivos `.env`, las bases de datos (`data/`, `*.db`) y los PDFs generados están excluidos del repositorio mediante `.gitignore`.
