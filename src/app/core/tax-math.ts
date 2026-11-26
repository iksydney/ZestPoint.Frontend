/**
 * The tax maths of a bill, in exact arithmetic: no floating point anywhere between the figures that come in and the figures that go out (constitution Hard stop 7).
 *
 * MIRRORS the backend's `ZestPoint.Service/Domain/Ratio.cs`, `TaxMath.cs`, `OrderCalculator.cs` and `TaxRateRules.cs` (design: findings loop `design-tax.md`, sections b3 and b5); the phone
 * gets a copy of its own (tax programme, work package 9). KEEP IN SYNC: the copies are proved equal by one shared file of worked examples, `e2e/data/tax-worked-examples.json` (a
 * byte-for-byte copy of the backend's `ZestPoint.Tests/TestData/tax-worked-examples.json`), which `e2e/tax-math.spec.ts` runs through this file, and a parity check in the same spec
 * fails when the two files differ.
 *
 * The algorithm, in the backend's words:
 *  1. A line's gross is (unit price + modifiers) x quantity, rounded to the cent half up. It is cut into PARTS: an ordinary line is one part; a package is its parts (each rounded to the
 *     cent and never more than what is left of the line) and the rest, at the line's own treatment.
 *  2. A line discount comes off the parts that allow a discount, in proportion to their amounts; it is never more than they hold. What a part keeps is its value v.
 *  3. S is the sum of v over the parts that take a share of a whole-bill discount; the discount D is never more than S. Each such part's tax base is v x (S - D) / S. A part that takes no
 *     share keeps its value as its base. The bases add up to the bill's net after discounts, exactly.
 *  4. The bases are added by tax GROUP (a rate, and whether its prices include the tax). Tax is the group's base x rate / 100 (prices exclude tax) or x rate / (100 + rate) (prices include
 *     it), rounded to the cent by the branch's tax mode: once for the group on the whole bill (PerBill), or once for each line's share of the group, added (PerLine).
 *  5. For display, each group's base is cut into whole cents that add up to the net exactly (the cents left over go to the largest fractions, then to the first group): an inclusive group's
 *     gross is that figure and its net is gross minus tax; an exclusive group's net is that figure and its gross is net plus tax.
 *  6. The total before rounding is the net plus the tax that is NOT already in the prices; it is rounded to the branch's unit by its total mode (the difference is the rounding adjustment);
 *     then the tip and a gift card's value, which are never taxed or rounded, are added.
 * Groups are listed by percentage, a non-exempt rate before an exempt one, then by name (ordinal, ignoring case), then the rate id as text, then prices-exclusive before prices-inclusive.
 * A group is told apart by the rate id and the percentage when it has an id, and by the name and the percentage when it has none. An exempt rate and a 0 % rate ignore the mode of their
 * prices (so they never make two rows). A part with no amount makes no group.
 *
 * How the numbers are held: every value is a fraction of two BigInts (`Exact`). A figure that arrives as text ("7.5") or as a number is read as the decimal it prints as (a number from the
 * server was a decimal text on the wire, so its shortest text is that decimal), never by multiplying doubles. Only a printed figure is rounded.
 */

// ---- exact numbers --------------------------------------------------------------------------------------------------------------------------------------

/** A decimal as it arrives: a text such as "7.5", or a number (read as the shortest decimal text it prints as, which is what the server sent). */
export type Dec = string | number;

/** An exact fraction. The denominator is above zero; the fraction is not always in lowest terms (see `reduceIfHuge`), so compare with `cmp` or `eq`, never with `===`. */
export interface Exact {
  readonly n: bigint;
  readonly d: bigint;
}

export const ZERO: Exact = { n: 0n, d: 1n };
const HUNDRED: Exact = { n: 100n, d: 1n };
/** A fraction is cut down to lowest terms only when it grows past this size, so ordinary bills never pay for a greatest-common-divisor search. */
const HUGE = 1n << 1500n;

function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

