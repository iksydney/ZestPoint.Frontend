/**
 * The questions and answers of the public FAQ page (/faq), and the source of its FAQPage structured data: the page draws every word from this
 * list and the structured data is built from the same list, so the two cannot differ. Every answer is plain text and is written from what ZestPoint
 * does today (the manual chapters in features/help/chapters, above all "What ZestPoint does not do yet"): Hard stop 9, never claim what is not built.
 * No Angular import: the specs read this file in plain Node.
 */

export interface FaqEntry {
  /** Anchor on the page: /faq#offline. Stable: other pages link to it. */
  readonly id: string;
  readonly question: string;
  /** Plain text, no markup: the structured data repeats it word for word. */
  readonly answer: string;
}

export interface FaqGroup {
  readonly id: string;
  readonly title: string;
  readonly entries: readonly FaqEntry[];
}

export const FAQ_GROUPS: readonly FaqGroup[] = [
  {
    id: 'basics',
    title: 'The basics',
    entries: [
      {
        id: 'what-is-zestpoint',
        question: 'What is ZestPoint?',
        answer:
          'ZestPoint is cloud point of sale software for restaurants, bars, lounges, nightclubs and shops. One web app holds the till, table service, the kitchen and bar screens, stock control, purchasing, recipes and food cost, staff roles and reports, and an Android phone app covers waiters, tills, stock counts and owners.'
      },
      {
        id: 'who-is-it-for',
        question: 'Who is ZestPoint for?',
        answer:
          'Restaurants, bars, lounges, nightclubs, sports bars, supermarkets and other retail stores, from a single branch to several. Each business picks its type when it registers, and ZestPoint sets sensible starting defaults for its words, modules, theme and dashboard to match.'
      },
      {
        id: 'install',
        question: 'Do I have to install anything?',
        answer:
          'No. ZestPoint runs in an ordinary web browser, and a browser can also install it to the home screen like an app. There is a separate Android phone app as well. There is no iPhone app yet.'
      },
      {
        id: 'free-trial',
        question: 'Is there a free trial?',
        answer:
          'Yes. A new company starts on a free trial when it registers, and registration does not ask for a card. Once you are signed in, Admin and then Subscription shows your plan.'
      },
      {
        id: 'data-privacy',
        question: 'Can another company see my data?',
        answer:
          'No. Everything in ZestPoint belongs to one company, and the server only ever returns a company’s own records to the people signed in to it.'
      }
    ]
  },
  {
    id: 'selling',
    title: 'Selling and payments',
    entries: [
      {
        id: 'card-payments',
        question: 'Does ZestPoint take card payments?',
        answer:
          'ZestPoint records card and bank-transfer payments but does not charge them. The customer pays on your own card machine or by bank transfer, and the cashier confirms it in ZestPoint. ZestPoint does not connect to a bank, a card machine or a payment provider.'
      },
      {
        id: 'offline',
        question: 'Does ZestPoint work when the internet goes down?',
        answer:
          'Cash sales keep working. The till saves them on the device and sends them when the connection returns, and a sale is never lost. Card and transfer payments, loyalty points, gift cards, discounts, voids and refunds need a connection and say so, and nothing reaches the kitchen or the bar until the signal is back.'
      },
      {
        id: 'table-ordering',
        question: 'Can guests order from their table with a QR code?',
        answer:
          'Yes, if your plan includes table ordering. Each table has a QR code sticker. A guest scans it, sees your menu, and can order, call a waiter or ask for the bill. A waiter accepts the request and presses Send, so nothing reaches the kitchen or the bar until staff confirm it.'
      },
      {
        id: 'split-bills',
        question: 'Can a bill be split?',
        answer:
          'Yes. A waiter or cashier ticks the items to move onto a new bill. A bill can also be merged with another open bill of the branch or moved to another table, and an item can carry a seat number.'
      },
      {
        id: 'gift-cards-loyalty',
        question: 'Does ZestPoint support gift cards and loyalty points?',
        answer:
          'Yes. ZestPoint sells gift cards and takes them as payment at any branch, and a manager can replace a lost card. Customers earn loyalty points that pay part of a later bill once your company has given a point a value. Points and gift cards need a connection.'
      },
      {
        id: 'receipts',
        question: 'What can a customer do with a receipt?',
        answer:
          'A receipt can be printed, or shared by WhatsApp, e-mail, SMS, the device’s share options or a QR code that opens a web page of the receipt. The link works until a manager who may refund switches it off.'
      },
      {
        id: 'tax',
        question: 'How does ZestPoint handle tax and VAT?',
        answer:
          'You set the tax rates. An item can use a rate or be exempt, a price can include or exclude its tax, and the bill, the receipt and the Sales Tax Report show the tax rate by rate. ZestPoint has no fiscal printer or electronic invoice, and no tax exemption for one customer.'
      }
    ]
  },
  {
    id: 'stock-kitchen',
    title: 'Stock, kitchen and purchasing',
    entries: [
      {
        id: 'inventory',
        question: 'Does ZestPoint have inventory management and stock control?',
        answer:
          'Yes. Items sit in stock groups with units and packages, every change to stock is written down as a movement, and stock can be counted on the website or on the phone, even without a signal. Goods can be put in bins, shelf and barcode labels can be printed, and a stock adjustment above the limit you set waits for a second person.'
      },
      {
        id: 'purchasing',
        question: 'Can I raise purchase orders and receive goods?',
        answer:
          'Yes. A manager raises a purchase order and someone else approves it. The supplier can open the order from a link without signing in. Goods are received against the order, with expiry dates, and supplier payments are recorded. The person who raised an order does not receive it, except the owner.'
      },
      {
        id: 'recipes-food-cost',
        question: 'Does ZestPoint do recipe costing and food cost?',
        answer:
          'Yes. A dish or drink can have a recipe of ingredients, and a sale uses them up in stock. The Food Cost screen shows what each dish costs and the price that reaches your target food-cost percentage. The kitchen can record batches it makes and work from a prep list, and expiry alerts warn before stock goes off.'
      },
      {
        id: 'kitchen-display',
        question: 'Is there a kitchen display system?',
        answer:
          'Yes. When an order is sent, each station, such as the bar, the kitchen or a grill, receives its own ticket with only its items. Tickets are worked on Bar Orders or the Kitchen Display, and the waiter is told when an order is ready.'
      },
      {
        id: 'import-items',
        question: 'Can I add many items at once?',
        answer:
          'Yes. Add many from a file takes a spreadsheet in the template you download. The file is checked first and every problem is listed before anything is saved.'
      }
    ]
  },
  {
    id: 'people-control',
    title: 'Staff, branches and reports',
    entries: [
      {
        id: 'staff-permissions',
        question: 'How do staff roles and permissions work?',
        answer:
          'Each person signs in with a staff code and PIN, or an e-mail and password. A role lists exactly which screens and actions its people may use, and ZestPoint checks the same rule again on its server every time. A void asks a supervisor to type their own code and PIN, and every void, discount, refund, price change and stock adjustment is written to an activity log.'
      },
      {
        id: 'multi-branch',
        question: 'Can I run several branches?',
        answer:
          'Yes. Head Office shows your branches side by side. Prices can be set for the company, for a price list or for one branch, now or from a date. A person sees only the branches they work at, and a new branch is not visible to existing staff until you give it to them.'
      },
      {
        id: 'reports',
        question: 'What reports does ZestPoint give me?',
        answer:
          'ZestPoint reports on sales, payments, tax by rate, stock value, expected and actual use of stock, and loss-prevention pointers, and it keeps a ledger with a profit and loss report, a trial balance and a balance sheet. The balance sheet is management accounts, not audited statements.'
      },
      {
        id: 'support',
        question: 'How do I get help?',
        answer:
          'Signed-in people can open Help for a tour of any screen and for the manual, which can also be downloaded as a PDF, and can ask for help from Admin and then Support. You can also write to support@zestnovaforge.com.'
      }
    ]
  },
  {
    id: 'phone-pricing',
    title: 'The phone app and pricing',
    entries: [
      {
        id: 'android-app',
        question: 'Is there an Android app?',
        answer:
          'Yes. The phone app is for waiters, tills, stock and owners. It signs in with the same staff code and PIN and has the same rights as the website. It can work offline for cash sales and stock counts, and it can print receipts, kitchen tickets, labels and table QR stickers on network, Bluetooth or Sunmi printers that are set up on the website.'
      },
      {
        id: 'printing',
        question: 'Can ZestPoint print receipts and kitchen tickets?',
        answer:
          'The phone app can print receipts, kitchen and bar tickets, refund and gift card slips, shift summaries, labels and table QR stickers on network, Bluetooth or Sunmi printers that are set up on the website. The bytes sent to the printer are checked by tests, and printing has not yet been tried on a real printer.'
      },
      {
        id: 'pricing',
        question: 'How much does ZestPoint cost?',
        answer:
          'ZestPoint has five plans, Essential, Plus, Pro, Premium and Enterprise, and you can also build your own from the modules, branches and staff you need. The Pricing page shows the current prices, in naira or US dollars, a month or a year, and a year costs less than twelve monthly payments. Enterprise is priced with you, so talk to us for a quote. A new company starts on a free trial.'
      },
      {
        id: 'not-built',
        question: 'What does ZestPoint not do yet?',
        answer:
          'ZestPoint does not yet run promotions, offer multi-lane checkout, read a weighing scale at the till, run an online store, charge cards itself or provide hotel room charging. The manual lists every limit in a chapter called What ZestPoint does not do yet.'
      }
    ]
  }
];

/** Every entry, in page order. */
export const FAQ_ENTRIES: readonly FaqEntry[] = FAQ_GROUPS.flatMap((g) => g.entries);
