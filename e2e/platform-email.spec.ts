import { APIRequestContext, Browser, BrowserContext, Page, expect, test } from '@playwright/test';
import { contrastOf, newContext, registerViaUi } from './helpers';

/**
 * The operator console's E-mail screen (batch W8, design b10/b15). It runs on a stack of its own (playwright.email.config.ts: its own API, website and database, made for the run and dropped at its
 * end) because which provider carries ZestPoint's mail is ONE setting for the whole server: the other specs expect "Not sent" on a ticket reply and "E-mail is not set up" on Messages, and would
 * stop seeing them. Nothing real is sent: the server's mail mode is Off and the one provider that carries mail is the capture kind, which keeps the mail in memory.
 *
 * The tests below follow one story and run one after another: an administrator adds a capture provider, sends a test to themselves, makes it primary (the first change is immediate); the next change
 * waits (the 24 hours of a lone administrator, which they cancel; then, with a second administrator, an approval that the first cannot give); a ticket reply goes out through the new primary and is
 * seen as Sent in the ticket and in the queue; a secret typed on the screen is never seen again; a support lead, a support agent and a company user have no way in.
 */

const ADMIN_EMAIL = 'operator@zestpoint.e2e';
const ADMIN_PASSWORD = 'Operat0r-E2E-Passw0rd!';
const RUN = Math.random().toString(36).slice(2, 8);
const ADMIN2 = { name: 'Second Admin', email: `admin2-${RUN}@zestpoint.e2e`, password: 'Admin2-Passw0rd-123!', role: 'Admin' };
const LEAD = { name: 'Lead Lola', email: `lead-${RUN}@zestpoint.e2e`, password: 'Lead-Passw0rd-123!', role: 'SupportLead' };
const AGENT = { name: 'Agent Ada', email: `agent-${RUN}@zestpoint.e2e`, password: 'Agent-Passw0rd-123!', role: 'SupportAgent' };
/** A made-up secret. It is typed once, into the add form, and must never be read back from the screen, the storage, the address or any answer of the server. */
const SECRET = `Sentinel-${RUN}-Secret-7731`;

test.describe.configure({ mode: 'serial' });

// What one test leaves for the next: the ticket that was answered through the new primary.
const shared: { ticketUrl: string; subject: string; reply: string } = { ticketUrl: '', subject: '', reply: '' };

async function operatorSignIn(page: Page, email = ADMIN_EMAIL, password = ADMIN_PASSWORD): Promise<void> {
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(email);
  await page.getByTestId('platform-password').fill(password);
  await page.getByTestId('platform-submit').click();
  await expect(page).toHaveURL(/\/platform\/overview$/);
}

async function openEmail(page: Page): Promise<void> {
  await page.getByTestId('nav-email').click();
  await expect(page).toHaveURL(/\/platform\/email$/);
  await expect(page.getByTestId('email-title')).toBeVisible();
  await expect(page.getByTestId('email-routing')).toBeVisible();
}

async function adminAtEmail(browser: Browser, who = { email: ADMIN_EMAIL, password: ADMIN_PASSWORD }): Promise<{ context: BrowserContext; page: Page }> {
  const ctx = await newContext(browser);
  await operatorSignIn(ctx.page, who.email, who.password);
  await openEmail(ctx.page);
  return ctx;
}

/** The operator's access token, for the calls that set the scene (a person who signed in the way the screen does). */
async function tokenOf(request: APIRequestContext, email: string, password: string): Promise<string> {
  const response = await request.post('/api/v1/platform/auth/login', { data: { email, password } });
  expect(response.status(), `sign-in of ${email}`).toBe(200);
  return ((await response.json()) as { result: { accessToken: string } }).result.accessToken;
}

async function addOperator(request: APIRequestContext, adminToken: string, who: { name: string; email: string; password: string; role: string }): Promise<void> {
  const response = await request.post('/api/v1/platform/operators', {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { displayName: who.name, email: who.email, role: who.role, initialPassword: who.password }
  });
  expect(response.status(), `adding ${who.email}`).toBe(200);
  expect(((await response.json()) as { successful: boolean }).successful, `adding ${who.email}`).toBe(true);
}

/** Types the password into the confirm dialog (it asks for the operator's own password again) and presses the button. */
async function confirmWith(page: Page, password: string): Promise<void> {
  const dialog = page.getByTestId('email-confirm');
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('email-confirm-password').fill(password);
  await dialog.getByTestId('email-confirm-ok').click();
}

async function addCapture(page: Page, name: string): Promise<string> {
  await page.getByTestId('email-add').click();
  const form = page.getByTestId('email-add-form');
  await form.getByTestId('email-form-kind').selectOption('capture');
  await form.getByTestId('email-form-name').fill(name);
  await form.getByTestId('email-form-password').fill(ADMIN_PASSWORD);
  await form.getByTestId('email-form-save').click();
  await expect(page.getByTestId('email-add-form')).toHaveCount(0);
  return slugOf(name);
}

const slugOf = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function sendTest(page: Page, slug: string): Promise<{ sentTo: string; ok: boolean }> {
  const answered = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(`/test`));
  await page.getByTestId(`email-test-${slug}`).click();
  const body = (await (await answered).json()) as { result: { sentTo: string; ok: boolean } };
  await expect(page.getByTestId(`email-test-result-${slug}`)).toBeVisible();
  return body.result;
}