function make(n: bigint, d: bigint): Exact {
  if (d === 0n) throw new RangeError('A fraction cannot have a zero denominator.');
  if (d < 0n) { n = -n; d = -d; }
  if (n === 0n) return ZERO;
  if (d > HUGE || n > HUGE || n < -HUGE) {
    const g = gcd(n, d);
    if (g !== 1n) { n /= g; d /= g; }
  }
  return { n, d };
}

const exactOfInt = (n: bigint): Exact => ({ n, d: 1n });

/** `cents` whole cents as an exact amount of currency. */
export const fromCents = (cents: bigint): Exact => make(cents, 100n);

export const add = (a: Exact, b: Exact): Exact => (a.d === b.d ? make(a.n + b.n, a.d) : make(a.n * b.d + b.n * a.d, a.d * b.d));
export const sub = (a: Exact, b: Exact): Exact => (a.d === b.d ? make(a.n - b.n, a.d) : make(a.n * b.d - b.n * a.d, a.d * b.d));
export const mul = (a: Exact, b: Exact): Exact => make(a.n * b.n, a.d * b.d);
export const div = (a: Exact, b: Exact): Exact => {
  if (b.n === 0n) throw new RangeError('Division by zero.');
  return make(a.n * b.d, a.d * b.n);
};
export const cmp = (a: Exact, b: Exact): -1 | 0 | 1 => {
  const x = a.n * b.d;
  const y = b.n * a.d;
  return x < y ? -1 : x > y ? 1 : 0;
};
export const eq = (a: Exact, b: Exact): boolean => cmp(a, b) === 0;
export const min = (a: Exact, b: Exact): Exact => (cmp(a, b) <= 0 ? a : b);
export const max = (a: Exact, b: Exact): Exact => (cmp(a, b) >= 0 ? a : b);
export const sign = (a: Exact): -1 | 0 | 1 => (a.n < 0n ? -1 : a.n > 0n ? 1 : 0);
export const isZero = (a: Exact): boolean => a.n === 0n;

/** The largest whole number that is not above this value (for a negative fraction, further from zero than truncating would be). */
export function floor(a: Exact): bigint {
  const q = a.n / a.d;
  return a.n % a.d < 0n ? q - 1n : q;
}

/** How a branch rounds a figure that falls between two units. `HalfUp` is the till's way from the start (half away from zero). */
export type RoundingMode = 'HalfUp' | 'HalfEven' | 'Down' | 'Up';
/** Where the tax is rounded: once on the whole bill for each group, or once for each line's share of the group. */
export type RoundingBasis = 'PerBill' | 'PerLine';

/** The nearest whole number by `mode`. The rounding is on the size of the value, so a negative value mirrors a positive one. */
export function round(a: Exact, mode: RoundingMode): bigint {
  const negative = a.n < 0n;
  const abs = negative ? -a.n : a.n;
  let q = abs / a.d;
  const twice = (abs % a.d) * 2n;
  let away: boolean;
  switch (mode) {
    case 'HalfUp': away = twice >= a.d; break;
    case 'HalfEven': away = twice > a.d || (twice === a.d && q % 2n !== 0n); break;
    case 'Down': away = false; break;
    case 'Up': away = twice !== 0n; break;
    default: throw new RangeError(`Unknown rounding mode: ${String(mode)}.`);
  }
  if (away) q += 1n;
  return negative ? -q : q;
}

/** This value in whole cents, rounded by `mode`. */
export const toCents = (a: Exact, mode: RoundingMode = 'HalfUp'): bigint => round(mul(a, HUNDRED), mode);

