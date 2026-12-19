import { expect, test } from '@playwright/test';
import { AUDIT_AREAS } from '../src/app/features/staff-rbac/audit-areas';

/**
 * W13, FND-342: the Activity log's kind of activity "Purchasing" used to filter on `purchasing.`, which finds only a purchase order's web link and a supplier's payment; the actions the server writes for orders, goods received,
 * documents and goods without an order all start `purchase.`, so no kind found them. The server matches the start of the name, one start per filter, so Purchasing is now `purchas`, the part both names share.
 * This test needs no browser: it reads the list the screen is built from (`audit-areas.ts`) against the action names the server writes (read from the backend source at commit aae427c, B9: every `Record("...")` with a literal name).
 * Update the three lists when the server writes a new kind of action; the third one is FND-346 (kinds of activity that no filter finds yet) and shrinks when that is fixed.
 */
const PURCHASE = `
purchase.direct.cancelled purchase.direct.confirmed purchase.direct.expired purchase.direct.refused purchase.direct.second_person_refused purchase.direct.waiting
purchase.document.approved purchase.document.cancelled purchase.document.closed_short purchase.document.direct purchase.document.emailed purchase.document.posted
purchase.document.rejected purchase.goods.claim_issued purchase.goods.discrepancy purchase.goods.photo purchase.goods.received purchase.marketrun.photo
purchase.marketrun.recorded purchase.order.approved purchase.order.cancelled purchase.order.created purchase.order.submitted purchase.order.suggested
purchase.order.updated purchasing.order.link_made purchasing.order.link_switched_off purchasing.payment.recorded purchasing.payment.reversed
`.split(/\s+/).filter(Boolean);

const COVERED = `
auth.login.succeeded auth.logout auth.phone.signed_in auth.pin.lockout auth.session.device_mismatch auth.session.phone_ceiling branch.created branch.rounding.changed
branch.updated branding.media.removed branding.media.uploaded branding.published company.profile.updated company.registered customers.created customers.updated
demo.cleared demo.seeded giftcard.cancelled_by_refund giftcard.cancelled_reissued giftcard.code_shown_again giftcard.issued giftcard.looked_up giftcard.sale_started
giftcard.slip_printed inventory.adjustment.cancelled inventory.adjustment.expired inventory.adjustment.requested inventory.adjustment.second_person_refused
inventory.adjustment_reason.saved inventory.alias.added inventory.alias.removed inventory.audit.completed inventory.audit.correction inventory.audit.started
inventory.bin.created inventory.bin.default inventory.bin.moved inventory.bin.updated inventory.global.applied inventory.global.item_changed inventory.group.created
inventory.group.deleted inventory.group.reassigned inventory.group.updated inventory.issue.cancelled inventory.issue.issued inventory.issue.received
inventory.issue.requested inventory.item.created inventory.item.group_followed_menu_item inventory.item.package_changed inventory.item.picture_removed
inventory.item.picture_set inventory.item.unit_removed inventory.item.updated inventory.items.imported inventory.labels.generated inventory.measurement.added
inventory.serial.changed inventory.serial.registered inventory.stock.adjusted inventory.stocktake.cancelled inventory.stocktake.counted inventory.stocktake.created
inventory.stocktake.reconciled inventory.stocktake.started inventory.stocktake.submitted inventory.transfer inventory.variance.reviewed kitchen.batch_recipe.saved
kitchen.foodcost.target_set kitchen.production.recorded kitchen.production.undone ledger.entry.posted ledger.entry.reversed ledger.lock.changed pos.back_order.cancelled
pos.back_order.created pos.back_order.supplied pos.bar_order.cant_make pos.bar_order.collected pos.bar_order.ready pos.bar_order.recalled pos.bar_order.released
pos.bar_order.sent pos.bar_order.taken pos.bar_order.taken_over pos.discount.applied pos.giftcard.code_refused pos.layby.cancelled pos.layby.completed pos.layby.started
pos.line.handed_back_changed pos.line.removed pos.line.voided pos.order.confirmed pos.order.created pos.order.customer_set pos.order.merged pos.order.moved
pos.order.split pos.order.transferred pos.order.voided pos.payment.confirmed pos.payment.failed pos.payment.pending pos.payment.provider_error pos.payment.requested
pos.payment.taken pos.payment.unlocked_before_bar pos.points.code_refused pos.price_difference.cleared pos.receipt.issued pos.receipt.link_switched_off
pos.receipt.reprinted pos.refund.failed pos.refund.processed pos.refund.slip_issued pos.refund.slip_link_switched_off pos.shift.cash_movement pos.shift.closed
pos.shift.end_reminder pos.shift.opened pos.sync.price_difference pos.tips.entry_reversed pos.void.approved pos.void.rejected product.archived product.created
product.price.changed product.sale_settings.changed product.updated recipe.saved role.created role.deleted role.duplicated role.permissions.changed role.stations.changed
role.updated settings.bar_man_method.changed settings.branch_prices.changed settings.cash_out_limit.changed settings.favourite_items.changed settings.giftcards.changed
settings.loyalty.changed settings.message_retention.changed settings.operations.updated settings.refund_cash_shift.changed settings.screen_capture.changed
settings.second_person_limit.changed settings.shift_required.changed settings.table_menu_stock.changed settings.table_ordering.changed staff.branches.changed
staff.created staff.credential.removed staff.invite.accepted staff.invite.pin.lockout staff.invite.sent staff.pin.set staff.rfid.set staff.session.revoked
staff.sessions.revoked
`.split(/\s+/).filter(Boolean);

