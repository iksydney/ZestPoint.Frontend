import { Page, expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { newContext } from './helpers';
import { adminCode, call, newOperator, readyOperator, signInAs, signInAsAdmin } from './platform-strict-helpers';

/**
 * The Audit trail screen (/platform/audit) on a Strict server (operator security programme, work packages 9 and 11; stack: playwright.strict.config.ts). The stack's database is made for the run, so what is
 * on the screen is what these tests did: operators made, their first sign-ins, a wrong password, a CSV export. The Administrator signs in through the form and works on the real screen.
 */

const SIGN_IN_ACTIONS = ['platform.signin.succeeded', 'platform.signin.failed', 'platform.signin.locked', 'platform.session.refresh_refused', 'platform.signed_out'];
const ROWS_PER_PAGE = 50;

async function openAudit(page: Page): Promise<void> {
  await signInAsAdmin(page);
  await page.getByTestId('nav-audit').click();
  await expect(page).toHaveURL(/\/platform\/audit$/);
  await expect(page.getByTestId('audit-title')).toHaveText('Audit trail');
  await expect(page.getByTestId('audit-row').first()).toBeVisible();
}

/** The action of every row on screen. */
const actionsOf = (page: Page): Promise<string[]> => page.getByTestId('audit-row').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-action') ?? ''));

/** The rows on screen are the answer to the filters just applied (the old rows stay until the new ones come): waits until every row satisfies `fits` and there is at least one. */
async function rowsFit(page: Page, why: string, fits: (action: string, row: string) => boolean): Promise<void> {
  await expect.poll(async () => {
    const rows = await page.getByTestId('audit-row').evaluateAll((all) => all.map((r) => ({ action: r.getAttribute('data-action') ?? '', text: r.textContent ?? '' })));
    return rows.length > 0 && rows.every((r) => fits(r.action, r.text));
  }, { message: why, timeout: 15_000 }).toBe(true);
}

const dateBox = (daysAgo: number): string => {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test.describe('The audit trail on a Strict server', () => {
  test('it lists who did what, when and from which address; the kind, the person, the action and "only what went wrong" narrow it; details are one click away and hold no secret', async ({ browser }) => {
    test.setTimeout(240_000);
    const op = await readyOperator('audited');
    await call('POST', '/api/v1/platform/auth/login', { email: op.email, password: 'Wrong-Passw0rd-On-Purpose!' });   // one failure to find
    const { context, page } = await newContext(browser);
    await openAudit(page);
    await expect(page.getByTestId('audit-help')).toContainText('Nothing here can be changed or deleted');
    await expect(page.getByTestId('audit-total')).toContainText('in all for these filters');
    const first = page.getByTestId('audit-row').first();
    await expect(first.locator('td').nth(3)).toHaveText(/\d/);                   // an address

    // A kind of action: only the sign-in ones remain, and the action box offers only that kind's.
    await page.getByTestId('audit-group').selectOption({ label: 'Sign-in' });
    await page.getByTestId('audit-apply').click();
    await rowsFit(page, 'only sign-in rows remain', (a) => SIGN_IN_ACTIONS.includes(a));
    const offered = await page.getByTestId('audit-action').locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value).filter((v) => v));
    for (const a of offered) expect(SIGN_IN_ACTIONS, `the action box offers another kind's: ${a}`).toContain(a);

    // Only what went wrong: the wrong password is there, and nothing that went right.
    await page.getByTestId('audit-failures').check();
    await page.getByTestId('audit-apply').click();
    await rowsFit(page, 'nothing that went right remains', (a) => a !== 'platform.signin.succeeded' && a !== 'platform.signed_out');
    expect(await actionsOf(page)).toContain('platform.signin.failed');

    // One person: the operator made for this test (the box offers those with a row in the range).
    await page.getByTestId('audit-failures').uncheck();
    await page.getByTestId('audit-group').selectOption('');
    const value = await page.getByTestId('audit-operator').locator('option', { hasText: op.name }).first().getAttribute('value');
    expect(value, `${op.name} is offered under Who`).toBeTruthy();
    await page.getByTestId('audit-operator').selectOption(value!);
    await page.getByTestId('audit-apply').click();
    await expect.poll(async () => {
      const who = await page.getByTestId('audit-row').evaluateAll((rows) => rows.map((r) => r.querySelectorAll('td')[1]?.textContent ?? ''));
      return who.length > 0 && who.every((t) => t.includes(op.name));
    }, { message: `only ${op.name}'s rows remain`, timeout: 15_000 }).toBe(true);

    // One action, and its details: the raw record is one click away and shows no password, code or key.
    await page.getByTestId('audit-operator').selectOption('');
    await page.getByTestId('audit-action').selectOption('platform.operator.created');
    await page.getByTestId('audit-apply').click();
    await rowsFit(page, 'only the operators added remain', (a) => a === 'platform.operator.created');
    await expect(page.getByTestId('audit-details')).toHaveCount(0);
    await page.getByTestId('audit-details-toggle').first().click();
    await expect(page.getByTestId('audit-details').first()).toBeVisible();
    await expect(page.getByTestId('audit-details-toggle').first()).toHaveText('Hide details');
    const body = await page.locator('main').innerText();
    for (const secret of ['Handed-Over-Passw0rd', op.ownPassword, op.phone.base32Secret, ...op.recoveryCodes]) expect(body.includes(secret), 'a secret is on the audit screen').toBe(false);
    await page.getByTestId('audit-details-toggle').first().click();
    await expect(page.getByTestId('audit-details')).toHaveCount(0);

    // Back to where it began.
    await page.getByTestId('audit-reset').click();
    await expect(page.getByTestId('audit-action')).toHaveValue('');
    await context.close();
  });

  test('a view is at most 90 days and says so; the rows come 50 to a page, Older and Newer move between the pages, and the count is of all of them', async ({ browser }) => {
    test.setTimeout(300_000);
    for (let i = 0; i < ROWS_PER_PAGE + 2; i++) await newOperator(`bulk${i}`);                    // one row each in "Operators"
    const { context, page } = await newContext(browser);
    await openAudit(page);

    await page.getByTestId('audit-from').fill(dateBox(100));
    await expect(page.getByTestId('audit-range-problem')).toContainText('at most 90 days');
    await expect(page.getByTestId('audit-apply')).toBeDisabled();
    await expect(page.getByTestId('audit-export')).toBeDisabled();
    await page.getByTestId('audit-reset').click();
    await expect(page.getByTestId('audit-range-problem')).toHaveCount(0);

    await page.getByTestId('audit-action').selectOption('platform.operator.created');
    await page.getByTestId('audit-apply').click();
    await rowsFit(page, 'only the operators added remain', (a) => a === 'platform.operator.created');
    await expect(page.getByTestId('audit-row')).toHaveCount(ROWS_PER_PAGE);
    const total = Number(/^(\d+) in all/.exec(await page.getByTestId('audit-total').innerText())![1]);
    expect(total).toBeGreaterThanOrEqual(ROWS_PER_PAGE + 2);
    await expect(page.getByTestId('audit-total')).toContainText(`showing 1 to ${ROWS_PER_PAGE}`);
    await expect(page.getByTestId('audit-prev')).toBeDisabled();
    const firstPage = await page.getByTestId('audit-row').evaluateAll((rows) => rows.map((r) => r.textContent ?? ''));

    await page.getByTestId('audit-next').click();
    await expect(page.getByTestId('audit-total')).toContainText(`showing ${ROWS_PER_PAGE + 1} to`);
    await expect(page.getByTestId('audit-row')).toHaveCount(Math.min(ROWS_PER_PAGE, total - ROWS_PER_PAGE));
    if (total <= 2 * ROWS_PER_PAGE) await expect(page.getByTestId('audit-next')).toBeDisabled();
    await expect(page.getByTestId('audit-prev')).toBeEnabled();
    const secondPage = await page.getByTestId('audit-row').evaluateAll((rows) => rows.map((r) => r.textContent ?? ''));
    expect(secondPage.some((r) => firstPage.includes(r)), 'a row is on both pages').toBe(false);

    await page.getByTestId('audit-prev').click();
    await expect(page.getByTestId('audit-row')).toHaveCount(ROWS_PER_PAGE);
    expect(await page.getByTestId('audit-row').evaluateAll((rows) => rows.map((r) => r.textContent ?? ''))).toEqual(firstPage);
    await expect(page.getByTestId('audit-prev')).toBeDisabled();
    await context.close();
  });

  test('the CSV export holds the rows of the filters and no secret, and is recorded itself; when the server wants a recent proof the dialog is shown and the file still comes', async ({ browser }, testInfo) => {
    test.setTimeout(240_000);
    const op = await readyOperator('exported');
    const { context, page } = await newContext(browser);
    await openAudit(page);

    const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('audit-export').click()]);
    expect(download.suggestedFilename()).toMatch(/^zestpoint-audit-\d{8}-\d{8}\.csv$/);
    const path = testInfo.outputPath('audit.csv');
    await download.saveAs(path);
    const csv = readFileSync(path, 'utf8').replace(/^﻿/, '');
    const header = csv.split(/\r?\n/)[0]!;
    for (const column of ['When (UTC)', 'Operator', 'Action', 'What happened', 'Address', 'Details']) expect(header).toContain(column);
    expect(csv).toContain('platform.operator.created');
    expect(csv).toContain(op.email);
    for (const secret of ['Handed-Over-Passw0rd', op.ownPassword, 'Strict-Admin-Passw0rd', 'Operat0r-E2E-Passw0rd', op.phone.base32Secret, ...op.recoveryCodes]) expect(csv.includes(secret), 'a secret is in the export').toBe(false);

    // The export is itself in the trail.
    await page.getByTestId('audit-action').selectOption('platform.audit.exported');
    await page.getByTestId('audit-apply').click();
    await rowsFit(page, 'the export is in the trail', (a) => a === 'platform.audit.exported');

    // With the proof asked for (the first call refused the way the server refuses): the dialog, a code from the Administrator's phone, and the file comes.
    let refused = 0;
    await page.route('**/api/v1/platform/audit/export.csv**', async (route) => {
      if (refused++ === 0) await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ result: null, message: 'Confirm it is you first.', code: 'step_up_required', errors: null, successful: false }) });
      else await route.continue();
    });
    await page.getByTestId('audit-reset').click();
    await expect(page.getByTestId('audit-row').first()).toBeVisible();
    const [again] = await Promise.all([page.waitForEvent('download'), (async () => {
      await page.getByTestId('audit-export').click();
      await expect(page.getByTestId('stepup-dialog')).toBeVisible();
      await page.getByTestId('stepup-code').fill(await adminCode());
      await page.getByTestId('stepup-submit').click();
    })()]);
    expect(again.suggestedFilename()).toMatch(/\.csv$/);
    expect(refused).toBe(2);
    await expect(page.getByTestId('stepup-dialog')).toHaveCount(0);
    await context.close();
  });

  test('a support lead can open the audit trail; a support agent is not offered it and is turned away from its address', async ({ browser }) => {
    test.setTimeout(240_000);
    const lead = await readyOperator('lead', 'SupportLead');
    const agent = await readyOperator('agent', 'SupportAgent');

    const leadSide = await newContext(browser);
    await signInAs(leadSide.page, lead);
    await expect(leadSide.page.getByTestId('nav-audit')).toBeVisible();
    await expect(leadSide.page.getByTestId('nav-operators')).toHaveCount(0);          // they may read the trail, not manage operators
    await leadSide.page.getByTestId('nav-audit').click();
    await expect(leadSide.page.getByTestId('audit-row').first()).toBeVisible();
    await leadSide.context.close();

    const agentSide = await newContext(browser);
    await signInAs(agentSide.page, agent);
    await expect(agentSide.page.getByTestId('nav-audit')).toHaveCount(0);
    await agentSide.page.goto('/platform/audit');
    await expect(agentSide.page.getByTestId('operator-name')).toBeVisible();
    await expect(agentSide.page).not.toHaveURL(/\/platform\/audit$/);
    await expect(agentSide.page.getByTestId('audit-title')).toHaveCount(0);
    await agentSide.context.close();
  });
});
