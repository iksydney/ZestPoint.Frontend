import { Page, expect, test } from '@playwright/test';
import { newContext } from './helpers';

/**
 * The operator's incident screen says how each update was e-mailed to the companies (backend batch B5, FND-114 item 10's website half): one plain line under every update, from the counts the server
 * records and counts live. A new update is "E-mail not sent yet" until the worker has handed it to the mail queue; one with counts says "E-mailed to N companies, M skipped; K sent, W waiting, F failed";
 * one the server gave up on says nothing was queued; one posted before incident e-mail existed says "Not e-mailed". The public page and the banner inside the application never show it (the number of
 * companies is not for the public: the server does not send the fields there, and the page must not draw them).
 * The real server answers for the first and the public checks (its background worker is off in this run, so a new update stays "not sent yet"); the other states are made-up answers to the list's read.
 * W12 (backend B8): an update the worker gave up on now says which of the two reasons it was (`emailSkippedReason`, FND-328), and a field with nothing to say is ABSENT from the answer, not null (FND-329): the
 * screen reads both the same way, so counts that are missing say "not ready yet" as counts that are null did.
 */

const NOT_SET_UP = 'E-mail was not set up on this server when this update was due, so no company was e-mailed.';
const TOO_OLD = 'This update was more than 12 hours old when the mail worker reached it, so it was not e-mailed.';

const OPERATOR_EMAIL = 'operator@zestpoint.e2e';
const OPERATOR_PASSWORD = 'Operat0r-E2E-Passw0rd!';

async function operatorSignIn(page: Page): Promise<void> {
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(OPERATOR_EMAIL);
  await page.getByTestId('platform-password').fill(OPERATOR_PASSWORD);
  await page.getByTestId('platform-submit').click();
  await expect(page).toHaveURL(/\/platform\/overview$/);
}

const random = (): string => Math.random().toString(36).slice(2, 7);

/**
 * Puts away every incident of this spec that is still open ("Mail check ..."): the one this run posted, and any that an earlier run left when it stopped halfway. The test database is shared by every
 * spec and lives from run to run, and an open incident puts a red banner on every screen of the application (and into the manual's pictures).
 */
async function resolveMailCheckIncidents(op: Page): Promise<void> {
  const open = op.locator('article').filter({ hasText: 'Mail check ' }).filter({ has: op.getByTestId('update-open') });
  for (let guard = 0; guard < 30 && (await open.count()) > 0; guard++) {
    const title = (await open.first().getByTestId('incident-row-title').innerText()).trim();
    const card = op.locator('article').filter({ hasText: title });
    await card.getByTestId('update-open').click();
    await card.getByTestId('update-status').selectOption('Resolved');
    await card.getByTestId('update-message').fill('Put away by the test.');
    await card.getByTestId('update-send').click();
    await expect(card.getByTestId('incident-row-status')).toHaveText('Resolved');
  }
}

const update = (status: string, message: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ status, message, atUtc: '2026-12-10T10:00:00Z', byName: 'Operator', ...extra });
const incident = (id: string, title: string, updates: Record<string, unknown>[]): Record<string, unknown> =>
  ({ id, title, partKeys: ['live'], parts: ['Live screens'], impact: 'Degraded', status: 'Identified', startedAtUtc: '2026-12-10T09:00:00Z', resolvedAtUtc: null, updates });

