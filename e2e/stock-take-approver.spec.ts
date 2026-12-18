import { expect, test } from '@playwright/test';
import { addPinStaff, personOnTheirOwnScreen } from './controls-helpers';
import { addItem, stockUp } from './phone-helpers';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * W11, finding 136.5, and W12, FND-333: who may approve and reconcile a stock take on the Stock Take screen. The server keeps three rights apart: `inventory.stocktake.view` (read the takes), `.perform` (create,
 * count, submit) and `.approve` (decide and reconcile). A person with View and Approve and no Perform must be able to approve a submitted count and book its corrections from the screen, and a counter
 * must not be offered either. Since the server's list and open routes take ANY ONE of the three rights (FND-333), a holder of Approve ALONE opens the screen too (the menu entry and the route follow), reads the take
 * they are asked to approve, decides it and books its corrections; they see no Variance report (that report still needs View). Everything here is against the real server.
 */

async function roleOf(page: import('@playwright/test').Page, name: string, permissions: string[]): Promise<string> {
  const made = await api(page, 'POST', '/api/v1/roles', { name, description: null, permissions });
  expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBeLessThan(300);
  return (made.body.result as { id: string }).id;
}

test.describe('Stock take: who may approve and reconcile (136.5)', () => {
  test('a holder of View and Approve approves and reconciles from the screen, a counter is not offered either, and a holder of Approve alone opens the screen, approves and reconciles too', async ({ page, browser }) => {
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
    await expect(approver.page.getByTestId('take-list')).toBeVisible();           // the list is drawn before "not offered" can mean anything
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

    // A second count, made by a counter: 9 where the book says 10.
    const counter2 = await personOnTheirOwnScreen(browser, who.slug, counterCode, '4826');
    await counter2.page.goto('/app/inventory/reports/stock-take');
    await counter2.page.getByTestId('take-new').click();
    await counter2.page.getByTestId('take-create').click();
    await counter2.page.getByTestId('take-start').click();
    await expect(counter2.page.getByTestId('take-status')).toHaveText('Counting');
    await counter2.page.getByTestId('count-Gin').fill('9');
    await counter2.page.getByTestId('explain-Gin').fill('One was a tasting measure');
    await counter2.page.getByTestId('take-submit').click();
    await expect(counter2.page.getByTestId('take-status')).toHaveText('Submitted');
    await counter2.context.close();

    // A holder of Approve alone (FND-333): the server lists the takes for any one of the three rights, so the menu entry and the screen are theirs. They read the take, are not offered counting or the variance
    // report (which needs View), approve it and book its corrections.
    const only = await personOnTheirOwnScreen(browser, who.slug, onlyCode, '5937');
    const list = await api(only.page, 'GET', '/api/v1/inventory/stock-takes');
    expect(list.status, 'the list takes any one of View, Perform and Approve').toBe(200);
    await only.page.goto('/app/inventory/reports/stock-take');
    await expect(only.page.getByTestId('take-list')).toBeVisible();
    await expect(only.page.getByTestId('take-new'), 'Approve alone does not count').toHaveCount(0);
    await expect(only.page.getByTestId('tab-report'), 'the variance report needs View').toHaveCount(0);
    await only.page.getByTestId('take-open-2').click();
    await expect(only.page.getByTestId('take-status')).toHaveText('Submitted');
    await only.page.getByTestId('take-approve').click();
    await only.page.getByTestId('take-decision-confirm').click();
    await expect(only.page.getByTestId('take-status')).toHaveText('Approved');
    await only.page.getByTestId('take-reconcile').click();
    await only.page.getByTestId('confirm-ok').click();
    await expect(only.page.getByTestId('take-status')).toHaveText('Reconciled');
    await only.context.close();
    const gin2 = ((await api(page, 'GET', '/api/v1/inventory/items?search=Gin&pageSize=5')).body.result.items as { name: string; onHand: number }[]).find((i) => i.name === 'Gin')!;
    expect(gin2.onHand, 'the second correction was booked: 10 on the book, 9 counted').toBe(9);
    // The menu entry is theirs too.
    const again = await personOnTheirOwnScreen(browser, who.slug, onlyCode, '5937');
    await again.page.goto('/app/inventory/reports/stock-take');
    await expect(again.page.getByRole('heading', { name: 'No access' })).toHaveCount(0);
    await again.context.close();
  });
});
