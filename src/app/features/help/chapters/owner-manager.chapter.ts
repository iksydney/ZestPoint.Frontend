import { Chapter, careful, list, notYet, p, section, shot, steps, table, tip } from '../manual.types';

/** The owner's chapter and the manager's. The default rights come from ZestPoint.Data/Seed/SystemRoles.cs; every company can change its roles. */
export const OWNER: Chapter = {
  id: 'owner',
  title: 'For the owner',
  summary: 'Your day in a few minutes, what only you can do, where the money is, and what to do when something looks wrong.',
  roles: ['owner'],
  sections: [
    section('owner-role', 'What the owner can do', [
      p('The owner holds every right in ZestPoint, including any added later. The **Company Administrator** role is nearly the same: it cannot manage the owner or the subscription. Everyone else holds only the rights their role gives them, and you decide those on **Admin**, **Staff**, **Roles & permissions**.'),
      p('Because you can do everything, ZestPoint records everything you do the same way it records everyone else: under your name, with the time and the reason.')
    ]),
    section('owner-morning', 'Your morning in five minutes', [
      steps(
        '**The bell.** Open the speech-bubble button at the top. It lists what ZestPoint has to tell you, newest first. Open a notice to go to the screen it is about, or mark them all read.',
        '**Yesterday.** Open **Sell**, **Reports**, **Daily Summary**. It was built that morning and is kept as it was: sales against the same day last week, money taken, shifts, voids and discounts, stock and what sold best. Choose a branch to see just that one. On a day with refunds, the **Net sales** card says how much of the goods was refunded (net sales are after that) and that the tax and the tips those refunds gave back are not taken off. It can also be sent to you each morning (see **Daily Summary Set-up**).',
        '**All branches.** Open **Head Office**, **Reports**, **Head Office Overview**: every branch side by side for the period you choose, with each branch\'s share and how it moved on the period before.',
        '**Anything unusual.** Open **Head Office**, **Reports**, **Loss Prevention** and look at the alerts.',
        '**What waits for you.** Stock adjustments, stock takes, purchase orders, shifts and market runs wait for someone to approve them. Your bell and, if you use the phone app, its **Owner** part tell you (the owner finds it under **More**, then **More of ZestPoint**).'
      ),
      tip('To look before the first morning, open **Daily Summary Set-up**: **Build yesterday now** makes the summary of yesterday at once, and **Or an earlier day** builds any day that is over, up to a year back. A day that already has a summary is left as it was. To have it sent sooner on a day when every shift has closed, tick **Send it one hour after the last shift closes**.'),
      shot('daily-summary', 'The daily summary: yesterday, built once and kept.', 'The Daily Summary screen, with a list of days on the left and the figures of one day on the right: sales, money taken by cash, card and transfer, shifts, voids and discounts, stock and best sellers.')
    ]),
    section('owner-screens', 'The screens an owner uses', [
      table(['Screen', 'What it tells you or lets you do', 'Where'], [
        ['**Dashboard**', 'Today at a glance, and shortcuts to what you use most', 'The top of the menu'],
        ['**Daily Summary**', 'How each day went', '**Sell**, **Reports**'],
        ['**Head Office Overview** and **Branch Comparison**', 'Branches side by side, and over time as a chart', '**Head Office**, **Reports**'],
        ['**Loss Prevention**', 'Unusual voids, discounts, refunds and cash, found for you', '**Head Office**, **Reports**'],
        ['**Payments History**, **Void History Report**, **Tips Report**', 'Every payment, every void with who asked and who allowed it, every tip', '**Sell**, **Reports**'],
        ['**Sales Tax Report**', 'The tax on your sales rate by rate, with the tax refunds gave back', '**Sell**, **Reports**'],
        ['**Offline Price Differences**', 'Cash an offline till took that does not match ZestPoint\'s total, and where a manager clears each one', '**Sell**, **Reports**'],
        ['**Stock Value Report**, **Stock Expiry Report**', 'What your stock is worth, and what has expired or soon will', '**Stock**, **Reports**'],
        ['**Aged Suppliers Report**', 'What you owe each supplier, by how old the debt is', '**Purchasing**, **Reports**'],
        ['**Profit and Loss**, **Trial Balance**, **Balance Sheet**', 'The books (the Balance Sheet is management accounts)', '**Finance**, **Reports**'],
        ['**Period Lock**', 'Close the books up to a date. Only you can open a closed period again', '**Finance**, **Set-up**'],
        ['**Staff**', 'People, roles and the activity log', '**Admin**'],
        ['**Settings**, **Tax Rates**, **Branches**, **Branding**, **Messages**', 'How you trade', '**Admin**, **Set-up**'],
        ['**Subscription**, **Support**', 'Your plan and what you pay, changing it or building your own, and invoices; ask ZestPoint for help', '**Admin**']
      ])
    ]),
    section('owner-money', 'Where the money is', [
      p('Some money in your business is not yours yet, or not in the till. ZestPoint keeps each of these apart so you can see them.'),
      table(['Money', 'Whose it is until', 'Where to see it'], [
        ['**Tips**', 'Held by the business until paid to the person who served the bill, or given away. When a bill is refunded, the refund gives back its share of the bill\'s tip, and the register falls by that share: what is collected for the person, and what is held for them, are less by it. A tip that has already been paid out is not taken back, so what is held for that person can then be a minus figure, and nothing more is paid out of it', '**Sell**, **Tips**'],
        ['**Gift cards**', 'Owed to whoever holds the card until it is spent. A card sold is not a sale; spending it is.', '**Customers**, **Reports**, **Gift Cards**'],
        ['**Loyalty points**', 'Owed to customers as money off, once you give a point a value', '**Customers**, **Reports**, **Loyalty Points Report**'],
        ['**Supplier debts**', 'Owed to suppliers until you record a payment', '**Purchasing**, **Supplier Payments**'],
        ['**Laybys**', 'Held for the customer until the last payment makes it a sale', '**Customers**, **Laybys**']
      ]),
      tip('On **Gift Cards** you can narrow the list to the days the cards were sold, with **Sold from** and **Sold up to**. **Sold** and **Spent** follow those days; **Owed to holders** and **Expired, not spent** are always what is true now. The days are counted as UTC days, the same everywhere.'),
      careful('Card and bank transfer payments are **recorded, not charged**. ZestPoint does not talk to a bank or a card machine. Your cashier confirms that the customer paid, and you check the money against your own card machine and bank statement.')
    ]),
    section('owner-approvals', 'What waits for your approval', [
      p('For the risky things, one person starts and a second person finishes. You, or a manager, are the second person. ZestPoint never lets you approve something you did yourself, except where it says the owner may.'),
      list(
        '**A purchase order** that someone posted: open it on **Purchasing**, **Purchase Orders** and press **Approve** or **Send back** with a reason.',
        '**A stock adjustment** above the limit you set in Settings, and **a stock take** sent for review: on **Stock**, **Adjustments** and **Stock Take Report**.',
        '**Goods booked without an order, and stock added by an adjustment, worth more than the second-person limit** (set in **Settings**, **A second person for large bookings**): nothing is booked and no stock moves until somebody other than the person who made it confirms it. Goods wait on **Purchasing**, **Goods Receiving**, **Goods without an order, waiting to be confirmed**; an adjustment waits on **Stock**, **Adjustments**. One that nobody confirms in 7 days is let go: it is never booked. A person who may approve stock takes confirms an adjustment that waits for a second person; a person who may approve stock adjustments approves the other adjustments, the ones above the approval limit.',
        '**A shift** that ended with a cash difference over your limit: on **Sell**, **Start / End of Day**.',
        '**A market run**: on **Purchasing**, **Market Runs**, **Confirm** it or query it with a question the buyer must answer.',
        '**A cash difference from an offline till**: on **Sell**, **Reports**, **Offline Price Differences**, press **Clear** and say why. See the next section.',
        '**A loss-prevention alert**: mark it reviewed. You cannot review an alert about yourself.'
      ),
      p('A person who may approve purchase orders but not manage them sees, under **Purchase Orders**, only the orders that wait for their approval and the ones they approved. They can read them, approve them or send them back, and do nothing else with them.'),
      tip('On the phone app, the **Owner** part has **Waiting for your approval**, with a count, for stock adjustments, stock takes and purchase orders. All of it needs a signal.'),
      list(
        '**A stock take that was approved is not yet in the stock.** On the phone, under **Stock takes approved, waiting to be booked**, the owner (or a manager who may approve and see stock takes) presses **Look at what differs** and then **Book the stock**. The phone asks first. Booking puts the differences into the stock with your name on them, and it cannot be undone. On the website the same step is **Reconcile**.',
        '**An adjustment that adds stock above the second-person limit** says so on the phone\'s approvals screen and has **Confirm**, not **Approve**. The person who asked for it cannot confirm it. Another person presses **Someone else confirms, with their own details** and types their own staff code and PIN (or e-mail and password), which are used once and never saved. Turning it down needs a reason of at least three letters. If nobody confirms it within 7 days it lapses and the stock never changes.'
      )
    ]),
    section('owner-price-differences', 'Cash an offline till took that does not match: Offline Price Differences', [
      p('A till with no connection works a bill out itself and takes the cash. When the bill reaches ZestPoint, ZestPoint works it out again, and **its total is the one that counts**. All the cash the till took is kept and the sale is never lost. If the till charged more than ZestPoint\'s total, the bill is paid at ZestPoint\'s total and the part above is **owed back to the customer**. If it charged less, the bill stays part paid and the rest is **still to collect**. A branch that rounds the bill\'s total, or a price or a rate that changed while the till was offline, is how this happens.'),
      p('The people who may approve voids at that branch are told with a notice in the bell and a notification on their phones, and the cashier sees a message with what ZestPoint worked the bill out as. Every difference is listed on **Sell**, **Reports**, **Offline Price Differences**: the bill, the branch, who took the cash, what the till said the bill was, what ZestPoint worked out, the cash taken, the difference and, once dealt with, how, by whom and why. The screen opens on every **open** one, whatever its date. Choose **Cleared** to read what was settled in the dates you pick, and narrow by branch, kind, who took the cash or a bill number. An older till does not say what it charged, so its shortfalls look like ordinary part payments and are not listed here; its excesses are.'),
      steps(
        'Press **Clear** on an open row. The window repeats the figures and says what clearing does.',
        'Type **why it is being cleared**, at least three letters. The reason, your name and the time are kept.',
        'Press **Record as paid back** (for an excess) or **Forgive the shortfall** (for a shortfall). If ZestPoint refuses, the window stays open and shows its sentence.'
      ),
      list(
        '**An excess is recorded as paid back.** You hand the customer the cash, and the cash comes out of **your own open shift**: that shift will expect that much less in the drawer. With no shift open it is counted in no drawer, so start one first if the money is to come out of a drawer. An excess the customer never claims stays open: there is no other way to close it.',
        '**A shortfall is forgiven.** The bill then counts as paid and the amount is booked as a discount given. Forgiving a shortfall is for the owner or a general manager, and never for the person who took the payment: ZestPoint refuses anyone else and says so. If the customer pays the rest on the bill before you clear it, the item clears itself as **Collected**.',
        '**The balance on a layby, a consignment bill or a gift card sale is collected, not forgiven.** ZestPoint refuses to forgive it.',
        '**Clearing needs the right to approve voids,** which supervisors and branch managers hold by default, and you must work at the bill\'s branch.'
      ),
      shot('price-differences', 'Offline Price Differences: every open item with what the till said, what ZestPoint worked out and a Clear button.', 'The Offline Price Differences screen with the amounts still owed back and still to collect above a table of differences, each with the bill, who took the cash, the till total, the server total, the cash taken, the difference and a Clear button.')
    ]),
    section('owner-loss', 'Loss prevention: pointers, never proof', [
      p('Each hour ZestPoint looks over what is already recorded (voids, discounts, refunds, cash, payments, receipts printed again, stock, tips, prices and open bills) and raises an alert for anything unusual. An alert is a pointer for you to look at. It is never proof that someone did wrong.'),
      p('Two rules look at money taken outside the usual controls: **A payment taken with no shift open** (a payment typed in on a till or a phone with no signal by a person who had no shift, which ZestPoint keeps but leaves out of every drawer count) and **A cash out above the limit with nobody\'s approval** (cash taken out above the limit set in **Settings** on a till or a phone with no signal, where a supervisor cannot type their details). Each also sends you a notice in the bell that leads to the screen it is about.'),
      steps(
        'Open **Loss Prevention**. The overview ranks people and branches by what was found, set against how much they sold, and says in words what each score is made of.',
        'Open an **alert**, look at the evidence and mark it reviewed: **no concern**, or **followed up** with a note of what you did.',
        'Open **Rules** to change the number a rule looks for, its weight, or switch it off if it does not suit how you trade.'
      ),
      careful('You do not see yourself here, and nobody can review an alert about themselves. People who are measured cannot open these screens.'),
      notYet('Loss prevention is part of some plans only. If you do not see it, it is not in your plan.')
    ]),
    section('owner-people', 'People, phones and the activity log', [
      list(
        '**Roles.** Change what a role may do on **Staff**, **Roles & permissions**. It applies on the person\'s very next request.',
        '**Shifts.** The till asks anyone who sells or takes orders to start a shift, so a role that can take orders also needs the three shift rights: **See shifts and the end-of-day summary**, **Start a trading shift with an opening float** and **Count the till and close a shift**. The ready-made Waiter role has them. On a role, when you tick **Create orders and open tabs** or **Take payments and close tabs**, ZestPoint ticks the shift rights the role lacks and says so under the Point of sale list; you can untick them and your choice is kept. Opening a role never changes it: a role that takes orders without the shift rights shows a notice with an **Add the shift rights** button, and nothing is ticked until you press it. A role that takes no orders shows nothing. If your own role is not allowed to give a shift right, it is not ticked for you and the notice has no button: ask someone who can. A person whose role has no shift rights is told they need the right and cannot open the till until it is given.',
        '**Phones.** Open a person on **Staff** and their **Sessions** list every phone and browser they are signed in on, with the phone\'s name. You can sign one out, or press **Sign out everywhere**. Deactivating someone or changing their PIN signs out every phone they have.',
        '**A new phone.** When a person signs in on a phone the company has not seen them use before, the owner and the other managers who may manage staff (not the person who signed in) get a notice in the bell, **A new phone signed in**, with the person\'s name and the phone, marked **Warning**. It opens **Staff**, where you can sign that phone out if it was not expected. The same phone signing in again is not new, so it does not tell you again.',
        '**The activity log** (**Staff**, **Activity log**) lists every void, discount, adjustment, price change and sign-in, with who and when. Each line is written in plain words, with the exact name under it, and the area **Shifts and cash** picks out the cash movements. Each time a phone signs in, ZestPoint writes down the phone\'s make and model, its app version, and how far its clock is from the server\'s. It never records a serial number, a phone number, contacts or a location. Each of those lines says whether the phone was a new one, and a phone\'s sign-in that was ended because it reached its 90 days is there too. The area **Sign-ins and sessions** picks them out, **Gift cards** picks out cards refunded, looked for or reissued at the till, **Kitchen and production** a batch that was undone, and **Receipts** a receipt\'s link that was switched off. Every other kind of action has an area of its own: **Preparation stations**, **Prices and price lists**, **Tables and table ordering**, **Tax rates**, **Printers**, **Messages**, **Goods out with agents**, **Daily summary**, **Loss prevention**, **Getting started**, **Reports exported**, **Subscription** and **Support tickets**, and **Roles** also picks out the rights given to the ready-made roles. **Done by the ZestPoint team** picks out what ZestPoint\'s own team did on your company (a screen or module given or withheld, failed messages sent again, a support ticket of yours, a person\'s access switched off, on again or signed out). **Purchasing** picks out everything about buying: the orders, the goods received, the goods that waited for a second person, and a purchase order\'s link that was switched off. A stock group that the owner made or renamed anyway, under a name that only looks like another group\'s, says so in its line, with the group it looks like (see **Stock Groups**).'
      )
    ]),
    section('owner-branches', 'Several branches', [
      p('**Head Office** brings your branches together. **Prices and Menus** (under **Head Office**, **Set-up**) shows what each item costs at each branch and why: the branch\'s own price, a price list it uses, or the company price. You can change prices now or from a date, and take items off one branch\'s till. A price below an item\'s minimum price is refused.'),
      p('By default only head office sets prices. In **Settings** you can tick **Branch managers may set their own branch\'s prices and what it sells**.'),
      p('**Adding a branch.** Open **Admin**, **Set-up**, **Branches** and press **Add branch**. A new branch is not visible to your staff until you give it to them: the people who worked at "every branch" are switched to the branches they had (you, the owner, still see everything), and a window asks **Who works at** the new branch. Add people who already work for you, or create new people for it. A person sees only the branches they work at: the branch menu, the reports and the till show only those.'),
      careful('Someone who works at only some branches cannot give a branch they do not work at, nor "All branches". That keeps a new branch from reaching people the person who made it cannot see.')
    ]),
    section('owner-subscription', 'Your plan, what you pay and changing it', [
      p('**Admin**, **Subscription** shows the plan your company is on, what you pay and how often, and when the period ends. Press **What you pay for** to see the price line by line: the plan, then any extra branches, staff packs, message packs or modules you added.'),
      p('ZestPoint has five plans: **Essential**, **Plus**, **Pro**, **Premium** and **Enterprise**, each with more than the one before it. You can also **build your own**: start from nothing, or from a plan, and add the modules, branches, staff and messages you need. **Enterprise** is priced with you, so its button says **Talk to us**. A company registered in Nigeria pays in naira and every other company pays in US dollars. You can pay monthly or yearly, and a year costs less than twelve monthly payments: the screen says how many months are free. The prices themselves are not printed in this manual because ZestPoint can change them; the **Subscription** screen and the Pricing page on the website always show the current ones.'),
      steps(
        'Open **Admin**, **Subscription**. Under **Change your plan** choose **Monthly** or **Yearly**.',
        'Press the plan you want, or press **Customise** to start from a plan or from nothing, add branches, staff packs and message packs, and tick the modules you want. A module your starting point already has is ticked and cannot be added twice, and a module marked **Coming soon** cannot be bought.',
        'Before anything changes, ZestPoint tells you what the new plan would cost and when it would start, and you press **Confirm**. A change that costs more starts now and the new period is charged now. A change that costs the same or less starts when the period you have paid for ends. During the free trial a change is free and starts at once.'
      ),
      careful('A change that would put you over a limit you already use, for example fewer branches than you have open, is refused, and the screen says why. Close or remove what is over the limit first.'),
      p('A plan you already pay for keeps the price you agreed. When ZestPoint changes its prices, the new prices apply to the next plan you pick, not to the one you are on. A company that agreed a special price with ZestPoint sees **Agreed price** beside it; if it moves to another plan, the list price for that plan replaces the agreed one, and the screen says so before you press **Confirm**.'),
      p('Only a person who may manage the subscription sees the buttons that change it. The rest of the screen is for anyone who may view it.')
    ]),
    section('owner-price-lookup', 'A price look-up screen for the shop floor', [
      p('**Price Look-up** (on **Sell**) shows an item\'s price in very large print. Someone holds the item\'s barcode under a scanner, or types its name, and ZestPoint shows the price, any special price with the price it was and the day it ends, what tax is in the price, and, in words, whether the item is in stock. When the item has a picture on its stock card, the picture is shown with it; an item with none shows a plain box. Every figure is the one ZestPoint holds: nothing on the screen is worked out again. It needs a connection.'),
      p('It is a module of your plan. If your plan does not include it, ZestPoint says so instead of opening it.'),
      steps(
        '**Make a person for the device.** On **Staff**, add a person and give them one of the two ready-made roles, **Price Checker (customer)** or **Price Checker (staff)**, and the branch the screen is for. A role with the two price look-up rights and nothing else is what makes a device a look-up screen, so do not add other roles to this person.',
        '**Sign in on the device** with that person\'s staff code and PIN.',
        '**Leave it on.** The device opens straight on Price Look-up with no menu. It never locks itself, and anyone who goes to another address on it is brought back to the look-up.'
      ),
      table(['View', 'Price Checker (customer)', 'Price Checker (staff)'], [
        ['**Shows**', 'The price, any special price, the tax in words, whether it is in stock in words (In stock, Only a few left, Out of stock), the picture, and the other ways the item is sold', 'All of that, and a panel **For staff only**: how many are on hand here, how many can be sold now, the bins they are in, what is held at the other branches this person may use, and what one costs (the cost only when the person\'s role may see costs)'],
        ['**Never shows**', 'How many are in stock, a cost, or another branch', 'A cost, unless the person\'s role may see costs'],
        ['**After an answer**', 'The screen clears itself after 20 seconds (8 seconds after "We could not find that item") so the next shopper starts clean', 'The answer stays until someone scans or types again'],
        ['**Signing out**', 'There is no sign-out button to tempt a shopper. Press and hold the title **Price Look-up** for two seconds, or move to the hidden **Sign out** button with the Tab key. On a Price Checker that hides the other screens there is no sign-out at all: the hold opens **Bring the screens back** instead (see below)', 'A **Sign out** button at the top']
      ]),
      tip('A barcode scanner that types like a keyboard works with no set-up: it need not be clicked into a box first. A pack\'s own barcode shows the pack\'s price first and the price of one on its own below it. A person whose role holds the look-up right and other rights too finds **Price Look-up** in the menu, under **Sell**, and uses it like any other screen.'),
      p('**Setting the Price Checker up.** If your plan includes Price Look-up, the set-up wizard has an optional fifth step, **Price Checker**, after **Plan**. It opens once your brand is published, it does not count towards the percentage, and you can skip it. It asks **Who will use the Price Checker?**: **Customers**, **Staff** or **Both**. Only when customers are among them it asks **Hide the other screens on the Price Checker?**, **Yes** or **No**, and says in a line what Yes does. When you save, it tells you what to do next: add a person with the role **Price Checker (customer)** (or **Price Checker (staff)**) in **Staff & roles** and sign the device in with that person\'s staff code and PIN. The step is for a person whose role holds the right **Set the price checker up**: you, the owner, and a new company\'s Company Administrator hold it, and neither Price Checker role ever does. The dashboard\'s **Finish setting up** list shows the same step as an **Optional** row for such a person.'),
      p('**When you answer Yes** (this is for the customers\' Price Checker only; the staff one is never hidden, and ZestPoint refuses to save Yes for Staff only):'),
      list(
        '**The Price Checker fills the screen.** On the website a big **Tap to start** screen asks for one touch, because a browser goes full screen only from a touch. If full screen is left (the Esc key), **Tap to start** comes back.',
        '**It shows the look-up and nothing else:** no menu, no search for other screens, no Help, no bell, and no way to sign out. It never locks itself.',
        '**The device remembers it.** Even signed out, or after it is switched off and on, it shows only the Price Checker sign-in: the company it was set up for, a staff code and a PIN, and nothing else (no registration, no e-mail and password, no other links). A manager can still sign in there with their own staff code and PIN and gets the ordinary screens their role allows.',
        '**Only someone with details can bring the other screens back.** Press and hold the title **Price Look-up** for two seconds (with a keyboard, press Tab until the hidden **Bring the screens back** button shows, then press Enter). A window **Bring the screens back** asks for one of two things, typed now: a staff code and PIN, or an e-mail and password, of someone who holds the right to set the Price Checker up at this branch. If they are right, the device signs itself out, leaves full screen and shows the ordinary sign-in, and says who brought the screens back. If they are wrong, the window says so in one line and the Price Checker stays as it was; after too many wrong PINs, further tries wait a while. ZestPoint records each try, right or wrong, in the **Activity log**.'
      ),
      p('**When you answer No**, Price Look-up is a screen like any other: nothing is put in full screen and nobody is asked for details to leave it. A person who holds only the look-up rights still opens straight on it with no menu, because of their role, as described above.'),
      p('**Changing your mind later.** A person who may set the Price Checker up finds a small panel, **Price Checker set-up**, at the foot of **Price Look-up** itself: one switch, **Shoppers\' price checkers show only the look-up**, with a line to say it was saved. A Price Checker that is already running picks the change up the next time it is signed in or loaded again.'),
      p('**On the phone.** The phone app has Price Look-up too, and the same Yes answer means the same there, done the phone\'s way: in place of **Tap to start** the app hides the phone\'s own bars and pins itself to the screen so that Back and Home do not leave it, and the same two-second press on the title opens the same **Bring the screens back** window. This is for Android phones and tablets. Pinning is not a lock: Android asks the person to confirm it, does nothing when screen pinning is switched off in the phone\'s own settings, and on a phone that the company has not locked down as a managed phone (ZestPoint does not set that up) a person can leave it by holding Back and Overview. Screen pinning and the hidden bars have not been tried on a real phone yet.'),
      notYet('The website reads a barcode only from a scanner that types like a keyboard: it has no camera button. The screen needs a connection and keeps nothing for later. A Price Checker that hides the other screens hides ZestPoint\'s own screens, not the browser: a person at a keyboard can leave full screen with the Esc key (**Tap to start** then asks again), close the tab or use the browser\'s address bar, and a computer or tablet that must do nothing else should also be locked down with its own settings. On the phone, the hidden bars and screen pinning (Android only, and not a lock) have not been tried on a real phone yet.')
    ]),
    section('owner-phone', 'On your phone', [
      p('Sign in to the phone app with your e-mail and password. The **Owner** part shows the daily summary, the branches side by side, loss-prevention alerts and what waits for your approval. When you may use more than three parts of the app, as an owner usually may, it is not in the bar at the bottom: open **More**, then **More of ZestPoint**, then **Owner**. All of it needs a signal. The chapter **The phone app** says more.')
    ]),
    section('owner-wrong', 'When something looks wrong', [
      list(
        'A figure looks wrong: compare it with the same figure on another report for the same period. They read the same records and should agree. Then open the item\'s **Activity** tab or the **Activity log**.',
        'Cash is short: open **Start / End of Day**, find the shift and read its movements, refunds and difference. Then **Payments History** for the day.',
        'Stock does not match the shelf: count it with a stock take, and read **Actual Against Expected Use Report** under **Kitchen**, **Reports**.',
        'Something on a screen is refused: read the sentence it gives. The chapter **When something looks wrong** explains the common ones.'
      )
    ])
  ]
};

