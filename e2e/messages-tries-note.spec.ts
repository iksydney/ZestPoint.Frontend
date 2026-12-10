import { expect, test } from '@playwright/test';
import { registerViaUi } from './helpers';

/**
 * Messages (company side), e-mail that is being tried again (W8, e-mail programme): an e-mail that could not go at once stays "Waiting" and is tried again by itself, a little later each time,
 * until it is sent or has been tried the last time. The company's row did not say so: "Waiting" with the last problem looked stuck. It now says how many times it has been tried, and that it is
 * tried again by itself. The words are only on a waiting e-mail that has been tried (a waiting e-mail with no try yet, a sent one, and any other way of sending have none), and no time is promised:
 * the server does not send the time of the next try (logged as a finding), so the screen does not invent one.
 *
 * The server's list is replaced by a made-up one for this test, because a message that is mid-way through its tries cannot be made to stay there on demand; the test is about what the screen
 * says of each row it is given, not about the server's retrying (which is the backend's own tests).
 */

const row = (over: Record<string, unknown>) => ({
  id: crypto.randomUUID(), channel: 'Email', status: 'Queued', template: 'invite', subject: 'Subject', toName: 'Ngozi', to: 'n***@example.com', paid: false, attempts: 0,
  createdAtUtc: '2026-12-09T09:00:00Z', sentAtUtc: null, error: null, note: null, ...over
});

test.describe('Messages: an e-mail that is being tried again says so', () => {
  test('a waiting e-mail says how often it was tried and that it is tried again by itself; no other row says it', async ({ page }) => {
    await registerViaUi(page);
    await page.getByTestId('save-continue').click();
    await page.getByTestId('go-staff').click();
    await expect(page).toHaveURL(/\/app\/staff$/);

    const items = [
      row({ subject: 'Tried twice', attempts: 2, error: 'The mail provider did not answer.' }),
      row({ subject: 'Tried once', attempts: 1, error: 'The mail provider did not answer.' }),
      row({ subject: 'Not tried yet', attempts: 0 }),
      row({ subject: 'Already sent', status: 'Sent', attempts: 1, sentAtUtc: '2026-12-09T09:01:00Z' }),
      row({ subject: 'Gave up', status: 'Failed', attempts: 6, error: 'The mail provider did not answer. It was tried 6 times.' }),
      row({ subject: 'A text that waits', channel: 'Sms', attempts: 2, error: 'The provider did not answer.' })
    ];
    await page.route(/\/api\/v1\/messages(\?.*)?$/, (route) => route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ result: { items, total: items.length, page: 1, pageSize: 25 }, message: null, code: null, errors: null, successful: true })
    }));

    await page.goto('/app/messages');
    await expect(page.getByTestId('msg-table')).toBeVisible();
    const noteOf = (subject: string) => page.getByTestId(`msg-row-${subject}`).getByTestId('msg-tries-note');

    await expect(noteOf('Tried twice')).toContainText('Tried 2 times');
    await expect(noteOf('Tried twice')).toContainText('tried again by itself');
    await expect(noteOf('Tried twice')).toContainText('waits here with Try again');
    await expect(page.getByTestId('msg-row-Tried twice')).toContainText('The mail provider did not answer.');   // the reason is still there
    await expect(noteOf('Tried once')).toContainText('Tried once.');
    for (const subject of ['Not tried yet', 'Already sent', 'Gave up', 'A text that waits']) await expect(noteOf(subject), `no note on "${subject}"`).toHaveCount(0);
    // Nothing promises a time: the server does not send one.
    await expect(page.getByTestId('msg-table')).not.toContainText(/try again (at|about|in) \d/i);
    await expect(page.getByTestId('msg-retry-Gave up')).toBeVisible();                                           // a message that gave up still has Try again
  });
});
