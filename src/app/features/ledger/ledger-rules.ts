/**
 * The small pure rules the ledger screens share (no Angular, so a spec can run them without a browser): reading an amount typed by a person, dates as
 * company days, and the "debits / credits / difference" helper of the journal. The SERVER holds every real rule (`LedgerEntryRules`); these only let the
 * screen say what is wrong before the person presses the button, and show the running figures while they type. Nothing here uses floating point for money:
 * an amount is read from its text into whole cents, and sums are of whole cents.
 */

/** What reading an amount found: nothing typed, a figure (in whole cents), or text that is not an amount. */
export type Amount = { readonly kind: 'empty' } | { readonly kind: 'ok'; readonly cents: number } | { readonly kind: 'bad'; readonly why: string };

const PLAIN = /^\d+(\.\d{1,2})?$/;
const WITH_COMMAS = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/;
/** The largest amount the server accepts in one place (`LedgerEntryRules.MaxAmount`): 10 trillion. */
const MAX_CENTS = 10_000_000_000_000 * 100;

/**
 * Reads what the person typed. Digits with an optional point and at most two decimals; thousands may be separated by commas (1,500.00). More than two decimals is refused,
 * not rounded (the server does the same: what is typed is what is posted). Zero is a figure; whether it is allowed is the form's rule.
 */
export function parseAmount(text: string | null | undefined): Amount {
  const t = (text ?? '').trim();
  if (t === '') return { kind: 'empty' };
  if (/^-/.test(t)) return { kind: 'bad', why: 'An amount cannot be negative.' };
  const plain = WITH_COMMAS.test(t) ? t.replace(/,/g, '') : t;
  if (!PLAIN.test(plain)) return { kind: 'bad', why: /\.\d{3,}/.test(plain) ? 'Use no more than two decimal places.' : 'Type an amount as a number, like 1500 or 1500.50.' };
  const [whole, fraction = ''] = plain.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) return { kind: 'bad', why: 'That amount is too large.' };
  return { kind: 'ok', cents };
}

/** Whole cents as the number the server reads (two decimals at most, exact: a figure of whole cents divided by 100 prints as the same decimal). */
export const toNumber = (cents: number): number => cents / 100;

/** Whole cents written with two decimals and thousands separated, the way the screens write a figure: 150000 -> "1,500.00". */
export function formatCents(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${whole}.${String(abs % 100).padStart(2, '0')}`;
}

/** The cents of a figure the server sent (it never has more than two decimals). */
export const centsOf = (value: number): number => Math.round(value * 100);

// ---- Company days ----------------------------------------------------------------------------------------------------------------------------

/** A company day, `yyyy-MM-dd`. */
export type Day = string;

/** A real calendar day: 2026-02-30 is not one (a browser may read it as 2 March, so the date is written back and compared). */
export function isDay(s: string | null | undefined): s is Day {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** The day `n` days after `day` (negative: before). Calendar arithmetic on the date alone, so no time zone and no clock change can move it. */
export function addDays(day: Day, n: number): Day {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * What the form may date an entry: after the day the books are closed through, up to today. Today is the day after `latestAllowed` (yesterday on the company's calendar,
 * which the server gives with the lock), so the browser's own clock and time zone are never used.
 */
export function entryDays(latestAllowed: Day | null, lockedThrough: Day | null): { readonly today: Day | null; readonly min: Day | null } {
  const today = latestAllowed ? addDays(latestAllowed, 1) : null;
  return { today, min: lockedThrough ? addDays(lockedThrough, 1) : null };
}

/** A plain-words check of a typed date against those limits, or null when it is fine. The server checks again and its sentence is the one shown when it refuses. */
export function dayProblem(day: string, limits: { today: Day | null; min: Day | null }, lockedThrough: Day | null): string | null {
  if (!isDay(day)) return 'Choose the day the entry is dated.';
  if (limits.today && day > limits.today) return 'The date cannot be in the future.';
  if (limits.min && day < limits.min) return `The books are locked up to ${lockedThrough}. Choose a later date.`;
  return null;
}

// ---- The journal's balanced-lines helper -----------------------------------------------------------------------------------------------------

export interface JournalTotals { readonly debit: number; readonly credit: number; readonly difference: number; readonly balanced: boolean }

/** Debits, credits and what separates them, in whole cents. A line that is not an amount yet counts as nothing. */
export function journalTotals(lines: readonly { readonly debit: string; readonly credit: string }[]): JournalTotals {
  let debit = 0;
  let credit = 0;
  for (const l of lines) {
    const d = parseAmount(l.debit);
    const c = parseAmount(l.credit);
    if (d.kind === 'ok') debit += d.cents;
    if (c.kind === 'ok') credit += c.cents;
  }
  return { debit, credit, difference: debit - credit, balanced: debit === credit && debit > 0 };
}
