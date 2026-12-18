/**
 * Point-of-sale, catalogue and inventory contracts. These MIRROR the backend view models (ZestPoint.Data/ViewModel/PosModels.cs,
 * CatalogModels.cs, InventoryModels.cs); change both together (constitution Article 4). Enums travel as their names.
 */
import type { IssuedGiftCardDto, OrderGiftCardDto } from './gift-card.model';
import type { BranchRoundingDto, PackageTaxPartDto, PriceDifferenceDto, RefundTaxRowDto, TaxInfoDto, TaxSummaryRowDto } from './tax.model';
import { PagedResult } from './staff.model';

export type { PagedResult };

export type OrderKind = 'Tab' | 'Table' | 'WalkUp' | 'Takeaway';
export type OrderStatus = 'Open' | 'PartiallyPaid' | 'Paid' | 'Voided' | 'Merged' | 'Refunded';
export type LineStatus = 'Active' | 'Voided';
export type PaymentMethod = 'Cash' | 'Card' | 'Transfer' | 'Other' | 'Points' | 'GiftCard';
export type PaymentStatus = 'Pending' | 'Succeeded' | 'Failed' | 'Reversed';
export type VoidRequestStatus = 'Pending' | 'Approved' | 'Rejected';
export type StockUnit = 'Milliliter' | 'Gram' | 'Each';
export type InventoryItemKind = 'Ingredient' | 'FinishedGood';
export type StockMovementType =
  | 'Opening' | 'Receipt' | 'Sale' | 'SaleReversal' | 'Adjustment' | 'Waste' | 'Spillage' | 'Breakage'
  | 'TransferOut' | 'TransferIn' | 'Return' | 'AuditCorrection' | 'ConsignmentOut' | 'ConsignmentReturn';
export type PurchaseOrderStatus = 'Draft' | 'Submitted' | 'Approved' | 'PartiallyReceived' | 'Received' | 'Cancelled';
export type MeasurementSource = 'Scale' | 'Manual' | 'Demo';
export type VarianceSeverity = 'None' | 'Warning' | 'Investigate' | 'Escalate';
export type AuditKind = 'Manual' | 'Weighed';
export type AuditStatus = 'Open' | 'Completed';

// ---- Settings ---------------------------------------------------------------------------------

export interface CompanySettingsDto {
  /** A mirror of the default rate (its name and percentage now): the fields old clients read. The default rate itself is `defaultTaxRateId` / `defaultTax`. */
  taxName: string;
  taxRatePercent: number;
  /** Prices include tax unless an item says otherwise (an item's own choice is `pricesIncludeTax` on its card). */
  taxInclusive: boolean;
  /** The company's default tax rate: what an item with no rate of its own is charged. Sent on a save to choose another; left out, the default stays. */
  defaultTaxRateId?: string | null;
  /** The default rate as it is now, with its next change. Read only: a save ignores it. */
  defaultTax?: TaxInfoDto;
  varianceWarnPercent: number;
  varianceInvestigatePercent: number;
  varianceEscalatePercent: number;
  discountApprovalPercent: number;
  cashVarianceReviewThreshold: number;
  requireOpenShiftToSell: boolean;
  /** A refund that pays cash out of a drawer needs the person to have a shift open (so the cash that goes back is counted in their drawer). Optional in a save: left out keeps it. */
  requireOpenShiftToRefundCash?: boolean;
  /** Branch managers may set their own branch's prices and what it sells. Off: only head office does. */
  branchManagersMaySetPrices?: boolean;
  /** The till lists the items marked Favourite first, and the stock card shows the Favourite box. Off unless the company switches it on. Optional in a save: left out keeps it. */
  useFavouriteItems?: boolean;
  /** Cash taken out of a drawer for MORE than this needs a supervisor's approval at the till (the amount in the company's currency). Null: no limit, as every company starts. Optional in a save: left out or null keeps it. */
  cashOutSupervisorLimit?: number | null;
  /**
   * Goods booked without an order and stock added by an adjustment worth MORE than this wait for a second person to confirm (the value before discount and tax, at the higher of the typed cost and the item's average cost).
   * Null: nobody is asked, as every company starts. 0: every booking waits. Optional in a save: left out keeps it; `clearSecondPersonLimit` takes it away.
   */
  secondPersonLimit?: number | null;
  /** The guests' table-ordering menu carries a quiet mark on an item that is out of stock or running low (information only). Off unless the company switches it on. Optional in a save: left out keeps it. */
  showStockOnTableMenu?: boolean;
  /** Days the words of a SENT message are kept; then only the words go (who, when and what became of it stay). 0 keeps them for ever, otherwise 30 to 3650. Starts at 90. Optional in a save: left out keeps it. */
  messageBodyRetentionDays?: number;
  /** The phone app does not allow screenshots, screen recordings or the app-switcher picture. Off unless the company switches it on. The website only holds the switch. Optional in a save: left out keeps it. */
  blockScreenCapture?: boolean;
  /** What one loyalty point is worth when spent as money off a bill. 0: points cannot be spent. */
  pointValue?: number;
  /** The least that can be spent at once, in points, and the most of a bill (percent) that points may pay for. */
  minRedeemPoints?: number;
  maxRedeemPercent?: number;
  /** How many months a gift card lasts from the day it is sold. 0: it never expires. */
  giftCardExpiryMonths?: number;
  /** Ordering from a table's QR code works only while the table has a bill open. */
  tableOrderingNeedsOpenBill?: boolean;
  adjustmentApprovalAboveValue: number | null;
  expiryWarningDays: number;
  allowCashPayments: boolean;
  allowCardPayments: boolean;
  allowTransferPayments: boolean;
  currencyCode: string;
  paymentProvider: string;
  paymentProviderIsDemo: boolean;
  /** The bar man method is on: Send hands items to a bar man and stock is deducted when the bar man dispatches them. */
  barManMethodEnabled: boolean;
  /** Layby rules: least first payment (percent of the total), days a layby may run, what is kept on cancelling (percent of what was paid). */
  laybyMinDepositPercent: number;
  laybyDays: number;
  laybyCancelFeePercent: number;
  /** True for a bar-type business; only these can switch the method on. */
  barManMethodAvailable: boolean;
  rowVersion: string;
}

