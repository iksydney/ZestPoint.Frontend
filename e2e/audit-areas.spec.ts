import { expect, test } from '@playwright/test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { apiProject } from './e2e-database';
import { AUDIT_AREAS } from '../src/app/features/staff-rbac/audit-areas';
import { ACTION_WORDS } from '../src/app/features/staff-rbac/audit-words';

/**
 * W13, FND-342: the Activity log's kind of activity "Purchasing" used to filter on `purchasing.`, which finds only a purchase order's web link and a supplier's payment; the actions the server writes for orders, goods received,
 * documents and goods without an order all start `purchase.`, so no kind found them. The server matches the start of the name, one start per filter, so Purchasing is now `purchas`, the part both names share.
 * W14, FND-346: the families of action that no kind found (goods out with agents, the daily summary, loss prevention, messages, getting started, what ZestPoint's team does, prices, printers, reports exported, stations, the subscription,
 * support tickets, tables and table ordering, tax rates, and the rights given to ready-made roles) have a kind and plain words, and the backend's own source is read, so a NEW action the server writes with no kind fails here.
 * This test needs no browser: it reads the list the screen is built from (`audit-areas.ts`), the words (`audit-words.ts`) and the action names the server writes. The lists below are the actions at backend commit 8f06ede (B11);
 * the last test reads the backend source itself (the sibling backend repository, or the copy the run points at with ZESTPOINT_E2E_API_PROJECT).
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

/**
 * W14, FND-346: the actions that no kind found at commit 8f06ede, with the kind that finds each now. W13 listed 43 of them from the names written as plain text in a call; a fuller reading of the source (names chosen
 * by a condition, names held in constants, names with a hyphen, and the five a person's access gets from ZestPoint's team) found 81, because the tax rates' eleven, the rights given to ready-made roles (four) and
 * the dynamic names had been missed. Each is found by exactly the kind named for its family.
 */
const FAMILIES: readonly (readonly [string, string])[] = [
  ['consignment.', 'Goods out with agents'], ['daily_summary.', 'Daily summary'], ['loss_prevention.', 'Loss prevention'], ['messages.', 'Messages'], ['onboarding.', 'Getting started'],
  ['platform.', 'Done by the ZestPoint team'], ['prices.', 'Prices and price lists'], ['printers.', 'Printers'], ['report.', 'Reports exported'], ['roles.', 'Roles'], ['stations.', 'Preparation stations'],
  ['subscription.', 'Subscription'], ['support.', 'Support tickets'], ['tableorder.', 'Tables and table ordering'], ['tables.', 'Tables and table ordering'], ['tax.', 'Tax rates']
];

const FORMER_UNLISTED = `
consignment.agent.created consignment.agent.updated consignment.returned consignment.sale_cancelled consignment.sent consignment.sold daily_summary.built daily_summary.recipient.added
daily_summary.recipient.changed daily_summary.recipient.removed daily_summary.sent daily_summary.settings.changed loss_prevention.alert.reviewed loss_prevention.alerts.raised loss_prevention.rule.changed
messages.retry messages.test_sent onboarding.completed onboarding.step.completed platform.access.application-granted platform.access.application-reverted platform.access.module-granted
platform.access.module-reverted platform.access.rule-revoked platform.access.rule-set platform.entitlement.override platform.entitlement.override-cleared platform.messages.requeued platform.support.assigned
platform.support.note platform.support.priority platform.support.replied platform.support.status platform.user.deactivate platform.user.reactivate platform.user.revoke-sessions platform.user.send-reset
platform.user.unlock prices.availability prices.cancelled prices.changed prices.list_branches prices.list_created prices.list_updated prices.scheduled printers.created printers.updated report.exported
roles.accountant_rights_granted roles.ledger_rights_granted roles.manager_rights_granted roles.shift_rights_granted stations.created stations.updated subscription.cancel.requested
subscription.downgrade.scheduled subscription.payment-method.updated subscription.payment.taken subscription.plan.changed subscription.resumed support.ticket.closed support.ticket.created
support.ticket.replied tableorder.accepted tableorder.declined tableorder.requested tables.code_replaced tables.created tables.qr_viewed tables.updated tax.default.changed
tax.rate.branch_version_added tax.rate.branch_version_cancelled tax.rate.created tax.rate.deactivated tax.rate.deleted tax.rate.updated tax.rate.version_added tax.rate.version_cancelled
tax.rates.initialised tax.rates.ticks_converted
`.split(/\s+/).filter(Boolean);

/** The kinds of activity (not "Everything") whose filter finds this action. */
const kindsOf = (code: string): string[] => AUDIT_AREAS.filter(([prefix]) => prefix !== '' && code.startsWith(prefix)).map(([, name]) => name);

