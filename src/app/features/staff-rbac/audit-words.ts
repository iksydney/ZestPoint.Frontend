/**
 * Plain words for the actions of the Activity log, beside the code (the code stays). Kept apart from the screen so that `e2e/audit-areas.spec.ts` can read them without the browser and prove that every action
 * of the families that no kind used to find (FND-346) is read in words.
 *
 * The first block is for the actions that were added with the controls of 2026-12 (a payment with no shift, the cash-out limit, a discount or cash out a supervisor was asked to approve, favourites), for a phone's discard record,
 * and for the ones of 2026-12-14 (a gift card refunded, looked for or reissued at the till, a slip printed, a link switched off, a batch undone, a new phone and the 90 days), and for those of the second-person batch
 * (the limit, goods or stock waiting for a second person, and the other settings that came with it). The second block is the families that had no kind of their own in the filter (FND-346, 2026-12-20).
 */
export const ACTION_WORDS: Readonly<Record<string, string>> = {
  'pos.payment.taken_without_shift': 'A payment was taken with no shift open',
  'pos.shift.cash_out_unauthorised': 'A cash out above the limit was recorded with nobody\'s approval',
  'pos.discount.authorisation_refused': 'A supervisor\'s approval of a discount was refused',
  'pos.shift.cash_out_authorisation_refused': 'A supervisor\'s approval of a cash out was refused',
  'settings.favourite_items.changed': 'Use of favourite items was switched on or off',
  'settings.cash_out_limit.changed': 'The cash-out limit was changed',
  'sync.operation.discarded': 'A phone threw away changes it could not send',
  'auth.phone.signed_in': 'Someone signed in on a phone (newPhone says whether it was a phone they had not used before)',
  'auth.session.phone_ceiling': 'A phone\'s sign-in was ended because it reached its 90 days: the person signs in again',
  'giftcard.cancelled_by_refund': 'A gift card was cancelled because the money paid for it was refunded',
  'giftcard.looked_up': 'A customer\'s lost gift card was looked for at the till (how many were found, never a code)',
  'giftcard.cancelled_reissued': 'A gift card was cancelled and issued again on a new card (who asked and who approved it are in the details)',
  'giftcard.authorisation_refused': 'A manager\'s details for finding or reissuing a gift card were refused',
  'giftcard.slip_printed': 'A gift card slip was reported printed (the card, how many copies and the printer; never the code)',
  'kitchen.production.undone': 'A batch was undone: its ingredients went back into stock and its portions came off the shelf',
  'pos.receipt.link_switched_off': 'The web link of a receipt was switched off for good',
  'purchasing.order.link_switched_off': 'The web link of a purchase order was switched off for good',
  'settings.second_person_limit.changed': 'The second-person limit was changed',
  'settings.table_menu_stock.changed': 'Showing stock on the table menu was switched on or off',
  'settings.message_retention.changed': 'How long the words of sent messages are kept was changed',
  'settings.screen_capture.changed': 'Blocking screenshots and screen recording on phones was switched on or off',
  'purchase.direct.waiting': 'Goods booked without an order were sent for a second person to confirm',
  'purchase.direct.confirmed': 'Goods booked without an order were confirmed by a second person and booked into stock',
  'purchase.direct.refused': 'Goods booked without an order were turned down by a second person (nothing was booked)',
  'purchase.direct.cancelled': 'Goods booked without an order were taken back by the person who made them',
  'purchase.direct.expired': 'Goods booked without an order were let go: nobody confirmed them in 7 days',
  'purchase.direct.second_person_refused': 'A second person\'s confirmation of goods booked without an order was refused',
  'inventory.adjustment.second_person_refused': 'A second person\'s confirmation of a stock adjustment was refused',
  'inventory.adjustment.expired': 'A stock adjustment waiting for a second person was let go: nobody confirmed it in 7 days',

  // Goods out with agents (consignment.)
  'consignment.agent.created': 'An agent who takes goods on consignment was added',
  'consignment.agent.updated': 'An agent who takes goods on consignment was changed',
  'consignment.sent': 'Goods were sent out to an agent on consignment',
  'consignment.sold': 'An agent\'s sale of consigned goods was recorded, as a bill',
  'consignment.sale_cancelled': 'A recorded sale of consigned goods was cancelled',
  'consignment.returned': 'Consigned goods came back from an agent',

  // Daily summary (daily_summary.)
  'daily_summary.settings.changed': 'The daily summary\'s set-up was changed (on or off, the time it is sent, sending it after the last shift closes)',
  'daily_summary.recipient.added': 'A person was added to those who receive the daily summary',
  'daily_summary.recipient.changed': 'What a person receives of the daily summary was changed',
  'daily_summary.recipient.removed': 'A person was taken off the daily summary',
  'daily_summary.built': 'A day\'s summary was built',
  'daily_summary.sent': 'The daily summary was sent (the details say how many messages)',

  // Loss prevention (loss_prevention.)
  'loss_prevention.rule.changed': 'A loss-prevention rule was switched on or off, or its limit or weight was changed',
  'loss_prevention.alerts.raised': 'New loss-prevention alerts were raised (the details say how many)',
  'loss_prevention.alert.reviewed': 'A loss-prevention alert was reviewed (the details say the outcome)',

  // Messages (messages.)
  'messages.test_sent': 'A test message was sent to try a channel',
  'messages.retry': 'A message that had failed was put back to be sent again',

  // Getting started (onboarding.)
  'onboarding.step.completed': 'A step of the getting-started list was completed',
  'onboarding.completed': 'The getting-started list was completed',

  // Prices and price lists (prices.)
  'prices.changed': 'A price was changed from now on',
  'prices.scheduled': 'A price change was set for a later date',
  'prices.cancelled': 'A price change that had not started yet was cancelled',
  'prices.availability': 'Items were switched on or off for sale at a branch',
  'prices.list_created': 'A price list was made',
  'prices.list_updated': 'A price list was changed',
  'prices.list_branches': 'The branches that use a price list were set',

  // Printers (printers.)
  'printers.created': 'A printer was added',
  'printers.updated': 'A printer was changed',

  // Reports exported (report.)
  'report.exported': 'A report was exported to a file (the details say which report and how many rows)',

  // Preparation stations (stations.)
  'stations.created': 'A preparation station was added',
  'stations.updated': 'A preparation station was changed',

  // Subscription (subscription.)
  'subscription.plan.changed': 'The company\'s plan was changed',
  'subscription.downgrade.scheduled': 'A move to a smaller plan was set for the end of the paid period',
  'subscription.cancel.requested': 'The subscription was set to end at the end of the paid period',
  'subscription.resumed': 'A subscription that was set to end was kept going',
  'subscription.payment-method.updated': 'The payment method of the subscription was changed',
  'subscription.payment.taken': 'A payment for the subscription was taken',

  // Support tickets (support.)
  'support.ticket.created': 'A support ticket was opened',
  'support.ticket.replied': 'A reply was added to a support ticket by the company',
  'support.ticket.closed': 'A support ticket was closed by the company',

  // Tables and table ordering (tables., tableorder.)
  'tables.created': 'A table was added',
  'tables.updated': 'A table was changed',
  'tables.code_replaced': 'A table\'s QR code was replaced',
  'tables.qr_viewed': 'A table\'s QR code was looked at',
  'tableorder.requested': 'A guest at a table asked for an order from the table menu',
  'tableorder.accepted': 'A table order a guest asked for was accepted and made a bill',
  'tableorder.declined': 'A table order a guest asked for was declined (the details say why)',

  // Tax rates (tax.)
  'tax.rates.initialised': 'The company\'s tax rates were set up for the first time',
  'tax.rates.ticks_converted': 'Items that carried the old tax-exempt tick were given the Exempt rate',
  'tax.rate.created': 'A tax rate was added',
  'tax.rate.updated': 'A tax rate was changed',
  'tax.rate.version_added': 'A new version of a tax rate\'s percentage was added',
  'tax.rate.version_cancelled': 'A version of a tax rate\'s percentage that had not started yet was cancelled',
  'tax.rate.branch_version_added': 'A branch\'s own percentage for a tax rate was added',
  'tax.rate.branch_version_cancelled': 'A branch\'s own percentage for a tax rate that had not started yet was cancelled',
  'tax.rate.deactivated': 'A tax rate was switched off',
  'tax.rate.deleted': 'A tax rate was deleted',
  'tax.default.changed': 'The default tax rate was changed',

  // Rights given to ready-made roles once, when a rule changed (roles.)
  'roles.accountant_rights_granted': 'The ready-made Accountant role was given a right it did not have before, once, when the rule changed (the roles are in the details)',
  'roles.ledger_rights_granted': 'The ready-made Accountant role was given the right to post to the ledger, once, when the rule changed (the roles are in the details)',
  'roles.manager_rights_granted': 'The ready-made manager roles were given rights they did not have before, once, when the rule changed (the roles are in the details)',
  'roles.shift_rights_granted': 'Roles that sell were given the rights to start and close their own shift, once, when the rule changed (the roles are in the details)',

  // Done on the company by the ZestPoint team (platform.)
  'platform.access.rule-set': 'ZestPoint\'s team set an access rule for the company: a screen or button allowed or withheld (the details say which, and why)',
  'platform.access.rule-revoked': 'ZestPoint\'s team took an access rule away',
  'platform.access.module-granted': 'ZestPoint\'s team gave the company a module (the details say until when, and why)',
  'platform.access.module-reverted': 'ZestPoint\'s team took a module it had given back to what the plan holds',
  'platform.access.application-granted': 'ZestPoint\'s team gave the company a whole application\'s modules',
  'platform.access.application-reverted': 'ZestPoint\'s team took the modules it had given back to what the plan holds',
  'platform.entitlement.override': 'ZestPoint\'s team set a feature of the plan to another mode (full, read-only or locked) for the company',
  'platform.entitlement.override-cleared': 'ZestPoint\'s team removed such a change: the feature follows the plan again',
  'platform.messages.requeued': 'ZestPoint\'s team put the company\'s failed messages back to be sent again (the details say how many)',
  'platform.support.assigned': 'ZestPoint\'s team gave a support ticket of the company to a person',
  'platform.support.status': 'ZestPoint\'s team changed the status of a support ticket of the company',
  'platform.support.priority': 'ZestPoint\'s team changed the priority of a support ticket of the company',
  'platform.support.replied': 'ZestPoint\'s team replied to a support ticket of the company',
  'platform.support.note': 'ZestPoint\'s team added a note to a support ticket that only they can read',
  'platform.user.deactivate': 'ZestPoint\'s team switched a person\'s access off (the reason is in the details)',
  'platform.user.reactivate': 'ZestPoint\'s team switched a person\'s access on again (the reason is in the details)',
  'platform.user.unlock': 'ZestPoint\'s team unlocked a person\'s account (the reason is in the details)',
  'platform.user.revoke-sessions': 'ZestPoint\'s team signed a person out everywhere (the reason is in the details)',
  'platform.user.send-reset': 'ZestPoint\'s team sent a person a link to set up their access again (the reason is in the details)'
};
