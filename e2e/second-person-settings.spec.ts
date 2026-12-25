import { Page, expect, test } from '@playwright/test';
import { readSettings } from './controls-helpers';
import { registerViaUi } from './helpers';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * W12, backend B7 and B8, the settings the website now shows. On Operations: the second-person limit (empty = nobody is asked; 0 = every booking; a number with at most two decimals), whether the guests' table menu says
 * "Out of stock" or "Running low", how long the words of sent messages are kept (0 for ever, else 30 to 3650 days), and the phones' screen-capture switch. Each goes to the server only when the person changed it (left
 * out means kept). On a station: the minutes an order may stay untaken before the supervisors are told (0 to 240; 0 off; 10 as every station starts). On the Daily Summary set-up: send it one hour after the last shift
 * closes. Everything is against the real server.
 */

/** The bodies of the requests the page sends with this method to a path containing `tail`, oldest first. */
function recordBodies(page: Page, method: string, tail: string): Record<string, unknown>[] {
  const bodies: Record<string, unknown>[] = [];
  page.on('request', (r) => { if (r.method() === method && r.url().includes(tail)) bodies.push(r.postDataJSON() as Record<string, unknown>); });
  return bodies;
}

test.describe('Operations settings that came with the second-person batch', () => {
  test('the second-person limit: empty means nobody, text that is not a number is refused, a number is kept, 0 is a limit, it can be taken away, and only what changed is sent', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    expect((await readSettings(page))['secondPersonLimit']).toBeNull();
    const puts = recordBodies(page, 'PUT', '/api/v1/settings/operations');

    await page.goto('/app/settings/operations');
    await expect(page.getByTestId('second-person-section')).toBeVisible();
    await expect(page.getByTestId('second-person-limit')).toHaveValue('');
    await expect(page.getByTestId('second-person-limit-now')).toHaveText('Now: nobody is asked.');
    await expect(page.getByTestId('second-person-limit-clear')).toHaveCount(0);
    await expect(page.getByTestId('second-person-limit-help')).toContainText('0 holds every booking');

    // Text that is not a number is said so where it is typed; Save stays off.
    for (const bad of ['abc', '250.505', '100000001']) {
      await page.getByTestId('second-person-limit').fill(bad);
      await expect(page.getByTestId('second-person-limit-error')).toBeVisible();
      await expect(page.getByTestId('settings-save')).toBeDisabled();
    }

    // A number is saved and shown as it now stands. Only the limit was sent: nothing else of the new four.
    await page.getByTestId('second-person-limit').fill('250.50');
    await expect(page.getByTestId('second-person-limit-error')).toHaveCount(0);
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    await expect(page.getByTestId('second-person-limit-now')).toContainText('more than 250.5');
    expect((await readSettings(page))['secondPersonLimit']).toBe(250.5);
    expect(puts).toHaveLength(1);
    expect(puts[0]['secondPersonLimit']).toBe(250.5);
    for (const key of ['clearSecondPersonLimit', 'showStockOnTableMenu', 'messageBodyRetentionDays', 'blockScreenCapture']) expect(Object.keys(puts[0]), `${key} was not touched`).not.toContain(key);

    // Changing another setting does not send the limit at all (left out means kept).
    await page.getByTestId('table-stock-marks').check();
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    expect(puts).toHaveLength(2);
    expect(puts[1]['showStockOnTableMenu']).toBe(true);
    for (const key of ['secondPersonLimit', 'clearSecondPersonLimit', 'messageBodyRetentionDays', 'blockScreenCapture']) expect(Object.keys(puts[1]), `${key} was not touched`).not.toContain(key);
    expect((await readSettings(page))['secondPersonLimit'], 'kept as it was').toBe(250.5);
    expect((await readSettings(page))['showStockOnTableMenu']).toBe(true);

    // Emptying the box asks for the limit to be taken away: the screen says so first, and the request is a request of its own.
    await page.getByTestId('second-person-limit-clear').click();
    await expect(page.getByTestId('second-person-limit')).toHaveValue('');
    await expect(page.getByTestId('second-person-limit-pending')).toHaveText('The limit will be taken away when you save.');
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    expect(puts[2]['clearSecondPersonLimit']).toBe(true);
    expect(Object.keys(puts[2])).not.toContain('secondPersonLimit');
    await expect(page.getByTestId('second-person-limit-now')).toHaveText('Now: nobody is asked.');
    expect((await readSettings(page))['secondPersonLimit']).toBeNull();

    // 0 is a limit (every booking waits), not "none".
    await page.getByTestId('second-person-limit').fill('0');
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    expect((await readSettings(page))['secondPersonLimit']).toBe(0);
    await expect(page.getByTestId('second-person-limit-now')).toContainText('more than 0');
    await page.reload();
    await expect(page.getByTestId('second-person-limit')).toHaveValue('0');

    // Every change of it is on the Activity log in plain words.
    await page.goto('/app/staff');
    await page.getByRole('tab', { name: 'Activity log' }).click();
    await page.getByTestId('audit-filter').selectOption('settings.');
    await expect(page.getByTestId('audit-table')).toContainText('settings.second_person_limit.changed');
    await expect(page.getByTestId('audit-table').getByTestId('audit-words').filter({ hasText: 'The second-person limit was changed' }).first()).toBeVisible();
    await expect(page.getByTestId('audit-table')).toContainText('settings.table_menu_stock.changed');
    await expect(page.getByTestId('audit-table').getByTestId('audit-words').filter({ hasText: 'Showing stock on the table menu was switched on or off' }).first()).toBeVisible();
  });

  test('the days a sent message is kept start at 90, 0 keeps them, 30 to 3650 are taken, anything else is refused where it is typed; the screen-capture switch is off until switched on; each is sent only when changed', async ({ page }) => {
    test.setTimeout(300_000);
    await ownerInApp(page);
    const was = await readSettings(page);
    expect(was['messageBodyRetentionDays']).toBe(90);
    expect(was['blockScreenCapture']).toBe(false);
    expect(was['showStockOnTableMenu']).toBe(false);
    const puts = recordBodies(page, 'PUT', '/api/v1/settings/operations');

    await page.goto('/app/settings/operations');
    await expect(page.getByTestId('message-retention-days')).toHaveValue('90');
    await expect(page.getByTestId('message-retention-help')).toContainText('0 keeps them for ever');
    await expect(page.getByTestId('block-screen-capture')).not.toBeChecked();
    await expect(page.getByTestId('block-screen-capture-help')).toContainText('does not apply to this website');
    await expect(page.getByTestId('table-stock-marks')).not.toBeChecked();

    for (const bad of ['10', '29', '3651', '45.5']) {
      await page.getByTestId('message-retention-days').fill(bad);
      await expect(page.getByTestId('message-retention-error'), bad).toBeVisible();
      await expect(page.getByTestId('settings-save')).toBeDisabled();
    }
    await page.getByTestId('message-retention-days').fill('365');
    await page.getByTestId('block-screen-capture').check();
    await expect(page.getByTestId('message-retention-error')).toHaveCount(0);
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    expect(puts).toHaveLength(1);
    expect(puts[0]['messageBodyRetentionDays']).toBe(365);
    expect(puts[0]['blockScreenCapture']).toBe(true);
    for (const key of ['secondPersonLimit', 'clearSecondPersonLimit', 'showStockOnTableMenu']) expect(Object.keys(puts[0]), `${key} was not touched`).not.toContain(key);
    const now = await readSettings(page);
    expect(now['messageBodyRetentionDays']).toBe(365);
    expect(now['blockScreenCapture']).toBe(true);

    // 0 keeps them for ever; the box shows it after the page is read again.
    await page.getByTestId('message-retention-days').fill('0');
    await expect(page.getByTestId('message-retention-error')).toHaveCount(0);
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    expect(puts[1]['messageBodyRetentionDays']).toBe(0);
    expect(Object.keys(puts[1])).not.toContain('blockScreenCapture');
    await page.reload();
    await expect(page.getByTestId('message-retention-days')).toHaveValue('0');
    await expect(page.getByTestId('block-screen-capture')).toBeChecked();

    // The server says the same about a figure out of range.
    const bad = await api(page, 'PUT', '/api/v1/settings/operations', { ...(await (async () => { const { defaultTaxRateId, defaultTax, ...rest } = await readSettings(page); void defaultTaxRateId; void defaultTax; return rest; })()), messageBodyRetentionDays: 10 });
    expect(bad.status).toBe(400);

    await page.goto('/app/staff');
    await page.getByRole('tab', { name: 'Activity log' }).click();
    await page.getByTestId('audit-filter').selectOption('settings.');
    await expect(page.getByTestId('audit-table').getByTestId('audit-words').filter({ hasText: 'How long the words of sent messages are kept was changed' }).first()).toBeVisible();
    await expect(page.getByTestId('audit-table').getByTestId('audit-words').filter({ hasText: 'Blocking screenshots and screen recording on phones was switched on or off' }).first()).toBeVisible();
  });
});

