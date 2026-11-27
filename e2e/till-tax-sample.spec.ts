import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { api, branchRounds, goOffline, makeItem, makeRate, newBill, openTill, ownerInApp, rates, readFigure, serverBill, waitForSync } from './till-tax-helpers';

/**
 * A sample of the bills of the shared worked-examples file (`e2e/data/tax-worked-examples.json`, the backend's own) made at the REAL till, offline, each compared three ways: with what the file
 * says the bill comes to, with what the till showed before the connection came back, and with what the server stores after the sync (its own rows by rate and its total). The pure spec
 * `till-tax-rules.spec.ts` runs the till's maths on every bill of the file; this one makes sure the till on screen (catalogue, rates, the branch's rule, the bill's rows) gives the same answer.
 * Only bills the till can make by tapping are sampled: every line has a rate of its own and no discount, package, option or tip, and the bill has no discount; the bills with those are covered
 * by the pure spec and by the backend's own tests.
 */

interface JsonTax { id?: string | null; name: string; percent: string; inclusive: boolean; exempt: boolean }
interface JsonLine { unitPrice: string; modifier: string; qty: string; discount: string; blockDiscount: boolean; tax: JsonTax | null; taxExemptLegacy?: boolean; split?: unknown; parts?: unknown[] | null }
interface JsonRow { name: string; percent: string; exempt: boolean; net: string; tax: string; gross: string }
interface JsonCase {
  id: string;
  rule: { taxBasis: 'PerBill' | 'PerLine'; taxMode: 'HalfUp' | 'HalfEven' | 'Down' | 'Up'; totalUnit: string; totalMode: 'HalfUp' | 'HalfEven' | 'Down' | 'Up' };
  lines: JsonLine[]; orderDiscount: string; tip: string; giftCard: string;
  expect: { taxTotal: string; taxIncluded: string; roundingAdjustment: string; total: string; summary: JsonRow[] };
}
const file = JSON.parse(readFileSync(join(__dirname, 'data', 'tax-worked-examples.json'), 'utf8')) as { cases: JsonCase[] };

const tappable = (c: JsonCase): boolean =>
  Number(c.giftCard) === 0 && Number(c.orderDiscount) === 0 && Number(c.tip) === 0 && c.lines.length >= 1 && c.lines.length <= 5
  && c.lines.every((l) => l.tax && !l.parts && !l.split && Number(l.discount) === 0 && !l.blockDiscount && Number(l.modifier) === 0 && !l.taxExemptLegacy);

const ruleKey = (c: JsonCase): string => `${c.rule.taxBasis}|${c.rule.taxMode}|${c.rule.totalUnit}|${c.rule.totalMode}`;

/** Up to two bills for every rule the file uses, then the bills with the most rates: a spread of rules, modes and mixes of rates. */
function sample(): JsonCase[] {
  const chosen: JsonCase[] = [];
  const perRule = new Map<string, number>();
  for (const c of file.cases.filter(tappable)) {
    const seen = perRule.get(ruleKey(c)) ?? 0;
    if (seen < 2) { chosen.push(c); perRule.set(ruleKey(c), seen + 1); }
  }
  for (const c of file.cases.filter(tappable).sort((a, b) => new Set(b.lines.map((l) => l.tax!.id)).size - new Set(a.lines.map((l) => l.tax!.id)).size).slice(0, 4))
    if (!chosen.includes(c)) chosen.push(c);
  return chosen.slice(0, 16);
}

