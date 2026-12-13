import { expect, test } from '@playwright/test';
import { parseLimit } from '../src/app/core/cash-out-limit';
import { putSettings, readSettings } from './controls-helpers';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * The cash-out limit on the settings screen (FND-127 item 3, backend batch B3b, the website's half): empty means no limit, as every company starts; a number is kept to two decimals (0 to 100,000,000);
 * text that is not a number is refused where it is typed and is never read as "no limit"; "Take the limit away" is a request of its own (a number or nothing alone only sets or keeps it); and a save from
 * a screen that does not know the setting leaves it as it is. Every change is on the Activity log.
 */
test.describe('What a typed cash-out limit means (no browser)', () => {
  test('empty is no limit, a number with at most two decimals is a limit, and anything else is refused with a sentence', () => {
    expect(parseLimit('')).toEqual({ kind: 'none' });
    expect(parseLimit('   ')).toEqual({ kind: 'none' });
    expect(parseLimit('0')).toEqual({ kind: 'ok', value: 0 });
    expect(parseLimit('2500')).toEqual({ kind: 'ok', value: 2500 });
    expect(parseLimit(' 2500.5 ')).toEqual({ kind: 'ok', value: 2500.5 });
    expect(parseLimit('2500.50')).toEqual({ kind: 'ok', value: 2500.5 });
    expect(parseLimit('100000000')).toEqual({ kind: 'ok', value: 100_000_000 });
    for (const bad of ['abc', '2,500', '-5', '1e3', '2500.505', '.5', '5.', '1 000', '100000000.01', '100000001']) {
      const answer = parseLimit(bad);
      expect(answer.kind, bad).toBe('bad');
    }
  });
});

test.describe('The cash-out limit setting', () => {
  test('it starts empty; text that is not a number is refused and nothing is saved; a number is kept; it can be taken away; and a save that leaves it out keeps it', async ({ page }) => {
    test.setTimeout(240_000);
    await ownerInApp(page);
    expect((await readSettings(page))['cashOutSupervisorLimit']).toBeNull();

    await page.goto('/app/settings/operations');
    await expect(page.getByTestId('cashout-limit')).toHaveValue('');
    await expect(page.getByTestId('cashout-limit-now')).toHaveText('Now: no limit.');
    await expect(page.getByTestId('cashout-limit-clear')).toHaveCount(0);

    // Text that is not a number is said so where it is typed, and Save stays off: it is never saved as "no limit".
    for (const bad of ['abc', '2500.505', '100000001']) {
      await page.getByTestId('cashout-limit').fill(bad);
      await expect(page.getByTestId('cashout-limit-error')).toBeVisible();
      await expect(page.getByTestId('settings-save')).toBeDisabled();
    }
    await page.getByTestId('cashout-limit').fill('2500.505');
    await expect(page.getByTestId('cashout-limit-error')).toContainText('at most two decimals');

    // A number is saved, shown as it now stands, and still there after the page is read again.
    await page.getByTestId('cashout-limit').fill('2500.50');
    await expect(page.getByTestId('cashout-limit-error')).toHaveCount(0);
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    await expect(page.getByTestId('cashout-limit-now')).toContainText('more than 2500.5');
    expect((await readSettings(page))['cashOutSupervisorLimit']).toBe(2500.5);
    await page.reload();
    await expect(page.getByTestId('cashout-limit')).toHaveValue('2500.5');

    // Emptying the box on its own asks nothing until it is saved, and then takes the limit away: the screen says so first.
    await page.getByTestId('cashout-limit-clear').click();
    await expect(page.getByTestId('cashout-limit')).toHaveValue('');
    await expect(page.getByTestId('cashout-limit-pending')).toHaveText('The limit will be taken away when you save.');
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    await expect(page.getByTestId('cashout-limit-now')).toHaveText('Now: no limit.');
    expect((await readSettings(page))['cashOutSupervisorLimit']).toBeNull();

    // 0 is a limit (every cash out asks), not "none".
    await page.getByTestId('cashout-limit').fill('0');
    await page.getByTestId('settings-save').click();
    await expect(page.getByTestId('settings-msg')).toHaveText('Saved.');
    expect((await readSettings(page))['cashOutSupervisorLimit']).toBe(0);
    await expect(page.getByTestId('cashout-limit-now')).toContainText('more than 0');

    // A save that leaves the limit out, or says nothing about it, keeps it; both a limit and a request to take it away is refused; asking to take it away does.
    expect((await putSettings(page, { discountApprovalPercent: 5 }, ['cashOutSupervisorLimit'])).status).toBe(200);
    expect((await readSettings(page))['cashOutSupervisorLimit']).toBe(0);
    expect((await putSettings(page, { cashOutSupervisorLimit: null })).status).toBe(200);
    expect((await readSettings(page))['cashOutSupervisorLimit']).toBe(0);
    const both = await putSettings(page, { cashOutSupervisorLimit: 10, clearCashOutSupervisorLimit: true });
    expect(both.status).toBe(400);
    expect(JSON.stringify(both.body)).toContain('Give a cash-out limit or ask to take it away, not both.');
    expect((await readSettings(page))['cashOutSupervisorLimit']).toBe(0);
    expect((await putSettings(page, { clearCashOutSupervisorLimit: true }, ['cashOutSupervisorLimit'])).status).toBe(200);
    expect((await readSettings(page))['cashOutSupervisorLimit']).toBeNull();
    const tooBig = await api(page, 'PUT', '/api/v1/settings/operations', { ...(await readSettings(page)), defaultTaxRateId: undefined, defaultTax: undefined, cashOutSupervisorLimit: 100_000_001 });
    expect(tooBig.status).toBe(400);

    // Every change of it is on the Activity log, in plain words.
    await page.goto('/app/staff');
    await page.getByRole('tab', { name: 'Activity log' }).click();
    await page.getByTestId('audit-filter').selectOption('settings.');
    await expect(page.getByTestId('audit-table')).toContainText('settings.cash_out_limit.changed');
    await expect(page.getByTestId('audit-table').getByTestId('audit-words').first()).toHaveText('The cash-out limit was changed');
  });
});
