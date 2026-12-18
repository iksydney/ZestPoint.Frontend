import { expect, test } from '@playwright/test';
import { makeItem, newBill, openTill, ownerInApp, tap, waitForSync } from './till-tax-helpers';

/**
 * W12, backend B8 (FND-336, the website's half): when the server answers a queued change "This operation is already being processed." (another copy of it is running, or it waits for one that is), it has decided
 * nothing about it. The till leaves it queued and sends it again at the next look, never counting the answer as one of the change's five tries and never showing it as "not accepted"; a real conflict still counts, as before.
 * Here the answer is given to every send for a while (more than five), then the server answers for real and the change goes through.
 */
const IN_HAND = 'This operation is already being processed. It will be answered when it is sent again.';
const envelope = (results: unknown[]) => JSON.stringify({ successful: true, message: 'Successful', code: null, errors: null, result: { results } });

test.describe('A change the server has in hand stays queued', () => {
  test('answered "already being processed" more than five times it is still waiting, never shown as not accepted, and then goes through; a real conflict is still rejected after its tries', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    await makeItem(page, 'Soda', 1000);
    await openTill(page);
    await newBill(page, 'Walk in');
    await waitForSync(page);

    let mode: 'in-hand' | 'conflict' | 'through' = 'in-hand';
    let sends = 0;
    await page.route('**/api/v1/sync', async (route) => {
      if (mode === 'through') { await route.continue(); return; }
      sends++;
      const operations = (route.request().postDataJSON() as { operations: { clientOperationId: string; kind: string }[] }).operations;
      const message = mode === 'in-hand' ? IN_HAND : 'Someone else changed this bill.';
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: envelope(operations.map((o) => ({ clientOperationId: o.clientOperationId, kind: o.kind, outcome: 'rejected', code: 'conflict', message, result: null })))
      });
    });

    // A line is added: the server answers "in hand" to every send.
    await page.getByTestId('product-Soda').click();
    await expect(page.getByTestId('line-Soda').getByTestId('line-qty')).toHaveValue('1');
    await expect.poll(() => sends).toBeGreaterThan(0);
    await expect(page.getByTestId('sync-pending')).toBeVisible();
    // Seven more looks at the queue (more than the five tries a real conflict is given): it stays waiting, with nothing "not accepted".
    for (let i = 0; i < 7; i++) {
      const before = sends;
      await page.getByRole('button', { name: 'Sync now' }).click();
      await expect.poll(() => sends, { message: `look ${i + 1} reached the server` }).toBeGreaterThan(before);
    }
    expect(sends).toBeGreaterThanOrEqual(8);
    await expect(page.getByTestId('sync-pending')).toBeVisible();
    await expect(page.getByTestId('sync-issues'), 'an answer that decided nothing is not a refusal').toHaveCount(0);

    // The server answers for real: the very same change goes through and the line is on the bill.
    mode = 'through';
    await page.getByRole('button', { name: 'Sync now' }).click();
    await waitForSync(page);
    await expect(page.getByTestId('sync-issues')).toHaveCount(0);
    await expect(page.getByTestId('line-Soda').getByTestId('line-qty')).toHaveValue('1');

    // A real conflict is different: it is tried five times and then shown as not accepted, as before.
    mode = 'conflict';
    sends = 0;
    await tap(page, 'Soda');
    for (let i = 0; i < 6; i++) {
      const before = sends;
      if (await page.getByTestId('sync-issues').count()) break;
      if (await page.getByRole('button', { name: 'Sync now' }).count()) await page.getByRole('button', { name: 'Sync now' }).click();
      await expect.poll(async () => sends > before || (await page.getByTestId('sync-issues').count()) > 0).toBe(true);
    }
    await expect(page.getByTestId('sync-issues')).toBeVisible();
    await expect(page.getByTestId('sync-issues')).toContainText('not accepted');
    mode = 'through';
  });
});
