import { expect, test } from '@playwright/test';

/**
 * Full-stack Playwright Browser E2E Suite against live Next.js (:3000), NestJS API (:4000),
 * BullMQ Worker, PostgreSQL, and Redis.
 */
test.describe('Smart Ambulance Web E2E', () => {
  test('home -> login dispatcher -> dispatcher console -> simulation burst -> patient SOS + family link -> hospital portal', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.status() >= 400) consoleErrors.push(`HTTP ${res.status()} ${res.url()}`);
    });

    // 1. Home page
    await page.goto('/');
    await expect(page.getByText('Smart Ambulance & Emergency Response System')).toBeVisible();
    await expect(page.getByText('ACADEMIC SIMULATION ONLY')).toBeVisible();

    // 2. Sign in as Dispatcher
    await page.getByRole('link', { name: 'Sign In to Role Console' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.getByRole('button', { name: 'Dispatcher' }).click();
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dispatcher/, { timeout: 25000 });

    // 3. Verify Dispatcher Console loads WS, queue, ambulances, and audit/health tabs
    await expect(page.getByText('Active & Recent Emergencies')).toBeVisible();
    await expect(page.getByText('Ambulances & GPS Freshness')).toBeVisible();
    await expect(page.getByText('WS: CONNECTED')).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: 'audit' }).click();
    await expect(page.getByText('Append-Only Audit Trail')).toBeVisible();

    await page.getByRole('button', { name: 'health' }).click();
    await expect(page.getByText('"postgres": "up"')).toBeVisible();

    // 4. Simulation Playground: run 10 concurrent SOS burst & verify invariants
    await page.getByRole('link', { name: 'Simulation' }).click();
    await expect(page).toHaveURL(/\/simulation/);
    await page.locator('input[type="number"]').fill('10');
    await page.getByRole('button', { name: 'Run Concurrent SOS Burst' }).click();
    await expect(page.getByText('Measured Execution Results')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Requests: 10')).toBeVisible();
    await expect(page.getByText('Double-Booked Ambulances: 0')).toBeVisible();
    await expect(page.getByText('Double-Assigned Emergencies: 0')).toBeVisible();
    await expect(page.getByText('Double Hospital Reservations: 0')).toBeVisible();
    await expect(page.getByText('Negative/Overbooked Capacities: 0')).toBeVisible();

    // 5. Patient SOS Portal: submit durable SOS and create family tracking link
    await page.getByRole('link', { name: 'Patient SOS' }).click();
    await expect(page).toHaveURL(/\/sos/);
    await page.getByRole('button', { name: 'SUBMIT DURABLE SOS' }).click();
    await expect(page.getByText(/SOS acknowledged by server/)).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: 'Create Family Link' }).first().click();
    const linkAnchor = page.locator('a[href*="/track/"]').first();
    await expect(linkAnchor).toBeVisible();
    const trackingHref = await linkAnchor.getAttribute('href');
    expect(trackingHref).toBeTruthy();

    await page.goto(trackingHref!);
    await expect(page.getByText('LIMITED FAMILY TRACKING VIEW')).toBeVisible();
    await expect(page.getByText('Emergency Trip Progress')).toBeVisible();

    // 6. Hospital Portal: verify capacity buckets render cleanly
    await page.goto('/hospital');
    await expect(page.getByText('EMERGENCY_BED')).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
