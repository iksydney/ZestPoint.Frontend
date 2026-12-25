import { Page, expect, test } from '@playwright/test';
import { choose, newContext, openPos, registerViaUi } from './helpers';

/**
 * Two faults in how the application frame treated a person who works the Kitchen Display (2026-11-24, FND-178 and FND-179).
 *
 *  - FND-179: a person whose stations are all on the Kitchen Display (a cook) was given the floating Bar orders button and the bell in the
 *    header, with an empty panel, because the frame could not tell which screen a person's stations are on until the first ticket arrived.
 *    The station list the website already reads says (`screenInEffect`, `worksHere`): the button and the bell are for a person who works at a
 *    station shown on Bar Orders, or who sends orders (told when one is ready), and for nobody else.
 *  - FND-178: the Kitchen Display's live updates went through `BarStore`, which listens only for a person who may open BAR ORDERS. A plan or an
 *    operator rule that withholds Bar Orders but grants the Kitchen Display left the display with no live updates. It now listens when the person
 *    may open either screen.
 */

const OPERATOR_EMAIL = 'operator@zestpoint.e2e';
const OPERATOR_PASSWORD = 'Operat0r-E2E-Passw0rd!';
const inDays = (n: number): string => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

interface Company { slug: string }

/** A nightclub that uses the bar man method: a Bar (on Bar Orders), a Kitchen (on the Kitchen Display), Food goes to the Kitchen and holds a Burger. */
async function company(page: Page): Promise<Company> {
  const who = await registerViaUi(page, { type: 'Nightclub', barManMethod: true });
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);

  await page.goto('/app/settings/stations');
  await page.getByTestId('station-new').click();
  await page.getByTestId('station-name').fill('Kitchen');
  await page.getByTestId('station-save').click();
  await expect(page.getByTestId('station-screen-Kitchen')).toHaveText('Kitchen Display');

  await page.goto('/app/inventory/groups');
  await page.getByTestId('group-new').click();
  await page.getByTestId('group-name').fill('Food');
  await choose(page, 'group-station', 'Kitchen');
  await page.getByTestId('group-save').click();
  await expect(page.getByTestId('group-Food')).toBeVisible();
  await page.goto('/app/inventory/items');
  await page.getByTestId('item-new').click();
  await page.getByTestId('item-name').fill('Burger');
  await page.getByTestId('item-price').fill('3000');
  await choose(page, 'item-group', 'Food');
  await page.getByTestId('item-save').click();
  await expect(page.getByTestId('item-Burger')).toBeVisible();
  return { slug: who.slug };
}