export const MANAGER: Chapter = {
  id: 'manager',
  title: 'For the manager',
  summary: 'Running a branch day to day: opening, approving, reviewing shifts, stock and the kitchen, and closing.',
  roles: ['manager'],
  sections: [
    section('manager-role', 'What a manager can do', [
      p('A **General Manager** oversees operations across the company; a **Branch Manager** runs one branch. Both approve voids, review shifts, see reports and look after stock and staff. A Branch Manager sets prices for their own branch only, and only when the owner allows it. A **Supervisor** runs the floor: approves voids and reviews shifts. These are the ready-made roles; your owner may have changed them.'),
      table(['Role', 'In the words ZestPoint gives it'], [
        ['**Supervisor**', 'Runs the floor: approves voids, reviews shifts and sees the daily sales report.'],
        ['**General Manager**', 'Oversees operations, approves overrides, sees reports and inventory.'],
        ['**Branch Manager**', 'Runs one branch: approves voids, manages stock and staff for that branch.']
      ])
    ]),
    section('manager-open', 'Opening the branch', [
      steps(
        'Check the people: is everyone who should work today on **Staff**, with the right role and branch?',
        'Check the stations and tables are right on **Admin**, **Set-up**.',
        'Look at the bell for anything left from last night: a shift waiting for review, stock that is low, stock about to expire.',
        'Everyone who sells or takes orders starts a shift with a counted float: ZestPoint asks for it the moment they open **Sell**, **Point of Sale**, not when they sign in. That includes you, if you open the till.'
      )
    ]),
    section('manager-approve', 'Approving: you are the second person', [
      p('Many things in ZestPoint need a second person. You are often that person.'),
      table(['What', 'What you do', 'Where'], [
        ['**A void** of a sent item or a whole bill', 'Type your staff code and PIN (or an administrator\'s e-mail and password) on the till where the void is made. This is asked **every time**, even if you are signed in.', 'At the till'],
        ['**A refund**', 'Only a role that holds the refund right can approve one: type your staff code and PIN in the refund window. By default that is the General Manager, the Company Administrator and the owner, not the Supervisor. If you hold the right and are the one refunding, nothing is typed: your own name is recorded. The refund ends with a slip for the customer; you may switch a slip\'s link off if it should no longer be opened.', 'At the till, or **My Sales**'],
        ['**A discount over the limit**', 'Only someone whose role may approve voids can give it alone. For anyone else who may give discounts, you type your staff code and PIN (or an administrator\'s e-mail and password) in the box in the Discount window, for that one discount. It needs a connection. Cashiers, by default, cannot give discounts at all.', 'At the till'],
        ['**A cash out over the limit**', 'When **Settings** names a cash-out limit, taking out more than it on **Start / End of Day** needs your staff code and PIN (or an administrator\'s e-mail and password), typed by you. Exactly the limit needs nobody, and cash put in is never asked about. A cash out kept on a till with no signal is recorded as one nobody approved, and you are told.', 'At **Start / End of Day**'],
        ['**Paying before the bar is ready**', 'Type your code and PIN to let a bill be paid while the bar still holds it. The record names you.', 'At the till'],
        ['**A layby cancelled**', 'Needs a supervisor\'s staff code and PIN; the customer gets back what was paid less the fee you set, and each payment that went back gets a refund slip, shown at once to print or share, and shown again from **Refund slips** on the cancelled layby\'s row.', '**Customers**, **Laybys**'],
        ['**A shift with a cash difference**', 'Review it and sign it off. You cannot review a shift you counted yourself (the owner may).', '**Sell**, **Start / End of Day**'],
        ['**A purchase order**', 'Approve or send back with a reason.', '**Purchasing**, **Purchase Orders**'],
        ['**A stock adjustment** above the approval limit, or **a stock take**', 'Approve or reject. An adjustment needs the right to approve stock adjustments; a stock take needs the right to approve stock takes.', '**Stock**'],
        ['**Goods booked without an order**, worth more than the second-person limit', '**Confirm** them, or **Turn down** with a reason of at least three characters. You cannot confirm goods you booked yourself, even as the owner: another person types their own staff code and PIN (or e-mail and password) with **Another person confirms**. You need the right to receive goods.', '**Purchasing**, **Goods Receiving**'],
        ['**Stock added by an adjustment**, worth more than the second-person limit', '**Confirm** it, or **Turn down** with a reason of at least three characters. You need the right to approve stock takes (the right to approve stock adjustments is for the other adjustments). You cannot confirm one you asked for yourself, even as the owner: another person types their own staff code and PIN (or e-mail and password) with **Another person confirms**, and they need that right too. A person whose role may only approve stock takes finds **Adjustments** under **Stock** as well, with the adjustments that waited for a second person and what each is worth, and a note saying that the rest are not listed for them. Taking stock away is never held for this.', '**Stock**, **Adjustments**'],
        ['**A market run**', 'Confirm it, or query it with a question. You must not be the buyer.', '**Purchasing**, **Market Runs**'],
        ['**A cash difference from an offline till**', 'Press **Clear** and say why. An excess is recorded as paid back out of your open shift. Forgiving a shortfall is for the owner or a general manager.', '**Sell**, **Reports**, **Offline Price Differences**'],
        ['**A tip paid out**', 'Record what is paid to a person or given away. It cannot be more than what is held, and what is held falls when a bill with a tip is refunded. If the signal is lost while you record it, press again: it is recorded once.', '**Sell**, **Tips**']
      ]),
      careful('A wrong PIN counts toward a lock. Five wrong PINs on one person lock them for 15 minutes. ZestPoint\'s sentence for a wrong code never says which part was wrong.')
    ]),
    section('manager-shifts', 'Reviewing a shift', [
      p('Everyone who sells or takes orders starts a shift with a float when they open the till. A cashier then takes payments, puts cash in and takes cash out, and at the end counts the drawer. ZestPoint works out what the drawer should hold: the float, plus cash sales, less cash refunds, plus cash in, less cash out. If the count differs by more than the limit in Settings, the shift waits for you.'),
      steps(
        'Open **Sell**, **Start / End of Day**.',
        'Find the shift that is **pending review** and open it. It shows the movements, the refunds and the difference.',
        'Review it. If you reject it, the shift goes back to being open.'
      ),
      shot('day-management', 'Start / End of Day: a shift, its float and its cash movements.', 'The Start and End of Day screen showing an open shift with its float, cash in and out, expected cash in the drawer, and a button to end the shift.')
    ]),
    section('manager-stock', 'Stock and purchasing', [
      p('Managers usually look after stock too. The chapters **For the store keeper** and **A day in the kitchen** show the detail. In short:'),
      list(
        'Raise purchase orders from **Stock**, **Reports**, **Stock Re-Order Report**: it suggests what to order, and you can turn the list into purchase orders.',
        'Count with a **stock take**, and write off what has spoiled or expired as an **adjustment** with a reason.',
        'Watch **Stock Expiry Report**. Expired stock stays on the count until a person writes it off.'
      ),
      notYet('ZestPoint warns about stock that is expiring but never writes it off by itself. Someone must record the waste.')
    ]),
    section('manager-kitchen', 'The kitchen', [
      p('Make sure each station\'s staff are on a role that works at that station (**Staff**, **Roles & permissions**). Look at **Kitchen**, **Reports**, **Prep List** in the morning, **Production Variance Report** and **Kitchen Waste Report** at the end of the week, and **Food Cost** whenever prices change.')
    ]),
    section('manager-close', 'Closing the day', [
      steps(
        'Make sure every open bill is paid, handed over, or voided with a supervisor\'s authority.',
        'Make sure each cashier has ended their shift and counted the drawer.',
        'Review any shift that is waiting.',
        'Check **Stock**, **Reports**, **Out of Stock Report** and the low-stock notices, and plan tomorrow\'s buying.'
      ),
      tip('The daily summary for today will be built tomorrow morning and sent to whoever is on its list.')
    ]),
    section('manager-wrong', 'When something looks wrong', [
      list(
        'A bill will not take payment: the screen says why (see **When something looks wrong**). Often it is waiting for the bar, or the bill belongs to another waiter.',
        'Someone cannot start a shift: they may already have one running on another device or at another branch (a person can have only one), or their role may not allow it, and the till then says "You need the right to start a shift before you can sell".',
        'Stock does not match: do a stock take, then read the **Actual Against Expected Use Report**.',
        'A person cannot see a screen: check their role on **Staff**, **Roles & permissions**.'
      )
    ])
  ]
};