/** What a save sends. `clearCashOutSupervisorLimit` takes the cash-out limit away (a number or null in `cashOutSupervisorLimit` only keeps or sets it); with a limit in the same save the server refuses. */
export type UpdateCompanySettingsRequest = Omit<CompanySettingsDto, 'currencyCode' | 'paymentProvider' | 'paymentProviderIsDemo' | 'barManMethodAvailable' | 'defaultTax'> & { clearCashOutSupervisorLimit?: boolean; clearSecondPersonLimit?: boolean };

// ---- Catalogue --------------------------------------------------------------------------------

export interface CategoryDto { id: string; name: string; sortOrder: number; isActive: boolean; isDemo: boolean }

export interface ModifierDto { id: string; name: string; priceDelta: number; inventoryItemId: string | null; quantity: number; isActive: boolean }

export interface ProductDto {
  id: string;
  categoryId: string | null;
  categoryName: string | null;
  name: string;
  sku: string | null;
  barcode: string | null;
  description: string | null;
  price: number;
  isActive: boolean;
  isFavorite: boolean;
  isDemo: boolean;
  inventoryItemId: string | null;
  stockPerSale: number;
  hasRecipe: boolean;
  /** The linked stock item carries serial numbers: the till asks for the unit's serial and sells one unit per line. */
  tracksSerials: boolean;
  /**
   * Sale rules of the linked stock item (stock card). `price` is what the till charges now: the special while its period runs, else the
   * regular price. The server enforces every one of these; the till follows them so the person is not surprised by a refusal.
   */
  regularPrice?: number;
  onSpecial?: boolean;
  specialEndsAtUtc?: string | null;
  taxExempt?: boolean;
  /**
   * The rate and mode the product is sold at (the item's own, else the company's default), the percentage in force now at the branch the list was asked for, and the next change, so a till that
   * is offline over a change can apply it by its own clock. For a package it is the line's own treatment (the default); `package.parts` holds the shares. The server decides when the bill arrives.
   */
  tax?: TaxInfoDto | null;
  blockQtyFractions?: boolean;
  editQtyOnSales?: boolean;
  blockDiscount?: boolean;
  minimumPrice?: number | null;
  /** The item's own discount in force now (0 or absent = none): the till takes this percentage off `price` by itself, never below the minimum price. */
  discountPercent?: number;
  /** Other ways this product is sold (a case of 12), each priced at the item's price times what it holds. */
  sellingUnits?: SellingUnitDto[];
  /** Set when the product is a package: price is the total of its contents and stock comes from the contents. */
  package?: ProductPackageDto | null;
  modifiers: ModifierDto[];
  available: number | null;
  rowVersion: string;
}

export interface PackagePartDto { name: string; quantity: number }

/** A package as the till needs it. The three amounts are per one package and are zero unless `mixed`: the part of its price that is tax exempt, allows no discount, or both. */
export interface ProductPackageDto {
  contents: PackagePartDto[];
  mixed: boolean;
  splitExempt: number;
  splitNoDiscount: number;
  splitExemptNoDiscount: number;
  /** The same shares by tax group, each with its own rate and mode (per one package). A client that reads this ignores the three amounts above. */
  parts?: PackageTaxPartDto[];
}

/** A content row on the stock card's Package content tab. Prices are null for people who may not see selling prices. */
export interface PackageContentDto {
  contentItemId: string;
  name: string;
  sku: string | null;
  quantity: number;
  isPackage: boolean;
  unitPrice: number | null;
  lineValue: number | null;
  taxExempt: boolean;
  blockDiscount: boolean;
  problem: string | null;
}

/** An item's package content; `price` is what the package sells for now (the total of its contents). */
export interface PackageDto {
  inventoryItemId: string;
  contents: PackageContentDto[];
  price: number | null;
  problem: string | null;
  usedIn: { itemId: string; name: string }[];
}

export interface SavePackageRequest { contents: { contentItemId: string; quantity: number }[] }

/** A selling unit of an item (the Unit of Measure tab of the stock card). It has no price or stock of its own. */
export interface SellingUnitDto {
  id: string;
  inventoryItemId: string;
  name: string;
  /** How many base units one of these holds. */
  size: number;
  barcode: string | null;
  isActive: boolean;
  /** What one unit costs at the till now; null where prices are not shown. */
  price: number | null;
}

export interface SaveSellingUnitRequest { name: string; size: number; barcode: string | null; isActive: boolean }

export interface SaveProductRequest {
  categoryId: string | null;
  name: string;
  sku: string | null;
  barcode: string | null;
  description: string | null;
  price: number;
  isActive: boolean;
  isFavorite: boolean;
  inventoryItemId: string | null;
  stockPerSale: number;
  modifiers: { id: string | null; name: string; priceDelta: number; inventoryItemId: string | null; quantity: number; isActive: boolean }[];
  rowVersion: string | null;
}

export interface RecipeIngredientDto {
  /** 1 to 100: how much of what is bought is usable once trimmed (tomato 85). The quantity is the usable amount; the shelf gives up more. */
  usablePercent?: number;
  inventoryItemId: string;
  itemName: string;
  unit: StockUnit;
  quantity: number;
  substituteItemId: string | null;
  substituteRatio: number | null;
}

export interface RecipeDto {
  id: string;
  productId: string;
  version: number;
  isCurrent: boolean;
  notes: string | null;
  dateCreated: string;
  ingredients: RecipeIngredientDto[];
  costPerUnit: number;
}

