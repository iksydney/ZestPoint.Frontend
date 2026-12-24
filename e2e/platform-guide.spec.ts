import { APIRequestContext, Page, expect, test } from '@playwright/test';
import { EMAIL_CHAPTER, OPERATOR_GUIDE } from '../src/app/features/platform/guide/platform-guide.content';
import { Block } from '../src/app/features/help/manual.types';
import { newContext } from './helpers';

/**
 * The operator guide (batch W10, WP5b): the E-mail chapter of the console's own small manual (/platform/guide; its second chapter, on signing in and the account, is in e2e/platform-security-guide.spec.ts). The words are data (features/platform/guide/platform-guide.content.ts), drawn with the
 * company manual's block renderer. This spec holds the chapter to the screen it describes: every section is on the page, and the names it puts in bold for the E-mail screen's boxes, tabs and buttons
 * are on the real screen under those names, so a rename on the screen that the guide did not follow fails here. Nothing here changes anything on the server except one support agent made for the last test.
 */

const ADMIN_EMAIL = 'operator@zestpoint.e2e';
const ADMIN_PASSWORD = 'Operat0r-E2E-Passw0rd!';
const RUN = Math.random().toString(36).slice(2, 8);
const AGENT = { name: 'Guide Agent', email: `guide-agent-${RUN}@zestpoint.e2e`, password: 'GuideAgent-Passw0rd-123!', role: 'SupportAgent' };

/** The names the chapter puts in bold for what is on the E-mail screen with no provider yet, and in the Add form, and on the Delivery tab. */
const ON_THE_SCREEN = ['Who sends the mail', 'Credential key', 'Waiting changes', 'Why a change waits', 'Add a provider', 'Providers', 'Delivery'];
const IN_THE_FORM = ['Kind of provider', 'Name on this screen', 'Add it (not in use yet)'];
const ON_THE_DELIVERY_TAB = ['Waiting', 'Accepted today', 'Refused or lost tries today', 'Gave up', 'ZestPoint\'s own mail', 'Companies\' failed e-mails', 'Notices that gave up'];

async function operatorSignIn(page: Page, email = ADMIN_EMAIL, password = ADMIN_PASSWORD): Promise<void> {
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(email);
  await page.getByTestId('platform-password').fill(password);
  await page.getByTestId('platform-submit').click();
  await expect(page).toHaveURL(/\/platform\/overview$/);
}

/** The opening words of a block: what the page must show for the block to be there. */
function probeOf(b: Block): string {
  switch (b.kind) {
    case 'p':
    case 'note': return b.text;
    case 'steps':
    case 'list': return b.items[0];
    case 'table': return b.caption ?? b.head[0];
    default: return '';
  }
}

/** All the text of a part of the page as it is in the document (not as the browser's capital letters draw it). */
async function textOf(page: Page, testId: string): Promise<string> {
  return (await page.getByTestId(testId).first().textContent()) ?? '';
}