const familyOf = (code: string): string => FAMILIES.find(([prefix]) => code.startsWith(prefix))?.[1] ?? '';

test.describe('The Activity log kinds of activity (W13, W14)', () => {
  test('Purchasing finds the purchase actions of both names, and its filter finds nothing that is not a purchase action', () => {
    expect(PURCHASE.length, 'the list holds both names').toBeGreaterThan(25);
    for (const code of PURCHASE) expect(kindsOf(code), `${code} is found by Purchasing`).toContain('Purchasing');
    expect(PURCHASE.some((c) => c.startsWith('purchase.')) && PURCHASE.some((c) => c.startsWith('purchasing.'))).toBe(true);
    const purchasing = AUDIT_AREAS.filter(([, name]) => name === 'Purchasing');
    expect(purchasing, 'one kind called Purchasing').toHaveLength(1);
    const prefix = purchasing[0][0];
    for (const code of [...COVERED, ...FORMER_UNLISTED]) expect(code.startsWith(prefix), `${code} is not a purchase action, so Purchasing must not find it`).toBe(false);
  });

  test('no other kind lost an action: every action that had a kind still has one, and the ones the filters find are the ones before', () => {
    for (const code of COVERED) expect(kindsOf(code).length, `${code} is found by a kind of activity`).toBeGreaterThan(0);
    // The kinds that were there before W14 find exactly what they found before the change: the start of each is untouched (a rename of a start would lose its actions), except Roles, which is now the start both
    // `role.` and `roles.` share. The kinds W14 adds come after them, each with a start of its own.
    const before = ['auth.', 'pos.order', 'pos.line', 'pos.payment', 'pos.void', 'pos.refund', 'pos.discount', 'pos.shift', 'pos.tips', 'pos.receipt', 'pos.layby', 'pos.', 'giftcard.', 'inventory.', 'kitchen.',
      'product.', 'recipe.', 'ledger.', 'customer', 'staff.', 'role', 'settings.', 'branding.', 'company.', 'branch.', 'sync.operation.discarded', 'demo.'];
    const added = ['stations.', 'prices.', 'table', 'tax.', 'printers.', 'messages.', 'consignment.', 'daily_summary.', 'loss_prevention.', 'onboarding.', 'report.', 'subscription.', 'support.', 'platform.'];
    const now = AUDIT_AREAS.map(([prefix]) => prefix).filter((p) => p !== '' && !p.startsWith('purchas'));
    expect(now).toEqual([...before, ...added]);
    // A start used by two kinds would make one of them unreachable in the list.
    expect(new Set(AUDIT_AREAS.map(([prefix]) => prefix)).size, 'every kind has its own start').toBe(AUDIT_AREAS.length);
    expect(new Set(AUDIT_AREAS.map(([, name]) => name)).size, 'every kind has its own name').toBe(AUDIT_AREAS.length);
  });

  test('every action FND-346 listed (the ones no kind found) is found by the kind named for its family and by no other, and is read in plain words', () => {
    // Replaces "the actions that no kind finds yet are the ones FND-346 lists": the lists were of what was missing; now they are what each family's kind must find.
    expect(FORMER_UNLISTED.length, 'the list holds all that were missing').toBe(81);
    for (const code of FORMER_UNLISTED) {
      const family = familyOf(code);
      expect(family, `${code} belongs to a family the test knows`).not.toBe('');
      expect(kindsOf(code), `${code} is found by ${family} and by no other kind`).toEqual([family]);
      const words: string | undefined = ACTION_WORDS[code];
      expect(words, `${code} has its plain words in audit-words.ts`).toBeTruthy();
      expect((words ?? '').includes(code), `the words of ${code} are words, not the code`).toBe(false);
    }
    // Every family has a kind, and the kind's start is the one the server filters on.
    for (const [prefix, name] of FAMILIES) {
      const kind = AUDIT_AREAS.find(([, n]) => n === name);
      expect(kind, `${name} is in the list of kinds`).toBeTruthy();
      expect(prefix.startsWith(kind![0]), `${name} starts ${kind![0]}, which ${prefix} begins with`).toBe(true);
    }
  });

  test('the backend source holds no action that no kind finds: a new kind of activity written by the server is caught here', () => {
    const root = backendRoot();
    if (root === null) {
      expect(process.env['ZESTPOINT_SKIP_BACKEND_SCAN'], 'the backend source is not beside this repository (or at ZESTPOINT_E2E_API_PROJECT); set ZESTPOINT_SKIP_BACKEND_SCAN=1 only when it truly is not there').toBe('1');
      return;
    }
    const { codes, prefixes } = scanBackend(root);
    // The reading must not rot: it has to find the actions the earlier readings found, among them the ones written by a condition, a constant and a dynamic name.
    expect(codes.size, 'the scan reads the names the server writes').toBeGreaterThan(250);
    for (const known of ['pos.order.created', 'purchase.order.created', 'tax.rate.created', 'tax.rate.deactivated', 'roles.shift_rights_granted', 'subscription.plan.changed', 'stations.updated', 'platform.access.rule-set'])
      expect(codes.has(known), `the scan found ${known} (written by a name, a constant or a condition)`).toBe(true);
    expect([...prefixes], 'the one dynamic name').toContain('platform.user.');
    const missing = [...codes].sort().filter((c) => kindsOf(c).length === 0);
    expect(missing, `these actions are found by no kind of activity: add a kind to audit-areas.ts (the server matches the start of the name) and their words to audit-words.ts`).toEqual([]);
    for (const p of prefixes) expect(kindsOf(`${p}x`).length, `${p}... (a name made at run time) is found by a kind of activity`).toBeGreaterThan(0);
    // Words for what the kinds of W14 hold: every action of those families that the server writes has them.
    const wordless = [...codes].filter((c) => familyOf(c) !== '' && !ACTION_WORDS[c]).sort();
    expect(wordless, 'these actions have no plain words in audit-words.ts').toEqual([]);
  });
});

