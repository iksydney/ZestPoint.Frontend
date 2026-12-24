import { APIRequestContext, Page, expect, test } from '@playwright/test';
import { SECURITY_CHAPTER } from '../src/app/features/platform/guide/platform-guide.content';
import { Block } from '../src/app/features/help/manual.types';
import { newContext } from './helpers';

/**
 * The operator guide's second chapter, "Signing in and your account" (operator security programme, work package 9): the words are data (features/platform/guide/platform-guide.content.ts) and this spec holds
 * them to the screens they describe, like e2e/platform-guide.spec.ts does for the E-mail chapter: every section is on the page, and the names the chapter puts in bold for boxes, buttons and notes are on
 * the real Security, Operators and Audit screens under those names, so a rename on a screen that the guide did not follow fails here. (The names that are on the sign-in's later steps, and on a screen only
 * when it has something to show, such as Unlock, are held by the Strict specs, platform-*-strict.spec.ts.)
 */

const ADMIN_EMAIL = 'operator@zestpoint.e2e';
const ADMIN_PASSWORD = 'Operat0r-E2E-Passw0rd!';
const RUN = Math.random().toString(36).slice(2, 8);

const ON_THE_SECURITY_SCREEN = ['This server', 'Your second step', 'Add an authenticator app', 'Recovery codes', 'Change your password', 'Where you are signed in', 'Tour of this screen'];
const ON_THE_OPERATORS_SCREEN = ['Second step', 'Add operator', 'Switch off', 'Sign out everywhere', 'Active', 'Waiting for first sign-in', 'Must choose a new password'];
const ON_THE_AUDIT_SCREEN = ['From', 'To', 'Who', 'Kind of action', 'Action', 'Company', 'Only what went wrong', 'Show', 'Back to the last 7 days', 'Older', 'Newer', 'Download as CSV', 'Tour of this screen'];
const IN_THE_CONFIRM_BOX = ['Confirm it is you', 'A code from my authenticator app', 'One of my recovery codes', 'My password', 'Cancel'];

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

