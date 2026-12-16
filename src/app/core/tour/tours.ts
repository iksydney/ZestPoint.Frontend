/**
 * Every guided tour in the application.
 *
 * RULE (owner, 2026-11-14): the tour is part of the screen it describes. A change that adds, moves, renames or removes a menu entry, a
 * screen, or a control a step points at must update this file in the same commit:
 *   1. fix or add the steps so they describe the screen as it now is;
 *   2. raise that tour's `version` by one;
 *   3. add a `changes` entry for the new version with one or two steps on what is new or has moved. People who already took the tour
 *      are shown only those steps; people who never did get the whole tour as it now stands.
 * Tests hold this up: e2e/tour.spec.ts walks every tour and fails if a step points at something that is not on screen, and
 * ZestPoint.Tests NavigationLayoutParityTests fails if a tour names a screen that does not exist or a change is missing for a version.
 *
 * A step's `target` is a CSS selector. For the frame of the application it is a data-tour attribute; inside a screen it is the
 * data-testid the screen already carries. A step with no target is a card in the middle of the screen.
 */

export interface TourStep {
  /** Stable name of the step inside its tour. */
  readonly id: string;
  readonly target?: string;
  readonly title: string;
  readonly body: string;
  /** The target is in the side menu: on a phone the menu is opened for this step. */
  readonly menu?: boolean;
  /** Not everyone has this (it depends on what the person may do): if it is not on screen the step is simply left out. */
  readonly optional?: boolean;
}

export interface TourChange {
  /** The version of the tour these steps were added for. */
  readonly version: number;
  readonly steps: readonly TourStep[];
}

export interface TourDefinition {
  readonly key: string;
  readonly title: string;
  readonly version: number;
  /** The APP_NAV key of the screen the tour belongs to; none for the tour of the whole application. */
  readonly nav?: string;
  readonly steps: readonly TourStep[];
  /** One entry for every version after the first: what changed, for people who took an earlier version. */
  readonly changes?: readonly TourChange[];
}

export const APP_TOUR = 'app';

