import { Page, expect, test } from '@playwright/test';
import { addPinStaff, openActivityLog, personOnTheirOwnScreen, roleIdOf } from './controls-helpers';
import { cardOf, publicState, refundRoute, sellCard } from './gift-card-helpers';
import { openPos } from './helpers';
import { goOffline, ownerInApp, api } from './till-tax-helpers';

/**
 * W11, backend B6 (owner's decision 2026-11-24, FND-130 item 2): a customer has lost a gift card and a cashier, who may not manage gift cards, finds it at the till and has it cancelled and issued again with a
 * manager's approval. `POST gift-cards/lookup` finds at most ten cards that are not cancelled and still hold something, by the number, the last four characters, or what the holder gave (name, phone, e-mail),
 * and `POST gift-cards/{id}/cancel-reissue/authorised` cancels the chosen one in the manager's name and issues a new card for what is left (the code is shown once). The approval is a manager's staff code and PIN
 * (or e-mail and password) typed at the till; a person who holds the right to manage gift cards sends none. What a manager types is never stored, queued or logged: it goes in those two calls and nowhere else,
 * is wiped after a refusal and when the window closes. Everything here is against the real server.
 */

const MANAGER_PIN = '7391';

/** Everything the page keeps on the device that a secret could be in: both storages and the three stores of the offline database, as text. */
const keptOnDevice = (page: Page): Promise<string> => page.evaluate(async () => {
  const parts: string[] = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })];
  const db = await new Promise<IDBDatabase>((resolve, reject) => { const o = indexedDB.open('zestpoint'); o.onsuccess = () => resolve(o.result); o.onerror = () => reject(o.error); });
  for (const name of Array.from(db.objectStoreNames)) {
    parts.push(JSON.stringify(await new Promise((resolve, reject) => { const all = db.transaction(name).objectStore(name).getAll(); all.onsuccess = () => resolve(all.result); all.onerror = () => reject(all.error); })));
  }
  db.close();
  return parts.join('\n');
});

