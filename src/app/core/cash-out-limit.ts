/** What a typed cash-out limit means: nothing (no limit), a number the server accepts (0 to 100,000,000, at most two decimals), or something that is neither and must be said so, never read as "no limit". */
export type ParsedLimit = { kind: 'none' } | { kind: 'ok'; value: number } | { kind: 'bad'; message: string };
export const LIMIT_MAX = 100_000_000;
export function parseLimit(text: string): ParsedLimit {
  const t = text.trim();
  if (t === '') return { kind: 'none' };
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { kind: 'bad', message: 'Type the limit with digits and a decimal point only, with at most two decimals, for example 2500 or 2500.50.' };
  const value = Number(t);
  if (value > LIMIT_MAX) return { kind: 'bad', message: 'The limit can be at most 100,000,000.' };
  return { kind: 'ok', value };
}