/** The exact decimal a text or a number stands for. A number that is not finite (NaN, Infinity) is refused: the maths never works on a figure that is not a figure. */
export function dec(value: Dec): Exact {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError(`Not a number: ${String(value)}.`);
  const text = typeof value === 'number' ? String(value) : value.trim();
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!m || ((m[2] ?? '') === '' && (m[3] ?? '') === '')) throw new RangeError(`Not a decimal: "${text}".`);
  const fraction = m[3] ?? '';
  const exponent = m[4] === undefined ? 0 : Number.parseInt(m[4], 10);
  if (Math.abs(exponent) > 400) throw new RangeError(`Not a usable decimal: "${text}".`);
  const digits = BigInt((m[2] ?? '') + fraction || '0');
  const scale = fraction.length - exponent;
  const n = m[1] === '-' ? -digits : digits;
  return scale >= 0 ? make(n, 10n ** BigInt(scale)) : make(n * 10n ** BigInt(-scale), 1n);
}

/**
 * The exact value as decimal text with at least `minDecimals` places. Refused (RangeError) for a value that has no finite decimal form (a third of something): the figures that are
 * printed are whole cents, so this never happens to one of them.
 */
export function show(a: Exact, minDecimals = 2): string {
  const g = gcd(a.n, a.d);
  const n = a.n / g;
  const d = a.d / g;
  let places = minDecimals;
  while (places <= 400 && (10n ** BigInt(places)) % d !== 0n) places++;
  if (places > 400) throw new RangeError('That value has no finite decimal form.');
  const scaled = (n < 0n ? -n : n) * ((10n ** BigInt(places)) / d);
  const digits = scaled.toString().padStart(places + 1, '0');
  const text = places === 0 ? digits : `${digits.slice(0, digits.length - places)}.${digits.slice(digits.length - places)}`;
  return n < 0n ? `-${text}` : text;
}

/**
 * The value as a number, for the screens, which hold money as numbers: the number whose text is the exact decimal (the same number a server's answer of that decimal parses to). This
 * is a change of form at the edge, not a calculation.
 */
export const num = (a: Exact): number => Number(show(a));

// ---- rates, rules and the bill ----------------------------------------------------------------------------------------------------------------------------

/**
 * One company's tax rate as a bill line holds it: copied onto the line when the line was added (like the price), so a later change of the rate never touches a bill that already has it.
 * An exempt rate and a 0 % rate are different things and are reported apart, but neither charges anything and neither cares about `inclusive`.
 * `rateId` is null for a line that predates rates (the order's own old snapshot).
 */
export interface TaxTreatment {
  readonly rateId: string | null;
  readonly name: string;
  readonly percent: Dec;
  /** The prices of this item already include the tax. */
  readonly inclusive: boolean;
  readonly isExempt: boolean;
}

/** What an old line's "tax exempt" tick means: no tax, reported as its own row named Exempt. */
export const EXEMPT_TREATMENT: TaxTreatment = { rateId: null, name: 'Exempt', percent: 0, inclusive: false, isExempt: true };

/** How a branch rounds. `totalUnit` is 0.01, 0.05, 0.10, 0.50 or 1.00 (checked where a branch is saved); 0.01 rounds nothing. */
export interface TaxRoundingRule {
  readonly basis: RoundingBasis;
  readonly taxMode: RoundingMode;
  readonly totalUnit: Dec;
  readonly totalMode: RoundingMode;
}

/** The standard rule is what every bill has always had. */
export const STANDARD_ROUNDING: TaxRoundingRule = { basis: 'PerBill', taxMode: 'HalfUp', totalUnit: '0.01', totalMode: 'HalfUp' };
/** The units a branch may choose for the bill's total. */
export const ALLOWED_TOTAL_UNITS: readonly string[] = ['0.01', '0.05', '0.10', '0.50', '1.00'];
export const isAllowedTotalUnit = (unit: Dec): boolean => ALLOWED_TOTAL_UNITS.some((u) => eq(dec(u), dec(unit)));

/** A share of ONE unit of a line whose price is made of items that follow different rules (a package). `tax` null means the line's own treatment. `noDiscount`: no discount comes off this share. */
export interface TaxLinePart {
  readonly tax: TaxTreatment | null;
  readonly amount: Dec;
  readonly noDiscount: boolean;
}

