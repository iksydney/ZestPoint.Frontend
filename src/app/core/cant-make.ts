/**
 * What the Can't make box (Bar Orders, the floating panel, the Kitchen Display) works out from the numbers a person typed, in one place so the three screens say the same and the phone's box does too
 * (`station_models.dart`: `shareCantMake`, `wholeUnitsProblem`, FND-099 item 7).
 *
 * A line of the box is the same item in the same state, collated from the ticket's items behind it. The numbers are shared out over those items: whole items where they fit, and what is left over
 * comes off one item as a PART of it. The server refuses a part of an item that is sold in whole units only (`blockQtyFractions`, the rule the till follows: "<item> is sold in whole units only.")
 * and still has the last word; this lets the box say so before anything is sent. Handing back the whole of an item divides nothing, so it is never stopped, whatever the item holds.
 */

/** One ticket item behind a collated line. */
export interface CantItem {
  id: string;
  quantity: number;
  /** The product's name, for the sentence. */
  name: string;
  /** The stock item behind it is sold in whole units only (`BarOrderItemDto.blockQtyFractions`; a server that does not say means a fraction is allowed). */
  wholeOnly: boolean;
}

/** One collated line of the box: how many of it can be made or not, by the line's key. */
export interface CantGroup {
  key: string;
  /** The total of its items. */
  quantity: number;
  ids: readonly CantItem[];
}

export interface CantShare {
  itemIds: string[];
  parts: { itemId: string; quantity: number }[];
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Shares what is chosen for each line over the ticket items behind it: whole items first, and what is left over as part of one item. */
export function shareCantMake(groups: readonly CantGroup[], chosen: Readonly<Record<string, number>>): CantShare {
  const share: CantShare = { itemIds: [], parts: [] };
  for (const g of groups) {
    let left = round3(chosen[g.key] ?? 0);
    for (const i of g.ids) {
      if (left <= 0) break;
      if (left >= i.quantity) share.itemIds.push(i.id); else share.parts.push({ itemId: i.id, quantity: left });
      left = round3(left - i.quantity);
    }
  }
  return share;
}

/**
 * The sentence to show when what is chosen would hand back a part of a unit of an item that is sold in whole units only, or null when nothing would be refused. It looks at the part each item
 * would be handed back, as it is shared, not at a line's total: two items of 1.5 with 2 chosen hand back one whole item and half of the other, which is refused.
 */
export function wholeUnitsProblem(groups: readonly CantGroup[], chosen: Readonly<Record<string, number>>): string | null {
  const byId = new Map(groups.flatMap((g) => g.ids).map((i) => [i.id, i] as const));
  for (const part of shareCantMake(groups, chosen).parts) {
    const item = byId.get(part.itemId);
    if (item?.wholeOnly && !Number.isInteger(part.quantity)) return `${item.name} is sold in whole units only. Choose a whole number of them, or all.`;
  }
  return null;
}

/** A line of the box whose items are sold in whole units only: its number steps in whole numbers. */
export function stepOf(g: CantGroup): 1 | 'any' {
  return g.ids.some((i) => i.wholeOnly) ? 1 : 'any';
}
