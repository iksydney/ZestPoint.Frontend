import { CurrencyCode, formatMoney } from '../currency';

export type Mode = 'bar' | 'store';

/** What the sample screen shows, already written out in one currency. */
export interface Scene {
  header: string;
  items: readonly { name: string; sub: string; price: string }[];
  seats: string;
  lines: readonly { label: string; amount: string }[];
  total: string;
  action: string;
  alt: string;
}

/**
 * ILLUSTRATIVE prices for the sample screen, in each currency's minor unit (kobo, pesewas, cents, pence), written as
 * `whole_minor`: 12_00 is 12.00 and 7_000_00 is 7,000.00. They are what such an item might cost at a venue in that country, chosen by
 * hand so the screen reads naturally. They are not converted from one another, not a price list, and not what ZestPoint charges.
 */
type Prices = Readonly<Record<CurrencyCode, number>>;

interface ItemDef {
  name: string;
  sub: string;
  price: Prices;
}

interface LineDef {
  item: number; // index into the scene's items
  qty: number;
  label?: string; // otherwise the item name, with " xN" when more than one
}

interface SceneDef {
  header: string;
  items: readonly ItemDef[];
  seats: string;
  lines: readonly LineDef[];
  saving?: { label: string; amount: Prices };
  action: string;
  alt: string;
}

const SCENE_DEFS: Readonly<Record<Mode, SceneDef>> = {
  bar: {
    header: 'Tab #42 · VIP Zone 2',
    items: [
      { name: 'Old Fashioned', sub: '60 ml pour', price: { NGN: 7_000_00, GHS: 90_00, USD: 12_00, GBP: 11_00, EUR: 11_00, KES: 1_200_00, ZAR: 110_00 } },
      { name: 'Espresso Martini', sub: '50 ml pour', price: { NGN: 8_000_00, GHS: 100_00, USD: 14_00, GBP: 12_00, EUR: 12_00, KES: 1_400_00, ZAR: 125_00 } },
      { name: 'Gin & Tonic', sub: '50 ml pour', price: { NGN: 5_000_00, GHS: 70_00, USD: 10_00, GBP: 8_00, EUR: 9_00, KES: 900_00, ZAR: 85_00 } },
      { name: 'Whisky Neat', sub: '50 ml pour', price: { NGN: 6_000_00, GHS: 80_00, USD: 11_00, GBP: 8_50, EUR: 10_00, KES: 1_000_00, ZAR: 95_00 } }
    ],
    seats: 'Seat 1 · Seat 2',
    lines: [
      { item: 0, qty: 2 },
      { item: 2, qty: 1 }
    ],
    action: 'Charge',
    alt: 'Illustration of the ZestPoint bar POS screen'
  },
  store: {
    header: 'Lane 3 · Basket #1187',
    items: [
      { name: 'Whole Milk 1L', sub: 'Barcode scanned', price: { NGN: 2_800_00, GHS: 24_00, USD: 2_40, GBP: 1_55, EUR: 1_25, KES: 130_00, ZAR: 22_00 } },
      { name: 'Basmati Rice 5kg', sub: 'Barcode scanned', price: { NGN: 12_500_00, GHS: 145_00, USD: 9_80, GBP: 7_50, EUR: 8_90, KES: 1_200_00, ZAR: 120_00 } },
      { name: 'Bananas', sub: '1.24 kg from scale', price: { NGN: 1_850_00, GHS: 18_60, USD: 1_86, GBP: 1_20, EUR: 2_20, KES: 124_00, ZAR: 31_00 } },
      { name: 'Sourdough Loaf', sub: 'Promo: 2 for 1', price: { NGN: 3_500_00, GHS: 32_00, USD: 3_50, GBP: 3_00, EUR: 3_40, KES: 280_00, ZAR: 40_00 } }
    ],
    seats: 'Cashier · Ada',
    lines: [
      { item: 0, qty: 2 },
      { item: 2, qty: 1, label: 'Bananas 1.24 kg' }
    ],
    saving: { label: 'Promo saving', amount: { NGN: 1_750_00, GHS: 16_00, USD: 1_75, GBP: 1_50, EUR: 1_70, KES: 140_00, ZAR: 20_00 } },
    action: 'Pay',
    alt: 'Illustration of the ZestPoint supermarket checkout screen'
  }
};

/** The sample screen for one scenario in one currency. Every figure is summed in whole minor units, so the total always matches the lines. */
export function sceneFor(mode: Mode, code: CurrencyCode): Scene {
  const def = SCENE_DEFS[mode];

  const lines = def.lines.map((l) => {
    const item = def.items[l.item]!;
    return {
      label: l.label ?? (l.qty > 1 ? `${item.name} x${l.qty}` : item.name),
      minor: l.qty * item.price[code]
    };
  });
  const saving = def.saving ? { label: def.saving.label, minor: -def.saving.amount[code] } : undefined;
  const all = saving ? [...lines, saving] : lines;
  const total = all.reduce((sum, l) => sum + l.minor, 0);

  return {
    header: def.header,
    items: def.items.map((i) => ({ name: i.name, sub: i.sub, price: formatMoney(i.price[code], code) })),
    seats: def.seats,
    lines: all.map((l) => ({ label: l.label, amount: formatMoney(l.minor, code) })),
    total: formatMoney(total, code),
    action: def.action,
    alt: def.alt
  };
}