export interface SaveRecipeRequest {
  notes: string | null;
  ingredients: { inventoryItemId: string; quantity: number; usablePercent?: number | null; substituteItemId: string | null; substituteRatio: number | null }[];
}

// ---- Orders -----------------------------------------------------------------------------------

export interface AppliedModifierDto { id: string; name: string; priceDelta: number }

export interface OrderLineDto {
  id: string;
  /** The station this line goes to or went to, when the company uses stations. */
  stationName?: string | null;
  /** Still waiting on a station that holds payment: the bill cannot be paid until it is made. */
  holdsPayment?: boolean;
  /** Stock for this line has left the shelf (at Send, or when its station marked it ready). */
  stockDeducted?: boolean;
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  seat: number | null;
  serialNumber?: string | null;
  notes: string | null;
  modifiers: AppliedModifierDto[];
  modifierTotal: number;
  /** Everything taken off the line: the item's own discount (itemDiscountPerUnit times the quantity) plus any discount given at the till. */
  discountAmount: number;
  /** The item's own discount (stock card), fixed when the line was added: the percentage, and what it takes off one unit. */
  itemDiscountPercent?: number;
  itemDiscountPerUnit?: number;
  lineTotal: number;
  status: LineStatus;
  /** The company tax is not charged on this line. */
  taxExempt?: boolean;
  /** The rate and mode this line was taxed at, copied when it was added so a later change of the rate never touches it. Absent on a line from before rates, which is taxed at the bill's own old rate. */
  tax?: TaxInfoDto | null;
  /** The unit price was the item's special price when the line was added. */
  onSpecial?: boolean;
  /** The item blocks discounts: none on this line, and a whole-bill discount skips it. */
  blockDiscount?: boolean;
  /** Set when the line sells a selling unit (a case): quantity counts units, each holding unitSize base units. */
  sellingUnitId?: string | null;
  unitSize?: number | null;
  /** Set when the line sells a package: its contents as sold, and the tax / discount split of its price when they are mixed. */
  package?: ProductPackageDto | null;
  /** True once the line has been sent (to the bar man, for a company that uses the bar man method). */
  confirmed: boolean;
  voidReason: string | null;
  voidPending: boolean;
  /** Bar man method only: where the line is at the bar. Absent or null when it never went to the bar (or was sent offline and has not synced). */
  barState?: BarLineState | null;
  /** The bar man's reason when barState is CantMake. */
  barNote?: string | null;
}

/**
 * Who authorises a void, proving it for that void: a staff code and PIN, OR an email and password (exactly one pair). Mirrors
 * VoidAuthorizationRequest in the API. Sent with the void and kept nowhere on the device.
 */
export interface VoidAuthorizer {
  staffCode?: string;
  pin?: string;
  email?: string;
  password?: string;
}

// ---- Bar man method (mirrors BarOrderDto and friends in the API's PosModels.cs) ---------------

export type BarLineState = 'Waiting' | 'Preparing' | 'Ready' | 'Collected' | 'CantMake';
export type BarOrderStatus = 'New' | 'Taken' | 'Ready' | 'Collected' | 'CantMake' | 'Cancelled';
export type BarItemStatus = 'Pending' | 'Done' | 'CantMake' | 'Cancelled';

export interface BarOrderItemDto {
  id: string;
  orderLineId: string;
  productName: string;
  quantity: number;
  seat: number | null;
  notes: string | null;
  modifiers: string[];
  status: BarItemStatus;
  cantMakeReason: string | null;
  acknowledged: boolean;
  /** The station ticked this item off as made. */
  prepared?: boolean;
  /** The stock item behind the ticket's product; null for a product with no single item. A server that does not send it (an older one) leaves it out. */
  inventoryItemId?: string | null;
  /**
   * The item is sold in whole units only (its "Block qty fractions" setting, read when the list is read): the server refuses a hand-back of part of a unit, and the Can't make box says so before it
   * sends one. False for an item that allows fractions, and when left out.
   */
  blockQtyFractions?: boolean;
}

/** What one press of Send handed to the bar, with the bill it belongs to as it is now. */
export interface BarOrderDto {
  id: string;
  branchId: string;
  /** The station this ticket is for (null only for tickets from before stations). */
  stationId?: string | null;
  stationName?: string | null;
  /** The screen the ticket's station is shown on; null only for tickets from before stations. */
  stationScreen?: StationScreen | null;
  orderId: string;
  orderNumber: number;
  orderKind: OrderKind;
  label: string | null;
  tableLabel: string | null;
  customerName: string | null;
  orderNotes: string | null;
  status: BarOrderStatus;
  requestedByMembershipId: string;
  requestedByName: string;
  sentAtUtc: string;
  takenByMembershipId: string | null;
  takenByName: string | null;
  takenAtUtc: string | null;
  readyAtUtc: string | null;
  collectedAtUtc: string | null;
  /** For the attendant: ready to collect, or an item cannot be made and they have not confirmed seeing that. */
  needsAttention: boolean;
  items: BarOrderItemDto[];
}

/** The live notice: ids only. The order itself is then read through the API. */
export interface BarOrderNotice {
  barOrderId: string;
  branchId: string;
  change: 'sent' | 'taken' | 'released' | 'cant_make' | 'ready' | 'collected' | 'cancelled';
}

export interface PaymentDto {
  id: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  tipAmount: number;
  cashTendered: number | null;
  changeGiven: number | null;
  provider: string;
  providerReference: string | null;
  failureReason: string | null;
  isDemo: boolean;
  completedAtUtc: string | null;
  refunded: number;
  /** Offline cash only: the part of `amount` that was more than the server's total for the bill, so it was applied to nothing and is owed back to the customer. `amount` is the cash taken, whole. */
  owedBack?: number;
  /** The part of `refunded` that was tax. */
  refundedTax?: number;
  /** A card or transfer that was typed in with no signal at a company whose provider only records them: nothing was checked with the terminal. Read from the payment each time a receipt is opened, here and by its web link. */
  recordedOffline?: boolean;
}