async function addOperator(request: APIRequestContext, label: string, role: string): Promise<{ email: string; password: string; name: string }> {
  const login = await request.post('/api/v1/platform/auth/login', { data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  expect(login.status(), 'sign-in of the first administrator').toBe(200);
  const token = ((await login.json()) as { result: { accessToken: string } }).result.accessToken;
  const who = { name: `Secguide ${label}`, email: `secguide-${label}-${RUN}@zestpoint.e2e`, password: 'SecGuide-Passw0rd-123!' };
  const made = await request.post('/api/v1/platform/operators', { headers: { Authorization: `Bearer ${token}` }, data: { displayName: who.name, email: who.email, role, initialPassword: who.password } });
  expect(made.status(), `adding the operator ${label}`).toBe(200);
  return who;
}

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(email);
  await page.getByTestId('platform-password').fill(password);
  await page.getByTestId('platform-submit').click();
  await expect(page).toHaveURL(/\/platform\/overview$/);
}

const flat = (text: string | null): string => (text ?? '').replace(/\s+/g, ' ');

test.describe('The operator guide\'s chapter on signing in and the account', () => {
  test('every section is on the page with its words, its notes of what is not built are there, and its links open the screens', async ({ browser, request }) => {
    test.setTimeout(150_000);
    const admin = await addOperator(request, 'reader', 'Admin');
    const { context, page } = await newContext(browser);
    await signIn(page, admin.email, admin.password);
    await page.getByTestId('nav-guide').click();
    await expect(page.getByTestId('guide-chapter-security')).toBeVisible();

    for (const section of SECURITY_CHAPTER.sections) {
      await expect(page.getByTestId(`guide-toc-${section.id}`), `contents: ${section.id}`).toHaveText(section.title);
      const shown = page.getByTestId(`guide-section-${section.id}`);
      await expect(shown.getByRole('heading', { name: section.title }), section.id).toBeVisible();
      const text = flat(await shown.textContent());
      for (const block of section.blocks) {
        const probe = probeOf(block).replace(/\*\*/g, '').slice(0, 60);
        expect(text, `${section.id}: ${probe}`).toContain(probe);
      }
    }
    // What is not built is said so, as notes of that kind.
    await expect(page.getByTestId('guide-section-security-limits').getByTestId('note-limit')).toHaveCount(4);

    await page.getByTestId('guide-toc-security-confirm').click();
    await expect(page).toHaveURL(/\/platform\/guide#security-confirm$/);
    await expect(page.getByTestId('guide-section-security-confirm')).toBeInViewport();

    await page.getByTestId('guide-open-security').click();
    await expect(page).toHaveURL(/\/platform\/security$/);
    await page.getByTestId('nav-guide').click();
    await page.getByTestId('guide-open-audit').click();
    await expect(page).toHaveURL(/\/platform\/audit$/);
    await context.close();
  });

  test('the names the chapter puts in bold are on the real Security, Operators and Audit screens and in the confirm box', async ({ browser, request }) => {
    test.setTimeout(240_000);
    const admin = await addOperator(request, 'screens', 'Admin');
    const listed = await addOperator(request, 'listed', 'SupportAgent');         // someone else on the Operators screen, with the buttons that act on them
    const { context, page } = await newContext(browser);
    await signIn(page, admin.email, admin.password);
    await page.getByTestId('nav-guide').click();
    const chapter = flat(await page.getByTestId('guide-chapter-security').textContent());
    const all = [...ON_THE_SECURITY_SCREEN, ...ON_THE_OPERATORS_SCREEN, ...ON_THE_AUDIT_SCREEN, ...IN_THE_CONFIRM_BOX, 'Security', 'Operators', 'Audit', 'Strict', 'Relaxed'];
    for (const name of all) expect(chapter, `the guide names "${name}"`).toContain(name);

    await page.getByTestId('nav-security').click();
    await expect(page.getByTestId('sec-factors')).toBeVisible();
    const security = flat(await page.locator('main').textContent());
    for (const name of ON_THE_SECURITY_SCREEN.filter((n) => n !== 'Tour of this screen')) expect(security, `the Security screen has "${name}"`).toContain(name);
    await expect(page.getByTestId('platform-tour')).toHaveText('Tour of this screen');

    await page.getByTestId('nav-operators').click();
    await expect(page.getByTestId('op-table')).toBeVisible();
    await expect(page.getByTestId(`op-${listed.email}`)).toBeVisible();           // the list has come
    await expect(page.getByTestId('op-new')).toHaveText('Add operator');
    const operators = flat(await page.locator('main').textContent());
    for (const name of ON_THE_OPERATORS_SCREEN) expect(operators, `the Operators screen has "${name}"`).toContain(name);

    await page.getByTestId('nav-audit').click();
    await expect(page.getByTestId('audit-row').first()).toBeVisible();
    const audit = flat(await page.locator('main').textContent());
    for (const name of ON_THE_AUDIT_SCREEN.filter((n) => n !== 'Tour of this screen')) expect(audit, `the Audit screen has "${name}"`).toContain(name);
    await expect(page.getByTestId('platform-tour')).toHaveText('Tour of this screen');

    // The confirm box: made to open by an export on this Relaxed server (no proof given yet), and it has the words the guide quotes.
    await page.getByTestId('audit-export').click();
    await expect(page.getByTestId('stepup-dialog')).toBeVisible();
    const box = flat(await page.getByRole('dialog', { name: 'Confirm it is you' }).textContent());
    expect(box).toContain('Confirm it is you');
    expect(box).toContain('Cancel');
    await expect(page.getByTestId('stepup-password')).toBeVisible();              // "My password" is the only kind a relaxed server offers to someone with no authenticator app
    await page.getByTestId('stepup-cancel').click();
    await context.close();
  });

  test('a support agent can read the chapter and is offered the Security screen but not the Audit trail', async ({ browser, request }) => {
    test.setTimeout(150_000);
    const agent = await addOperator(request, 'agent', 'SupportAgent');
    const { context, page } = await newContext(browser);
    await signIn(page, agent.email, agent.password);
    await page.getByTestId('nav-guide').click();
    await expect(page.getByTestId('guide-chapter-security')).toBeVisible();
    await expect(page.getByTestId('guide-open-security')).toBeVisible();
    await expect(page.getByTestId('guide-open-audit')).toHaveCount(0);
    await context.close();
  });
});
