import { expect, test } from '@playwright/test';
import { ownerInApp } from './till-tax-helpers';
import { ACTION_WORDS } from '../src/app/features/staff-rbac/audit-words';

/**
 * W11, backend B6: the server records new kinds of activity, and the Activity log says each in plain words beside its code and files it under a kind of activity the owner can pick: gift cards refunded, looked for or
 * reissued at the till, a gift card slip reported printed, a batch undone, a receipt or an order's web link switched off, a phone signing in, and a phone's 90 days ending. The server's list is replaced by a made-up
 * one holding one row of each, because the point is what the screen says of each action it is given (the real ones are in the specs that cause them: gift-card-sale-refund, lost-gift-card, link-switch-off,
 * production-undo, new-phone-notice). A code the screen has no words for still shows its code.
 */

const NEW_ACTIONS: readonly (readonly [string, string])[] = [
  ['auth.phone.signed_in', 'Someone signed in on a phone (newPhone says whether it was a phone they had not used before)'],
  ['auth.session.phone_ceiling', 'A phone\'s sign-in was ended because it reached its 90 days: the person signs in again'],
  ['giftcard.cancelled_by_refund', 'A gift card was cancelled because the money paid for it was refunded'],
  ['giftcard.looked_up', 'A customer\'s lost gift card was looked for at the till (how many were found, never a code)'],
  ['giftcard.cancelled_reissued', 'A gift card was cancelled and issued again on a new card (who asked and who approved it are in the details)'],
  ['giftcard.authorisation_refused', 'A manager\'s details for finding or reissuing a gift card were refused'],
  ['giftcard.slip_printed', 'A gift card slip was reported printed (the card, how many copies and the printer; never the code)'],
  ['kitchen.production.undone', 'A batch was undone: its ingredients went back into stock and its portions came off the shelf'],
  ['pos.receipt.link_switched_off', 'The web link of a receipt was switched off for good'],
  ['purchasing.order.link_switched_off', 'The web link of a purchase order was switched off for good']
];

/** W13, FND-342: actions the server writes for orders and goods received start `purchase.`; the kind Purchasing used to look for `purchasing.` only and found none of them. */
const PURCHASE_ACTIONS: readonly string[] = ['purchase.order.created', 'purchase.goods.received', 'purchase.direct.waiting'];

/** W14, FND-346: one action of each family that no kind used to find, with the kind that holds it and the start the server is asked for. */
const FAMILY_ACTIONS: readonly (readonly [string, string, string])[] = [
  ['stations.created', 'Preparation stations', 'stations.'], ['prices.changed', 'Prices and price lists', 'prices.'], ['tables.created', 'Tables and table ordering', 'table'],
  ['tableorder.accepted', 'Tables and table ordering', 'table'], ['tax.rate.created', 'Tax rates', 'tax.'], ['printers.created', 'Printers', 'printers.'], ['messages.retry', 'Messages', 'messages.'],
  ['consignment.sent', 'Goods out with agents', 'consignment.'], ['daily_summary.sent', 'Daily summary', 'daily_summary.'], ['loss_prevention.alert.reviewed', 'Loss prevention', 'loss_prevention.'],
  ['onboarding.completed', 'Getting started', 'onboarding.'], ['report.exported', 'Reports exported', 'report.'], ['subscription.plan.changed', 'Subscription', 'subscription.'],
  ['support.ticket.created', 'Support tickets', 'support.'], ['platform.support.status', 'Done by the ZestPoint team', 'platform.'], ['roles.manager_rights_granted', 'Roles', 'role']
];

const row = (action: string, n: number) => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, occurredAtUtc: '2026-12-14T10:00:00Z', actorName: 'Sade Owner', actorMembershipId: null, action, entityType: 'Test', entityId: null,
  detailsJson: '{"made":"up"}', ipAddress: null
});