test.describe('The untaken-order notice of a station and the daily summary after the last shift', () => {
  test('a station starts at 10 minutes, the notice can be set from 0 (off) to 240 and nothing else; the daily summary can wait for the last shift to close', async ({ page }) => {
    test.setTimeout(300_000);
    await registerViaUi(page, { type: 'Nightclub', barManMethod: true });
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await expect(page).toHaveURL(/\/app\/staff$/);
    const stationPuts = recordBodies(page, 'PUT', '/api/v1/stations');

    await page.goto('/app/settings/stations');
    await expect(page.getByTestId('station-waiting-Bar')).toHaveText('10 min');
    await page.getByTestId('station-edit-Bar').click();
    await expect(page.getByTestId('station-waiting')).toHaveValue('10');
    await expect(page.getByTestId('station-waiting-help')).toContainText('0 switches the notice off');
    await page.getByTestId('station-waiting').fill('241');
    await page.getByTestId('station-save').click();
    await expect(page.getByTestId('station-waiting-error')).toBeVisible();
    await expect(page.getByTestId('station-waiting-Bar'), 'nothing was saved').toHaveText('10 min');
    await page.getByTestId('station-waiting').fill('0');
    await page.getByTestId('station-save').click();
    await expect(page.getByTestId('station-waiting-Bar')).toHaveText('Off');
    await page.getByTestId('station-edit-Bar').click();
    await page.getByTestId('station-waiting').fill('25');
    await page.getByTestId('station-save').click();
    await expect(page.getByTestId('station-waiting-Bar')).toHaveText('25 min');
    expect(stationPuts.at(-1)!['waitingNoticeMinutes']).toBe(25);
    const read = (await api(page, 'GET', '/api/v1/stations')).body.result as { name: string; waitingNoticeMinutes: number }[];
    expect(read.find((s) => s.name === 'Bar')!.waitingNoticeMinutes).toBe(25);
    // A station added now starts at 10.
    await page.getByTestId('station-new').click();
    await expect(page.getByTestId('station-waiting')).toHaveValue('10');
    await page.getByTestId('station-name').fill('Grill');
    await page.getByTestId('station-save').click();
    await expect(page.getByTestId('station-waiting-Grill')).toHaveText('10 min');

    // The daily summary: off until it is switched on; the time stays the latest time; it is sent only when it changed.
    const summaryPuts = recordBodies(page, 'PUT', '/api/v1/daily-summary-setup');
    await page.goto('/app/settings/daily-summary');
    await expect(page.getByTestId('dss-title')).toHaveText('Daily Summary set-up');
    await expect(page.getByTestId('dss-after-close')).not.toBeChecked();
    await expect(page.getByTestId('dss-after-close-help')).toContainText('The time above stays the latest time');
    await page.getByTestId('dss-time').fill('07:30');
    await page.getByTestId('dss-save').click();
    await expect(page.getByTestId('dss-note')).toHaveText('Saved.');
    expect(summaryPuts).toHaveLength(1);
    expect(Object.keys(summaryPuts[0]), 'left alone, so not sent').not.toContain('sendAfterLastShiftClose');
    await page.getByTestId('dss-after-close').check();
    await page.getByTestId('dss-save').click();
    await expect(page.getByTestId('dss-note')).toHaveText('Saved.');
    expect(summaryPuts[1]['sendAfterLastShiftClose']).toBe(true);
    await page.reload();
    await expect(page.getByTestId('dss-after-close')).toBeChecked();
    await expect(page.getByTestId('dss-time')).toHaveValue('07:30');
    const stored = await api(page, 'GET', '/api/v1/daily-summary-setup');
    expect(stored.body.result.sendAfterLastShiftClose).toBe(true);
  });
});
