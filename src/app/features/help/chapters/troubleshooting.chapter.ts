import { Chapter, careful, list, p, section, steps, table, tip } from '../manual.types';

/**
 * When something looks wrong. The sentences in the tables are the ones ZestPoint itself gives (OrderService, StockIssueService, AuthService, the
 * phone's api_client and printing code), so a person can match what they see to what is here. Reasons follow the findings, never a guess.
 */
export const TROUBLESHOOTING: Chapter = {
  id: 'troubleshooting',
  title: 'When something looks wrong',
  summary: 'The plain reasons ZestPoint gives, what they mean, and what to do next.',
  roles: 'all',
  sections: [
    section('ts-method', 'How to look', [
      steps(
        '**Read the sentence on the screen.** Almost every refusal in ZestPoint says what is wrong and what to do. It is written for the person at the till.',
        '**Check who you are.** Is it the right person, the right branch, the right role? Many refusals are about that.',
        '**Look at what was recorded.** A bill\'s own lines, an item\'s **Activity** tab and the **Activity log** on **Staff** (for those who may see it) say what happened, who did it and when.',
        '**Write down** which step, what you expected, what you saw, the bill number and the time, before you ask for help.'
      )
    ]),
    section('ts-access', 'I cannot see a screen, or a button is greyed out', [
      table(['What you see', 'Why', 'What to do'], [
        ['A screen is missing from the menu', 'Your role does not include it', 'Ask the owner or an administrator to change your role on **Staff**, **Roles & permissions**'],
        ['**Not included in your plan** or **Upgrade required**', 'The company\'s plan does not have that part', 'Ask whoever looks after the subscription'],
        ['A greyed-out button', 'Your role or plan does not allow it', 'The reason is in the tooltip'],
        ['**No access**', 'Your role cannot open that page. For example a store keeper opens the receiving screen, not the order itself.', 'Use the screen your job needs'],
        ['The company is **locked**', 'The subscription is overdue past its grace period; only **Subscription**, **Support** (for those who may) and this manual (**Help**, **The manual**) work. Staff who may not see **Subscription** are left on a page that says the account is restricted, with a **Read the manual** button', 'Ask the owner to settle the subscription']
      ])
    ]),
    section('ts-signed-out', 'The sign-in page came up by itself', [
      table(['What you see', 'Why', 'What to do'], [
        ['The sign-in page appears while you were working, and what you were looking at is gone', 'Someone else signed in on this same computer, in another window of the same browser, and this window found out. It does not carry on as that person, so nothing of yours is shown to them and nothing of theirs is done in your name. Their own window is not signed out.', 'Sign in again. Changes waiting to be sent from this device are kept, as after any sign-out.'],
        ['On the phone: "Your sign-in on this phone ended after 90 days. Sign in again."', 'A phone\'s sign-in ends 90 days after the day it began, however often the phone is used; renewing it does not move that day. ZestPoint tells the phone when it is the 90 days. If it does not say why, and the phone was signed in before it began to keep that day, the phone says only "Your sign-in ended. Sign in again."', 'Sign in again with your staff code and PIN, or your e-mail and password. What was waiting on the phone to be sent is still there and is sent after you sign in']
      ])
    ]),
    section('ts-pay', 'I cannot take payment', [
      table(['What it says', 'What it means', 'What to do'], [
        ['Send this bill to the bar first. Payment is taken once the bar has marked the order ready.', 'The bill has items for a station that holds payment, and they were never sent', 'Send the bill'],
        ['The bar has not marked this order ready yet. Payment is taken once it has. A supervisor or an administrator can allow payment now.', 'The bar is still making the drinks', 'Wait for the bell, or have a supervisor press **Take payment anyway** and type their code and PIN'],
        ['The kitchen could not make Burger. Change its quantity or take it off the bill before taking payment.', 'A station said it cannot make an item', 'Change or remove that line'],
        ['This bill was opened by Wale. Only they, a supervisor or a manager can change it or take payment on it. They can hand it over to you.', 'A bill belongs to the person who opened it', 'Ask them to hand it over to you'],
        ['This bill was changed by someone else while the payment was being taken. Check the bill and try again.', 'Two people changed the bill at the same moment', 'Open the bill again, check it and pay'],
        ['Card or transfer will not go through, or is not offered', 'The phone has no signal (it says "Card, transfer, points and gift card payments need a connection"), or your company has not allowed that way of paying (then it is not offered)', 'Take cash, or wait for the signal. At a company whose payment provider only records card and transfer the phone can type them in with no signal: the pay screen then says it will be saved as "Recorded offline, not checked with the terminal". Managers can tick the ways of paying in **Settings**'],
        ['Start your shift (Start / End of Day) before taking payments.', 'Your company has ticked that no payment is taken without a shift, and you have none running', 'Start your shift (see the next section), then take payment'],
        ['That is more than the bill\'s balance. The bill needs 122.50 with the tip.', 'You typed a cash **Amount** that is more than the bill still needs, and the till has a connection', 'Leave the **Amount** at what is owed and type the larger sum under **Cash handed over**: the change is worked out. Without a connection the till takes the amount as typed'],
        ['A yellow message at the top: The server works this bill out as 117.50; 200.00 was taken. A manager has been told.', 'Cash taken without a connection came to a different total when the server worked the bill out again. The cash is kept whole', 'Read it and press **I have read this**. Nothing is lost: a bill that took too much has the difference owed back to the customer, one that took too little stays part paid. A manager settles it on **Sell**, **Reports**, **Offline Price Differences**']
      ]),
      p('Pressing **Pay** twice, or again after a lost signal, never takes payment twice. ZestPoint recognises the same attempt and records it once.')
    ]),
    section('ts-shift', 'The till asks for a shift, or will not open', [
      table(['What you see', 'Why', 'What to do'], [
        ['**Start your shift** where the till should be', 'Everyone who sells or takes orders starts a shift the moment they open the till: cashiers, waiters, supervisors, managers and the owner', 'Count the drawer, type the float, tick **I have counted the drawer and this amount is right.** and press **Start shift**. The till opens'],
        ['The box says your shift is running at another branch', 'A person can have only one shift at a time', 'Change the branch at the top to the one where it runs, or end that shift first on **Start / End of Day**'],
        ['You need the right to start a shift before you can sell. Ask a manager to give it to you.', 'Your role does not allow starting a shift', 'Ask a manager to give your role the shift rights: on **Staff**, **Roles & permissions**, open the role and press **Add the shift rights**'],
        ['The till opens with no box', 'You have a shift running at this branch, or your role neither sells nor takes orders (kitchen staff, for one), or your plan does not include **Start / End of Day**, or ZestPoint could not read your shift just now', 'Nothing to do. If the plan lacks **Start / End of Day**, nobody can start a shift'],
        ['A box on any screen: **Remember to end your shift**', 'Your shift has run six hours', 'Press **End my shift now** to count the drawer, or **Still working**: it asks again in an hour']
      ])
    ]),
    section('ts-bill', 'I cannot change a bill', [
      table(['What it says', 'What it means', 'What to do'], [
        ['This bill was opened by (a name). Only they, a supervisor or a manager can change it or take payment on it.', 'It is someone else\'s bill', 'Ask them to **Move / hand over** (or **Hand over** on the phone), or ask a supervisor'],
        ['This bill was changed by someone else. Reload and try again.', 'Someone changed it while you had it open', 'Reload the bill and look again'],
        ['A line cannot be changed after it is sent', 'It has gone to a station', 'A supervisor voids it. The exception: something the station said it **cannot make** can be changed or removed by the bill\'s owner with no PIN.'],
        ['A cashier was already asked a moment ago.', 'A waiter pressed **Ask for payment** twice in a short time', 'Nothing to do; the cashier has been told']
      ])
    ]),
    section('ts-void', 'A void or a refund is refused', [
      table(['What it says', 'What it means', 'What to do'], [
        ['A supervisor\'s staff code and PIN, or an administrator\'s email and password, is needed to authorise this.', 'The details were left empty', 'A supervisor types their own code and PIN, or an administrator their e-mail and password'],
        ['Those details are not right. Check the staff code and PIN, or the email and password, and try again.', 'A wrong code, a wrong PIN, or a person who is not in this company. ZestPoint never says which part.', 'Try again carefully. Five wrong PINs lock it.'],
        ['This PIN is temporarily locked. Ask a manager to reset it, or try again later.', 'Five wrong PINs on that person: it stays locked for 15 minutes', 'Wait 15 minutes, or have a manager reset the PIN'],
        ['The person is right but may not authorise here', 'Their role does not hold the right to approve (or to refund) at this branch', 'Use someone whose role holds it. By default a Supervisor can approve voids but cannot refund.'],
        ['At most 900.00 can still be refunded on this payment.', 'More was typed than is left on that payment, or someone has already refunded part of it', 'Type no more than the window says is left ("Up to ...")'],
        ['Part of this card has already been spent, so the money cannot be refunded here. A manager can cancel it and issue a new card for what is left (Gift Cards).', 'The bill sold a gift card, and some of the card was spent after that', 'A manager cancels the card and issues a new one for what is left on **Gift Cards**'],
        ['This card was cancelled and its balance moved to a new card, so the money cannot be refunded here. A manager can cancel the new card instead (Gift Cards).', 'The bill sold a gift card, and the card was lost and replaced by a new one', 'A manager cancels the new card on **Gift Cards** instead'],
        ['The gift card on this bill has not been issued yet because the bill is not paid in full. Take the rest of the payment first.', 'The bill sold a gift card and has not been paid in full, so no card exists yet', 'Take the rest of the payment; then refund if it is still wanted'],
        ['That gift card can no longer take the money back (it was cancelled or has expired).', 'The payment was made with a card that has since been cancelled or has expired', 'Tick **Pay it out in cash instead of back onto the card**'],
        ['A refund needs a connection', 'The device is offline and a refund is recorded by the server only', 'Wait until the connection is back and press **Refund** again'],
        ['Start your shift (Start / End of Day) before refunding cash, so the cash that goes back is counted in your drawer.', 'Your company has ticked **Cash refunds need an open shift** in **Settings**, and you have no shift running. It holds back cash that goes out of a drawer: a cash payment, or a gift card paid out in cash', 'Press **Open Start / End of Day** in the refund window (or open **Sell**, **Start / End of Day**), start your shift and refund again. Card, transfer, points and gift-card-back refunds are not held back']
      ]),
      p('On the phone the same sentences appear in the **Refund** sheet. For a bill that sold a gift card the sheet fixes the amount at the whole payment, and nothing is refunded while one of the three reasons about a sold gift card above holds.'),
      careful('Every refused attempt is recorded, with who tried, under **Refunds** in the activity log (a refused approval of a refund is **pos.refund.authorisation_refused**, and says which right was asked for). The code and PIN are never stored or logged.')
    ]),
    section('ts-lost-card', 'A lost gift card cannot be found or replaced', [
      table(['What it says', 'What it means', 'What to do'], [
        ['No card with something left on it matches that.', 'The card is cancelled, has nothing left, or what you typed does not match the number, the last four characters, or the name, phone or e-mail it was sold for', 'Try the number or the last four characters, or ask the customer what name, phone or e-mail it was given to. A cancelled card is never shown'],
        ['The server\'s own sentence in red, and the PIN box is empty again', 'The manager\'s details were not accepted: a wrong staff code or PIN, or a person who may not manage gift cards at this branch', 'Type them again, or ask another manager who may manage gift cards. The refusal is in the activity log, under **Gift cards**'],
        ['Finding a card needs a connection', 'The device is offline, and the manager\'s details are checked on the server', 'Wait until the connection is back and press **Lost card** again'],
        ['On the phone: No gift card that still holds money matches what you typed. Cards that were cancelled or used up are not shown.', 'The **Lost a gift card** sheet only finds cards that still hold money', 'Press **Search again** and try the number or the last four characters of the code, or the name, phone or e-mail it was sold to'],
        ['On the phone: No connection to the server...', 'The phone has no signal. The manager\'s details are checked on the server, so nothing is kept for later and none of the details are kept', 'Try again when the signal is back']
      ])
    ]),
    section('ts-undo', 'A batch cannot be undone', [
      table(['What it says', 'What it means', 'What to do'], [
        ['Only the person who recorded a run can undo it.', 'Someone else recorded the batch', 'The person who recorded it presses **Undo**. If it is wrong now, put it right with a stock adjustment'],
        ['A run can be undone within 30 minutes of recording it, and that time has passed.', 'The 30 minutes are over', 'Put it right with a stock adjustment and a note saying why'],
        ['Some of the (item) this run made has already been sold or used, so it cannot be undone.', 'Some of the portions were sold, written off or issued', 'Put it right with a stock adjustment and a note saying why']
      ])
    ]),
    section('ts-link-off', 'A link says it is not valid', [
      table(['What the customer or supplier sees', 'Why', 'What to do'], [
        ['This receipt link is not valid, or This link is not valid (on a purchase order)', 'A manager switched the link off for good, or the link was copied wrongly', 'A switched-off link cannot be switched on again, and pressing **Share** does not make a new one. Print the document from the screen of the business. Check a link that was copied by hand'],
        ['The Share window says the link was switched off', 'A manager already switched it off', 'Nothing more can be shared as a link for that document. It can still be printed from the screen']
      ])
    ]),
    section('ts-price-difference', 'A cash difference cannot be cleared', [
      p('These come from **Clear** on **Sell**, **Reports**, **Offline Price Differences**. The window stays open and shows the sentence.'),
      table(['What it says', 'What it means', 'What to do'], [
        ['A shortfall can be forgiven only by the owner or a general manager. Ask one of them to clear it.', 'The person pressing **Forgive the shortfall** may approve voids but may not refund (a Supervisor or a Branch Manager, by default)', 'Ask the owner or a general manager to clear it. They hold the refund right'],
        ['A shortfall cannot be forgiven by the person who took the payment. Ask the owner or another general manager to clear it.', 'You took the payment this shortfall is on, and nobody may forgive the shortfall on their own payment, whatever their role', 'Ask the owner or another general manager. A company with one person who sells and owns can only have it forgiven by someone else who holds the refund right'],
        ['The balance on a layby, a consignment bill or a gift card sale is collected, not forgiven here.', 'The bill is a layby, a consignment bill or a gift card sale', 'Collect the rest with a payment on that bill'],
        ['This bill is paid, so there is nothing left to forgive on it.', 'The bill has been paid (or voided, merged or refunded) since the list was read', 'Read the list again']
      ]),
      careful('An **excess**, cash taken above the total, is paid back by anyone who may approve voids at the bill\'s branch, the person who took the payment included. Both names are recorded.')
    ]),
    section('ts-lookup', 'Price Look-up does not show what I expect', [
      table(['What you see', 'Why', 'What to do'], [
        ['We could not find that item.', 'The code is not a barcode, an item code or a pack barcode of an item sold at this branch, or the barcode was misread', 'Type the item\'s name in the box. If it is still not found, a manager checks that the item is sold at this branch and that its barcode is on its stock card'],
        ['More than one item has that number. Search by name instead.', 'Two items hold the same barcode', 'Search by name. A manager corrects the barcode on one of the stock cards'],
        ['No connection. Trying again...', 'The device has lost its connection', 'Nothing is lost: the screen asks again every few seconds, or press **Try again** once the connection is back'],
        ['This screen has no branch to look prices up at.', 'The person who is signed in has no branch', 'A manager gives that person a branch on **Staff**'],
        ['A plain box where the picture should be', 'The item has no picture on its stock card', 'Add a picture on the item\'s stock card'],
        ['Scanning does nothing', 'The scanner does not type like a keyboard, or does not finish with Enter, or a window is open over the screen', 'Set the scanner to finish a code with Enter (its leaflet says how) and close any window. Typing the name in the box always works'],
        ['Stock details are not switched on for this company. (one small line on the staff view, where the staff panel would be)', 'ZestPoint refused the stock details: the staff view of Price Look-up is not given to your company, or this person\'s role no longer holds its staff right', 'The price above it is right. The owner checks the role on **Staff**, **Roles & permissions**, and asks ZestPoint support about the company'],
        ['Stock details could not be loaded. (the same line)', 'The stock details did not come, for example because the connection dropped', 'The price above it is right. Scan the item again'],
        ['The answer went away by itself', 'The customer view clears itself after 20 seconds, so the next shopper does not see the last item', 'Scan again. The staff view keeps its answer'],
        ['The device has no menu and will not open any other screen', 'A person whose role holds only the price look-up rights is a look-up screen, on purpose', 'Sign out (press and hold the title **Price Look-up** for two seconds on a customer screen; where the company hides the other screens, the hold opens **Bring the screens back** instead, see the rows below) and sign in as someone else. To change what the person sees, change their role on **Staff**'],
        ['Not included in your plan', 'Your plan does not include Price Look-up', 'The owner chooses a plan that includes it on **Subscription**. A look-up screen has a **Sign out** button on that page'],
        ['A screen that says **Tap to start**', 'This is a Price Checker that hides the other screens: a browser goes full screen only from a touch, and asks again whenever full screen was left', 'Touch the screen. If the browser will not go full screen, the Price Checker carries on in its window'],
        ['The device shows only a **Price Checker** sign-in', 'It remembers that it is a Price Checker that hides the other screens, even signed out', 'Sign in with the Price Checker\'s staff code and PIN. To bring the other screens back, sign in as the Price Checker, press and hold the title **Price Look-up** for two seconds and type your own details'],
        ['I pressed the title and nothing happened', 'The hold is for a shopper\'s Price Checker (it signs a customer screen out, or opens **Bring the screens back** where the other screens are hidden), and it must last two full seconds; a short press does nothing', 'Keep your finger on the title **Price Look-up** until the window opens'],
        ['**Bring the screens back** says the details are not right', 'The code, PIN, e-mail or password is wrong, or the person does not hold the right to set the Price Checker up at this branch, or there were too many wrong PINs and tries are waiting for a while', 'Check what was typed (it is the person\'s own, not the device\'s). Ask the owner to look at that person\'s role on **Staff**, **Roles & permissions**; after a lock, wait and try again. The **Activity log** records every try']
      ])
    ]),
    section('ts-station', 'Orders are not reaching the kitchen or the bar', [
      list(
        '**Was the bill sent?** The line must say Sent, not Not sent yet. On a phone with no signal it says "Saved, waiting for the signal", and nothing has reached the station.',
        '**Is the station switched on?** **Admin**, **Set-up**, **Settings** must have **Send orders to preparation stations** ticked, and **Preparation Stations** must list the station as in use.',
        '**Does the item have a station?** The item\'s stock group says **Prepared at**; a group with none of its own follows its parent group\'s. An item with no station, and no station from its group or the group above it, goes to the default station, or nowhere if there is none. An item that goes nowhere is sold at once and makes no ticket.',
        '**Does the person\'s role work at that station?** On **Staff**, **Roles & permissions**, a role that lists stations only hears about those. A role with none ticked hears about all.',
        '**Is the screen right?** Each station is shown on one screen, set on **Preparation Stations** with **Shown on**. A kitchen ticket is on the kitchen display and not on Bar Orders, and a bar ticket the other way round. Check the station\'s **Shown on**, then the station chosen at the top of the screen.',
        '**Does the plan have the Kitchen Display?** Without it, every station\'s tickets show on **Bar Orders**, whatever **Shown on** says, and **Preparation Stations** says so beside the station: look for them there. The choice is kept for when the plan has the Kitchen Display.'
      )
    ]),
    section('ts-stock', 'Stock looks wrong', [
      steps(
        'Open the item\'s stock card and its **Activity** tab. Every movement is there: a delivery, a sale, a batch, a waste, an adjustment, a transfer.',
        'Check whether a delivery is **held**. Goods going into a secure bin do not count until a second person confirms them.',
        'Check whether goods or an addition were **sent for a second person**. If your company has a second-person limit, goods booked without an order, and stock added by an adjustment, that are worth more than it do not count until somebody else confirms them: look on **Purchasing**, **Goods Receiving** (**Goods without an order, waiting to be confirmed**) and on **Stock**, **Adjustments** (the status **Waiting for a second person**; a person whose role may only approve stock takes finds **Adjustments** under **Stock** too). One that nobody confirms in 7 days is let go and never counts.',
        'Check whether a station took stock **when sent** or **when ready**. Until a bar marks drinks ready, the bottles are still on the shelf in ZestPoint.',
        'Check the **usable percent** of a recipe. Tomato at 85 takes more off the shelf than the quantity typed.',
        'Count it. Do a stock take and read **Actual Against Expected Use Report**.'
      ),
      p('Negative stock is allowed and shown, so a sale is never blocked because the shelf in ZestPoint says zero. A minus figure means something was sold that ZestPoint did not know had arrived.')
    ]),
    section('ts-group', 'A new stock group is not made', [
      p('This is the window that opens over the stock card when you press **Create a new stock group**. ZestPoint checks the name against every group you have, switched-off ones too, before it makes anything.'),
      table(['What it says', 'What it means', 'What to do'], [
        ['Type a name.', 'The name box is empty, or has only marks and spaces in it', 'Type the name of the group'],
        ['A stock group called \'Soft Drinks\' already exists.', 'There is already a group with that name', 'Press **Use** to choose that group for the item, or type a clearly different name'],
        ['\'Soft Drink\' looks the same as the existing group \'Soft Drinks\'.', 'The name differs only in capitals, spacing, dashes, an accent, a missing s or a one-letter slip', 'Press **Use** to choose the group that exists, or type a clearly different name. The company\'s owner is also offered **Create it anyway** for a name that only looks like another\'s; nobody else is, and the same name is never made twice'],
        ['... exists but is switched off.', 'A group with this name was made and then switched off', 'A manager switches it on under **Stock**, **Stock Groups**, or you type a different name'],
        ['A stock group called "Mixers" already exists. Choose it from the list, or give the new group a different name.', 'The group was made a moment ago by someone else, so the card did not know it yet and the server refused the name', 'Close the card and open it again: the group is then in the list']
      ])
    ]),
    section('ts-tabs', 'A tab on a new item will not open', [
      p('On the stock card of a **new** item, the tabs after **Details** (equivalent part numbers, unit of measure, package content, recipe and options, picture and activity) need the item to exist. Each says **Save first**. Pressing one saves the item for you and then opens the tab.'),
      p('If the item cannot be saved yet, nothing is saved and the tab does not open. The card goes back to **Details** and shows a red notice right under the tabs, naming the tab and listing what to fix, for example the item\'s name. Fix it and press the tab again. The notice goes when the item is saved or when you change a field.')
    ]),
    section('ts-store', 'Receiving and store issues are refused', [
      table(['What it says', 'What it means', 'What to do'], [
        ['The Kitchen has no stock place at this branch yet. Set one up on Bin Locations (choose the station on the bin) and ask again.', 'The station has no bin of its own', 'A manager sets one on **Stock**, **Bin Locations**'],
        ['The person who asked for the stock does not issue it: someone else in the store does.', 'You made the request, so you cannot hand it over', 'Ask a colleague in the store'],
        ['The person who issued the stock does not confirm it: someone at the station does.', 'You handed it over, so you cannot confirm it', 'Ask a colleague at the station'],
        ['(An item): the bin holds only a smaller amount. Or: only a smaller amount sits outside the bins. Choose the bin it is in.', 'The store does not hold as much of the item as you tried to hand over, in the bin you chose', 'Choose the bin it is in, or hand over less'],
        ['You raised this order, so someone else must receive it.', 'The person who raised an order cannot receive it (the owner is the exception)', 'Ask the store keeper'],
        ['Another person must give the second key: you received these goods.', 'The goods went to a secure bin, and the person who received them cannot also confirm them', 'A different person who may receive goods opens the delivery and confirms it'],
        ['(An item) is batch tracked: enter a lot code.', 'The item is kept by lot and has no shelf life to work a lot from, and no lot code was typed', 'Type the lot code under **Details**']
      ])
    ]),
    section('ts-cash', 'The drawer does not match', [
      steps(
        'Open **Sell**, **Start / End of Day** and the shift. Read the float, each cash in and out and each refund.',
        'Open **Payments History** for the day, filtered by the cashier and by cash.',
        'Check for a **tip**: tips are held for staff and are not in the drawer\'s expected cash unless taken in cash.',
        'If a count is off by more than your limit, the shift waits for a supervisor to review. They see the same figures.'
      ),
      p('ZestPoint works out what a drawer should hold: the float, plus cash sales, less cash refunds, plus cash in, less cash out. It is always worked out again and frozen when the shift closes.')
    ]),
    section('ts-reads', 'A list or a panel says it could not be read', [
      p('Some screens read several things from the server. When one of the extra things cannot be read, the screen says so in one quiet line with **Try again**, and the rest of the screen keeps working. It is not shown as an empty list or as a figure of nothing.'),
      table(['What it says', 'What it means', 'What to do'], [
        ['The open bills could not be read: (the server\'s own sentence)', 'On the till, the list of open bills is empty because the server did not answer or refused, not because no bill is open. While this line is up the till does not say "No open bills."', 'Press **Try again**. The sentence after the colon says why.'],
        ['The bins could not be read, so none can be chosen just now.', 'On a purchase order, the bins of the branch did not come', 'Press **Try again**. The order can still be filled in.'],
        ['The supplier\'s balance and credit limit could not be read.', 'On a purchase order, the supplier\'s standing did not come, so no credit warning is shown', 'Press **Try again** before you rely on the credit check'],
        ['The margin could not be worked out just now.', 'On a purchase order, the panel that compares the cost with the selling price has nothing to show', 'Press **Try again**'],
        ['The tax rates could not be read, so type the tax on each line.', 'On a purchase order, the quick choice of tax rate is missing', 'Press **Try again**, or type the tax on each line']
      ]),
      p('A person who is not allowed to see one of these things is not shown a line: that is a right they do not have, not a fault. A lost connection is also different: the till shows **Offline** and keeps working from what it holds.')
    ]),
    section('ts-phone-signal', 'The phone says it has no connection', [
      p('The phone tries the server every time. These sentences say what failed:'),
      table(['What it says', 'What to check'], [
        ['No connection to the server. Check the signal and try again.', 'Mobile data or Wi-Fi, and whether the phone is in a dead spot'],
        ['The phone could not find the ZestPoint server. Check the connection and try again.', 'The phone cannot look up the server\'s address: check the internet connection'],
        ['The server took too long to answer. Check the connection and try again.', 'A weak signal. Try again, or move.'],
        ['This phone does not trust the server\'s security certificate. Check that the phone\'s date and time are right, then try again.', 'The phone\'s date and time. A wrong clock makes a secure connection fail.']
      ]),
      p('Meanwhile you can keep selling for cash. See **The phone app**, **Working without a signal**. If the strip says "1 change was not accepted by the server. Tap to read why.", open **Waiting to be sent** and read the reason. When you have read it, press **Discard** (it asks first): the change is thrown away, kept in a list of what you discarded, and the bill goes back to what the server has.'),
      p('If the strip says "1 change waits to be sent. The server would not take the last send:" followed by the server\'s own sentence, the phone did reach the server and the server would not take what it sent (for example because your company\'s plan has ended, or your right to sell was taken away). Read the sentence; the owner or a manager has to put that right. Nothing is lost: the changes stay on the phone and it keeps trying, and when the reason is gone they are sent. **Waiting to be sent** shows the same sentence in a box. There is no **Discard** for these changes, on purpose, so that a sale cannot be thrown away by a mistaken tap.'),
      tip('The first sign-in on a phone always needs a signal.')
    ]),
    section('ts-phone-print', 'The phone will not print', [
      table(['What it says', 'What it means', 'What to do'], [
        ['No printer is set up for receipts, refund slips and gift card slips at this branch. An admin can add one on the website: Admin > Set-up > Printers.', 'No printer is listed for that job at this branch', 'An admin adds one'],
        ['Could not reach (the printer) at (an address). Check that it is on and on the same network as this phone.', 'A network printer is off, or the phone is on a different network', 'Switch it on; join the shop Wi-Fi'],
        ['Turn Bluetooth on to print to (the printer)', 'Bluetooth is off', 'Turn it on'],
        ['Pair (the printer) in this phone\'s Bluetooth settings first', 'Each phone pairs a Bluetooth printer by hand, once', 'Pair it in the phone\'s Bluetooth settings'],
        ['The handheld is out of paper.', 'A handheld\'s own printer has no paper', 'Load paper'],
        ['That label is too small for a QR code.', 'The label size on the printer is too small', 'An admin sets a larger label on the printer'],
        ['No printer at this branch prints the Kitchen tickets. An admin can choose the stations a kitchen and bar printer prints on the website.', 'No printer lists that station', 'An admin lists the station on **Admin**, **Set-up**, **Printers**'],
        ['These items did not go to a station, so there is no ticket to print.', 'The items have no station', 'Nothing to print; the items were sold without a ticket']
      ]),
      p('A **Test print** on the printers page of the Till tab tells you whether the phone can reach the printer at all.')
    ]),
    section('ts-phone-notify', 'Notifications do not arrive', [
      steps(
        'Open the **bell** on the phone\'s Home. It says why this phone is not receiving, when the phone knows.',
        'If it says notifications are not switched on yet, nothing is wrong with the phone. A manager opens **Admin**, **Set-up**, **Messages**: **Push to phones** shows whether the server is ready and why not.',
        'If it says they are turned off for ZestPoint in the phone\'s settings, turn them on there.',
        'If it says Google did not give the phone its notification address, check the signal and update **Google Play services** in the Play Store, then open the screen again.',
        'Check the switch for that kind on the same screen, and **Quiet hours**.',
        'A phone that was force-stopped gets nothing until the app is opened again.'
      ),
      p('The bell on the website and the list in the app keep every notice, whether or not the phone was told. Messages on the website lists each notification with how it went, and Google\'s own words when one failed.')
    ]),
    section('ts-ask', 'If it is still not clear', [
      p('If you may, open **Admin**, **Support** and ask ZestPoint. Say what you were doing, what you expected and what you saw, with the bill number and the time. You can follow the answer there. There is also a public page, **ZestPoint status**, that says whether each part of ZestPoint is working.')
    ])
  ]
};