/**
 * One line for the tax maths. `tax` is the line's own treatment (the whole line for an ordinary line; whatever the parts do not account for, such as modifiers, for a package). `parts` are
 * listed in the order they win when their rounded amounts add up to more than the line: the first is filled first. `blockOrderDiscount`: a whole-bill discount is not spread onto this line
 * (the line's own discount still applies); ignored when the line has parts, each part says it itself.
 */
export interface TaxLine {
  readonly unitPrice: Dec;
  readonly modifierPerUnit: Dec;
  readonly quantity: Dec;
  readonly discount: Dec;
  readonly blockOrderDiscount: boolean;
  readonly tax: TaxTreatment;
  readonly parts?: readonly TaxLinePart[] | null;
}

export interface TaxBill {
  readonly lines: readonly TaxLine[];
  readonly orderDiscount: Dec;
  readonly tip: Dec;
  readonly giftCard: Dec;
  readonly rule: TaxRoundingRule;
}

/** One tax group of a bill: a rate AND whether its prices include the tax. Net plus tax is gross for every group, and the groups add up to the bill. */
export interface TaxGroupResult {
  readonly rateId: string | null;
  readonly name: string;
  /** 0 for an exempt rate. */
  readonly percent: Exact;
  readonly isExempt: boolean;
  /** Whether the group's prices include the tax and there is tax in them (false for an exempt or 0 % rate). */
  readonly inclusive: boolean;
  readonly net: Exact;
  readonly tax: Exact;
  readonly gross: Exact;
}

/** One row of a tax summary: a rate, its inclusive and exclusive groups added together. */
export interface TaxSummaryRow {
  readonly rateId: string | null;
  readonly name: string;
  readonly percent: Exact;
  readonly isExempt: boolean;
  readonly net: Exact;
  readonly tax: Exact;
  readonly gross: Exact;
}

export interface TaxResult {
  readonly subtotal: Exact;
  readonly lineDiscounts: Exact;
  readonly orderDiscount: Exact;
  readonly taxTotal: Exact;
  readonly taxIncluded: Exact;
  readonly roundingAdjustment: Exact;
  readonly tip: Exact;
  readonly total: Exact;
  readonly lineTotals: readonly Exact[];
  readonly groups: readonly TaxGroupResult[];
  readonly summary: readonly TaxSummaryRow[];
}

/** A treatment with its percentage read as an exact number. */
interface Treat {
  readonly rateId: string | null;
  readonly name: string;
  readonly percent: Exact;
  readonly inclusive: boolean;
  readonly isExempt: boolean;
}

const treat = (t: TaxTreatment): Treat => ({ rateId: t.rateId, name: t.name, percent: dec(t.percent), inclusive: t.inclusive, isExempt: t.isExempt });
/** The prices include tax AND there is tax in them: an exempt or 0 % rate has none, so the mode does not matter and the two never make two groups. */
const pricesIncludeTax = (t: Treat): boolean => t.inclusive && !t.isExempt && sign(t.percent) > 0;

/** A fraction in lowest terms as text, so that 7.5 and 7.50 name the same percentage. */
function canonical(a: Exact): string {
  const g = gcd(a.n, a.d);
  return `${a.n / g}/${a.d / g}`;
}

interface GroupKey {
  readonly id: string;
  readonly rateId: string | null;
  readonly name: string | null;
  readonly percent: Exact;
  readonly isExempt: boolean;
  readonly inclusive: boolean;
}

function keyOf(t: Treat): GroupKey {
  const percent = t.isExempt ? ZERO : t.percent;
  const name = t.rateId === null ? t.name : null;
  const inclusive = pricesIncludeTax(t);
  return { id: JSON.stringify([t.rateId, name, canonical(percent), t.isExempt, inclusive]), rateId: t.rateId, name, percent, isExempt: t.isExempt, inclusive };
}

