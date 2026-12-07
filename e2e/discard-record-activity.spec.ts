import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * The phone's discard record shows in the owner's Activity log (the manual's phone chapter says so; FND-129 item 6, FND-276). The phone sends `POST api/v1/sync/discards` for a change a person threw
 * away after the server refused it; the server writes one entry `sync.operation.discarded` for each call, naming the person and holding the items. The phone is not driven here: the call is made
 * as the phone makes it, and the website's Activity log (Admin, Staff, Activity) is what is looked at.
 */
test.describe('What a phone discards is in the Activity log', () => {
  test('one entry for each call, with the person and what was thrown away, the same call sent again is not a second entry, and a call with no items is refused', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    const call = (id: string, what: string, reason: string) => ({ id, discardedAtUtc: new Date().toISOString(), items: [{ kind: 'payment.cash', what, billNumber: 41, reason, madeAtUtc: new Date(Date.now() - 60_000).toISOString() }] });
    const first = call(randomUUID(), 'Cash payment of 4,200.00', 'The payment is more than the bill still due.');
    const second = call(randomUUID(), 'An item added to a bill: 2 x Gin and tonic', 'That bill was closed meanwhile.');
    for (const c of [first, second]) {
      const sent = await api(page, 'POST', '/api/v1/sync/discards', c);
      expect(sent.status, JSON.stringify(sent.body).slice(0, 200)).toBe(200);
    }
    const again = await api(page, 'POST', '/api/v1/sync/discards', first);
    expect(again.status).toBe(200);
    expect(again.body.result.alreadyRecorded, 'the same call again is recognised').toBe(true);
    const empty = await api(page, 'POST', '/api/v1/sync/discards', { id: randomUUID(), discardedAtUtc: new Date().toISOString(), items: [] });
    expect(empty.status).toBe(400);

    await page.goto('/app/staff');
    await page.getByTestId('tab-activity').click();
    await page.getByTestId('audit-search').fill('sync.operation.discarded');
    const rows = page.getByTestId('audit-table').locator('tbody tr').filter({ hasText: 'sync.operation.discarded' });
    await expect(rows).toHaveCount(2);                                                 // one for each call: the repeated call wrote nothing
    await expect(rows.first()).not.toContainText('System');                            // it names the person who made the call (never a field of the body), not the system
    await page.getByTestId('audit-search').fill('Cash payment of 4,200.00');
    await expect(page.getByTestId('audit-table').locator('tbody tr').filter({ hasText: 'sync.operation.discarded' })).toHaveCount(1);
  });

  test('Kind of activity has "Changes discarded on a phone": choosing it lists the discard entries and nothing else (FND-307 item 1)', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    const sent = await api(page, 'POST', '/api/v1/sync/discards', {
      id: randomUUID(), discardedAtUtc: new Date().toISOString(),
      items: [{ kind: 'payment.cash', what: 'Cash payment of 900.00', billNumber: 7, reason: 'That bill was closed meanwhile.', madeAtUtc: new Date(Date.now() - 60_000).toISOString() }]
    });
    expect(sent.status, JSON.stringify(sent.body).slice(0, 200)).toBe(200);

    await page.goto('/app/staff');
    await page.getByTestId('tab-activity').click();
    const rows = page.getByTestId('audit-table').locator('tbody tr');
    // Everything holds more than the discard entry (the company's own sign-up and sign-in), so the list below is a real filter.
    await expect(rows.filter({ hasNotText: 'sync.operation.discarded' }).first()).toBeVisible();
    const kinds = page.getByTestId('audit-filter');
    await expect(kinds.locator('option', { hasText: 'Changes discarded on a phone' })).toHaveCount(1);
    await kinds.selectOption({ label: 'Changes discarded on a phone' });
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('sync.operation.discarded');
    await expect(rows.filter({ hasNotText: 'sync.operation.discarded' })).toHaveCount(0);
  });
});