const UNLISTED = `
consignment.returned consignment.sale_cancelled consignment.sent consignment.sold daily_summary.built daily_summary.recipient.removed daily_summary.sent
daily_summary.settings.changed loss_prevention.alert.reviewed loss_prevention.alerts.raised loss_prevention.rule.changed messages.retry messages.test_sent
onboarding.completed onboarding.step.completed platform.entitlement.override platform.messages.requeued platform.support.assigned platform.support.priority
platform.support.status prices.availability prices.cancelled prices.list_branches printers.created printers.updated report.exported stations.created stations.updated
subscription.cancel.requested subscription.downgrade.scheduled subscription.payment.taken subscription.plan.changed subscription.resumed support.ticket.closed
support.ticket.created support.ticket.replied tableorder.accepted tableorder.declined tableorder.requested tables.code_replaced tables.created tables.qr_viewed
tables.updated
`.split(/\s+/).filter(Boolean);

/** The kinds of activity (not "Everything") whose filter finds this action. */
const kindsOf = (code: string): string[] => AUDIT_AREAS.filter(([prefix]) => prefix !== '' && code.startsWith(prefix)).map(([, name]) => name);

test.describe('The Activity log kinds of activity (W13)', () => {
  test('Purchasing finds the purchase actions of both names, and its filter finds nothing that is not a purchase action', () => {
    expect(PURCHASE.length, 'the list holds both names').toBeGreaterThan(25);
    for (const code of PURCHASE) expect(kindsOf(code), `${code} is found by Purchasing`).toContain('Purchasing');
    expect(PURCHASE.some((c) => c.startsWith('purchase.')) && PURCHASE.some((c) => c.startsWith('purchasing.'))).toBe(true);
    const purchasing = AUDIT_AREAS.filter(([, name]) => name === 'Purchasing');
    expect(purchasing, 'one kind called Purchasing').toHaveLength(1);
    const prefix = purchasing[0][0];
    for (const code of [...COVERED, ...UNLISTED]) expect(code.startsWith(prefix), `${code} is not a purchase action, so Purchasing must not find it`).toBe(false);
  });

  test('no other kind lost an action: every action that had a kind still has one, and the ones the filters find are the ones before', () => {
    for (const code of COVERED) expect(kindsOf(code).length, `${code} is found by a kind of activity`).toBeGreaterThan(0);
    // The kinds other than Purchasing find exactly what they found before the change: the start of each is untouched (a rename of a start would lose its actions).
    const before = ['auth.', 'pos.order', 'pos.line', 'pos.payment', 'pos.void', 'pos.refund', 'pos.discount', 'pos.shift', 'pos.tips', 'pos.receipt', 'pos.layby', 'pos.', 'giftcard.', 'inventory.', 'kitchen.',
      'product.', 'recipe.', 'ledger.', 'customer', 'staff.', 'role.', 'settings.', 'branding.', 'company.', 'branch.', 'sync.operation.discarded', 'demo.'];
    const now = AUDIT_AREAS.map(([prefix]) => prefix).filter((p) => p !== '' && !p.startsWith('purchas'));
    expect(now).toEqual(before);
  });

  test('the actions that no kind finds yet are the ones FND-346 lists', () => {
    for (const code of UNLISTED) expect(kindsOf(code), `${code} is found by no kind of activity yet (FND-346); if a kind was added for it, take it out of this list`).toEqual([]);
  });
});