/** Upper-cases one UTF-16 unit at a time by the simple case mapping (a mapping that makes two units is not simple, so that unit is kept), as an ordinal ignore-case comparison does. */
const foldOrdinal = (s: string): string => Array.from(s, (c) => { const u = c.toUpperCase(); return u.length === c.length ? u : c; }).join('');
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function compareGroups(a: GroupKey, b: GroupKey): number {
  let c: number = cmp(a.percent, b.percent);
  if (c !== 0) return c;
  c = Number(a.isExempt) - Number(b.isExempt);
  if (c !== 0) return c;
  c = compareText(foldOrdinal(a.name ?? ''), foldOrdinal(b.name ?? ''));
  if (c !== 0) return c;
  // A missing id sorts before any id, as a null text does in an ordinal comparison.
  c = a.rateId === b.rateId ? 0 : a.rateId === null ? -1 : b.rateId === null ? 1 : compareText(a.rateId, b.rateId);
  return c !== 0 ? c : Number(a.inclusive) - Number(b.inclusive);
}

interface WorkPart {
  readonly tax: Treat;
  readonly line: number;
  readonly amount: Exact;
  readonly takesOrderDiscount: boolean;
  value: Exact;
  base: Exact;
}

/** The tax in a base amount: 0 for an exempt rate; for prices that include tax, base x rate / (100 + rate); otherwise base x rate / 100. Rounded to the cent (whole cents returned). */
function taxOf(base: Exact, tax: Treat, mode: RoundingMode): bigint {
  if (tax.isExempt) return 0n;
  if (tax.inclusive && sign(tax.percent) <= 0) return 0n;
  const raw = pricesIncludeTax(tax) ? div(mul(base, tax.percent), add(HUNDRED, tax.percent)) : div(mul(base, tax.percent), HUNDRED);
  return toCents(raw, mode);
}

