/**
 * The price look-up (premium module `price_lookup`): what a scan or a search brings back. Mirrors the server's PriceLookupModels (backend `architecture.md`, price look-up); keep in sync
 * (constitution Article 4). Everything here is what the server decided: the price is never worked out on this side, and the staff view is asked for only by a person who holds the staff right.
 */

/** How much of an item a shopper may be told is there: words, never a number. `not_tracked` means nothing is known, so nothing is said. */
export type PriceLookupAvailability = 'in_stock' | 'low' | 'out' | 'not_tracked';

export interface PriceLookupTaxDto {
  readonly name: string;
  readonly percent: number;
  /** The price already includes this tax; otherwise it is added at the till. */
  readonly included: boolean;
}

export interface PriceLookupPackDto {
  readonly name: string;
  /** How many singles it holds. */
  readonly size: number;
  readonly price: number;
}

export interface PriceLookupBinDto {
  readonly code: string;
  readonly name: string;
  readonly quantity: number;
}

export interface PriceLookupBranchStockDto {
  readonly branchId: string;
  readonly name: string;
  readonly onHand: number;
}

/**
 * What only staff see of one item, in the stock item's own unit: a route of its own (`items/{id}/staff`) that needs the right `pricelookup.staff`. No item carries it, so a customer-view device never
 * receives a quantity or a cost.
 */
export interface PriceLookupStaffDto {
  readonly sellableUnits: number | null;
  readonly onHand: number | null;
  readonly unit: 'ml' | 'g' | 'each' | null;
  readonly bins: readonly PriceLookupBinDto[];
  readonly otherBranches: readonly PriceLookupBranchStockDto[];
  /** Only for a person who may also see cost prices. */
  readonly costPrice: number | null;
}

export interface PriceLookupItemDto {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly categoryName: string | null;
  readonly sku: string | null;
  readonly barcode: string | null;
  readonly currencyCode: string;
  /** What one costs now, after any special and the item's own discount. */
  readonly price: number;
  /** The price before any reduction at this branch (never below `price`). */
  readonly regularPrice: number;
  readonly reduced: boolean;
  readonly reducedBy: 'special' | 'discount' | null;
  /** The percentage off when `reducedBy` is "discount"; 0 otherwise. */
  readonly discountPercent: number;
  readonly reducedUntilUtc: string | null;
  /** Null for an item taxed at nothing. */
  readonly tax: PriceLookupTaxDto | null;
  readonly availability: PriceLookupAvailability;
  readonly packs: readonly PriceLookupPackDto[];
  /** Set when the scanned code was a pack's own barcode: its price is shown first. */
  readonly scannedPack: PriceLookupPackDto | null;
  /** The contents of a package, one line each ("2 x Burger"). */
  readonly includes: readonly string[];
  /** The item has the picture of its stock card, fetched from `items/{id}/picture`. */
  readonly hasPicture: boolean;
}

export interface PriceLookupCategoryDto {
  readonly id: string;
  readonly name: string;
  readonly itemCount: number;
}

// ---- The Price Checker's set-up, and a device that shows only the look-up (owner's decisions, 2026-12-25) ----------------------------------------------------------------------------------------------

/** Who the Price Checker is for, as chosen in the set-up. Mirrors the backend PriceCheckerAudience; keep in sync. Hiding the other screens is only ever for `customers` or `both`. */
export type PriceCheckerAudience = 'customers' | 'staff' | 'both';

/** Whether a shopper's Price Checker shows only the look-up: the company's choice (GET `kiosk`, read with the look-up right alone). Mirrors PriceCheckerKioskDto. */
export interface PriceCheckerKioskDto {
  readonly hideScreens: boolean;
}

/** PUT `setup` (needs `pricelookup.manage`). `audience` may be left out (the server then counts it as customers): the switch on the look-up screen only flips the hiding. Mirrors PriceCheckerSetupRequest. */
export interface PriceCheckerSetupRequest {
  audience?: PriceCheckerAudience;
  hideScreens: boolean;
}

/** One pair, typed now, of someone who holds `pricelookup.manage`: a staff code and PIN, or an e-mail and password. Same shape as a void's authoriser. */
export interface PriceCheckerCredentials {
  staffCode?: string;
  pin?: string;
  email?: string;
  password?: string;
}

/** POST `kiosk/restore`: the device's own branch and the one pair. Mirrors PriceCheckerRestoreRequest; never signs anyone in. */
export interface PriceCheckerRestoreRequest {
  branchId: string;
  authorizer: PriceCheckerCredentials;
}

export interface PriceCheckerRestoreResultDto {
  /** The name of the person whose details were accepted. */
  readonly restoredBy: string;
}
