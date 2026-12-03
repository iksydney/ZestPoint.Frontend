import { expect, test } from '@playwright/test';
import type { ReceiptDto, RefundSlipDto } from '../src/app/core/models/ops.model';
import { receiptRows } from '../src/app/core/receipt/receipt-render';
import { slipHtml, slipMessage, slipRows } from '../src/app/core/receipt/refund-slip-render';

/**
 * The paper of a refund slip and the two lines a receipt gained, as pure functions (no browser, no server): one description of the slip is what is shown, printed, shared as a picture and
 * sent as a message, so these rows are what all of them hold. The reason typed at the till is the business's record and is on none of them but the screen of the person who made the refund.
 */

const slip = (over: Partial<RefundSlipDto> = {}): RefundSlipDto => ({
  id: 's1', number: 7, refundId: 'r1', orderNumber: 12, issuedAtUtc: '2026-11-27T10:15:00Z', companyName: 'Harbour Lounge', shortName: 'Harbour', initialsFallback: 'HL', logoUrl: null, tagline: null, header: 'Lekki, Lagos', footer: 'Thank you',
  currencyCode: 'NGN', timeZoneId: 'Africa/Lagos', branchName: 'Main', label: 'Table 4', servedBy: 'Ada Obi', reason: 'Customer sent half of it back', amount: 1645, goods: 1400, tax: 95, tip: 150,
  taxByRate: [{ rateId: 'a', name: 'Reduced', percent: 5, tax: 20 }, { rateId: 'b', name: 'Std', percent: 7.5, tax: 75 }], method: 'Cash', howItWentBack: 'Paid back in cash.', paidOutInCash: false, giftCardLast4: null,
  refundedBy: 'Ada Obi', approvedBy: null, billTotal: 3290, refundedSoFar: 1645, shareToken: 'x'.repeat(43), linkSwitchedOff: false, ...over
});

const text = (s: RefundSlipDto, reason = false): string => slipRows(s, reason).map((r) => `${r.kind}|${r.left ?? ''}|${r.right ?? ''}`).join('\n');

