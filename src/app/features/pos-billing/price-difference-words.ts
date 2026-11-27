import { ReportRow } from '../../core/models/nav-ops.model';

/**
 * What the Offline Price Differences screen says about one item before a manager clears it. Pure (no Angular), so a spec can run it: the words are the contract with the server's
 * rule (backend `PriceDifferenceService`): an EXCESS is recorded as paid back, in cash, out of the clearing person's open shift; a SHORTFALL is forgiven, the bill is then paid and what was
 * forgiven is booked as a discount given.
 */

export type DifferenceKind = 'excess' | 'shortfall' | 'unknown';

/** The server names a kind in words ("Owed back to the customer", "Short: still to collect"); a wording this page does not know is `unknown`, and then nothing is claimed about what clearing does. */
export function kindOf(kindText: unknown): DifferenceKind {
  const text = typeof kindText === 'string' ? kindText.trim().toLowerCase() : '';
  if (text.startsWith('owed back')) return 'excess';
  if (text.startsWith('short')) return 'shortfall';
  return 'unknown';
}

/** One open item as the report row gives it. */
export interface DifferenceFacts {
  readonly id: string;
  readonly bill: number;
  readonly branch: string;
  readonly takenBy: string;
  readonly kind: DifferenceKind;
  /** What the till said the bill was; null when the till did not say (an older till). */
  readonly tillTotal: number | null;
  readonly serverTotal: number;
  readonly taken: number;
  readonly difference: number;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** The facts of a row, or null when the row is not one this page can clear (it has no id or no figures). */
export function factsOf(row: ReportRow): DifferenceFacts | null {
  const id = typeof row['id'] === 'string' ? row['id'] : null;
  const bill = num(row['bill']);
  const serverTotal = num(row['serverTotal']);
  const taken = num(row['taken']);
  const difference = num(row['difference']);
  if (!id || bill === null || serverTotal === null || taken === null || difference === null) return null;
  return { id, bill, branch: String(row['branch'] ?? ''), takenBy: String(row['takenBy'] ?? ''), kind: kindOf(row['kind']), tillTotal: num(row['tillTotal']), serverTotal, taken, difference };
}

/** The person's own open shift, as far as the sentence needs it. `known` is false when it could not be read (no right to see shifts, or no connection): the sentence then says so instead of guessing. */
export interface ClearerShift { readonly known: boolean; readonly open: boolean; readonly branchName: string | null }

/**
 * What pressing the button does, in words. `money` writes an amount in the company's currency. Nothing is promised that the server does not do: an excess leaves the clearing person's own open
 * shift (and, with no shift open, is counted in no drawer: the server does not refuse that), a shortfall is forgiven and the bill is paid. Who may forgive is the server's rule and its refusal
 * is shown as it comes.
 */
export function clearingWords(kind: DifferenceKind, difference: number, money: (amount: number) => string, shift: ClearerShift | null): string {
  const amount = money(difference);
  if (kind === 'excess') {
    const drawer = shift === null ? ''
      : !shift.known ? ' Whether the cash comes out of a drawer could not be checked here: ZestPoint takes it from your open shift if you have one, and counts it in no drawer if you have none.'
      : shift.open ? ` The cash comes out of your open shift${shift.branchName ? ` at ${shift.branchName}` : ''}: that shift will expect ${amount} less in the drawer.`
        : ' You have no shift open, so the cash will be counted in no drawer.';
    return `The customer paid ${amount} more than the bill comes to, and the bill is already paid at the server's total. Clearing records that ${amount} was paid back to the customer in cash.${drawer}`;
  }
  if (kind === 'shortfall') {
    return `${amount} is still to collect on this bill. Clearing forgives it: the bill counts as paid and ${amount} is booked as a discount given. Forgiving a shortfall is for the owner or a general manager, and never for the person who took the payment: ZestPoint tells you if it cannot be done. If the customer pays it later, the item clears by itself instead.`;
  }
  return `Clearing records that the difference of ${amount} was dealt with. Say what was done.`;
}

/** What the signed-in person holds of the two rights that matter here. */
export interface ClearingRights {
  /** `pos.void.approve`: the right that opens the screen and clears an excess. */
  readonly approveVoids: boolean;
  /** `pos.refund.process`: held by the owner and a general manager (not a supervisor or a branch manager by default), and what forgiving a shortfall asks for as well. */
  readonly forgive: boolean;
}

/**
 * Whether the button is offered for this kind. An excess needs only the right that opens the screen. A shortfall is money the business did not collect, so only the owner or a general manager
 * forgives it (the owner's rule of 2026-11-26): the button is left out for anyone else, and a person it is offered to may still be refused by the server (the person who took the payment
 * never forgives it) and then sees the server's sentence. A kind this page does not know is offered to anyone who may clear, and the server decides.
 */
export function mayClear(kind: DifferenceKind, rights: ClearingRights): boolean {
  if (!rights.approveVoids) return false;
  return kind === 'shortfall' ? rights.forgive : true;
}

/** The label of the button that clears, for each kind. */
export function confirmLabel(kind: DifferenceKind): string {
  return kind === 'excess' ? 'Record as paid back' : kind === 'shortfall' ? 'Forgive the shortfall' : 'Clear it';
}

/** The reason needs at least three letters (the server's own minimum). */
export const REASON_MIN = 3;
export const reasonProblem = (reason: string): string | null => (reason.trim().length >= REASON_MIN ? null : `Say why, in at least ${REASON_MIN} letters.`);
