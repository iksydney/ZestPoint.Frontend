import { Chapter, careful, list, notYet, p, section, shot, steps, table, tip } from '../manual.types';

/**
 * The set-up checklist, in the order the steps depend on each other. Labels are the ones on the screens (nav-layout.ts, the components under
 * features/). Opening stock follows architecture.md: an item adds no stock; stock comes from receiving, an adjustment, a stock take or an import file.
 */
export const FIRST_DAY: Chapter = {
  id: 'first-day',
  title: 'Your first day: the set-up checklist',
  summary: 'Everything to set up before you trade, in the order to do it, with where to click.',
  roles: ['owner', 'manager'],
  sections: [
    section('fd-before', 'Before you start', [
      p('Setting up takes a few hours, not a few minutes, and it can be done over several days. Every step saves by itself, so you can stop and come back. Nearly everything can be changed later.'),
      p('Have these ready: your business details, your logo if you have one, the list of tables, the list of what you sell with prices, what each dish is made from, the names of your staff, and what you hold in stock.'),
      p('The order below matters. Each step uses the one before it: an item needs a group, a group needs a station, a recipe needs ingredients, and a person needs a role.')
    ]),
    section('fd-checklist', 'The checklist at a glance', [
      table(['#', 'Step', 'Where to click', 'You are done when'], [
        ['1', 'Register your business', '**Register** on the website', 'You are signed in and the set-up wizard opens'],
        ['2', 'Choose your brand', 'The **Brand** step of the wizard', 'Your name, logo and colours show'],
        ['3', 'Tax rates and settings: tax, payments, shifts', '**Admin**, **Set-up**, **Tax Rates** and **Settings**', 'The rates you charge exist, the default is chosen and the payment methods are right'],
        ['4', 'Branches', '**Admin**, **Set-up**, **Branches**', 'Every place you trade from is listed'],
        ['5', 'Stations and printers', '**Admin**, **Set-up**, **Preparation Stations** and **Printers**', 'The bar and the kitchen exist'],
        ['6', 'Tables', '**Admin**, **Set-up**, **Tables**', 'Each branch has its tables'],
        ['7', 'Stock groups', '**Stock**, **Stock Groups**', 'Each group goes to a station'],
        ['8', 'Items', '**Stock**, **Items**', 'What you sell and what you cook with is listed'],
        ['9', 'Recipes', 'An item\'s stock card, **Recipe and options** tab', 'Each dish says what it uses'],
        ['10', 'Bins', '**Stock**, **Bin Locations**', 'Shelves and cellars exist; the kitchen has its own place'],
        ['11', 'Staff and roles', '**Admin**, **Staff**', 'Everyone can sign in and sees the right screens'],
        ['12', 'Suppliers', '**Purchasing**, **Suppliers**', 'The people you buy from are listed'],
        ['13', 'Opening stock', 'An import file, a delivery or an adjustment', 'The shelves in ZestPoint match the shelves in the building'],
        ['14', 'Try it', 'The till, with a test bill', 'A bill goes to the kitchen, is paid and receipted']
      ])
    ]),
    section('fd-register', '1. Register your business', [
      p('Registration has three steps, and it takes about two minutes. You can change everything later.'),
      steps(
        '**Business type.** Search for your type: supermarket, bar, hotel and so on. You may also tick other things your business does. Your main type sets the starting look and the words used. If it is a bar, a lounge, a nightclub or a beach club, ZestPoint asks **Will you use the bar man method?** This means orders go to a bar man on their own screen. Answer yes if drinks are made at a bar and brought to the table. You can change it later in Settings.',
        '**Company.** Your company or trading name, **Your ZestPoint address** (the short name staff type to sign in), your business e-mail and phone, your country, your default currency, any other currencies you also trade in (a wallet is opened for each), your time zone and your main location. A logo is optional.',
        '**Your account.** Your name, the e-mail you will sign in with, and a password of at least 10 characters with a capital letter, a small letter and a number. Tick the terms and press the button to create your company.'
      ),
      careful('Your time zone matters. A day\'s sales, the daily summary and a shift\'s business date all follow it.'),
      p('**Your plan** sits at the top of the page, above the three steps. If you came from the website\'s Pricing page it already says the plan you chose, for example "Pro, yearly, 2 extra branches", with its price. Press **Change plan** to pick another, or **Choose a plan** if you came straight here: start from a ready-made plan or from nothing and add the modules, branches, staff and messages you want. The price is worked out for exactly what you pick, in naira if your country is Nigeria and in US dollars if it is anywhere else. Leave it alone and your trial starts on ZestPoint\'s own trial plan, and you choose your plan before the trial ends. Either way nothing is charged during the trial.'),
      p('You are the owner, and you hold every right. A new company starts on a free trial; **Admin**, then **Subscription** shows your plan and lets you change it.'),
      shot('register-type', 'Registration, step 1: the type of business.', 'The first step of registering a business in ZestPoint, asking what type of business is being registered, with a search box and the three steps shown above.')
    ]),
    section('fd-brand', '2. Choose your brand', [
      p('The next screen is a set-up wizard with four steps: Company (done by registration), **Brand**, **Staff & roles** and **Plan**. Brand is first. If your plan includes **Price Look-up**, there is also an optional fifth step, **Price Checker**, after Plan (see **For the owner**, **A price look-up screen for the shop floor**).'),
      steps(
        'On the **Identity** tab, type your company name and a short name, and add a tagline if you like. Add a logo; without one, ZestPoint makes a tile from your initials.',
        'On the **Colours** tab, pick a **Theme preset**. Every preset meets the contrast rules for easy reading. A preset with a dark background gives a dark ZestPoint, and a light one gives a light ZestPoint. Change any colour and the theme becomes your own.',
        'The **Type & receipt** tab is for the writing on your receipts.',
        'Press **Preview theme** to see it on sample screens, then **Save and continue**. If a colour pair is too hard to read, ZestPoint tells you which and will not save until you fix it.'
      ),
      p('When it is saved, the wizard tells you your brand is live and offers the next two steps on the same screen, so you do not have to leave it. **Staff & roles** is where you add the people who will use ZestPoint and give them roles. **Plan** is where you choose a plan and, if you like, save a payment method. Press **Skip for now** to leave either one for later; **Go to the dashboard** leaves the wizard, and the **Finish setting up** list on the dashboard shows what is left. Each row of that list has an **Open** button that takes you back into the wizard at that step, with its tracker, so the steps are done in the one place. The optional Price Checker step is listed there too, marked **Optional**; it never counts towards the percentage, and the list goes away once Brand, Staff & roles and Plan are done.'),
      tip('Your logo and colours also appear on receipts and, on the phone, in the app. You can change them later under **Admin**, **Set-up**, **Branding**.'),
      shot('onboarding-brand', 'The Brand step of the set-up wizard, with a theme preset chosen.', 'The brand step of the ZestPoint set-up wizard on its Colours tab, with a theme preset list and colour fields on the left and a live preview on the right.')
    ]),
    section('fd-settings', '3. Settings: tax, payments and shifts', [
      p('Open **Admin**, then **Set-up**, then **Settings**. Set these before the first bill, because a bill keeps the tax it was opened with.'),
      list(
        '**Default tax:** the rate an item follows when its stock card gives it none of its own, and whether prices already include tax. The rates themselves are kept on **Tax Rates**, in the next section.',
        '**Discount needing manager approval above (%):** a discount over this needs a supervisor. A person whose role may not approve gets a box in the Discount window where a supervisor types their own staff code and PIN, or an administrator their e-mail and password, for that one discount; the phone asks in the same way. This needs a connection, on the phone too. Someone whose role may approve voids is never asked. 0 means anyone who may give discounts can give any.',
        '**A supervisor must approve more than (cash out):** the amount above which taking cash out of a drawer on **Start / End of Day** needs a supervisor, who types their own details the same way. Empty means no limit, which is how every company starts. Exactly the limit needs nobody, 0 asks for every cash out, and cash put in is never asked about. The phone asks in the same way. With no signal, on the website or on the phone, a cash out above the limit is kept and recorded as one nobody approved, and the managers are told. **Take the limit away** and **Save** removes it. Every change is on the activity log.',
        '**Use favourite items:** off for every company until you tick it. When it is on, the Favourite box is on the stock card and the till lists the items marked Favourite first, and so does the phone\'s menu. When it is off the box is not on the card, the till lists items as it always has, and marks already made are kept. Every change is on the activity log.',
        '**Cash, Card, Bank transfer:** the ways of paying you accept. Card and transfer are recorded, not charged.',
        '**Send orders to preparation stations:** tick this if the bar or kitchen prepares what you sell. See step 5.',
        '**Staff must start a shift before taking payments:** this is ticked for every company. ZestPoint then refuses a payment taken by a person with no shift running; untick it only if your company takes payments with no shift. Ticked or not, the Point of Sale asks everyone who sells or takes orders to start a shift the moment they open it.',
        '**Cash refunds need an open shift:** tick it if a person with no shift running should not be able to give cash back, so that the cash that goes back is always counted in their drawer. It holds back a refund that pays cash out of a drawer (a cash payment, or a gift card paid out in cash); card, transfer, points and gift-card-back refunds are not held back. It starts unticked. Every change of it is on the activity log, under **Settings**.',
        '**Till difference that needs a supervisor:** a closed shift that is off by more than this waits for a supervisor to review it.',
        '**"Expiring soon" means within (days):** the warning time for stock that goes off, unless an item has its own.',
        '**Stock adjustments above a value need approval by someone else:** tick it and set the amount.',
        '**A second person must confirm more than:** the value above which goods booked without an order, and stock added by an adjustment, are not booked until somebody other than the person who made them confirms them. Empty means nobody is asked, which is how every company starts. Exactly the limit needs nobody, 0 holds every booking, and taking stock out is never held. **Take the limit away** and **Save** removes it. Every change is on the activity log. See **For the store keeper** and **For the manager**.',
        '**Show a quiet note on the customers\' menu** (in **Ordering from the table**): beside an item that is out of stock or running low, the menu a guest opens from the table\'s code says "Out of stock" or "Running low". It is information only: the item is never hidden and can still be ordered, and your staff decide when the order comes in. Off until you tick it, and every change is on the activity log.',
        '**Keep the words of a sent message for (days)** (in **Messages**): after this many days only the words of a message that was sent are removed; who it was for, when it went and what became of it stay. 0 keeps them for ever, otherwise 30 to 3650 days, and every company starts at 90. A message still waiting or one that failed keeps its words.',
        '**Do not allow screenshots or screen recordings** (in **Phones**): when it is ticked, the ZestPoint app on an Android phone shows a black picture in screenshots, in screen recordings and in the list of open apps. A phone learns of the switch when somebody signs in on it, and, on a phone that stays signed in, when it next renews its sign-in (about every quarter of an hour while the app is in use); a phone with no signal keeps what it last knew. It does not apply to the website. Off until you tick it.',
        '**Spending loyalty points, Gift cards, Layby, Ordering from the table:** set these only if you use them. A point is worth nothing until you give it a value.'
      ),
      tip('To try ZestPoint before you set up for real, press **Load demonstration data** at the bottom of Settings. It adds sample items, stock and a supplier, all named "Demo", and **Remove demonstration data** takes them out again in one click.')
    ]),
    section('fd-tax', '3b. Tax rates', [
      p('Open **Admin**, **Set-up**, **Tax Rates**. A **rate** is a name and a percentage, such as VAT 7.5% or Reduced 5%. Every company has two to begin with: **Exempt**, which charges nothing and can never be changed, and a **default rate**, made from the tax you had set up. Add the others you need.'),
      steps(
        'Press **Add a rate**, give it a name and a percentage from 0 to 100 (at most four decimals). The percentage starts now. A rate at 0% is yours to use where an item is zero-rated; it is not the same thing as Exempt.',
        'To change a percentage, press **Change percentage** and choose when it starts: now, or a date and time in your own time zone. The old percentage stays in the history with the date it ended, and a change set for a later date can be cancelled until it starts. **Next change** in the list shows what is coming.',
        'Press **History** on a rate to see every percentage it has had. There you can also give a branch **its own percentage** for the rate (another state, say) and, later, make it **follow the company again**. You see the branches you work at.',
        'Press **Edit** to rename a rate or switch it off. A switched-off rate is not offered for new items, and the items that hold it keep it. A rate that no item, bill or refund uses can be **removed**; any other is only switched off.',
        'If your accountant keeps the tax of a rate in an account of its own, choose it under **Ledger account for this rate\'s tax** when you add the rate or edit it. The list offers your active liability accounts, and **Tax collected**, the usual one, is where a rate keeps its tax if you choose nothing. A rate with an account of its own says so under its name. You need the right to see the ledger\'s accounts to choose one; without it the rate keeps the account it has.'
      ),
      careful('ZestPoint refuses a name that is the same as another rate\'s or looks the same (capitals, a plural, a slipped letter); names with different numbers in them, such as Reduced 5 and Reduced 6, are different. **Exempt** cannot be renamed or changed, and the **default rate** cannot be switched off or removed until you choose another default in **Settings**.'),
      p('Each item takes one rate on its stock card (**Tax rate**) and says whether its price already includes the tax (**Prices include tax**). The same two choices are the columns **Tax rate** and **Prices include tax** of a file of items, and properties of **Bulk Changes**. On a purchase order, each line\'s tax percentage can be picked from these rates; the percentage on the line is still typed and kept as before. The old tick for tax exempt is gone: the Exempt rate takes its place, and every item that had the tick has it.'),
      p('What the rates do, from the moment you set them:'),
      list(
        '**Each item is taxed at its own rate.** An item with no rate of its own follows the default rate. One bill can hold items at several rates, some with the tax in the price and some with it added on top.',
        '**A changed percentage starts when you said.** Items added to a bill from then on are taxed at the new percentage. An item already on a bill keeps the percentage it was added at, and so does every bill already paid. A sale made on a till that had no connection is taxed at the percentage in force when the till made it, if it reached ZestPoint within three days (72 hours) and the till\'s clock was right; otherwise at the percentage in force when it arrived.',
        '**A branch\'s own percentage** is charged on the items added at that branch from the day it starts. The other branches go on charging the company\'s percentage.',
        '**Prices include tax, or tax is added.** When an item\'s price includes its tax, the tax is taken out of the price to show and to report it. When it does not, the tax is added on top, and the customer pays the price plus the tax.',
        '**The bill\'s total can be rounded** for each branch (see **Branches**, below), whatever the way of paying. The difference shows as a **Rounding** line on the bill and the receipt. The tax itself is always worked out to the cent, and a tip is added after the rounding and never rounded.',
        '**The receipt shows a tax table:** for each rate its net (before tax), its tax and its gross, then the totals. A receipt printed before rates existed shows its one tax line, and a company whose rates are all 0% with nothing exempt prints no tax table.',
        '**A refund gives back its share of the tax,** rate by rate, in the proportions of the bill.',
        '**The books follow.** The **Sales Tax Report** (**Sell**, **Reports**) adds the tax up by rate for any period. The ledger credits the tax of a rate to **Tax collected**, or to the account you gave the rate, and keeps what rounding bills added or took off in its own account, **Bill rounding**. See **For the accountant**.'
      ),
      notYet('There is no tax exemption for one customer, no tax on a tip, and no fiscal printer or electronic invoice. ZestPoint records the tax you pay on purchases but does not work out what you may reclaim. The rounding is of the whole bill\'s total whatever the way of paying: there is no rounding of cash only.'),
      shot('tax-rates', 'Tax Rates: each rate with its percentage now, its next change and the branches that charge their own.', 'The Tax Rates screen listing the default rate, Exempt, a zero rate and a reduced rate whose percentage will change on a date, with the history of one rate open and a branch that has its own percentage.')
    ]),
    section('fd-branches', '4. Branches', [
      p('A branch is a place you trade from: a bar, a restaurant, a shop. Open **Admin**, **Set-up**, **Branches**, press **Add branch**, and give it a name, a code and an address. Staff are given the branches they work at, and what they see follows. Registration made your first one for you, called **Main branch**, at the main location you typed. If you have only one branch, you only need to rename it if you wish.'),
      p('**A new branch is not visible to your staff until you give it to them.** The moment you save a new branch, everyone who worked at "every branch" (except you, the owner, and the person who made the branch) is switched to the branches they had, so they do not see the new one. A window then asks **Who works at** the new branch: you can **add people who already work for you**, or **create a new person for this branch**, as many times as you like, and press **Done**. You can skip it and come back later with the **Staff of this branch** button on the branch\'s row.'),
      p('Each branch also has a **Rounding** rule, in the same window as its name. It says whether tax is worked out once for each rate on the whole bill or on each line, how tax is rounded (to the nearest with half up, to the nearest with half going to the even one, always down or always up), and whether the bill\'s total is rounded to the nearest 0.05, 0.10, 0.50 or 1.00, and how. The window shows what the rule you chose does to an example. Most branches keep the standard rule, which does not round the total. You can change a branch\'s rounding only if you work at that branch.'),
      p('The rule is used by every bill opened at the branch from the moment you save it. A bill that is already open keeps the rule it was opened with, so changing the rule never changes a bill in front of a customer. A branch\'s own percentages (on **Tax Rates**, **History**) are charged on items added at that branch from the day they start.'),
      careful('Paying suppliers and setting up printers need a person who works at **every branch**. If an accountant or a regional manager should keep seeing every branch, tick them in the first step of that window, or give them "All branches" later on the Staff screen.'),
      shot('branches', 'Branches and outlets.', 'The Branches and outlets screen listing the demonstration company\'s branches, each with a code and an address, and an Add branch button.')
    ]),
    section('fd-stations', '5. Stations and printers', [
      p('A **station** is a place that makes what you sell: the bar, the kitchen, a grill. When someone presses **Send**, each station gets its own ticket with only its items. Open **Admin**, **Set-up**, **Preparation Stations**.'),
      list(
        'If you said yes to the bar man method, or ticked **Send orders to preparation stations** in Settings, a first station exists already: a **Bar** for a business with a bar, otherwise a **Kitchen**.',
        'Press **Add a station**, name it, and choose how it behaves: whether a bill must wait for it before it can be paid (a bar usually does, a kitchen usually does not), and whether stock leaves when the order is sent or when the station marks it ready.',
        'Choose **Shown on**: the screen that works the station\'s tickets, **Bar Orders** or the **Kitchen Display**. A bar usually goes on Bar Orders and a kitchen on the Kitchen Display. ZestPoint starts a new station on Bar Orders if it holds payment or takes stock when ready, otherwise on the Kitchen Display, and you can change it. A station\'s tickets show on that one screen only. If your plan has no Kitchen Display, or the Kitchen Display is not open to your company right now (ZestPoint can switch a screen off for a company), every station\'s tickets show on Bar Orders whatever you choose, and the list says so beside the station; your choice is kept for when it is open again.',
        'Set the minutes after which a ticket turns amber and then red on the kitchen display.',
        'Set the **Untaken notice**: the minutes an order sent to the station may wait with nobody taking it before the people at that branch who may approve voids are sent a notice, once for each order (0 turns it off; every station starts at 10, and the most is 240).',
        'One station is the **default**. It takes whatever has no station of its own.'
      ),
      p('A station is never deleted, only switched off. A station with open tickets cannot be switched off.'),
      shot('stations', 'Preparation stations: the Bar and the Kitchen, the screen each is shown on, and how each behaves.', 'The Preparation stations screen listing a Bar and a Kitchen, each with the screen it is shown on, whether the bill waits for it and when stock leaves, and an Add a station button.'),
      p('Then add your **printers**. Open **Admin**, **Set-up**, **Printers** and press **Add a printer**. Say how a phone reaches it: on your shop network (its address), by Bluetooth (each phone pairs it by hand), or a handheld\'s own printer. Then say what it prints: receipts, refund slips and gift card slips, shift reports, labels, or kitchen and bar tickets. A kitchen and bar printer also needs the stations whose tickets it prints. Add each printer once for the whole company, or for one branch.'),
      notYet('The server never talks to a printer. A phone does the printing, so a network printer must be reachable from inside your shop. Printing to a real printer has not been tried yet. See **The phone app**.'),
      shot('printers', 'Printers, set up once and shared by every phone.', 'The Printers screen listing a receipt printer and a kitchen printer, with how each is reached, the paper, and what each prints, and an Add a printer button.')
    ]),
    section('fd-tables', '6. Tables', [
      p('Open **Admin**, **Set-up**, **Tables**. List the tables of each branch once. When someone opens a table bill, the till offers the list and shows which tables already have a bill running.'),
      steps(
        'Press **Add a table** for one, with its name or number, area and seats.',
        'Or press **Add several** to make Table 1 to Table 20 in one go: choose the word before the number and the first and last number.',
        'Press **QR code** on a table, then **Print the sticker**, and stick it on the table. Guests who scan it see your menu and can order, call a waiter or ask for the bill. (This needs the table-ordering part of your plan.)'
      ),
      careful('A table is never deleted, so old bills keep their table. One with a bill still open cannot be switched off. If a sticker is copied or photographed, press **Make a new code**: the old sticker stops working.'),
      shot('tables', 'Tables: the list for a branch, with a QR code for each.', 'The Tables screen listing tables named Table 1 to Table 8 with their areas and seats, with buttons to add one, add several and print all QR codes.')
    ]),
    section('fd-groups', '7. Stock groups', [
      p('Open **Stock**, **Stock Groups**. A group is a heading your items sit under, such as Starters, Mains, Spirits, Beer or Cleaning. Press **New group**, give it a name, and choose **Prepared at**: the station that makes what is in the group. Leave it blank and the group goes where its **parent group** goes, as the blank choice says in brackets ("As the parent group says (Kitchen)"); with no parent station it goes to the default station.'),
      p('A group can also name the ledger accounts its sales and stock post to. Leave them empty and ZestPoint uses the company\'s standard accounts.'),
      p('You do not have to come here first: a group can be made while you add an item, from the stock card (see **Items** below). ZestPoint refuses a group name that is the same as, or looks the same as, one you already have (Soft Drink next to Soft Drinks), here and in that window. Only the company\'s **owner** is asked **Create it anyway?** for a name that merely looks like another group\'s, and may say yes; the same name is never made twice, by anyone.'),
      shot('stock-groups', 'Stock groups, each with the station that prepares it.', 'The Stock Group Maintenance screen listing the groups Food, Drinks and Ingredients, each with its station, and a New group button.')
    ]),
    section('fd-items', '8. Items', [
      p('Open **Stock**, **Items** and press **New stock item**. This opens the **stock card**: the one place for everything about an item. You need an item for what you sell and for what you cook with.'),
      list(
        '**Stock group.** A box you can type in: type part of a group\'s name to find it, or choose **No group**. If the group you want does not exist yet, press **Create a new stock group** under the box (or choose the last entry of the list). A window opens over the card: type the name, choose a **Parent group** and **Prepared at** if you want, and press **Create group**. The new group is chosen for the item at once, and you can pick another afterwards. Only people who may manage stock groups are offered this.',
        '**Name, group, unit and prices.** The retail price is what the till charges. Nobody can type a different price at the till. The card also has a special price with its dates, an item discount, its tax rate, loyalty points, the ledger accounts and the rules the till follows.',
        '**Tax rate and Prices include tax.** Choose one of your rates from **Tax Rates** (Exempt is in the list), or leave the box on the company default. Say yes under **Prices include tax** for an item whose price already has its tax in it, or leave it as the company says. A rate that was switched off still shows on an item that holds it, until you change it.',
        '**Stock used per sale and Favourite.** For an item you sell, the card says how much of the item one sale takes off the shelf: 1 for an item sold one at a time, and 0 for an item that is sold without counting stock, which the card then says in words ("Sold without counting stock: a sale does not lower what is held."). **Favourite** is a mark kept on the item. The box is on the card only while **Use favourite items** is ticked in **Settings**, and then the website\'s till lists the items marked Favourite first. Both belong to the item as it is sold, so they are for people who may manage products and are not offered for an ingredient or a package; anyone who may read the item is told when it is sold without counting stock.',
        '**Last cost per unit.** What you last paid for one unit. Only people who may see costs see this.',
        '**Prepared at.** Leave it as the stock group says (the box names that station in brackets), or pick a station for this one item.',
        '**For things that go off:** **Shelf life (days)** fills the expiry date when stock arrives, and **Warn before expiry (days)** says how early to warn.',
        '**Portions per batch:** for a cake baked once and sold by the slice (8), or baked whole for one customer (1). See **A day in the kitchen**.',
        '**A package** (a hamper) has no price of its own: it sells for the total of its contents, so its card shows that total in place of the retail price, special price and minimum price boxes.',
        '**Other tabs:** selling units (a case of 12), package content (a hamper), equivalent part numbers, the recipe and options and the picture. The **Activity** tab shows everything that ever happened to the item. These tabs need the item to exist, so on a new item each says **Save first**. Press one and the card saves the item for you and opens the tab. If the item cannot be saved yet, the card stays on **Details** and shows a red notice right under the tabs that lists what to fix.'
      ),
      careful('A group name that is the same as, or looks the same as, a group you already have (Soft Drink next to Soft Drinks, soft-drinks, Softdrinks) is not made. The window names the group that exists and offers to use that group instead. If that group has been switched off, a manager has to switch it on under **Stock**, **Stock Groups**, or you type a clearly different name. Beer and Beef count as different. The company\'s owner, and nobody else, is also asked **Create it anyway?** when the name only looks like another group\'s (not when it is the same name), in this window and on **Stock Groups**, for a new group and for a rename; if they say yes the group is made, and the Activity log says that they confirmed it and which group it looks like. When more than one group matches, the window names the one with the very same name first (even if it is switched off), then one that is switched on, then the first in the list.'),
      careful('Creating an item adds no stock. A new item starts with none. Stock comes in through receiving, an adjustment, a stock take or an opening quantity.'),
      tip('A long list is shown 200 items at a time: use **Previous page** and **Next page** under it, or search. On an item\'s card, **Previous** and **Next** walk the whole list, over the page edges too.'),
      tip('A box that asks you to choose a stock item (on Adjustments, Labels, Stock Take, a recipe, a purchase order line and others) finds it as you type: part of its name, its part number or its barcode. With nothing typed it lists only the first few, however many items you have.'),
      tip('Adding many items? Press **Add many from a file**, download the template, fill it in a spreadsheet and choose the file. It is checked first: every problem is listed by row, and nothing is added until the file is right. The file can carry an **Opening quantity** for each item, the name of a **Tax rate** (such as Exempt; empty means the default rate) and whether **Prices include tax** (yes or no; empty means as the company says). An older file with a **Tax exempt** column still works: yes means the Exempt rate.'),
      shot('items-list', 'Items: search, add, import and edit.', 'The Items screen listing demonstration items with their groups, prices and units, with a search box, a New stock item button and an Add many from a file button.'),
      shot('stock-card', 'The stock card, Details tab, with the shelf life and portions per batch for a cake.', 'The stock card of a chocolate cake, showing its name, group, prices, and the fields for shelf life, warning before expiry and portions per batch.')
    ]),
    section('fd-recipes', '9. Recipes', [
      p('A dish that is made from ingredients has a **recipe**: what one sale uses. With a recipe, selling the dish takes the ingredients off the shelf and the dish itself holds no stock. The stock lists mark it: **Recipe** takes the place of its quantity, with **Made from a recipe** under its name, and its stock card says that its stock is what its ingredients hold.'),
      steps(
        'Make the ingredients as items first (type **ingredient**, in grams, millilitres or each).',
        'Make the dish as an item with a retail price, and save it. The **Recipe and options** tab opens once the dish is saved: pressing it on a new dish saves the dish for you, or tells you what is missing.',
        'Open the dish\'s stock card and the **Recipe and options** tab. Press **Add ingredient**, choose the ingredient and type the quantity.',
        'Type the **usable percent** for each ingredient. It says how much of what you buy is usable once trimmed: 100 when all of it is, 85 for tomato. The quantity you type is the usable amount, so 850 g of usable tomato takes 1,000 g off the shelf.',
        'Press **Save recipe**. Saving makes a new version, and past sales keep what they used then.'
      ),
      p('The same tab holds **Options and add-ons**, the extras the till offers when the item is picked (a double shot, extra cheese), each with an extra price and the stock it uses.'),
      notYet('The cost of a dish does not include its options or add-ons. Recipes with automatic ingredient depletion also need to be part of your plan.'),
      shot('recipe-tab', 'A dish\'s recipe: ingredients, quantity and usable percent.', 'The Recipe and options tab of a dish, listing ingredients with a quantity and a usable percent for each, and an Add ingredient and Save recipe button.')
    ]),
    section('fd-bins', '10. Bins', [
      p('A **bin** is a place stock is kept: a shelf, a cage, a cellar, the kitchen\'s own fridge. Open **Stock**, **Bin Locations**, press the add button, and give the bin a code and a name.'),
      list(
        'Tick **High security** for a bin where goods need a second person\'s confirmation before they count as stock.',
        'Choose **A station\'s own stock place** to make a bin the kitchen\'s (or the bar\'s) own place at that branch. What the store issues to the station lands there, and its sales and batches take from it first. A station can have one active bin at each branch.'
      ),
      careful('**Store Issues** will not work for a station until the station has its own bin. ZestPoint tells you so and points to **Bin Locations**.'),
      shot('bins', 'Bin Locations: shelves and cellars, and what each holds.', 'The Bin Locations screen listing a main shelf, a cellar, a cage marked secure and the kitchen\'s own bin, each with the number of items it holds.')
    ]),
    section('fd-staff', '11. Staff and roles', [
      p('Open **Admin**, **Staff**. There are tabs for the **Staff**, their **Roles & permissions**, and an **Activity log** for those who may see it. A role is a named set of rights. ZestPoint starts you with ready-made roles, and you can change them, copy them and make your own.'),
      steps(
        'Open the **Roles & permissions** tab. Look at the ready-made roles and change any that do not fit. For a cook or a bar hand, a role that holds the right to **act as a bar man** shows a section **Stations this role works at**. Tick the station (Kitchen or Bar) and the people with that role are told only about that station\'s orders. A role with no station ticked works at every station.',
        'Press **Add staff**. Type their name, choose how they sign in, pick their role and the branches they work at. The form starts with the branch you are working at; **All branches** is a tick you make on purpose, because it also gives the person every branch you add later. Only someone who works at every branch can give every branch.',
        '**PIN set by me:** type a PIN of 4 to 12 digits, not a run or a repeat such as 1234 or 1111. ZestPoint makes their **staff code**, which looks like BHL-007, and shows it to you at once; it stays in the Staff list. Give them the code and the PIN.',
        '**Email invitation:** they get an e-mail with a link and a default PIN. Opening the link asks for that PIN once, then they choose their own. When you press the button ZestPoint tells you in a sentence whether the e-mail was sent, is waiting for another try, or could not be sent, and why. The sentence is green when the e-mail was sent, amber when it is waiting for another try or this server cannot send e-mail yet, and red when it could not be sent. If it cannot go out, **Messages** shows it with the reason, and **Resend invite** in the person\'s window sends it again. Someone who may open **Messages** also sees **See it on Messages** under the sentence, and **Try again** under a red one; a waiting e-mail on **Messages** says when it will be tried again.'
      ),
      p('Staff sign in with your **Venue address**, their **staff code** and their **PIN**, on the website or on the phone. The owner and administrators sign in with an e-mail and a password.'),
      tip('Add yourself a Cashier or Waiter test person first, so you can see the screens your staff will see.'),
      shot('staff-list', 'Staff: the people, their roles and their branches.', 'The Staff screen listing demonstration staff with their staff codes, roles, branches and status, with an Add staff button and tabs for Staff, Roles and permissions, and the Activity log.'),
      shot('roles', 'Roles: a role that works at the Kitchen only.', 'The Roles and permissions tab with the Line cook role open, showing its rights and the section Stations this role works at with the Kitchen ticked.')
    ]),
    section('fd-suppliers', '12. Suppliers', [
      p('Open **Purchasing**, **Suppliers**, or press **New supplier** from inside a purchase order. A supplier has a name, an e-mail and phone, a representative, a tax number and a **credit limit**. The credit limit is a warning: posting an order over it asks for a reason.')
    ]),
    section('fd-opening-stock', '13. Opening stock', [
      p('Your shelves already hold stock. ZestPoint needs to be told, once, so that its figures start right. There are four ways, and any of them is recorded.'),
      table(['Way', 'Best when', 'Where'], [
        ['**An opening quantity in the items file**', 'You are adding many items at once', '**Stock**, **Items**, **Add many from a file**: fill the **Opening quantity** and **Cost** columns and say which branch the stock is at'],
        ['**Goods without an order**', 'You want the stock valued at what you paid', '**Purchasing**, **Purchase Orders**, then **Goods without an order** (goods with no earlier order); receive it as usual. If you set a second-person limit, goods worth more than it wait for somebody else to confirm them on **Goods Receiving**'],
        ['**A stock take**', 'You will count it all anyway', '**Stock**, **Reports**, **Stock Take Report**: **New stock take**, count, **Submit for review**, **Approve**, **Reconcile**'],
        ['**An adjustment**', 'A few items', '**Stock**, **Adjustments**: choose the item, **Add**, and a reason. Adding stock worth more than the second-person limit waits for somebody else to confirm it']
      ]),
      careful('Every one of these is recorded with who did it and why. Stock in ZestPoint changes only through a delivery, a sale, a batch, a waste, an adjustment, a transfer or a stock take.')
    ]),
    section('fd-try-it', '14. Try it before the doors open', [
      steps(
        'Sign in as a cashier and open **Sell**, **Point of Sale**. A box called **Start your shift** stands where the till would be: type the cash in the drawer, tick that you counted it and press **Start shift**. ZestPoint gives you a till number and the till opens.',
        'On the till press **New**, choose a table, add a dish and a drink, and press **Send**.',
        'On **Sell**, **Kitchen Display** (or **Bar Orders**), take the ticket and mark it ready. The waiter is told.',
        'Take payment. Check the receipt.',
        'Look at **Stock**, **Reports**, **Stock Quantities Report**: the stock of what you sold has gone down.',
        'End the shift: count the drawer. The difference is shown.'
      ),
      tip('If something does not work, read **When something looks wrong**. Almost every refusal in ZestPoint says plainly what to do next.')
    ]),
    section('fd-later', 'When you are up and running', [
      p('These are worth setting up once you are trading:'),
      list(
        '**Daily Summary Set-up** (**Admin**, **Set-up**): who is sent yesterday\'s figures each morning, and at what time. A switch, **Send it one hour after the last shift closes**, sends them earlier than that time on a day when every shift has closed; the time you set stays the latest, and a day with no shift, or with one still open, goes at that time.',
        '**Prices and Menus** (**Head Office**, **Set-up**): a price for each branch, price lists and changes planned for a date.',
        '**Messages** (**Admin**, **Set-up**): see what ZestPoint sent your people, and send yourself a test.',
        '**Loss prevention** (**Head Office**, **Reports**): the rules that find unusual voids, discounts and cash differences.',
        '**Opening balances** (**Finance**, **Entries**): whoever keeps your books types what the books held on the day you started, such as cash, bank and loans, so the **Balance Sheet** is complete. After that, **Period Lock** (**Finance**, **Set-up**) closes a month once its figures are agreed.'
      )
    ])
  ]
};
