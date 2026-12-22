/**
 * What each kind of activity starts with. The server matches the start of the action's name, one start per filter, so a kind that is written under two names needs the part they share:
 * Purchasing is `purchas`, which is the start of both `purchase.` (orders, goods received, documents, goods without an order) and `purchasing.` (a purchase order's web link, a supplier's payment), and of nothing else.
 * Kept apart from the screen so that `e2e/audit-areas.spec.ts` can read it without the browser.
 * Every action the server writes is found by at least one kind (FND-346): the families that had none (stations, prices, tables and table ordering, messages, goods out with agents, the daily summary, loss prevention, printers, getting started,
 * reports exported, the subscription, support tickets, tax rates, and what ZestPoint's own team does on a company) have theirs, and Roles is `role`, the start of both `role.` (a role made or changed) and `roles.` (rights given to ready-made roles once).
 * `e2e/audit-areas.spec.ts` reads the backend's source for the action names, so a new action with no kind fails there.
 */
export const AUDIT_AREAS: readonly [string, string][] = [
  ['', 'Everything'], ['auth.', 'Sign-ins and sessions'], ['pos.order', 'Bills'], ['pos.line', 'Bill items'], ['pos.payment', 'Payments'], ['pos.void', 'Voids'], ['pos.refund', 'Refunds'], ['pos.discount', 'Discounts'], ['pos.shift', 'Shifts and cash'],
  ['pos.tips', 'Tips paid out or donated'], ['pos.receipt', 'Receipts'], ['pos.layby', 'Laybys'], ['pos.', 'Everything at the till'], ['giftcard.', 'Gift cards'], ['inventory.', 'Stock'], ['kitchen.', 'Kitchen and production'], ['purchas', 'Purchasing'],
  ['product.', 'Products'], ['recipe.', 'Recipes'], ['ledger.', 'Ledger'], ['customer', 'Customers'], ['staff.', 'Staff'], ['role', 'Roles'], ['settings.', 'Settings'], ['branding.', 'Branding'],
  ['company.', 'Company'], ['branch.', 'Branches'], ['sync.operation.discarded', 'Changes discarded on a phone'], ['demo.', 'Demonstration data'],
  ['stations.', 'Preparation stations'], ['prices.', 'Prices and price lists'], ['table', 'Tables and table ordering'], ['tax.', 'Tax rates'], ['printers.', 'Printers'], ['messages.', 'Messages'],
  ['consignment.', 'Goods out with agents'], ['daily_summary.', 'Daily summary'], ['loss_prevention.', 'Loss prevention'], ['onboarding.', 'Getting started'], ['report.', 'Reports exported'],
  ['subscription.', 'Subscription'], ['support.', 'Support tickets'], ['platform.', 'Done by the ZestPoint team']
];
