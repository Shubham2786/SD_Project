import { expect, test } from '@playwright/test';

/**
 * Full-stack Playwright Browser E2E Suite against live Next.js (:3000), NestJS API (:4000),
 * BullMQ Worker, PostgreSQL, and Redis — verifying workflows, countdown safety,
 * OTP/dispatcher/crew/hospital flows, theme & language switching, and responsive viewports.
 */
test.describe('Smart Ambulance Web E2E', () => {
  test('home -> dispatcher -> simulation -> SOS countdown & commit -> crew -> hospital -> family link -> responsive & theme/i18n checks', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      // Allow deliberate 404 verification on revoked tracking links if triggered cleanly
      if (res.status() >= 500) consoleErrors.push(`HTTP ${res.status()} ${res.url()}`);
    });

    // 1. Home page + Theme & Language Persistence (C-01, UI-DS)
    await page.goto('/');
    await expect(page.getByText('Smart Ambulance & Emergency Response System')).toBeVisible();
    await expect(page.getByText('ACADEMIC SIMULATION ONLY')).toBeVisible();

    await page.getByRole('button', { name: 'हिन्दी' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect(page.getByText('केवल शैक्षणिक सिमुलेशन')).toBeVisible();
    await expect(page.getByRole('link', { name: 'मरीज SOS' }).first()).toBeVisible();

    await page.getByRole('button', { name: 'मराठी' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'mr');
    await expect(page.getByText('केवळ शैक्षणिक सिम्युलेशन')).toBeVisible();
    await expect(page.getByRole('link', { name: 'अ‍ॅम्ब्युलन्स क्रू' }).first()).toBeVisible();

    // Verify language persists across navigation
    await page.getByRole('link', { name: 'मदत / SOS' }).or(page.getByRole('link', { name: 'रुग्ण SOS' })).first().click();
    await expect(page).toHaveURL(/\/sos/);
    await expect(page.getByRole('button', { name: 'अ‍ॅम्ब्युलन्स SOS पाठवा' })).toBeVisible();

    await page.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('button', { name: 'REQUEST AMBULANCE SOS' })).toBeVisible();

    await page.goto('/');
    await expect(page.getByText('ACADEMIC SIMULATION ONLY')).toBeVisible();

    await page.getByRole('button', { name: /^Dark$/i }).click();
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.getByRole('button', { name: /^Light$/i }).click();

    // 2. Sign in as Dispatcher
    await page.getByRole('link', { name: 'Sign In to Role Console' }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.getByRole('button', { name: 'Dispatcher' }).click();
    await page.getByRole('button', { name: 'Sign In' }).click();
    await expect(page).toHaveURL(/\/dispatcher/, { timeout: 25000 });

    // 3. Verify Dispatcher Command Centre, Audit filters & Health tab
    await expect(page.getByText('Active & Recent Emergencies')).toBeVisible();
    await expect(page.getByText('Ambulances & GPS Freshness')).toBeVisible();
    await expect(page.getByText('Hospital Capacity Summary')).toBeVisible();
    await expect(page.getByText('Live: CONNECTED')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[aria-label="Live operational map"]')).toBeVisible();

    await page.getByRole('tab', { name: 'Audit Log' }).click();
    await expect(page.getByText('Append-Only Audit Trail')).toBeVisible();

    await page.getByRole('tab', { name: 'System Health' }).click();
    await expect(page.getByText('"postgres": "up"')).toBeVisible();

    // 4. Simulation Playground: run 10 concurrent SOS burst & verify invariants
    await page.getByRole('link', { name: 'Simulation' }).first().click();
    await expect(page).toHaveURL(/\/simulation/);
    await page.locator('input[type="number"]').fill('10');
    await page.getByRole('button', { name: 'Run Concurrent SOS Burst' }).click();
    await expect(page.getByText('Measured Execution Results')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Requests: 10')).toBeVisible();
    await expect(page.getByText('Double-Booked Ambulances: 0')).toBeVisible();
    await expect(page.getByText('Double-Assigned Emergencies: 0')).toBeVisible();
    await expect(page.getByText('Double Hospital Reservations: 0')).toBeVisible();
    await expect(page.getByText('Negative/Overbooked Capacities: 0')).toBeVisible();

    // 5. Patient SOS Portal: explicit location required, 5s countdown cancel safety, then real commit
    await page.getByRole('link', { name: 'Patient SOS' }).first().click();
    await expect(page).toHaveURL(/\/sos/);

    // Verify no prefilled coordinates block premature submission
    await page.getByRole('button', { name: 'REQUEST AMBULANCE SOS' }).click();
    await expect(page.getByText(/Location Required/i)).toBeVisible();

    // Explicitly click Fill Demo Coords (Simulation Only) and test cancelling 5s countdown
    await page.getByRole('button', { name: /Fill Demo Coords/i }).click();
    await page.getByRole('button', { name: 'REQUEST AMBULANCE SOS' }).click();
    await expect(page.getByText(/Sending emergency SOS in/i)).toBeVisible();
    await page.getByRole('button', { name: /Cancel SOS Countdown/i }).click();
    await expect(page.getByText(/SOS acknowledged by server/)).toHaveCount(0);

    // Let 5s countdown complete -> server commit
    await page.getByRole('button', { name: 'REQUEST AMBULANCE SOS' }).click();
    await expect(page.getByText(/SOS acknowledged by server/)).toBeVisible({ timeout: 12000 });

    // Create & open Family Tracking Link
    await page.getByRole('button', { name: 'Create Family Link' }).first().click();
    const linkAnchor = page.locator('a[href*="/track/"]').first();
    await expect(linkAnchor).toBeVisible();
    const trackingHref = await linkAnchor.getAttribute('href');
    expect(trackingHref).toBeTruthy();

    await page.goto(trackingHref!);
    await expect(page.getByText('LIMITED FAMILY TRACKING VIEW')).toBeVisible();
    await expect(page.getByText('Emergency Trip Progress')).toBeVisible();

    // 6. Verify Crew & Hospital portals load cleanly
    await page.goto('/crew');
    await expect(page.getByRole('heading', { name: 'Ambulance Crew Console' })).toBeVisible();

    await page.goto('/hospital');
    await expect(page.getByText('EMERGENCY_BED')).toBeVisible();

    // 7. Multi-viewport responsive check (320px, 768px, 1440px): no horizontal overflow + representative screenshots
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ['/', '/sos', '/dispatcher', '/hospital']) {
        await page.goto(path);
        const overflowInfo = await page.evaluate(() => {
          const vw = window.innerWidth;
          const sw = document.documentElement.scrollWidth;
          const culprits = Array.from(document.querySelectorAll('*'))
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.right > vw + 1;
            })
            .slice(0, 5)
            .map((el) => `${el.tagName}.${String(el.className).slice(0, 40)} right=${Math.round(el.getBoundingClientRect().right)}`);
          return { vw, sw, hasOverflow: sw > vw + 1, culprits };
        });
        expect(overflowInfo.hasOverflow, `Overflow at ${path} (${width}px): ${JSON.stringify(overflowInfo)}`).toBe(false);
        if (path === '/dispatcher' || path === '/sos') {
          await page.screenshot({
            path: `C:/Users/HP/.gemini/antigravity/brain/563225ff-b3e3-4993-be2b-2af14565ad5b/scratch/${path.replace('/', '')}-${width}.png`,
            fullPage: false,
          });
        }
      }
    }

    expect(consoleErrors).toEqual([]);
  });
});