/** How a phone reaches a printer, the language it speaks, whose handheld a built-in printer is, and what a printer is for. Mirrors the backend enums. */
export type PrinterKind = 'Network' | 'Bluetooth' | 'Handheld';
export type PrinterLanguage = 'EscPos' | 'Tspl' | 'Zpl';
export type HandheldMake = 'Sunmi';
export type PrinterPurpose = 'Receipts' | 'Reports' | 'Labels' | 'Kitchen';

/** A printer the company's phones print to (backend section 48). The server only keeps the list: a phone talks to the printer. */
export interface PrinterDto {
  id: string;
  /** The branch it is at; null for every branch. */
  branchId: string | null;
  branchName: string | null;
  name: string;
  kind: PrinterKind;
  language: PrinterLanguage;
  /** Network printers: the address and port the phone connects to. */
  host: string | null;
  port: number | null;
  /** Bluetooth printers: the name to look for among paired devices. */
  deviceName: string | null;
  handheldMake: HandheldMake | null;
  /** 58 or 80 for a receipt printer; the width of a label for a label printer. */
  paperWidthMm: number;
  labelHeightMm: number | null;
  purposes: PrinterPurpose[];
  /** For a printer with the Kitchen purpose: the stations whose tickets it prints. Empty: it prints no station's tickets. */
  stationIds: string[];
  isActive: boolean;
  sortOrder: number;
  notes: string | null;
}

/** The screen a station's tickets are worked on: the Bar Orders screen or the Kitchen Display. Each station is on exactly one of them (backend section 63). */
export type StationScreen = 'BarOrders' | 'KitchenDisplay';

/** A preparation station (bar, kitchen, grill) and how it behaves. */
export interface StationDto {
  id: string;
  name: string;
  /** Where this station's tickets are worked, as the company CHOSE it: Bar Orders or the Kitchen Display. Kept even while the plan cannot honour it. */
  screen: StationScreen;
  /** Where its tickets really show: the choice, except that a plan without the Kitchen display module keeps every station on Bar Orders. */
  screenInEffect: StationScreen;
  /** The choice is the Kitchen Display but the plan lacks the module, so the tickets show on Bar Orders; the choice is kept for when the plan has it. */
  screenHeldByPlan: boolean;
  /** The choice is the Kitchen Display and the plan has the module, but an operator access rule withholds the screen from the company, so the tickets show on Bar Orders until it is lifted. Never true together with `screenHeldByPlan`. */
  screenHeldByAccess: boolean;
  /** The bill cannot be paid until this station has marked its items ready. */
  holdsPayment: boolean;
  /** Stock leaves when the station marks the items ready; otherwise when the bill is sent. */
  stockWhenReady: boolean;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  /** Minutes a ticket may wait before the kitchen display shows it amber, then red. */
  amberMinutes: number;
  redMinutes: number;
  /** Minutes an order may stay untaken before the people who may approve voids at the branch are told ("An order has waited N minutes at the Bar"). 0: off. Starts at 10. */
  waitingNoticeMinutes?: number;
  groupCount: number;
  itemCount: number;
  /** Whether the signed-in person's roles work at this station (a role that lists none works at every one). */
  worksHere: boolean;
}

/** What a kitchen screen shows: the tickets still to make, and the ones just made that can still be called back. */
export interface KitchenBoardDto {
  queue: BarOrderDto[];
  recent: BarOrderDto[];
}

/** A table at a branch, and how many bills are running at it now. */
export interface TableDto {
  id: string;
  branchId: string;
  name: string;
  area: string | null;
  seats: number;
  isActive: boolean;
  sortOrder: number;
  openBills: number;
  /** Orders and calls from the table's QR code that nobody has answered yet. */
  pendingRequests?: number;
}

