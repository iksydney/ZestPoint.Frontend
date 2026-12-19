import { Chapter, careful, list, notYet, p, section, shot, steps, table, tip } from '../manual.types';

/** Kitchen and bar staff, the store keeper (receiving clerk) and the accountant. Default rights: ZestPoint.Data/Seed/SystemRoles.cs. */
export const KITCHEN_STAFF: Chapter = {
  id: 'kitchen-staff',
  title: 'For kitchen and bar staff',
  summary: 'Working your station\'s tickets, saying what cannot be made, asking the store for stock, and recording what you make.',
  roles: ['kitchen'],
  sections: [
    section('ks-role', 'What kitchen and bar staff can do', [
      p('The ready-made **Kitchen Staff** role works the kitchen\'s tickets, records batches and the prep list, asks the store for stock, sees the kitchen reports and records market runs. The **Bartender / Mixologist** role prepares what is sent to the bar, tells the waiter it is ready, views stock, runs bottle audits and can ask the store for stock. A bartender does **not** sell: a company gives a bartender the selling rights, or the Cashier role, if they should.'),
      p('If your role works at one station, such as the Kitchen, you see and hear only that station\'s tickets. A role with no station ticked works at every station.')
    ]),
    section('ks-tickets', 'Working a ticket', [
      p('When a waiter presses **Send**, each station gets its own ticket with only its items, and the people at that station are told: a sound on the screen the station is shown on (below) and a notification on their phone, reading for example "New order for the Kitchen: Table 7".'),
      p('Each station is shown on **one** screen, **Bar Orders** or the **Kitchen Display**. A manager chooses it on **Admin**, **Set-up**, **Preparation Stations**, with **Shown on**: a bar is usually on Bar Orders and a kitchen on the Kitchen Display. A station\'s tickets are on its screen only, never on both.'),
      p('The kitchen display (**Sell**, **Kitchen Display**) is a wall screen or tablet. It lists the tickets of the stations shown on it and sounds for each new one while it is open. **Bar Orders** (**Sell**, **Bar Orders**) is a list for the stations shown there; for those stations a sound and a prompt also appear on whatever screen you are on, and the count on the floating button goes up. A person who works only at stations shown on the Kitchen Display, and does not take orders, has no floating button and no bell at the top: they belong to Bar Orders. The two screens work the same way. (The Kitchen Display is part of some plans only. A company without it sees every station\'s tickets on **Bar Orders**, and **Preparation Stations** says so beside each station.)'),
      steps(
        'Choose the station the screen is for (Kitchen, Grill and so on). If your role works at one station, it is already chosen. The screen remembers your choice.',
        'Tickets appear by themselves, oldest first. Press **Start** (or **Take order** at the bar) to take a ticket. Only the person who took it works on it.',
        'On the kitchen display, tap an item to tick it off as you make it.',
        'Press **Bump: ready** (at the bar, **Ready: tell** and the waiter\'s name). The waiter who sent the order is told straight away.',
        'If you cannot make something, press **Can\'t make**. It asks how many and why. The waiter is told with your reason. The line stays on the bill until it is changed or voided. For an item that is sold in whole units only, the number moves in whole numbers, and if what you choose would hand back part of a unit (half a bottle) the box says so in words, for example "Tonic is sold in whole units only. Choose a whole number of them, or all.", and its button stays grey, so nothing is sent: change the numbers. Handing back all of a line is never stopped. ZestPoint checks it again, and if it refuses, its words are shown in the box in the same way, with the numbers you typed.'
      ),
      p('**All day** shows what is still to make across every ticket added up: how many burgers, how many fries.'),
      p('A ticket turns **amber** and then **red** as it waits. How many minutes that takes is set on the station by a manager.'),
      p('**Take over.** If a person who is allowed to approve voids (a supervisor or a manager) opens **Bar Orders** and sees a ticket that someone else has taken, a **Take over** button shows under the name of the person preparing it. Pressing it makes the ticket theirs, and the person who had it is told "Your order was taken over". It shows only on a ticket that has been taken and not yet marked ready, and only to people who can approve voids: for everyone else the ticket stays with whoever took it, as before. Every take-over is written in the Activity log.'),
      p('**A supervisor who does not work the bar.** A person who may approve voids but not work the bar\'s orders (the ready-made **Supervisor** role) finds **Bar Orders** in the menu too. They see the queue and the last 24 hours, and **Take over** on a ticket someone else is preparing. They are offered no **Take order**, **Ready**, **Can\'t make** or **Hand back**: those are for people who work the bar\'s orders. Their list is read when they open the screen, when they change branch, after what they do there and when they press **Refresh**; it does not update by itself, and the bell, the pop-up prompts and the sound do not count them.'),
      shot('kitchen-display', 'The kitchen display: the station\'s tickets, oldest first, with what is still to make.', 'The Kitchen display screen showing the Kitchen station\'s tickets side by side, each with a table, the items to make, a Start button and a Bump button, and an All day summary above.'),
      notYet('A supervisor on the ready-made **Supervisor** role can take a ticket over but then cannot make it, hand it back or send it, because those need the right to work the bar\'s orders. The ticket stays theirs until a manager who has both rights takes it over from them. Their **Bar Orders** list does not update by itself.'),
      careful('Marking a ticket **ready** can be called back by mistake for 30 minutes with **Recall**, unless the waiter has already collected it, or your station is set to take stock when an order is ready (the bar usually is). Stock has moved by then, and a button does not undo it: ask a supervisor to void what was a mistake.')
    ]),
    section('ks-stock-when', 'When does stock leave?', [
      p('It depends on how your station was set up. A **kitchen** usually takes its stock when the bill is **sent**. A **bar** usually takes it when you mark the order **ready**. This is why marking the bar\'s tickets ready on time matters: until you do, the shelf in ZestPoint still shows the bottles.')
    ]),
    section('ks-phone', 'Working a station from your phone', [
      p('If your role works at a station, the phone app has a **Station** tab. It lists your station\'s tickets in three groups: **Being made by you**, **Waiting** and **Being made by someone else**. You can take a ticket, mark it ready and say what cannot be made. A new ticket sounds the alert and buzzes. It needs a signal.'),
      p('**Take over.** A person who may approve voids sees **Take over** on a ticket that another person is preparing. The phone asks first, then the ticket is theirs and the person who had it is told. It is not offered on a ticket nobody has taken, and not to anyone else. The Station tab is shown only to people whose role may work the bar\'s orders, so the ready-made **Supervisor** role, which may approve voids but not work the bar, has no Station tab and cannot do this from a phone: give the person a role that can do both.'),
      notYet('The phone cannot tick off single items, and cannot call back a ticket that was marked ready. Use the website\'s Kitchen Display for those. The phone has no screen for batches, store issues or market runs.')
    ]),
    section('ks-store', 'Asking the store for stock', [
      p('When the kitchen runs low, ask the store. Open **Kitchen**, **Store Issues**, press **Ask the store for stock**, choose your station, the items and how much. The store hands over what it can, and you press **Confirm what arrived**. The stock then sits in your station\'s own place.'),
      list(
        'The person who asks cannot hand the stock over, and the person who handed it over cannot confirm it.',
        'If less arrives than was handed over, say so when you confirm. The difference is shown and the store is told.',
        'You can cancel a request that has not been handed over.'
      ),
      careful('Your station needs its own stock place before it can ask. If ZestPoint says **The Kitchen has no stock place at this branch yet**, ask a manager to set one up on **Stock**, **Bin Locations**.')
    ]),
    section('ks-batches', 'Recording what you make', [
      p('For things made once and sold in portions, a cake or a pot of stew, record each batch on **Kitchen**, **Production**. The chapter **A day in the kitchen** explains it step by step.')
    ]),
    section('ks-waste', 'Writing off waste', [
      p('When food is lost, record it so that stock stays right: open **Stock**, **Adjustments**, pick the item, take the quantity away and choose the reason. The kitchen has four of its own: **Prep trim**, **Spoiled in store**, **Staff meal and tasting**, and **Remade or thrown away after cooking**. They show on the **Kitchen Waste Report**.')
    ]),
    section('ks-wrong', 'When something looks wrong', [
      list(
        '**No tickets are showing.** Check the station chosen at the top. Check your role works at that station. Check the station is shown on this screen: a station shown on Bar Orders has no tickets on the Kitchen Display, and the other way round. A screen with no station on it says so and where to change it. A company that has the bar man method switched off sends nothing to stations.',
        '**This ticket is for the Bar, which your role does not work at.** You are on a role limited to another station. Ask a manager.',
        '**Someone else took the ticket.** The first person to take a ticket owns it. The screen says who has it.',
        '**A sound for the wrong station.** Ask a manager to tick the right station on your role.'
      )
    ])
  ]
};

