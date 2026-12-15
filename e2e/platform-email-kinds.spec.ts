import { Browser, BrowserContext, Page, expect, test } from '@playwright/test';
import { newContext } from './helpers';

/**
 * Mailgun and Postmark on the operator console's E-mail screen (backend batch B5, e-mail programme work packages 6 to 9; website batch W10, FND-114 item 10's neighbour).
 * The two web-interface kinds come with the server's catalogue (`GET kinds`), and the Add form is built from it with no code of the website's own: this proves that on the real server, for each kind,
 * that the form shows exactly the fields the catalogue lists, with the secret box masked, and that a typed key or token is never shown again, by the screen, the storage or any answer of the server.
 * It runs on the e-mail console's own stack (playwright.email.config.ts: its own API, website and database, mail mode Off). NOTHING IS SENT: no test message is asked for and no provider is made primary,
 * so neither service is ever called; a spec that needed a real send would not be written.
 */

const ADMIN_EMAIL = 'operator@zestpoint.e2e';
const ADMIN_PASSWORD = 'Operat0r-E2E-Passw0rd!';
const RUN = Math.random().toString(36).slice(2, 8);
const KEY = `Sentinel-${RUN}-ApiKey-4417`;
const TOKEN = `Sentinel-${RUN}-ServerToken-9082`;

const slugOf = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function adminAtEmail(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const ctx = await newContext(browser);
  const page = ctx.page;
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(ADMIN_EMAIL);
  await page.getByTestId('platform-password').fill(ADMIN_PASSWORD);
  await page.getByTestId('platform-submit').click();
  await expect(page).toHaveURL(/\/platform\/overview$/);
  await page.getByTestId('nav-email').click();
  await expect(page).toHaveURL(/\/platform\/email$/);
  await expect(page.getByTestId('email-routing')).toBeVisible();
  return ctx;
}

/** Looks for a text in every place a screen could hold it: the page, the boxes, the attributes, the storage, the cookies and the address. */
async function placesHolding(page: Page, text: string): Promise<string[]> {
  const places = await page.evaluate(() => ({
    html: document.documentElement.outerHTML,
    boxes: Array.from(document.querySelectorAll('input, textarea, select')).map((el) => (el as HTMLInputElement).value).join('\n'),
    attributes: Array.from(document.querySelectorAll('*')).flatMap((el) => Array.from(el.attributes).map((a) => a.value)).join('\n'),
    storage: JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }),
    cookies: document.cookie,
    url: location.href
  }));
  return Object.entries(places).filter(([, held]) => held.includes(text)).map(([where]) => where);
}

