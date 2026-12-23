import { Chapter, careful, list, notYet, p, section, shot, steps, table, tip } from '../manual.types';

/** The cashier's chapter and the waiter's. Wording of the refusals is the server's own (OrderService, PaymentService, AuthService). */
export const CASHIER: Chapter = {
  id: 'cashier',
  title: 'For the cashier',
  summary: 'Starting your shift, taking payment, receipts, refunds and voids, and ending the day with the drawer right.',
  roles: ['cashier'],
  sections: [
    section('cashier-role', 'What a cashier can do', [
      p('The ready-made **Cashier** role takes orders and payments, starts and closes their own shift, sees their own sales, and can put a bill on layby. It cannot give discounts, approve voids or refund. For a void a supervisor or manager types their code and PIN on your till; a refund needs a manager who may refund (by default the General Manager, the Company Administrator or the owner, not the Supervisor). You can do the same work on the website\'s till or on the phone app.'),
      table(['You need this right', 'To'], [
        ['Open the POS, create and change orders', 'Open bills, add and change items, send'],
        ['Take payments and close tabs', 'Take payment'],
        ['Split, merge and transfer tabs', 'Split a bill, merge bills, move or hand over a bill'],
        ['Start a trading shift; count the till and close it', 'Start and end your shift'],
        ['See your own sales', 'The **My Sales** screen']
      ])
    ]),
    section('cashier-shift', 'Starting your shift', [
      p('The moment you open **Sell**, **Point of Sale**, a box called **Start your shift** stands where the till would be. Signing in asks you for nothing, and every other screen opens without a shift. You cannot use the till until you start a shift, and the box always has a way back (a button to the **Dashboard**, or to the first other screen you may use, and the menu) and **Sign out**.'),
      steps(
        'Count the cash in the drawer.',
        'Type it under **Cash in the drawer now (opening float)**.',
        'Tick **I have counted the drawer and this amount is right.** and press **Start shift**. The till opens at once.'
      ),
      shot('shift-gate', 'The box that stands where the till would be, until a shift is started.', 'The Point of Sale screen before a shift is started: a box called Start your shift with the opening float, a tick to say the drawer was counted, a Start shift button, a button back to the Dashboard and a Sign out button.'),
      p('The box is the same for everyone who sells or takes orders: cashiers, waiters, supervisors, managers and the owner. ZestPoint gives you a **till number** by itself, the lowest one at your branch that nobody else is using. You do not choose it. A shift belongs to one person, one branch and one till.'),
      p('You can also start a shift on **Sell**, **Start / End of Day**. Without a connection the shift is started on your device, and ZestPoint gives you the till number when the connection is back.'),
      list(
        '**A shift at another branch.** A person can have only one shift at a time. If yours is running at another branch, the box says so: change the branch at the top to that one, or end that shift first on **Start / End of Day**.',
        '**No right to start a shift.** If your role does not allow it, the box says "You need the right to start a shift before you can sell. Ask a manager to give it to you." and the till stays closed.'
      ),
      notYet('ZestPoint accepts a bill or an order with no shift behind it. The one thing it refuses is a payment taken by a person with no shift running, and only while **Staff must start a shift before taking payments** is ticked in **Settings** (it is ticked for every company). If your company\'s plan does not include **Start / End of Day**, nobody can start a shift, so the till opens without asking.'),
      shot('day-management', 'Cash in and cash out are recorded under the shift, each with a reason.', 'The Start and End of Day screen showing a shift with its float, the cash taken, a cash in and a cash out each with a reason, and the cash expected in the drawer.')
    ]),
    section('cashier-pay', 'Taking payment', [
      p('Open **Sell**, **Point of Sale**. Pick the bill from the list on the left, check it, and press **Pay**. The amount is on the button.'),
      steps(
        'Choose how it is paid: **Cash**, **Card** or **Transfer**. For cash, type what the customer handed over and ZestPoint works out the change.',
        'To pay one bill several ways, choose **Split into 2 parts** (or 3, 4 or 5). Each part has its own way of paying. Type the amount of each as the customer pays it, for example 5,500 cash and 3,000 card. The last part takes whatever is left, so the parts always add up. **Confirm** records them all together, and the receipt lists each one. A tip typed while the payment is split is shared out too (the last part takes it), and **One payment** goes back to one payment of the balance and the tip together.',
        'Add a **tip** first if the customer leaves one. It belongs to whoever served the bill.'
      ),
      tip('To take only part of the bill now, type a smaller **Amount**. **Cash handed over** follows the amount, so the change shown is only what is really owed, and the rest stays on the bill for the next payment.'),
      p('The **Amount** can be at most what the bill still needs, with the tip if you typed one. While you have a connection, a bigger amount is refused where you type it ("That is more than the bill\'s balance") and **Confirm** stays off. To give change, leave the **Amount** as it is and type the larger sum under **Cash handed over**. Without a connection the amount is taken as you typed it: see **Cash taken without a connection** below.'),
      careful('**Card and transfer are recorded, not charged.** The customer pays on your own card machine or by bank transfer. You press confirm only once the money has been paid, and you may type a reference such as the slip number. ZestPoint checks nothing with a bank.'),
      tip('On the phone, the pay screen has the way of paying at the top, under **Still to pay**: the **Discount** button (if you may give discounts), the tip, how it is paid, the amount and the cash handed over. The customer, the items and the totals are below it, and **Take payment** stays at the bottom.'),
      tip('On the phone, **Split evenly** on the pay screen lets you choose how many people share what is left. The phone shows each share (the server works them out; the first shares carry the odd cents). Pick a share to put its amount in the payment box, take it, then do the next. It needs a signal.'),
      p('A customer can also pay part of a bill with **loyalty points** (if your company has given a point a value) or a **gift card**. See the sections below.'),
      shot('pos-till', 'The till: open bills on the left, products in the middle, the bill on the right.', 'The Point of Sale screen with the list of open bills on the left, the product grid in the middle, and the current bill on the right with its lines, total, and Pay button.')
    ]),
    section('cashier-discount', 'Giving a discount', [
      p('The **Discount** button is on the bill for a person whose role may give discounts. Type a percent, or an amount, and a reason (the reason is always needed), and press **Apply**. The Settings of the company may name a limit, **Discount needing manager approval above (%)**, and the window says it: "Discounts above 10% need a manager\'s approval".'),
      list(
        '**Within the limit,** or when your role may approve voids (a supervisor, for example), nobody else is asked. If your role may approve, the window says so and the discount is recorded with your name.',
        '**Above the limit, when your role may not approve,** the window shows a box: a supervisor types their own staff code and PIN, or an administrator their e-mail and password, for this one discount, and it is recorded with their name. What they type is sent to the server and kept nowhere, and it is wiped after a try that was refused. Five wrong tries lock that PIN, for a void too.',
        '**Without a connection,** a discount above the limit cannot be given, because a supervisor\'s details can only be checked online. The window says so; give a smaller discount or wait for the signal. A discount within the limit is still kept on the device and sent later. On the phone every discount needs a connection: nothing is kept for later.'
      ),
      p('The percent is worked out on the lines that can be discounted. A discount of exactly the limit is within it.'),
      p('If your company has switched on **Use favourite items**, the items marked Favourite come first in the list of items on the till. The phone\'s menu (the list of items you add to a bill from) does the same, each group in its old order; with no signal it uses what it last read. No other list on the phone is reordered.')
    ]),
    section('cashier-pay-waits', 'When Pay is greyed out', [
      p('The reason is written under the button. These are the ones you will meet:'),
      table(['What it says', 'What it means', 'What to do'], [
        ['Send this bill to the bar first. Payment is taken once the bar has marked the order ready.', 'The bill has items for a station that holds payment, and they were never sent', 'Press **Send** (or ask the waiter to)'],
        ['The bar has not marked this order ready yet. Payment is taken once it has.', 'The bar is still making the drinks', 'Wait, or ask a supervisor to allow payment now'],
        ['The kitchen could not make Burger. Change its quantity or take it off the bill before taking payment.', 'A station said it cannot make an item', 'Change or remove that line, then pay'],
        ['This bill was opened by Wale. Only they, a supervisor or a manager can change it or take payment on it. They can hand it over to you.', 'A bill belongs to the person who opened it', 'Ask the waiter to **Move / hand over** the bill to you']
      ]),
      p('A supervisor or an administrator can allow payment before the bar is ready: press **Take payment anyway (supervisor)** and they type their staff code and PIN. The record names them.')
    ]),
    section('cashier-tax', 'Tax and rounding on the bill', [
      p('Each item is taxed at the rate on its stock card (**Tax rate**), and whether its price already includes the tax is set there too (**Prices include tax**). An item with no rate of its own follows your default rate. So one bill can hold items at several rates, some with the tax in the price and some with it added on top.'),
      list(
        '**A bill with one rate** shows a single **Tax** line with the rate\'s name and percentage.',
        '**A bill with more than one rate** shows **the tax by rate**: for each rate the net (before tax), the tax and the gross, then the totals. The same table is above the payment boxes when you press **Pay**.',
        '**On the item\'s row,** **no tax** means the item is Exempt, or at a rate of 0% that is not your default one. Another rate that is not your default one is named on the row, for example "Reduced 5%". An item at your default rate carries no mark.',
        '**A Rounding line** appears when your branch rounds the bill\'s total (to the nearest 0.05, 0.10, 0.50 or 1.00; the rule is set for each branch on **Branches**). It shows what was added or taken off. The tip comes after the rounding and is never rounded.'
      ),
      p('Without a connection the till works all this out itself, from the prices, rates and the branch\'s rounding rule it last read. When the bill reaches the server, the server works it out again and its figures replace the till\'s, so the bill can change by a few cents. A rate that changes on a date is applied by the till\'s own clock while it is offline, so a till whose clock is wrong can show a different total until the server answers. The server taxes a sale made offline at the percentage in force when the till made it, if the sale reached it within three days (72 hours) and the till\'s clock was not ahead; otherwise at the percentage in force when it arrived.'),
      shot('pos-till-tax', 'The till with a bill that has three rates: the tax by rate, and a Rounding line.', 'The bill on the till with its items, a table of the tax by rate with the net, the tax and the gross of each rate and the totals, a Rounding line, the total and the balance.'),
      careful('The tax on a bill is worked out by ZestPoint from the rates; nobody types a tax at the till. Each item keeps the rate it was added at: changing a rate afterwards does not change items that are already on a bill.')
    ]),
    section('cashier-offline-cash', 'Cash taken without a connection', [
      p('Cash can be taken when the till is offline; it is recorded on the device and sent when the connection returns. The server then works the bill out again, and **its total is the one that counts**. If the cash you took does not match it, ZestPoint keeps all of the cash and never loses the sale:'),
      list(
        '**You took more than the server\'s total.** The bill is closed at the server\'s total and the part above it is recorded as **owed back to the customer**.',
        '**You took less.** The bill stays part paid, with the rest still to collect.'
      ),
      p('Either way a yellow message appears at the top of the screen, whatever screen you are on, for example "The server works this bill out as 117.50; 200.00 was taken. A manager has been told." It stays until you press **I have read this**. The bill shows the same words under its totals while the difference is still open. The managers of the branch are told with a notice in the bell and a notification on their phones.'),
      p('The till tells the server what it showed as the bill\'s total when the cash was taken, so that a total that was too low is recognised as a mistake and not taken for a part payment.'),
      p('A manager settles each difference on **Sell**, **Reports**, **Offline Price Differences**: an excess is recorded as paid back to the customer by a role that may approve voids, and a shortfall is forgiven only by the owner or a general manager, never by the person who took the payment. How it is done is in **For the owner**, in the section on cash an offline till took that does not match. The difference stays open until a manager clears it.'),
      p('The receipt of such a bill says it: **Cash owed back to the customer** shows what was taken above the bill, and **Shortfall forgiven by a manager** what a manager forgave. These two lines are read again each time the receipt is opened, here and by the customer\'s link, so a shortfall forgiven after the receipt was first made is on it the next time it is opened. The rest of the receipt stays as it was when it was first made.')
    ]),
    section('cashier-receipt', 'The receipt', [
      p('After payment, press **Receipt**. It shows the lines, discounts, the tax by rate (the net, the tax and the gross of each rate, then the totals), any **Rounding**, the tip, how it was paid, the change and any points earned. You can print it, or send it to the customer by WhatsApp, e-mail, SMS, your device\'s share options, a QR code the customer scans, or as a picture to download. The customer\'s copy is a web page that opens from its link without signing in. The link does not expire: it works until a manager whose role may refund switches it off. That manager sees **Switch the link off** in the receipt window, under the QR code. After asking once more, ZestPoint stops the link working for good: the customer then sees that it is no longer valid, and no new link is made, however often the receipt is opened or printed. The receipt can still be printed, shared as a picture or downloaded by anyone who is signed in. Nobody else is offered the button, and the switch-off is in the activity log, under **Receipts**.'),
      p('A receipt that was issued before tax rates shows its one tax line, as it always did. A company whose rates are all 0%, with nothing exempt, has no tax lines on its receipts.'),
      p('A card or transfer that the phone typed in with no signal, at a company whose payment provider only records them, has the words "Recorded offline, not checked with the terminal" under its payment line on the receipt, on the screen, on paper and in the customer\'s link. It means ZestPoint only has the cashier\'s word that it was confirmed. The phone says it before the payment has been sent, and the receipt still says it after the payment has been sent.'),
      shot('receipt-tax', 'A receipt with the tax by rate and a Rounding line.', 'A receipt listing the items, a tax summary table with the net, the tax and the gross of each rate, a Rounding line, the total and how it was paid.'),
      p('To find a receipt again, open **Sell**, **My Sales**: every bill you served or took payment on, today\'s first. **Receipt** on a row opens it. Printing a receipt again is recorded. A bill that was refunded in full stays in the list, marked **Refunded**.')
    ]),
    section('cashier-points-cards', 'Points, gift cards and laybys', [
      list(
        '**Points.** With a customer on the bill, **Pay** offers **Points** when your company has given a point a value. Type how much of the bill to pay with points. The customer types their own four-digit code, or, if they have none yet, a supervisor types their PIN. No points are earned on the part paid with points.',
        '**Gift cards.** The **Gift card** button beside **New** sells a card: type what it is worth and who it is for, and take payment as usual. When the bill is paid in full the card\'s code is shown **once**, to print or share. To spend a card press **Pay**, choose **Gift card**, type or scan its code and press **Check** to see what is left. A card can pay part of a bill, at any branch.',
        '**A customer lost a gift card.** Press **Lost card**, beside **Gift card** (it needs a connection). Type what the customer remembers: the card\'s number, its last four characters, or the name, phone or e-mail it was sold for. ZestPoint lists up to ten cards that are not cancelled and still hold something; choose the card, say why it is being cancelled and press **Cancel it and issue a new card**. The old card stops working at once and a new card is made for what was left on it; its code is shown **once**, to print or share. A manager who may manage gift cards approves it: they type their own staff code and PIN (or e-mail and password) in the window, for this one card, and a manager who is signed in types nothing. What they type is checked by ZestPoint and kept nowhere. Every search and every replacement is in the activity log, under **Gift cards**.',
        '**Layby.** Put a customer on the bill and press **Layby**: the goods are held for them and the bill is fixed. Take the payments later on **Customers**, **Laybys**. Cancelling needs a supervisor\'s code and PIN, and gives the customer a refund slip for each payment that went back, shown at once to print or share (a role that may refund can open them again later from **Refund slips** on the cancelled layby\'s row).'
      ),
      notYet('Points and gift cards need a connection to the server. They cannot be used while you are offline.')
    ]),
    section('cashier-lookup', 'Looking up a price', [
      p('A customer asks what something costs. If your role holds the **Price look-up** right (the owner gives it on **Staff**, **Roles & permissions**), open **Sell**, **Price Look-up** and scan the item\'s barcode, or type its name in the box at the bottom and press **Search**. You do not need to click anywhere first: a scanner that types like a keyboard is read wherever the cursor is. ZestPoint shows the price in large print, a special price with the price it was and the day it ends, what tax is in the price, the item\'s picture when its stock card has one, and whether it is in stock. A pack\'s barcode shows the pack\'s price first, and the price of one on its own under it.'),
      p('If your role holds the **Price look-up** staff right too, a panel **For staff only** under the price shows how many are on hand here, the bins and what other branches hold, and a **Staff view** label appears at the top. Press **Scan another item** to clear the screen, or just scan the next one.'),
      p('When ZestPoint cannot find the item it says **We could not find that item.** Try the name instead. A barcode that two items share asks you to search by name.'),
      tip('Price Look-up needs a connection. With none, it says so and tries again by itself every few seconds.')
    ]),
    section('cashier-refund-void', 'Refunds and voids', [
      p('You cannot refund or void on your own. That is the rule, to protect you as much as the business.'),
      list(
        '**A void.** Removing an item that was **not yet sent** is free. Voiding a sent item, or a whole bill (**Void**, **Void whole bill**), needs a supervisor to type their staff code and PIN on your till, every time. Say how many to take off if the same item was sent more than once.',
        '**A refund.** Open the bill from **My Sales** (or, straight after paying, from the till) and press **Refund** beside the payment. A manager who may refund types their staff code and PIN. How it is done is in **Refunding a payment**, next.'
      ),
      careful('A wrong PIN counts toward a lock. After five wrong PINs on one person, that PIN is locked for 15 minutes.')
    ]),
    section('cashier-refund', 'Refunding a payment', [
      p('You can give back part or all of what a customer paid, one payment of a bill at a time. It needs a connection. The phone does it too: on the **Till** tab open **Sales and refunds**, open the bill and press **Refund** beside the payment. It asks the same things.'),
      steps(
        'Open **Sell**, **My Sales**, find the bill and press **Refund** on its row. Straight after paying, **Refund** is also on the till, beside **Receipt**.',
        'The window lists the payments taken on the bill, each with how much of it has been refunded already. Press **Refund** beside the one to give back.',
        'Check **Amount to refund**. It starts at everything left on that payment and can never be more than that. Type **Why is it refunded?**: the reason is needed (at least three letters) and is recorded.',
        'A manager who may refund types their own **staff code** and **PIN** in the window (or an administrator their e-mail and password), and you press **Refund**. Someone whose own role holds the refund right needs nobody else: the window says so.',
        'When ZestPoint has recorded the refund, its **slip** is shown in the same window, to print or to send to the customer. See **The refund slip**, next.'
      ),
      p('The window says where the money goes back to:'),
      table(['The payment was', 'What the refund does'], [
        ['**Cash**', 'The cash goes back from your drawer, and the cash your shift should hold goes down by it. If you have no shift running, the window says so: the refund is then counted in no drawer. If your company has ticked **Cash refunds need an open shift** in **Settings**, the window tells you to start a shift first, with a link to **Start / End of Day**, and ZestPoint refuses the refund until you have one. A gift card paid out in cash is held back in the same way.'],
        ['**Card** or **transfer**', 'ZestPoint records the refund and moves no money. You give the money back yourself, on your card machine or by bank transfer.'],
        ['**Points**', 'The points go back to the customer. Points the customer earned on the bill are taken back in proportion to any other money refunded.'],
        ['**Gift card**', 'The money goes back onto the gift card. The window also offers **Pay it out in cash instead of back onto the card**; for a card that has been cancelled or has expired it is the only way.']
      ]),
      p('**A bill that sold a gift card** can be refunded too, by someone whose role may refund (or with a manager\'s details, as for any refund). The window offers the payment and the **whole payment goes back at once**: the amount cannot be changed. The gift card is **cancelled with it**, so its code never works again; **Gift Cards** shows it as **Cancelled**, and the activity log says so under **Gift cards**. It works only while the card was issued, nothing has been spent from it and it has not been replaced by a new card. If some of it was spent, the window says "Part of this card has already been spent, so the money cannot be refunded here", and a manager cancels the card and issues a new one for what is left on **Gift Cards**. If the card was replaced, a manager cancels the new card instead.'),
      p('When there was tax on the bill, the window also says how much of what was given back was **tax**, rate by rate, after the refund is recorded. ZestPoint works the share out in the same proportions as the bill, and the refund that gives the last of the money back takes whatever tax is left, so the tax given back never adds up to more than the bill held.'),
      p('A refund can be found afterwards in four places: on the bill (the payment says how much of it was refunded, and in **My Sales** the bill reads **Paid, part refunded** until every payment has been given back, after which it stays in the list, marked **Refunded**), on **Payments History** (the amount refunded beside the payment), on **Start / End of Day** (cash refunds come off the cash expected in the drawer), and in the **Activity log** on **Staff**, under the kind **Refunds**: who asked, who approved it, how much and why. A manager\'s refused attempt to approve a refund is there too, as **pos.refund.authorisation_refused**, and no longer under the voids.'),
      careful('A refund gives money back and nothing else. It does **not** put the goods back in stock: if they come back, add them back on **Stock Qty Adjustments**. The receipt is not changed either: it is the record of the sale, and it does not list refunds. The customer\'s paper for a refund is its **slip**.'),
      notYet('A refund cannot be made without a connection: the server records it and checks who approves it, so nothing is queued. Unless your company has ticked **Cash refunds need an open shift** in **Settings**, a cash refund made while no shift is running is counted in no drawer.')
    ]),
    section('cashier-refund-slip', 'The refund slip', [
      p('Every refund ends with a **slip** (a credit note): the customer\'s paper for what went back. ZestPoint makes it when it records the refund, and the refund window shows it at once under **Refund slips**. It says the slip\'s number and the bill, the date, the **goods** that went back, the **tax** (rate by rate when the bill had more than one rate), the **tip**, the **total refunded**, how the bill was paid and how the money went back (for example "Paid back in cash."), who made the refund and, when somebody else approved it, who, and what the bill came to and how much of it has been refunded so far.'),
      shot('refund-slip', 'The refund window after a refund: the slip of the refund, and under it Print, Share and Download.', 'The refund window for a bill, saying how much was paid, how much has been refunded so far and how much of that was tax, rate by rate, and under Refund slips the slip of the refund opened: the company and branch, REFUND SLIP, the goods, the tax, the amount refunded, the tax by rate, how it was paid and that it was paid back in cash, who made the refund, the reason, the bill total and the amount refunded so far.'),
      list(
        '**Print** prints the slip by itself on your printer, with nothing of the screen around it.',
        '**Share** sends the slip as a picture through your device\'s share options, and **Download** keeps the picture. **WhatsApp**, **E-mail** and **SMS** send a message that carries the slip\'s **link**, and **Copy link** and the **QR code** carry it too. The link opens that one slip on the customer\'s own phone, without signing in, and works until a manager switches it off.',
        '**The reason you typed is not on the paper.** You see it on your own screen under the slip. It is never printed, never in the picture or the message, and never on the page the link opens.',
        '**Who holds the link.** The person who served the bill, whoever took a payment on it, and the supervisors and managers who see everyone\'s sales or may refund or approve voids. Anyone else who opens the bill can print the slip, send it as a picture and download it, but is not given the link, and the window says so.',
        '**Switching a link off.** A manager whose role may refund (by default the General Manager, the Company Administrator and the owner) sees **Switch the link off** under the slip. After asking once more, ZestPoint stops the link working for good: the customer then sees that it is no longer valid, and the slip can still be printed by anyone who is signed in. The switch-off is in the activity log, under **Refunds**.'
      ),
      p('To see a bill\'s slips again, open **Sell**, **My Sales**: a bill that has had a refund has **Refund slips** on its row, and a bill refunded in full stays in the list, marked **Refunded**. A refund made before ZestPoint kept slips is listed in that window with **Make its slip**: press it and the slip is made, once, and kept. The slips of the money given back when a layby is cancelled are shown at once on **Customers**, **Laybys**, one for each payment that went back. To see them again later, choose **Cancelled** under **Show** on that screen: the cancelled layby\'s row has **Refund slips**, which shows the same slips with Print, Share, Download and the link. Only a role that may refund sees that button (a Cashier does not), and a layby cancelled with nothing given back has no slip and no button. A payment on it that was refunded before ZestPoint kept slips is listed there with **Make its slip**, as in the refund window.'),
      careful('A slip is the record of one refund, made once. Changing the company\'s name or colours later does not change a slip that was made.')
    ]),
    section('cashier-end', 'Ending your shift', [
      steps(
        'Open **Sell**, **Start / End of Day**.',
        'Record cash as it moves during the day: choose **Add cash** or **Remove cash**, type the amount and a reason, and press the add button. You cannot remove more than the drawer should hold. If your company has set a limit for cash out and you take out more than it, a supervisor types their own staff code and PIN (or an administrator their e-mail and password) in the box that appears. Cash put in, and a cash out up to the limit, are never asked about.',
        'At the end press **End shift** and count the drawer. Type the count.',
        'ZestPoint works out what it should hold: the float, plus cash sales, less cash refunds, plus cash in, less cash out. If your count matches, you are done. If it is off by more than the company\'s limit, the shift goes to a supervisor to review.'
      ),
      p('Without a connection a supervisor\'s details cannot be checked, so a cash out above the limit is kept on the device with the other cash movements, because the money has already left the drawer. The window warns you. When the connection returns it is recorded as a cash out that **nobody approved**, and the managers are told.'),
      p('If the till is online but earlier changes of this till are still waiting to be sent (a cash in, a sale), it sends them first: the window says "Sending what is waiting from this device first, so that a supervisor\'s details can be checked...", and then the supervisor\'s box appears. Only when what was waiting cannot be sent just now does the window say so and keep the cash out as above. At the top right of **Start / End of Day** the same mark as on the till says **Online** or **Offline** and how many changes are **waiting to sync**.'),
      p('**On the phone** it is the same. With a signal, a cash out above the limit first sends what is waiting from the phone (a shift start, an earlier cash out) and then asks for the supervisor\'s details; before, it could be kept as a cash out that nobody approved just because earlier changes were still waiting. If what is waiting cannot be sent, the cash out is kept behind it and a manager is told that nobody approved it.'),
      tip('After six hours a box on whatever screen you are on asks you to end the shift or say **Still working**, and asks again every hour. **End my shift now** takes you to **Start / End of Day**. Your answer is recorded when there is a signal.')
    ]),
    section('cashier-wrong', 'When something looks wrong', [
      list(
        '**A payment did not go through twice, or went through twice?** Pressing Pay twice records one payment. A lost signal does the same: ZestPoint recognises the repeat.',
        '**The drawer is off.** Read the shift on **Start / End of Day**: every cash movement and refund is listed. Check **Payments History**.',
        '**Cannot refund or void?** A void needs a supervisor or manager. A refund needs a manager who may refund (by default not the Supervisor). That is normal.',
        '**The refund window says to start your shift?** Your company has ticked **Cash refunds need an open shift**. Press the link to **Start / End of Day**, start your shift, and refund again.',
        '**No connection?** Cash payments on the phone are kept and sent later. Card and transfer need a connection too, except that the phone can type them in with no signal at a company whose payment provider only records them (see **The phone app**, **Working without a signal**). Points and gift cards always need a connection.'
      )
    ])
  ]
};

