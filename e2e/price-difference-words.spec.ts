import { expect, test } from '@playwright/test';
import type { ReportRow } from '../src/app/core/models/nav-ops.model';
import { clearingWords, confirmLabel, factsOf, kindOf, mayClear, reasonProblem } from '../src/app/features/pos-billing/price-difference-words';

/**
 * What the Offline Price Differences screen says before a manager clears an item, as pure functions (no browser): which kind a row is, the facts it carries, what clearing does in words (so
 * nothing is promised that the server does not do), who is offered which button, and the reason's minimum. The screen itself is walked on the real stack by `price-differences.spec.ts`.
 */

const money = (n: number): string => n.toFixed(2);
const row = (over: Record<string, string | number | boolean | null> = {}): ReportRow => ({
  id: '0d3f6a52-9a3c-4b60-8d5e-0a1b2c3d4e5f', bill: 12, branch: 'Main branch', takenBy: 'Ada Obi', kind: 'Owed back to the customer', tillTotal: 1040, serverTotal: 1000, taken: 1040, difference: 40, status: 'Open', ...over
});

test.describe('Offline Price Differences: the words and the rights', () => {
  test('a kind is read from the server\'s wording, and a wording this page does not know is unknown (nothing is then claimed about what clearing does)', () => {
    expect(kindOf('Owed back to the customer')).toBe('excess');
    expect(kindOf('  owed back to the customer ')).toBe('excess');
    expect(kindOf('Short: still to collect')).toBe('shortfall');
    expect(kindOf('Something new the server says')).toBe('unknown');
    for (const odd of [null, undefined, '', 7, true]) expect(kindOf(odd)).toBe('unknown');
    expect(clearingWords('unknown', 12, money, null)).toBe('Clearing records that the difference of 12.00 was dealt with. Say what was done.');
    expect(confirmLabel('unknown')).toBe('Clear it');
  });

  test('the facts of a row, with a till total that may be missing; a row without an id or without its figures cannot be cleared', () => {
    expect(factsOf(row())).toEqual({ id: '0d3f6a52-9a3c-4b60-8d5e-0a1b2c3d4e5f', bill: 12, branch: 'Main branch', takenBy: 'Ada Obi', kind: 'excess', tillTotal: 1040, serverTotal: 1000, taken: 1040, difference: 40 });
    expect(factsOf(row({ tillTotal: null }))!.tillTotal).toBeNull();                       // an older till did not say what it charged
    expect(factsOf(row({ kind: 'Short: still to collect', difference: 50 }))).toMatchObject({ kind: 'shortfall', difference: 50 });
    expect(factsOf(row({ id: null }))).toBeNull();
    expect(factsOf(row({ id: 5 }))).toBeNull();
    for (const key of ['bill', 'serverTotal', 'taken', 'difference']) expect(factsOf(row({ [key]: null })), key).toBeNull();
    expect(factsOf(row({ difference: 'forty' }))).toBeNull();
    expect(factsOf(row({ difference: Number.NaN }))).toBeNull();
  });

  test('what clearing does is said in words that the server\'s rule makes true: an excess is paid back out of the clearer\'s open shift (or counted in no drawer), a shortfall is forgiven', () => {
    const open = { known: true, open: true, branchName: 'Main branch' };
    const excess = clearingWords('excess', 40, money, open);
    expect(excess).toContain('The customer paid 40.00 more than the bill comes to');
    expect(excess).toContain('Clearing records that 40.00 was paid back to the customer in cash.');
    expect(excess).toContain('The cash comes out of your open shift at Main branch: that shift will expect 40.00 less in the drawer.');
    expect(clearingWords('excess', 40, money, { known: true, open: false, branchName: null })).toContain('You have no shift open, so the cash will be counted in no drawer.');
    expect(clearingWords('excess', 40, money, { known: false, open: false, branchName: null })).toContain('could not be checked here');
    expect(clearingWords('excess', 40, money, { known: false, open: false, branchName: null })).not.toContain('Main branch');
    expect(clearingWords('excess', 40, money, null)).not.toContain('shift');                 // while the shift is still being read the sentence says nothing about it
    const short = clearingWords('shortfall', 50, money, open);
    expect(short).toContain('50.00 is still to collect on this bill. Clearing forgives it: the bill counts as paid and 50.00 is booked as a discount given.');
    expect(short).toContain('Forgiving a shortfall is for the owner or a general manager, and never for the person who took the payment');
    expect(short).toContain('If the customer pays it later, the item clears by itself instead.');
    expect(short).not.toContain('open shift');                                               // a forgiven shortfall moves no cash
    expect(confirmLabel('excess')).toBe('Record as paid back');
    expect(confirmLabel('shortfall')).toBe('Forgive the shortfall');
  });

  test('who is offered which button: an excess to anyone who may approve voids, a shortfall only to the owner and a general manager (who also hold the refund right), nothing to anyone else', () => {
    const supervisor = { approveVoids: true, forgive: false };
    const general = { approveVoids: true, forgive: true };
    const nobody = { approveVoids: false, forgive: false };
    expect(mayClear('excess', supervisor)).toBe(true);
    expect(mayClear('shortfall', supervisor)).toBe(false);
    expect(mayClear('shortfall', general)).toBe(true);
    expect(mayClear('excess', general)).toBe(true);
    expect(mayClear('unknown', supervisor)).toBe(true);                                       // a kind this page does not know: the server decides
    for (const kind of ['excess', 'shortfall', 'unknown'] as const) expect(mayClear(kind, nobody), kind).toBe(false);
    expect(mayClear('shortfall', { approveVoids: false, forgive: true })).toBe(false);        // the refund right alone does not open the screen
  });

  test('a reason needs three letters, counted without the spaces around them', () => {
    expect(reasonProblem('')).toBe('Say why, in at least 3 letters.');
    expect(reasonProblem('ab')).toBe('Say why, in at least 3 letters.');
    expect(reasonProblem('   ab   ')).toBe('Say why, in at least 3 letters.');
    expect(reasonProblem('abc')).toBeNull();
    expect(reasonProblem('  abc ')).toBeNull();
  });
});