test.describe('Mailgun and Postmark on the E-mail screen', () => {
  test('the Add form offers both kinds and builds each one\'s form from the catalogue: the right fields, the secret masked, nothing else', async ({ browser }) => {
    test.setTimeout(240_000);
    const { context, page } = await adminAtEmail(browser);
    await page.getByTestId('email-add').click();
    const form = page.getByTestId('email-add-form');
    const kinds = form.getByTestId('email-form-kind');
    await expect(kinds.locator('option[value="mailgun"]')).toHaveText('Mailgun (web interface)');
    await expect(kinds.locator('option[value="postmark"]')).toHaveText('Postmark (web interface)');

    await kinds.selectOption('mailgun');
    await expect(form.getByTestId('email-form-hint')).toContainText('Add and verify your sending domain in Mailgun');
    await expect(form.getByTestId('email-form-hint')).not.toContainText('Nothing leaves this server');       // a real kind: it says nothing of the kind
    await expect(form.locator('[data-testid^="email-form-field-"]')).toHaveCount(6);
    for (const key of ['ApiKey', 'Domain', 'Region', 'FromAddress', 'FromName', 'ReplyTo']) await expect(form.getByTestId(`email-form-field-${key}`)).toBeVisible();
    const apiKey = form.getByTestId('email-form-secret-ApiKey');
    await expect(apiKey).toHaveAttribute('type', 'password');                                                   // masked while typed
    await expect(apiKey).toHaveAttribute('autocomplete', 'new-password');
    await expect(apiKey).toHaveValue('');
    const region = form.getByTestId('email-form-set-Region');
    expect(await region.evaluate((el) => el.tagName)).toBe('SELECT');
    expect(await region.locator('option').allTextContents()).toEqual(['Default (US)', 'US', 'EU']);
    await expect(form.getByTestId('email-form-field-ServerToken')).toHaveCount(0);                              // nothing of the other kind

    await kinds.selectOption('postmark');
    await expect(form.getByTestId('email-form-hint')).toContainText('Confirm a sender signature or a domain in Postmark');
    await expect(form.locator('[data-testid^="email-form-field-"]')).toHaveCount(5);
    for (const key of ['ServerToken', 'MessageStream', 'FromAddress', 'FromName', 'ReplyTo']) await expect(form.getByTestId(`email-form-field-${key}`)).toBeVisible();
    await expect(form.getByTestId('email-form-secret-ServerToken')).toHaveAttribute('type', 'password');
    await expect(form.getByTestId('email-form-set-MessageStream')).toHaveAttribute('placeholder', 'outbound');
    await expect(form.getByTestId('email-form-field-ApiKey')).toHaveCount(0);
    await expect(form.getByTestId('email-form-field-Domain')).toHaveCount(0);
    await expect(form.getByTestId('email-form-field-Region')).toHaveCount(0);
    await form.getByTestId('email-form-cancel').click();
    await expect(page.getByTestId('email-add-form')).toHaveCount(0);
    await context.close();
  });

  test('a Mailgun and a Postmark provider are added with their secrets, show only a mask, and the key and the token are never seen again; they are then removed', async ({ browser }) => {
    test.setTimeout(300_000);
    const { context, page } = await adminAtEmail(browser);
    const answers: string[] = [];
    page.on('response', (response) => {
      if (!response.url().includes('/api/')) return;
      void response.text().then((text) => { answers.push(text); }, () => undefined);
    });

    // Mailgun.
    await page.getByTestId('email-add').click();
    let form = page.getByTestId('email-add-form');
    await form.getByTestId('email-form-kind').selectOption('mailgun');
    await form.getByTestId('email-form-name').fill('Mailgun test');
    await form.getByTestId('email-form-secret-ApiKey').fill(KEY);
    await form.getByTestId('email-form-set-Domain').fill('mg.example.com');
    await form.getByTestId('email-form-set-Region').selectOption('EU');
    await form.getByTestId('email-form-set-FromAddress').fill('zestpoint@mg.example.com');
    await form.getByTestId('email-form-password').fill(ADMIN_PASSWORD);
    await form.getByTestId('email-form-save').click();
    await expect(page.getByTestId('email-add-form')).toHaveCount(0);
    const mailgun = slugOf('Mailgun test');
    await expect(page.getByTestId(`email-provider-${mailgun}`)).toBeVisible();
    await expect(page.getByTestId(`email-value-${mailgun}-Domain`)).toHaveText('mg.example.com');
    await expect(page.getByTestId(`email-value-${mailgun}-Region`)).toHaveText('EU');
    await expect(page.getByTestId(`email-source-${mailgun}-Region`)).toHaveAttribute('data-source', 'Screen');
    await expect(page.getByTestId(`email-source-${mailgun}-FromName`)).toHaveAttribute('data-source', /^(Host|Default)$/);   // not typed on the screen: the server's own setting or the kind's default, never "Screen"
    const keyMask = (await page.getByTestId(`email-value-${mailgun}-ApiKey`).innerText()).trim();
    expect(keyMask).not.toBe('');
    expect(keyMask).not.toBe('Not set');
    expect(keyMask).not.toContain(KEY);

    // Postmark.
    await page.getByTestId('email-add').click();
    form = page.getByTestId('email-add-form');
    await form.getByTestId('email-form-kind').selectOption('postmark');
    await form.getByTestId('email-form-name').fill('Postmark test');
    await form.getByTestId('email-form-secret-ServerToken').fill(TOKEN);
    await form.getByTestId('email-form-set-FromAddress').fill('zestpoint@example.com');
    await form.getByTestId('email-form-password').fill(ADMIN_PASSWORD);
    await form.getByTestId('email-form-save').click();
    await expect(page.getByTestId('email-add-form')).toHaveCount(0);
    const postmark = slugOf('Postmark test');
    await expect(page.getByTestId(`email-provider-${postmark}`)).toBeVisible();
    await expect(page.getByTestId(`email-value-${postmark}-MessageStream`)).toHaveText('outbound');
    await expect(page.getByTestId(`email-source-${postmark}-MessageStream`)).toHaveAttribute('data-source', /^(Host|Default)$/);
    const tokenMask = (await page.getByTestId(`email-value-${postmark}-ServerToken`).innerText()).trim();
    expect(tokenMask).not.toBe('');
    expect(tokenMask).not.toBe('Not set');
    expect(tokenMask).not.toContain(TOKEN);

    // Neither carries mail (nothing was made primary), neither was asked to send. Each card says what the operator guide says it says: not in use, not tested, and a button to send a test to oneself with
    // Make primary and Make fallback switched off, with the reason beside them, until a test has passed.
    for (const slug of [mailgun, postmark]) {
      await expect(page.getByTestId(`email-role-${slug}`)).toHaveText('Not in use');
      await expect(page.getByTestId(`email-state-${slug}`)).toContainText('Not tested');
      await expect(page.getByTestId(`email-test-${slug}`)).toHaveText('Send test to me');
      await expect(page.getByTestId(`email-activate-${slug}`)).toHaveText('Make primary');
      await expect(page.getByTestId(`email-activate-${slug}`)).toBeDisabled();
      await expect(page.getByTestId(`email-fallback-${slug}`)).toHaveText('Make fallback');
      await expect(page.getByTestId(`email-fallback-${slug}`)).toBeDisabled();
      await expect(page.getByTestId(`email-choose-hint-${slug}`)).toContainText('Send a test message to yourself first');
    }
    // An edit puts no saved secret back in its box.
    await page.getByTestId(`email-edit-${mailgun}`).click();
    const edit = page.getByTestId('email-edit-form');
    await expect(edit.getByTestId('email-form-secret-ApiKey')).toHaveValue('');
    await expect(edit.getByTestId('email-form-secret-ApiKey')).toHaveAttribute('placeholder', /^Saved \(/);
    await expect(edit.getByTestId('email-form-save')).toBeDisabled();
    await edit.getByTestId('email-form-cancel').click();

    // The key and the token are in no place the page could show them, and in no answer the server gave.
    await page.getByTestId('email-providers-refresh').click();
    await expect(page.getByTestId(`email-provider-${mailgun}`)).toBeVisible();
    for (const secret of [KEY, TOKEN]) expect(await placesHolding(page, secret), `where ${secret} is`).toEqual([]);
    expect(answers.length).toBeGreaterThan(3);
    for (const answer of answers) { expect(answer).not.toContain(KEY); expect(answer).not.toContain(TOKEN); }

    // They are removed again (neither carries mail, so each can be deleted with the operator's password).
    for (const slug of [mailgun, postmark]) {
      await page.getByTestId(`email-delete-${slug}`).click();
      const dialog = page.getByTestId('email-confirm');
      await expect(dialog).toContainText('cannot be undone');
      await dialog.getByTestId('email-confirm-password').fill(ADMIN_PASSWORD);
      await dialog.getByTestId('email-confirm-ok').click();
      await expect(page.getByTestId(`email-provider-${slug}`)).toHaveCount(0);
    }
    await context.close();
  });
});