test.describe('The Activity log says the new kinds of activity in plain words (W11)', () => {
  test('each new action has its words beside its code, and its kind of activity filters to it', async ({ page }) => {
    test.setTimeout(120_000);
    await ownerInApp(page);
    const all = [...NEW_ACTIONS.map(([a], i) => row(a, i + 1)), ...PURCHASE_ACTIONS.map((a, i) => row(a, 50 + i)), row('something.new.unknown', 99)];
    const asked: string[] = [];
    await page.route(/\/api\/v1\/audit(\?.*)?$/, async (route) => {
      const filter = new URL(route.request().url()).searchParams.get('action') ?? '';
      asked.push(filter);
      const items = all.filter((r) => r.action.startsWith(filter));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: { items, total: items.length, page: 1, pageSize: 25 }, message: null, code: null, errors: null, successful: true }) });
    });

    await page.goto('/app/staff');
    await page.getByRole('tab', { name: 'Activity log' }).click();
    const table = page.getByTestId('audit-table');
    await expect(table).toContainText('auth.phone.signed_in');

    // Every new action: its code, and its words in the same row.
    for (const [action, words] of NEW_ACTIONS) {
      const line = table.getByRole('row').filter({ hasText: action });
      await expect(line, `${action} is listed`).toHaveCount(1);
      await expect(line.getByTestId('audit-words'), `${action} has its words`).toHaveText(words);
    }
    // A code with no words yet is shown as its code alone: nothing is invented.
    const unknown = table.getByRole('row').filter({ hasText: 'something.new.unknown' });
    await expect(unknown).toHaveCount(1);
    await expect(unknown.getByTestId('audit-words')).toHaveCount(0);

    // The kinds of activity that hold them.
    const pick = async (label: string, filter: string, shown: readonly string[], hidden: readonly string[]) => {
      await page.getByTestId('audit-filter').selectOption({ label });
      await expect.poll(() => asked[asked.length - 1], { message: `${label} asks the server for ${filter}` }).toBe(filter);
      for (const a of shown) await expect(table, `${label} shows ${a}`).toContainText(a);
      for (const a of hidden) await expect(table, `${label} hides ${a}`).not.toContainText(a);
    };
    await pick('Gift cards', 'giftcard.', ['giftcard.cancelled_by_refund', 'giftcard.looked_up', 'giftcard.cancelled_reissued', 'giftcard.authorisation_refused', 'giftcard.slip_printed'], ['kitchen.production.undone', 'auth.phone.signed_in']);
    await pick('Kitchen and production', 'kitchen.', ['kitchen.production.undone'], ['giftcard.looked_up']);
    await pick('Sign-ins and sessions', 'auth.', ['auth.phone.signed_in', 'auth.session.phone_ceiling'], ['giftcard.looked_up']);
    await pick('Receipts', 'pos.receipt', ['pos.receipt.link_switched_off'], ['purchasing.order.link_switched_off']);
    // Purchasing asks for the start both names share, so it finds a purchase order's link and an order, the goods received and goods waiting for a second person, and none of the till's actions.
    await pick('Purchasing', 'purchas', ['purchasing.order.link_switched_off', ...PURCHASE_ACTIONS], ['pos.receipt.link_switched_off', 'giftcard.looked_up']);
  });

  test('the actions no kind used to find (FND-346) are listed under a kind of their own, each in plain words beside its code', async ({ page }) => {
    test.setTimeout(120_000);
    await ownerInApp(page);
    const all = [...FAMILY_ACTIONS.map(([a], i) => row(a, 200 + i)), row('stock.something.else', 299)];
    const asked: string[] = [];
    await page.route(/\/api\/v1\/audit(\?.*)?$/, async (route) => {
      const filter = new URL(route.request().url()).searchParams.get('action') ?? '';
      asked.push(filter);
      const items = all.filter((r) => r.action.startsWith(filter));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: { items, total: items.length, page: 1, pageSize: 25 }, message: null, code: null, errors: null, successful: true }) });
    });
    await page.goto('/app/staff');
    await page.getByRole('tab', { name: 'Activity log' }).click();
    const table = page.getByTestId('audit-table');
    await expect(table).toContainText('stations.created');
    // Each action shows its words (the words of audit-words.ts) beside its code.
    for (const [action] of FAMILY_ACTIONS) {
      const words = ACTION_WORDS[action];
      expect(words, `${action} has words`).toBeTruthy();
      await expect(table.getByRole('row').filter({ hasText: action }).first().getByTestId('audit-words'), `${action} has its words`).toHaveText(words);
    }
    // Each kind is in the dropdown, asks the server for its start, and shows its own actions and none of the other kinds'.
    for (const [action, label, filter] of FAMILY_ACTIONS) {
      await page.getByTestId('audit-filter').selectOption({ label });
      await expect.poll(() => asked[asked.length - 1], { message: `${label} asks the server for ${filter}` }).toBe(filter);
      await expect(table, `${label} shows ${action}`).toContainText(action);
      await expect(table, `${label} hides an action of another kind`).not.toContainText('stock.something.else');
      for (const [other, otherLabel] of FAMILY_ACTIONS) if (otherLabel !== label) await expect(table, `${label} hides ${other}`).not.toContainText(other);
    }
  });
});