test.describe('A sample of the shared worked examples at the real till (FND-032, work package 8)', () => {
  test('the till shows what the file says, and the server stores the same after the sync', async ({ page, context }) => {
    const cases = sample();
    expect(cases.length, 'the sample has bills').toBeGreaterThanOrEqual(8);
    expect(new Set(cases.map(ruleKey)).size, 'the sample uses more than one rule').toBeGreaterThan(2);
    test.setTimeout(120_000 + cases.length * 60_000);
    await ownerInApp(page);

    // Every rate the sampled bills use is made once, and every line of every bill is an item of its own, at the rate and the mode the file gives it.
    const exempt = (await rates(page)).find((r) => r.isExempt)!.id;
    const rateIds = new Map<string, string>();
    const rateOf = async (t: JsonTax): Promise<string> => {
      if (t.exempt) return exempt;
      const key = `${t.id}|${t.percent}`;
      if (!rateIds.has(key)) rateIds.set(key, await makeRate(page, `${t.id} ${t.percent}`.slice(0, 40), Number(t.percent)));
      return rateIds.get(key)!;
    };
    const itemsOf = new Map<JsonCase, { name: string; qty: number }[]>();
    for (const [n, c] of cases.entries()) {
      const items: { name: string; qty: number }[] = [];
      for (const [k, l] of c.lines.entries()) {
        const name = `S${n}L${k}`;
        await makeItem(page, name, Number(l.unitPrice), { taxRateId: await rateOf(l.tax!), pricesIncludeTax: l.tax!.inclusive });
        items.push({ name, qty: Number(l.qty) });
      }
      itemsOf.set(c, items);
    }

    // One group for each branch rule: the branch is set, the till reads it (it opens again), the bills of the group are made offline, then the connection returns.
    const labels: [JsonCase, string][] = [];
    const failures: string[] = [];
    for (const rule of [...new Set(cases.map(ruleKey))]) {
      const group = cases.filter((c) => ruleKey(c) === rule);
      const r = group[0]!.rule;
      await branchRounds(page, Number(r.totalUnit), r.totalMode, r.taxBasis, r.taxMode);
      await openTill(page);
      await goOffline(page, context);
      for (const c of group) {
        const label = `sample ${cases.indexOf(c)}`;
        labels.push([c, label]);
        await newBill(page, label);
        for (const item of itemsOf.get(c)!) {
          await page.getByTestId(`product-${item.name}`).click();
          const box = page.getByTestId(`line-${item.name}`).getByTestId('line-qty');
          await expect(box).toHaveValue('1');
          if (item.qty !== 1) { await box.fill(String(item.qty)); await box.press('Enter'); await expect(box).toHaveValue(String(item.qty)); }
        }
        const total = readFigure(await page.getByTestId('bill-total').innerText());
        const rounding = (await page.getByTestId('bill-rounding-amount').count()) ? readFigure((await page.getByTestId('bill-rounding-amount').innerText()).replace(/[^0-9.+-]/g, '')) : 0;
        const want = c.expect;
        if (total !== Number(want.total)) failures.push(`${c.id}: the till showed ${total}, the file says ${want.total}`);
        if (Math.abs(rounding) !== Math.abs(Number(want.roundingAdjustment))) failures.push(`${c.id}: the till showed rounding ${rounding}, the file says ${want.roundingAdjustment}`);
      }
      await context.setOffline(false);
      await waitForSync(page);
      for (const [c, label] of labels.filter(([x]) => group.includes(x))) {
        const server = await serverBill(page, label);
        const want = c.expect;
        const rows = (list: { percent: number | string; isExempt?: boolean; exempt?: boolean; net: number | string; tax: number | string; gross: number | string }[]): string[] =>
          list.map((x) => [Number(x.percent), !!(x.isExempt ?? x.exempt), Number(x.net), Number(x.tax), Number(x.gross)].join('|')).sort();
        if (server.total !== Number(want.total)) failures.push(`${c.id}: the server stores ${server.total}, the file says ${want.total}`);
        if (server.taxTotal !== Number(want.taxTotal)) failures.push(`${c.id}: the server stores tax ${server.taxTotal}, the file says ${want.taxTotal}`);
        if (server.roundingAdjustment !== Number(want.roundingAdjustment)) failures.push(`${c.id}: the server stores rounding ${server.roundingAdjustment}, the file says ${want.roundingAdjustment}`);
        if (JSON.stringify(rows(server.taxSummary)) !== JSON.stringify(rows(want.summary))) failures.push(`${c.id}: the server's tax rows ${JSON.stringify(rows(server.taxSummary))} are not the file's ${JSON.stringify(rows(want.summary))}`);
      }
    }
    // The till's figures and the server's were checked against the file one by one above; any bill that differs is named here, so one run shows every difference.
    expect(failures, `${failures.length} differences over ${cases.length} bills`).toEqual([]);
    // The bills are all there in the server's list, one for each sampled bill.
    const listed = (await api(page, 'GET', '/api/v1/orders?search=sample&pageSize=50')).body.result.items as { label: string }[];
    expect(listed.filter((o) => /^sample \d+$/.test(o.label)).length).toBe(cases.length);
  });
});