/** The backend's `TaxMath.Calculate`, step for step. */
export function calculateTax(bill: TaxBill): TaxResult {
  const rule = bill.rule;
  const unit = dec(rule.totalUnit);
  if (sign(unit) <= 0) throw new RangeError('The rounding unit must be above zero.');

  const parts: WorkPart[] = [];
  const lineTotals: Exact[] = [];
  let subtotal = ZERO;
  let lineDiscounts = ZERO;

  bill.lines.forEach((l, i) => {
    const quantity = dec(l.quantity);
    const lineTax = treat(l.tax);
    const gross = fromCents(toCents(mul(add(dec(l.unitPrice), dec(l.modifierPerUnit)), quantity)));
    const made: { tax: Treat; amount: Exact; noDiscount: boolean }[] = [];
    const hasParts = !!l.parts && l.parts.length > 0;
    if (hasParts) {
      let left = gross;
      for (const p of l.parts!) {
        const amount = min(left, fromCents(toCents(mul(dec(p.amount), quantity))));
        left = sub(left, amount);
        made.push({ tax: p.tax ? treat(p.tax) : lineTax, amount, noDiscount: p.noDiscount });
      }
      made.push({ tax: lineTax, amount: left, noDiscount: false });
    } else made.push({ tax: lineTax, amount: gross, noDiscount: false });

    // What the line discount may come off: the parts that allow a discount (the whole of an ordinary line, even if it takes no share of a whole-bill discount).
    const open = made.filter((m) => !m.noDiscount).reduce((s, m) => add(s, m.amount), ZERO);
    const discount = min(max(ZERO, dec(l.discount)), open);
    for (const m of made) {
      const takes = !m.noDiscount;
      let v = m.amount;
      if (takes && !isZero(open)) v = sub(v, div(mul(discount, m.amount), open));
      parts.push({ tax: m.tax, line: i, amount: m.amount, value: v, base: ZERO, takesOrderDiscount: hasParts ? takes : !l.blockOrderDiscount });
    }

    subtotal = add(subtotal, gross);
    lineDiscounts = add(lineDiscounts, discount);
    lineTotals.push(sub(gross, discount));
  });

  // The whole-bill discount is shared between the parts that take a share of it in proportion to their value.
  const shareable = parts.filter((p) => p.takesOrderDiscount).reduce((s, p) => add(s, p.value), ZERO);
  const requested = max(ZERO, dec(bill.orderDiscount));
  const discountExact = min(requested, shareable);
  const orderDiscount = cmp(requested, shareable) <= 0 ? requested : fromCents(toCents(shareable));
  const keep = isZero(shareable) ? ZERO : div(sub(shareable, discountExact), shareable);
  for (const p of parts) p.base = p.takesOrderDiscount ? mul(p.value, keep) : p.value;

  const netAfter = sub(sub(subtotal, lineDiscounts), orderDiscount);

  // Group the bases by rate and mode; the groups are in the fixed order described above. A part with nothing in it makes no group (a free item, a package whose parts used up the price).
  const grouped = parts.filter((p) => !isZero(p.amount)).map((p) => ({ p, key: keyOf(p.tax) }));
  const keys: GroupKey[] = [];
  const treatmentOf = new Map<string, Treat>();
  for (const { p, key } of grouped) {
    if (!treatmentOf.has(key.id)) { treatmentOf.set(key.id, p.tax); keys.push(key); }   // the first line's wording of the rate names the group
  }
  keys.sort(compareGroups);

  const groupBase = new Map<string, Exact>();
  const groupTax = new Map<string, bigint>();
  for (const k of keys) {
    const members = grouped.filter((g) => g.key.id === k.id).map((g) => g.p);
    const tax = treatmentOf.get(k.id)!;
    groupBase.set(k.id, members.reduce((s, p) => add(s, p.base), ZERO));
    if (rule.basis === 'PerLine') {
      const perLine = new Map<number, Exact>();
      for (const p of members) perLine.set(p.line, add(perLine.get(p.line) ?? ZERO, p.base));
      let charged = 0n;
      for (const share of perLine.values()) charged += taxOf(share, tax, rule.taxMode);
      groupTax.set(k.id, charged);
    } else groupTax.set(k.id, taxOf(groupBase.get(k.id)!, tax, rule.taxMode));
  }

  // Display figures: whole cents per group that add up to the net after discounts exactly (the odd cents go to the largest fractions, then to the first group).
  const centsExact = keys.map((k) => mul(groupBase.get(k.id)!, HUNDRED));
  const cents = centsExact.map(floor);
  const netCents = round(mul(netAfter, HUNDRED), 'HalfUp');
  const missing = Number(netCents - cents.reduce((s, c) => s + c, 0n));
  const byFraction = keys.map((_, j) => j).sort((a, b) => {
    const c = cmp(sub(centsExact[b]!, exactOfInt(cents[b]!)), sub(centsExact[a]!, exactOfInt(cents[a]!)));
    return c !== 0 ? c : a - b;
  });
  for (const j of byFraction.slice(0, Math.max(0, missing))) cents[j] = cents[j]! + 1n;

  const groups: TaxGroupResult[] = keys.map((k, j) => {
    const t = treatmentOf.get(k.id)!;
    const shown = fromCents(cents[j]!);
    const charged = fromCents(groupTax.get(k.id)!);
    const common = { rateId: t.rateId, name: t.name, percent: t.isExempt ? ZERO : t.percent, isExempt: t.isExempt, inclusive: k.inclusive, tax: charged };
    return k.inclusive ? { ...common, net: sub(shown, charged), gross: shown } : { ...common, net: shown, gross: add(shown, charged) };
  });

  // One summary row for each rate and percentage, its inclusive and exclusive groups added, in the order the rates first appear.
  const rows = new Map<string, { first: TaxGroupResult; net: Exact; tax: Exact; gross: Exact }>();
  for (const g of groups) {
    const id = JSON.stringify([g.rateId, g.rateId === null ? g.name : null, canonical(g.percent), g.isExempt]);
    const row = rows.get(id);
    rows.set(id, row ? { first: row.first, net: add(row.net, g.net), tax: add(row.tax, g.tax), gross: add(row.gross, g.gross) } : { first: g, net: g.net, tax: g.tax, gross: g.gross });
  }
  const summary: TaxSummaryRow[] = [...rows.values()].map((r) => ({ rateId: r.first.rateId, name: r.first.name, percent: r.first.percent, isExempt: r.first.isExempt, net: r.net, tax: r.tax, gross: r.gross }));

  const taxTotal = groups.reduce((s, g) => add(s, g.tax), ZERO);
  const taxIncluded = groups.filter((g) => g.inclusive).reduce((s, g) => add(s, g.tax), ZERO);
  const before = add(netAfter, sub(taxTotal, taxIncluded));
  const rounded = mul(exactOfInt(round(div(before, unit), rule.totalMode)), unit);
  const tip = max(ZERO, dec(bill.tip));

  return { subtotal, lineDiscounts, orderDiscount, taxTotal, taxIncluded, roundingAdjustment: sub(rounded, before), tip, total: add(add(rounded, tip), dec(bill.giftCard)), lineTotals, groups, summary };
}

