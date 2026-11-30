# Instrucciones de despliegue

## 1. Opciones recomendadas

| Opción | Uso sugerido |
|---|---|
| **Azure App Service (Linux, Node 22)** | Recomendada para SUMIMSA por su integración con Entra ID, Key Vault, Application Insights y red privada |
| **Contenedor (Dockerfile incluido)** | Azure Container Apps, AKS o un servidor interno con Docker |
| Servidor propio (VM) | Node 22 + proxy inverso (Nginx/IIS ARR) con TLS |

En todos los casos la aplicación es **un único proceso** que sirve la API (`/api`) y el frontend compilado, en el mismo origen y detrás de HTTPS.

## 2. Registro de la aplicación en Microsoft Entra ID (obligatorio en producción)

Lo realiza un administrador de Entra ID de SUMIMSA.

1. **Entra ID → App registrations → New registration**
   - Nombre: `SUMIMSA Registro Uso IA`.
   - Supported account types: **Accounts in this organizational directory only (single tenant)**.
   - Redirect URI (Web): `https://<dominio-app>/api/auth/callback`.
2. En **Certificates & secrets**, cree un *client secret* (o mejor, un certificado o credencial federada). Guárdelo en **Key Vault**, nunca en el repositorio.
3. En **Token configuration**, agregue el claim opcional `email` al ID token.
4. En **App roles**, cree el rol `Admin` (Allowed member types: Users/Groups, Value: `Admin`).
5. En **Enterprise applications → la app → Properties**, active *Assignment required? = Yes*. Así solo los usuarios o grupos asignados pueden entrar.
6. En **Users and groups**, asigne el grupo de colaboradores (rol por defecto) y el grupo de administradores de gobierno de IA (rol `Admin`).
7. Anote el **Tenant ID** y el **Client ID**.

## 3. Variables de entorno de producción

| Variable | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | El que asigne la plataforma (App Service usa `8080`) |
| `APP_BASE_URL` | `https://<dominio-app>` |
| `AUTH_MODE` | `entra` |
| `ENTRA_TENANT_ID` / `ENTRA_CLIENT_ID` | GUIDs del paso 2 |
| `ENTRA_CLIENT_SECRET` | Referencia a Key Vault: `@Microsoft.KeyVault(SecretUri=...)` |
| `ENTRA_REDIRECT_URI` | `https://<dominio-app>/api/auth/callback` |
| `SESSION_SECRET` | Aleatorio de 48 bytes o más, en Key Vault |
| `TRUST_PROXY` | `true` (detrás de App Service o un proxy) |
| `DATABASE_PATH` | Prototipo: `/home/data/sumimsa.db` (almacenamiento persistente de App Service). Producción: migrar a Azure SQL (ver ARQUITECTURA §7) |
| `ALLOWED_EMAIL_DOMAIN` | `sumimsa.com.mx` |

La aplicación **no arranca** si `AUTH_MODE=demo`, si `APP_BASE_URL` no es https, si el secreto es el de ejemplo o si el tenant no es un GUID.

## 4. Azure App Service

```bash
az group create -n rg-sumimsa-ia -l mexicocentral
```

```bash
az appservice plan create -g rg-sumimsa-ia -n plan-sumimsa-ia --is-linux --sku P0v3
```

```bash
az webapp create -g rg-sumimsa-ia -p plan-sumimsa-ia -n sumimsa-registro-ia --runtime "NODE:22-lts"
```

```bash
az webapp config set -g rg-sumimsa-ia -n sumimsa-registro-ia --startup-file "node apps/server/dist/index.js" --https-only true --min-tls-version 1.2 --ftps-state Disabled
```

Habilite la identidad administrada, conceda acceso a Key Vault y configure las variables del §3 (en el portal o con `az webapp config appsettings set`). Restrinja el acceso con *Access restrictions* o Private Endpoint si la aplicación debe ser solo interna.

El despliegue se hace con el workflow `.github/workflows/deploy-azure.yml` (manual, con aprobación de entorno). Requiere configurar en GitHub, en **Settings → Environments → production**:
- Variables: `AZURE_WEBAPP_NAME`, `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`.
- Una credencial federada OIDC de GitHub → Azure (sin secretos de larga duración).
- *Required reviewers* para aprobar cada despliegue.

## 5. Docker

```bash
docker build -t sumimsa-registro-ia:1.0.0 .
```

```bash
docker run -d --name sumimsa-ia -p 8080:8080 --env-file .env.production -v sumimsa_data:/app/data sumimsa-registro-ia:1.0.0
```

La imagen se ejecuta como usuario sin privilegios (`node`), sin dependencias de desarrollo e incluye `HEALTHCHECK` sobre `/healthz`. TLS lo termina el proxy o el balanceador.

## 6. Verificación posterior al despliegue

1. `GET https://<dominio>/healthz` responde `{"status":"ok"}`.
2. Los encabezados incluyen `Strict-Transport-Security`, `Content-Security-Policy` y la cookie `__Host-sumimsa_sid; Secure; HttpOnly`.
3. Una cuenta de otro tenant o personal (MSA) es rechazada.
4. Un usuario sin el rol `Admin` no ve el panel administrativo (403 en `/api/admin/*`).
5. El flujo completo funciona: registro, firma, PDF y descarga.
6. Respaldos de la base de datos configurados y probados con una restauración.