test.describe('A lost gift card is found and reissued at the till with a manager\'s approval (W11)', () => {
  test('a cashier finds the card with a manager\'s details, replaces it, and nothing the manager typed is kept; refusals are worded by the server and the Activity log says it all', async ({ page, browser }) => {
    test.setTimeout(300_000);
    const who = await ownerInApp(page);
    const cashierRole = await roleIdOf(page, 'cashier');
    const cashierCode = await addPinStaff(page, 'Cash Ier', cashierRole, '4826');
    const otherCashier = await addPinStaff(page, 'Other Cashier', cashierRole, '5937');
    const managerCode = await addPinStaff(page, 'Gina Manager', await roleIdOf(page, 'general-manager'), MANAGER_PIN);

    // Three cards: one to be lost, one that was refunded (cancelled: not shown), and a plain one that also matches nothing typed below.
    const lost = await sellCard(page, 4000, 'Chidi Okeke');
    const refunded = await sellCard(page, 1000, 'Chidi Refunded');
    const other = await sellCard(page, 2500, 'Ngozi Eze');
    expect((await api(page, 'POST', refundRoute(refunded), { amount: 1000, reason: 'Returned', idempotencyKey: 'lost-refunded-01' })).status).toBeLessThan(300);

    const { context, page: till } = await personOnTheirOwnScreen(browser, who.slug, cashierCode, '4826');
    const posts: { url: string; body: string }[] = [];
    till.on('request', (r) => { if (r.method() === 'POST') posts.push({ url: r.url(), body: r.postData() ?? '' }); });
    await openPos(till);

    // The button is at the till; the window asks for a manager, and a search cannot go out before the manager's details are typed.
    await till.getByTestId('lost-gift-card').click();
    await expect(till.getByTestId('lost-card')).toBeVisible();
    await expect(till.getByTestId('lost-manager-note')).toHaveCount(0);
    await expect(till.getByTestId('lost-authoriser')).toBeVisible();
    await till.getByTestId('lost-search').fill('Chidi');
    await expect(till.getByTestId('lost-find')).toBeDisabled();

    // A person who is not a manager: the server refuses in its own words, shown as they came, and the typed PIN is wiped from the box.
    await till.getByTestId('auth-code').fill(otherCashier);
    await till.getByTestId('auth-pin').fill('5937');
    await expect(till.getByTestId('lost-find')).toBeEnabled();
    await till.getByTestId('lost-find').click();
    await expect(till.getByTestId('lost-problem')).toBeVisible();
    const refusal = (await till.getByTestId('lost-problem').innerText()).trim();
    expect(refusal.length, 'the server worded the refusal').toBeGreaterThan(10);
    await expect(till.getByTestId('auth-pin')).toHaveValue('');
    await expect(till.getByTestId('lost-results')).toHaveCount(0);

    // The manager's details: the card is found by part of the holder's name; the refunded one is not listed; the other is not matched.
    await till.getByTestId('auth-code').fill(managerCode);
    await till.getByTestId('auth-pin').fill(MANAGER_PIN);
    await till.getByTestId('lost-find').click();
    await expect(till.getByTestId('lost-results')).toBeVisible();
    await expect(till.getByTestId(`lost-card-${lost.number}`)).toContainText('4,000.00 left');
    await expect(till.getByTestId(`lost-card-${lost.number}`)).toContainText('Chidi Okeke');
    await expect(till.getByTestId(`lost-card-${refunded.number}`), 'a cancelled card is not shown').toHaveCount(0);
    await expect(till.getByTestId(`lost-card-${other.number}`)).toHaveCount(0);

    // A search that matches nothing says so in words.
    await till.getByTestId('lost-search').fill('Nobody Atall');
    await till.getByTestId('lost-find').click();
    await expect(till.getByTestId('lost-none')).toBeVisible();

    // Choose the card, give the reason, replace it: a new card is shown once, with the code.
    await till.getByTestId('lost-search').fill(lost.code.replace(/\s/g, '').slice(-4));
    await till.getByTestId('lost-find').click();
    await till.getByTestId(`lost-choose-${lost.number}`).click();
    await expect(till.getByTestId('lost-form')).toContainText('4,000.00');
    await expect(till.getByTestId('lost-replace')).toBeDisabled();                       // a reason is needed
    await till.getByTestId('lost-reason').fill('Lost on the bus');
    await till.getByTestId('lost-replace').click();
    await expect(till.getByTestId('gift-card-issued')).toBeVisible();
    const newCode = (await till.getByTestId('gift-card-code').innerText()).trim();
    expect(newCode).not.toBe(lost.code);

    // On the server: the old card is cancelled in the manager's name with the reason, and its balance is on the new one.
    const old = await cardOf(page, lost);
    expect(old.state).toBe('Cancelled');
    expect(old.cancelledByName).toBe('Gina Manager');
    expect(old.cancelReason).toContain('Lost on the bus');
    expect(old.replacedByNumber, 'the old card names the card that replaced it').toBeTruthy();
    expect(await publicState(page, lost.code)).toMatchObject({ state: 'Cancelled' });
    expect(await publicState(page, newCode)).toMatchObject({ state: 'Active', balance: 4000 });

    // Closing the card window leaves nothing: reopened, the window is empty (no search, no manager's details), and neither the PIN nor either code is on the device.
    await till.getByTestId('gift-card-done').click();
    await expect(till.getByTestId('gift-card-issued')).toHaveCount(0);
    await till.getByTestId('lost-gift-card').click();
    await expect(till.getByTestId('lost-search')).toHaveValue('');
    await expect(till.getByTestId('auth-pin')).toHaveValue('');
    await expect(till.getByTestId('auth-code')).toHaveValue('');
    await till.getByTestId('lost-search').fill('Chidi');
    await expect(till.getByTestId('lost-find'), 'the manager\'s approval did not outlive the window: a search needs their details typed again').toBeDisabled();
    await till.getByTestId('lost-close').click();
    const kept = await keptOnDevice(till);
    expect(kept, 'the manager\'s PIN is not stored on the device').not.toContain(MANAGER_PIN);
    expect(kept, 'the new code is not stored on the device').not.toContain(newCode);
    expect(kept.replace(/\s/g, ''), 'neither is the new code without its spaces').not.toContain(newCode.replace(/\s/g, ''));
    // And the PIN went only in the two calls made for it: no other request carried it.
    const carrying = posts.filter((p) => p.body.includes(MANAGER_PIN)).map((p) => p.url.replace(/^https?:\/\/[^/]+/, '').replace(/[0-9a-f-]{36}/, '{id}'));
    expect(carrying.length).toBeGreaterThan(0);
    for (const url of carrying) expect(url, 'a request that carries the PIN').toMatch(/^\/api\/v1\/gift-cards\/(lookup|\{id\}\/cancel-reissue\/authorised)$/);

    // Offline: finding a card needs the server, so the window says so and the button does nothing.
    await till.getByTestId('lost-gift-card').click();
    await goOffline(till, context);
    await expect(till.getByTestId('lost-offline')).toBeVisible();
    await expect(till.getByTestId('lost-find')).toBeDisabled();
    await context.setOffline(false);
    await context.close();

    // The Activity log files all three under Gift cards, in plain words, and the PIN is not in them.
    await openActivityLog(page, 'giftcard.');
    const table = page.getByTestId('audit-table');
    for (const action of ['giftcard.looked_up', 'giftcard.cancelled_reissued', 'giftcard.authorisation_refused']) await expect(table).toContainText(action);
    await expect(table.getByTestId('audit-words').filter({ hasText: 'A customer\'s lost gift card was looked for at the till' }).first()).toBeVisible();
    await expect(table.getByTestId('audit-words').filter({ hasText: 'A gift card was cancelled and issued again on a new card' }).first()).toBeVisible();
    await expect(table.getByTestId('audit-words').filter({ hasText: 'A manager\'s details for finding or reissuing a gift card were refused' }).first()).toBeVisible();
    await expect(table).not.toContainText(MANAGER_PIN);
  });

  test('a person who may manage gift cards types no manager\'s details, and none are sent', async ({ page }) => {
    test.setTimeout(180_000);
    await ownerInApp(page);
    const card = await sellCard(page, 1800, 'Ada Obi');
    const posts: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && /gift-cards\/(lookup|[0-9a-f-]{36}\/cancel-reissue\/authorised)$/.test(r.url())) posts.push(`${r.url().split('/').pop()}:${r.postData() ?? ''}`); });
    await openPos(page);
    await page.getByTestId('lost-gift-card').click();
    await expect(page.getByTestId('lost-manager-note')).toContainText('You may manage gift cards');
    await expect(page.getByTestId('lost-authoriser')).toHaveCount(0);
    await page.getByTestId('lost-search').fill('Ada Obi');
    await page.getByTestId('lost-find').click();
    await page.getByTestId(`lost-choose-${card.number}`).click();
    await page.getByTestId('lost-reason').fill('Stolen from a bag');
    await page.getByTestId('lost-replace').click();
    await expect(page.getByTestId('gift-card-issued')).toBeVisible();
    expect((await cardOf(page, card)).state).toBe('Cancelled');
    expect(posts.length, 'the search and the replacement were both sent').toBe(2);
    for (const p of posts) expect(p, 'a holder sends no authorizer').not.toContain('authorizer');
  });
});
