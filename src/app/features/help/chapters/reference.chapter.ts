import { Chapter, careful, list, notYet, p, section, table, tip } from '../manual.types';

/**
 * What ZestPoint does not do yet (every line is from the findings and architecture notes of the three repositories: Hard stop 9, never claim what
 * does not exist), a glossary, and the frequently asked questions.
 */
export const NOT_YET: Chapter = {
  id: 'not-yet',
  title: 'What ZestPoint does not do yet',
  summary: 'An honest list of what is partly done or not done, so you never plan around something that is not there.',
  roles: 'all',
  sections: [
    section('ny-intro', 'Why this list is here', [
      p('A manual that promised things ZestPoint does not do would cost you money and trust. This chapter lists what is partly done or not done, as of 1 December 2026. The same notes appear in the chapters where they matter.')
    ]),
    section('ny-money', 'Money and the books', [
      list(
        '**Card and bank transfer are recorded, not charged.** ZestPoint talks to no bank, card machine or payment provider. The customer pays on your own card machine or by transfer, and the cashier confirms it. A refund is recorded the same way.',
        '**Tax has limits.** Bills, receipts, the reports and the ledger follow the rates, the dates, a branch\'s own percentage, whether a price includes its tax and the branch\'s rounding of the bill\'s total. What is not there: a tax exemption for one customer, tax on a tip (a tip is never taxed), rounding of cash only (the whole total is rounded whatever the way of paying), a fiscal printer or an electronic invoice, and a working-out of the tax you may reclaim on what you buy (the tax on purchases is recorded and reported, nothing more).',
        '**No exchange rates.** The Multi-Currency Report shows each currency as it is and does not convert one into another.',
        '**Plans are sold in naira and US dollars only.** A company registered in Nigeria pays in naira and every other company pays in US dollars. There is no other currency to pay in.',
        '**Your subscription is not collected by a real payment provider yet.** The Subscription screen shows your plan, its price and your billing history, but ZestPoint does not charge a real card or bank account for it yet.',
        '**A change to a dearer plan restarts the period.** It is charged for a whole new period now, and nothing is given back for the days left of the old one. There are no coupons: the only discounts are the yearly deal and a price ZestPoint agreed with your company.',
        '**The Balance Sheet is management accounts, not audited statements.** It has one **Profit since the books began** line: there is no year-end close, no comparison with an earlier year and no tax return.',
        '**An old refund keeps its old posting.** A refund gives back its share of the goods, of the tax and of the tip: the goods go to **Refunds given** and off net sales, the tax off **Tax collected** rate by rate, the tip off **Tips owed**. A refund made before ZestPoint separated the tip from the goods keeps its tip in **Refunds given**, as it was posted: nothing already posted is rewritten.',
        '**A dish thrown away after it was sent stays in Cost of goods sold,** not in **Stock losses**.',
        '**Market runs and production runs are not posted to the ledger,** so **Stock** and cash on the Balance Sheet are off for a company that uses them. A cost typed by hand on an item is not posted either, so **Stock** and the **Stock Value Report** can differ for it.',
        '**No supplier invoice register.** Purchases are recorded when goods are received and payments separately.',
        '**A supplier\'s credit limit warns; it does not stop an order.**',
        '**Some figures are estimates,** and say so on the report: how much of a batch is left, and the age of stock when it is worked out from the ledger.'
      )
    ]),
    section('ny-selling', 'Selling', [
      list(
        '**Asking a cashier to take payment does not let them take it.** A bill can be paid only by its owner, a supervisor or a manager. The waiter asks, then hands the bill over. The owner chose to leave it this way.',
        '**Promotions and multi-lane checkout** are not built.',
        '**Price Look-up** needs a connection and keeps nothing for later. The website reads a barcode only from a scanner that types like a keyboard, and has no camera button.',
        '**A Price Checker that hides the other screens** hides ZestPoint\'s own screens and nothing else. On the website it goes full screen with a touch, but a person at a keyboard can still leave full screen with the Esc key (it asks again), close the tab or use the browser\'s address bar: lock down a computer or tablet that must do nothing else with its own settings. On the phone it hides the phone\'s bars and pins the app to the screen on Android, but pinning is not a lock (a person can leave it by holding Back and Overview unless the company has locked the phone down as a managed phone, which ZestPoint does not set up, and it does nothing if screen pinning is off in the phone\'s settings), and neither has been tried on a real phone yet. The Price Checker set-up step in the wizard is optional and never counts towards finishing set-up.',
        '**A Price Checker phone that restarts with no signal asks for a PIN.** A phone used as a Price Checker, hidden or not, that is switched on again where there is no signal starts on the lock screen and asks for the staff code and PIN of its Price Checker sign-in before it shows the look-up. With a signal it goes straight back to the look-up. The look-up\'s rule of never locking does not yet cover that start.',
        '**Selling by weight at the till:** an item can be marked as sold by a scale, but the till does not read a scale for sales yet.',
        '**No web store.** An item can be marked as listed on a web store, but there is no web store.',
        '**Loyalty points and gift cards** need a connection. They cannot be used offline. **Card and transfer** need one too, except on the phone at a company whose payment provider only records them: there they can be typed in with no signal.',
        '**A refund gives money back and nothing else.** It needs a connection (nothing is queued). It does not put the goods back in stock (add them back on **Stock Qty Adjustments**), and the receipt is not changed and lists no refund (the customer\'s paper for a refund is its slip, which ZestPoint makes for every refund and for the money given back when a layby is cancelled, one slip for each payment that went back; a refund made before slips existed has its slip made when it is asked for, with **Make its slip** in the bill\'s refund window, or on the cancelled layby\'s row on **Laybys**). Unless **Cash refunds need an open shift** is ticked in **Settings**, a cash refund made while no shift is running is counted in no drawer.',
        '**ZestPoint insists on a shift only for a payment.** The Point of Sale asks everyone who sells or takes orders to start a shift, on the screen. ZestPoint itself still accepts a bill or an order with no shift behind it. The one thing it refuses is a payment taken by a person with no shift running, and only while **Staff must start a shift before taking payments** is ticked in **Settings** (it is ticked for every company). A payment taken without a connection is the exception: if it arrives and the person had no shift, ZestPoint keeps it, leaves it out of every drawer count and tells the owner and the managers of the branch with a notice and a Loss Prevention alert.',
        '**Hotel room charging and an enterprise interface** are marked "coming soon" in the plans and do nothing yet.'
      )
    ]),
    section('ny-kitchen', 'The kitchen and the store', [
      list(
        '**A recorded batch can be undone only for a short while.** The person who recorded it can undo it within 30 minutes, while its portions are still on the shelf. After that, or once some were sold or used, correct it with a stock adjustment and a note.',
        '**Expired stock stays on the count** until a person writes it off. ZestPoint warns but does not remove it.',
        '**A dish\'s food cost does not include its options or add-ons.**',
        '**The days used for kitchen alerts, and the weekday on the prep list, start at midnight in universal time (UTC),** not at midnight in your branch.',
        '**Photos of receipts** from market runs and deliveries are kept but not yet shown back on the website.',
        '**Actual Against Expected Use** needs stock takes in the period to say anything about what is unexplained.',
        '**Stations are limited by role, not by person.** A cook who also covers the bar needs a role that lists both stations. The ready-made Kitchen Staff and Bartender roles list no station until an admin sets them, so until then they work at every station.',
        '**A ticket that waits past its red minutes does not remind the station.** (A ticket that nobody has taken does send a notice, to the people who may approve voids, after the station\'s **Untaken notice** minutes.)',
        '**Only goods without an order, and stock added by an adjustment, can wait for a second person,** and only above the limit you set in **Settings**. The delivery of a purchase order, a return, a transfer and stock taken away are not held by that limit. (A line going into a high-security bin has its own second key.)',
        '**Taking over a bar ticket** is for people who may approve voids. The ready-made **Supervisor** role opens **Bar Orders** to look at the tickets and take one over, and then cannot make it or send it, because it does not work the bar\'s orders: it can hand the ticket back, and the bar takes it. Its list follows the bar by itself. On a phone the role has the **Station** tab to look, take over and hand a ticket back.',
        '**The Kitchen Display sounds only while it is open.** A new ticket of a station shown there does not ring the bar bell or float a prompt on other screens: those belong to the stations shown on Bar Orders.',        '**A role changed while someone is connected** reaches their live connection when it reconnects, within about 15 minutes. The lists they read are right at once.',
        '**Loss prevention** cannot show a supervisor only the people below them, because ZestPoint has no record of who reports to whom. Branch managers and supervisors get no loss-prevention rights by default.'
      )
    ]),
    section('ny-messages', 'Messages and notices', [
      list(
        '**SMS and WhatsApp are not available yet.** They need a provider account. Until then a message on them fails with that reason and is never pretended to have been sent.',
        '**E-mail** goes out only when whoever runs ZestPoint has set up its mail on the server. A message that cannot be sent is tried again by itself, a little later each time, several times over; if it still cannot go it waits on **Messages** with the reason, and **Try again** sends it once more.',
        '**Notifications on phones** need the server to have been given a key by whoever runs ZestPoint, and work on Android only. There is no iPhone support yet.',
        '**The low-stock notice** comes once a day for each branch and lists what is low then.',
        'There are **no notices** for a layby or consignment that is due, for a ticket that was taken and is slow, or for a bill the waiter paid themselves. (A ticket that nobody has taken does have one: see the **Untaken notice** of a station.)',
        '**Quiet hours** use the company\'s time zone, not a branch\'s.'
      )
    ]),
    section('ny-phone', 'The phone app', [
      list(
        '**Not tried on a real phone or a real printer yet.** It has been tested by computer and on an Android emulator, and notifications have been seen on an emulator only.',
        '**No iPhone app.**',
        '**Screen readers:** TalkBack has been checked by tests only, not on a real phone. A very pale main colour of a company is made darker where it draws words, but not where it draws a line or a switch, so those can be hard to see.',
        '**The phone has no screens for batches, store issues or market runs, to undo a production run, to receive goods without an order (nor to confirm or refuse goods that wait for a second person), or for a purchase order\'s link.** Use the website.',
        '**The Station tab** cannot tick off single items or call back a ticket marked ready, and needs a signal.',
        '**On the phone, a person who may approve stock takes but cannot view them** sees the stock adjustments waiting for them on **Waiting for your approval**, and not the stock takes themselves; the website\'s **Stock Take** has them.',
        '**The phone has no layby screen.** A layby is started, paid and cancelled on the website, on **Customers**, **Laybys**, and so are the refund slips of a cancelled layby.',
        '**Offline:** a first sign-in needs a signal; card and transfer need one (except that a company whose payment provider only records them can have them typed in on the phone with no signal), and so do points, gift cards, discounts, splitting an amount evenly, merging or moving a bill, splitting a bill and voids; a sent item cannot be corrected offline; **nothing reaches the kitchen or bar until the signal is back.**',
        '**A card or transfer typed in with no signal on the phone** is not checked with the terminal or the bank: ZestPoint only records that the cashier confirmed it. A receipt made after it has been sent says so under that payment ("Recorded offline, not checked with the terminal"), and **Payments History** lists it and tells it from the others.',
        '**A discount on one item above the limit** is found out by the phone only after it is sent. With no signal the phone gives no discount at all.',
        '**Printing:** nothing has been printed on a real printer; a kitchen ticket prints one at a time (or all at once with **Print all tickets**) when a waiter presses **Print ticket**, and is not recorded.',
        '**The website offline:** if you close the website while offline and open it again, it shows the sign-in screen, because signing in needs the server. The phone is different: a phone that was signed in opens locked and unlocks with the same PIN.'
      )
    ]),
    section('ny-proved', 'What has been proved and what has not', [
      table(['Part', 'Tested by computer', 'Tried on real equipment'], [
        ['The website and the server', 'Yes: automated checks of the whole flow', 'Not against a real kitchen yet'],
        ['The phone app', 'Yes, against a pretend server and a real test server', 'Not on a real phone'],
        ['Notifications', 'Yes, including a check with Google that the key is accepted', 'Seen on an emulator only; not on a real phone'],
        ['Printing', 'Yes: the bytes sent to the printer are checked', 'Not on a real printer'],
        ['The kitchen part', 'Yes', 'Not in a real kitchen']
      ]),
      careful('When you try ZestPoint in your own kitchen, with your own printer and phone, you are the first. Tell ZestPoint what you find through **Admin**, **Support**.')
    ])
  ]
};

