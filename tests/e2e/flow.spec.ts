import { expect, test, type Page } from '@playwright/test';

/**
 * Fluxo principal do PRD: A cria o casal, convida B, os dois concluem uma
 * categoria, o match aparece e o acordo é confirmado pelos dois.
 */

const PIN = '482913';
const stamp = Date.now();
const emailA = `e2e-a-${stamp}@exemplo.local`;
const emailB = `e2e-b-${stamp}@exemplo.local`;

async function register(page: Page, email: string) {
  await page.goto('/registrar');
  await page.getByPlaceholder('voce@exemplo.com').fill(email);
  const pins = page.getByPlaceholder('••••••');
  await pins.nth(0).fill(PIN);
  await pins.nth(1).fill(PIN);

  const checks = page.locator('input[type="checkbox"]');
  await checks.nth(0).check();
  await checks.nth(1).check();

  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/painel/);
}

async function createCoupleAndInvite(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Criar espaço do casal' }).click();
  await expect(page.getByText('Convide seu par')).toBeVisible();

  await page.getByRole('button', { name: 'Gerar código de convite' }).click();
  const code = await page.locator('p.font-mono').innerText();
  return code.replace(/\s/g, '');
}

async function joinCouple(page: Page, code: string) {
  await page.getByPlaceholder('ABCD EFGH JKLM NPQR').fill(code);
  await page.locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: 'Entrar no espaço' }).click();
  await expect(page.getByText('Progresso das cartas')).toBeVisible();
}

/**
 * Responde as 10 cartas de Exibicionismo (a primeira categoria do catálogo)
 * com Talvez + Só fantasia. Em cartas com papel, escolhe "Tanto faz".
 */
async function answerFirstCategory(page: Page) {
  await page.goto('/cartas');
  for (let i = 0; i < 10; i++) {
    await expect(page.getByText('Uma carta por vez')).toBeVisible();
    await page.getByRole('button', { name: 'Talvez', exact: true }).click();

    const either = page.getByRole('button', { name: 'Tanto faz' });
    if ((await either.count()) > 0 && (await either.first().isVisible())) {
      await either.first().click();
    }

    await page.getByRole('button', { name: 'Só fantasia' }).click();

    const save = page.getByRole('button', { name: /Salvar resposta|Atualizar resposta/ });
    await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().includes('/response') &&
          response.request().method() === 'PUT' &&
          response.status() === 200,
      ),
      save.click(),
    ]);
    await expect(page.getByText(/Resposta salva|Registrado/)).toBeVisible();
  }
}

test.describe.configure({ mode: 'serial' });

test('casal conclui categoria, vê o match e confirma o acordo', async ({ browser }) => {
  const contextA = await browser.newContext();
  const pageA = await contextA.newPage();
  await register(pageA, emailA);
  const code = await createCoupleAndInvite(pageA);

  // A conclui a categoria e fica com o progresso próprio registrado.
  await answerFirstCategory(pageA);

  // B entra com o convite; a partir daqui A vê "aguardando seu par".
  const contextB = await browser.newContext();
  const pageB = await contextB.newPage();
  await register(pageB, emailB);
  await joinCouple(pageB, code);

  await pageA.goto('/painel');
  await expect(pageA.getByText('aguardando seu par', { exact: true })).toBeVisible();

  // B conclui a mesma categoria: a categoria é revelada.
  await answerFirstCategory(pageB);

  await pageB.goto('/matches');
  const firstMatch = pageB.locator('a[href^="/matches/"]').first();
  await expect(firstMatch).toBeVisible();
  const href = await firstMatch.getAttribute('href');
  expect(href).toBeTruthy();

  // A também enxerga o match revelado.
  await pageA.goto('/matches');
  await expect(pageA.locator(`a[href="${href}"]`)).toBeVisible();

  await pageA.goto(href!);
  await expect(pageA.getByText('Seu par')).toBeVisible();

  // Acordo: A preenche e cria o rascunho.
  await pageA.locator('textarea').nth(0).fill('sem fotos');
  await pageA.locator('textarea').nth(1).fill('avisar antes');
  await pageA.locator('textarea').nth(3).fill('girassol');
  await pageA.getByRole('button', { name: 'Criar acordo' }).click();
  await expect(pageA.getByText(/Acordo salvo como rascunho/)).toBeVisible();

  await pageA.getByRole('button', { name: 'Confirmar por mim' }).click();
  await expect(pageA.getByText(/Sua confirmação foi registrada/)).toBeVisible();

  // B confirma o mesmo texto; o acordo fica confirmado pelos dois.
  await pageB.goto(href!);
  await pageB.getByRole('button', { name: 'Confirmar por mim' }).click();
  await expect(pageB.getByText('Acordo confirmado pelos dois')).toBeVisible();
  await expect(pageB.getByText('Confirmado pelos dois', { exact: true })).toBeVisible();

  await contextA.close();
  await contextB.close();
});
