import { Page, Response, expect, test } from '@playwright/test';
import { registerViaUi } from './helpers';
import { api } from './till-tax-helpers';
import { addPinStaff, personOnTheirOwnScreen } from './controls-helpers';

/**
 * FND-312 (W11): the answer to "add a person" and to "Resend invite" carries, beside the sentence, how the invitation e-mail went: `invitation: { state, messageId }` (sent, queued, failed, notSetUp).
 * The staff screens colour the sentence by that state (green sent, amber waiting or not set up on this server, red failed), and a failed one offers Try again, which asks the server to send the same
 * message once more. Whoever holds the Messages right is also shown the message on Messages. The sentence itself stays as the server wrote it (FND-298), and a person without the Messages right sees the
 * sentence only: the buttons would be refused.
 *
 * The first test compares what the screen shows with what the real server answered, whatever the state is on this run's server. The others make up the server's answers, because the state of a real
 * e-mail cannot be chosen on demand: they test what the screen does with each state it is given, and with each answer to Try again.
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
const envelope = (result: unknown, message: string | null, successful = true, code: string | null = null) => ({ result, message, code, errors: null, successful });

const TONE: Record<string, string> = { sent: 'sys-alert-success', queued: 'sys-alert-warning', failed: 'sys-alert-danger', notSetUp: 'sys-alert-warning' };

/** The server's answer to "Resend invite", made up: the sentence and the invitation beside it. */
async function answerResendWith(page: Page, message: string, invitation: { state: string; messageId: string } | null): Promise<void> {
  await page.route(/\/api\/v1\/staff\/[0-9a-f-]+\/invite$/, (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify(envelope({ staff: null, devInviteLink: null, devDefaultPin: null, invitation }, message))
  }));
}

async function addInvited(page: Page, name: string, roleTestId: string): Promise<void> {
  await page.getByTestId('add-staff').click();
  await page.getByTestId('new-name').fill(name);
  await page.getByTestId('method-invite').check();
  await page.getByTestId('new-email').fill(`${name.toLowerCase().replace(/\W+/g, '-')}-${Date.now()}@example.com`);
  await page.getByTestId(roleTestId).check();
}

async function openManage(page: Page, name: string): Promise<void> {
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Manage' }).click();
}

