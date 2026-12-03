import { RefundSlipDto } from '../models/ops.model';
import { ReceiptRow, money, paperDocument, printPaper, rowsHtml, rowsPng, whenIssued } from './receipt-render';

/**
 * The slip (credit note) of a refund, laid out as till paper with the rows the receipt uses, so that what is shown, printed, shared as a picture and sent as a message is one description
 * (change a line here and all of them change). The slip is the server's own snapshot: nothing is worked out again here, and the only thing that is not on paper is the reason typed at the
 * till, which is the business's record and not the customer's copy (so `slipRows` shows it only when asked, for the screen of the person who made the refund).
 */

/** How the bill was paid for, in words. */
const methodWords = (method: string): string => (method === 'GiftCard' ? 'Gift card' : method);

export function slipWhen(s: RefundSlipDto): string { return whenIssued(s.issuedAtUtc, s.timeZoneId); }

export function slipRows(s: RefundSlipDto, showReason = false): ReceiptRow[] {
  const m = (v: number): string => money(v, s.currencyCode);
  const rows: ReceiptRow[] = [{ kind: 'title', left: s.companyName }];
  const centre = (text: string | null | undefined): void => { for (const line of (text ?? '').split(/\r?\n/)) if (line.trim()) rows.push({ kind: 'center', left: line.trim() }); };
  centre(s.tagline);
  centre(s.header);
  centre(s.branchName);
  rows.push({ kind: 'title', left: 'REFUND SLIP', testId: 'slip-heading' });
  rows.push({ kind: 'center', left: `Slip #${s.number}, bill #${s.orderNumber}`, testId: 'slip-number' });
  rows.push({ kind: 'center', left: slipWhen(s), testId: 'slip-when' });
  if (s.label) rows.push({ kind: 'center', left: s.label });
  rows.push({ kind: 'rule' });
  rows.push({ kind: 'pair', left: 'Goods', right: m(s.goods), testId: 'slip-goods' });
  if (s.tax !== 0) rows.push({ kind: 'pair', left: 'Tax', right: m(s.tax), testId: 'slip-tax' });
  if (s.tip !== 0) rows.push({ kind: 'pair', left: 'Tip', right: m(s.tip), testId: 'slip-tip' });
  rows.push({ kind: 'total', left: 'REFUNDED', right: m(s.amount), testId: 'slip-total' });
  // The tax by rate, as a receipt's tax summary is: only when there is more than one rate to tell apart.
  if (s.taxByRate.length > 1) {
    rows.push({ kind: 'head', left: 'Tax by rate' });
    for (const t of s.taxByRate) rows.push({ kind: 'pair', left: t.percent > 0 ? `${t.name} ${t.percent}%` : t.name, right: m(t.tax), testId: `slip-tax-${t.name}` });
  }
  rows.push({ kind: 'rule' });
  rows.push({ kind: 'pair', left: 'Paid with', right: methodWords(s.method), testId: 'slip-method' });
  rows.push({ kind: 'note', left: s.howItWentBack, testId: 'slip-how' });
  rows.push({ kind: 'note', left: `Refunded by ${s.refundedBy}`, testId: 'slip-by' });
  if (s.approvedBy) rows.push({ kind: 'note', left: `Approved by ${s.approvedBy}`, testId: 'slip-approved' });
  if (showReason && s.reason) rows.push({ kind: 'note', left: `Why: ${s.reason}`, testId: 'slip-reason' });
  rows.push({ kind: 'rule' });
  rows.push({ kind: 'pair', left: 'Bill total', right: m(s.billTotal), testId: 'slip-bill-total' });
  rows.push({ kind: 'pair', left: 'Refunded so far', right: m(s.refundedSoFar), testId: 'slip-refunded-so-far' });
  if (s.footer) { rows.push({ kind: 'note', left: '' }); centre(s.footer); }
  if (s.servedBy) rows.push({ kind: 'right', left: `Served by ${s.servedBy}`, testId: 'slip-served-by' });
  return rows;
}

/** The slip as the article that is shown on screen (with the reason, for whoever made the refund) or printed (without it). */
export function slipHtml(s: RefundSlipDto, showReason = false): string { return rowsHtml(slipRows(s, showReason), 'slip-view', 'slip-print'); }

/** Prints the slip by itself, in a hidden frame, the way a receipt is printed. The reason is not printed. */
export function printSlip(s: RefundSlipDto): void { printPaper(paperDocument(`Refund slip ${s.number}`, slipHtml(s)), 'slip-print-frame'); }

/** The slip as a picture (PNG), for the share sheet and for download. The reason is not in it. */
export function slipPng(s: RefundSlipDto): Promise<Blob> { return rowsPng(slipRows(s)); }

/** The web address of a slip: what a message and a QR code carry. The phone builds the same address (`/rs/{token}`). */
export const slipLink = (shareToken: string): string => `${window.location.origin}/rs/${shareToken}`;

/** A short message to go with the link (never the reason). */
export function slipMessage(s: RefundSlipDto, link: string | null): string {
  return `${s.companyName}: refund slip #${s.number}, ${slipWhen(s)}. ${money(s.amount, s.currencyCode)} refunded on bill #${s.orderNumber}.${link ? ` See the slip here: ${link}` : ''}`;
}