export const STORE_KEEPER: Chapter = {
  id: 'store-keeper',
  title: 'For the store keeper',
  summary: 'Receiving deliveries against their orders, putting stock in bins, giving the second key, and handing stock to the kitchen and bar.',
  roles: ['store'],
  sections: [
    section('sk-role', 'What a store keeper can do', [
      p('The ready-made **Receiving Clerk** role receives deliveries at the dock: checks goods against orders, puts them in bins and can give the second key. It can also print labels, ask for and hand out store issues and record market runs. It cannot raise orders, and it does not see costs.')
    ]),
    section('sk-receive', 'Receiving a delivery', [
      steps(
        'Open **Purchasing**, **Goods Receiving**. It lists what is waiting at your branch: orders, returns to release, transfers in, and deliveries holding lines for a second person.',
        'Open the order and press **Receive**. You see each line: ordered, received before, and what is still **outstanding**.',
        'Check what arrived. Type or scan each item and its count, or press **Receive all lines (100%)** if all of it is right. Accepted quantity can never be more than what is outstanding.',
        'Press **Details** on a line to set its **bin**, its **lot code** (needed for some items), its **expiry date**, and how many you **turned away** because they were damaged or wrong.',
        'Fill in the **receiving bay** and the **security seal** if you use them.',
        'Press the commit button and confirm. The stock goes up in the bins you chose.'
      ),
      shot('goods-receiving', 'Receiving: each line against its order, with its bin and expiry date.', 'The Goods Receiving screen for a purchase order, with one row for each item showing ordered, outstanding and accepted quantities, a bin, and buttons to receive all lines and commit.'),
      tip('If an item has a **shelf life** on its stock card, ZestPoint fills the expiry date for you from the day it arrives. A delivery with no lot code you typed gets the lot of the day it came.'),
      careful('You cannot receive an order you raised yourself. The owner may, and a delivery with no earlier order has none to raise.')
    ]),
    section('sk-waiting', 'Goods booked without an order, waiting for a second person', [
      p('Goods that come with no order (**Purchasing**, **Purchase Orders**, document type **Direct Consignment In**: the goods without an order of this manual) are booked straight away unless they are worth more than the company\'s **second-person limit**, which is set in **Admin**, **Set-up**, **Settings**, in the part **A second person for large bookings**. Above it, nothing is booked yet: ZestPoint says "Sent for a second person to confirm. Nothing is booked yet." and the booking waits on **Goods Receiving**, in the list **Goods without an order, waiting to be confirmed**. The people who may receive goods are told. Stock does not move until a second person confirms.'),
      p('The value ZestPoint compares with the limit is the higher of the cost typed and the item\'s average cost, times the quantity accepted, added up over the lines. A value exactly equal to the limit needs nobody. A limit of 0 makes every booking wait. If no limit is set, no booking waits.'),
      steps(
        'Open **Purchasing**, **Goods Receiving** and look at **Goods without an order, waiting to be confirmed**. **Show** chooses between **Waiting**, **Confirmed**, **Turned down**, **Taken back** and **Let go**.',
        'Press **Lines** to see what was booked: the quantity, the item and its cost.',
        'To book it, press **Confirm**, add a note if you like, and press **Confirm and book**. The goods go into stock exactly as they were typed, a goods received note is made, and the person who booked them is told. A link to the note then shows on the row.',
        'To refuse it, press **Turn down**, type why (3 to 500 characters), and press **Turn it down**. Nothing is booked, and the person who booked it is told why.'
      ),
      list(
        '**The person who made the booking cannot confirm it**, and that includes the owner. Their row shows **Another person confirms** and **Take it back** instead. With **Another person confirms**, somebody else types their own staff code and PIN, or their own e-mail and password, in the box; ZestPoint checks them, keeps nothing of them, and confirms the booking in that person\'s name. That person must be allowed to receive goods at the branch.',
        '**Take it back** cancels the booking: nothing is booked.',
        'A booking that nobody confirms or turns down within **7 days** is **let go**: it is never booked, and the person who made it is told, so that they book it again if the goods are really there.',
        'Goods that wait are written in the **Activity log** at each step: waiting, confirmed, turned down, taken back, let go.'
      ),
      tip('A bin marked **High security** is a different rule (**Giving the second key**, below): that one holds one line of a delivery, whatever it is worth. Waiting for a second person because of its value applies to goods booked with no order.')
    ]),
    section('sk-problems', 'When something is wrong with a delivery', [
      list(
        '**Damaged or wrong goods.** Put their number under **Turned away**. They are recorded as a problem. You can attach photos, and a **claim slip** with its own number can be issued for the supplier.',
        '**More arrived than was ordered.** ZestPoint will not accept more than is outstanding. Ask a manager to change the order, or send the extra back.',
        '**A line is for a high-security bin.** The screen says **Second key needed**. The stock is held, not counted, until another person confirms it.'
      )
    ]),
    section('sk-second-key', 'Giving the second key', [
      p('Some bins are marked **High security**, for expensive goods. A line going into one is saved but held. Another person who may receive goods, signed in on their own device, opens the delivery and confirms it (with a note) or refuses it with a reason. Only then does it count as stock.'),
      p('When a delivery is waiting for you, the people who can receive goods are told: "A delivery is waiting for a second person". The person who received it is not asked.')
    ]),
    section('sk-bins', 'Bins', [
      p('**Stock**, **Bin Locations** shows each shelf, cage and cellar and what it holds. You can move stock between bins (a reason is optional), and set a bin as the default for an item at a branch. Ordinary bins are used first, then secure ones.'),
      shot('bins', 'Bin Locations.', 'The Bin Locations screen listing a main shelf, a cellar, a secure cage and the kitchen\'s own bin with the number of items each holds.')
    ]),
    section('sk-issues', 'Handing stock to the kitchen or bar', [
      p('A station asks the store on **Kitchen**, **Store Issues**. When it does, you are told. Open the request and press **Hand over**, say how much of each line you hand over, and press **Hand it over**. It may be less than was asked. Stock moves from your bin to the station\'s own place.'),
      list(
        'You cannot hand over a request you made yourself.',
        'Whoever hands stock over cannot be the one who confirms it arrived: someone at the station does.',
        'If the store does not hold enough, ZestPoint says which item and refuses that line.'
      ),
      shot('store-issues', 'Store Issues: requests from the kitchen and bar, and where each is.', 'The Store Issues screen listing requests from the Kitchen and the Bar with their numbers, the items asked for and issued, their status, and buttons to hand over, confirm and cancel.')
    ]),
    section('sk-consignment', 'Sending goods out to an agent', [
      p('Some businesses give goods to an agent to sell for them. **Stock**, **Consignment Out** keeps track of it: the goods leave the branch\'s shelf at once, and stay yours.'),
      steps(
        'Press **Agents** and add the agent: a name, and a phone number and address if you like.',
        'Press **Send goods out**, choose the agent, add each item, and type how many and the **agreed price each**. Press **Send out**. Sending needs the right to manage consignments and the right to manage products and prices.',
        'When the agent tells you what has sold, find their consignment, press **Record sold**, type how many of each, and press **Open the bill**. ZestPoint opens one bill for the agent at the agreed prices, and it is paid at the till.',
        'When goods come back, press **Record returned**, type how many of each, and press **Put back on the shelf**.'
      ),
      list(
        'A bill that has not been paid can be taken back with **Take back**. It asks why. The bill is closed and the goods count as still with the agent.',
        'Goods with an agent are not in the branch\'s stock figures, its counts or the Stock Value report. They are on this screen, on the stock card and in the books.',
        'A serial-numbered item, a package, a dish made from a recipe and an ingredient cannot be sent out, and neither can more than the branch can spare.'
      ),
      notYet('ZestPoint does not work out an agent\'s commission and keeps no running account of what an agent has paid: each sale is a bill, paid at the till. The price agreed cannot be changed once the goods have gone: record them returned and send them out again at the new price.')
    ]),
    section('sk-labels', 'Labels and counting', [
      list(
        '**Labels.** **Stock**, **Labels** prints shelf and barcode labels for items. A label printer must be set up first (**Admin**, **Set-up**, **Printers**).',
        '**Counting.** A stock take is counted on **Stock**, **Reports**, **Stock Take Report**, or on the phone, where counting works even without a signal. Someone else approves it. A person whose role may only approve a count can still open the screen: they find the count that was submitted and approve it. The **Variance report** tab shows only to those who may view counts, and **New stock take** only to those who may make them.',
        '**Looking up.** On the phone, the **Stock** tab looks an item up by name or by scanning its barcode.'
      ),
      notYet('Expired stock stays on the count until someone writes it off. ZestPoint warns about it but does not remove it.')
    ]),
    section('sk-wrong', 'When something looks wrong', [
      list(
        '**An order is not in the queue.** It may not be approved yet. It shows as Posted and awaiting approval until someone else approves it.',
        '**I cannot open the order itself.** Receivers open the receiving screen, not the order. That is the rule.',
        '**A request for stock says there is no stock place.** The station needs a bin of its own: ask a manager.',
        '**The stock I received does not show.** If a line went into a secure bin, it waits for the second key.'
      )
    ])
  ]
};