export const GLOSSARY: Chapter = {
  id: 'glossary',
  title: 'Glossary',
  summary: 'The words ZestPoint uses, in plain language.',
  roles: 'all',
  sections: [
    section('gl-a-m', 'A to M', [
      table(['Word', 'What it means'], [
        ['**Approve**', 'A second person says yes to something the first started: a purchase order, a stock adjustment, a stock take, a shift.'],
        ['**Average cost**', 'What an item costs on average. When a delivery comes in at a different price, the average moves. Stock is valued at it.'],
        ['**Bar man method**', 'Orders sent from the table go to a bar man, who makes them and marks them ready. The setting is called **Send orders to preparation stations**.'],
        ['**Batch**', 'Something made once and sold in portions, such as a cake. Also a lot of stock with one expiry date.'],
        ['**Bell**', 'The speech-bubble button at the top, where ZestPoint tells you things.'],
        ['**Bill rounding**', 'What rounding a bill\'s total to the nearest 0.05, 0.10, 0.50 or 1.00 added or took off. It shows as a **Rounding** line on the bill and the receipt, and the ledger keeps it in the account **Bill rounding**.'],
        ['**Bin**', 'A place stock is kept: a shelf, a cage, a cellar. A **high-security** bin needs a second person to confirm goods going in. A station can have a bin of its own.'],
        ['**Branch**', 'A place you trade from.'],
        ['**Bump**', 'Press **Bump: ready** on the kitchen display to say an order is ready.'],
        ['**Default rate**', 'The tax rate an item follows when its stock card gives it none of its own. It is chosen in **Settings**, and cannot be switched off or removed.'],
        ['**Exempt**', 'The tax rate every company has: nothing is charged on an item that holds it, and it can never be changed. It is not the same as a rate you set at 0%.'],
        ['**Float**', 'The cash you start a shift with.'],
        ['**Food cost %**', 'What a dish costs, as a share of its price without tax.'],
        ['**Goods without an order**', 'Goods that arrived with no purchase order, booked in one step. Worth more than the company\'s **second-person limit**, they wait on **Goods Receiving** until somebody other than the person who booked them confirms them.'],
        ['**Hand over**', 'Give a bill to a colleague, so that they can change it and take payment.'],
        ['**Item**', 'Anything you sell or cook with, with its stock card.'],
        ['**Layby**', 'Goods held for a customer who pays them off in parts.'],
        ['**Journal**', 'An entry written as debits and credits. An accountant can type one on **Ledger Entries**; it must balance to the cent.'],
        ['**Ledger**', 'The accounts. ZestPoint posts to it by itself from sales, payments, deliveries and stock, and an accountant can type entries into it, each with a reason.'],
        ['**Loyalty point**', 'Earned by a customer on what they buy, and spent as money off once you give a point a value.'],
        ['**Lot**', 'One delivery\'s worth of an item kept by batch, with its own expiry date.']
      ])
    ]),
    section('gl-n-z', 'N to Z', [
      table(['Word', 'What it means'], [
        ['**Offline price difference**', 'When a till that had no connection took cash that does not match the total ZestPoint worked the bill out to. ZestPoint\'s total counts, all the cash is kept, and a manager clears each one on **Offline Price Differences**.'],
        ['**Par**', 'How much of an item you want ready. On the prep list it is the item\'s **Target stock**.'],
        ['**Period lock**', 'The date the books are closed through. Nothing, typed or posted by ZestPoint, can be dated on or before it. Only the owner can open it again.'],
        ['**Plan**', 'What your company\'s subscription includes: Essential, Plus, Pro, Premium or Enterprise, or one you built yourself, with any extras you added. Some screens belong to a plan.'],
        ['**Portion**', 'One slice, plate or serving made from a batch.'],
        ['**Post**', 'Send a purchase order to an approver. You cannot edit it afterwards.'],
        ['**Prep list**', 'What to prepare today.'],
        ['**Prices include tax**', 'Said on an item, or for the company in **Settings**: the price already contains the tax, so the tax is taken out of it to show and report it. When it is not, the tax is added on top.'],
        ['**Production**', 'Recording a batch the kitchen made.'],
        ['**Rate (tax)**', 'A name and a percentage, such as VAT 7.5%. A percentage changes from a date you choose, and the old one stays in the history. Rates are kept on **Tax Rates**.'],
        ['**Recipe**', 'What one sale of a dish uses from stock.'],
        ['**Refund**', 'Giving back part or all of one payment of a paid bill. It needs a reason, a connection and, unless your own role holds the refund right, a manager who may refund typing their own staff code and PIN. It is recorded, and it ends with a slip.'],
        ['**Refund slip**', 'The customer\'s paper for one refund (a credit note): the goods, the tax and the tip that went back, how the money went back and who made and approved the refund. It is printed or sent from the refund window, and its link opens it without signing in until a manager who may refund switches the link off.'],
        ['**Right**', 'One thing a role may do, such as taking payment. A role is a set of rights.'],
        ['**Role**', 'A named set of rights given to people, such as Cashier.'],
        ['**Rounding**', 'How a branch rounds tax (on the whole bill or on each line) and the bill\'s total (to the nearest 0.05, 0.10, 0.50 or 1.00). It is set for each branch on **Branches**.'],
        ['**Sales Tax Report**', 'The tax on the sales of a period, rate by rate, with the tax that refunds gave back. It is under **Sell**, **Reports**.'],
        ['**Second key**', 'A second person\'s confirmation before goods in a secure bin count as stock.'],
        ['**Second person (limit)**', 'The value, set in **Settings**, above which goods booked without an order, and stock added by an adjustment, are not booked until somebody other than the person who made them confirms them. Nobody is asked until you set one. One that nobody confirms in 7 days is let go.'],
        ['**Server**', 'The computer that runs ZestPoint for everyone. The website and the phone app talk to it, and it decides prices, totals and who may do what.'],
        ['**Shift**', 'One person\'s working period at a till, from a counted float to a counted drawer. Everyone who sells or takes orders starts one when they open the Point of Sale.'],
        ['**Shown on**', 'The screen that works a station\'s tickets: Bar Orders or the Kitchen Display. A station is on one only.'],
        ['**Staff code**', 'A person\'s code for signing in, such as BHL-007, used with their PIN.'],
        ['**Station**', 'A place that makes what you sell: the bar, the kitchen, a grill.'],
        ['**Stock card**', 'The one screen for everything about an item.'],
        ['**Stock take**', 'Counting what is on the shelves and comparing it with what ZestPoint expects.'],
        ['**Store issue**', 'A station asking the store for stock, the store handing it over, and the station confirming.'],
        ['**Tab**', 'A bill opened under a name rather than a table.'],
        ['**Ticket**', 'The part of a sent order that one station makes.'],
        ['**Till number**', 'The number ZestPoint gives a person\'s shift, the lowest free one at the branch.'],
        ['**Usable percent**', 'How much of an ingredient you can use once it is trimmed. Tomato 85 means 15 percent is lost.'],
        ['**Variance**', 'The difference between what was expected and what came out or was counted.'],
        ['**Venue address**', 'The short name from your ZestPoint address, typed to sign in.'],
        ['**Void**', 'Taking a sent item or a whole bill off, with a supervisor\'s authority. It is recorded.'],
        ['**Wallet**', 'A currency your company trades in. One is opened in your default currency.']
      ])
    ])
  ]
};

