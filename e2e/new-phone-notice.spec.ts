import { APIResponse, Page, expect, test } from '@playwright/test';
import { addPinStaff, openActivityLog, personOnTheirOwnScreen, roleIdOf } from './controls-helpers';
import { PASSWORD } from './helpers';
import { ownerInApp } from './till-tax-helpers';

/**
 * W11, backend B6 (owner's decision 118.2, 2026-11-24): when a person signs in on a phone the company has not seen them use before, the people who manage staff (the owner, and managers who hold the staff right,
 * but not the person who signed in) get a notice in their bell: "A new phone signed in", at Warning level, saying who and on which phone and where to go; it leads to the Staff screen, where that phone can be signed
 * out. The same phone signing in again is not new. The Activity log has one entry for every phone sign-in (`auth.phone.signed_in`) with `newPhone` saying which it was. The phone itself is the Flutter app, so the
 * sign-ins here are made the way the app makes them (`auth/native/pin-login`, `auth/native/login`); the website's part is the bell, the Staff link and the Activity log.
 */

const device = (id: string) => ({ deviceId: `e2e-${id}-${Math.random().toString(36).slice(2, 10)}-0001`, platform: 'android', appVersion: '1.0.0', manufacturer: 'Samsung', model: 'Galaxy A14' });

const bellCount = async (page: Page): Promise<number> => Number((await page.getByTestId('notices-bell').getAttribute('data-count')) ?? '0');

async function openBell(page: Page): Promise<void> {
  await page.goto('/app/dashboard');
  await page.getByTestId('notices-bell').click();
  await expect(page.getByTestId('notices-panel')).toBeVisible();
}

test.describe('A new phone signing in is told to the people who manage staff (W11)', () => {
  test('the owner and another manager get "A new phone signed in" once per phone, the person who signed in does not, and the Activity log says whether the phone was new', async ({ page, browser }) => {
    test.setTimeout(240_000);
    const who = await ownerInApp(page);
    const kitchenCode = await addPinStaff(page, 'Kemi Kitchen', await roleIdOf(page, 'kitchen'), '4826');
    const managerCode = await addPinStaff(page, 'Gina Manager', await roleIdOf(page, 'general-manager'), '7391');
    const gina = await personOnTheirOwnScreen(browser, who.slug, managerCode, '7391');       // a manager on a screen of her own, signed in on the web

    const pinLogin = async (code: string, pin: string, d: ReturnType<typeof device>): Promise<APIResponse> => {
      const r = await page.request.post('/api/v1/auth/native/pin-login', { data: { tenantSlug: who.slug, staffCode: code, pin, device: d } });
      expect(r.ok(), await r.text()).toBe(true);
      return r;
    };

    // Before: nobody has been told anything about a phone (the web sign-ins above are not phones).
    await openBell(page);
    await expect(page.getByTestId('notice-A new phone signed in')).toHaveCount(0);
    expect(await bellCount(page)).toBe(0);

    // Kemi signs in on a phone for the first time: both managers are told, with her name and the phone, at Warning level, in the words the owner decided.
    const first = device('kemi-one');
    await pinLogin(kitchenCode, '4826', first);
    await openBell(page);
    const notice = page.getByTestId('notice-A new phone signed in');
    await expect(notice).toHaveCount(1);
    expect(await bellCount(page)).toBe(1);
    await expect(notice).toContainText('Warning');
    await expect(notice).toContainText('Kemi Kitchen signed in on a phone this company has not seen before: Kemi Kitchen\'s Samsung Galaxy A14.');
    await expect(notice).toContainText('If this was not expected, open Staff and sign that phone out.');
    await openBell(gina.page);
    await expect(gina.page.getByTestId('notice-A new phone signed in'), 'another manager is told as well').toHaveCount(1);

    // The notice leads to the Staff screen, where the phone is signed out.
    await notice.click();
    await expect(page).toHaveURL(/\/app\/staff$/);

    // The same phone again is not new: no second notice. Another phone of hers is.
    await pinLogin(kitchenCode, '4826', first);
    await openBell(page);
    await expect(page.getByTestId('notice-A new phone signed in'), 'the same phone signing in again is not told again').toHaveCount(1);
    await pinLogin(kitchenCode, '4826', device('kemi-two'));
    await openBell(page);
    await expect(page.getByTestId('notice-A new phone signed in'), 'a second phone of hers is new').toHaveCount(2);

    // The person who signed in is not told about their own phone: the owner signs in on a new phone (the e-mail way) and gets no notice of it (the other manager does).
    const before = await bellCount(page);
    const own = await page.request.post('/api/v1/auth/native/login', { data: { tenantSlug: who.slug, email: who.email, password: PASSWORD, device: device('owner-one') } });
    expect(own.ok(), await own.text()).toBe(true);
    await openBell(page);
    await expect(page.getByTestId('notice-A new phone signed in')).toHaveCount(2);
    expect(await bellCount(page)).toBe(before);
    await openBell(gina.page);
    await expect(gina.page.getByTestId('notice-A new phone signed in'), 'the manager is told of the owner\'s new phone').toHaveCount(3);
    await gina.context.close();

    // The Activity log: every phone sign-in is there, in plain words, and says whether the phone was new (three new phones and one repeat).
    await openActivityLog(page, 'auth.');
    const table = page.getByTestId('audit-table');
    const phoneRows = table.getByRole('row').filter({ hasText: 'auth.phone.signed_in' });
    await expect(phoneRows).toHaveCount(4);
    await expect(phoneRows.first().getByTestId('audit-words')).toContainText('Someone signed in on a phone');
    expect(await phoneRows.filter({ hasText: '"newPhone":true' }).count(), 'phones that were new').toBe(3);
    expect(await phoneRows.filter({ hasText: '"newPhone":false' }).count(), 'the repeat').toBe(1);
  });
});