/** A role that may work tickets and works only at the Kitchen, and a person with it; a bar man (the ready-made role) as well. Returns their staff codes. */
async function people(page: Page): Promise<{ cook: string; barman: string }> {
  await page.goto('/app/staff');
  await page.getByTestId('tab-roles').click();
  await page.getByTestId('new-role').click();
  await page.getByTestId('role-name').fill('Line cook');
  await page.getByTestId('perm-pos.bar_order.fulfil').check();
  await page.getByTestId('role-station-Kitchen').check();
  await page.getByTestId('save-role').click();
  await expect(page.getByTestId('role-Line cook')).toBeVisible();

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
  const cook = await add('Kemi Cook', '3846', () => page.getByLabel('Line cook', { exact: true }).check());
  const barman = await add('Bola Barman', '8264', () => page.getByTestId('new-role-bartender').check());
  return { cook, barman };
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

/** Opens the Kitchen Display and waits until the page knows the stations (the station chooser lists the Kitchen) and is listening for tickets. */
async function openKitchenDisplay(page: Page): Promise<void> {
  await page.goto('/app/pos/kitchen');
  await expect(page.getByTestId('kitchen-live')).toHaveText('Live');
  await page.getByTestId('kds-station').click();
  await expect(page.getByTestId('kds-station-list')).toContainText('Kitchen');
  await page.getByTestId('kds-station').press('Escape');
}

async function operatorSignIn(page: Page): Promise<void> {
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(OPERATOR_EMAIL);
  await page.getByTestId('platform-password').fill(OPERATOR_PASSWORD);
  await page.getByTestId('platform-submit').click();
  await expect(page).toHaveURL(/\/platform\/overview$/);
}

test.describe('The Kitchen Display and the floating Bar orders button', () => {
  test('FND-179: a cook who works only at a Kitchen Display station has no floating button and no bell; a bar man has both', async ({ page, browser }) => {
    test.slow();
    const co = await company(page);
    const staff = await people(page);

    // The bar man works at the Bar, which is shown on Bar Orders: the button and the bell are there.
    const barman = await newContext(browser);
    await pinSignIn(barman.page, co.slug, staff.barman, '8264');
    await expect(barman.page.getByTestId('bar-dock-button')).toBeVisible();
    await expect(barman.page.getByTestId('bar-bell')).toBeVisible();
    await barman.context.close();

    // The cook works only at the Kitchen, which is shown on the Kitchen Display: once the page knows that, neither is offered, and the screen is not padded for them.
    const cook = await newContext(browser);
    const c = cook.page;
    await pinSignIn(c, co.slug, staff.cook, '3846');
    await openKitchenDisplay(c);
    await expect(c.getByTestId('bar-dock')).toHaveCount(0);
    await expect(c.getByTestId('bar-dock-button')).toHaveCount(0);
    await expect(c.getByTestId('bar-bell')).toHaveCount(0);
    await expect(c.getByTestId('kitchen')).toBeVisible();                                     // the Kitchen Display itself is untouched
    await cook.context.close();
  });

  test('FND-178: with Bar Orders withheld by an operator rule, the Kitchen Display still updates live for the cook', async ({ page, browser }) => {
    test.setTimeout(240_000);
    const co = await company(page);
    const staff = await people(page);

    // An operator withholds the Bar Orders screen from the company (the Kitchen Display is left as it is).
    const operator = await newContext(browser);
    const op = operator.page;
    await operatorSignIn(op);
    await op.getByTestId('nav-tenants').click();
    await op.getByTestId('tenant-search').fill(co.slug);
    await op.getByTestId('tenant-find').click();
    await op.getByTestId(`tenant-${co.slug}`).getByRole('link').first().click();
    await expect(op.getByTestId('access-tree')).toBeVisible();
    await op.getByTestId('access-search').fill('Bar Orders');
    await op.getByTestId('deny-pos.bar').click();
    await op.getByTestId('action-until').fill(inDays(1));
    await op.getByTestId('action-reason').fill('Bar orders are not used here');
    await op.getByTestId('action-confirm').click();
    await expect(op.getByTestId('state-pos.bar')).toHaveText('Withheld');
    await operator.context.close();

    // The cook opens the Kitchen Display: Bar Orders is not in the menu, and the display is live.
    const cook = await newContext(browser);
    const c = cook.page;
    await pinSignIn(c, co.slug, staff.cook, '3846');
    await openKitchenDisplay(c);
    await expect(c.locator('[data-nav="pos.bar"]')).toHaveCount(0);
    await expect(c.getByTestId('kitchen-empty')).toBeVisible();

    // A bill with a burger is sent from another device: the ticket appears on the cook's display by itself, with no reload.
    await openPos(page);
    await page.getByTestId('new-bill').click();
    await page.getByTestId('nb-label').fill('Live burger');
    await page.getByTestId('nb-create').click();
    await page.getByTestId('product-Burger').click();
    await expect(page.getByTestId('send-order')).toBeEnabled();
    await page.getByTestId('send-order').dispatchEvent('click');
    await expect(page.getByTestId('bar-state-Burger')).toHaveText(/waiting at the kitchen|being prepared/);
    await expect(c.getByTestId('kitchen-ticket-Live burger')).toBeVisible();
    await expect(c.getByTestId('allday-Burger')).toHaveText('1 x Burger');
    await cook.context.close();
  });
});