test.describe('The staff screens colour the invitation sentence by how the e-mail went (FND-312)', () => {
  test('adding someone by invitation: the sentence is coloured by the state the server sent, and the message is one click away', async ({ page }) => {
    test.slow();
    await ownerAtStaff(page);
    await addInvited(page, 'Ngozi Coloured', 'new-role-general-manager');
    const created = page.waitForResponse(isCreate);
    await page.getByTestId('create-staff').click();
    const body = (await (await created).json()) as { message: string; result: { invitation?: { state: string; messageId: string } | null } };

    const sent = body.result.invitation;
    expect(sent, 'the server tells how the invitation e-mail went, beside its sentence').toBeTruthy();
    expect(Object.keys(TONE).map((s) => s.toLowerCase()), 'one of the four states').toContain(sent!.state.toLowerCase());
    const state = Object.keys(TONE).find((s) => s.toLowerCase() === sent!.state.toLowerCase())!;

    const note = page.getByTestId('invite-note');
    await expect(note).toHaveAttribute('data-state', state);
    await expect(page.getByTestId('invite-result')).toHaveText(body.message);                       // the sentence is still the server's own
    await expect(page.getByTestId('invite-result')).toHaveClass(new RegExp(TONE[state]));
    // The owner holds the Messages right: the message is one click away, and Try again is there only when it failed.
    await expect(page.getByTestId('invite-messages-link')).toBeVisible();
    await expect(page.getByTestId('invite-retry')).toHaveCount(state === 'failed' ? 1 : 0);
    await page.getByTestId('invite-messages-link').click();
    await expect(page).toHaveURL(/\/app\/messages$/);
    await expect(page.getByTestId('msg-table')).toBeVisible();
  });

  test('each state has its colour and its choices; Try again says what that try did, and a refusal is shown as the server worded it', async ({ page }) => {
    test.slow();
    await ownerAtStaff(page);
    await addInvited(page, 'Tola Resent', 'new-role-cashier');
    await page.getByTestId('create-staff').click();
    // An invited person's own panel opens at once, with the sentence of the first invitation: Resend invite is there.
    await expect(page.getByTestId('resend-invite')).toBeVisible();

    const id = crypto.randomUUID();
    const resend = async (message: string, state: string | null) => {
      await page.unroute(/\/api\/v1\/staff\/[0-9a-f-]+\/invite$/);
      await answerResendWith(page, message, state ? { state, messageId: id } : null);
      await page.getByTestId('resend-invite').click();
    };

    // Sent: green, no Try again.
    await resend('The invitation e-mail was sent.', 'sent');
    await expect(page.getByTestId('invite-note')).toHaveAttribute('data-state', 'sent');
    await expect(page.getByTestId('invite-result')).toHaveText('The invitation e-mail was sent.');
    await expect(page.getByTestId('invite-result')).toHaveClass(/sys-alert-success/);
    await expect(page.getByTestId('invite-retry')).toHaveCount(0);
    await expect(page.getByTestId('invite-messages-link')).toBeVisible();

    // Queued: amber (the e-mail is waiting for another try), no Try again, the message says when on Messages.
    await resend('The invitation e-mail could not be sent yet; it is queued and will be tried again.', 'queued');
    await expect(page.getByTestId('invite-note')).toHaveAttribute('data-state', 'queued');
    await expect(page.getByTestId('invite-result')).toHaveClass(/sys-alert-warning/);
    await expect(page.getByTestId('invite-retry')).toHaveCount(0);

    // Not set up: amber, and nothing to try again (there is no message to try).
    await resend('This server cannot send e-mail yet, so the invitation was not sent.', 'notSetUp');
    await expect(page.getByTestId('invite-note')).toHaveAttribute('data-state', 'notSetUp');
    await expect(page.getByTestId('invite-result')).toHaveClass(/sys-alert-warning/);
    await expect(page.getByTestId('invite-retry')).toHaveCount(0);

    // The server's capitals are not the screen's business: "Failed" is read as failed.
    await resend('The invitation e-mail could not be sent (The mail provider did not answer.). It is on the Messages screen, and Resend invite tries again.', 'Failed');
    await expect(page.getByTestId('invite-note')).toHaveAttribute('data-state', 'failed');
    await expect(page.getByTestId('invite-result')).toHaveClass(/sys-alert-danger/);
    await expect(page.getByTestId('invite-retry')).toBeVisible();

    // Try again, and the server refuses: its sentence is shown, and the failed note stays so the person can try once more.
    await page.route(new RegExp(`/api/v1/messages/${id}/retry$`), (route) => route.fulfill({
      status: 409, contentType: 'application/json', body: JSON.stringify(envelope(null, 'Only a message that failed can be tried again.', false, 'conflict'))
    }));
    await page.getByTestId('invite-retry').click();
    await expect(page.getByTestId('invite-retry-problem')).toHaveText('Only a message that failed can be tried again.');
    await expect(page.getByTestId('invite-note')).toHaveAttribute('data-state', 'failed');

    // Try again, and it fails again: still red, with the new reason, still offering Try again.
    await page.unroute(new RegExp(`/api/v1/messages/${id}/retry$`));
    await page.route(new RegExp(`/api/v1/messages/${id}/retry$`), (route) => route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify(envelope({ id, channel: 'Email', status: 'Failed', template: 'invite', subject: 'You are invited', toName: 'Tola Resent', to: 't***@example.com', paid: false, attempts: 7,
        createdAtUtc: '2026-12-15T09:00:00Z', sentAtUtc: null, error: 'The mail provider refused the address.', note: null }, null))
    }));
    await page.getByTestId('invite-retry').click();
    await expect(page.getByTestId('invite-result')).toContainText('The mail provider refused the address.');
    await expect(page.getByTestId('invite-note')).toHaveAttribute('data-state', 'failed');
    await expect(page.getByTestId('invite-retry')).toBeVisible();
    await expect(page.getByTestId('invite-retry-problem')).toHaveCount(0);                        // the old refusal is gone with the new try

    // Try again, and it goes: green, and no Try again any more.
    await page.unroute(new RegExp(`/api/v1/messages/${id}/retry$`));
    await page.route(new RegExp(`/api/v1/messages/${id}/retry$`), (route) => route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify(envelope({ id, channel: 'Email', status: 'Sent', template: 'invite', subject: 'You are invited', toName: 'Tola Resent', to: 't***@example.com', paid: false, attempts: 8,
        createdAtUtc: '2026-12-15T09:00:00Z', sentAtUtc: '2026-12-15T09:30:00Z', error: null, note: null }, null))
    }));
    await page.getByTestId('invite-retry').click();
    await expect(page.getByTestId('invite-result')).toHaveText('The invitation e-mail was sent.');
    await expect(page.getByTestId('invite-note')).toHaveAttribute('data-state', 'sent');
    await expect(page.getByTestId('invite-result')).toHaveClass(/sys-alert-success/);
    await expect(page.getByTestId('invite-retry')).toHaveCount(0);

    // An answer with no invitation (an older server) keeps the sentence and offers nothing: no colour is guessed.
    await resend('Invitation e-mail asked for.', null);
    await expect(page.getByTestId('invite-note')).toHaveAttribute('data-state', 'unknown');
    await expect(page.getByTestId('invite-result')).toHaveText('Invitation e-mail asked for.');
    await expect(page.getByTestId('invite-result')).toHaveClass(/sys-alert-info/);
    await expect(page.getByTestId('invite-actions')).toHaveCount(0);
  });

  test('a person who may manage staff but does not hold the Messages right sees the sentence, coloured, and no buttons', async ({ page, browser }) => {
    test.slow();
    const who = await ownerAtStaff(page);
    // A role that may open the staff list and manage people, and nothing of Messages.
    const made = await api(page, 'POST', '/api/v1/roles', { name: 'Staff clerk', description: null, permissions: ['dashboard.view', 'staff.view', 'staff.manage'] });
    expect(made.status, JSON.stringify(made.body).slice(0, 300)).toBeLessThan(300);
    const clerkRole = (made.body.result as { id: string }).id;
    const clerkCode = await addPinStaff(page, 'Clerk Chidi', clerkRole, '4826');

    await addInvited(page, 'Ada Invited', 'new-role-cashier');
    await page.getByTestId('create-staff').click();
    if (await page.getByTestId('staff-added-done').count()) await page.getByTestId('staff-added-done').click();
    else await page.keyboard.press('Escape');

    // The clerk, on a screen of their own.
    const { context: clerk, page: own } = await personOnTheirOwnScreen(browser, who.slug, clerkCode, '4826');
    await own.goto('/app/staff');
    await openManage(own, 'Ada Invited');
    await answerResendWith(own, 'The invitation e-mail could not be sent (The mail provider did not answer.). It is on the Messages screen, and Resend invite tries again.',
      { state: 'failed', messageId: crypto.randomUUID() });
    await own.getByTestId('resend-invite').click();
    await expect(own.getByTestId('invite-result')).toHaveClass(/sys-alert-danger/);
    await expect(own.getByTestId('invite-note')).toHaveAttribute('data-state', 'failed');
    await expect(own.getByTestId('invite-actions'), 'no Messages right: no Try again and no link').toHaveCount(0);
    await expect(own.getByTestId('invite-retry')).toHaveCount(0);
    await expect(own.getByTestId('invite-messages-link')).toHaveCount(0);
    await clerk.close();
  });
});
