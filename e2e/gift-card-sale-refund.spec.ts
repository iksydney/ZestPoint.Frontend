import { expect, test } from '@playwright/test';
import { addPinStaff, openActivityLog, personOnTheirOwnScreen, roleIdOf } from './controls-helpers';
import { cardOf, publicState, refundRoute, sellCard } from './gift-card-helpers';
import { ownerInApp, api } from './till-tax-helpers';

/**
 * W11, backend B6: money taken for a gift card can be refunded, a WHOLE payment at a time, and the card is cancelled with it (its code never works again). The ordinary refund right is needed (or a manager's
 * details, as at any refund). The server refuses a part of the payment (400), a card that has been spent from or been replaced by a new card (409, in words that say what a manager can do instead), and a card
 * that was never issued. The refund window used to say "cannot be refunded here" and offer nothing; it now offers the payment with the amount fixed to the whole of it, says the card goes with it, and says so
 * again when it is done. Everything here is against the real server: sellers, cards and refunds are real.
 *
 * The spent-from case is in refund.spec.ts (the card there paid for two soaps).
 */

test.describe('Money taken for a gift card is refunded whole, and the card is cancelled with it (W11)', () => {
  test('the owner refunds an unspent card from My Sales: the amount is fixed to the whole payment, a part is refused by the server, the card is cancelled and the Activity log says so', async ({ page }) => {
    test.slow();
    await ownerInApp(page);
    const card = await sellCard(page, 3000);
    expect((await cardOf(page, card)).state).toBe('Active');
    expect((await publicState(page, card.code))?.state).toBe('Active');

    // The server takes the whole payment only: a part of it is a 400 with the amount named, and the card is untouched.
    const part = await api(page, 'POST', refundRoute(card), { amount: 1000, reason: 'Only a part', idempotencyKey: 'gs-part-0001' });
    expect(part.status, JSON.stringify(part.body)).toBe(400);
    expect(JSON.stringify(part.body)).toContain('Money taken for a gift card is refunded in full');
    expect((await cardOf(page, card)).state).toBe('Active');

    // The window: the note says what a refund of a card sale does, the payment is offered, the amount cannot be typed over, and the whole payment goes back.
    await page.goto('/app/pos/my-sales');
    await page.getByTestId('filter-apply').click();
    await page.getByTestId(`sale-refund-${card.bill}`).click();
    await expect(page.getByTestId('refund-dialog')).toBeVisible();
    await expect(page.getByTestId('refund-gift-sale')).toContainText('the card is cancelled with it');
    await expect(page.getByTestId('refund-gift-sale')).not.toContainText('cannot be refunded here. If the card was lost');   // the old words
    await page.getByTestId('refund-open-0').click();
    await expect(page.getByTestId('refund-amount')).toHaveValue('3000');
    await expect(page.getByTestId('refund-amount')).toHaveAttribute('readonly', '');
    await expect(page.getByTestId('refund-left')).toContainText('The whole payment goes back at once');
    await page.getByTestId('refund-amount').fill('1000', { timeout: 1500 }).catch(() => undefined);                 // a read-only box refuses typing
    await expect(page.getByTestId('refund-amount')).toHaveValue('3000');
    await page.getByTestId('refund-reason').fill('The customer changed their mind');
    await page.getByTestId('refund-submit').click();
    await expect(page.getByTestId('refund-done')).toContainText('Refund of');
    await expect(page.getByTestId('refund-done')).toContainText('3,000.00');
    await expect(page.getByTestId('refund-done')).toContainText('The gift card was cancelled: its code no longer works.');

    // The card is cancelled on the server and for whoever tries its code.
    const after = await cardOf(page, card);
    expect(after.state).toBe('Cancelled');
    expect(after.balance).toBe(0);
    expect((await publicState(page, card.code))?.state).toBe('Cancelled');
    const gone = await api(page, 'POST', '/api/v1/orders/gift-card-balance', { code: card.code });
    expect(gone.status).toBe(200);
    expect(gone.body.result.state, 'the till that is asked for the card is told it is cancelled, with nothing on it').toBe('Cancelled');
    expect(gone.body.result.balance).toBe(0);

    // A second refund of the same payment has nothing left to give back.
    await page.getByTestId('refund-close').click();
    const again = await api(page, 'POST', refundRoute(card), { amount: 3000, reason: 'Twice', idempotencyKey: 'gs-twice-0001' });
    expect(again.status, JSON.stringify(again.body)).toBeGreaterThanOrEqual(400);

    // The Activity log files the cancellation under Gift cards, in plain words.
    await openActivityLog(page, 'giftcard.');
    const table = page.getByTestId('audit-table');
    await expect(table).toContainText('giftcard.cancelled_by_refund');
    await expect(table.getByTestId('audit-words').first()).toHaveText('A gift card was cancelled because the money paid for it was refunded');
  });

  test('a cashier needs a manager for it, as at any refund; a card that was replaced by a new one is refused with the server\'s words and nothing changes', async ({ page, browser }) => {
    test.slow();
    const who = await ownerInApp(page);
    const cashierCode = await addPinStaff(page, 'Cash Ier', await roleIdOf(page, 'cashier'), '4826');
    const managerCode = await addPinStaff(page, 'Gina Manager', await roleIdOf(page, 'general-manager'), '7391');
    const sold = await sellCard(page, 2000);
    const replaced = await sellCard(page, 1500, 'Tunde');

    // The owner cancels the second card and issues a new one for what is on it (the lost-card route): the sale of the old card can no longer be refunded, and the server says what to do.
    const reissued = await api(page, 'POST', `/api/v1/gift-cards/${replaced.cardId}/cancel-reissue`, { reason: 'Lost by the customer' });
    expect(reissued.status, JSON.stringify(reissued.body).slice(0, 300)).toBeLessThan(300);
    const refused = await api(page, 'POST', refundRoute(replaced), { amount: 1500, reason: 'After the card was replaced', idempotencyKey: 'gs-replaced-01' });
    expect(refused.status, JSON.stringify(refused.body)).toBe(409);
    expect(refused.body.message).toContain('This card was cancelled and its balance moved to a new card, so the money cannot be refunded here.');
    expect(refused.body.message).toContain('A manager can cancel the new card instead (Gift Cards).');

    // The cashier on a screen of their own: the ordinary route is closed to them, a wrong PIN is refused, the manager's details approve it, and the refund slip names who approved.
    const { context, page: till } = await personOnTheirOwnScreen(browser, who.slug, cashierCode, '4826');
    const plain = await api(till, 'POST', refundRoute(sold), { amount: 2000, reason: 'No right', idempotencyKey: 'gs-cashier-01' });
    expect(plain.status).toBe(403);
    const wrong = await api(till, 'POST', refundRoute(sold, true), { amount: 2000, reason: 'Wrong PIN', idempotencyKey: 'gs-cashier-02', authorizer: { staffCode: managerCode, pin: '0000' } });
    expect(wrong.status, JSON.stringify(wrong.body)).toBeGreaterThanOrEqual(400);
    expect((await cardOf(page, sold)).state, 'a refused approval changes nothing').toBe('Active');
    const approved = await api(till, 'POST', refundRoute(sold, true), { amount: 2000, reason: 'Customer returned the card', idempotencyKey: 'gs-cashier-03', authorizer: { staffCode: managerCode, pin: '7391' } });
    expect(approved.status, JSON.stringify(approved.body).slice(0, 300)).toBeLessThan(300);
    expect(approved.body.result.refundSlip.approvedBy).toBe('Gina Manager');
    expect(approved.body.result.giftCard.status ?? approved.body.result.giftCard.state).toBe('Cancelled');
    expect((await cardOf(page, sold)).state).toBe('Cancelled');
    await context.close();
  });
});