// ---- the till's order maths (OrderCalculator) --------------------------------------------------------------------------------------------------------------

/**
 * How much of one unit's price follows other rules than "taxed and discountable": tax exempt, no discount allowed, or both. The rest of the unit price, and any modifiers, are taxed and
 * discountable.
 */
export interface LineSplit {
  readonly exempt: Dec;
  readonly noDiscount: Dec;
  readonly exemptNoDiscount: Dec;
}

/**
 * A line as the till knows it. `tax` is the rate and mode the line was added at (null for an old line, which takes the order's own old rate and `taxExempt`); `noOrderDiscount`: the item
 * blocks discounts; `split`: a mixed package of the old kind (it ignores the two flags: each part says what it is); `parts` replaces `split` when given.
 */
export interface LineInput {
  readonly unitPrice: Dec;
  readonly modifierPerUnit: Dec;
  readonly quantity: Dec;
  readonly discount: Dec;
  readonly taxExempt?: boolean;
  readonly noOrderDiscount?: boolean;
  readonly split?: LineSplit | null;
  readonly tax?: TaxTreatment | null;
  readonly parts?: readonly TaxLinePart[] | null;
}

/** The order's own snapshot of the company's default rate (what an old line is taxed at) and the branch's rounding rule. */
export interface TaxContext {
  readonly defaultName: string;
  readonly defaultPercent: Dec;
  readonly defaultInclusive: boolean;
  readonly rule: TaxRoundingRule;
}

/** One rate and one mode for the whole bill, as the till has always worked, and the standard rounding rule. */
export const legacyContext = (percent: Dec, inclusive: boolean): TaxContext => ({ defaultName: 'Tax', defaultPercent: percent, defaultInclusive: inclusive, rule: STANDARD_ROUNDING });

/** An old mixed package's three shares as parts, in the order they have always been taken from the line: exempt and no discount, no discount, exempt. */
export const partsOfSplit = (split: LineSplit): readonly TaxLinePart[] => [
  { tax: EXEMPT_TREATMENT, amount: split.exemptNoDiscount, noDiscount: true },
  { tax: null, amount: split.noDiscount, noDiscount: true },
  { tax: EXEMPT_TREATMENT, amount: split.exempt, noDiscount: false }
];

/** What a bill adds up to; `tax` is all the tax on it. See `TaxResult`. */
export interface OrderTotals extends TaxResult {
  /** The same as `taxTotal`. */
  readonly tax: Exact;
}