export interface OrderDto {
  /** The branch table this bill is for, when it is one of the branch's list. */
  tableId?: string | null;
  id: string;
  branchId: string;
  number: number;
  kind: OrderKind;
  status: OrderStatus;
  label: string | null;
  tableLabel: string | null;
  customerName: string | null;
  /** The customer record on the bill, if one was chosen (separate from the free-text name). */
  customerId?: string | null;
  customer?: { id: string; number: number; name: string; phone: string; pointsBalance: number; hasRedemptionCode?: boolean } | null;
  /** Set when the bill came from an agent's report of consignment goods sold: its items and prices are fixed. */
  consignmentSaleId?: string | null;
  /** Set when the bill is a layby: its items are fixed and it is paid in parts. */
  layby?: { id: string; number: number; status: 'Active' | 'Completed' | 'Cancelled'; dueDate: string; minimumDeposit: number } | null;
  /** Loyalty points the lines on the bill are worth; the customer gets them when the bill is paid in full. */
  pointsOnBill?: number;
  /** Points this bill has given its customer so far. */
  pointsEarned?: number;
  /** Points the customer has spent as money off this bill (less any given back on refunds). */
  pointsSpent?: number;
  /** A gift card sale: what the card is worth (in the total, never in the subtotal). Such a bill holds the card and nothing else. */
  giftCardAmount?: number;
  giftCard?: OrderGiftCardDto | null;
  /** Only on the response that issued a card: the code is in here, once. Never kept on the device. */
  issuedGiftCards?: IssuedGiftCardDto[] | null;
  notes: string | null;
  ownerMembershipId: string;
  ownerName: string | null;
  taxName: string;
  taxRatePercent: number;
  taxInclusive: boolean;
  currencyCode: string;
  subtotal: number;
  discountTotal: number;
  orderDiscount: number;
  taxTotal: number;
  /** The part of `taxTotal` that is already inside the prices; the rest is added on top. A bill from before this was recorded says the whole tax when its own tax was inclusive, else 0. */
  taxIncludedTotal?: number;
  /** What the branch's rounding of the total added (+) or took off (-): the "Rounding" line. 0 unless the branch rounds the total to 0.05, 0.10, 0.50 or 1.00. */
  roundingAdjustment?: number;
  /** The branch's rounding rule as it was when this bill was opened; a bill from before the rule is the standard one. */
  rounding?: BranchRoundingDto;
  /** The bill's tax by rate. Empty for a bill from before rates that has not been changed since: its single tax line is `taxName` and `taxTotal`. */
  taxSummary?: TaxSummaryRowDto[];
  tipAmount: number;
  total: number;
  amountPaid: number;
  refundedTotal: number;
  /** A shortfall a manager forgave on this bill: it counts as paid when `amountPaid` plus this reaches the total. */
  writtenOff?: number;
  /** Where an offline cash payment on this bill differed from what the server worked the bill out to (the server's total is the price of record). */
  priceDifferences?: PriceDifferenceDto[];
  /** The tax the refunds so far have given back, in all and by rate. */
  refundedTax?: number;
  refundTaxes?: RefundTaxRowDto[];
  /** The tip the refunds so far have given back, and what is left of `refundedTotal` once the tax and the tip are taken out: the goods' share, which is all that net sales deduct. */
  refundedTip?: number;
  refundedGoods?: number;
  /** The slip (credit note) of every refund on the bill, oldest first. A refund made before slips existed has none listed. A colleague who may not hold the bill's receipt gets each slip without its link. */
  refundSlips?: RefundSlipDto[];
  /** Only in the answer to a refund: the slip of that refund (a refund asked for again with its key gets the first one's), to print and share. */
  refundSlip?: RefundSlipDto | null;
  /** Every refund that went through on the bill, oldest first (a failed one is not listed), so a refund made before slips existed can ask for its slip. Left out by a server before 2026-12-01. */
  refunds?: OrderRefundDto[];
  balance: number;
  openedAtUtc: string;
  closedAtUtc: string | null;
  mergedIntoOrderId: string | null;
  lines: OrderLineDto[];
  payments: PaymentDto[];
  hasPendingVoids: boolean;
  /** Bar man method: a supervisor or administrator allowed payment on this bill before the bar confirmed it. */
  paymentUnlocked?: boolean;
  /** A waiter asked a cashier to take payment on this bill (the phone app's "Ask for payment"): when, and who. Null when nobody has. The website does not show it yet. */
  paymentRequestedAtUtc?: string | null;
  paymentRequestedByName?: string | null;
  rowVersion: string;
}

/** An order as the POS holds it: the server's view plus what is still waiting to sync. */
export interface LocalOrder extends OrderDto {
  /** True while the order (or a change to it) has not been confirmed by the server yet. */
  pendingSync: boolean;
  /** Offline-created orders have no server number until they sync. */
  numberPending: boolean;
}

export interface OrderSummaryDto {
  id: string;
  branchId: string;
  number: number;
  kind: OrderKind;
  status: OrderStatus;
  label: string | null;
  tableLabel: string | null;
  customerName: string | null;
  ownerMembershipId: string;
  /** Whose bill it is, so a till can say "Tunde's bill" without opening it. */
  ownerName?: string | null;
  total: number;
  balance: number;
  itemCount: number;
  openedAtUtc: string;
  /** A waiter asked a cashier to take payment on this bill: when, and who. Null when nobody has. The website does not show it yet. */
  paymentRequestedAtUtc?: string | null;
  paymentRequestedByName?: string | null;
}

export interface SplitPreviewDto { balance: number; shares: number[] }

export interface VoidRequestDto {
  id: string;
  orderId: string;
  orderNumber: number;
  lineId: string | null;
  lineName: string | null;
  reason: string;
  status: VoidRequestStatus;
  requestedByMembershipId: string;
  dateCreated: string;
}

/** One refund on a bill: enough to ask for its slip (`GET orders/{id}/refunds/{refundId}/slip`). `hasSlip` is false only for a refund made before slips existed and not yet asked for. */
export interface OrderRefundDto { id: string; amount: number; madeAtUtc: string; hasSlip: boolean }

/**
 * The slip (credit note) of one refund: a snapshot made when the refund was made, like a receipt. Mirrors the backend's `RefundSlipDto`. `shareToken` is the secret of its web link (the page is
 * /rs/{shareToken}); it is null once a manager switched the link off (`linkSwitchedOff`) and also for a colleague who may read the bill but not hold its slips. `reason` is not on the public page.
 */
export interface RefundSlipDto {
  id: string;
  number: number;
  refundId: string;
  orderNumber: number;
  issuedAtUtc: string;
  companyName: string;
  shortName: string;
  initialsFallback: string;
  logoUrl: string | null;
  tagline: string | null;
  header: string | null;
  footer: string | null;
  currencyCode: string;
  timeZoneId: string;
  branchName: string;
  label: string | null;
  servedBy: string | null;
  reason: string | null;
  /** What was refunded and how it divides: `goods + tax + tip = amount`. */
  amount: number;
  goods: number;
  tax: number;
  tip: number;
  /** The tax this refund gave back, by rate. Empty for a bill with no tax. */
  taxByRate: RefundTaxRowDto[];
  /** How the bill was paid for (Cash, Card, Transfer, Points, GiftCard) and, in words, how the money went back. */
  method: string;
  howItWentBack: string;
  paidOutInCash: boolean;
  giftCardLast4: string | null;
  refundedBy: string;
  approvedBy: string | null;
  billTotal: number;
  refundedSoFar: number;
  shareToken: string | null;
  linkSwitchedOff: boolean;
}

export interface ReceiptLineDto { name: string; quantity: number; unitPrice: number; lineTotal: number; modifiers: string[]; contents?: PackagePartDto[] }