export const ACCOUNTANT: Chapter = {
  id: 'accountant',
  title: 'For the accountant',
  summary: 'The ledger, what posts to it and what you type, closing a period, the balance sheet, paying suppliers, and the reports to check at the end of a month.',
  roles: ['accountant'],
  sections: [
    section('acc-role', 'What an accountant can do', [
      p('The ready-made **Accountant** role has financial reporting, valuation and cost visibility, no POS operation and no stock editing. It sees the ledger, the sales and stock reports, supplier payments and the kitchen reports, and it can export reports. It also holds the right to **post ledger entries**: to type them, reverse them and close the books. The owner holds that right too. The Company Administrator role does not, and an owner can give the right to another role on **Staff**, then **Roles**. The Accountant can also **add and change accounts** on **Chart of Accounts**. That right was given to the Accountant role later: a company that was already using ZestPoint is given it once, in its ready-made Accountant role (a role the company made itself is not changed). The owner, the Company Administrator, a General Manager and a Branch Manager hold it too.')
    ]),
    section('acc-ledger', 'The ledger: posted for you, and typed by you', [
      p('Most of the ledger is kept for you. Every sale, payment, refund, delivery, stock movement and supplier payment posts its own balanced entry, from what was recorded, and ZestPoint does this by itself every few minutes. **Finance**, **Chart of Accounts** shows each account and what it holds today, and how far posting has got; **Statement** beside an account shows every movement on it. **Trial Balance**, **Profit and Loss**, **Balance Sheet**, **Account Statement** and **Ledger Journal** are under **Finance**, **Reports**. What only you know, such as the cash and bank balances you started with, the rent you paid or a tax payment, you type yourself on **Ledger Entries**.'),
      table(['What happened', 'What posts'], [
        ['A bill is paid or refunded', 'Customer bills and the way it was paid; sales per account; tax collected; tips owed to staff; discounts given; what rounding the bill\'s total added or took off (**Bill rounding**); refunds given (the goods), with the tax a refund gave back taken off tax collected and its tip off tips owed'],
        ['A payment is taken', 'Cash on hand, card takings or transfer takings, against customer bills'],
        ['Goods are received', 'Stock (at what was paid, after discount, without tax), tax on purchases, and suppliers owed'],
        ['Stock is sold', 'Cost of goods sold against stock, at the cost recorded at the time'],
        ['Waste, spillage, breakage or an adjustment', 'Stock losses and gains against stock'],
        ['Goods are returned to a supplier', 'Supplier returns against stock; the supplier\'s balance falls'],
        ['A supplier is paid', 'Suppliers owed against cash on hand or the bank'],
        ['Cash goes in or out of a drawer', 'Cash on hand against drawer cash in and out'],
        ['A shift closes with a difference', 'Cash on hand against cash over and short'],
        ['A gift card is sold or spent', 'Gift cards outstanding (a liability). A card sold is not income; spending it is.'],
        ['Tips are paid out on the **Tips** screen', 'Tips owed against cash on hand or the bank']
      ]),
      p('Every company starts with a ready-made list of accounts that you can rename and add to, for example 1000 Cash on hand, 1200 Stock, 2000 Suppliers owed, 4000 Sales, 5000 Cost of goods sold and 5100 Stock losses and gains, and six plain running-cost accounts for rent, wages, utilities, transport and fuel, repairs and other expenses. ZestPoint finds accounts by their role, so a renamed account still works. Each stock group can name its own sales and stock accounts, and so can an item; if neither does, the company\'s standard ones are used.'),
      tip('Opening **Chart of Accounts** or a report posts nothing. The line on **Chart of Accounts** says how far posting has got ("Posted up to ..."), and **Bring up to date** posts what is waiting at once. Posting never touches the sale itself, so it can never slow or stop one.'),
      shot('ledger', 'Chart of Accounts: each account and what it holds today, and how far posting has got.', 'The Chart of Accounts screen listing the ledger accounts with their codes, types and current balances, a line saying how far posting has got, a button to bring the ledger up to date, and a Statement link beside each account.')
    ]),
    section('acc-entries', 'Entries you type: Ledger Entries', [
      p('**Finance**, **Entries** (the screen is called **Ledger Entries**) lists every entry a person typed, newest first, with who made it, when and why. Filter it by kind, by status (live, reversed, or the reversals themselves) and by dates. If you may post ledger entries, six buttons at the top type a new one:'),
      table(['Button', 'What it records', 'What it posts'], [
        ['**Opening balances**', 'What the books held on the day you start: cash, bank, loans and other plain accounts', 'Each thing the company has is a debit, each debt a credit, and the difference goes to **Opening balances**'],
        ['**Bank deposit**', 'Cash, card takings or transfer takings taken to the bank, with the bank\'s fee if it kept one', 'The bank receives the amount less the fee, **Bank and card charges** takes the fee, and the cash or takings account gives up the whole amount'],
        ['**Pay out tips**', 'Tips paid to a staff member', 'Nothing typed into the ledger: it is the Tips register\'s own payout (see below)'],
        ['**Pay tax**', 'A tax payment you have already made', '**Tax collected** falls by the amount settled (or the account a rate keeps its tax in, which you choose under **Tax settled from** when a rate has one; a rate is given its account on **Tax Rates**), **Tax on purchases** falls by the amount claimed back, and cash or the bank pays the difference. ZestPoint pays nothing'],
        ['**Expense**', 'Rent, wages, utilities and the like, paid from cash or the bank, with the tax on it if there was any', 'The running-cost account and **Tax on purchases** rise, and cash or the bank falls by both'],
        ['**Journal**', 'Any entry you can write as debits and credits', 'Exactly the lines you type, which must balance to the cent']
      ]),
      p('For example, rent of 300,000 with 22,500 tax, paid from the bank, is posted as 300,000 to the rent account and 22,500 to **Tax on purchases** (debits) against 322,500 out of the bank (a credit).'),
      list(
        '**Every entry asks why.** The reason (5 to 500 letters) is kept with the entry and in the activity log, with your name and the time.',
        '**A date after the books were closed through, and not in the future.** See **Closing a period**.',
        '**A branch, or the whole company.** An entry for the whole company needs access to every branch; someone who works at some branches chooses one of theirs.',
        '**Some forms warn you before they post:** banking more than the account holds that day, settling more tax than is owed, giving an opening balance to an account that already has entries, or paying an expense in cash (a shift\'s drawer count does not know about it). Read the note, and press **Post anyway** if it is right.',
        '**Sent twice, posted once.** If the connection drops as you press the button, press it again: ZestPoint recognises the same entry and says **That entry was already posted.**',
        '**Some accounts cannot be typed into.** Stock, Customer bills, Suppliers owed, Tips owed, Gift cards, goods out on consignment, Drawer cash in and out, Rounding and Bill rounding are kept by their own screens (and so is any account an item or stock group uses for its stock), so an entry on them is not allowed, with a note on where to change it. In the account lists of the entry forms these accounts are greyed and listed last, with the same note, and cannot be chosen; if one is sent all the same, the refusal appears under the line that chose the account. **Account Statement** names who keeps such an account but still lets you choose it, because reading an account is not typing into it.',
        '**A journal must balance exactly.** Each line is a debit or a credit, never both, with at most two decimals; no account can be on both sides; at most 50 lines. The window shows the debits, the credits and the difference as you type, and ZestPoint refuses an entry that does not balance and says by how much.'
      ),
      p('**Pay out tips** is a shortcut to the **Tips** screen\'s own payout, for a person who holds both the right to post ledger entries and the right to manage tips. It is the same payout with the same limits: nobody can be paid more than they are holding. It does not appear in the list of entries typed by hand, because ZestPoint posts it to the ledger by itself from the Tips register, like any other tips payout; look for it in **Ledger Journal**. A donation is recorded on the **Tips** screen. Each payout carries an identity of its own: if the signal is lost while you press **Pay out**, the window says that trying again is safe and stays open, and pressing it again records the payout once ("That payout was already recorded.").'),
      steps(
        'Press **Details** on an entry to read its lines. Each account is a link to its statement.',
        'To correct a wrong entry, press **Reverse**, say why, and choose the date of the reversal. ZestPoint posts a new entry that does the opposite, and the original stays on the list, marked **Reversed by entry N**.'
      ),
      list(
        '**An entry is never edited or deleted.** The reversal and the original both stay, so the history is complete.',
        '**An entry can be reversed once.** A reversal cannot be reversed: post a new entry instead.',
        '**Only an entry a person typed can be reversed here.** An entry ZestPoint posted from a sale, a payment, a delivery or a stock movement is corrected where it came from, and the ledger follows.',
        '**The reversal needs a date after the books were closed through.** The original may sit in a closed period; it stays exactly as it was.'
      ),
      shot('ledger-entries', 'Ledger Entries: the six buttons, and every entry typed by hand with who made it and why.', 'The Ledger Entries screen with a line saying the books are open, six buttons for opening balances, bank deposit, pay out tips, pay tax, expense and journal, filters, and a table of entries typed by hand with their date, kind, amount, who made them, why and status.')
    ]),
    section('acc-lock', 'Closing a period: Period Lock', [
      p('**Finance**, **Set-up**, **Period Lock** closes the books up to a date. After that no entry can be dated on or before that day, whether you typed it or ZestPoint posts it. The date can be yesterday at the latest.'),
      list(
        '**Who may.** Anyone who may post ledger entries and works at every branch can close the books, or close more of them. Only the owner can open a closed period again, by choosing an earlier date or opening every period. A person who may not do something is not offered it, and the screen says why in a sentence.',
        '**Why.** Closing and opening both ask why (5 to 300 letters). Every change stays in the history on the same screen, with who made it and when.',
        '**What arrives late is still posted.** A bill sent from a till that was offline, a bill corrected after the books were closed, a tip payout or a supplier payment dated in the past: ZestPoint posts it, it never drops it, but it dates it the first open day, the day after the lock, with its true date written in its description. The closed period does not change, and the open one receives the difference.',
        '**Closing needs the ledger up to date.** When you close further, ZestPoint first posts what is waiting. If there is still too much to post it says so; try again in a few minutes.',
        '**A person who works at some branches only cannot close the books,** because the lock covers the whole company.'
      ),
      tip('A sensible order the first time: type the **Opening balances**, check the **Balance Sheet**, and close the books once the figures are agreed.'),
      shot('ledger-lock', 'Period Lock: where the books stand, the date to close through, and every change kept.', 'The Period Lock screen showing the books closed through yesterday, who closed them and why, the form to change the date with a reason, and the history of changes.')
    ]),
    section('acc-statements', 'The Balance Sheet and the Account Statement', [
      p('The **Balance Sheet** (under **Finance**, **Reports**) shows what the company has, what it owes and what is left for the owner on the day you choose (**As at**), from the entries posted up to the end of that day. It lists **Assets**, **Liabilities** and **Equity**, each with its total, and says whether the two sides are **In balance**.'),
      list(
        '**It is management accounts,** worked out from what ZestPoint records. It is not an audited statement: ask your accountant to confirm it before you rely on it or show it to a bank or a tax office.',
        '**One profit line.** Equity ends with **Profit since the books began**: every income less every expense posted. ZestPoint does not close a year, so it does not separate this year\'s profit from earlier years.',
        '**A balance on the other side moves.** An asset with a credit balance (usually **Customer bills**, the money customers have paid on bills not finished) is shown under liabilities, and a debt with a debit balance (usually **Drawer cash in and out**) under assets, with the name saying so. Every figure shows positive.',
        '**It is not complete until you enter what you started with.** Cash, bank and loans from before ZestPoint are in it only once you post **Opening balances**, and running costs only once they are entered as expenses.',
        '**With a branch chosen,** entries that belong to no branch are left out, so the two sides may differ; the report says so.'
      ),
      p('The **Account Statement** shows one account over a period: the **Balance brought forward**, a row for every movement (the day, the entry\'s number, where it came from, what it was, its debit and credit, and the **running balance**) and the **Closing balance**. Choose the account in the **Account** box, or press **Statement** beside an account on **Chart of Accounts**. The running balance is worked the way round that is normal for the account: debits less credits for an asset or an expense, credits less debits for the others.'),
      p('**Ledger Journal** has two columns for entries a person typed, **By** and **Why**, and names where every entry came from in words (**Sale**, **Payment**, **Stock movement**, **Expense (typed)** and so on).'),
      shot('ledger-balance', 'The Balance Sheet: assets, liabilities and equity on one day, with the note that they are management accounts.', 'The Balance Sheet report showing total assets, total liabilities, equity with the profit so far and whether the two sides are in balance, a table of accounts in three sections, and notes saying these are management accounts and not audited statements.')
    ]),
    section('acc-sales-tax', 'Tax: the Sales Tax Report, tax by rate and Bill rounding', [
      p('ZestPoint works the tax out for each item at the rate on its stock card (see **Your first day**, **Tax rates**), so the books can show it rate by rate. The **Sales Tax Report** is under **Sell**, **Reports**, for the people who may read the **Summary Income Report**. Choose the dates, a branch if you like, and **Show**: **By rate**, **By branch and rate**, **By business day and rate** or **By month and rate**.'),
      table(['Column', 'What it holds'], [
        ['**Rate** and **Percent**', 'A rate and the percentage the bills recorded when they were sold. If a rate\'s percentage changed in the period you see one row for each percentage, and nothing is worked out again at today\'s rate. A branch\'s own percentage is its own row, and **Exempt** and a rate of 0% are rows of their own.'],
        ['**Net sales**, **Tax charged**, **Gross sales**', 'What was sold before tax, the tax on it and the two together. Where prices include the tax it is taken out of the price; where they do not, it is added. Net plus tax is gross on every row.'],
        ['**Tax refunded**, **Net tax**', 'The tax that refunds made in the period gave back (by the date of the refund, whichever sale it was on), and the tax charged less that: what the ledger\'s tax accounts hold for the period.'],
        ['**Basis**', 'Empty for a bill whose tax was kept by rate. For an older bill it says that only the tax is known.']
      ]),
      list(
        '**Tax charged is the same figure as on the Summary Income Report,** for the same dates and branch. A **Total** row adds the columns up, and the notes under the report say how it is read.',
        '**Bills closed before ZestPoint kept the tax by rate** have no net or gross to show. They are listed under the one rate they were charged at, with the tax only: **Net sales** and **Gross sales** read **not recorded**, and the Basis column says so. Refunds made before then have no tax by rate either, and a note names how many.',
        '**A refund** gives back its share of each rate\'s tax in the proportions of the whole bill (items, tax, rounding and tip), and the refund that gives the last of the money back takes whatever tax is left.',
        '**Export CSV** makes a file a spreadsheet opens, if your role may export. It is recorded in the activity log.'
      ),
      p('The **Summary Income Report** has a line **Bill rounding** (and, branch by branch, a column of that name) when a branch has rounded some bill\'s total in the period: what rounding added, or below zero took off. It is not part of sales.'),
      p('When a bill is refunded, the **Summary Income Report** deducts from **Net sales** only the goods\' share of the refund, as **Returns and refunds**. A refund also gives back its share of the tax and of the tip, and these have lines of their own, **Tax refunded** and **Tips refunded**, that are not taken off net sales (**Tax charged** and **Tips** are the bills\' own figures, before the refunds). Branch by branch, the same two figures are columns, as they are on **Daily Sales** (by business day, by hour, by branch and by terminal), **Sales Analysis** (by day, hour, branch, staff member and customer, for the tax and the tip), **Staff Sales** and **Head Office Overview**. On the terminal view of **Daily Sales** a refund is on the terminal of the shift its payment was taken under, whoever made the refund and whenever it was made, and a payment taken with no shift running is on the row **No shift recorded**. The report\'s notes say how refunds are deducted. **Refunded to customers** is the money that left, by the date of the refund. A line **Price differences forgiven** (what managers forgave of a shortfall left after an offline cash payment) and a line **Cash owed back** (cash an offline till took above the total) are there only when something was forgiven or owed, and **Payments History** has an **Owed back** column.'),
      p('In the ledger, a sale credits its tax to **Tax collected**, or to the account a rate was given on **Tax Rates**. A bill that holds tax inside its prices has that tax taken out of the sales of just those items, to the cent. What rounding a bill\'s total added or took off is posted to **Bill rounding**, a running-cost account kept by the till: a gain shows as a minus. A refund takes the tax it gave back off **Tax collected** rate by rate, its tip off **Tips owed**, and only the goods go to **Refunds given**. An older bill is posted as it always was. **Ledger Journal** and **Account Statement** show all of it.'),
      shot('sales-tax-report', 'The Sales Tax Report: each rate with its net sales, tax charged, gross sales, tax refunded and net tax.', 'The Sales Tax Report listing the standard rate, a zero rate and the exempt rate with their percentages, net sales, tax charged, gross sales, tax refunded and net tax, a totals row, the three headline figures above the table and the notes below it.')
    ]),
    section('acc-suppliers', 'Paying suppliers', [
      steps(
        'Open **Purchasing**, **Supplier Payments**. It shows what you owe each supplier: the **Goods received**, what you have **Paid**, the **Credit notes** and what is **Owed**, which is the goods received less what you paid and less the credit notes.',
        'Record a payment against a supplier. Payments are applied to the oldest received goods first.',
        'A wrong payment is reversed, never edited: the reversal is its own entry with a reason.'
      ),
      p('A credit note is made when goods you sent back to a supplier (**Return to supplier** on **Purchase Orders**) are released at **Goods Receiving**; it takes what you owe that supplier down. You cannot overpay: a payment above what is owed is refused. The reports **Aged Suppliers Report**, **Supplier\'s Statement of Account**, **Purchases Report** and **Purchases Tax Report** show the rest.'),
      notYet('There is no supplier invoice register. Purchases are recorded when goods are received, and payments are recorded separately. Supplier payments need access to every branch, because a supplier is the company\'s.')
    ]),
    section('acc-reports', 'Reports to check each month', [
      table(['Check', 'Report', 'Where'], [
        ['Sales, discounts, tax, tips and payments', '**Summary Income Report**, **Payments History**', '**Sell**, **Reports**'],
        ['The tax you charged, rate by rate, and what refunds gave back', '**Sales Tax Report**', '**Sell**, **Reports**'],
        ['Cash an offline till took that does not match ZestPoint\'s total, and what is still open', '**Offline Price Differences**', '**Sell**, **Reports**'],
        ['Every void, and who authorised it', '**Void History Report**', '**Sell**, **Reports**'],
        ['Tips held and paid out', '**Tips Report**', '**Sell**, **Reports**'],
        ['What the stock is worth', '**Stock Value Report**, **Cost Prices Report**', '**Stock**, **Reports**'],
        ['How long stock has sat', '**Stock Aging Report**', '**Stock**, **Reports**'],
        ['What you owe suppliers', '**Aged Suppliers Report**', '**Purchasing**, **Reports**'],
        ['The books balance', '**Trial Balance**, **Profit and Loss**, **Balance Sheet**', '**Finance**, **Reports**'],
        ['What one account is made of', '**Account Statement**', '**Finance**, **Reports**'],
        ['Entries typed by hand, and who typed them', '**Ledger Entries**, **Ledger Journal**', '**Finance**'],
        ['What the kitchen lost, and what a batch gave', '**Kitchen Waste Report**, **Production Variance Report**, **Actual Against Expected Use Report**', '**Kitchen**, **Reports**'],
        ['Money spent at markets that was not stock', '**Market Run Expenses Report**', '**Purchasing**, **Reports**']
      ]),
      p('Reports can be exported to a file (a CSV that a spreadsheet opens) and printed, if your role allows it. Export is recorded in the activity log.')
    ]),
    section('acc-limits', 'What to know about the figures', [
      notYet('ZestPoint records the tax paid on purchases (**Tax on purchases**, the **Purchases Tax Report**) but does not work out what you may reclaim, and there is no exemption for one customer, no tax on a tip and no fiscal printer or electronic invoice. Whether a figure is the one your tax office wants is for your accountant.'),
      notYet('The **Multi-Currency Report** shows sales and payments in each currency and uses no exchange rates: it does not convert one currency into another.'),
      notYet('The **Balance Sheet** is management accounts, not audited statements. It has one **Profit since the books began** line: ZestPoint does not close a year, compare with an earlier year, write notes or work out a tax return.'),
      notYet('A refund made before ZestPoint separated the tip from the goods keeps its tip in **Refunds given**, as it was posted: nothing already posted is rewritten. From then on a refund\'s goods go to **Refunds given**, its tax comes off **Tax collected** rate by rate and its tip comes off **Tips owed**.'),
      notYet('A dish or drink that was made and then voided as thrown away stays in **Cost of goods sold**. It is not yet moved to **Stock losses**.'),
      notYet('The goods and cash of a market run, and the ingredients and portions of a production run, are not posted to the ledger yet, so **Stock** and cash on the Balance Sheet are off for a company that uses them.'),
      notYet('Changing an item\'s average cost by hand is not posted to the ledger yet, so the **Stock** account and the **Stock Value Report** can differ for that item.'),
      notYet('Some figures are labelled estimates on the report itself: how much is left of a batch, and the age of stock when it is worked out from the ledger. The report says so in a note.'),
      careful('Card and transfer payments are recorded, not charged. Reconcile them against your card machine and bank statements, not against ZestPoint.')
    ]),
    section('acc-wrong', 'When something looks wrong', [
      list(
        '**The ledger looks old.** ZestPoint posts it by itself every few minutes, and **Chart of Accounts** says how far it has got. Press **Bring up to date** to post what is waiting now.',
        '**An entry is refused because of its date.** The books are closed through that day or a later one, or the date is in the future. Choose a later day, up to today, or ask the owner to open the period.',
        '**An account is greyed in the list, or an entry is refused for an account.** That account is kept by another screen (stock, customer bills, suppliers, tips, gift cards, consignment, drawer cash). The note beside it says where to change it, and it cannot be chosen; if an entry reaches ZestPoint with it all the same, the refusal says the same.',
        '**An account I need is not there.** An accountant adds one on **Chart of Accounts** (**New account**), and so can the owner, an administrator, a general manager and a branch manager. A role the company made itself needs **Add, rename and switch off ledger accounts** ticked on **Staff**, **Roles**.',
        '**A tips payout I made is not in the list of entries.** It is posted from the Tips register. Look in **Ledger Journal**, or on the **Tips** screen.',
        '**I pressed Pay out tips again because the answer was lost.** It is safe: ZestPoint recognises the same payout and records it once.',
        '**Stock in the ledger and the stock value disagree.** Stock that is waiting for a second key is left out of the ledger until it is released. A line that was held is posted as provisional and replaced when it is released.',
        '**Sales on the reports and on the dashboard differ.** A bill that sold a gift card is left out of the sales figures, because a card sold is not a sale. Collections still include the money taken.',
        '**A report is blank for a branch.** The report covers only the branches your role may see, and says so in a note.'
      )
    ])
  ]
};