/** The backend's `OrderCalculator.Calculate`: every figure is rounded to two decimals, half away from zero, once per figure, and the work is done by `calculateTax`. */
export function calculateOrder(lines: Iterable<LineInput>, orderDiscount: Dec, tip: Dec, context: TaxContext, giftCard: Dec = 0): OrderTotals {
  const standard: TaxTreatment = { rateId: null, name: context.defaultName, percent: context.defaultPercent, inclusive: context.defaultInclusive, isExempt: false };
  const taxLines: TaxLine[] = [...lines].map((l) => {
    // A line with a rate of its own is taxed at it; an old line at the order's default, or not at all when it was ticked exempt.
    // A mixed package of the old kind (split) ignores the tick and the discount flag: each part says what it is.
    const own = l.tax ?? (l.taxExempt && !l.split ? EXEMPT_TREATMENT : standard);
    const parts = l.parts && l.parts.length > 0 ? l.parts : l.split ? partsOfSplit(l.split) : null;
    return { unitPrice: l.unitPrice, modifierPerUnit: l.modifierPerUnit, quantity: l.quantity, discount: l.discount, blockOrderDiscount: !!l.noOrderDiscount, tax: own, parts };
  });
  const result = calculateTax({ lines: taxLines, orderDiscount, tip, giftCard, rule: context.rule });
  return { ...result, tax: result.taxTotal };
}

// ---- which percentage applies (TaxRateRules) --------------------------------------------------------------------------------------------------------------

/**
 * One dated version of a rate's percentage, as the maths reads it. Times are milliseconds since 1970 (UTC). A company version always has a percentage. A branch version may have none
 * (`percent` null): from this date the branch follows the company's percentage again.
 */
export interface TaxVersionFact {
  readonly effectiveFromUtc: number;
  readonly percent: Dec | null;
  readonly cancelledAtUtc: number | null;
  readonly createdAtUtc: number;
}

/** The latest version that is not cancelled and has started (a tie on the start goes to the one made last). A cancelled version is as if it had never been made. Null when none has started. */
function inForce(versions: readonly TaxVersionFact[], atUtc: number): TaxVersionFact | null {
  let best: TaxVersionFact | null = null;
  for (const v of versions) {
    if (v.cancelledAtUtc !== null || v.effectiveFromUtc > atUtc) continue;
    if (best === null || v.effectiveFromUtc > best.effectiveFromUtc || (v.effectiveFromUtc === best.effectiveFromUtc && v.createdAtUtc > best.createdAtUtc)) best = v;
  }
  return best;
}

export interface ResolvedPercent {
  readonly percent: Exact;
  /** The percentage is the branch's own, not the company's. */
  readonly fromBranch: boolean;
}

/**
 * The percentage that applies at the branch at `atUtc`: the branch's own version in force if it has one with a percentage, otherwise the company's version in force; 0 when the rate had no
 * version yet (a bill is never taxed at a percentage nobody set). `branch` is null or empty for a branch with no percentage of its own.
 */
export function percentAt(company: readonly TaxVersionFact[], branch: readonly TaxVersionFact[] | null, atUtc: number): ResolvedPercent {
  const own = branch ? inForce(branch, atUtc) : null;
  if (own && own.percent !== null) return { percent: dec(own.percent), fromBranch: true };
  const shared = inForce(company, atUtc);
  return { percent: shared && shared.percent !== null ? dec(shared.percent) : ZERO, fromBranch: false };
}

export interface NextPercentChange {
  readonly fromUtc: number;
  readonly percent: Exact;
  readonly fromBranch: boolean;
}

/**
 * The next change of the percentage that applies at the branch after `afterUtc`: the first start date (of a version that is not cancelled) on which the applicable percentage differs from
 * what it was just before. A device that is offline across that moment applies it by its own clock; the server decides when the bill arrives. Null when nothing is scheduled.
 */
export function nextChange(company: readonly TaxVersionFact[], branch: readonly TaxVersionFact[] | null, afterUtc: number): NextPercentChange | null {
  const starts = [...new Set([...company, ...(branch ?? [])].filter((v) => v.cancelledAtUtc === null && v.effectiveFromUtc > afterUtc).map((v) => v.effectiveFromUtc))].sort((a, b) => a - b);
  let before = percentAt(company, branch, afterUtc);
  for (const start of starts) {
    const then = percentAt(company, branch, start);
    if (!eq(then.percent, before.percent)) return { fromUtc: start, percent: then.percent, fromBranch: then.fromBranch };
    before = then;
  }
  return null;
}