export const TOURS: readonly TourDefinition[] = [
  {
    key: APP_TOUR, title: 'Welcome to ZestPoint', version: 9,
    changes: [{ version: 2, steps: [{ id: 'setup', target: '[data-nav^="setup."]', menu: true, optional: true, title: 'Set-up has moved', body: 'Branches, Settings and Branding have left the menu. Things you set up once and change now and then are behind one Set-up entry: branches, tables, settings and your brand, each with a line on what it is for. Search finds them too.' }] }, { version: 3, steps: [{ id: 'head', target: '[data-tour="nav-area-head"]', menu: true, optional: true, title: 'Head Office', body: 'All your branches together: two reports (every branch side by side, and a comparison over time) behind its Reports entry, and Prices and Menus, which has moved here from Stock.' }] }, { version: 4, steps: [{ id: 'notices', target: '[data-testid="notices-bell"]', title: 'Notices', body: 'The new speech-bubble button at the top is where ZestPoint tells you things: alerts, summaries and messages from the system. The number is how many you have not read.' }] }, { version: 5, steps: [{ id: 'setup', target: '[data-nav^="setup."]', menu: true, optional: true, title: 'Printers are in Set-up', body: 'Printers is new under Admin > Set-up: add the receipt, report and label printers your phones print to, once for the company. Every phone at the branch finds them.' }] },
      { version: 6, steps: [{ id: 'kitchen', target: '[data-tour="nav-area-kitchen"]', menu: true, optional: true, title: 'The Kitchen is new', body: 'Kitchen is a new area: record the batches the kitchen makes, ask the store for stock, see what each dish costs and what to prepare. Buying at a market for cash is under Purchasing, and Help now opens the manual.' }] },
      { version: 7, steps: [{ id: 'shift', target: '[data-tour="nav-area-sell"]', menu: true, optional: true, title: 'Your shift is asked for at the till', body: 'You are no longer asked to start your shift when you sign in. Everyone who sells or takes orders (cashiers, waiters, supervisors, managers and the owner) is asked when they open the Point of Sale: count the drawer, type the float and start. Every other screen opens without a shift. After six hours a reminder asks you to end it.' }] },
      { version: 8, steps: [{ id: 'finance', target: '[data-tour="nav-area-finance"]', menu: true, optional: true, title: 'Finance: entries typed by hand, and closing the books', body: 'The ledger is still posted by ZestPoint from sales, payments, deliveries and stock, and now it can also be typed into: opening balances, bank deposits, tax paid, expenses and journals, each with a reason. Under Reports there is a Balance Sheet and an Account Statement, and under Set-up you can close the books up to a date.' }] },
      { version: 9, steps: [{ id: 'taxrates', target: '[data-nav^="setup."]', menu: true, optional: true, title: 'Tax Rates is in Set-up', body: 'The tax you charge is now a list of rates, kept under Admin > Set-up > Tax Rates: each has a percentage that changes from a date you choose, and a branch can have its own. Each item takes one of the rates on its stock card, and the rate items without one follow is chosen in Settings. Rounding is set for each branch on Branches.' }] }],
    steps: [
      { id: 'welcome', title: 'Welcome', body: 'This takes about a minute. It shows where things are; you can leave at any time and take it again from Help.' },
      { id: 'menu', target: '[data-tour="nav"]', menu: true, title: 'The menu', body: 'Everything you can do is here, grouped by the job you are doing. You only see what your role allows. Click an area\'s name to fold it away.' },
      { id: 'sell', target: '[data-tour="nav-area-sell"]', menu: true, optional: true, title: 'Sell', body: 'The till, and starting and ending your day: when you open the till you start your shift with a float, then you sell, then you count the drawer when you finish.' },
      { id: 'customers', target: '[data-tour="nav-area-customers"]', menu: true, optional: true, title: 'Customers', body: 'Customer records and their loyalty points, goods being paid off on layby, and what customers are waiting for.' },
      { id: 'stock', target: '[data-tour="nav-area-stock"]', menu: true, optional: true, title: 'Stock', body: 'The items you sell, their groups and prices, counts and adjustments, where stock is kept, and goods out with agents.' },
      { id: 'kitchen', target: '[data-tour="nav-area-kitchen"]', menu: true, optional: true, title: 'Kitchen', body: 'Batches the kitchen made, stock asked of the store, what each dish costs, and the prep list and kitchen reports.' },
      { id: 'purchasing', target: '[data-tour="nav-area-purchasing"]', menu: true, optional: true, title: 'Purchasing', body: 'Order from suppliers, check deliveries in and record what you pay.' },
      { id: 'finance', target: '[data-tour="nav-area-finance"]', menu: true, optional: true, title: 'Finance', body: 'The ledger. ZestPoint posts most entries by itself from sales, payments and deliveries; a person with the right can also type opening balances, deposits, expenses and journals, each with a reason. The books can be closed up to a date under Set-up.' },
      { id: 'head', target: '[data-tour="nav-area-head"]', menu: true, optional: true, title: 'Head Office', body: 'All your branches together: reports that put every branch side by side and compare them over time, and the prices and menus they share under Set-up.' },
      { id: 'admin', target: '[data-tour="nav-area-admin"]', menu: true, optional: true, title: 'Admin', body: 'Staff and their roles, your subscription and support. Branches, tables, printers, tax rates, settings and your brand are under Set-up.' },
      { id: 'setup', target: '[data-nav^="setup."]', menu: true, optional: true, title: 'Set-up', body: 'Things you set up once and change now and then are behind one Set-up entry: branches, tables, printers, tax rates, settings and your brand, each with a line on what it is for. Search finds them too.' },
      { id: 'reports', target: '[data-nav^="reports."]', menu: true, optional: true, title: 'Reports', body: 'Each area keeps its reports behind one Reports entry: a page listing them, each with a line on what it shows.' },
      { id: 'search', target: '[data-tour="nav-search"]', menu: true, title: 'Search', body: 'The quickest way anywhere: press Ctrl+K (or click here) and type part of a screen\'s or report\'s name.' },
      { id: 'notices', target: '[data-testid="notices-bell"]', title: 'Notices', body: 'The speech-bubble button is where ZestPoint tells you things: alerts, summaries and messages from the system. The number is how many you have not read; open it to read them, or mark them all read.' },
      { id: 'help', target: '[data-tour="help"]', title: 'Help', body: 'Take this tour again, or the tour of the screen you are on, whenever you like, or open the manual: how everything works and connects. When something changes in ZestPoint you will be shown what moved.' },
      { id: 'account', target: '[data-tour="account"]', title: 'You', body: 'Who is signed in on this device. Sign out here when you leave, especially on a shared till.' }
    ]
  },
  {
    key: 'pos', nav: 'pos', title: 'The till', version: 13,
    changes: [{ version: 2, steps: [{ id: 'quantity', target: '[data-testid="current-bill"]', title: 'One row per item', body: 'Adding the same item again now raises the number on its row instead of starting another row. Type the quantity you want in the box between minus and plus. Units already sent stay sent: to take those off, void them.' }] }, { version: 3, steps: [{ id: 'own-bills', target: '[data-testid="bill-list"]', title: 'Whose bill it is', body: 'A bill belongs to whoever opened it. Colleagues can look at it, but only its owner, a supervisor or a manager can change it or take payment. Move / hand over gives a bill to a colleague.' }, { id: 'receipt-send', target: '[data-testid="current-bill"]', title: 'Sending a receipt', body: 'Receipt now prints the receipt by itself and can send it: WhatsApp, e-mail, SMS, the share options of your device, a QR code the customer scans, or a picture to download. Where the bar man method is used, Pay unlocks when the bar marks the order ready.' }] }, { version: 4, steps: [{ id: 'every-item', target: '[data-testid="current-bill"]', title: 'A quantity box on every item', body: 'Every item now has minus, a box to type the number, and plus. Where the same item went to the bar more than once, the row shows one mark with the total, and Void asks how many to take off.' }] }, { version: 5, steps: [{ id: 'pay-several', target: '[data-testid="current-bill"]', title: 'Paying by cash, card and transfer together', body: 'To pay one bill in more than one way, press Pay, then choose Split into 2 parts (or 3, 4, 5). Each part has its own Paid by: cash, card or transfer. Type the amount of each part as the customer is paying it, for example 5,500 cash and 3,000 card: the last part takes whatever is left, so the parts always add up to the balance. Add a part adds another, x removes one, and One payment goes back to a single payment. Confirm records them all together and the receipt lists each one. Friends sharing a bill pay the same way: one part each.' }] }, { version: 6, steps: [{ id: 'points', target: '[data-testid="current-bill"]', optional: true, title: 'Paying with loyalty points', body: 'With a customer on the bill, Pay now offers Points when your company has said what a point is worth. Type how much of the bill to pay with points. The customer types their own four-digit code, or, if they have none yet, a supervisor types their PIN; Set the customer\'s code lets the customer choose one. Points can also be one part of a split payment. No points are earned on the part paid with points, and refunding it gives the points back. Points need a connection.' }] }, { version: 7, steps: [{ id: 'gift-cards', target: '[data-testid="current-bill"]', optional: true, title: 'Gift cards', body: 'Gift card, beside New, sells a card: type what it is worth and who it is for, take payment as usual, and when the bill is paid in full the card\'s code is shown once, to print on a slip. To spend a card, press Pay, choose Gift card, type or scan its code and press Check to see what is left. A card can pay part of a bill, at any branch. Gift cards need a connection.' }] }, { version: 8, steps: [{ id: 'table-requests', target: '[data-testid="table-requests-btn"]', optional: true, title: 'Orders from the tables', body: 'Table requests shows what customers send from the code on their table: orders, and calls for a waiter or the bill. A sound plays when something new arrives. Accept puts the items on the table\'s bill as lines to send (change or remove items first if you need to); Decline gives the customer a reason; Done answers a call. Nothing reaches the kitchen or the bar until you press Send.' }] }, { version: 9, steps: [{ id: 'shift', title: 'Your shift is asked for here', body: 'The till now asks you to start your shift the moment you open it, not when you sign in, and it asks everyone who sells or takes orders: cashiers, waiters, supervisors, managers and the owner. Count the drawer, type the float, tick the box and press Start shift, and the till opens. Someone who may not start a shift is told who to ask. Start / End of Day, in the Sell menu, is where you end it. After six hours a reminder asks you to end it.' }] }, { version: 10, steps: [
      { id: 'tax-by-rate', target: '[data-testid="current-bill"]', title: 'Tax by rate, and rounding', body: 'Each item is taxed at the rate on its stock card. When the items on a bill have different rates, the bill shows the tax by rate: the net, the tax and the gross of each rate, then the totals, and the same table is above the payment boxes. An item\'s row says no tax for Exempt or a rate of 0% that is not your default, and names its rate when it is not your default; an item at your default rate has no mark. If your branch rounds the bill\'s total, a Rounding line shows what was added or taken off; the tip comes after it. Offline, the till works all this out itself from the rates and the branch\'s rule it last read, and the server\'s figures replace its own when the bill is sent.' },
      { id: 'cash-over', target: '[data-testid="current-bill"]', title: 'More cash than the bill needs', body: 'In the pay box the Amount can be at most what the bill still needs, with a tip typed there. While you have a connection a bigger amount is refused where you type it, and Confirm stays off: to give change, type the larger sum under Cash handed over. Offline the amount is taken as typed; when the till is back online ZestPoint keeps all the cash, records the part above the bill as owed back to the customer, tells a manager, and shows you a message at the top of the screen with what the server worked the bill out as, until you press I have read this.' }
    ] }, { version: 11, steps: [{ id: 'pay-several', target: '[data-testid="current-bill"]', title: 'One payment keeps the tip', body: 'If you type a tip while a payment is split into parts, pressing One payment now goes back to one payment of the balance and the tip together. It used to go back to the balance alone beside a tip that was still there, and the bill stayed unpaid by the amount of the tip.' }] }, { version: 12, steps: [{ id: 'discount-approval', target: '[data-testid="current-bill"]', title: 'A discount above the limit needs a supervisor', body: 'Your company can set a limit for discounts (Settings, Operations). When the discount you type in the Discount box is above it, the box asks for a supervisor\'s staff code and PIN, or an administrator\'s e-mail and password, typed by them for this one discount, and it needs a connection. Someone who may approve it themselves, such as the owner, is never asked. A discount within the limit works as before.' }, { id: 'favourites', target: '[data-testid="product-grid"]', optional: true, title: 'Favourites first', body: 'When your company has switched on Use favourite items (Settings, Operations), the items marked Favourite on their stock cards come first in the list of items. Switched off, the list is as it always was.' }] }, { version: 13, steps: [{ id: 'all-items', target: '[data-testid="product-search"]', title: 'Every item is on the till, and a new one is found by its barcode', body: 'The till now reads all your items, however many there are (it stopped at 500 before), and keeps them for working offline. A barcode that is not among them is asked of the server, so an item made a moment ago can be scanned. With no connection the till says it cannot ask.' }, { id: 'lost-card', target: '[data-testid="lost-gift-card"]', optional: true, title: 'A customer lost a gift card', body: 'Press Lost card (it needs a connection). Type what the customer remembers, choose the card, give the reason, and a new card is made for what is left, with its code shown once. The old card stops working. A manager who may manage gift cards approves it: they type their staff code and PIN here for this one card, and a manager who is signed in types nothing.' }, { id: 'receipt-link-off', target: '[data-testid="current-bill"]', title: 'A receipt\'s link can be switched off', body: 'A receipt\'s web link does not expire. A manager who may refund can press Switch the link off in the receipt window, under the QR code: the customer\'s page then says it is not valid, for good, and no new link is made. The receipt can still be printed, shared as a picture or downloaded.' }] }],
    steps: [
      { id: 'bills', target: '[data-testid="bill-list"]', title: 'Open bills', body: 'Bills that are still open at this branch. Click one to carry on with it.' },
      { id: 'new', target: '[data-testid="new-bill"]', optional: true, title: 'Start a bill', body: 'Every sale starts here: a tab, a table, a walk-up or a takeaway. Give it a name you will recognise.' },
      { id: 'find', target: '[data-testid="product-search"]', title: 'Find what to sell', body: 'Type part of a name, or scan a barcode in the box beside it. Tapping a product adds it to the bill. A barcode that is not among the items the till read is asked of the server, so an item made a moment ago can be scanned; with no connection the till says it cannot ask. If your company uses favourite items, the favourites come first.' },
      { id: 'bill', target: '[data-testid="current-bill"]', title: 'The bill', body: 'What is on the bill, its total, and what you can do with it: add a customer, split, take payment and print the receipt. Each item has one row: type its quantity in the box. Prices, any item discount and the tax rate come from the stock card; nobody types a price or a tax here.' },
      { id: 'lost-card', target: '[data-testid="lost-gift-card"]', optional: true, title: 'A lost gift card', body: 'When a customer has lost a gift card, press Lost card. Type what they remember, choose the card, give the reason: the old card is cancelled and a new one is made for what is left. A manager who may manage gift cards approves it by typing their own staff code and PIN here (one who is signed in types nothing), and the new code is shown once. It needs a connection.' },
      { id: 'receipt-link', target: '[data-testid="current-bill"]', title: 'The receipt and its link', body: 'Receipt opens the bill\'s receipt: print it, or send it by WhatsApp, e-mail, SMS or a code the customer scans. The link does not expire. A manager who may refund can switch it off for good with Switch the link off, and nobody can open it after that.' },
      { id: 'pay-several', target: '[data-testid="current-bill"]', title: 'Paying by cash, card and transfer together', body: 'To pay one bill in more than one way, press Pay, then choose Split into 2 parts (or 3, 4, 5). Each part has its own Paid by: cash, card or transfer. Type the amount of each part as the customer is paying it, for example 5,500 cash and 3,000 card: the last part takes whatever is left, so the parts always add up to the balance. Add a part adds another, x removes one, and One payment goes back to a single payment of the balance and the tip together. A tip typed while the payment is split is shared out too: the last part takes it. Confirm records them all together and the receipt lists each one. Friends sharing a bill pay the same way: one part each.' }
    ]
  },
  {
    key: 'stock.items', nav: 'stock.items', title: 'Items', version: 10,
    changes: [{ version: 2, steps: [{ id: 'discount', target: '[data-testid="items-table"]', title: 'A discount on the item', body: 'The stock card now has Discount %, under the prices. The till takes it off that item by itself on every sale, always or only between the dates you give, and never below the minimum price.' }, { id: 'recipe', target: '[data-testid="items-table"]', title: 'Recipes moved here', body: 'The Catalogue screen is gone. A drink or dish made from ingredients is now an item like any other: open its stock card and use the Recipe and options tab. Everything about an item is on its card.' }] }, { version: 3, steps: [{ id: 'import', target: '[data-testid="item-import"]', optional: true, title: 'Add many items from a file', body: 'Download the template, fill it in a spreadsheet and choose the file. It is checked first: every problem is listed by row, and nothing is added until the file is right.' }, { id: 'after-save', target: '[data-testid="items-table"]', title: 'Saving an item', body: 'Save tells you what is missing instead of staying grey. After a new item the card closes and offers to add another. The card has an Activity tab now, in place of History, Sales and Purchases.' }] },
      { version: 4, steps: [{ id: 'kitchen', target: '[data-testid="items-table"]', title: 'For the kitchen', body: 'The stock card has a shelf life and a warning time for things that go off, and portions per batch for something baked once and sold in portions, such as a cake cut into 8 slices, or 1 for a cake baked whole (its recipe tab then says what a batch takes). Each recipe line has a usable percent: tomato at 85 means 850 g usable takes 1,000 g off the shelf.' }] },
      { version: 5, steps: [{ id: 'group', target: '[data-testid="items-table"]', title: 'Stock group: search it, or make it', body: 'On the stock card the stock group is now a box you can type in. If the group you want is not there, press Create a new stock group under the box (or choose the last entry of the list): give it a name, and it is chosen for the item at once. A name that is the same as, or looks the same as, a group you already have is not made: you are shown that group and can use it. Other long lists in ZestPoint, such as items, suppliers, bins, staff and branches, can be searched the same way.' }] },
      { version: 6, steps: [{ id: 'tabs-after-save', target: '[data-testid="items-table"]', title: 'Tabs that open once the item is saved', body: 'On the stock card of a new item, the tabs after Details (part numbers, unit of measure, package content, recipe and options, picture, activity) say Save first: they need the item to exist. Press one and the card saves the item for you and opens it. If the item cannot be saved yet, the card stays on Details and shows, right under the tabs, what to fix.' }] },
      { version: 7, steps: [{ id: 'pages-and-packages', target: '[data-testid="items-table"]', title: 'Long lists, and packages', body: 'A long list is shown 200 items at a time, with Previous page and Next page under it. On an item\'s card, Previous and Next now walk the whole list, over the page edges too. The card of a package (a hamper) shows the total of its contents in place of the retail price, special price and minimum price boxes: a package has no price of its own.' }] },
      { version: 8, steps: [{ id: 'tax-rate', target: '[data-testid="items-table"]', title: 'Tax is a rate now', body: 'On the stock card the Tax box has become Tax rate: choose one of the rates you keep under Admin > Set-up > Tax Rates, Exempt among them, or leave it on the company default. Prices include tax, beside it, says whether this item\'s price already has its tax in it, or leaves that to Settings. The old tick for tax exempt is gone: the Exempt rate takes its place, and items that had the tick have it. Files of items have two new columns for the same two choices.' }] },
      { version: 9, steps: [{ id: 'sale-settings', target: '[data-testid="items-table"]', title: 'How an item is sold, and items made from a recipe', body: 'The stock card now has Stock used per sale: how much of the item one sale takes off the shelf, 1 for an item sold one at a time and 0 for an item that is sold without counting stock (the card says so in words), and a Favourite mark (see the next change). They are for people who may manage products. An item made from a recipe says Recipe in the lists where its quantity of 0 was, with Made from a recipe under its name, and its card says its stock is what its ingredients hold.' }] }, { version: 10, steps: [{ id: 'favourite', target: '[data-testid="items-table"]', title: 'The Favourite mark is for the till', body: 'The Favourite box on the stock card now shows only when your company has switched on Use favourite items (Settings, Operations). Then the till lists the items marked Favourite first. Switched off, the box is not on the card and the marks already made are kept.' }] }],
    steps: [
      { id: 'search', target: '[data-testid="items-search"]', title: 'Find an item', body: 'Search by name, part number or barcode, or narrow the list to one stock group.' },
      { id: 'new', target: '[data-testid="item-new"]', optional: true, title: 'Add an item', body: 'Opens the stock card: name, prices, the special price and its dates, the discount percentage, its tax rate, loyalty points and the rules the till follows. Creating an item adds no stock; stock comes in through purchasing (goods received at Goods Receiving) and adjustments. The tabs after Details open once the item is saved.' },
      { id: 'list', target: '[data-testid="items-table"]', title: 'Your items', body: 'Edit opens the same stock card, where you also set selling units (a case of 12), package content, the recipe and options, the picture and the ledger accounts.' }
    ]
  },
  {
    key: 'purchasing.orders', nav: 'purchasing.orders', title: 'Purchase orders', version: 4,
    changes: [{ version: 2, steps: [{ id: 'share-and-search', title: 'Sharing an order, and finding items', body: 'Open an order and press Share to send its link to the supplier by WhatsApp, e-mail, SMS or a QR code; they see that one order without signing in. Adding an item now finds it by any part of its name, code or barcode, in capitals or not.' }] },
      { version: 3, steps: [{ id: 'approver', title: 'If you approve orders but do not manage them', body: 'A person who may approve purchase orders but not manage them now has this screen: the list shows only the orders waiting for their approval and the ones they approved. They can open one, read it, and approve it or send it back. Nothing here can be raised or changed by them.' }] },
      { version: 4, steps: [{ id: 'switch-off', title: 'Switch an order\'s link off', body: 'An order\'s link does not expire. A person who manages purchasing can press Switch the link off in the Share window of an order: the supplier\'s page then says it is not valid, for good, and no new link is made for that order. The order can still be printed.' }] }],
    steps: [
      { id: 'new', target: '[data-testid="po-new"]', optional: true, title: 'Raise an order', body: 'Choose the supplier, scan or type items, and post it for approval. Other buttons here start a direct delivery, a return to a supplier or a transfer between branches.' },
      { id: 'find', target: '[data-testid="po-search"]', optional: true, title: 'Find a document', body: 'Search by number or supplier, and filter by status or type.' },
      { id: 'share', title: 'Sharing an order', body: 'Open an order and press Share to send the supplier its link. The link does not expire. If you manage purchasing you can switch it off for good in the same window, after being asked.' },
      { id: 'list', target: '[data-testid="po-table"]', title: 'Your documents', body: 'Each order and how far it has got: draft, waiting for approval, approved, part received, received. If you may approve orders but not manage them, you see only the orders waiting for your approval and the ones you approved.' }
    ]
  },
  {
    key: 'customers', nav: 'customers', title: 'Customers', version: 3,
    changes: [{ version: 2, steps: [{ id: 'spend', target: '[data-testid="customers-table"]', title: 'Points can now be spent', body: 'At the till a customer can pay part of a bill with their points. Open a customer to see points earned, spent and given back, and whether they have set their own code. Loyalty Points Report, in this area\'s reports, shows what is still owed to customers.' }] }, { version: 3, steps: [{ id: 'giftcards', target: '[data-testid="customers-table"]', optional: true, title: 'Gift cards', body: 'Gift cards are sold at the till and spent at any branch. Gift Cards, in this area\'s reports, shows every card sold, what is left on it and what you owe holders, and lets a manager cancel a lost card and issue a new one for its balance.' }] }],
    steps: [
      { id: 'search', target: '[data-testid="customer-search"]', title: 'Find a customer', body: 'By part of their name, their phone number or their customer number.' },
      { id: 'new', target: '[data-testid="customer-new"]', title: 'Add a customer', body: 'A name and a phone number are enough. A phone number belongs to one customer only. Customers can also be added at the till, on a bill.' },
      { id: 'list', target: '[data-testid="customers-table"]', title: 'Points', body: 'A customer earns each item\'s loyalty points when their bill is paid. Points shows what they have and where it came from.' }
    ]
  },
  {
    key: 'stock.prices', nav: 'stock.prices', title: 'Prices and menus', version: 2,
    changes: [{ version: 2, steps: [{ id: 'moved', title: 'Prices and Menus has moved', body: 'It is now under Head Office, in its Set-up page, beside the reports on your branches. It works as before.' }] }],
    steps: [
      { id: 'what', title: 'A price for every branch', body: 'The grid shows what each item costs at each branch and where the price comes from: the branch\'s own price, a price list it uses, or the company price.' },
      { id: 'change', target: '[data-testid="prices-change"]', title: 'Change prices', body: 'Tick items, then change the price for one branch, a price list or the whole company: set it, or raise or lower it by a percentage or an amount, now or from a date. A price below an item\'s minimum price is refused.' },
      { id: 'table', target: '[data-testid="prices-table"]', title: 'The grid', body: 'Not sold marks what a branch does not sell. Use Stop selling at to take items off one branch\'s till. History shows every change with who made it.' },
      { id: 'lists', target: '[data-testid="prices-tab-lists"]', title: 'Price lists', body: 'A price list holds prices for some branches, for example an airport or a happy hour. Say which branches use it, and on which days and times.' },
      { id: 'pending', target: '[data-testid="prices-tab-pending"]', title: 'Scheduled changes', body: 'A change set for a later date waits here and starts by itself. Cancel it here before it starts.' }
    ]
  },
  {
    key: 'head.report.overview', nav: 'head.report.overview', title: 'Head office overview', version: 1,
    steps: [
      { id: 'what', title: 'Every branch side by side', body: 'One row for each branch you may see, for the period you choose: net sales and each branch\'s share of them, how it moved on the period before, bills, discounts, voids, refunds, cash differences and stock. The bottom row adds them up.' },
      { id: 'period', target: '[data-testid="report-filters"]', title: 'Choose the period', body: 'Pick the dates and press Apply. The change is against the period of the same length just before.' },
      { id: 'summary', target: '[data-testid="report-summary"]', title: 'The headline', body: 'Net sales for all the branches together, the bills, the average bill and which branch sold most.' },
      { id: 'table', target: '[data-testid="report-table"]', title: 'The branches', body: 'Click a column heading to sort by it. Export CSV and Print are at the top if your role allows them. You only see the branches your role covers, and the totals add up only those.' }
    ]
  },
  {
    key: 'head.report.compare', nav: 'head.report.compare', title: 'Branch comparison', version: 1,
    steps: [
      { id: 'what', title: 'Branches over time', body: 'Choose one measure and see your branches as lines on one chart, with a ranking underneath. Each branch keeps its colour.' },
      { id: 'filters', target: '[data-testid="cmp-filters"]', title: 'Measure, dates and branches', body: 'Net sales, bills, average bill, void rate, discount rate, cash difference or top items, for the dates you choose. Tick branches to draw only those (up to eight), then press Apply.' },
      { id: 'chart', target: '[data-testid="cmp-chart"]', optional: true, title: 'The chart', body: 'Move over it (or use the arrow keys) to read the figures of each day, week or month. A gap in a line means there was nothing to divide by, such as no bills that day.' },
      { id: 'table', target: '[data-testid="cmp-table-details"]', optional: true, title: 'As a table', body: 'The same figures as a table, if you find them easier to read or to check.' },
      { id: 'ranking', target: '[data-testid="cmp-ranking"]', title: 'Who comes first', body: 'The branches in order, first being best. For void rate and discount rate lower is better; for cash difference, the closest to zero.' }
    ]
  },
  {
    key: 'messages', nav: 'messages', title: 'Messages', version: 5,
    changes: [{ version: 2, steps: [{ id: 'push', target: '[data-testid="msg-channels"]', title: 'Notifications on phones', body: 'A new way of sending: a notification on the phone people are signed in on, for alerts, things waiting for approval, the daily summary, requests from guests at the tables, bills ready to pay and orders that are ready. Send a test to yourself from the phone app.' }] }, { version: 3, steps: [{ id: 'phones', target: '[data-testid="msg-phones"]', title: 'Phones that can be told', body: 'New: every phone signed in to the app, with whether it can receive notifications. A phone that says Off has not given the server its notification address: the person said no in the settings of the phone, or it had no signal at sign-in. Opening the bell in the app tries again.' }] }, { version: 4, steps: [{ id: 'table', target: '[data-testid="msg-table"]', title: 'An e-mail that is being tried again', body: 'An e-mail that could not go at once now says how many times it has been tried. It is tried again by itself, a little later each time; if it still cannot go it stops and waits here with Try again. A new person\'s invitation that cannot go out says so on the Staff screen, and Resend invite there sends it again.' }] }, { version: 5, steps: [{ id: 'next-try', target: '[data-testid="msg-table"]', title: 'When it will be tried again', body: 'A waiting e-mail now says when it will be tried again, in your own time: for example Will try again at 14:35, with the day when it is not today. The Staff screen colours the sentence about a new person\'s invitation by how the e-mail went (green sent, amber waiting, red failed) and, for a failed one, offers Try again and a link to the message here.' }] }],
    steps: [
      { id: 'what', title: 'What the system sends', body: 'Every message ZestPoint sends to your people is kept here: in the app, by e-mail, by SMS, by WhatsApp or as a notification on a phone, with how it went. A message that could not be sent stays with the reason.' },
      { id: 'usage', target: '[data-testid="msg-usage"]', title: 'Paid messages', body: 'SMS and WhatsApp are paid messages: your plan includes a number each month. When they are used up, further ones go by e-mail and you are told once.' },
      { id: 'channels', target: '[data-testid="msg-channels"]', title: 'Ways of sending', body: 'Each way says whether it is ready on this server. Send a test to yourself to see that it works, or why it does not.' },
      { id: 'phones', target: '[data-testid="msg-phones"]', title: 'Phones that can be told', body: 'Every phone signed in to the app, and whether it can receive notifications. A phone that says Off has not given the server its notification address: the person said no in the settings of the phone, or it had no signal at sign-in. Opening the bell in the app tries again.' },
      { id: 'table', target: '[data-testid="msg-table"]', title: 'What was sent', body: 'Filter by way of sending or by how it went. An e-mail that could not go at once says how many times it has been tried, when it will be tried again (for example Will try again at 14:35) and that it is tried again by itself. Try again puts a failed message back in the queue.' }
    ]
  },
  {
    key: 'head.report.loss', nav: 'head.report.loss', title: 'Loss prevention', version: 2,
    changes: [{ version: 2, steps: [{ id: 'new-rules', target: '[data-testid="lp-tab-rules"]', title: 'Two rules for money taken outside the controls', body: 'A payment taken on a till with no signal when the person had no shift open, and a cash out above the company\'s limit that nobody approved because it was taken with no signal, now raise alerts of their own. Both are on the Rules tab, where you can change their weight or switch them off.' }] }],
    steps: [
      { id: 'what', title: 'Unusual things, found for you', body: 'ZestPoint looks over what is already recorded each hour (voids, discounts, refunds, cash, payments, receipts, stock, tips, prices and bills) and raises an alert for anything unusual. An alert is a pointer for you to look at, never proof.' },
      { id: 'overview', target: '[data-testid="lp-tab-overview"]', title: 'Who stands out', body: 'The overview ranks people and branches by what was found, set against how much they sold, and says in words what each score is made of. You do not see yourself here.' },
      { id: 'alerts', target: '[data-testid="lp-tab-alerts"]', title: 'Alerts', body: 'Each alert with what was found. Open one, look at the evidence, and mark it reviewed: no concern, or followed up with what you did. Nobody can review an alert about themselves.' },
      { id: 'rules', target: '[data-testid="lp-tab-rules"]', title: 'Rules', body: 'The rules and their defaults. Change the number a rule looks for or its weight, or switch it off, if it does not suit how you trade.' }
    ]
  },
  {
    key: 'pos.report.giftcards', nav: 'pos.report.giftcards', title: 'Gift cards', version: 3,
    changes: [{ version: 2, steps: [{ id: 'dates', target: '[data-testid="gc-from"]', title: 'Cards by the day they were sold', body: 'Sold from and Sold up to narrow the list, and the Sold and Spent figures, to those days. Owed to holders and Expired, not spent are always what is true now. The days are counted as UTC days, the same everywhere.' }] }, { version: 3, steps: [{ id: 'list', target: '[data-testid="gc-table"]', title: 'A sold card can be refunded, and a lost one found at the till', body: 'Refund on the bill that sold a card (in My Sales) gives the whole payment back and cancels the card: it shows here as Cancelled. A cashier can also press Lost card at the till and, with a manager\'s staff code and PIN, have a lost card cancelled and its balance issued on a new one.' }] }],
    steps: [
      { id: 'what', title: 'Cards sold, and what is owed', body: 'A gift card is sold at the till and spent at any branch. The money is owed to whoever holds it until it is spent, so a card sold is not a sale: spending it is. A card\'s code is shown once, when it is issued; here you see only its last four characters.' },
      { id: 'summary', target: '[data-testid="gc-summary"]', title: 'Sold, spent and owed', body: 'What was sold, what was spent, what you still owe holders of cards that can be used, and the balance on cards that expired (kept on record, never deleted).' },
      { id: 'dates', target: '[data-testid="gc-from"]', title: 'Cards by the day they were sold', body: 'Sold from and Sold up to narrow the list, and the Sold and Spent figures, to those days. Owed to holders and Expired, not spent are always what is true now. The days are counted as UTC days, the same everywhere.' },
      { id: 'list', target: '[data-testid="gc-table"]', title: 'Every card', body: 'Find a card by its number, its last four characters or the name, phone or e-mail it was sold for. History shows each time it was spent. A lost card is cancelled here and its balance is issued on a new card, with the reason on record; at the till, Lost card does the same with a manager\'s approval. A card sold on a bill that was then refunded is Cancelled.' }
    ]
  },
  {
    key: 'pos.report.summary', nav: 'pos.report.summary', title: 'Daily summary', version: 2,
    changes: [{ version: 2, steps: [{ id: 'what', title: 'What refunds took off the sales', body: 'On a day with refunds, the Net sales card now says how much of the goods was refunded, which is what net sales are after, and that the tax and the tips those refunds gave back are told apart and not taken off. A summary built before this says nothing about it.' }] }],
    steps: [
      { id: 'what', title: 'How each day went', body: 'Yesterday and every earlier day, built once each morning and kept as it was: sales against the same day last week, money taken, shifts, voids and discounts, stock and what sold best. Choose a day on the left to read it; choose a branch to see just that one.' },
      { id: 'setup', target: '[data-testid="sum-setup-link"]', optional: true, title: 'Who gets it', body: 'The summary can also be sent to you and to others each morning, in the app, by e-mail, SMS or WhatsApp. Set up who gets it, and at what time.' }
    ]
  },
  {
    key: 'dailysummary', nav: 'dailysummary', title: 'Daily summary set-up', version: 2,
    changes: [{ version: 2, steps: [{ id: 'build-day', target: '[data-testid="dss-build-date"]', title: 'Build an earlier day', body: 'Besides yesterday, you can choose any day that is over, up to a year back, and press Build that day. A day that has a summary already is left as it was.' }] }],
    steps: [
      { id: 'when', target: '[data-testid="dss-when"]', title: 'On or off, and when', body: 'Switch the summary on and choose the time it goes each morning, in your company\'s time. It covers the day before.' },
      { id: 'build', target: '[data-testid="dss-build"]', title: 'Look before the first morning', body: 'Build yesterday now makes the summary of a day that has none yet, so you can read it first. A day is never rebuilt once built: what was sent stays as it was.' },
      { id: 'build-day', target: '[data-testid="dss-build-date"]', title: 'Build an earlier day', body: 'Besides yesterday, you can choose any day that is over, up to a year back, and press Build that day. A day that has a summary already is left as it was.' },
      { id: 'who', target: '[data-testid="dss-table"]', title: 'Who gets it', body: 'A member of staff, or anyone with an e-mail address or a phone number, for every branch or one, in the app, by e-mail, SMS or WhatsApp. A way that is not available yet says so.' },
      { id: 'add', target: '[data-testid="dss-add"]', title: 'Add someone', body: 'Add yourself first to see what arrives. Then add the people who should have it each morning.' }
    ]
  },
  {
    key: 'pos.kitchen', nav: 'pos.kitchen', title: 'Kitchen display', version: 4,
    changes: [
      { version: 2, steps: [{ id: 'what', title: 'Only your station\'s tickets', body: 'If your role works at one station, such as the kitchen, this screen shows only that station\'s tickets, and you are told about a new one by name. Someone whose role works at every station still chooses.' }] },
      { version: 3, steps: [{ id: 'shown', title: 'Each station picks its screen', body: 'A station is now shown on either Bar Orders or this Kitchen Display, never both. This screen lists only the stations set to the Kitchen Display, and it sounds for their new tickets itself; the bell and pop-ups on Bar Orders no longer count them. Change a station under Admin, Set-up, Stations, with Shown on.' }] },
      { version: 4, steps: [{ id: 'tickets', target: '[data-testid="kitchen-tickets"]', title: 'Can\'t make and whole units', body: 'For an item that is sold in whole units only, the numbers in the Can\'t make box now move in whole numbers, and a choice that would hand back part of a unit is refused in words in the box before anything is sent. Handing back all of a line is never stopped.' }] }
    ],
    steps: [
      { id: 'what', title: 'Your station\'s tickets', body: 'Choose the station this screen is for. Only stations set to be shown on the Kitchen Display are listed (a bar is usually on Bar Orders instead). Its tickets appear by themselves, oldest first, with a sound for a new one, and the screen remembers your choice. If your role works at one station, you see only that one.' },
      { id: 'allday', target: '[data-testid="kitchen-allday"]', title: 'All day', body: 'What is still to make across every ticket added up: how many burgers, how many fries.' },
      { id: 'tickets', target: '[data-testid="kitchen-tickets"]', title: 'Tickets', body: 'Start takes a ticket. Tap an item to tick it off. Bump tells the waiter it is ready. A ticket turns amber, then red, as it waits. Can\'t make asks how many and why; for an item sold in whole units only the number moves in whole numbers, and part of a unit is refused in words before it is sent.' }
    ]
  },
  {
    key: 'pos.stations', nav: 'pos.stations', title: 'Preparation stations', version: 6,
    changes: [
      { version: 2, steps: [{ id: 'add', target: '[data-testid="station-new"]', title: 'Colours for the kitchen display', body: 'A station now also has the minutes after which its tickets turn amber and then red on the kitchen display. Open a station with Edit to set them.' }] },
      { version: 3, steps: [{ id: 'who', title: 'Who works at a station', body: 'Each role can now say which stations it works at. On Staff, Roles, tick the kitchen on a cook\'s role and the people who hold it hear only the kitchen\'s orders, on screen and on their phone. A role with no station ticked works at every station, as before.' }] },
      { version: 4, steps: [{ id: 'screen', target: '[data-testid="station-list"]', title: 'Each station picks its screen', body: 'The new Shown on choice says whether a station\'s tickets are worked on Bar Orders or on the Kitchen Display. A ticket now shows on one of them only, so a kitchen ticket is no longer on both. The Shown on column of this list says where each station is. A stock group made under a parent group now goes to the parent\'s station unless you give it one of its own.' }] },
      { version: 5, steps: [{ id: 'plan', target: '[data-testid="station-list"]', title: 'A plan without the Kitchen display', body: 'The Shown on column now says where a station\'s tickets really show. If your plan does not include the Kitchen display, every station\'s tickets show on Bar Orders whatever you chose, and a line beside the station says so. Your choice is kept for when the plan has the Kitchen display.' }] },
      { version: 6, steps: [{ id: 'access', target: '[data-testid="station-list"]', title: 'When the Kitchen display is not open to you', body: 'The line beside a station now also appears when your plan has the Kitchen display but it is not open to your company right now (ZestPoint can switch a screen off for a company). It says so in plain words, and your choice is kept for when it is open again.' }] }
    ],
    steps: [
      { id: 'what', title: 'Where orders are prepared', body: 'A station is a place that makes what you sell: the bar, the kitchen, a grill. When someone presses Send, each station gets its own ticket with its items.' },
      { id: 'add', target: '[data-testid="station-new"]', title: 'Add a station', body: 'Name it, say which screen works its tickets (Bar Orders or the Kitchen Display), and choose how it behaves: whether a bill waits for it before it can be paid (a bar usually does, a kitchen usually does not), and whether stock leaves when it is ready or when the bill is sent.' },
      { id: 'screen', target: '[data-testid="station-list"]', title: 'Shown on', body: 'This column says which screen works each station\'s tickets: Bar Orders, a list for a bar to take, make and hand over, or the Kitchen Display, big tickets for a wall screen. A station is on one only, and the bell and pop-ups follow Bar Orders. A bar usually belongs on Bar Orders and a kitchen on the Kitchen Display; you choose. A plan without the Kitchen display, or a Kitchen display that is not open to your company right now, keeps every station on Bar Orders, and a line beside the station says so.' },
      { id: 'list', target: '[data-testid="station-list"]', title: 'Your stations', body: 'Give each stock group a station on the Stock Groups screen, and one item its own on its stock card. A group with no station of its own follows its parent group\'s; the default station takes whatever is left. A station is switched off, never deleted.' },
      { id: 'who', title: 'Who works at a station', body: 'Each role says which stations it works at. On Staff, Roles, tick the kitchen on a cook\'s role and the people who hold it hear only the kitchen\'s orders, on screen and on their phone. A role with no station ticked works at every station.' }
    ]
  },
  {
    key: 'inventory.production', nav: 'inventory.production', title: 'Production', version: 2,
    changes: [{ version: 2, steps: [{ id: 'runs', target: '[data-testid="production-runs"]', title: 'A batch recorded by mistake can be undone', body: 'Undo on a batch you recorded, within 30 minutes and while its portions are still on the shelf: the ingredients go back into stock, the portions come off, and the batch stays in the list marked Undone with who did it and why. Undone batches are left out of the production report. After that, or if some portions were sold or used, put it right with a stock adjustment.' }] }],
    steps: [
      { id: 'what', title: 'Batches the kitchen made', body: 'A cake is baked once and sold by the slice (or baked whole and sold whole, as a batch of one); a pot of stew by the plate. When a batch is finished, record it here: the ingredients leave stock, the portions you got are added, and a portion\'s cost is worked out.' },
      { id: 'form', target: '[data-testid="production-form"]', optional: true, title: 'Record a batch', body: 'Choose what was made, how many batches, and how many portions actually came out. If fewer came out than the recipe says, the difference is kept and reported. Nobody has to approve it.' },
      { id: 'runs', target: '[data-testid="production-runs"]', title: 'Recent batches', body: 'Each batch with what was expected, what was made and what a portion cost. A batch you send twice is recorded once. Which items are made in batches, and what a batch takes, is set on the stock card. Recorded one by mistake? Undo is on your own batches for 30 minutes, while the portions are still on the shelf.' }
    ]
  },
  {
    key: 'inventory.issues', nav: 'inventory.issues', title: 'Store issues', version: 1,
    steps: [
      { id: 'what', title: 'Stock from the store to a station', body: 'The kitchen or the bar asks the store for stock, the store hands over what it can, and the station confirms what arrived. Then it is counted in the station\'s own place, apart from the store\'s.' },
      { id: 'ask', target: '[data-testid="issue-new"]', title: 'Ask the store', body: 'Choose the station, the items and how much. The person who asks cannot hand it over, and the person who handed it over cannot confirm it.' },
      { id: 'list', target: '[data-testid="issue-list"]', title: 'Where each request is', body: 'Hand over, confirm what arrived, or cancel a request that has not been handed over. If less arrives than was handed over, the difference is shown and the store is told.' }
    ]
  },
  {
    key: 'inventory.foodcost', nav: 'inventory.foodcost', title: 'Food cost', version: 4,
    changes: [{ version: 2, steps: [
      { id: 'edit', target: '[data-testid="foodcost-table"]', optional: true, title: 'Type a price, or a target for one dish', body: 'If you may set prices, each dish now has a price box and a box for a food cost of its own. As you type, its food cost % and its price for the target follow at once. Leave the box for its own target empty and the dish follows the food cost you want above. A dish you have changed is marked Changed.' },
      { id: 'save', target: '[data-testid="foodcost-bar"]', optional: true, title: 'Save one dish, or all of them at once', body: 'Save on a dish saves just that dish. Save changes saves every dish you changed together, after asking you to confirm what will change; Discard throws the changes away. A dish that cannot be saved, for example a price under its minimum, is named with the reason and the others are still saved.' }
    ] }, { version: 3, steps: [{ id: 'target', target: '[data-testid="foodcost-target"]', title: 'Your food cost is remembered', body: 'The food cost you type and work out is now kept in this browser, for you and your company, so the screen opens with it the next time instead of starting at 30 again.' }] }, { version: 4, steps: [{ id: 'tax', target: '[data-testid="foodcost-tax-note"]', title: 'Each dish at its own tax rate', body: 'The sentence above the table now says how the tax is taken out. Every dish is taken at the tax rate and the way of pricing on its stock card (the company\'s default where the card says nothing), so its food cost % is against the price without its own tax.' }] }],
    steps: [
      { id: 'what', title: 'What each dish costs', body: 'The cost of one portion from what its ingredients cost, allowing for what is lost in trimming, against the price without the dish\'s own tax. The food cost % shows red when it is above what you want.' },
      { id: 'tax', target: '[data-testid="foodcost-tax-note"]', title: 'Each dish at its own tax rate', body: 'Every dish is taken at the tax rate and the way of pricing on its stock card (the company\'s default where the card says nothing), so its food cost % is against the price without its own tax.' },
      { id: 'target', target: '[data-testid="foodcost-target"]', title: 'The food cost you want', body: 'Type the food cost you aim for, for example 30, and press Work it out. Each dish then shows the price that would reach it. The screen remembers your figure for next time.' },
      { id: 'table', target: '[data-testid="foodcost-table"]', title: 'Cost now, and last bought', body: 'The average cost is what stock is valued at; the last-bought cost beside it shows a price rise early. Use this price sets the company price in one click, if you may set prices.' },
      { id: 'edit', target: '[data-testid="foodcost-table"]', optional: true, title: 'Type a price, or a target for one dish', body: 'If you may set prices, each dish has a price box and a box for a food cost of its own. As you type, its food cost % and its price for the target follow at once. Leave the box for its own target empty and the dish follows the food cost you want above. A dish you have changed is marked Changed.' },
      { id: 'save', target: '[data-testid="foodcost-bar"]', optional: true, title: 'Save one dish, or all of them at once', body: 'Save on a dish saves just that dish. Save changes saves every dish you changed together, after asking you to confirm what will change; Discard throws the changes away. A dish that cannot be saved, for example a price under its minimum, is named with the reason and the others are still saved.' }
    ]
  },
  {
    key: 'purchasing.marketruns', nav: 'purchasing.marketruns', title: 'Market runs', version: 1,
    steps: [
      { id: 'what', title: 'Cash buying at a market', body: 'When food is bought for cash with no supplier or order, record it here. The stock is counted in at once so the kitchen can cook; a manager confirms the run afterwards.' },
      { id: 'new', target: '[data-testid="run-new"]', optional: true, title: 'Record a run', body: 'Say what was bought and what each cost, the cash you were given and the change you hand back, and any other money spent: transport, loaders, levies, water. Every expense needs a reason. Add a photo of the receipt.' },
      { id: 'list', target: '[data-testid="runs-list"]', title: 'Each run', body: 'The cash is reconciled on every run: any money not accounted for is shown in red. A manager who did not buy confirms it, or queries it with a question the buyer must answer.' }
    ]
  },
  {
    key: 'pos.tables', nav: 'pos.tables', title: 'Tables', version: 2,
    changes: [{ version: 2, steps: [{ id: 'qr', target: '[data-testid="table-list"]', title: 'A QR code for each table', body: 'QR code opens a table\'s sticker: print it and stick it on the table. Customers who scan it see your menu and can order, call a waiter or ask for the bill. If a sticker is copied or photographed, make a new code and the old one stops working.' }] }],
    steps: [
      { id: 'what', title: 'Your tables', body: 'List the tables of each branch once. When someone opens a table bill, the till offers the list and shows which tables already have a bill running. A name typed at the till still works for anything not listed.' },
      { id: 'add', target: '[data-testid="table-new"]', title: 'Add tables', body: 'Add one table with its name, area and seats, or use Add several to make Table 1 to Table 20 in one go.' },
      { id: 'list', target: '[data-testid="table-list"]', title: 'The list', body: 'Edit renames a table or switches it off. A table is never deleted, so old bills keep their table, and one with a bill still open cannot be switched off.' }
    ]
  },
  {
    key: 'pos.printers', nav: 'pos.printers', title: 'Printers', version: 3,
    changes: [{ version: 2, steps: [{ id: 'add', target: '[data-testid="printer-new"]', title: 'Printers can print kitchen and bar tickets', body: 'When a printer is for Kitchen and bar tickets, you now choose the stations whose tickets it prints. A waiter presses Print ticket on a bill in the phone app and the ticket of each station comes out on the printer that lists it.' }] }, { version: 3, steps: [{ id: 'what', title: 'Refund slips print on the Receipts printer', body: 'A printer that is for Receipts now also prints the slip of a refund, beside customer receipts and gift card slips. Nothing needs changing: a phone that refunds a payment prints its slip on the first printer in use that is for Receipts.' }] }],
    steps: [
      { id: 'what', title: 'The printers your phones print to', body: 'Add each printer once here. Phones at the branch use it to print customer receipts, refund slips and gift card slips, shift reports, labels, and kitchen and bar tickets. The phone does the printing, so a printer on the shop network must be reachable from inside the shop.' },
      { id: 'add', target: '[data-testid="printer-new"]', title: 'Add a printer', body: 'Say how a phone reaches it: on the shop network (its address), by Bluetooth (each phone pairs it), or a handheld\'s own printer. Then the language it speaks, the paper in it, and what it is for. A label printer needs the size of a label; a kitchen or bar printer needs the stations whose tickets it prints.' },
      { id: 'list', target: '[data-testid="printer-list"]', title: 'Your printers', body: 'A phone uses the first printer in use at its branch that is for what it is printing, lowest order first. Edit changes a printer or switches it off; a printer is never deleted.' }
    ]
  },
  {
    key: 'pos.taxrates', nav: 'pos.taxrates', title: 'Tax rates', version: 2,
    changes: [{ version: 2, steps: [{ id: 'add', target: '[data-testid="rate-add"]', title: 'Where a rate keeps its tax', body: 'Add a rate, and Edit on a rate, now have an optional Ledger account for this rate\'s tax: one of your liability accounts, or Tax collected, the usual one. A rate that keeps its tax in an account of its own says so under its name, and the Pay tax entry on Ledger Entries then offers that account to settle.' }] }],
    steps: [
      { id: 'what', title: 'The rates you charge', body: 'A rate is a name and a percentage, such as VAT 7.5% or Zero rated 0%. Each item takes one rate on its stock card. Exempt is always there: nothing is charged on an item that holds it. A rate at 0% is not the same thing, and is yours to use where the law says so.' },
      { id: 'add', target: '[data-testid="rate-add"]', title: 'Add a rate', body: 'Give it a name that is not already used (a name that only differs by capitals, a plural or a slipped letter is refused) and its percentage, which starts now. If your accountant keeps the tax of this rate in an account of its own, choose it under Ledger account; otherwise leave Tax collected.' },
      { id: 'table', target: '[data-testid="rates-table"]', title: 'Each rate, now and next', body: 'The percentage now, the next change set for a date, how many items hold the rate and the branches that charge their own percentage. Change percentage adds a new one from now or from a date and time; the old one stays in the history. History shows every percentage the rate has had, lets you cancel a change that has not started, and is where a branch is given its own percentage or made to follow the company again.' },
      { id: 'protected', title: 'What cannot be changed', body: 'Exempt cannot be renamed, changed or removed. The default rate, the one items without a rate of their own follow, cannot be switched off or removed until you choose another default in Settings. A rate that an item, a bill or a refund holds is switched off, never removed, so the books keep it.' },
      { id: 'settings', target: '[data-testid="rates-settings-link"]', title: 'The default rate', body: 'Settings holds the default rate and whether your prices already include tax. Rounding is set for each branch on Branches.' }
    ]
  },
  {
    key: 'pos.sales', nav: 'pos.sales', title: 'My Sales', version: 6,
    changes: [{ version: 2, steps: [{ id: 'refund', target: '[data-testid="my-sales"]', title: 'Refund a payment', body: 'If you take payments, Refund on a row opens that bill\'s payments, each with a Refund button of its own. Choose how much (part or all, never more than is left on that payment) and why. A manager who may refund types their own staff code and PIN for it; if you may refund yourself, nobody else needs to. A refund needs a connection, and the receipt stays as it was: the refund shows on the bill, in Payments History and in the activity log.' }] }, { version: 3, steps: [{ id: 'refund-tax', target: '[data-testid="my-sales"]', title: 'The tax in a refund', body: 'When a bill had tax, the refund window now says how much of what has been given back was tax, rate by rate, once a refund is recorded. ZestPoint works the share out in the bill\'s own proportions, and the refund that gives back the last of the money takes whatever tax is left.' }] }, { version: 4, steps: [{ id: 'refund-slip', target: '[data-testid="my-sales"]', title: 'A slip for every refund, and a refunded bill stays here', body: 'A refund now ends with its slip, the customer\'s paper: what went back as goods, tax and tip, how it went back and who made and approved it. Print it, share it as a picture or by its link, or leave it. A bill refunded in full now stays in this list, marked Refunded, with Refund slips on its row to open its slips again. A manager who may refund can switch a slip\'s link off for good.' }] }, { version: 5, steps: [{ id: 'refund-slip', target: '[data-testid="my-sales"]', title: 'The slip of an old refund, and of a cancelled layby', body: 'A refund made before slips existed is now listed in the refund window with Make its slip: press it and the slip is made, once, and kept. The money given back when a layby is cancelled gets a slip for each payment that went back, shown on the Laybys screen at once.' }] }, { version: 6, steps: [{ id: 'refund-gift', target: '[data-testid="my-sales"]', title: 'A gift card sale can be refunded', body: 'Refund on a bill that sold a gift card now offers its payment, and the whole payment goes back at once: the amount cannot be changed, and the gift card is cancelled with it, so its code stops working. It works only while nothing has been spent from the card and it has not been replaced by a new one; if some was spent or the card was lost, the window says what a manager can do on the Gift Cards screen.' }, { id: 'receipt-link', target: '[data-testid="my-sales"]', title: 'Switch a receipt\'s link off', body: 'A receipt\'s link does not expire. A manager who may refund can press Switch the link off in the receipt window: the customer\'s page then says it is not valid, for good, and no new link is made.' }] }],
    steps: [
      { id: 'what', title: 'Your own sales', body: 'Every bill you served or took a payment on is listed here, today\'s first, a bill that was refunded in full too, marked Refunded. Nobody else\'s is shown to you, and yours are shown only to you and to supervisors and managers.' },
      { id: 'filters', target: '[data-testid="report-filters"]', optional: true, title: 'Find a sale', body: 'Choose the dates, how it was paid, an amount, or type the bill number, the customer or the table, then Apply.' },
      { id: 'figures', target: '[data-testid="report-summary"]', optional: true, title: 'Your figures', body: 'What you sold, and the money you took by cash, card and transfer. The cash figure is what your drawer should hold from sales.' },
      { id: 'receipt', target: '[data-testid="my-sales"]', title: 'Send a receipt again', body: 'Receipt on a row opens that bill\'s receipt. Print it, or send it to the customer by WhatsApp, e-mail, SMS or a code they scan. The link does not expire; a manager who may refund can switch it off for good with Switch the link off.' },
      { id: 'refund', target: '[data-testid="my-sales"]', title: 'Refund a payment', body: 'If you take payments, Refund on a row opens that bill\'s payments, each with a Refund button of its own. Choose how much (part or all, never more than is left on that payment) and why. A manager who may refund types their own staff code and PIN for it; if you may refund yourself, nobody else needs to. A refund needs a connection. The receipt stays as it was: the refund shows on the bill, in Payments History and in the activity log, and the customer gets its slip. A bill that sold a gift card goes back whole, and the card is cancelled with it. If your company asks for a shift before cash goes back, you are told, with the way to start one.' },
      { id: 'refund-slip', target: '[data-testid="my-sales"]', title: 'The refund slip', body: 'When a refund is recorded, its slip is shown at once: goods, tax and tip, how the money went back, who made the refund and who approved it. Print prints it by itself; Share sends it as a picture, or by WhatsApp, e-mail, SMS or a code the customer scans, which carry its link. The link opens that one slip without signing in and works until a manager who may refund switches it off. If you are not one of the people who hold the slip\'s link, you can print it but not send the link. The reason you typed is for you: it is never on the paper. Refund slips on a row opens the slips of a bill again, and lists a refund made before slips existed with Make its slip.' }
    ]
  },
  {
    key: 'pos.report.tax', nav: 'pos.report.tax', title: 'Sales tax report', version: 1,
    steps: [
      { id: 'what', title: 'The tax you charged, rate by rate', body: 'For the sales of a period: the net sales, the tax charged and the gross of each rate, then the tax that refunds gave back and the net tax. A rate whose percentage changed is one row for each percentage: nothing is worked out again at today\'s rate.' },
      { id: 'period', target: '[data-testid="report-filters"]', title: 'Choose the period, the branch and the view', body: 'Pick the dates and, if you like, one branch. Show changes the rows: by rate, by branch and rate, by business day and rate, or by month and rate. Then press Apply.' },
      { id: 'summary', target: '[data-testid="report-summary"]', title: 'The headlines', body: 'The tax charged on the sales of the period, the tax that refunds made in it gave back, and the net tax: what the ledger\'s tax accounts hold for the period.' },
      { id: 'table', target: '[data-testid="report-table"]', title: 'Each rate', body: 'Net plus tax is gross on every row, and Exempt and a rate of 0% are rows of their own. A bill closed before tax by rate was recorded shows its tax only: its net and gross read not recorded, and the Basis column says why.' },
      { id: 'notes', target: '[data-testid="report-notes"]', title: 'How it is worked out', body: 'The notes say what charged and refunded mean, and that the tax charged here is the same figure as Tax charged on the Summary Income Report.' },
      { id: 'export', target: '[data-testid="report-export"]', optional: true, title: 'Export it', body: 'Export CSV makes a file that a spreadsheet opens, if your role allows exports. The export is recorded in the activity log.' }
    ]
  },
  {
    key: 'pos.report.pricediffs', nav: 'pos.report.pricediffs', title: 'Offline price differences', version: 1,
    steps: [
      { id: 'what', title: 'When an offline till and the server disagree', body: 'A till with no connection works the bill out itself. When the cash it took is not what the server says the bill comes to, the server\'s total is the price of record and all the cash is kept: more than the total is owed back to the customer, less leaves the bill part paid. Each one is listed here until a manager clears it.' },
      { id: 'filters', target: '[data-testid="report-filters"]', title: 'The open ones come first', body: 'The screen opens on every open item, whatever its date. Choose Cleared to read what was settled in the dates you pick, and narrow by branch, kind, who took the cash or a bill number.' },
      { id: 'summary', target: '[data-testid="report-summary"]', title: 'What is waiting', body: 'How much is still owed back to customers and how much is still to collect, with how many of each.' },
      { id: 'table', target: '[data-testid="report-table"]', title: 'Clear each one with a reason', body: 'Each row shows what the till said, what the server worked out, the cash taken and the difference. Clear on an open row asks why. An excess is recorded as paid back to the customer, in cash, out of your open shift. A shortfall is forgiven, which is for the owner or a general manager and never for the person who took the payment; the button is left out for anyone else. The bill then counts as paid.' }
    ]
  },
  {
    key: 'pos.tips', nav: 'pos.tips', title: 'Tips', version: 2,
    changes: [{ version: 2, steps: [{ id: 'staff', target: '[data-testid="tips-staff"]', optional: true, title: 'A payout is safe to press again', body: 'Each payout carries an identity of its own now. If the signal is lost while you record one, the window says that trying again is safe, and pressing Pay again records it once: ZestPoint answers that it was already recorded. Two payouts are never made by one press repeated.' }, { id: 'what', title: 'A refund lowers the tips held', body: 'When a bill that had a tip is refunded, the refund gives back its share of the tip, and the register falls by that share: Collected, and what is held for the person who served the bill, are less by it. A tip already paid out is not taken back, so what is held for that person can then be a minus figure and nothing more is paid out of it.' }] }],
    steps: [
      { id: 'what', title: 'Where tips go', body: 'A tip taken with a payment belongs to whoever served that bill. The business holds it until it is paid to them or given away, and both are recorded here so nothing goes missing. If the bill is refunded, the refund gives back its share of the tip and the register falls by it.' },
      { id: 'totals', target: '[data-testid="tips-totals"]', optional: true, title: 'The four figures', body: 'Collected, paid to staff, donated, and what is still being held. Held is always collected less the other two.' },
      { id: 'staff', target: '[data-testid="tips-staff"]', optional: true, title: 'By staff member', body: 'What each person was tipped and what is held for them. Pay out records money handed to them; it cannot be more than what is held. If the signal is lost while you record it, press again: it is recorded once.' },
      { id: 'entries', target: '[data-testid="tips-entries"]', title: 'Payouts and donations', body: 'Every entry stays here with who recorded it. A mistake is reversed with a reason, never deleted. The Tips report shows any period.' }
    ]
  },
  {
    key: 'pos.laybys', nav: 'pos.laybys', title: 'Laybys', version: 3,
    changes: [{ version: 2, steps: [{ id: 'slips', target: '[data-testid="lb-table"]', title: 'A slip for each payment that went back', body: 'Cancelling a layby that gives money back now shows its refund slips at once: one for each payment that went back. Print or share each one, as with any refund slip. If nothing goes back (the company keeps all of it), there is no slip.' }] }, { version: 3, steps: [{ id: 'slips-again', target: '[data-testid="lb-table"]', title: 'The slips again, from the layby\'s row', body: 'A cancelled layby that gave money back now has Refund slips on its row (choose Cancelled under Show), for people whose role may refund. It opens the same slips again, one for each payment that went back, with Print, Share, Download and the link, so they are no longer lost when the window at the cancel is closed. A payment refunded before slips existed is listed there with Make its slip.' }] }],
    steps: [
      { id: 'how', title: 'How a layby starts', body: 'At the till: put a customer on the bill and press Layby. The goods are held for them and the bill is fixed. This screen is where you take the payments.' },
      { id: 'filter', target: '[data-testid="lb-status"]', title: 'Which laybys', body: 'Active ones first. Choose Overdue only to see the ones past their date; nothing is cancelled by itself.' },
      { id: 'list', target: '[data-testid="lb-table"]', title: 'Pay or cancel', body: 'Take payment records a payment; the last one makes it a sale and the customer collects. Cancel needs a supervisor\'s code and PIN and gives back what was paid less your fee, with a refund slip for each payment that went back; a cancelled layby\'s row has Refund slips to open them again.' }
    ]
  },
  {
    key: 'stock.consignment', nav: 'stock.consignment', title: 'Consignment out', version: 1,
    steps: [
      { id: 'agents', target: '[data-testid="agents-open"]', title: 'Agents', body: 'The people or outlets who sell for you. Add them here first.' },
      { id: 'send', target: '[data-testid="cons-new"]', title: 'Send goods out', body: 'Choose the agent, the items, how many and the price agreed for each. The goods leave this branch\'s shelf but stay yours.' },
      { id: 'list', target: '[data-testid="cons-list"]', title: 'What is out', body: 'For each consignment: record what the agent sold (a bill opens for them to pay at the till) and what came back (it returns to the shelf).' }
    ]
  },
  {
    key: 'ledger.accounts', nav: 'ledger.accounts', title: 'Chart of accounts', version: 2,
    changes: [{ version: 2, steps: [
      { id: 'sync', target: '[data-testid="ledger-sync"]', title: 'Opening this screen no longer posts', body: 'ZestPoint now posts the ledger by itself every few minutes, so the line above this button says how far posting has got, and the button posts what is waiting right now.' },
      { id: 'entries', target: '[data-testid="link-entries"]', title: 'New: entries typed by hand', body: 'Opening balances, bank deposits, tax paid, expenses and journals are typed on Ledger Entries, and the Balance Sheet and an Account Statement for every account are new under Finance > Reports.' }
    ] }],
    steps: [
      { id: 'sync', target: '[data-testid="ledger-sync"]', title: 'Posted by itself', body: 'Every sale, payment, refund, delivery and stock movement posts its own entry, and ZestPoint does it by itself every few minutes. Opening this screen posts nothing; the line above this button says how far posting has got, and the button posts what is waiting right now.' },
      { id: 'list', target: '[data-testid="accounts-table"]', title: 'Your accounts', body: 'A ready-made list you can rename and add to, with what each holds today. Statement shows every movement on an account and the balance after each one.' },
      { id: 'entries', target: '[data-testid="link-entries"]', title: 'Typing an entry', body: 'Opening balances, bank deposits, tax paid, expenses and journals typed by hand are on Ledger Entries, each with a reason.' },
      { id: 'reports', target: '[data-testid="link-trial"]', title: 'The reports', body: 'Trial Balance, Profit and Loss, the Balance Sheet and the Journal are one click away, and under Finance > Reports.' }
    ]
  },
  {
    key: 'ledger.entries', nav: 'ledger.entries', title: 'Ledger entries', version: 3,
    changes: [{ version: 2, steps: [{ id: 'new', target: '[data-testid="entry-new-buttons"]', optional: true, title: 'Paying out tips can be repeated safely', body: 'Pay out tips, for a person who also manages tips, now keeps one identity for the payout you are making. If the signal is lost, the window says that trying again is safe and stays open: pressing Pay out again records the payout once, and the notice says it was already recorded. It no longer sends you to the Tips screen to find out.' }] }, { version: 3, steps: [{ id: 'new', target: '[data-testid="entry-new-buttons"]', optional: true, title: 'Accounts kept by another screen are greyed', body: 'In the lists of accounts in these forms, an account that another screen keeps (stock, customer bills, suppliers, tips, gift cards, consignment, drawer cash) is now greyed and listed last, with a note on where to change it, and cannot be chosen. ZestPoint still refuses one if it is sent, with the same note.' }] }],
    steps: [
      { id: 'what', title: 'What is typed here', body: 'Everything in the ledger that a person typed, each entry with who made it and why. ZestPoint posts entries by itself from sales, payments, deliveries and stock: those are in the Ledger Journal.' },
      { id: 'new', target: '[data-testid="entry-new-buttons"]', optional: true, title: 'Ways to type an entry', body: 'Opening balances, a bank deposit, tax you paid, an expense, or a free journal of debits and credits; a person who also manages tips can pay tips out from here (a payout whose answer is lost is safe to press again: it is recorded once). Each asks why, and a journal must balance to the cent. Only people who may post ledger entries see these buttons.' },
      { id: 'lock', target: '[data-testid="entries-lock"]', title: 'Closed days', body: 'An entry must be dated after the day the books are closed through, and not in the future. Period Lock, under Finance > Set-up, closes the books.' },
      { id: 'list', target: '[data-testid="entries-table"]', title: 'Every entry, with who and why', body: 'Details shows the lines of an entry. An entry is never edited: Reverse posts the opposite entry, once, with a reason, and both stay in the list.' }
    ]
  },
  {
    key: 'ledger.lock', nav: 'ledger.lock', title: 'Period lock', version: 1,
    steps: [
      { id: 'what', title: 'Closing the books', body: 'Choose a date and nothing can be dated on or before it, whether a person typed it or ZestPoint posts it. What arrives late for a closed day, such as a bill from a till that was offline, is posted on the first open day with its true date in its description.' },
      { id: 'state', target: '[data-testid="lock-state"]', title: 'Where the books stand', body: 'Open, or closed through a date, with who closed them and why.' },
      { id: 'form', target: '[data-testid="lock-form"]', optional: true, title: 'Close, or change the date', body: 'Pick the date (yesterday at the latest), say why, and close. Anyone who may post ledger entries and works at every branch can close more of the past. Only the owner can open a closed period again.' },
      { id: 'history', target: '[data-testid="lock-history"]', title: 'Every change is kept', body: 'The history lists each change, newest first, with who made it and why.' }
    ]
  },
  {
    key: 'ledger.report.balance', nav: 'ledger.report.balance', title: 'Balance sheet', version: 1,
    steps: [
      { id: 'what', title: 'Management accounts', body: 'What the company has, what it owes, and what is left for the owner on the day you choose, worked out from what ZestPoint records. These are management accounts, not audited statements: ask your accountant to confirm them before you rely on them.' },
      { id: 'period', target: '[data-testid="report-filters"]', title: 'Choose the day', body: 'Pick the day it is as at, and one branch if you like, then press Apply.' },
      { id: 'summary', target: '[data-testid="report-summary"]', title: 'The headline', body: 'Total assets, total liabilities, the equity with the profit so far, and whether the two sides are in balance.' },
      { id: 'table', target: '[data-testid="report-table"]', title: 'Assets, liabilities and equity', body: 'Every account with a balance, in three sections with their totals. Cash, bank and loans from before ZestPoint are in it only once they have been entered as opening balances.' }
    ]
  },
  {
    key: 'ledger.report.statement', nav: 'ledger.report.statement', title: 'Account statement', version: 1,
    steps: [
      { id: 'what', title: 'One account at a time', body: 'Every movement on one account over a period, where each came from, and the balance after each one. The first row is what it held before the period and the last row is what it holds at the end.' },
      { id: 'account', target: '[data-testid="filter-account-field"]', title: 'Choose the account', body: 'Type its code or name. Chart of Accounts has a Statement link on every account that opens this with the account chosen.' },
      { id: 'period', target: '[data-testid="filter-from"]', title: 'Choose the period', body: 'Pick the dates, and one branch if you like, then press Apply.' }
    ]
  }
];

export const tourByKey = (key: string): TourDefinition | null => TOURS.find((t) => t.key === key) ?? null;
export const tourForNav = (navKey: string | null | undefined): TourDefinition | null => (navKey ? TOURS.find((t) => t.nav === navKey) ?? null : null);

/** The steps a person should see: the whole tour if they never took it, otherwise only what changed since the version they saw. */
export function stepsSince(tour: TourDefinition, seenVersion: number | null): readonly TourStep[] {
  if (seenVersion === null || seenVersion <= 0) return tour.steps;
  return (tour.changes ?? []).filter((c) => c.version > seenVersion && c.version <= tour.version).flatMap((c) => c.steps);
}
