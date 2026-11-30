# Publicación y gestión en GitHub

Repositorio: [`alfonsohernandezlucio-cpu/registratu-IA`](https://github.com/alfonsohernandezlucio-cpu/registratu-IA).

> **Visibilidad actual: pública** (decisión del responsable del proyecto para revisión por la dirección). El código no contiene secretos ni datos reales. Para un despliegue productivo se recomienda volver a hacerlo **privado** (Settings → Danger Zone → Change visibility), ya que expone la arquitectura y los controles de seguridad internos.

## 1. Clonar y subir cambios

```bash
git clone https://github.com/alfonsohernandezlucio-cpu/registratu-IA.git
```

Ramas publicadas: `main` y `develop`. Para nuevos cambios cree una rama `feature/<tema>` desde `develop` y abra un Pull Request.

Compruebe la visibilidad:

```bash
gh repo view alfonsohernandezlucio-cpu/registratu-IA --json visibility
```

## 2. Estrategia de ramas

| Rama | Propósito | Protección |
|---|---|---|
| `main` | Código liberado y desplegable a producción | Protegida: PR obligatorio, 1 o más aprobaciones, CI en verde, sin *force push* |
| `develop` | Integración de funcionalidades | Protegida: PR obligatorio y CI en verde |
| `feature/<tema>` | Nuevas funcionalidades | — |
| `fix/<tema>` / `hotfix/<tema>` | Correcciones (hotfix sale de `main`) | — |

Flujo: `feature/*` → PR a `develop` → pruebas en el entorno de staging → PR `develop` → `main` → despliegue manual aprobado.

Configurar protecciones (Settings → Branches → Add rule, o con CLI):

```bash
gh api -X PUT repos/alfonsohernandezlucio-cpu/registratu-IA/branches/main/protection --input docs/branch-protection.json
```

## 3. Convención de commits

[Conventional Commits](https://www.conventionalcommits.org/es/) en español:

```
feat(registro): permitir editar herramientas antes de confirmar
fix(pdf): sanear caracteres no soportados por WinAnsi
docs(seguridad): documentar riesgos residuales
test(e2e): agregar flujo en tableta
chore(deps): actualizar pdf-lib
```

## 4. Seguridad del repositorio (Settings → Code security)

- Active **Secret scanning** y **Push protection**.
- Active **Dependabot alerts** y **security updates** (ya existe `.github/dependabot.yml`).
- Active **Code scanning (CodeQL)**: el workflow `codeql.yml` está incluido. En repositorios privados requiere GitHub Advanced Security.
- Exija 2FA en la organización y limite el acceso por equipos (principio de mínimo privilegio).
- Revise la lista de colaboradores periódicamente.

## 5. Verificar que no se publiquen secretos ni información corporativa

Antes de cada push:

```bash
git status --ignored
```

```bash
git ls-files | grep -Ei '\.env$|\.db$|\.sqlite|\.pem$|\.key$|data/' || echo "OK: sin archivos sensibles versionados"
```

El CI ejecuta **gitleaks** en cada push y PR. Los datos de demostración son ficticios. No suba PDFs firmados, bases de datos ni exportaciones CSV reales.

## 6. Proceso de despliegue (CI/CD)

| Workflow | Disparador | Qué hace |
|---|---|---|
| `ci.yml` | push y PR a `main`/`develop` | `npm ci` → typecheck → pruebas API → build → E2E Playwright → `npm audit` → gitleaks |
| `codeql.yml` | push y PR a `main`, semanal | Análisis estático de seguridad |
| `deploy-azure.yml` | Manual (`workflow_dispatch`) desde `main` | Build y despliegue a Azure App Service con OIDC; requiere aprobación del entorno `production` |
