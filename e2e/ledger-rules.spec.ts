import { expect, test } from '@playwright/test';
import { addDays, centsOf, dayProblem, entryDays, formatCents, isDay, journalTotals, parseAmount, toNumber } from '../src/app/features/ledger/ledger-rules';

/**
 * The small rules the ledger screens read an amount, a day and a journal's balance with (`features/ledger/ledger-rules.ts`). Pure: no browser, no server. The SERVER holds every real rule; these
 * only let the form say what is wrong before the button is pressed and show the running figures while a person types, and they must agree with the server's reading of an amount: what is typed
 * is what is posted (a third decimal is refused, never rounded) and money is whole cents, never floating point.
 */

test.describe('Reading an amount', () => {
  test('digits with at most two decimals, thousands separated by commas, whole cents', () => {
    for (const [text, cents] of [['0', 0], ['1', 100], ['1500', 150_000], ['1500.5', 150_050], ['1500.50', 150_050], ['0.01', 1], ['0.1', 10], ['.5', undefined], ['1,500', 150_000], ['2,400,000.25', 240_000_025], ['  12 ', 1200], ['10000000000000', 1_000_000_000_000_000]] as const) {
      const a = parseAmount(text);
      if (cents === undefined) expect(a.kind, text).toBe('bad');
      else expect(a, text).toEqual({ kind: 'ok', cents });
    }
  });

  test('nothing typed is empty; a third decimal, a minus, letters, a stray comma and a number too large are refused with a plain sentence', () => {
    expect(parseAmount('')).toEqual({ kind: 'empty' });
    expect(parseAmount('   ')).toEqual({ kind: 'empty' });
    expect(parseAmount(null)).toEqual({ kind: 'empty' });
    expect(parseAmount('1.234')).toEqual({ kind: 'bad', why: 'Use no more than two decimal places.' });
    expect(parseAmount('1500.505')).toEqual({ kind: 'bad', why: 'Use no more than two decimal places.' });
    expect(parseAmount('-5')).toEqual({ kind: 'bad', why: 'An amount cannot be negative.' });
    for (const text of ['abc', '1e5', '1,5', '12,34,567', '1..2', '1.', '1 000', '$5', '5%']) expect(parseAmount(text), text).toMatchObject({ kind: 'bad', why: 'Type an amount as a number, like 1500 or 1500.50.' });
    expect(parseAmount('10000000000001')).toEqual({ kind: 'bad', why: 'That amount is too large.' });
  });

  test('a figure is written back the way the screens write it, and whole cents are exact where floating point is not', () => {
    expect(formatCents(0)).toBe('0.00');
    expect(formatCents(5)).toBe('0.05');
    expect(formatCents(150_000)).toBe('1,500.00');
    expect(formatCents(255_000_000)).toBe('2,550,000.00');
    expect(formatCents(-1_050)).toBe('-10.50');
    expect(toNumber(150_050)).toBe(1500.5);
    expect(centsOf(1500.5)).toBe(150_050);
    // 0.1 + 0.2 is 0.30000000000000004 in floating point; whole cents say 30.
    const a = parseAmount('0.1');
    const b = parseAmount('0.2');
    expect(a.kind === 'ok' && b.kind === 'ok' ? a.cents + b.cents : -1).toBe(30);
  });
});

test.describe('Company days', () => {
  test('a day is yyyy-MM-dd; adding days is calendar arithmetic across month ends, years and leap days', () => {
    expect(isDay('2026-11-26')).toBe(true);
    for (const bad of ['', null, undefined, '26/11/2026', '2026-13-01', '2026-02-30', '2026-1-1', 'today']) expect(isDay(bad as string | null | undefined), String(bad)).toBe(false);
    expect(addDays('2026-11-26', 1)).toBe('2026-11-27');
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-11-26', 0)).toBe('2026-11-26');
    // A clock change cannot move a date that has no clock in it.
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
    expect(addDays('2026-10-24', 1)).toBe('2026-10-25');
  });

  test('an entry may be dated after the day the books are closed through and not after today, which is the day after the server\'s "yesterday"', () => {
    expect(entryDays('2026-11-25', null)).toEqual({ today: '2026-11-26', min: null });
    expect(entryDays('2026-11-25', '2026-10-31')).toEqual({ today: '2026-11-26', min: '2026-11-01' });
    expect(entryDays(null, null)).toEqual({ today: null, min: null });
    const limits = entryDays('2026-11-25', '2026-10-31');
    expect(dayProblem('2026-11-01', limits, '2026-10-31')).toBeNull();
    expect(dayProblem('2026-11-26', limits, '2026-10-31')).toBeNull();
    expect(dayProblem('2026-10-31', limits, '2026-10-31')).toBe('The books are locked up to 2026-10-31. Choose a later date.');
    expect(dayProblem('2026-09-01', limits, '2026-10-31')).toBe('The books are locked up to 2026-10-31. Choose a later date.');
    expect(dayProblem('2026-11-27', limits, '2026-10-31')).toBe('The date cannot be in the future.');
    expect(dayProblem('', limits, '2026-10-31')).toBe('Choose the day the entry is dated.');
    expect(dayProblem('2026-11-26', entryDays('2026-11-25', null), null)).toBeNull();
  });
});

test.describe('The journal\'s debits, credits and difference', () => {
  const line = (debit: string, credit: string) => ({ debit, credit });

  test('a balanced entry says so, an unbalanced one says by how much, in whole cents', () => {
    expect(journalTotals([line('1000', ''), line('', '1000')])).toEqual({ debit: 100_000, credit: 100_000, difference: 0, balanced: true });
    expect(journalTotals([line('1000', ''), line('', '900')])).toEqual({ debit: 100_000, credit: 90_000, difference: 10_000, balanced: false });
    expect(journalTotals([line('', '1000'), line('500', ''), line('500', '')])).toMatchObject({ difference: 0, balanced: true });
    expect(journalTotals([line('0.1', ''), line('0.2', ''), line('', '0.30')])).toMatchObject({ debit: 30, credit: 30, balanced: true });   // not 0.30000000000000004
    expect(journalTotals([line('1,500.50', ''), line('', '1500.5')])).toMatchObject({ balanced: true });
  });

  test('an empty or half-typed entry is never "in balance", and a line that is not an amount counts as nothing', () => {
    expect(journalTotals([line('', ''), line('', '')])).toEqual({ debit: 0, credit: 0, difference: 0, balanced: false });
    expect(journalTotals([line('abc', ''), line('', '12')])).toMatchObject({ debit: 0, credit: 1200, balanced: false });
    expect(journalTotals([line('1.234', ''), line('', '1.23')])).toMatchObject({ debit: 0, credit: 123, balanced: false });
    expect(journalTotals([])).toMatchObject({ balanced: false });
  });
});
