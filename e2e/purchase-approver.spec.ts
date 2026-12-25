import { Page, expect, test } from '@playwright/test';
import { newContext, registerViaUi } from './helpers';

/**
 * FND-065. A person who may APPROVE purchase orders but not manage them used to be able to open the Purchase Orders menu entry and then nothing: the list and the order asked
 * for the manage right. The server now has two read-only routes for an approver (the orders waiting for their approval and the ones they approved); the screens use them for
 * someone who holds the approve right and not the manage right. Nothing is stubbed: a custom role holding only the approve right, a buyer's orders, and the approver's own
 * browser.
 */

async function ownerInApp(page: Page) {
  const who = await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  return who;
}

async function newItem(page: Page, name: string, barcode: string): Promise<void> {
  await page.goto('/app/inventory/items');
  await page.getByTestId('item-new').click();
  await page.getByTestId('item-name').fill(name);
  await page.getByTestId('item-barcode').fill(barcode);
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId(`item-${name}`)).toBeVisible();
}

/** An order for 6 of the item at 20 each from a new supplier: posted for approval, or left as a draft. Returns its address. */
async function raiseOrder(page: Page, supplier: string, barcode: string, post: boolean): Promise<string> {
  await page.goto('/app/purchasing/orders/new');
  await page.waitForLoadState('networkidle');
  await page.getByTestId('po-supplier-new').click();
  await page.getByTestId('supplier-name').fill(supplier);
  await page.getByTestId('supplier-save').click();
  await expect(page.getByTestId('po-supplier-name')).toHaveText(supplier);
  await page.getByTestId('po-scan').fill(barcode);
  await page.getByTestId('po-scan').press('Enter');
  await page.getByTestId('line-qty-0').fill('6');
  await page.getByTestId('line-cost-0').fill('20');
  await expect(page.getByTestId('po-total')).toHaveText('120.00');
  if (post) {
    await page.getByTestId('po-post').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('po-status')).toContainText('Posted');
  } else {
    await page.getByTestId('po-save').click();
    await expect(page.getByTestId('po-number')).toContainText(/^PO-/);
  }
  return page.url().replace(/^https?:\/\/[^/]+/, '');
}