export interface ReceiptDto {
  id: string;
  number: number;
  orderNumber: number;
  issuedAtUtc: string;
  /** Loyalty: the customer on the bill, what this bill earned them and their balance; absent when no customer was chosen. */
  loyaltyCustomer?: string | null;
  pointsEarned?: number | null;
  pointsSpent?: number | null;
  pointsBalance?: number | null;
  companyName: string;
  shortName: string;
  initialsFallback: string;
  logoUrl: string | null;
  tagline: string | null;
  header: string | null;
  footer: string | null;
  currencyCode: string;
  timeZoneId: string;
  branchName: string;
  label: string | null;
  servedBy: string | null;
  lines: ReceiptLineDto[];
  subtotal: number;
  discounts: number;
  taxName: string;
  taxRatePercent: number;
  taxInclusive: boolean;
  tax: number;
  /** The tax by rate as the bill had it when the receipt was issued, and their totals. Empty on a receipt issued before rates: it shows the single tax line above. */
  taxSummary?: TaxSummaryRowDto[];
  taxNet?: number;
  taxGross?: number;
  /** The part of `tax` that is already inside the prices. */
  taxIncluded?: number;
  /** The "Rounding" line: what the branch's rounding of the total added or took off. 0 when the branch does not round. */
  roundingAdjustment?: number;
  tip: number;
  total: number;
  payments: PaymentDto[];
  change: number;
  printCount: number;
  isDemoPayment: boolean;
  /**
   * Cash an offline till took above what the server worked the bill out to, owed back to the customer (the whole payment on a bill that came to nothing). 0 almost always. A receipt is the snapshot
   * made when it was first opened EXCEPT for this and `shortfallForgiven`: the server reads both again from the bill each time the receipt is opened, here and by its web link (FND-272c).
   */
  cashOwedBack?: number;
  /** True when any payment on the bill was typed in offline and not checked with the terminal (the receipt says so beside the payment). */
  recordedOffline?: boolean;
  /** The balance a manager forgave after an offline cash payment fell short: read again from the bill each time the receipt is opened, so a forgiveness made after the receipt was first opened is on it. 0 almost always. */
  shortfallForgiven?: number;
  /** The secret of the receipt's web link: the page is /r/{shareToken}. Absent on a receipt read before links existed; null once a manager switched the link off. */
  shareToken?: string | null;
  /** A manager switched the receipt's link off (for good: no link expires, and a switched-off one is never made again). `shareToken` is null then. */
  linkSwitchedOff?: boolean;
}

export interface PayRequest {
  method: PaymentMethod;
  amount: number;
  tip: number;
  cashTendered: number | null;
  /**
   * Cash payments sent through the sync: the total the till showed for the bill before the tip typed with this payment (the bill's `total` as the till has it, including any tip already on the bill).
   * The server never charges it; it lets the server tell a till that charged LESS than the server's total from an ordinary part payment, and flag it for a manager.
   */
  totalSeen?: number | null;
  token: string | null;
  /** Points only: the customer's own four-digit code, or (for a customer with no code) a supervisor's credentials. */
  customerCode?: string | null;
  authorizer?: VoidAuthorizer | null;
  /** Gift card only: the card's code, typed or scanned. Sent to be checked, kept nowhere. */
  giftCardCode?: string | null;
  idempotencyKey: string;
  rowVersion: string | null;
}

// ---- Offline sync -----------------------------------------------------------------------------

export type SyncKind =
  | 'order.create' | 'order.line.add' | 'order.line.update' | 'order.line.remove' | 'order.confirm'
  | 'order.discount' | 'order.tip' | 'payment.cash' | 'stock.adjust' | 'measurement.add' | 'stocktake.counts'
  | 'shift.open' | 'shift.cash_movement' | 'shift.close';

export interface SyncOperationDto { clientOperationId: string; kind: SyncKind; payload: unknown; createdAtUtc: string }

export interface SyncOperationResultDto {
  clientOperationId: string;
  kind: SyncKind;
  outcome: 'applied' | 'duplicate' | 'rejected';
  code: string | null;
  message: string | null;
  result: unknown;
}

// ---- Inventory --------------------------------------------------------------------------------

export interface SupplierDto { id: string; name: string; contactName: string | null; email: string | null; phone: string | null; address: string | null; paymentTermsDays: number; isActive: boolean; isDemo: boolean; code?: string | null; taxId?: string | null; repName?: string | null; creditLimit?: number | null }

export interface SaveSupplierRequest { name: string; contactName: string | null; email: string | null; phone: string | null; address?: string | null; paymentTermsDays?: number; isActive: boolean; taxId?: string | null; repName?: string | null; creditLimit?: number | null }

