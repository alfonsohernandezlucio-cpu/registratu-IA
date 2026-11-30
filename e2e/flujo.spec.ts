import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const SHOTS = 'e2e/screenshots';
mkdirSync(SHOTS, { recursive: true });
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png`, fullPage: true });

async function login(page: Page, email: string) {
  await page.goto('/');
  await page.getByLabel('Correo electrónico institucional').fill(email);
  await page.getByRole('button', { name: 'Continuar' }).click();
}

async function noHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'sin desplazamiento horizontal').toBeLessThanOrEqual(1);
}

async function drawSignature(page: Page) {
  const canvas = page.getByTestId('signature-canvas');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 30, box.y + box.height * 0.6);
  await page.mouse.down();
  for (let i = 0; i <= 40; i++) {
    await page.mouse.move(box.x + 30 + i * ((box.width - 60) / 40), box.y + box.height * 0.5 + Math.sin(i / 3) * 40);
  }
  await page.mouse.up();
  await page.mouse.move(box.x + 60, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 140, { steps: 10 });
  await page.mouse.up();
}

test('bloquea correos de dominios externos @responsive', async ({ page }) => {
  for (const email of ['persona@gmail.com', 'persona@hotmail.com', 'persona@outlook.com', 'persona@yahoo.com', 'persona@sumimsa.com.mx.evil.com']) {
    await login(page, email);
    await expect(page.getByRole('alert')).toContainText('Solo se permiten correos institucionales');
  }
  await noHorizontalScroll(page);
  await shot(page, '01-login-bloqueo');
});

test('flujo completo: registro de múltiples herramientas, revisión, firma y PDF @responsive', async ({ page }, info) => {
  const email = `e2e.${info.project.name}.${Date.now()}@sumimsa.com.mx`;
  await login(page, email);
  await expect(page.getByRole('heading', { name: 'Bienvenido(a)' })).toBeVisible();
  await shot(page, '02-bienvenida');
  await page.getByRole('link', { name: 'Iniciar registro' }).click();

  // Paso 1: validación y datos
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText('El nombre completo debe tener al menos 5 caracteres.')).toBeVisible();
  await page.getByLabel('Nombre completo *').fill('Persona De Prueba Automatizada');
  await page.getByLabel('Área *').selectOption('Operaciones');
  await page.getByLabel('Departamento *').selectOption('Logística');
  await page.getByLabel('Puesto *').fill('Analista de pruebas');
  await expect(page.getByLabel('Correo electrónico institucional')).toHaveValue(email);
  await noHorizontalScroll(page);
  await shot(page, '03-paso1');
  await page.getByRole('button', { name: 'Continuar' }).click();

  // Paso 2: agregar varias herramientas
  const addTool = async (name: string, desc: string, info: string, other?: string) => {
    await page.getByRole('button', { name: 'Agregar herramienta' }).click();
    await page.getByRole('radio', { name: name }).click();
    if (other) {
      await page.getByLabel('Nombre de la herramienta *').fill(other);
      await page.getByLabel('Proveedor *').fill('Proveedor Ficticio');
    }
    await page.getByLabel('Área de aplicación *').fill('Reportes operativos');
    await page.getByLabel('Frecuencia de utilización *').selectOption('Semanal');
    await page.getByLabel('Descripción de su uso laboral *').fill(desc);
    await page.locator('label.radio-card', { hasText: info }).click();
    await page.getByRole('button', { name: 'Guardar herramienta' }).click();
  };
  await addTool('ChatGPT', 'Redacción de borradores de informes.', 'Pública');
  await addTool('Claude', 'Análisis de documentos internos de procesos.', 'Confidencial');
  await addTool('Otra herramienta', 'Transcripción de reuniones internas.', 'Interna', 'Herramienta Interna X');
  await expect(page.locator('.tool-item')).toHaveCount(3);

  // Duplicado bloqueado
  await page.getByRole('button', { name: 'Agregar herramienta' }).click();
  await page.getByRole('radio', { name: 'ChatGPT' }).click();
  await page.getByLabel('Área de aplicación *').fill('X área');
  await page.getByLabel('Frecuencia de utilización *').selectOption('Diaria');
  await page.getByLabel('Descripción de su uso laboral *').fill('Descripción duplicada de prueba.');
  await page.locator('label.radio-card', { hasText: 'Pública' }).click();
  await page.getByRole('button', { name: 'Guardar herramienta' }).click();
  await expect(page.getByText('Esta herramienta ya está registrada')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();

  // Editar y eliminar
  await page.getByRole('button', { name: 'Editar ChatGPT' }).click();
  await page.getByLabel('Frecuencia de utilización *').selectOption('Diaria');
  await page.getByRole('button', { name: 'Guardar herramienta' }).click();
  await expect(page.locator('.tool-item', { hasText: 'ChatGPT' })).toContainText('Diaria');
  await page.getByRole('button', { name: 'Eliminar Herramienta Interna X' }).click();
  await page.getByRole('button', { name: 'Sí, eliminar' }).click();
  await expect(page.locator('.tool-item')).toHaveCount(2);
  await noHorizontalScroll(page);
  await shot(page, '04-herramientas');

  // Paso 3: revisión, regresar a corregir y volver
  await page.getByRole('button', { name: 'Revisar registro' }).click();
  await expect(page.getByRole('heading', { name: '3. Revise su información' })).toBeVisible();
  await expect(page.locator('.review-block').first()).toContainText('Persona De Prueba Automatizada');
  await shot(page, '05-revision');
  await page.locator('.review-block').first().getByRole('button', { name: 'Corregir' }).click();
  await page.getByLabel('Puesto *').fill('Analista senior de pruebas');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Revisar registro' }).click();
  await expect(page.locator('.review-block').first()).toContainText('Analista senior de pruebas');
  await page.getByRole('button', { name: 'Confirmar registro' }).click();

  // Paso 4: declaración, vista previa PDF, aceptación y firma
  await expect(page.getByRole('heading', { name: '4. Declaración de responsabilidad y firma' })).toBeVisible();
  await expect(page.locator('.declaration')).toContainText('Declaro que soy consciente del uso responsable');
  await page.getByRole('button', { name: 'Ver documento completo (PDF)' }).click();
  await expect(page.getByTestId('pdf-pages').locator('canvas').first()).toBeVisible({ timeout: 15000 });
  await shot(page, '06-vista-previa-pdf');
  await page.getByRole('button', { name: 'Cerrar visor' }).click();

  const signBtn = page.getByRole('button', { name: 'Firmar declaración' });
  await expect(signBtn).toBeDisabled();
  await page.getByText('He leído la declaración y acepto').click();
  await drawSignature(page);
  await expect(signBtn).toBeEnabled();
  await page.getByRole('button', { name: 'Limpiar firma' }).click();
  await expect(signBtn).toBeDisabled();
  await drawSignature(page);
  await noHorizontalScroll(page);
  await shot(page, '07-firma');
  await signBtn.click();

  // Resultado: folio, visualización y descarga
  await expect(page.getByText('Su declaración fue firmada correctamente')).toBeVisible();
  await expect(page.locator('.badge-ok')).toContainText('Firmada');
  const folio = (await page.locator('dd.mono').first().textContent())!;
  expect(folio).toMatch(/^SUM-IA-\d{4}-[0-9A-F]{8}$/);
  await shot(page, '08-mi-registro-firmado');
  await page.getByRole('button', { name: 'Ver documento firmado' }).click();
  await expect(page.getByTestId('pdf-pages').locator('canvas')).not.toHaveCount(0, { timeout: 15000 });
  await page.waitForTimeout(500);
  await shot(page, '09-pdf-firmado');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.modal').getByRole('button', { name: /Descargar PDF|^$/ }).first().click()]);
  expect(download.suggestedFilename()).toBe(`${folio}.pdf`);
  const path = await download.path();
  const { readFileSync } = await import('node:fs');
  expect(readFileSync(path!).subarray(0, 5).toString()).toBe('%PDF-');
});

test('panel administrativo con indicadores, filtros y control de acceso @responsive', async ({ page }) => {
  // Un colaborador no ve ni accede al panel
  await login(page, 'laura.ficticia@sumimsa.com.mx');
  await expect(page.getByRole('heading', { name: 'Mi registro' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Panel administrativo' })).toHaveCount(0);
  await page.goto('/admin');
  await expect(page).toHaveURL(/mi-registro/);
  await page.getByRole('button', { name: 'Menú de usuario' }).click();
  await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();

  await login(page, 'admin.demo@sumimsa.com.mx');
  await page.getByRole('link', { name: 'Panel administrativo' }).click();
  await expect(page.locator('.kpi').first()).toContainText('Colaboradores registrados');
  await expect(page.locator('canvas')).toHaveCount(4);
  await page.waitForTimeout(600);
  await noHorizontalScroll(page);
  await shot(page, '10-dashboard');

  await page.getByLabel('Estado de declaración').selectOption('pendiente');
  await expect(page.locator('.table-admin tbody .badge-ok')).toHaveCount(0);
  await expect(page.locator('.table-admin tbody .badge-pending').first()).toBeVisible();
  await page.getByLabel('Estado de declaración').selectOption('');
  await page.getByLabel('Herramienta de IA').selectOption('Claude');
  await page.getByPlaceholder('Buscar por nombre').fill('Carlos');
  await expect(page.locator('.table-admin tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Detalle' }).click();
  await page.getByRole('button', { name: 'Verificar integridad' }).click();
  await expect(page.getByText('Íntegro: el hash coincide')).toBeVisible();
  await shot(page, '11-dashboard-filtros');

  await page.getByRole('link', { name: 'Auditoría' }).click();
  await expect(page.locator('table')).toContainText('Consulta de colaboradores');
  await shot(page, '12-auditoria');
});