test.describe('The operator console E-mail screen', () => {
  test('an administrator adds a capture provider, sends a test that goes to them alone, and makes it primary at once', async ({ browser }) => {
    const { context, page } = await adminAtEmail(browser);

    // The support screen says that mail is not set up, and points an administrator to this screen.
    await page.getByTestId('nav-support').click();
    await expect(page.getByTestId('email-warning')).toContainText('E-mail is not configured');
    await page.getByTestId('email-warning-link').click();
    await expect(page).toHaveURL(/\/platform\/email$/);

    // Nothing carries mail yet, and the screen says so in words.
    await expect(page.getByTestId('email-routing-strip')).toContainText('No provider is carrying mail yet');
    await expect(page.getByTestId('email-vault-status')).toContainText('A key is set');
    await expect(page.getByTestId('email-mode')).toContainText('no real e-mail');

    const alpha = await addCapture(page, 'Capture alpha');
    await expect(page.getByTestId('email-notice-text')).toContainText('Provider added');       // the server's own sentence
    await expect(page.getByTestId('email-notice-more')).toContainText('Send a test message to yourself');
    const card = page.getByTestId(`email-provider-${alpha}`);
    await expect(card).toHaveAttribute('data-state', 'Untested');
    await expect(card).toHaveAttribute('data-role', 'None');
    await expect(page.getByTestId(`email-notreal-${alpha}`)).toBeVisible();                   // it says nothing leaves the server
    // It cannot be chosen before a passing test, and the screen says why next to the button.
    await expect(page.getByTestId(`email-activate-${alpha}`)).toBeDisabled();
    await expect(page.getByTestId(`email-choose-hint-${alpha}`)).toContainText('Send a test message to yourself first');

    // The test goes to the signed-in operator only, and the answer shows a masked address, never the whole one.
    const result = await sendTest(page, alpha);
    expect(result.ok).toBe(true);
    expect(result.sentTo).not.toContain('operator@');
    expect(result.sentTo).toContain('@zestpoint.e2e');
    expect(result.sentTo).toMatch(/\*/);
    await expect(page.getByTestId(`email-test-result-${alpha}`)).toHaveAttribute('data-ok', 'true');
    await expect(page.getByTestId(`email-test-result-${alpha}`)).toContainText(result.sentTo);
    await expect(page.getByTestId(`email-test-result-${alpha}`)).toContainText('Nothing was sent anywhere');
    await expect(card).toHaveAttribute('data-state', 'Verified');

    // Making it primary says what will happen and asks for the password again: a wrong one is refused in words, the right one is taken.
    await expect(page.getByTestId(`email-activate-${alpha}`)).toBeEnabled();
    await page.getByTestId(`email-activate-${alpha}`).click();
    await expect(page.getByTestId('email-confirm')).toContainText('at once');
    await confirmWith(page, 'Not-the-Passw0rd!');
    await expect(page.getByTestId('email-confirm-password-error')).toBeVisible();
    await expect(page.getByTestId('email-confirm')).toBeVisible();
    await confirmWith(page, ADMIN_PASSWORD);
    await expect(page.getByTestId('email-confirm')).toHaveCount(0);

    // The first provider takes effect immediately: no waiting change, and it is the primary.
    await expect(card).toHaveAttribute('data-role', 'Primary');
    await expect(page.getByTestId('email-routing-primary')).toHaveText('Capture alpha');
    await expect(page.getByTestId('email-changes-none')).toBeVisible();
    await expect(page.getByTestId(`email-delete-${alpha}`)).toHaveCount(0);                   // the one that carries the mail cannot be deleted
    await expect(page.getByTestId(`email-disable-${alpha}`)).toHaveCount(0);

    // And the support screen no longer says mail is not set up.
    await page.getByTestId('nav-support').click();
    await expect(page.getByText('Mine, waiting for us')).toBeVisible();
    await expect(page.getByTestId('email-warning')).toHaveCount(0);
    await context.close();
  });

  test('a later change waits: a lone administrator gets the 24-hour wait and can cancel it', async ({ browser }) => {
    const { context, page } = await adminAtEmail(browser);
    const beta = await addCapture(page, 'Capture beta');
    await sendTest(page, beta);
    await page.getByTestId(`email-activate-${beta}`).click();
    await expect(page.getByTestId('email-confirm')).toContainText('only administrator');
    await expect(page.getByTestId('email-confirm')).toContainText('24 hours');
    await confirmWith(page, ADMIN_PASSWORD);

    // It did not take effect: alpha is still the primary, and the change is listed as waiting with the time it will take effect.
    await expect(page.getByTestId('email-notice')).toContainText('24 hours');
    await expect(page.getByTestId('email-routing-primary')).toHaveText('Capture alpha');
    const waiting = page.locator('[data-testid^="email-change-"][data-mode="Delay"]');
    await expect(waiting).toHaveCount(1);
    await expect(waiting.locator('[data-testid^="email-change-when-"]')).toBeVisible();
    await expect(page.getByTestId(`email-pending-${beta}`)).toBeVisible();
    await expect(page.getByTestId('email-changes-why')).toContainText('another administrator');

    // Cancelling it is one step, and leaves nothing waiting.
    await waiting.locator('[data-testid^="email-change-cancel-"]').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('email-changes-none')).toBeVisible();
    await expect(page.getByTestId('email-routing-primary')).toHaveText('Capture alpha');
    await expect(page.getByTestId(`email-pending-${beta}`)).toHaveCount(0);
    await context.close();
  });

  test('with a second administrator a change needs their approval: the first cannot approve their own, and a wrong password is refused', async ({ browser, request }) => {
    const adminToken = await tokenOf(request, ADMIN_EMAIL, ADMIN_PASSWORD);
    await addOperator(request, adminToken, ADMIN2);

    const first = await adminAtEmail(browser);
    const beta = slugOf('Capture beta');
    await first.page.getByTestId(`email-activate-${beta}`).click();
    await expect(first.page.getByTestId('email-confirm')).toContainText('Another administrator has to approve it');
    await expect(first.page.getByTestId('email-confirm')).toContainText('becomes the fallback');
    await confirmWith(first.page, ADMIN_PASSWORD);

    const waiting = first.page.locator('[data-testid^="email-change-"][data-mode="Approval"]');
    await expect(waiting).toHaveCount(1);
    await expect(waiting.locator('[data-testid^="email-change-needs-"]')).toContainText('another administrator');
    await expect(waiting.locator('[data-testid^="email-change-approve-"]')).toHaveCount(0);   // not their own change
    await expect(waiting.locator('[data-testid^="email-change-cancel-"]')).toBeVisible();
    await expect(first.page.getByTestId('email-routing-primary')).toHaveText('Capture alpha');

    // The second administrator sees it and approves it with their own password.
    const second = await adminAtEmail(browser, ADMIN2);
    const theirs = second.page.locator('[data-testid^="email-change-"][data-mode="Approval"]');
    await expect(theirs).toHaveCount(1);
    await theirs.locator('[data-testid^="email-change-approve-"]').click();
    await expect(second.page.getByTestId('email-confirm')).toContainText('It takes effect when you approve it');
    await expect(second.page.getByTestId('email-confirm')).toContainText('Capture beta the primary provider');          // what the change is: the server's own summary
    await confirmWith(second.page, 'Not-the-Passw0rd!');
    await expect(second.page.getByTestId('email-confirm-password-error')).toBeVisible();
    await confirmWith(second.page, ADMIN2.password);
    await expect(second.page.getByTestId('email-confirm')).toHaveCount(0);

    // Beta now carries the mail and alpha has become the fallback.
    await expect(second.page.getByTestId('email-routing-primary')).toHaveText('Capture beta');
    await expect(second.page.getByTestId('email-routing-fallback')).toHaveText('Capture alpha');
    await expect(second.page.getByTestId(`email-provider-${beta}`)).toHaveAttribute('data-role', 'Primary');
    await expect(second.page.getByTestId(`email-provider-${slugOf('Capture alpha')}`)).toHaveAttribute('data-role', 'Fallback');
    await expect(second.page.getByTestId('email-changes-recent')).toContainText('Took effect');

    // The first administrator sees the same after a refresh, and the waiting change is gone.
    await first.page.getByTestId('email-providers-refresh').click();
    await expect(first.page.getByTestId('email-routing-primary')).toHaveText('Capture beta');
    await expect(first.page.getByTestId('email-changes-none')).toBeVisible();
    await first.context.close();
    await second.context.close();
  });

  test('a provider with settings shows where each one comes from, keeps a typed secret out of every place it could be seen, and can be deleted', async ({ browser }) => {
    const { context, page } = await adminAtEmail(browser);

    // Every answer of the server that the page receives is kept, to look for the secret in them afterwards.
    const answers: string[] = [];
    page.on('response', (response) => {
      if (!response.url().includes('/api/')) return;
      void response.text().then((text) => { answers.push(text); }, () => undefined);
    });

    await page.getByTestId('email-add').click();
    const form = page.getByTestId('email-add-form');
    await form.getByTestId('email-form-kind').selectOption('smtp');
    await form.getByTestId('email-form-name').fill('Mail account');
    await form.getByTestId('email-form-set-Host').fill('smtp.example.com');
    await form.getByTestId('email-form-set-Username').fill('mailer@example.com');
    await form.getByTestId('email-form-secret-Password').fill(SECRET);
    await form.getByTestId('email-form-set-FromAddress').fill('hello@example.com');
    await form.getByTestId('email-form-password').fill(ADMIN_PASSWORD);
    await form.getByTestId('email-form-save').click();
    await expect(page.getByTestId('email-add-form')).toHaveCount(0);
    const smtp = slugOf('Mail account');
    await expect(page.getByTestId(`email-provider-${smtp}`)).toBeVisible();

    // The settings, each with the place it comes from; the secret is a mask.
    await expect(page.getByTestId(`email-value-${smtp}-Host`)).toHaveText('smtp.example.com');
    await expect(page.getByTestId(`email-source-${smtp}-Host`)).toHaveAttribute('data-source', 'Screen');
    await expect(page.getByTestId(`email-source-${smtp}-Host`)).toHaveText('This screen');
    await expect(page.getByTestId(`email-source-${smtp}-Port`)).toHaveAttribute('data-source', 'Default');
    await expect(page.getByTestId(`email-value-${smtp}-Port`)).toHaveText('587');
    await expect(page.getByTestId(`email-source-${smtp}-Password`)).toHaveAttribute('data-source', 'Screen');
    const mask = (await page.getByTestId(`email-value-${smtp}-Password`).innerText()).trim();
    expect(mask).not.toBe('');
    expect(mask).not.toContain(SECRET);
    expect(mask).not.toBe('Not set');

    // A provider that sends real mail cannot send here (the mode is Off), and a test says so without trying any connection.
    const tested = await sendTest(page, smtp);
    expect(tested.ok).toBe(false);
    await expect(page.getByTestId(`email-test-result-${smtp}`)).toHaveAttribute('data-ok', 'false');
    await expect(page.getByTestId(`email-test-result-${smtp}`)).toContainText('may not send real e-mail');
    await expect(page.getByTestId(`email-test-result-${smtp}`)).not.toContainText('It went to');             // it did not go: the card does not say it did

    // Editing it: the saved secret is not put back into the box (only its mask is mentioned), and with nothing changed Save stays off.
    await page.getByTestId(`email-edit-${smtp}`).click();
    const edit = page.getByTestId('email-edit-form');
    await expect(edit.getByTestId('email-form-secret-Password')).toHaveValue('');
    await expect(edit.getByTestId('email-form-secret-Password')).toHaveAttribute('placeholder', /^Saved \(/);
    await expect(edit.getByTestId('email-form-save')).toBeDisabled();
    await edit.getByTestId('email-form-cancel').click();
    await expect(page.getByTestId('email-edit-form')).toHaveCount(0);

    // The secret is nowhere: not in the page, any box, the address, the browser's storage, the cookies the page can read, or any answer of the server.
    await page.getByTestId('email-providers-refresh').click();
    await expect(page.getByTestId(`email-provider-${smtp}`)).toBeVisible();
    const places = await page.evaluate(() => ({
      html: document.documentElement.outerHTML,
      boxes: Array.from(document.querySelectorAll('input, textarea, select')).map((el) => (el as HTMLInputElement).value),
      attributes: Array.from(document.querySelectorAll('*')).flatMap((el) => Array.from(el.attributes).map((a) => a.value)),
      storage: JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }),
      cookies: document.cookie,
      url: location.href
    }));
    for (const [where, text] of [['the page', places.html], ['the boxes', places.boxes.join('\n')], ['the attributes', places.attributes.join('\n')], ['the storage', places.storage], ['the cookies', places.cookies], ['the address', places.url]] as const) {
      expect(text, `${where} must not hold the secret`).not.toContain(SECRET);
    }
    expect(answers.length).toBeGreaterThan(3);
    for (const answer of answers) expect(answer).not.toContain(SECRET);

    // Deleting one that carries no mail asks for the password, and removes the card.
    await page.getByTestId(`email-delete-${smtp}`).click();
    await expect(page.getByTestId('email-confirm')).toContainText('cannot be undone');
    await confirmWith(page, ADMIN_PASSWORD);
    await expect(page.getByTestId(`email-provider-${smtp}`)).toHaveCount(0);
    await context.close();
  });

  test('a ticket reply goes out through the primary and is seen as Sent in the ticket and in the queue, with its tries', async ({ page, browser }) => {
    // A company raises a ticket.
    await registerViaUi(page);
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await expect(page).toHaveURL(/\/app\/staff$/);
    shared.subject = `Receipt printer ${RUN}`;
    shared.reply = `Please restart the printer and tell us what you see (${RUN}).`;
    await page.getByRole('link', { name: 'Support' }).first().click();
    await page.getByTestId('new-ticket').click();
    await page.getByTestId('new-subject').fill(shared.subject);
    await page.getByTestId('new-category').selectOption('Technical');
    await page.getByTestId('new-body').fill('The printer at the bar stopped printing receipts at 6pm.');
    await page.getByTestId('new-send').click();
    await expect(page.getByTestId('thread-subject')).toContainText(shared.subject);

    // An operator answers it; the e-mail copy goes through the primary and the ticket says it was sent.
    const operator = await newContext(browser);
    await operatorSignIn(operator.page);
    await operator.page.getByTestId('nav-support').click();
    await operator.page.getByTestId('ticket-search').fill(shared.subject);
    await operator.page.getByTestId('ticket-find').click();
    await operator.page.getByRole('link', { name: shared.subject }).click();
    await expect(operator.page.getByTestId('ticket-title')).toContainText(shared.subject);
    shared.ticketUrl = operator.page.url();
    await operator.page.getByTestId('reply-body').fill(shared.reply);
    await operator.page.getByTestId('reply-send').click();
    await expect(operator.page.getByTestId('msg-operator')).toContainText('restart the printer');
    const mail = operator.page.getByTestId('msg-email').last();
    await expect(mail).toContainText('Sent');
    await expect(mail).toHaveAttribute('data-state', 'sent');
    await expect(operator.page.getByTestId('msg-email-link')).toHaveCount(0);                 // nothing to follow up when it went

    // The same message in the queue, with the one provider that took it.
    await openEmail(operator.page);
    await operator.page.getByTestId('email-tab-delivery').click();
    await expect(operator.page.getByTestId('email-tiles')).toBeVisible();
    expect(Number(await operator.page.getByTestId('email-tile-sent-count').innerText())).toBeGreaterThanOrEqual(1);
    await operator.page.getByTestId('email-queue-status').selectOption('Sent');
    await operator.page.getByTestId('email-queue-kind').selectOption('ticket-reply');
    const row = operator.page.locator('[data-testid^="email-queue-row-"][data-kind="ticket-reply"]').first();
    await expect(row).toBeVisible();
    await expect(row).toHaveAttribute('data-status', 'Sent');
    await expect(row).toContainText('through Capture beta');
    await row.locator('[data-testid^="email-queue-open-"]').click();
    const detail = operator.page.getByTestId('email-queue-detail');
    await expect(detail.getByTestId('email-queue-detail-subject')).toContainText(shared.subject);
    await expect(detail.getByTestId('email-queue-detail-body')).toContainText(shared.reply);
    await expect(detail.getByTestId('email-queue-attempt-0')).toContainText('Capture beta');
    await expect(detail.getByTestId('email-queue-attempt-0')).toContainText('Accepted');
    await operator.page.keyboard.press('Escape');
    await expect(operator.page.getByTestId('email-queue-detail')).toHaveCount(0);

    // What each provider has taken today, and the two lists that are empty when nothing failed.
    await expect(operator.page.getByTestId(`email-usage-${slugOf('Capture beta')}`)).toContainText('Capture beta');
    await expect(operator.page.getByTestId('email-cf-empty')).toBeVisible();
    await expect(operator.page.getByTestId('email-notices-empty')).toBeVisible();
    await operator.context.close();
  });

  test('the ticket says in words how its e-mail copy went: waiting (with a way to look again), sent, or not sent (with the way to the E-mail screen)', async ({ browser }) => {
    const ctx = await newContext(browser);
    await operatorSignIn(ctx.page);
    const page = ctx.page;
    // The ticket's answer is changed on its way to the page, so each state can be looked at: the server's own words for each are its own tests'.
    let status = 'Queued: it will be sent shortly';
    await page.route(/\/api\/v1\/platform\/support\/tickets\/[0-9a-f-]+$/, async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as { result: { messages: { emailStatus: string | null }[] } };
      for (const m of json.result.messages) if (m.emailStatus) m.emailStatus = status;
      await route.fulfill({ response, json });
    });
    await page.goto(new URL(shared.ticketUrl).pathname);
    const mail = page.getByTestId('msg-email').last();
    await expect(mail).toHaveAttribute('data-state', 'queued');
    await expect(mail).toContainText('Queued: it will be sent shortly');
    await expect(page.getByTestId('msg-email-link')).toBeVisible();                           // not sent yet: the way to the screen that shows the queue

    // "Check again" reads the ticket again; by then it has gone.
    status = 'Sent';
    await page.getByTestId('msg-email-refresh').click();
    await expect(mail).toHaveAttribute('data-state', 'sent');
    await expect(page.getByTestId('msg-email-refresh')).toHaveCount(0);
    await expect(page.getByTestId('msg-email-link')).toHaveCount(0);

    // Not sent: the server's sentence, in the colour of a problem, and the way to the E-mail screen.
    status = 'Not sent: e-mail is not configured';
    await page.reload();
    await expect(mail).toHaveAttribute('data-state', 'not-sent');
    await expect(mail).toContainText('Not sent: e-mail is not configured');
    await expect(page.getByTestId('msg-email-refresh')).toHaveCount(0);
    await page.getByTestId('msg-email-link').click();
    await expect(page).toHaveURL(/\/platform\/email$/);
    await expect(page.getByTestId('email-title')).toBeVisible();
    await ctx.context.close();
  });

  test('the companies\' failed e-mails and the notices that gave up are listed with their reasons, and the buttons send exactly what the screen says (the lists are made-up answers: what the server puts in them is its own tests\' business)', async ({ browser }) => {
    const { context, page } = await adminAtEmail(browser);
    const tenant = '11111111-1111-4111-8111-111111111111';
    const noticeId = '22222222-2222-4222-8222-222222222222';
    const when = '2026-12-09T08:30:00Z';
    let failures = {
      groups: [{ tenantId: tenant, companyName: 'Moonlight Bar', errorClass: 'provider', count: 3, oldestUtc: when, newestUtc: when }],
      items: [{ id: '33333333-3333-4333-8333-333333333333', tenantId: tenant, companyName: 'Moonlight Bar', template: 'purchase-order', to: 'o***@example.com', error: 'The mail provider did not answer. It was tried 6 times.', errorClass: 'provider', attempts: 6, createdAtUtc: when, failedAtUtc: when, canRequeue: true }],
      total: 3, truncated: false
    };
    let notices = [{ id: noticeId, tenantId: tenant, companyName: 'Moonlight Bar', type: 'plan-notice', title: 'Your plan payment is overdue', attempts: 8, lastError: 'The provider did not answer.', createdAtUtc: when }];
    const sent: { url: string; body: Record<string, unknown> | null }[] = [];
    const envelope = (result: unknown, message: string | null = null) => JSON.stringify({ result, message, code: null, errors: null, successful: true });
    await page.route(/\/delivery\/company-failures(\?.*)?$/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: envelope(failures) }));
    await page.route(/\/delivery\/company-failures\/requeue$/, (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      sent.push({ url: route.request().url(), body });
      if (body['password'] !== 'Right-Passw0rd!') return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ result: null, message: 'The request was not valid.', code: 'ValidationError', errors: { password: ['That is not your password.'] }, successful: false }) });
      failures = { groups: [], items: [], total: 0, truncated: false };
      return route.fulfill({ status: 200, contentType: 'application/json', body: envelope({ count: 3, companies: [{ tenantId: tenant, companyName: 'Moonlight Bar', count: 3 }] }, '3 e-mails were put back in the queue.') });
    });
    await page.route(/\/delivery\/notice-dead-letters(\?.*)?$/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: envelope(notices) }));
    await page.route(/\/delivery\/notice-dead-letters\/[0-9a-f-]+\/(retry|dismiss)$/, (route) => {
      sent.push({ url: route.request().url(), body: null });
      if (route.request().url().endsWith('/dismiss')) notices = [];
      return route.fulfill({ status: 200, contentType: 'application/json', body: envelope({ platformMessages: 0, companyMessages: 0, notices: notices.length, total: notices.length }, route.request().url().endsWith('/dismiss') ? 'The notice was dismissed.' : 'The notice will be tried again.') });
    });

    await page.getByTestId('email-tab-delivery').click();
    // Listed with the company, the reason in words and a hidden address; never what was written.
    const group = page.getByTestId(`email-cf-group-${tenant}-provider`);
    await expect(group).toContainText('Moonlight Bar');
    await expect(group).toContainText('The mail provider failed');
    await expect(group).toContainText('3');
    await expect(page.getByTestId('email-cf-items')).toContainText('o***@example.com');
    await expect(page.getByTestId('email-notices-table')).toContainText('Your plan payment is overdue');
    await expect(page.getByTestId('email-notices-table')).toContainText('The provider did not answer.');

    // Putting them back asks for the password again: a wrong one is refused in words and nothing changes; the right one sends the reason, the company, the window and the password.
    await page.getByTestId(`email-cf-requeue-company-${tenant}`).click();
    await expect(page.getByTestId('email-requeue-class')).toHaveValue('provider');
    await page.getByTestId('email-requeue-from').fill('2026-12-09T08:00');
    await confirmWith(page, 'Wrong-Passw0rd!');
    await expect(page.getByTestId('email-confirm-password-error')).toContainText('That is not your password.');
    await expect(page.getByTestId('email-cf-groups')).toBeVisible();
    await confirmWith(page, 'Right-Passw0rd!');
    await expect(page.getByTestId('email-cf-notice')).toContainText('3 e-mails were put back in the queue.');
    await expect(page.getByTestId('email-cf-notice')).toContainText('Moonlight Bar: 3');
    await expect(page.getByTestId('email-cf-empty')).toBeVisible();
    const asked = sent.filter((s) => s.url.endsWith('/requeue')).map((s) => s.body);
    expect(asked).toHaveLength(2);
    expect(asked[1]).toMatchObject({ errorClass: 'provider', tenantId: tenant, password: 'Right-Passw0rd!' });
    expect(new Date(String(asked[1]!['fromUtc'])).getTime()).toBe(new Date('2026-12-09T08:00').getTime());
    expect(asked[1]!['toUtc']).toBeNull();

    // The notice: Try again gives it another round, Dismiss asks first and then hides it.
    await page.getByTestId(`email-notice-retry-${noticeId}`).click();
    await expect(page.getByTestId('email-notices-notice')).toContainText('The notice will be tried again.');
    await page.getByTestId(`email-notice-dismiss-${noticeId}`).click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('email-notices-notice')).toContainText('The notice was dismissed.');
    await expect(page.getByTestId('email-notices-empty')).toBeVisible();
    expect(sent.filter((s) => /\/(retry|dismiss)$/.test(s.url)).map((s) => s.url.split('/').pop())).toEqual(['retry', 'dismiss']);
    await context.close();
  });

  test('a support lead, a support agent and a company user have no way into the E-mail screen, and the server refuses them too', async ({ browser, request }) => {
    const adminToken = await tokenOf(request, ADMIN_EMAIL, ADMIN_PASSWORD);
    await addOperator(request, adminToken, LEAD);
    await addOperator(request, adminToken, AGENT);

    for (const who of [LEAD, AGENT]) {
      const label = who.role;
      const ctx = await newContext(browser);
      await operatorSignIn(ctx.page, who.email, who.password);
      await expect(ctx.page.getByTestId('nav-support'), `${label} sees the console`).toBeVisible();
      await expect(ctx.page.getByTestId('nav-email'), `${label} has no E-mail link`).toHaveCount(0);

      // Where mail is not set up the support screen tells them so, and says who sets it up, with no link to a screen they cannot open (the summary's answer is changed on its way to say so).
      await ctx.page.route('**/api/v1/platform/support/summary', async (route) => {
        const response = await route.fetch();
        const json = (await response.json()) as { result: { emailConfigured: boolean } };
        json.result.emailConfigured = false;
        await route.fulfill({ response, json });
      });
      await ctx.page.getByTestId('nav-support').click();
      await expect(ctx.page.getByTestId('email-warning'), `${label} support warning`).toContainText('An administrator sets it up on the E-mail screen');
      await expect(ctx.page.getByTestId('email-warning-link')).toHaveCount(0);
      await ctx.page.unroute('**/api/v1/platform/support/summary');

      // Typing the address turns them back (asked of the router, so this is the guard and not the session restore).
      await ctx.page.evaluate(() => { history.pushState({}, '', '/platform/email'); window.dispatchEvent(new PopStateEvent('popstate')); });
      await expect(ctx.page, `${label} typing /platform/email`).toHaveURL(/\/platform\/overview$/);
      await expect(ctx.page.getByTestId('email-title')).toHaveCount(0);

      // A ticket still tells them how its e-mail went, without a link to a screen they cannot open.
      await ctx.page.goto(new URL(shared.ticketUrl).pathname);
      await expect(ctx.page.getByTestId('ticket-title')).toContainText(shared.subject);
      await expect(ctx.page.getByTestId('msg-email').last(), `${label} still sees the status`).toContainText('Sent');
      await expect(ctx.page.getByTestId('msg-email-link')).toHaveCount(0);

      // And the server refuses every call of the screen.
      const token = await tokenOf(request, who.email, who.password);
      for (const path of ['providers', 'kinds', 'secrets/status', 'delivery/summary', 'delivery/messages', 'delivery/company-failures', 'delivery/notice-dead-letters', 'changes']) {
        const response = await request.get(`/api/v1/platform/messaging/${path}`, { headers: { Authorization: `Bearer ${token}` } });
        expect(response.status(), `${label}: GET ${path}`).toBe(403);
      }
      const attempt = await request.post('/api/v1/platform/messaging/providers', { headers: { Authorization: `Bearer ${token}` }, data: { kind: 'capture', name: 'Sneaky', password: who.password } });
      expect(attempt.status(), `${label}: adding a provider`).toBe(403);
      await ctx.context.close();
    }

    // A company user is not an operator at all: the address leads to the operators' sign-in, and a company token is refused.
    const company = await newContext(browser);
    await registerViaUi(company.page);
    await company.page.getByTestId('save-continue').click();
    await expect(company.page.getByTestId('brand-done')).toBeVisible();
    await company.page.goto('/app/staff');
    await expect(company.page).toHaveURL(/\/app\/staff$/);
    const companyToken = await company.page.evaluate(async () => {
      const r = await fetch('/api/v1/auth/refresh', { method: 'POST', headers: { 'X-Requested-With': 'ZestPoint' } });
      return ((await r.json()) as { result: { accessToken: string } }).result.accessToken;
    });
    const refused = await request.get('/api/v1/platform/messaging/providers', { headers: { Authorization: `Bearer ${companyToken}` } });
    expect([401, 403]).toContain(refused.status());
    await company.page.goto('/platform/email');
    await expect(company.page).toHaveURL(/\/platform\/login$/);
    await expect(company.page.getByTestId('email-title')).toHaveCount(0);
    await company.context.close();
  });

  test('an operator who may look but not change sees no button that changes anything (the rights are trimmed on the page only; the server\'s own refusals are covered above)', async ({ browser }) => {
    const ctx = await newContext(browser);
    // The session answers are changed on their way to the page: everything but the right to change e-mail stays.
    await ctx.page.route(/\/api\/v1\/platform\/auth\/(login|refresh)$/, async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as { result?: { permissions?: string[] } };
      if (json.result?.permissions) json.result.permissions = json.result.permissions.filter((p) => p !== 'platform.email.manage');
      await route.fulfill({ response, json });
    });
    await operatorSignIn(ctx.page);
    await openEmail(ctx.page);
    await expect(ctx.page.getByTestId('email-readonly')).toBeVisible();
    await expect(ctx.page.getByTestId(`email-provider-${slugOf('Capture beta')}`)).toBeVisible();
    for (const id of ['email-add', 'email-swap', 'email-reseal', `email-test-${slugOf('Capture beta')}`, `email-edit-${slugOf('Capture beta')}`, `email-activate-${slugOf('Capture alpha')}`, `email-delete-${slugOf('Capture alpha')}`]) {
      await expect(ctx.page.getByTestId(id), `${id} is not drawn`).toHaveCount(0);
    }
    await ctx.page.getByTestId('email-tab-delivery').click();
    await expect(ctx.page.getByTestId('email-queue-table')).toBeVisible();
    await expect(ctx.page.locator('[data-testid^="email-queue-resend-"], [data-testid^="email-queue-cancel-"]')).toHaveCount(0);
    await ctx.context.close();
  });

  test('loading, empty and failed states each say what is going on, and the failed one can be tried again', async ({ browser }) => {
    const ctx = await newContext(browser);
    await operatorSignIn(ctx.page);
    const page = ctx.page;
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });

    // Loading: the answer is held back, and the page says it is reading.
    await page.route('**/api/v1/platform/messaging/providers', async (route) => { await held; await route.continue(); });
    await page.getByTestId('nav-email').click();
    await expect(page.getByTestId('email-providers-loading')).toBeVisible();
    release();
    await expect(page.getByTestId('email-routing')).toBeVisible();
    await page.unroute('**/api/v1/platform/messaging/providers');

    // Empty: the same answer with no providers in it.
    await page.route('**/api/v1/platform/messaging/providers', async (route) => {
      const response = await route.fetch();
      const json = (await response.json()) as { result: { providers: unknown[]; routing: Record<string, unknown>; changes: unknown[] } };
      json.result.providers = [];
      json.result.changes = [];
      json.result.routing = { ...json.result.routing, primaryProviderId: null, fallbackProviderId: null };
      await route.fulfill({ response, json });
    });
    await page.getByTestId('email-providers-refresh').click();
    await expect(page.getByTestId('email-providers-empty')).toContainText('No provider is set up yet');
    await expect(page.getByTestId('email-routing-strip')).toContainText('No provider is carrying mail yet');
    await page.unroute('**/api/v1/platform/messaging/providers');

    // Failed: the server's own sentence is shown, with a way to try again that works once the server answers.
    await page.route('**/api/v1/platform/messaging/providers', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ result: null, message: 'The mail settings could not be read just now.', code: 'ServerError', errors: null, successful: false }) }));
    await page.reload();
    await expect(page.getByTestId('email-providers-error')).toContainText('could not be read just now');
    await page.unroute('**/api/v1/platform/messaging/providers');
    await page.getByTestId('email-providers-retry').click();
    await expect(page.getByTestId('email-routing')).toBeVisible();
    await expect(page.getByTestId('email-providers-error')).toHaveCount(0);

    // The delivery tab: its queue fails on its own and says so, and nothing else on the tab is lost.
    await page.getByTestId('email-tab-delivery').click();
    await expect(page.getByTestId('email-queue-table')).toBeVisible();
    await page.route('**/api/v1/platform/messaging/delivery/messages**', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ result: null, message: 'The queue could not be read just now.', code: 'ServerError', errors: null, successful: false }) }));
    await page.getByTestId('email-queue-refresh').click();
    await expect(page.getByTestId('email-queue-error')).toContainText('could not be read just now');
    await expect(page.getByTestId('email-tiles')).toBeVisible();
    await page.unroute('**/api/v1/platform/messaging/delivery/messages**');
    await page.getByTestId('email-queue-retry').click();
    await expect(page.getByTestId('email-queue-error')).toHaveCount(0);

    // A filter that matches nothing says so.
    await page.getByTestId('email-queue-status').selectOption('Failed');
    await expect(page.getByTestId('email-queue-empty')).toContainText('Nothing matches');
    await ctx.context.close();
  });

  test('it reads in both token sets and on a phone: contrast, no sideways page scroll, tables that scroll by themselves, and targets of 44 px', async ({ browser }) => {
    const ctx = await newContext(browser);
    await operatorSignIn(ctx.page);
    const page = ctx.page;
    await openEmail(page);
    const beta = slugOf('Capture beta');
    await expect(page.getByTestId(`email-provider-${beta}`)).toBeVisible();

    const readable = [
      ['the help text', '[data-testid="email-help"]'],
      ['the routing strip', '[data-testid="email-routing-strip"]'],
      ['the provider name', `[data-testid="email-name-${beta}"]`],
      ['the role chip', `[data-testid="email-role-${beta}"]`],
      ['the state chip', `[data-testid="email-state-${beta}"]`],
      ['the usage line', `[data-testid="email-usage-${beta}"]`],
      ['the waiting-changes heading', '#email-changes-title']
    ] as const;
    // The console's own tokens are the dark set; the light set is the one the entry pages use (html.zp-entry), so both are looked at.
    for (const [theme, light] of [['dark', false], ['light', true]] as const) {
      await page.evaluate((on) => document.documentElement.classList.toggle('zp-entry', on), light);
      for (const [what, selector] of readable) expect(await contrastOf(page, selector), `${what} in the ${theme} tokens`).toBeGreaterThanOrEqual(4.5);
    }
    await page.evaluate(() => document.documentElement.classList.remove('zp-entry'));

    // On a phone: the page itself does not scroll sideways, and every button and tab is at least 44 px high.
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = async (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(1);
    for (const button of await page.locator('main button:visible').all()) {
      const box = await button.boundingBox();
      const name = (await button.innerText()).trim() || (await button.getAttribute('data-testid')) || 'a button';
      expect(box?.height ?? 0, `${name} is at least 44 px high`).toBeGreaterThanOrEqual(43.5);
    }
    await page.getByTestId('email-tab-delivery').click();
    await expect(page.getByTestId('email-queue-table')).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(1);
    // The queue table is wider than a phone and scrolls inside its own box.
    const scrolls = await page.getByTestId('email-queue-table').evaluate((table) => {
      const box = table.parentElement as HTMLElement;
      return { wider: table.scrollWidth > box.clientWidth, overflowX: getComputedStyle(box).overflowX };
    });
    expect(scrolls.overflowX).toBe('auto');
    for (const button of await page.locator('main button:visible').all()) {
      const box = await button.boundingBox();
      const name = (await button.innerText()).trim() || (await button.getAttribute('data-testid')) || 'a button';
      expect(box?.height ?? 0, `${name} is at least 44 px high`).toBeGreaterThanOrEqual(43.5);
    }
    await ctx.context.close();
  });
});