export interface InventoryItemDto {
  id: string;
  name: string;
  sku: string | null;
  kind: InventoryItemKind;
  baseUnit: StockUnit;
  containerSize: number | null;
  tareGrams: number | null;
  densityGPerMl: number | null;
  minimumLevel: number;
  reorderLevel: number;
  targetDaysOfStock: number;
  /** Null when the signed-in role may not see costs. */
  averageCost: number | null;
  lastPurchaseCost: number | null;
  supplierId: string | null;
  tracksBatches: boolean;
  tracksSerials: boolean;
  groupId: string | null;
  groupName: string | null;
  barcode: string | null;
  description: string | null;
  purchaseUnitName: string | null;
  purchaseUnitSize: number | null;
  reorderQuantity: number;
  targetStock: number | null;
  listedOnWebStore: boolean;
  /** On the menu customers see when they scan the code on their table. */
  onCustomerMenu?: boolean;
  productId: string | null;
  sellingPrice: number | null;
  /**
   * What one sale of the menu item the card edits takes from stock; 0 = sold without counting stock (a sale does not lower what is held); null when no menu item sells the item (a server that does
   * not send it means the same). Not a price: every person who may read the item has it.
   */
  stockPerSale?: number | null;
  /** The menu item is a favourite on the till; null when no menu item sells the item. */
  isFavorite?: boolean | null;
  /** The menu item is made from a recipe: its stock is its ingredients', so the item's own quantity on hand is not what is sold. False when no menu item sells the item. */
  hasRecipe?: boolean;
  tradePrice?: number | null;
  wholesalePrice?: number | null;
  // ---- Stock card. Price fields are null without the selling-price right, cost fields without the cost right.
  resellerPrice?: number | null;
  bundlePrice?: number | null;
  specialPrice?: number | null;
  /** UTC on the wire; the card shows and takes them in the company's time zone. */
  specialFromUtc?: string | null;
  specialToUtc?: string | null;
  /** Taken off the price at the till by itself. The dates are optional: without them it always applies. */
  discountPercent?: number | null;
  discountFromUtc?: string | null;
  discountToUtc?: string | null;
  minimumPrice?: number | null;
  suggestedRetailPrice?: number | null;
  specialCost?: number | null;
  /** yyyy-MM-dd */
  specialCostFrom?: string | null;
  specialCostTo?: string | null;
  blockQtyFractions?: boolean;
  useScale?: boolean;
  printOnInvoice?: boolean;
  editQtyOnSales?: boolean;
  blockDiscount?: boolean;
  /** The old tick. It is true exactly when the item has the Exempt rate; the card shows the rate (`taxRateId`) and no longer offers the tick. */
  taxExempt?: boolean;
  /** The item's tax rate from the company's list; null: the company's default rate. */
  taxRateId?: string | null;
  taxRateName?: string | null;
  /** Whether this item's price includes its tax; null: as the company says (Settings). */
  pricesIncludeTax?: boolean | null;
  pointsValue?: number;
  /** The item's own ledger accounts; null = as its stock group says, else the company's Sales / Stock account. */
  salesAccountId?: string | null;
  purchaseAccountId?: string | null;
  /** Where this item is prepared, overriding its stock group's station; null = as the group says. */
  stationId?: string | null;
  /** The station the item really goes to: its own, else its stock group's (a group with none follows its nearest parent), else null. The company's default station is not applied here. */
  effectiveStationId?: string | null;
  effectiveStationName?: string | null;
  /** The item names no station of its own and the effective one comes from its stock group. */
  stationInherited?: boolean;
  /** Days the item keeps once it arrives or is made: receiving fills its expiry date from this. Setting it makes the item keep batches. */
  shelfLifeDays?: number | null;
  /** Warn this many days before a batch expires; null = a day for an item with a shelf life, else the company's own warning days. */
  expiryAlertDays?: number | null;
  /** How many portions one batch gives, for an item made in batches (its ingredients are the batch recipe); null = not made in batches. */
  portionsPerBatch?: number | null;
  userPrompt?: string | null;
  notes?: string | null;
  onSpecial?: boolean;
  /** The item's own discount is in force right now. */
  discountLive?: boolean;
  hasPicture?: boolean;
  /** The item has package content: it holds no stock and sells for the total of its contents. */
  isPackage?: boolean;
  /** What customers are waiting for on sales back orders. */
  salesBackOrderQuantity?: number;
  /** What is held for customers on active laybys: still counted, not available to sell. */
  onLaybyQuantity?: number;
  /** What agents are holding on consignment: off the shelf, still the company's. */
  consignmentOutQuantity?: number;
  /** Filled when one item is read (the card); absent in lists. */
  onOrderQuantity?: number | null;
  lastSoldAtUtc?: string | null;
  lastReceiptAtUtc?: string | null;
  lastOrderedAtUtc?: string | null;
  isActive: boolean;
  isDemo: boolean;
  onHand: number;
  stockValue: number | null;
  lastMeasured: number | null;
  lastMeasuredAtUtc: string | null;
  belowMinimum: boolean;
  belowReorder: boolean;
  rowVersion: string;
}

export interface SaveInventoryItemRequest {
  name: string;
  sku: string | null;
  kind: InventoryItemKind;
  baseUnit: StockUnit;
  containerSize: number | null;
  tareGrams: number | null;
  densityGPerMl: number | null;
  minimumLevel: number;
  reorderLevel: number;
  targetDaysOfStock: number;
  averageCost: number;
  supplierId: string | null;
  tracksBatches: boolean;
  tracksSerials?: boolean;
  groupId?: string | null;
  barcode?: string | null;
  description?: string | null;
  purchaseUnitName?: string | null;
  purchaseUnitSize?: number | null;
  reorderQuantity?: number;
  targetStock?: number | null;
  listedOnWebStore?: boolean;
  onCustomerMenu?: boolean;
  sellingPrice?: number | null;
  /** What one sale takes from stock; 0 = sold without counting stock (0 to 1,000,000). Send it to change it, leave it out to keep what the menu item has. Needs the product-management right, otherwise ignored. */
  stockPerSale?: number;
  /** The menu item is a favourite on the till. Send it to change it, leave it out to keep what the menu item has. Needs the product-management right, otherwise ignored. */
  isFavorite?: boolean;
  tradePrice?: number | null;
  wholesalePrice?: number | null;
  // ---- Stock card. Price fields are null without the selling-price right, cost fields without the cost right.
  resellerPrice?: number | null;
  bundlePrice?: number | null;
  specialPrice?: number | null;
  /** UTC on the wire; the card shows and takes them in the company's time zone. */
  specialFromUtc?: string | null;
  specialToUtc?: string | null;
  /** Taken off the price at the till by itself. The dates are optional: without them it always applies. */
  discountPercent?: number | null;
  discountFromUtc?: string | null;
  discountToUtc?: string | null;
  minimumPrice?: number | null;
  suggestedRetailPrice?: number | null;
  specialCost?: number | null;
  /** yyyy-MM-dd */
  specialCostFrom?: string | null;
  specialCostTo?: string | null;
  blockQtyFractions?: boolean;
  useScale?: boolean;
  printOnInvoice?: boolean;
  editQtyOnSales?: boolean;
  blockDiscount?: boolean;
  /** The old tick, for clients that do not know rates. The card does not send it: it sends `taxRateId`, which the server believes whatever this says. */
  taxExempt?: boolean;
  /** Sent on every save of the card. Null: the company's default rate. Left out: the item keeps the rate it has. */
  taxRateId?: string | null;
  /** Sent on every save of the card. Null: as the company says. Left out: the item keeps what it has. */
  pricesIncludeTax?: boolean | null;
  pointsValue?: number;
  /** The item's own ledger accounts; null = as its stock group says, else the company's Sales / Stock account. */
  salesAccountId?: string | null;
  purchaseAccountId?: string | null;
  /** Where this item is prepared, overriding its stock group's station; null = as the group says. */
  stationId?: string | null;
  /** Days the item keeps once it arrives or is made: receiving fills its expiry date from this. Setting it makes the item keep batches. */
  shelfLifeDays?: number | null;
  /** Warn this many days before a batch expires; null = a day for an item with a shelf life, else the company's own warning days. */
  expiryAlertDays?: number | null;
  /** How many portions one batch gives, for an item made in batches (its ingredients are the batch recipe); null = not made in batches. */
  portionsPerBatch?: number | null;
  userPrompt?: string | null;
  notes?: string | null;
  /** Cost of the most recent purchase; applied only with the cost right. */
  lastCost?: number | null;
  isActive: boolean;
  rowVersion: string | null;
}

