import { Chapter, careful, list, notYet, p, section, steps, table, tip } from '../manual.types';

/** The phone app, in words (no pictures: the screenshots are of the website only). Facts: ZestPointMobile/architecture.md and README.md. */
export const PHONE: Chapter = {
  id: 'phone',
  title: 'The phone app',
  summary: 'Signing in, what is on each tab, selling without a signal, printing, notifications and the Station tab.',
  roles: 'all',
  sections: [
    section('phone-what', 'What the phone app is', [
      p('The ZestPoint phone app is for waiters, tills, stock and owners. It talks to the same ZestPoint as the website, with the same rights: what you may do on the website you may do on the phone, and what you may not, you may not. The server stays the only judge of prices, totals, rights and which company you are in.'),
      notYet('The app is built for Android and iPhone from one project, but so far only **Android** has been prepared. The iPhone needs a developer account and a computer that ZestPoint\'s makers do not have set up yet, so there is no iPhone app and no iPhone notifications. The app has been tested by computer and on an emulator, and **has not yet been tried on a real phone with a real printer** (see **What ZestPoint does not do yet**).')
    ]),
    section('phone-signin', 'Signing in', [
      steps(
        'Type your **Venue address**: the first part of your ZestPoint address.',
        'Choose **Staff PIN** and type your **Staff code** (it looks like BHL-007) and your **PIN**. Or choose **Owner / admin** and type your **E-mail** and **Password**.',
        'The first time on a phone, a box says **What is recorded when you sign in**. Read it and tick **I understand**.',
        'Press **Sign in**.'
      ),
      list(
        'There is no box to name the phone. ZestPoint names it from your name and the phone\'s make and model, for example "Wale Waiter\'s Google Pixel 8". The owner sees this name on **Staff** when deciding which phone to sign out.',
        'The first sign-in on a phone needs a signal, because ZestPoint has to check your code and PIN.',
        'A phone stays signed in for **30 days since it was last used**. Using it starts the 30 days again, but not for ever: a phone\'s sign-in ends **90 days after the day it began**, however often the phone is used, and a renewal does not move that day. Then you sign in again.',
        'After **two minutes untouched** the app locks. The app also locks when you come back to it after being away for two minutes or more. You type your PIN (or password) again and carry on. Locking does not sign you out. If someone else types their own details, they are signed in and you are signed out.',
        'If someone else signs in on the phone, they do not see the bills the last person had saved on it. What the last person had not yet sent stays on the phone and is sent when that person signs in again.',
        'Signing out, or the owner signing your phone out, ends it at once.'
      ),
      careful('What is recorded when you sign in: the phone\'s make and model, its Android version, the app\'s version, its time zone, how far its clock is from the server\'s, and how it is connected. Never a serial number, your phone number, your contacts or where you are. The owner, managers and supervisors can see this in the activity log.')
    ]),
    section('phone-tabs', 'The bottom bar', [
      p('The bar at the bottom has **Home** first, **More** last, and between them up to three of the parts your role may use, so it never has more than five tabs. The parts come in this order: Waiter, Till, Station, Stock, Owner. A waiter has three tabs. A person who may use more than three parts, such as the owner, has the first three in the bar and finds the rest on **More**, under **More of ZestPoint**, one tap away. **Home** has a card for every part you may use.'),
      table(['Tab', 'For', 'Needs'], [
        ['**Home**', 'The company\'s mark, who you are, the notifications bell, the branch, and a card for each part you may use', 'Anyone'],
        ['**Waiter**', 'The floor, bills, the menu, and guests\' requests', 'The right to open the POS or create orders'],
        ['**Till**', 'Your shift, taking payment, receipts, customers, refunds, printing and labels', 'The right to take payment'],
        ['**Station**', 'A station\'s tickets: take, mark ready, say what cannot be made', 'The right to work station orders'],
        ['**Stock**', 'Look up an item, adjust stock, count a stock take, receive a delivery', 'A stock right, and stock in your plan'],
        ['**Owner**', 'The daily summary, branches side by side, loss-prevention alerts, what waits for approval', 'The matching right, and the module in your plan'],
        ['**More**', 'The parts that do not fit in the bar, your notifications, what is waiting to be sent, locking the phone and signing out', 'Anyone']
      ]),
      p('If your role has more than three parts, the last ones in the order above (usually Stock and Owner) are on **More**, not in the bar. In this chapter, "the Stock tab" or "the Owner tab" means the part of the app with that name, wherever you open it from.'),
      p('A bill, a payment, a receipt or a stock take takes the whole screen with a back arrow, so nobody is one tap from walking out of something half done.'),
      p('The app uses your company\'s colours and logo, in light or dark as your phone\'s own setting says. The coloured buttons and the logo mark keep your company\'s exact colour. Where the colour draws words (for example text buttons and tabs), or a line or a mark you need to see (the line round a box while you type in it, the line under the lit tab, a switch that is on, a ticked box, the ring while something loads, the dots that show how many digits of a PIN you have typed, and the cursor in a box), the app uses a deeper tone of the same colour on a light page and a lighter tone on a dark page, when your exact colour would be too faint to see there.')
    ]),
    section('phone-waiter', 'Waiter: floor, bill and menu', [
      list(
        '**The floor** shows what needs you now (a ticket ready to collect, or something a station cannot make, with its reason), your bills, and the branch\'s tables grouped by area with how many bills each has. It updates by itself, and a small bolt in the title shows it is live. If the connection drops it looks again every few seconds and says so.',
        '**Tapping a free table** opens a bill there. One bill opens it; several ask which.',
        '**The bill** shows each line with where it is: Not sent yet, Sent, Being made, Ready to collect, Collected, Cannot be made. You can **Add items**, **Send**, **Hand over** to a colleague, **Ask for payment**, **Split** the bill, **Merge or move** it, **Void whole bill** (a supervisor types their PIN) and, once sent, **Print ticket**.',
        '**The menu** has search, categories and a sheet for how it is sold, how many, the options, a seat, a note, and the serial number for an item sold as one numbered unit.',
        '**Guests\' requests** show what guests sent from a table\'s code. **Accept** puts the items on the table\'s bill as lines you then send. **Decline** needs a reason the guest sees.'
      ),
      p('When you add an item you can type a **Seat** (1 to 200). It shows on the bill, on the Bar and Kitchen screens and on the printed ticket.'),
      p('An item sold by the case asks **How is it sold?** (**Single**, or **Case of 12** with its price), and the bill names the line, for example **Whisky (Case of 12)**. A package shows what it contains. The **How many** box takes a number such as 0.5, except for an item that is sold in whole units only.'),
      p('On an open bill, **Merge or move** offers **Merge a bill in**, which moves everything from another open bill of the branch onto this one and closes the other (a bill that already has a payment cannot be merged in, and the phone shows the reason), and **Move to another table**, which moves the bill to another table of the branch. Both need a signal and are for people who may split bills.'),
      p('After you press **Send**, the bill says which station got what, for example "Sent to the Kitchen (2 items) and the Bar (1 item)." After a bill is paid in full, going back skips the old open bill and takes you to where you were.'),
      p('If someone else has changed a bill while you are looking at it, your change to a line\'s number is refused with "This bill was changed by someone else. Reload and try again." and the phone shows the bill as it is now: make your change again.')
    ]),
    section('phone-shift', 'Your shift on the phone', [
      list(
        'Both the **Waiter** tab and the **Till** tab are held until you start a shift. The rest of the phone opens without one.',
        'The reminder to end your shift after six hours is a floating box shown on any phone screen.',
        'While the reminder box is open the Back button does nothing; press **Still working** or **End my shift now**. Your answer is recorded on the server when there is a signal. Without one (or while earlier changes of the shift are still waiting to be sent) the answer is kept on the phone and sent, with the time you gave it, when the signal is back, and the phone says "Your answer is saved on this phone. It goes to the server, with the time you gave it, when the signal is back." The older words, "Your answer could not be recorded on the server. The reminder will come again in an hour.", now appear only when ZestPoint looked at the answer and refused it. Either way the reminder comes again in an hour.',
        'If your company has no shifts (the **Start / End of Day** screen is not open to it, or the Point of Sale module is read-only or locked), the **Waiter** and **Till** tabs open without the **Start your shift** box, and the **Till** has no shift card.',
        'A waiter who has no **Till** tab finds a **Your shift** card on the waiter\'s floor, with an **End my shift** button.'
      )
    ]),
    section('phone-till', 'Till: shift, payment and receipt', [
      list(
        '**Shift.** Start with a counted float, record cash in and cash out with a reason, and end the shift by counting the drawer. A shift started with no signal says "Shift (no till number yet)" until ZestPoint gives it one.',
        '**A cash out above the limit.** If your company has set a limit for cash out and you take out more than it, a box asks a supervisor to type their staff code and PIN (or an administrator their e-mail and password) for that one cash out, and it is recorded with their name. Someone who holds the right to approve voids is never asked, cash put in is never asked about, and a company with no limit is never asked. The phone sends the cash out and the box opens when ZestPoint asks. With no signal (or while earlier changes of the shift are still waiting to be sent) nobody\'s details can be checked: the cash out is kept on the phone, no PIN is asked for or kept, and, when the phone has read your company\'s limit, it says "Saved on this phone. It is above the limit for a cash out and nobody approved it. It is sent when the signal is back, and a manager will be told that nobody approved it." When it reaches ZestPoint it is recorded as a cash out that nobody approved, and the managers are told.',
        '**Taking payment.** Cash, card (recorded, not charged), transfer, loyalty points and gift cards, one way or split into parts. Cash gives the change. On the pay screen the way of paying (the **Discount** button, if you may give discounts, then the tip, how it is paid, the amount and the cash handed over) is at the top under **Still to pay**. The customer, the items and the totals are below it, and **Take payment** stays at the bottom.',
        '**Splitting the bill evenly.** On the pay screen, **Split evenly** lets you choose how many people share what is left. The phone shows each share (the server works them out; the first shares carry the odd cents). Pick a share to put its amount in the payment box, take it, then do the next. It needs a signal.',
        '**A supervisor\'s PIN.** Where a supervisor is needed (a void, a refund, allowing payment early, a customer\'s points when they have no code, a discount above the company\'s limit that you may not approve yourself, and a cash out above the company\'s limit), a sheet asks for their staff code and PIN. A person who may approve voids is never asked. For a discount on the whole bill the sheet opens before anything is sent, when the phone can tell it is over the limit; for a discount on one item the phone sends it and the sheet opens, in ZestPoint\'s own words, when ZestPoint asks. With no signal no discount is given at all, because a discount is never kept for later; when a supervisor had typed their details the phone says "This discount is above the limit, and a supervisor\'s details can only be checked with a connection. Wait until the signal is back, or give a smaller discount."',
        '**Customers.** Put a customer on a bill, spend their points, hand the phone to the customer to type their own four-digit code, or sell and scan gift cards. A gift card\'s code is shown once. The list of customers shows 25 at a time: press **Show more** for the next 25, or type a name, a phone number or a customer number.',
        '**Receipts.** Print, or share by WhatsApp, e-mail, SMS, the phone\'s share options or a QR code. Every press on Print records a reprint on the server first, so a copy says "Reprint 2". The receipt, on screen and on paper, shows the tax by rate (the net, the tax and the gross of each rate, then the totals) and a **Rounding** line when the branch rounds the bill\'s total; a receipt issued before rates shows its one tax line. The bill and the pay screen show **Rounding** too, and say how much of the tax is already in the prices when a bill mixes prices that include tax with prices that do not. Without a signal the phone works the tax out itself from the rates and the branch\'s rounding rule it last read, and ZestPoint\'s own figures replace its when the bill is sent.',
        '**Sales and refunds.** Your own paid bills, newest first, a page at a time.',
        '**Gift cards.** For a manager, the Till tab has **Gift cards**, which lists every card sold. It has filters (**Can be used**, **Expired**, **Used up**, **Cancelled**, **All**) and a tile, **Totals and filters**, that opens to **Sold**, **Spent**, **Owed to holders** and **Expired, not spent**, a branch choice (when you have more than one branch) and **Sold from** and **Sold up to** dates. The days are counted as UTC days, the same everywhere. **What it was used for** on a card shows who sold it, where, and every spend, refund and cancellation. A manager issues a lost card again from here.'
      ),
      tip('Receipts and slips print with plain letters only: a letter with an accent loses its accent and the Naira sign prints as N. This is so that every printer, whatever its code page, prints readable text.')
    ]),
    section('phone-offline', 'Working without a signal', [
      p('ZestPoint is built so that a sale is never lost because the network is down. The phone tries the server every time. Only when that really fails does it use what it kept.'),
      table(['Works without a signal', 'Needs a signal, and says so'], [
        ['Opening a bill', 'Card and transfer payments, except where your company\'s payment provider only records them (see below)'],
        ['Adding items from the menu the phone last saw', 'Loyalty points and gift cards'],
        ['Changing or removing items **not yet sent**', 'Discounts'],
        ['Sending (it is saved on the phone)', 'Splitting a bill'],
        ['A tip', 'Customers, handing a bill over, asking a cashier'],
        ['Taking **cash**, a part or the rest, with the change', 'Voids and refunds (a supervisor\'s PIN is checked by the server)'],
        ['The shift: start, cash in and out, end', 'Receipts and the list of paid bills'],
        ['Counting a stock take (once it has been opened with a signal)', 'Anything that reads what other people did']
      ]),
      steps(
        'A strip appears above every screen: "No signal. You can keep selling: cash is saved on this phone, 3 changes wait to be sent."',
        'A bill opened offline is called **New bill** until ZestPoint numbers it. A cash payment says "Cash taken and saved on this phone" and offers no receipt until the bill has reached the server.',
        'When the signal returns, the changes are sent in the order they were made. The strip says "Sending 3 changes..." and then goes away.',
        'If ZestPoint cannot accept a change, the strip says "1 change was not accepted by the server. Tap to read why." Open **Waiting to be sent** and read the reason. When you have read it, and put it right on the bill if it needs that, press **Discard**: the bill goes back to what the server has.'
      ),
      p('**A card or transfer with no signal.** ZestPoint\'s usual payment provider only records a card or a transfer: it does not charge it, and the cashier confirms it on the card machine or in the bank. At a company with that provider, once the phone has read the company\'s settings, a card or transfer can be typed in with no signal. The pay screen says "No signal. This is saved on this phone as "Recorded offline, not checked with the terminal", and sent when the signal is back." The slip or transfer reference you type is kept and sent with it (the box takes up to 60 characters; the phone and ZestPoint accept up to 120). Nothing goes into the drawer. The payment line on the pay screen says "Recorded offline, not checked with the terminal". It is sent once, when the signal is back, and **Payments History** lists it: choose **Card or transfer typed in offline (not checked with the terminal)** under **Only**. Loyalty points and gift cards still need a signal. If the company changed its payment provider in the meantime, ZestPoint refuses the payment and it is listed under **Waiting to be sent** as not accepted. A phone that has never read the company\'s settings (a first sign-in with no signal) cannot tell, and refuses card and transfer as before.'),
      notYet('A card or transfer typed in with no signal is not checked with the terminal or the bank: ZestPoint only records that the cashier confirmed it. The words "Recorded offline, not checked with the terminal" are on the phone\'s own copy of the bill. A receipt is made from ZestPoint\'s copy once the payment has been sent, and that copy does not carry the words yet, so a receipt, on the screen or on paper, does not say it. **Payments History** is where to tell such a payment from any other.'),
      p('**When the server will not take what the phone is holding.** If the server will not take what your phone is holding (for example your company\'s plan has ended, or your right to sell was taken away), the strip at the top says so in the server\'s own words, for example "1 change waits to be sent. The server would not take the last send:" and then the server\'s sentence, and **Waiting to be sent** shows the same words in a box. Nothing is lost: the changes stay on the phone and it keeps trying, and when the reason is gone they are sent. There is no button to throw these changes away; that is on purpose, so a sale cannot be thrown away by a mistaken tap.'),
      p('**A change the server refused**, such as a payment or an item added to a bill, can be thrown away from **Waiting to be sent**. The screen says what each one was, on which bill, and why the server refused it. **Discard** asks first, and so does **Discard all**. Everything you throw away stays listed under **Discarded** on that screen, with the reason and the times, and only you see it. The phone also tells the server what you threw away, one entry for each change, so that the owner\'s Activity log shows it: on **Admin**, **Staff**, **Activity log**, choose **Changes discarded on a phone** under **Kind of activity** to see only these. Without a signal the entry under **Discarded** says "The server has not been told about this yet. The phone sends it when it can.", and the phone sends it when the signal is back; it keeps it until the server has taken it. Changes that are still waiting to be sent are never touched.'),
      p('**A stock take counted without a signal** can be refused too: if someone else had already sent or cancelled it, the server does not take your counts, but they are not lost. On **Waiting to be sent** each refused count shows the item and the figure you counted. Press **Dismiss** (it asks first): the stock take goes back to what the server has, and your counts are kept, for you only, under **Stock takes**, in **Counts not accepted**, until you delete them. There, **Put on another stock take** (for a person who may count stock) puts each count on the stock take you choose when that item is on it; an item that is not on it stays in your list and the phone says so. **Delete** asks first, and leaves a note under **Discarded**; the server is told about a **Delete** in the same way as about a discarded change (one entry in the owner\'s Activity log). **Dismiss** is not told to the server, because your counts stay in your list.'),
      p('**One change sent twice.** Sometimes ZestPoint answers that a change "is already being processed", because another copy of the very same change is being run at that moment, or a call that died left its claim, which ZestPoint believes for five minutes. Nothing was decided about it, so the phone leaves it waiting and sends it again at its next look. It is never thrown away and never listed as not accepted, so there is nothing for you to do.'),
      careful('**Nothing reaches the kitchen or the bar until the phone has a signal.** An item sent offline says "Saved, waiting for the signal", never "Sent". Tell the kitchen another way.'),
      p('A phone that was signed in while it had a signal opens **locked** when it has none. Type your PIN to unlock. Five wrong PINs in a row make it forget the PIN, and you need a signal to sign in again. The offline database on the phone is encrypted.')
    ]),
    section('phone-print', 'Printing', [
      p('Printers are set up **on the website**, once for the company, under **Admin**, **Set-up**, **Printers**. Every phone at the branch then finds them. The phone does the printing: the server never connects to a printer.'),
      table(['How the printer is reached', 'What to do'], [
        ['**On the shop network**', 'Nothing on the phone, as long as the phone is on the same network. The phone connects to the printer\'s address, on port 9100 unless another is set, and gives up after six seconds.'],
        ['**By Bluetooth**', 'Pair the printer in the phone\'s own Bluetooth settings, **once per phone**. The app finds it by the name the admin gave it. Android asks to allow **Nearby devices** the first time.'],
        ['**A handheld\'s own printer**', 'For example a Sunmi handheld. It prints on itself.']
      ]),
      list(
        'It prints the customer\'s **receipt**, a **refund slip**, a **gift card slip**, the **shift summary**, **price and barcode labels** and **table QR stickers**, and a bill\'s **kitchen and bar tickets**.',
        'The phone uses the **first printer, in the order set on the website, that is for what it is printing**. Kitchen and bar tickets go to the printer that lists that ticket\'s station.',
        '**Test print** on the printers page of the Till tab prints a test page, to check the paper and the connection. Printers are added and changed on the website, not on the phone.',
        'Labels need the right to print labels. Table stickers need the right to set up tables, because a sticker lets anyone order at that table.',
        '**Preview** on the Labels screen shows each label to scale on your label printer before you print: where the name, price and barcode go. The bars of a barcode and the squares of a QR code are drawn roughly. A label too small for its QR code says so. Nothing is sent to the printer.'
      ),
      notYet('Nothing has been printed on a real printer yet. Kitchen and bar tickets print only when a waiter presses **Print ticket** on a bill, one at a time, newest first, or all at once with **Print all tickets**, and what is printed is not recorded. The width of the large letters on a 58 mm roll has not been seen.')
    ]),
    section('phone-notify', 'Notifications', [
      p('A notification arrives when something needs you: an order is ready, a bill is ready to pay, a guest is asking, something waits for your approval, the daily summary is ready, an alert, or a new order for your station. See **How it all connects** for who is told what.'),
      list(
        'On a locked screen a notification shows **what and where**, never a name or an amount.',
        'Tapping it opens the screen it is about. If the app is locked, it waits for your PIN and then opens it.',
        'While the app is open, a notification shows as a bar of its own at the bottom of the screen, under the screen\'s buttons, so it never covers them. It has the words, **Open** when the notification is about a screen, and a cross (**Close**). **Open** and **Close** are as big as every other button. The bar goes when you press **Close**, swipe it sideways, press **Open**, or after eight seconds. If TalkBack or switch access is on, it stays until you close it, and TalkBack reads it out when it appears. Notifications that arrive close together are shown one after another. The short messages a screen gives after you have done something (for example "Link copied.", "Marked as reviewed.", "Sent to you." and "Approved.") use the same bar, without **Open**: a newer message takes the place of the one on show, and a notification that is on show is not cut off by one. A short message goes after four seconds (two for "Link copied.", eight for the messages about ending your shift), and with TalkBack or switch access on it stays until you close it. The phone plays its own alert sound as each one arrives, except for the daily summary.',
        'Press the **bell** on Home to open **Notifications**. It has a switch for each kind your role could ever be sent (a manager who may manage staff also has **Sign-ins on new phones**), kept on the server so it follows you to a new phone, and **Quiet hours** (a start and an end): notifications wait until the window ends, and alerts always come through. In Android\'s own settings you can choose the sound of each kind, or silence it.',
        'A manager sees **Send a test to this phone** to check it works.',
        'Several notifications with the same words replace each other in the tray, so three asks from one table are one entry.'
      ),
      table(['If the Notifications screen says', 'It means'], [
        ['Notifications are not switched on yet, so none are sent to this phone. Nothing is wrong with your phone or its settings.', 'ZestPoint has not been given its key to send notifications. A manager can see the reason on the website, under **Messages**.'],
        ['Notifications are turned off for ZestPoint in this phone\'s settings', 'You said no when asked. Turn them on in the phone\'s settings.'],
        ['Google did not give this phone its notification address. Check that the phone has a signal and that Google Play services is up to date.', 'The phone needs Google Play services 26.12 or newer. Update it in the Play Store, then open this screen again.']
      ]),
      notYet('Notifications are for Android only so far. A phone that was **force-stopped** gets none until the app is opened again. Real notifications have been seen on an emulator but not yet on a real phone.')
    ]),
    section('phone-station', 'The Station tab', [
      p('For a cook or a bar hand. The tab\'s title is the station\'s name, for example "Kitchen orders". Tickets are in three groups: **Being made by you**, **Waiting** and **Being made by someone else**. Each card shows the table (or tab name, or bill number), who it is from, how long ago, the bill\'s note and each item with its options and notes.'),
      list(
        '**Take order** takes a ticket. Only one person can; the first to press wins and the other is told who has it.',
        '**Ready** marks it ready, and the waiter is told.',
        '**Can\'t make** asks which items, how many and why. For an item that is sold in whole units only, the number moves in whole numbers. If what you choose would still hand back part of a unit, the box says so (for example "Tonic is sold in whole units only. Choose a whole number of them, or all.") and the button that tells the waiter stays grey. Handing back all of a line is never stopped.',
        'A new ticket sounds the alert and buzzes. It needs a signal. There is nothing offline here, because the server decides who took a ticket first.'
      ),
      notYet('The phone cannot tick off single items or call back a ticket marked ready, and does not remind a station of a ticket that has waited past its red minutes. The Kitchen Display on the website does the first two.')
    ]),
    section('phone-stock', 'The Stock tab', [
      list(
        '**Look up an item** by name, part number or barcode (or scan it): what ZestPoint expects the branch to hold, the levels and a warning when it is low, and, if you may see them, the price, cost and the bins it is in. An item made from a recipe holds no stock of its own, so the list says **Recipe** where its quantity would be, with "Made from a recipe" under its name, and its sheet says "Made from a recipe" and that its stock is what its ingredients hold, with no low-stock warning. An item that is sold without counting stock says "Sold without counting stock" on its sheet: a sale does not lower what is held.',
        '**Adjust stock:** take away, add, or set to a counted quantity, with a reason and a note. Above the company\'s limit it is held for someone else to approve.',
        '**Stock takes:** a person who may see stock groups can start a stock take for one stock group (**Limit to a stock group**); left on **Every item** it counts everything. Then count one item at a time with a big number pad, scan to jump to an item, and **Save and next**. Counting works without a signal. Submitting needs one.',
        '**Receiving:** the queue of what waits at your branch, then each line: how many arrived, the bin, the lot, the expiry date, what was turned away and a photo. Type a code or part number in **Type a code** to count one, or type 12*code to count twelve at once. A secure bin needs a second person. You can look at the photos of a problem: tap the picture icon on its row, or **Look** where you add them.'
      ),
      notYet('On the phone you cannot receive goods that have no order, or approve and reconcile a stock take. Use the website for those.')
    ]),
    section('phone-owner', 'The Owner tab', [
      p('**Daily summary** (the finished days, and a day in full, with **Send to me**), **Branches side by side** (today, yesterday, the last 7 or 30 days), **Loss-prevention alerts** (open ones first; review one with no concern, or followed up with a note) and **Waiting for your approval** (stock adjustments, stock takes and purchase orders, each approved or sent back with a note). Everything here is read and decided online, and nothing is saved for later. With no signal a screen says so in words and never says that nothing is waiting.')
    ]),
    section('phone-access', 'Big buttons, big text and screen readers', [
      p('58 screens and sheets of the app (the sign-in, Home, More, the Waiter and Till screens and what opens from them, Stock, the Owner pages, the Station and the screens that tell you about waiting changes) were checked by computer tests for the things below.'),
      list(
        '**Size of buttons.** Every button, chip and tappable icon on the selling screens (Waiter, Till and what opens from them) is at least 56 pixels, about the size of a fingertip. On the other screens that were checked it is at least 48. One thing is 48 pixels, because the phone draws it and the app cannot resize it: the grey handle at the top of a pane that slides up from the bottom.',
        '**Large text.** With the phone\'s text on the largest size, nothing is cut off on the screens that were checked. To make room, the buttons at the bottom of a bill scroll if they do not fit, a table\'s tile on the floor grows taller, and on **Gift cards**, when the text is very large, the search and the filters move into the list.',
        '**Screen readers.** On the screens that were checked, a screen reader reads each button by name, for example **One more**, **One fewer**, **Look again**, **Find** and **Delete the last digit**, and a photo of a problem with a delivery as "Photo 1 of 2".',
        '**Errors and notices.** An error, a refusal or a notice that appears after you do something (a wrong PIN, a payment that was refused, a notice on a bill), the strip at the top about the signal, and a notification that arrives while the app is open are marked so that a screen reader says them when they appear. The lists on **Waiting to be sent** are not read out as they appear, because the strip says it first.'
      )
    ]),
    section('phone-wrong', 'Known things on the phone', [
      notYet('On very small phones some screens have not been looked at by eye. The app has been checked on the sizes of small phones by test, with no part of a screen cut off, but not on a real small phone.'),
      notYet('TalkBack has been checked by tests only, not on a real phone.')
    ])
  ]
};