test.describe('The operator guide', () => {
  test('the guide is one click from the console, lists every section of its E-mail chapter and shows each with its words and its notes of what is not there yet', async ({ browser }) => {
    test.setTimeout(120_000);
    const { context, page } = await newContext(browser);
    await operatorSignIn(page);
    await page.getByTestId('nav-guide').click();
    await expect(page).toHaveURL(/\/platform\/guide$/);
    await expect(page.getByTestId('guide-title')).toHaveText('The operator guide');
    await expect(page.getByTestId('guide-chapter-email')).toBeVisible();
    await expect(page.getByTestId('guide-open-email')).toBeVisible();

    expect(OPERATOR_GUIDE.map((c) => c.id)).toEqual(['email', 'security']);     // the second chapter is held to its screens by e2e/platform-security-guide.spec.ts
    await expect(page.getByTestId('guide-chapter-security')).toBeVisible();
    await expect(page.getByTestId('guide-open-security')).toBeVisible();
    for (const section of EMAIL_CHAPTER.sections) {
      await expect(page.getByTestId(`guide-toc-${section.id}`), `contents: ${section.id}`).toHaveText(section.title);
      const shown = page.getByTestId(`guide-section-${section.id}`);
      await expect(shown.getByRole('heading', { name: section.title }), section.id).toBeVisible();
      // Every block's words are in the section, as the renderer draws them (the bold marks are not shown).
      const text = (await shown.textContent()) ?? '';
      for (const block of section.blocks) {
        const probe = probeOf(block).replace(/\*\*/g, '').slice(0, 60);
        expect(text.replace(/\s+/g, ' '), `${section.id}: ${probe}`).toContain(probe);
      }
    }
    // What is not built is said so, in the chapter, as notes of that kind.
    await expect(page.getByTestId('guide-section-email-limits').getByTestId('note-limit')).toHaveCount(3);

    // A contents entry goes to its section and the address keeps it.
    await page.getByTestId('guide-toc-email-vault').click();
    await expect(page).toHaveURL(/\/platform\/guide#email-vault$/);
    await expect(page.getByTestId('guide-section-email-vault')).toBeInViewport();
    await context.close();
  });

  test('the names the chapter puts in bold for the E-mail screen are on the real screen under those names', async ({ browser }) => {
    test.setTimeout(150_000);
    const { context, page } = await newContext(browser);
    await operatorSignIn(page);
    await page.getByTestId('nav-guide').click();
    const chapter = (await textOf(page, 'guide-chapter-email')).replace(/\s+/g, ' ');
    for (const name of [...ON_THE_SCREEN, ...IN_THE_FORM, ...ON_THE_DELIVERY_TAB, 'Tour of this screen']) expect(chapter, `the guide names "${name}"`).toContain(name);

    // The guide's own link opens the screen. With no provider set up: the routing box, the key box, the changes box and the button to add one.
    await page.getByTestId('guide-open-email').click();
    await expect(page).toHaveURL(/\/platform\/email$/);
    await expect(page.getByTestId('email-routing')).toBeVisible();
    await expect(page.getByTestId('email-add')).toBeVisible();
    const screen = (await page.locator('main').textContent()) ?? '';
    for (const name of ON_THE_SCREEN) expect(screen, `the E-mail screen has "${name}"`).toContain(name);
    await expect(page.getByTestId('platform-tour')).toHaveText('Tour of this screen');

    // The Add form.
    await page.getByTestId('email-add').click();
    const form = (await textOf(page, 'email-add-form')).replace(/\s+/g, ' ');
    for (const name of IN_THE_FORM) expect(form, `the Add form has "${name}"`).toContain(name);
    await expect(page.getByTestId('email-form-password')).toBeVisible();       // "Your password" (the guide says it is asked again)
    expect(form).toContain('Your password');
    await page.getByTestId('email-form-cancel').click();

    // The Delivery tab.
    await page.getByTestId('email-tab-delivery').click();
    await expect(page.getByTestId('email-tiles')).toBeVisible();
    const delivery = ((await page.locator('main').textContent()) ?? '').replace(/\s+/g, ' ');
    for (const name of ON_THE_DELIVERY_TAB) expect(delivery, `the Delivery tab has "${name}"`).toContain(name);
    await context.close();
  });

  test('a support agent can read the guide but is not offered the E-mail screen', async ({ browser, request }) => {
    test.setTimeout(120_000);
    await addAgent(request);
    const { context, page } = await newContext(browser);
    await operatorSignIn(page, AGENT.email, AGENT.password);
    await expect(page.getByTestId('nav-email')).toHaveCount(0);
    await page.getByTestId('nav-guide').click();
    await expect(page).toHaveURL(/\/platform\/guide$/);
    await expect(page.getByTestId('guide-chapter-email')).toBeVisible();
    await expect(page.getByTestId('guide-open-email')).toHaveCount(0);
    await context.close();
  });
});

async function addAgent(request: APIRequestContext): Promise<void> {
  const login = await request.post('/api/v1/platform/auth/login', { data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  expect(login.status(), 'sign-in of the administrator').toBe(200);
  const token = ((await login.json()) as { result: { accessToken: string } }).result.accessToken;
  const made = await request.post('/api/v1/platform/operators', {
    headers: { Authorization: `Bearer ${token}` },
    data: { displayName: AGENT.name, email: AGENT.email, role: AGENT.role, initialPassword: AGENT.password }
  });
  expect(made.status(), 'adding the support agent').toBe(200);
}