export interface MovementDto {
  id: string;
  branchId: string;
  inventoryItemId: string;
  itemName: string;
  type: StockMovementType;
  quantityDelta: number;
  balanceAfter: number;
  unitCost: number | null;
  occurredAtUtc: string;
  actorMembershipId: string | null;
  referenceType: string | null;
  referenceId: string | null;
  reasonNote: string | null;
  reversesMovementId: string | null;
}

export interface AdjustStockRequest {
  branchId: string;
  inventoryItemId: string;
  type: StockMovementType;
  quantity: number;
  direction: 'up' | 'down' | null;
  reason: string;
  idempotencyKey: string;
}

export interface BatchDto {
  id: string;
  branchId: string;
  inventoryItemId: string;
  itemName: string;
  lotCode: string;
  expiryDate: string | null;
  quantityRemaining: number;
  expired: boolean;
  expiringSoon: boolean;
}

export interface PurchaseOrderLineDto {
  id: string;
  inventoryItemId: string;
  itemName: string;
  unit: StockUnit;
  quantityOrdered: number;
  quantityReceived: number;
  unitCost: number;
}

export interface PurchaseOrderDto {
  id: string;
  number: number;
  branchId: string;
  supplierId: string | null;
  supplierName: string;
  status: PurchaseOrderStatus;
  isSuggested: boolean;
  suggestionReason: string | null;
  notes: string | null;
  approvedByMembershipId: string | null;
  approvedAtUtc: string | null;
  dateCreated: string;
  totalCost: number;
  expectedDeliveryDate: string | null;
  lines: PurchaseOrderLineDto[];
  rowVersion: string;
}

export interface SavePurchaseOrderRequest {
  branchId: string;
  supplierId: string;
  notes: string | null;
  expectedDeliveryDate?: string | null;
  /** One key per intended order: sending it twice returns the first draft. */
  idempotencyKey?: string;
  lines: { inventoryItemId: string; quantity: number; unitCost: number }[];
  rowVersion: string | null;
}

export interface TransferStockRequest {
  fromBranchId: string;
  toBranchId: string;
  notes: string | null;
  lines: { inventoryItemId: string; quantity: number }[];
  idempotencyKey: string;
}

export interface MeasurementDto {
  id: string;
  clientId: string;
  inventoryItemId: string;
  itemName: string;
  source: MeasurementSource;
  deviceId: string | null;
  stationId: string | null;
  isStable: boolean;
  grossGrams: number | null;
  tareGrams: number | null;
  netGrams: number | null;
  densityGPerMl: number | null;
  measuredQuantity: number;
  expectedQuantity: number;
  variance: number;
  variancePercent: number | null;
  severity: VarianceSeverity;
  operatorMembershipId: string;
  measuredAtUtc: string;
  note: string | null;
}

export interface AuditDto {
  id: string;
  number: number;
  branchId: string;
  kind: AuditKind;
  status: AuditStatus;
  stationId: string | null;
  shiftLabel: string | null;
  notes: string | null;
  startedByMembershipId: string;
  startedAtUtc: string;
  completedAtUtc: string | null;
  measurements: MeasurementDto[];
}

export interface AddMeasurementRequest {
  clientId: string;
  inventoryItemId: string;
  source: MeasurementSource;
  deviceId: string | null;
  stationId: string | null;
  isStable: boolean;
  grossGrams: number | null;
  tareGrams: number | null;
  manualQuantity: number | null;
  note: string | null;
  measuredAtUtc: string | null;
}

export interface VarianceDto {
  id: string;
  branchId: string;
  auditId: string;
  inventoryItemId: string;
  itemName: string;
  expectedQuantity: number;
  measuredQuantity: number;
  variance: number;
  variancePercent: number | null;
  severity: VarianceSeverity;
  source: MeasurementSource;
  stationId: string | null;
  shiftLabel: string | null;
  operatorMembershipId: string;
  measuredAtUtc: string;
  reviewed: boolean;
  reviewNote: string | null;
}

export interface UsageRowDto {
  inventoryItemId: string;
  itemName: string;
  unit: StockUnit;
  onHand: number;
  expectedConsumption: number;
  actualDepletion: number;
  averageDailyUsage: number;
  daysRemaining: number | null;
  low: boolean;
}

export interface VarianceSummaryRowDto { key: string; count: number; totalVariance: number; averagePercent: number; escalations: number }

