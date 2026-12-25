import { expect, test } from '@playwright/test';
import { registerViaUi } from './helpers';

/**
 * Messages (company side), e-mail that is being tried again (W8, e-mail programme; W11, FND-313): an e-mail that could not go at once stays "Waiting" and is tried again by itself, a little later each
 * time, until it is sent or has been tried the last time. The company's row did not say so: "Waiting" with the last problem looked stuck. It says how many times it has been tried, and that it is
 * tried again by itself. The words are only on a waiting e-mail that has been tried (a waiting e-mail with no try yet, a sent one, and any other way of sending have none).
 *
 * W11: the server now sends the time of the next try (`MessageLogDto.nextTryAtUtc`), so the note says "Will try again at 14:35" in the person's own time (with the day when it is not today, and "any moment
 * now" when the time has come and the server has not yet run it). A row the server sent no time for (an older server) still promises none: the screen never invents one.
 *
 * The server's list is replaced by a made-up one for this test, because a message that is mid-way through its tries cannot be made to stay there on demand; the test is about what the screen
 * says of each row it is given, not about the server's retrying (which is the backend's own tests).
 */

// One fixed zone, so the clock time the screen shows can be worked out here without depending on the machine this runs on.
const ZONE = 'Africa/Lagos';
test.use({ timezoneId: ZONE });

/** The words the screen should show for a time, worked out here with Intl in the same zone: "14:35", or "17 Dec, 14:35" when it is not today. */
function expectedWhen(at: Date): string {
  const hhmm = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  const day = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, year: 'numeric', month: 'numeric', day: 'numeric' }).format(d);
  if (day(at) === day(new Date())) return hhmm(at);
  const dom = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, day: 'numeric' }).format(at);
  const mon = new Intl.DateTimeFormat('en-US', { timeZone: ZONE, month: 'short' }).format(at);
  return `${dom} ${mon}, ${hhmm(at)}`;
}

const row = (over: Record<string, unknown>) => ({
  id: crypto.randomUUID(), channel: 'Email', status: 'Queued', template: 'invite', subject: 'Subject', toName: 'Ngozi', to: 'n***@example.com', paid: false, attempts: 0,
  createdAtUtc: '2026-12-09T09:00:00Z', sentAtUtc: null, error: null, note: null, ...over
});

test.describe('Messages: an e-mail that is being tried again says so', () => {
  test('a waiting e-mail says how often it was tried and that it is tried again by itself; no other row says it', async ({ page }) => {
    await registerViaUi(page);
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await expect(page).toHaveURL(/\/app\/staff$/);

    const soon = new Date(Date.now() + 7 * 60_000);
    const items = [
      row({ subject: 'Tried twice', attempts: 2, error: 'The mail provider did not answer.', nextTryAtUtc: soon.toISOString() }),
      row({ subject: 'Tried once', attempts: 1, error: 'The mail provider did not answer.' }),             // no time from the server: none is promised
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
    await expect(noteOf('Tried twice')).toContainText(`Will try again at ${expectedWhen(soon)}, and a little later each time after that.`);
    await expect(noteOf('Tried twice')).toContainText('waits here with Try again');
    await expect(page.getByTestId('msg-row-Tried twice')).toContainText('The mail provider did not answer.');   // the reason is still there
    await expect(noteOf('Tried once')).toContainText('Tried once.');
    await expect(noteOf('Tried once')).toContainText('It is tried again by itself, a little later each time.');
    await expect(noteOf('Tried once'), 'no time from the server, so none is shown').not.toContainText('Will try again at');
    for (const subject of ['Not tried yet', 'Already sent', 'Gave up', 'A text that waits']) await expect(noteOf(subject), `no note on "${subject}"`).toHaveCount(0);
    // Only the row the server gave a time for promises one.
    await expect(page.getByTestId('msg-table').getByText(/Will try again at/)).toHaveCount(1);
    await expect(page.getByTestId('msg-retry-Gave up')).toBeVisible();                                           // a message that gave up still has Try again
  });

  test('the time is in the person\'s own clock, with the day when it is not today, and "any moment now" when it has passed', async ({ page }) => {
    await registerViaUi(page);
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await expect(page).toHaveURL(/\/app\/staff$/);

    const tomorrow = new Date(Date.now() + 26 * 3_600_000);
    const overdue = new Date(Date.now() - 4 * 60_000);
    const items = [
      row({ subject: 'Tomorrow', attempts: 3, error: 'The mail provider did not answer.', nextTryAtUtc: tomorrow.toISOString() }),
      row({ subject: 'Overdue', attempts: 3, error: 'The mail provider did not answer.', nextTryAtUtc: overdue.toISOString() }),
      row({ subject: 'Garbled', attempts: 3, error: 'The mail provider did not answer.', nextTryAtUtc: 'not a time' }),
      row({ subject: 'Sent with a time', status: 'Sent', attempts: 1, sentAtUtc: '2026-12-09T09:01:00Z', nextTryAtUtc: tomorrow.toISOString() })
    ];
    await page.route(/\/api\/v1\/messages(\?.*)?$/, (route) => route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ result: { items, total: items.length, page: 1, pageSize: 25 }, message: null, code: null, errors: null, successful: true })
    }));
    await page.goto('/app/messages');
    await expect(page.getByTestId('msg-table')).toBeVisible();
    const noteOf = (subject: string) => page.getByTestId(`msg-row-${subject}`).getByTestId('msg-tries-note');

    await expect(noteOf('Tomorrow')).toContainText(`Will try again at ${expectedWhen(tomorrow)}, and a little later each time after that.`);
    expect(expectedWhen(tomorrow), 'a time on another day carries the day').toMatch(/^\d{1,2} [A-Z][a-z]{2}, \d{2}:\d{2}$/);
    await expect(noteOf('Overdue')).toContainText('It is due to be tried again any moment now');
    await expect(noteOf('Overdue')).not.toContainText('Will try again at');
    await expect(noteOf('Garbled'), 'a time that cannot be read promises none').toContainText('It is tried again by itself, a little later each time.');
    await expect(noteOf('Garbled')).not.toContainText('Will try again');
    await expect(noteOf('Sent with a time'), 'a sent e-mail has no note, whatever time it carries').toHaveCount(0);
  });
});
