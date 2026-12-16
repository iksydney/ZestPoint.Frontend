import { expect, test } from '@playwright/test';
import { addPinStaff, personOnTheirOwnScreen } from './controls-helpers';
import { addItem, stockUp } from './phone-helpers';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * W11, finding 136.5: who may approve and reconcile a stock take on the Stock Take screen. The server keeps three rights apart: `inventory.stocktake.view` (open the screen, read the takes), `.perform` (create,
 * count, submit) and `.approve` (decide and reconcile). A person with View and Approve and no Perform must be able to approve a submitted count and book its corrections from the screen, and a counter
 * must not be offered either. A holder of Approve ALONE cannot open the screen at all: the menu entry and the server's list and open routes need View, while the decision and reconcile routes need only Approve
 * (logged as a finding; the website cannot lift it, because the list the screen reads is the server's). Everything here is against the real server.
 */

async function roleOf(page: import('@playwright/test').Page, name: string, permissions: string[]): Promise<string> {
  const made = await api(page, 'POST', '/api/v1/roles', { name, description: null, permissions });
  expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBeLessThan(300);
  return (made.body.result as { id: string }).id;
}

test.describe('Stock take: who may approve and reconcile (136.5)', () => {
  test('a holder of View and Approve approves and reconciles from the screen, a counter is not offered either, and a holder of Approve alone is refused the list by the server', async ({ page, browser }) => {
    test.setTimeout(300_000);
    const who = await ownerInApp(page);
    await addItem(page, 'Gin', '900');
    await stockUp(page, 'Gin', '12');
    const counterCode = await addPinStaff(page, 'Cora Counter', await roleOf(page, 'Stock counter', ['dashboard.view', 'inventory.stocktake.view', 'inventory.stocktake.perform']), '4826');
    const approverCode = await addPinStaff(page, 'Abel Approver', await roleOf(page, 'Stock approver', ['dashboard.view', 'inventory.stocktake.view', 'inventory.stocktake.approve']), '7391');
    const onlyCode = await addPinStaff(page, 'Ola Only', await roleOf(page, 'Approve only', ['dashboard.view', 'inventory.stocktake.approve']), '5937');

    // The counter makes a count and submits it: they see no way to approve it.
    const counter = await personOnTheirOwnScreen(browser, who.slug, counterCode, '4826');
    await counter.page.goto('/app/inventory/reports/stock-take');
    await counter.page.getByTestId('take-new').click();
    await counter.page.getByTestId('take-create').click();
    await counter.page.getByTestId('take-start').click();
    await expect(counter.page.getByTestId('take-status')).toHaveText('Counting');
    await counter.page.getByTestId('count-Gin').fill('10');
    await counter.page.getByTestId('explain-Gin').fill('A bottle broke');                       // a difference needs its explanation before the count goes to review
    await counter.page.getByTestId('take-submit').click();
    await expect(counter.page.getByTestId('take-status')).toHaveText('Submitted');
    await expect(counter.page.getByTestId('take-approve'), 'a counter is not offered Approve').toHaveCount(0);
    await expect(counter.page.getByTestId('take-reconcile')).toHaveCount(0);
    await counter.context.close();

    // The approver (View and Approve, no Perform): sees the take, is not offered counting, approves it, and books the corrections.
    const approver = await personOnTheirOwnScreen(browser, who.slug, approverCode, '7391');
    await approver.page.goto('/app/inventory/reports/stock-take');
    await expect(approver.page.getByTestId('take-new'), 'the approver does not count').toHaveCount(0);
    await approver.page.getByTestId('take-open-1').click();
    await expect(approver.page.getByTestId('take-status')).toHaveText('Submitted');
    await approver.page.getByTestId('take-approve').click();
    await approver.page.getByTestId('take-decision-confirm').click();
    await expect(approver.page.getByTestId('take-status')).toHaveText('Approved');
    await approver.page.getByTestId('take-reconcile').click();
    await approver.page.getByTestId('confirm-ok').click();
    await expect(approver.page.getByTestId('take-status')).toHaveText('Reconciled');
    await approver.context.close();
    const gin = ((await api(page, 'GET', '/api/v1/inventory/items?search=Gin&pageSize=5')).body.result.items as { name: string; onHand: number }[]).find((i) => i.name === 'Gin')!;
    expect(gin.onHand, 'the correction was booked: 12 on the book, 10 counted').toBe(10);

    // A holder of Approve alone: the server will not list the takes (it needs View), though it would take their decision. So the screen cannot be opened by them.
    const only = await personOnTheirOwnScreen(browser, who.slug, onlyCode, '5937');
    const list = await api(only.page, 'GET', '/api/v1/inventory/stock-takes');
    expect(list.status, 'the list needs the View right').toBe(403);
    const decision = await api(only.page, 'POST', '/api/v1/inventory/stock-takes/00000000-0000-4000-8000-000000000001/decision', { approve: true, note: null });
    expect(decision.status, 'the decision route does not ask for View: it gets as far as looking for the take').toBe(404);
    await only.context.close();
  });
});