export const WAITER: Chapter = {
  id: 'waiter',
  title: 'For the waiter',
  summary: 'Opening bills at the table, sending orders to the kitchen and bar, hearing back, and getting the bill paid.',
  roles: ['waiter'],
  sections: [
    section('waiter-role', 'What a waiter can do', [
      p('The ready-made **Waiter / Server** role opens bills, adds and changes items, splits and moves bills, asks for a void, sees its own sales, and starts and ends its own shift. It does **not** take payment. A waiter\'s bill is paid after it is handed over to a cashier, or by a supervisor. You can do your work on the website\'s till or on the phone app, which is built for the floor.')
    ]),
    section('waiter-shift', 'Starting and ending your shift', [
      p('A waiter starts a shift too, although a waiter takes no payment. The moment you open **Sell**, **Point of Sale**, a box called **Start your shift** asks for the opening float and for a tick on **I have counted the drawer and this amount is right.** It is the same box for everyone who sells or takes orders, so type 0 if you hold no cash. Signing in asks for nothing, and every other screen opens without a shift. Your shift is recorded under your name.'),
      p('When you finish, open **Sell**, **Start / End of Day**, type what is in the drawer and end the shift. After six hours a box on whatever screen you are on asks you to end it or say **Still working**, and asks again every hour; **End my shift now** takes you to **Start / End of Day**.'),
      p('If the box says you need the right to start a shift, your role does not have it: ask a manager. On the phone, both the **Till** and the **Waiter** tabs are held until a shift is started (unless your company has no shifts: the **Start / End of Day** screen is not open to it, or the Point of Sale module is read-only or locked, and then they open without the box), the six-hour reminder is a floating box shown on any phone screen, and a waiter who has no **Till** tab finds a **Your shift** card on the floor with an **End my shift** button.')
    ]),
    section('waiter-open', 'Opening a bill', [
      steps(
        'Open **Sell**, **Point of Sale** (or the **Waiter** tab on the phone). The phone shows the **floor**: your tables with how many bills each has, and a count of guests\' requests.',
        'Press **New**. Choose the type: a **tab**, a **table**, a **walk-up** or a **takeaway**. Pick the table from the list, or type a name. Press **Start bill**.',
        'On the phone, tap a free table to open a bill there. Two bills on one table are told apart by number.'
      ),
      p('A bill belongs to whoever opened it. Colleagues can look at it, but only its owner, a supervisor or a manager can change it or take payment.')
    ]),
    section('waiter-add', 'Adding items', [
      list(
        'Type part of a name in the search box, or scan a barcode, and tap a product. It goes on the bill with ZestPoint\'s price. Nobody types a price. The till reads **all** your items, however many there are, and keeps them for working without a signal. A barcode that is not among them (an item made a moment ago on another screen) is asked of ZestPoint, which finds it; with no signal the till says it cannot ask.',
        'Adding the same item again raises the number on its row. Or type the number you want in the box between minus and plus.',
        'An item can have options (a double shot, extra cheese), a note for the kitchen, and a seat. Add these when you pick it. On the phone the **Seat** is a number from 1 to 200, and it shows on the bill, on the Bar and Kitchen screens and on the printed ticket.',
        'An item sold by the case asks **How is it sold?** on the phone (**Single**, or **Case of 12** with its price), and the bill names the line, for example **Whisky (Case of 12)**. A package shows what it contains. The **How many** box on the phone takes a number such as 0.5, except for an item that is sold in whole units only.',
        'Before you press **Send**, you can change or remove anything freely.'
      )
    ]),
    section('waiter-send', 'Sending to the kitchen and bar', [
      p('Press **Send**. ZestPoint makes one ticket for each station, with only that station\'s items, in your name. On the phone it says which station got what, for example "Sent to the Kitchen (2 items) and the Bar (1 item)." Each line then shows where it is: Not sent yet, Sent, Being made, Ready to collect, Collected, Cannot be made.'),
      p('The picture in **How it all connects** shows the whole journey of one bill, from the table to the receipt.'),
      careful('After a line is sent, you cannot change or remove it yourself. Removing it is a **void**, and a supervisor types their code and PIN. The one exception is something the station said it **cannot make**: you can change its quantity or take it off without a PIN, as long as its stock has not left.'),
      notYet('If a phone has no signal, an order is saved on the phone and nothing reaches the kitchen or the bar until the signal is back. The phone says "Saved, waiting for the signal" and never says "Sent" while it is waiting.')
    ]),
    section('waiter-ready', 'Hearing that it is ready', [
      p('When a station marks an order ready, you are told: the bell rings with a sound and a prompt on whatever screen you are on, and the phone can also buzz and show a notification. Take it to the table and tap **Collected**.'),
      p('If something cannot be made, you are told at once, with the reason. Ask the guest, then change the line or take it off.')
    ]),
    section('waiter-requests', 'Guests ordering from the table', [
      p('If your company uses table ordering, a guest scans the code on the table and sees your menu. They can order, call a waiter or ask for the bill. You see **Table requests** on the till, or a card on the phone\'s floor.'),
      list(
        '**Accept** puts the items on the table\'s bill as lines **not yet sent**. Change or remove items first if you need to. Then you press **Send**.',
        '**Decline** needs a reason, which the guest sees.',
        '**Done** answers a call for a waiter or the bill.'
      ),
      careful('Nothing reaches the kitchen or the bar until you press **Send**.'),
      p('If your company has switched on **Show a quiet note on the customers\' menu** (**Admin**, **Set-up**, **Settings**), the guest\'s menu says "Out of stock" or "Running low" beside such an item. It is only information: the guest can still ask for the item, and you decide when the order comes in whether it can be made.')
    ]),
    section('waiter-pay', 'Getting the bill paid', [
      steps(
        'On the phone, press **Ask for payment**. The cashiers at your branch are told "Table 4 is ready to pay". Pressing it again within a short time says a cashier was already asked.',
        '**Hand the bill over** to the cashier: **Move / hand over** on the website, **Hand over** on the phone. It leaves your list and the cashier sees it as theirs.',
        'The cashier takes payment.'
      ),
      careful('Asking a cashier does not let them pay your bill. A bill can be paid only by its owner, a supervisor or a manager, so you must hand it over, or ask a supervisor to take payment.'),
      p('If you are told **The bar has not marked this order ready yet**, the bar is still making it. Wait for the bell, or ask a supervisor to allow payment.')
    ]),
    section('waiter-split', 'Splitting a bill', [
      p('Press **Split** on a bill with more than one item. Tick the items to move to a new bill and press the button. The new bill has the same table and owner. You cannot split off every item: at least one must stay. Merging and moving a bill need the same right.'),
      p('On the phone, **Merge or move** on an open bill offers **Merge a bill in**, which moves everything from another open bill of the branch onto this one and closes the other (a bill that already has a payment cannot be merged in, and the phone shows the reason), and **Move to another table**, which moves the bill to another table of the branch. Both need a signal.')
    ]),
    section('waiter-print', 'Printing a ticket', [
      p('On the phone, a bill that has gone to a station has **Print ticket**. It lists the bill\'s tickets, newest first, and each has **Print this ticket**. The ticket goes to the printer that lists that station. Nothing prints by itself.'),
      notYet('If no printer lists the station, the phone says so and prints nothing. An admin chooses the stations on **Admin**, **Set-up**, **Printers**.')
    ]),
    section('waiter-wrong', 'When something looks wrong', [
      list(
        '**It will not let me change a line.** It was sent. Ask a supervisor to void it.',
        '**It will not let me change a bill.** It belongs to someone else. Ask them to hand it over.',
        '**Nothing came back from the kitchen.** Check the line\'s state. If the phone says it is saved and waiting for the signal, it has not reached the kitchen yet.',
        '**This bill was changed by someone else. Reload and try again.** Two people changed the bill at once. Reload it and look again. On the phone the bill is read again for you and shown as it is now: make your change again.'
      )
    ])
  ]
};