test.describe('The incident screen says how an update was e-mailed to the companies', () => {
  test('a new update says "E-mail not sent yet" and the public page and banner say nothing about e-mail', async ({ browser }) => {
    test.setTimeout(240_000);
    const operator = await newContext(browser);
    const op = operator.page;
    await operatorSignIn(op);
    await op.getByTestId('nav-status').click();
    await expect(op).toHaveURL(/\/platform\/status$/);
    await resolveMailCheckIncidents(op);                                         // what an earlier run left open
    const title = `Mail check ${random()}`;
    const visitor = await newContext(browser);
    try {
      await op.getByTestId('incident-title').fill(title);
      await op.getByTestId('incident-part-live').check();
      await op.getByTestId('incident-message').fill('We are looking into it.');
      await op.getByTestId('incident-post').click();
      const card = op.locator('article').filter({ hasText: title });
      await expect(card.getByTestId('update-email')).toHaveText('E-mail not sent yet');

      // The line is the operator's. The server does not send the fields to the public page, and the public page and the banner draw nothing of the kind.
      const publicAnswer = await visitor.page.request.get('/api/v1/public/status');
      expect(publicAnswer.status()).toBe(200);
      // The server sends the same shape with the fields empty, so what is checked is that none of them holds a value (and that the answer does hold the update, so that the walk looked at something).
      const publicText = await publicAnswer.text();
      expect(publicText).toContain(title);
      const filled: string[] = [];
      const walkJson = (node: unknown, path: string): void => {
        if (Array.isArray(node)) { node.forEach((n, i) => walkJson(n, `${path}[${i}]`)); return; }
        if (node === null || typeof node !== 'object') return;
        for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
          if (/^email/i.test(key) && value !== null && value !== undefined) filled.push(`${path}.${key}=${JSON.stringify(value)}`);
          walkJson(value, `${path}.${key}`);
        }
      };
      walkJson(JSON.parse(publicText), '$');
      expect(filled, 'the public page must not carry how the companies were e-mailed').toEqual([]);
      await visitor.page.goto('/status');
      const open = visitor.page.getByTestId('status-open-incident').filter({ hasText: title });
      await expect(open).toBeVisible();
      await expect(open).not.toContainText(/e-?mail/i);
      await expect(visitor.page.getByTestId('update-email')).toHaveCount(0);
    } finally {
      await resolveMailCheckIncidents(op).catch(() => undefined);              // this run's incident is put away, pass or fail (and if that cannot be done, the next run puts it away first)
      await operator.context.close();
      await visitor.context.close();
    }
  });

  test('each state in words: handed over with counts, one company, counts not read, not ready, not sent yet, given up on, and posted before incident e-mail existed', async ({ browser }) => {
    test.setTimeout(240_000);
    const operator = await newContext(browser);
    const op = operator.page;
    await operatorSignIn(op);
    const list = [
      incident('a1', 'Counts shown', [update('Identified', 'A', { emailState: 'Queued', emailedCompanies: 12, emailSkipped: 3, emailSent: 25, emailWaiting: 4, emailFailed: 1 })]),
      incident('a2', 'One company', [update('Identified', 'B', { emailState: 'Queued', emailedCompanies: 1, emailSkipped: 0, emailSent: 1, emailWaiting: 0, emailFailed: 0 })]),
      incident('a3', 'Message counts not read', [update('Identified', 'C', { emailState: 'Queued', emailedCompanies: 5, emailSkipped: 2, emailSent: null, emailWaiting: null, emailFailed: null })]),
      incident('a4', 'Worker not finished', [update('Identified', 'D', { emailState: 'Queued', emailedCompanies: null, emailSkipped: null })]),
      incident('a5', 'Not sent yet', [update('Investigating', 'E', { emailState: 'Pending' }), update('Identified', 'F', { emailState: 'Pending' })]),
      incident('a6', 'Given up', [update('Identified', 'G', { emailState: 'Skipped' })]),
      incident('a7', 'Before incident e-mail', [update('Identified', 'H')]),
      incident('a8', 'Given up, not set up', [update('Identified', 'I', { emailState: 'Skipped', emailSkippedReason: NOT_SET_UP })]),
      incident('a9', 'Given up, too old', [update('Identified', 'J', { emailState: 'Skipped', emailSkippedReason: TOO_OLD })]),
      incident('a10', 'Given up, reason null', [update('Identified', 'K', { emailState: 'Skipped', emailSkippedReason: null })]),
      incident('a11', 'Queued, counts absent', [update('Identified', 'L', { emailState: 'Queued' })]),
      incident('a12', 'Counted, messages absent', [update('Identified', 'M', { emailState: 'Queued', emailedCompanies: 2, emailSkipped: 1 })])
    ];
    await op.route('**/api/v1/platform/status/incidents', async (route) => {
      if (route.request().method() !== 'GET') { await route.fallback(); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ successful: true, message: null, code: null, errors: null, result: list }) });
    });
    await op.getByTestId('nav-status').click();
    await expect(op).toHaveURL(/\/platform\/status$/);
    const line = (id: string) => op.getByTestId(`incident-${id}`).getByTestId('update-email');
    await expect(line('a1')).toHaveText('E-mailed to 12 companies, 3 skipped; 25 sent, 4 waiting, 1 failed');
    await expect(line('a2')).toHaveText('E-mailed to 1 company, 0 skipped; 1 sent, 0 waiting, 0 failed');
    await expect(line('a3')).toHaveText('E-mailed to 5 companies, 2 skipped; the counts of messages could not be read just now');
    await expect(line('a4')).toHaveText('E-mail handed to the queue; the counts are not ready yet');
    await expect(line('a5')).toHaveText(['E-mail not sent yet', 'E-mail not sent yet']);
    await expect(line('a6')).toHaveText('Not e-mailed: nothing was queued (e-mail was not set up when it was due, or the update was too old to send)');
    await expect(line('a7')).toHaveText('Not e-mailed');
    // Which of the two reasons it was is said in the server's own words; an answer without one keeps the general line, whether the reason is null or absent.
    await expect(line('a8')).toHaveText(`Not e-mailed. ${NOT_SET_UP}`);
    await expect(line('a9')).toHaveText(`Not e-mailed. ${TOO_OLD}`);
    await expect(line('a10')).toHaveText('Not e-mailed: nothing was queued (e-mail was not set up when it was due, or the update was too old to send)');
    // Fields the server leaves out (not null) read as "not known yet", never as zero.
    await expect(line('a11')).toHaveText('E-mail handed to the queue; the counts are not ready yet');
    await expect(line('a12')).toHaveText('E-mailed to 2 companies, 1 skipped; the counts of messages could not be read just now');
    await operator.context.close();
  });
});