test.describe('The paper of a refund slip', () => {
  test('goods, tax, tip and the total, the tax by rate when there is more than one rate, how it went back and who made and approved it', () => {
    const rows = slipRows(slip());
    const by = (testId: string) => rows.find((r) => r.testId === testId);
    expect(by('slip-heading')?.left).toBe('REFUND SLIP');
    expect(by('slip-number')?.left).toBe('Slip #7, bill #12');
    expect(by('slip-goods')?.right).toMatch(/1,400\.00$/);
    expect(by('slip-tax')?.right).toMatch(/95\.00$/);
    expect(by('slip-tip')?.right).toMatch(/150\.00$/);
    expect(by('slip-total')?.right).toMatch(/1,645\.00$/);
    expect(by('slip-tax-Reduced')?.left).toBe('Reduced 5%');
    expect(by('slip-tax-Std')?.left).toBe('Std 7.5%');
    expect(by('slip-how')?.left).toBe('Paid back in cash.');
    expect(by('slip-by')?.left).toBe('Refunded by Ada Obi');
    expect(by('slip-approved')).toBeUndefined();
    expect(by('slip-bill-total')?.right).toMatch(/3,290\.00$/);
    expect(by('slip-refunded-so-far')?.right).toMatch(/1,645\.00$/);
    expect(by('slip-served-by')?.left).toBe('Served by Ada Obi');
    // The heads and the footer of the company are on it, as on its receipts.
    expect(text(slip())).toContain('Lekki, Lagos');
    expect(text(slip())).toContain('Thank you');
    // Someone approved it: the slip says who.
    expect(slipRows(slip({ approvedBy: 'Gideon Manager' })).find((r) => r.testId === 'slip-approved')?.left).toBe('Approved by Gideon Manager');
  });

  test('a bill with no tax and no tip has no such lines, one rate has no table of rates, a gift card payment is named as it is', () => {
    const plain = slipRows(slip({ tax: 0, tip: 0, goods: 1645, taxByRate: [] }));
    expect(plain.some((r) => r.testId === 'slip-tax')).toBe(false);
    expect(plain.some((r) => r.testId === 'slip-tip')).toBe(false);
    expect(plain.some((r) => r.left === 'Tax by rate')).toBe(false);
    const oneRate = slipRows(slip({ taxByRate: [{ rateId: 'b', name: 'Std', percent: 7.5, tax: 95 }] }));
    expect(oneRate.some((r) => r.left === 'Tax by rate')).toBe(false);                    // one rate is the Tax line above
    expect(oneRate.find((r) => r.testId === 'slip-tax')?.right).toMatch(/95\.00$/);
    const card = slipRows(slip({ method: 'GiftCard', howItWentBack: 'Put back onto the gift card ending 4821.', giftCardLast4: '4821' }));
    expect(card.find((r) => r.testId === 'slip-method')?.right).toBe('Gift card');
    expect(card.find((r) => r.testId === 'slip-how')?.left).toBe('Put back onto the gift card ending 4821.');
  });

  test('the reason is on the screen of the person who made the refund and on no paper: not printed, not in the picture, not in the message, not on the page the link opens', () => {
    expect(text(slip(), true)).toContain('Why: Customer sent half of it back');
    expect(text(slip())).not.toContain('Customer sent half of it back');
    expect(slipHtml(slip())).not.toContain('Customer sent half of it back');
    expect(slipHtml(slip(), true)).toContain('Why: Customer sent half of it back');
    expect(slipMessage(slip(), 'https://example.test/rs/abc')).not.toContain('Customer sent half of it back');
    // The server leaves the reason out of the public page: no reason, no line, even on the screen.
    expect(text(slip({ reason: null }), true)).not.toContain('Why:');
  });

  test('every piece of text is escaped where the slip becomes a page, and the message carries the words, the amount and the link', () => {
    const html = slipHtml(slip({ companyName: '<script>alert(1)</script> & Sons', label: '"Table" <b>4</b>', refundedBy: '<img src=x>' }));
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x>');
    expect(html).not.toContain('<b>4</b>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; Sons');
    expect(html).toContain('data-testid="slip-view"');
    const message = slipMessage(slip(), 'https://example.test/rs/abc');
    expect(message).toContain('Harbour Lounge: refund slip #7');
    expect(message).toMatch(/1,645\.00 refunded on bill #12/);
    expect(message).toContain('See the slip here: https://example.test/rs/abc');
    expect(slipMessage(slip(), null)).not.toContain('https://');
  });
});

const receipt = (over: Partial<ReceiptDto> = {}): ReceiptDto => ({
  id: 'r', number: 1, orderNumber: 1, issuedAtUtc: '2026-11-27T10:15:00Z', companyName: 'Harbour Lounge', shortName: 'H', initialsFallback: 'H', logoUrl: null, tagline: null, header: null, footer: null, currencyCode: 'NGN',
  timeZoneId: 'Africa/Lagos', branchName: 'Main', label: null, servedBy: null, lines: [], subtotal: 2150, discounts: 0, taxName: 'Std', taxRatePercent: 7.5, taxInclusive: false, tax: 150, tip: 0, total: 2150, payments: [],
  change: 0, printCount: 0, isDemoPayment: false, ...over
});

test.describe('The receipt after an offline cash difference', () => {
  test('says the cash owed back to the customer and the shortfall a manager forgave, each only when there is one', () => {
    const none = receiptRows(receipt());
    expect(none.some((r) => r.testId === 'receipt-owed-back')).toBe(false);
    expect(none.some((r) => r.testId === 'receipt-forgiven')).toBe(false);
    expect(receiptRows(receipt({ cashOwedBack: 0, shortfallForgiven: 0 })).some((r) => r.testId === 'receipt-owed-back')).toBe(false);
    const rows = receiptRows(receipt({ cashOwedBack: 150, shortfallForgiven: 75 }));
    expect(rows.find((r) => r.testId === 'receipt-owed-back')).toMatchObject({ left: 'Cash owed back to the customer', right: expect.stringMatching(/150\.00$/) });
    expect(rows.find((r) => r.testId === 'receipt-forgiven')).toMatchObject({ left: 'Shortfall forgiven by a manager', right: expect.stringMatching(/75\.00$/) });
  });

  test('a receipt kept before the tax table had totals adds the rows up exactly, to the cent', () => {
    // Nets of 0.1, 0.2 and 0.7 in floating point add to 0.9999999999999999 and 1.0000000000000002 depending on the order: the table's total row is the exact sum.
    const summary = [
      { rateId: 'a', name: 'A', percent: 5, isExempt: false, net: 0.1, tax: 0.01, gross: 0.11 },
      { rateId: 'b', name: 'B', percent: 5, isExempt: false, net: 0.2, tax: 0.01, gross: 0.21 },
      { rateId: 'c', name: 'C', percent: 5, isExempt: false, net: 0.7, tax: 0.04, gross: 0.74 }
    ];
    const rows = receiptRows(receipt({ taxSummary: summary, tax: 0.06 }));
    expect(rows.find((r) => r.testId === 'receipt-tax-total')?.cells).toEqual(['1.00', '0.06', '1.06']);
  });
});
