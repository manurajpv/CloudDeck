import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  const accountButton = page.getByRole('button', {
    name: new RegExp(email.replace('.', '\\.')),
  });
  await expect(accountButton).toBeVisible();
  await accountButton.click();
  await expect(page.locator('#email')).toHaveValue(email);
  await expect(page.locator('#password')).toHaveValue(password);
  await page.getByRole('button', { name: 'Login', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test('home page loads', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/CloudDeck/i);
});

test('home page has source code link', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'CloudDeck' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Open the dashboard' }),
  ).toBeVisible();
});

test('health check returns ok', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  expect(body).toEqual({ status: 'ok' });
});

test('login page loads', async ({ page }) => {
  await page.goto('/login');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator('#email')).toBeVisible();
  await expect(page.locator('#password')).toBeVisible();
});

test('admin can open the operations and governance views', async ({ page }) => {
  await login(page, 'admin@test.com', '12345678');
  await expect(
    page.getByRole('heading', { name: 'Operations overview' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Environments' }).click();
  await expect(
    page.getByRole('heading', { name: 'Environments', exact: true }),
  ).toBeVisible();
});

test('operator can browse Kubernetes safely', async ({ page }) => {
  await login(page, 'user@test.com', '12345678');
  await page.getByRole('link', { name: 'Kubernetes' }).click();
  await expect(
    page.getByRole('heading', { name: 'Kubernetes', exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/no Kubernetes exec connection/i)).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Open simulated terminal' }),
  ).toBeVisible();
});
