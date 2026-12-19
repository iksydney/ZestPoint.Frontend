/**
 * What each kind of activity starts with. The server matches the start of the action's name, one start per filter, so a kind that is written under two names needs the part they share:
 * Purchasing is `purchas`, which is the start of both `purchase.` (orders, goods received, documents, goods without an order) and `purchasing.` (a purchase order's web link, a supplier's payment), and of nothing else.
 * Kept apart from the screen so that `e2e/audit-areas.spec.ts` can read it without the browser.
 */
export const AUDIT_AREAS: readonly [string, string][] = [
  ['', 'Everything'], ['auth.', 'Sign-ins and sessions'], ['pos.order', 'Bills'], ['pos.line', 'Bill items'], ['pos.payment', 'Payments'], ['pos.void', 'Voids'], ['pos.refund', 'Refunds'], ['pos.discount', 'Discounts'], ['pos.shift', 'Shifts and cash'],
  ['pos.tips', 'Tips paid out or donated'], ['pos.receipt', 'Receipts'], ['pos.layby', 'Laybys'], ['pos.', 'Everything at the till'], ['giftcard.', 'Gift cards'], ['inventory.', 'Stock'], ['kitchen.', 'Kitchen and production'], ['purchas', 'Purchasing'],
  ['product.', 'Products'], ['recipe.', 'Recipes'], ['ledger.', 'Ledger'], ['customer', 'Customers'], ['staff.', 'Staff'], ['role.', 'Roles'], ['settings.', 'Settings'], ['branding.', 'Branding'],
  ['company.', 'Company'], ['branch.', 'Branches'], ['sync.operation.discarded', 'Changes discarded on a phone'], ['demo.', 'Demonstration data']
];
