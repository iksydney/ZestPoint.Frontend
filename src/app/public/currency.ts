/**
 * The currencies the public site's sample screens can be shown in, and how one is picked for a visitor.
 * Illustration only: nothing here is a price list or an exchange rate. The real prices are the platform operator's plan settings.
 */
export type CurrencyCode = 'NGN' | 'GHS' | 'USD' | 'GBP' | 'EUR' | 'KES' | 'ZAR';

export interface Currency {
  code: CurrencyCode;
  name: string;
  /** Written straight before the amount; KSh carries its own space. */
  symbol: string;
}

export const CURRENCIES: readonly Currency[] = [
  { code: 'NGN', name: 'Naira', symbol: '₦' },
  { code: 'GHS', name: 'Cedi', symbol: 'GH₵' },
  { code: 'USD', name: 'US dollar', symbol: '$' },
  { code: 'GBP', name: 'Pound sterling', symbol: '£' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'KES', name: 'Kenyan shilling', symbol: 'KSh ' },
  { code: 'ZAR', name: 'Rand', symbol: 'R' }
];

/** Shown to anyone the browser gives no usable hint about, and to every country that is not listed here. */
export const DEFAULT_CURRENCY: CurrencyCode = 'USD';

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return CURRENCIES.some((c) => c.code === value);
}

/**
 * IANA time zones (what the browser reports as the device's zone) that settle a visitor's country. Only the places a visitor is
 * likely to be in are listed: a zone that is not here falls through to the browser's language, then to the default.
 */
const ZONES: Readonly<Record<CurrencyCode, readonly string[]>> = {
  NGN: ['Africa/Lagos'],
  GHS: ['Africa/Accra'],
  KES: ['Africa/Nairobi'],
  ZAR: ['Africa/Johannesburg'],
  GBP: ['Europe/London', 'Europe/Belfast', 'Europe/Jersey', 'Europe/Guernsey', 'Europe/Isle_of_Man'],
  EUR: [
    'Europe/Amsterdam', 'Europe/Andorra', 'Europe/Athens', 'Europe/Berlin', 'Europe/Bratislava', 'Europe/Brussels', 'Europe/Busingen',
    'Europe/Dublin', 'Europe/Helsinki', 'Europe/Lisbon', 'Europe/Ljubljana', 'Europe/Luxembourg', 'Europe/Madrid', 'Europe/Malta',
    'Europe/Monaco', 'Europe/Paris', 'Europe/Riga', 'Europe/Rome', 'Europe/San_Marino', 'Europe/Sofia', 'Europe/Tallinn',
    'Europe/Vatican', 'Europe/Vienna', 'Europe/Vilnius', 'Europe/Zagreb', 'Asia/Nicosia', 'Asia/Famagusta', 'Atlantic/Azores',
    'Atlantic/Madeira', 'Atlantic/Canary', 'Africa/Ceuta'
  ],
  USD: [
    'America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage',
    'Pacific/Honolulu'
  ]
};

/** ISO 3166 regions read from the browser's language tags (en-NG, fr-FR). The fallback when the time zone says nothing. */
const REGIONS: Readonly<Record<CurrencyCode, readonly string[]>> = {
  NGN: ['NG'],
  GHS: ['GH'],
  KES: ['KE'],
  ZAR: ['ZA'],
  USD: ['US'],
  GBP: ['GB', 'GG', 'JE', 'IM'],
  EUR: [
    'AT', 'BE', 'BG', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK', 'AD',
    'MC', 'SM', 'VA'
  ]
};

function invert(table: Readonly<Record<CurrencyCode, readonly string[]>>): ReadonlyMap<string, CurrencyCode> {
  const out = new Map<string, CurrencyCode>();
  for (const code of Object.keys(table) as CurrencyCode[]) for (const key of table[code]) out.set(key, code);
  return out;
}

const CURRENCY_BY_ZONE = invert(ZONES);
const CURRENCY_BY_REGION = invert(REGIONS);

function regionOf(languageTag: string): string | undefined {
  try {
    return new Intl.Locale(languageTag).region;
  } catch {
    return undefined; // a malformed tag from the browser says nothing about where the visitor is
  }
}

/**
 * Picks the currency for a visitor from what the browser already knows: the device's time zone first (it is where the visitor is,
 * and a Nigerian laptop set to en-US is still on Africa/Lagos), then the region of the language list, then {@link DEFAULT_CURRENCY}.
 * Nothing is sent anywhere.
 */
export function detectCurrency(timeZone: string | undefined, languages: readonly string[]): CurrencyCode {
  const byZone = timeZone ? CURRENCY_BY_ZONE.get(timeZone) : undefined;
  if (byZone) return byZone;

  for (const tag of languages) {
    const region = regionOf(tag);
    const byRegion = region ? CURRENCY_BY_REGION.get(region) : undefined;
    if (byRegion) return byRegion;
  }
  return DEFAULT_CURRENCY;
}

/**
 * An amount in minor units (kobo, pesewas, cents, pence) as text, e.g. 1_200_50 in NGN is "₦1,200.50". Whole-number maths only, so
 * no amount ever passes through floating point (Hard stop 7), and written by hand so every browser prints the same thing.
 */
export function formatMoney(minor: number, code: CurrencyCode): string {
  if (!Number.isSafeInteger(minor)) throw new RangeError(`Money must be a whole number of minor units, got ${minor}.`);
  const symbol = CURRENCIES.find((c) => c.code === code)?.symbol;
  if (symbol === undefined) throw new RangeError(`Unknown currency ${code}.`);

  const abs = Math.abs(minor);
  const fraction = abs % 100;
  const whole = (abs - fraction) / 100;
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${minor < 0 ? '-' : ''}${symbol}${grouped}.${String(fraction).padStart(2, '0')}`;
}