async function pinSignIn(page: Page, slug: string, code: string, pin: string): Promise<void> {
  await page.goto('/login');
  await page.getByTestId('login-slug').fill(slug);
  await page.getByTestId('mode-pin').click();
  await page.getByTestId('login-code').fill(code);
  await page.getByTestId('login-pin').fill(pin);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL(/\/app\//);
}

test.describe('An approver who may not manage orders (FND-065)', () => {
  test('reads the orders that wait for them and the ones they approved, decides them, and can raise, change and share nothing', async ({ page, browser }) => {
    test.setTimeout(300_000);
    const who = await ownerInApp(page);
    await newItem(page, 'Woodford Reserve', '5000281000011');

    // The buyer (the owner here) has one order posted and waiting, one posted that will be decided by someone else, and one still a draft.
    const waiting = await raiseOrder(page, 'Highland Distillers', '5000281000011', true);
    const waitingNumber = (await page.getByTestId('po-number').innerText()).trim();
    const other = await raiseOrder(page, 'Lowland Spirits', '5000281000011', true);
    const otherNumber = (await page.getByTestId('po-number').innerText()).trim();
    await page.getByTestId('po-approve').click();                                     // the owner decides this one: it is not the approver's
    await expect(page.getByTestId('po-status')).toContainText('Approved');
    const draft = await raiseOrder(page, 'Draft Dealers', '5000281000011', false);
    const draftNumber = (await page.getByTestId('po-number').innerText()).trim();

    // A role that holds the approve right and nothing that manages orders, and two people: one who approves, one who only receives.
    await page.goto('/app/staff');
    await page.getByTestId('tab-roles').click();
    await page.getByTestId('new-role').click();
    await page.getByTestId('role-name').fill('Order approver');
    await page.getByTestId('perm-inventory.purchase.approve').check();
    await page.getByTestId('save-role').click();
    await expect(page.getByTestId('role-Order approver')).toBeVisible();
    const add = async (name: string, pin: string, tick: () => Promise<void>): Promise<string> => {
      await page.goto('/app/staff');
      await page.getByTestId('add-staff').click();
      await page.getByTestId('new-name').fill(name);
      await page.getByTestId('new-pin').fill(pin);
      await tick();
      await page.getByTestId('create-staff').click();
      const code = (await page.getByTestId('staff-added-code').innerText()).trim();
      await page.getByTestId('staff-added-done').click();
      return code;
    };
    const approverCode = await add('Abel Approver', '5827', () => page.getByLabel('Order approver', { exact: true }).check());
    const clerkCode = await add('Marcus Thorne', '6391', () => page.getByTestId('new-role-receiver').check());

    const a = await newContext(browser);
    await pinSignIn(a.page, who.slug, approverCode, '5827');

    // The list: what waits for them, and a plain sentence about what they see. There is nothing to raise and nothing to search by.
    await a.page.goto('/app/purchasing/orders');
    await expect(a.page.getByTestId('po-approver-note')).toContainText('waiting for your approval');
    await expect(a.page.getByTestId(`po-row-${waitingNumber}`)).toBeVisible();
    await expect(a.page.getByTestId('po-table')).not.toContainText(otherNumber);      // approved by someone else
    await expect(a.page.getByTestId('po-table')).not.toContainText(draftNumber);      // a draft is the buyer's
    await expect(a.page.getByTestId('po-total-count')).toHaveText('1 document(s)');
    for (const id of ['po-new', 'po-new-return', 'po-new-transfer', 'po-new-direct', 'po-search', 'po-filter-type']) await expect(a.page.getByTestId(id), `${id} is not offered to an approver`).toHaveCount(0);

    // The order: read only, with what is needed to decide, and no way to change it or to send the supplier its link.
    await a.page.getByTestId(`po-row-${waitingNumber}`).getByRole('link').click();
    await expect(a.page.getByTestId('po-number')).toHaveText(waitingNumber);
    await expect(a.page.getByTestId('po-status')).toContainText('Posted');
    await expect(a.page.getByTestId('line-0')).toContainText('Woodford Reserve');
    await expect(a.page.getByTestId('po-total')).toHaveText('120.00');
    await expect(a.page.getByTestId('po-approve')).toBeVisible();
    await expect(a.page.getByTestId('po-reject')).toBeVisible();
    for (const id of ['po-save', 'po-post', 'po-share', 'po-void', 'po-cancel-doc']) await expect(a.page.getByTestId(id), `${id} is not offered to an approver`).toHaveCount(0);
    await expect(a.page.getByTestId('line-qty-0')).toBeDisabled();

    // Starting a new order is not theirs: the address leads back to the list.
    await a.page.goto('/app/purchasing/orders/new');
    await expect(a.page).toHaveURL(/\/app\/purchasing\/orders$/);

    // An order that is not theirs to read (a draft) is refused with the server's sentence, not shown.
    // The sentence appears when the page's read of the order has been refused, after it has read the branches and the settings first: the wait is for that read, not for ten seconds of the screen being empty (FND-296).
    const refused = a.page.waitForResponse((r) => /\/api\/v1\/purchasing\/orders\/for-approval\/[0-9a-f-]{36}$/.test(r.url()) && r.request().method() === 'GET');
    await a.page.goto(draft);
    expect((await refused).ok(), 'the server refused the read of a draft').toBe(false);
    await expect(a.page.getByTestId('po-error')).toContainText('waiting for your approval');
    await expect(a.page.getByTestId('po-approve')).toHaveCount(0);

    // They approve the one that waits; it stays on their list as one they approved.
    await a.page.goto(waiting);
    await a.page.getByTestId('po-approve').click();
    await expect(a.page.getByTestId('po-status')).toContainText('Approved');
    await a.page.goto('/app/purchasing/orders');
    await expect(a.page.getByTestId(`po-row-${waitingNumber}`)).toContainText('Approved');
    await expect(a.page.getByTestId('po-total-count')).toHaveText('1 document(s)');
    await a.context.close();

    // Someone who holds neither right still has no way in.
    const clerk = await newContext(browser);
    await pinSignIn(clerk.page, who.slug, clerkCode, '6391');
    await clerk.page.goto(waiting);
    await expect(clerk.page.getByRole('heading', { name: 'No access' })).toBeVisible();
    await clerk.page.goto('/app/purchasing/orders');
    await expect(clerk.page.getByRole('heading', { name: 'No access' })).toBeVisible();
    await clerk.context.close();
  });
});