export const FAQ: Chapter = {
  id: 'faq',
  title: 'Questions people ask',
  summary: 'Short answers to the questions that come up most.',
  roles: 'all',
  sections: [
    section('faq-prices', 'Can I change a price at the till?', [
      p('No. Nobody can. The price is the one on the item\'s stock card. To change it, change the stock card (or **Prices and Menus**, for a branch, or type the new price on **Kitchen**, **Food Cost**, for a dish). A discount is given with the discount button, by someone who may. Above the company\'s limit it needs a supervisor, who types their own details in the Discount window.')
    ]),
    section('faq-tax', 'How do I charge a different tax on one item?', [
      p('Add the rate on **Admin**, **Set-up**, **Tax Rates**, then open the item\'s stock card and choose it in **Tax rate**. For an item whose price already includes its tax, say yes under **Prices include tax**.'),
      p('From the next item added to a bill, the till charges that item at its rate and the bill, the receipt and the **Sales Tax Report** show the tax rate by rate. Items already on a bill keep the rate they were added at. To charge no tax at all on an item, give it **Exempt**; to charge a rate of 0% that you report apart from exempt goods, make a rate at 0%. The limits are in **What ZestPoint does not do yet**.')
    ]),
    section('faq-card', 'A customer paid by card. Did ZestPoint charge it?', [
      p('No. ZestPoint records that the customer paid. The money moves on your own card machine or by bank transfer, and the cashier confirms it. Check it against your card machine or bank statement.')
    ]),
    section('faq-waiter-pay', 'Why can a waiter not take payment?', [
      p('The ready-made Waiter role has no payment right, so money is handled by cashiers. A company can give the right to a waiter on **Staff**, **Roles & permissions**. Also, a bill can be paid only by its owner, a supervisor or a manager, so a waiter hands the bill over to the cashier.')
    ]),
    section('faq-void-pin', 'Why does every void ask for a PIN?', [
      p('So that no one can remove a sent item alone, and every void names who allowed it. It is asked every time, even if the person is a supervisor or the owner and is signed in. Taking off an item that was **not sent yet** is free.')
    ]),
    section('faq-stock-full', 'Why is the stock of the drinks still full after the bar sent them?', [
      p('A bar usually takes stock when it marks the order **ready**, not when it is sent. Until it does, the bottles are still on the shelf in ZestPoint. A kitchen usually takes stock when the bill is sent. It is set on each station.')
    ]),
    section('faq-kitchen-only', 'How do I make a cook hear only the kitchen\'s orders?', [
      p('On **Staff**, **Roles & permissions**, open the cook\'s role. Once it holds the right to act as a bar man, a section **Stations this role works at** appears. Tick **Kitchen**. Everyone with that role then hears only the kitchen\'s orders, on screen and on their phone.')
    ]),
    section('faq-existing-stock', 'How do I tell ZestPoint about stock I already hold?', [
      p('Through an opening quantity in the items file, a delivery of goods without an order, a stock take or an adjustment. Creating an item adds no stock. The chapter **Your first day** has the table.')
    ]),
    section('faq-shared-phone', 'Can two people use one phone?', [
      p('Yes. When the app locks, or when one person signs out, the next person signs in with their own staff code and PIN. If someone types their own details on a locked phone, they are signed in and the first person is signed out. Everything they do is under their own name.')
    ]),
    section('faq-internet', 'What happens when the internet goes down?', [
      p('You can keep selling for cash on the phone: it saves the sales and sends them when the signal returns. Points and gift cards need a connection, and the screen says so; so do card and transfer, except at a company whose payment provider only records them, where the phone can type them in with no signal. Nothing reaches the kitchen or the bar until the signal is back. See **The phone app**.')
    ]),
    section('faq-who-did', 'Where can I see who did something?', [
      p('On **Staff**, in the **Activity log**, if your role may see it. Every void, discount, refund, price change, stock adjustment and sign-in is there with who, when and why. An item\'s **Activity** tab shows everything that happened to that item.')
    ]),
    section('faq-delete', 'Can I delete a table, a station or a printer?', [
      p('No. They are switched off, never deleted, so that old bills and records keep what they were. A table with a bill still open cannot be switched off, and neither can a station with open tickets.')
    ]),
    section('faq-night', 'How do I stop notifications at night?', [
      p('On the phone, open the bell on Home, then **Notifications**, and turn on **Quiet hours** with a start and an end. Alerts still come through, and the bell keeps everything.')
    ]),
    section('faq-demo', 'What is the "Demo" data?', [
      p('**Load demonstration data** on **Settings** adds sample items, stock and a supplier, all named "Demo", so you can try ZestPoint. **Remove demonstration data** takes them out in one click. Real bills and stock history are not touched.')
    ]),
    section('faq-other-companies', 'Can another company see my data?', [
      p('No. Everything in ZestPoint belongs to one company, and the server only ever returns a company\'s own records to the people signed in to it.')
    ]),
    section('faq-pdf', 'Can I have this manual on paper?', [
      p('Yes. Press **Download the PDF** at the top of the manual. It has the same text and pictures, a cover, contents and page numbers, and prints on A4.'),
      tip('The pictures in the manual show a demonstration company. Your screens show your own names and figures.')
    ])
  ]
};