/** The backend repository's folder: two levels above the API project the run uses (the sibling repository, or the copy ZESTPOINT_E2E_API_PROJECT points at). Null when it is not there. */
function backendRoot(): string | null {
  const root = dirname(dirname(apiProject()));
  return existsSync(join(root, 'ZestPoint.Service')) ? root : null;
}

const SKIP = new Set(['Migrations', '_archive', 'ZestPoint.Tests', 'bin', 'obj', '.git', 'node_modules', 'App_Data', 'logs', '.vs']);

function csFiles(dir: string, into: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP.has(e.name)) csFiles(join(dir, e.name), into); } else if (e.name.endsWith('.cs')) into.push(join(dir, e.name));
  }
  return into;
}

/** The text of the first argument of the call whose opening bracket was just before `from`: up to the first comma outside brackets and strings. */
function firstArgument(text: string, from: number): string {
  let depth = 0;
  let inString = false;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) { if (depth === 0) return text.slice(from, i); depth--; } else if (c === ',' && depth === 0) return text.slice(from, i);
  }
  return text.slice(from);
}

const LITERAL = /"([a-z_][a-z_-]*(?:\.[a-z_][a-z_-]*)+)"/g;

/**
 * Every action name the server writes to a company's audit log: the first argument of every `Record(` in the backend's source, read as a name written in the call (one or several, as in a condition), a name held in a
 * constant (`const string ...Action = "..."`, found by its name, in the same file first), a name set in a variable of the same file, and a name made at run time (`$"platform.user.{action}"`, read as its start).
 * The operator's own log (`PlatformAuditOps.Record(_db, ...)`) is not a company's and is left out.
 */
function scanBackend(root: string): { codes: Set<string>; prefixes: Set<string> } {
  const files = csFiles(root).map((path) => ({ path, text: readFileSync(path, 'utf8') }));
  const constants = new Map<string, Set<string>>();
  const constantsIn = new Map<string, Map<string, string>>();
  for (const f of files) {
    const own = new Map<string, string>();
    for (const m of f.text.matchAll(/const\s+string\s+(\w+)\s*=\s*"([^"]*)"/g)) {
      own.set(m[1], m[2]);
      if (!constants.has(m[1])) constants.set(m[1], new Set());
      constants.get(m[1])!.add(m[2]);
    }
    constantsIn.set(f.path, own);
  }
  const codes = new Set<string>();
  const prefixes = new Set<string>();
  const take = (s: string): void => { if (/^[a-z_][a-z_-]*(\.[a-z_][a-z_-]*)+$/.test(s)) codes.add(s); };
  for (const f of files) {
    for (const call of f.text.matchAll(/\.Record\(/g)) {
      const arg = firstArgument(f.text, call.index! + call[0].length).trim();
      if (arg === '_db' || arg === 'db') continue;
      for (const m of arg.matchAll(/\$"([a-z_][a-z_.-]*\.)\{/g)) prefixes.add(m[1]);
      for (const m of arg.matchAll(LITERAL)) take(m[1]);
      for (const token of arg.match(/[A-Za-z_]\w*/g) ?? []) {
        const own = constantsIn.get(f.path)!.get(token);
        if (own !== undefined) take(own);
        else for (const v of constants.get(token) ?? []) take(v);
      }
      if (/^[a-z_]\w*$/.test(arg)) {
        // A name held in a variable: the names the same file sets it to.
        for (const a of f.text.matchAll(new RegExp(`\\b${arg}\\s*=\\s*([^;]*);`, 'g'))) for (const m of a[1].matchAll(LITERAL)) take(m[1]);
      }
    }
  }
  return { codes, prefixes };
}
