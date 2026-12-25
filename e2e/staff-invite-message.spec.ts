import { Page, Response, expect, test } from '@playwright/test';
import { registerViaUi } from './helpers';

/**
 * FND-298: the staff screens said "Invitation sent." whatever the server answered, so an invitation that was queued or could not be sent looked sent.
 * The server now words the outcome ("The invitation e-mail was sent.", "... could not be sent yet; it is queued and will be tried again.",
 * "... could not be sent (<why>). It is on the Messages screen, and Resend invite tries again."), and the screens show that sentence as it came, in a
 * notice that stays until the person closes the panel. The tests do not depend on whether this run's server can send e-mail: they compare what the
 * screen says with what the server answered.
 */

async function ownerAtStaff(page: Page) {
  const who = await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  return who;
}

const isCreate = (r: Response): boolean => r.request().method() === 'POST' && /\/api\/v1\/staff$/.test(r.url());
const isResend = (r: Response): boolean => r.request().method() === 'POST' && /\/api\/v1\/staff\/[0-9a-f-]+\/invite$/.test(r.url());

async function messageOf(response: Response): Promise<string> {
  const body = (await response.json()) as { message: string | null };
  expect(body.message, 'the server answers with a sentence about the invitation').toBeTruthy();
  return body.message as string;
}

test.describe('The staff screens say what the server said about an invitation e-mail (FND-298)', () => {
  test('adding someone by invitation shows the server\'s sentence and stays, and resending shows the new sentence instead of a fixed "Invitation sent."', async ({ page }) => {
    test.slow();
    await ownerAtStaff(page);

    await page.getByTestId('add-staff').click();
    await page.getByTestId('new-name').fill('Ngozi Invited');
    await page.getByTestId('method-invite').check();
    await page.getByTestId('new-email').fill(`ngozi-${Date.now()}@example.com`);
    await page.getByTestId('new-role-general-manager').check();
    const created = page.waitForResponse(isCreate);
    await page.getByTestId('create-staff').click();
    const said = await messageOf(await created);
    expect(said).toContain('invitation e-mail');                                           // the server says something about the e-mail

    // The sentence is on screen as the server wrote it, in a status region, and it does not go away by itself.
    const note = page.getByTestId('invite-result');
    await expect(note).toHaveText(said);
    await expect(note).toHaveAttribute('role', 'status');
    await page.waitForTimeout(5500);                                                       // longer than a toast lasts
    await expect(note).toHaveText(said);

    // Close whatever panel the invitation opened, then open the person and send it again.
    if (await page.getByTestId('staff-added-done').count()) await page.getByTestId('staff-added-done').click();
    else await page.keyboard.press('Escape');
    await expect(page.getByTestId('invite-result')).toHaveCount(0);                        // the notice belongs to that panel and goes with it
    const row = page.getByRole('row').filter({ hasText: 'Ngozi Invited' });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Manage' }).click();
    await expect(page.getByTestId('invite-result')).toHaveCount(0);                        // a person opened fresh shows no old sentence

    const resent = page.waitForResponse(isResend);
    await page.getByTestId('resend-invite').click();
    const again = await messageOf(await resent);
    await expect(page.getByTestId('invite-result')).toHaveText(again);
    await expect(page.getByText('Invitation sent.', { exact: true })).toHaveCount(0);       // the old fixed claim is gone
  });

  test('"Who works at this branch?" lists the server\'s sentence for a new person who was invited', async ({ page }) => {
    test.slow();
    await ownerAtStaff(page);
    await page.goto('/app/settings/branches');
    await page.getByTestId('add-branch').click();
    await page.getByTestId('branch-name').fill('Ikeja');
    await page.getByTestId('branch-code').fill('IKJ');
    await page.getByTestId('save-branch').click();
    await expect(page.getByTestId('bp-choose')).toBeVisible();

    await page.getByTestId('bp-new').click();
    await page.getByTestId('bp-new-name').fill('Tola Invited');
    await page.getByTestId('bp-role-cashier').check();
    await page.getByTestId('bp-method-invite').check();
    await page.getByTestId('bp-new-email').fill(`tola-${Date.now()}@example.com`);
    const created = page.waitForResponse(isCreate);
    await page.getByTestId('bp-create').click();
    const said = await messageOf(await created);
    expect(said).toContain('invitation e-mail');

    await expect(page.getByTestId('bp-choose')).toBeVisible();
    await expect(page.getByTestId('bp-summary-line').filter({ hasText: 'Created: Tola Invited' })).toHaveCount(1);
    await expect(page.getByTestId('bp-summary-line').filter({ hasText: said })).toHaveCount(1);
  });
});
