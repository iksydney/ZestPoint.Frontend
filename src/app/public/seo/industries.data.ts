/**
 * The words of the four industry pages (/industries/...). Each page says what that kind of business can do with ZestPoint TODAY, with the real names of
 * the screens (the manual's chapters are the source: features/help/chapters). The last list on every page, "Good to know", says plainly what is not
 * built or not yet proved, because the product never claims what it does not do (Hard stop 9). No Angular import: the specs read this file in plain Node.
 */

export interface IndustrySection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  readonly points?: readonly string[];
}

export interface IndustryLink {
  readonly label: string;
  readonly path: string;
}

export interface IndustryPage {
  /** Key in INDUSTRIES and the last part of the address: /industries/<slug>. */
  readonly slug: string;
  /** The word in the header menu and the footer. */
  readonly menuLabel: string;
  readonly eyebrow: string;
  readonly h1: string;
  /** One line for the cards on the home page. */
  readonly summary: string;
  readonly lede: string;
  readonly sections: readonly IndustrySection[];
  readonly goodToKnow: readonly string[];
  readonly related: readonly IndustryLink[];
  readonly ctaHeading: string;
}

const COMMON_RELATED: readonly IndustryLink[] = [
  { label: 'All ZestPoint features', path: '/features' },
  { label: 'Plans and pricing', path: '/pricing' },
  { label: 'Frequently asked questions', path: '/faq' }
];

export const INDUSTRIES: readonly IndustryPage[] = [
  {
    slug: 'restaurant-pos',
    summary: 'Table service, a kitchen display, split bills, recipes and food cost, purchasing and stock control for restaurants.',
    menuLabel: 'Restaurants',
    eyebrow: 'Restaurant POS',
    h1: 'Restaurant POS system with table service and a kitchen display',
    lede:
      'ZestPoint is cloud point of sale software for restaurants. A waiter opens a bill on a table, adds items with seats and notes, and sends it: each station gets its own ticket, the kitchen works from the Kitchen Display, and the bill is paid at the till. Behind the till, recipes, stock, purchasing and the books live in the same place.',
    sections: [
      {
        heading: 'From the table to the kitchen',
        paragraphs: [
          'Set up your tables and areas once, then open a bill on any table. An item can carry options such as a double shot or extra cheese, a note for the kitchen and a seat number, and the till prices everything from the stock card, so nobody types a price.',
          'When the waiter presses Send, each preparation station, such as the kitchen, the bar or a grill, receives a ticket with only its own items. Cooks work the tickets on the Kitchen Display, and the waiter hears when an order is ready.'
        ],
        points: [
          'Table plan with areas and seats, and a QR code sticker for every table',
          'Guests can scan the code to see the menu, order, call a waiter or ask for the bill (when your plan includes table ordering); the waiter accepts the request and presses Send',
          'Split a bill onto new bills, merge bills or move a bill to another table',
          'Kitchen and bar tickets that can be printed from the phone app'
        ]
      },
      {
        heading: 'Recipes, food cost and the prep list',
        paragraphs: [
          'Give a dish a recipe of ingredients measured in grams, millilitres or each, and every sale uses them up in stock. The Food Cost screen shows what each dish costs against its price and the price that reaches your target food-cost percentage.',
          'The kitchen can record the batches it makes, ask the store for stock, write off waste with a reason, and work from a prep list. Expiry alerts warn when stock is close to its date.'
        ]
      },
      {
        heading: 'Buying, receiving and the store',
        paragraphs: [
          'A manager raises a purchase order, someone else approves it, and the supplier can open it from a link without signing in. Goods are received against the order with their expiry dates, can be put into bins, and a store keeper hands stock to the kitchen or bar on request. A cook who buys at the market records a market run.',
          'Stock can be counted on the website or on the phone, and an adjustment above the limit you set waits for a second person to approve it.'
        ]
      },
      {
        heading: 'Staff, shifts and control',
        paragraphs: [
          'Each person signs in with a staff code and PIN and sees only the screens their role allows: waiter, cashier, kitchen staff, store keeper, manager, accountant or a role you make. Every shift is started and ended on the till, a supervisor types their own code and PIN to approve a void, and every void, discount, refund and price change is written to an activity log with who did it and why.'
        ]
      }
    ],
    goodToKnow: [
      'Card and bank-transfer payments are recorded, not charged: the customer pays on your own card machine or by transfer and the cashier confirms it.',
      'Nothing reaches the kitchen until the connection is back, although cash can still be taken.',
      'Printing has been tested by computer and has not yet been tried on a real printer.',
      'There is no iPhone app yet; the phone app is for Android.'
    ],
    related: [
      { label: 'Bar POS', path: '/industries/bar-pos' },
      { label: 'Multi-branch POS', path: '/industries/multi-branch-pos' },
      ...COMMON_RELATED
    ],
    ctaHeading: 'See ZestPoint running a restaurant service'
  },
  {
    slug: 'bar-pos',
    summary: 'Tabs, Bar Orders tickets, gift cards, recipes in millilitres, stock takes and shift control for bars, lounges and nightclubs.',
    menuLabel: 'Bars and lounges',
    eyebrow: 'Bar POS',
    h1: 'Bar POS system for bars, lounges and nightclubs',
    lede:
      'ZestPoint is point of sale software for bars, lounges, nightclubs and sports bars. Open a tab, add drinks with a tap, send the order to the bar, and take payment at the till. The bar works its own tickets on the Bar Orders screen, and stock, recipes and cash are controlled in the same system.',
    sections: [
      {
        heading: 'Tabs, rounds and bills',
        paragraphs: [
          'A bill stays open on a table or a name while guests keep ordering. Items go onto the bill at the price on the stock card, a bill can be split onto new bills by item, merged with another or moved to another table, and a tip can be recorded. Guests can scan the QR code on a table to order, call a waiter or ask for the bill when your plan includes table ordering.',
          'Gift cards are sold and accepted at any branch, and customers can earn loyalty points that pay part of a later bill.'
        ]
      },
      {
        heading: 'Bar Orders: a ticket for the bar, in four steps',
        paragraphs: [
          'When a waiter sends an order, the drinks arrive on Bar Orders as a ticket that moves from New to Taken, Ready and Collected, so the bar man who takes a ticket owns it and the waiter is told when it is ready. A station can be set to take stock when the order is sent or when the bar marks it ready, and can hold a bill from being paid until the bar has finished.',
          'On the phone app the Station tab shows the same tickets for a bar hand who is on the move, and a supervisor who may approve voids can take over a ticket and hand it back.'
        ]
      },
      {
        heading: 'Stock, recipes and where the bottle went',
        paragraphs: [
          'Give a cocktail a recipe of ingredients in millilitres, grams or each and every sale uses them up in stock. Count stock on the website or on the phone, even without a signal, and the Actual Against Expected Use report shows, for each item, what sales and batches should have used, what was written off and what the stock takes found unexplained.'
        ],
        points: [
          'Purchase orders approved by a second person, goods receiving with expiry dates and supplier payments',
          'Stock adjustments with a reason, and a second person above the limit you set',
          'Loss-prevention rules that point at unusual voids, discounts and cash differences, for a person who reviews them to follow up'
        ]
      },
      {
        heading: 'Shifts, cash and trust in your staff',
        paragraphs: [
          'Whoever sells or takes orders starts a shift on the till and ends it with the cash counted. A big cash difference is reviewed by a supervisor, never by the cashier. A void of a sent item always asks a supervisor for their own code and PIN, and the Activity log shows who did what and when.'
        ]
      }
    ],
    goodToKnow: [
      'Card and bank-transfer payments are recorded, not charged: the customer pays on your own card machine or by transfer and the cashier confirms it.',
      'ZestPoint does not run promotions such as happy-hour prices yet.',
      'Loss-prevention alerts are pointers, never proof.',
      'There is no iPhone app yet; the phone app is for Android and has not yet been tried on a real phone with a real printer.'
    ],
    related: [
      { label: 'Restaurant POS', path: '/industries/restaurant-pos' },
      { label: 'Multi-branch POS', path: '/industries/multi-branch-pos' },
      ...COMMON_RELATED
    ],
    ctaHeading: 'See ZestPoint running a busy bar'
  },
  {
    slug: 'retail-pos',
    summary: 'Barcode checkout, stock cards and labels, purchase orders, customers, gift cards and tax by rate for shops and supermarkets.',
    menuLabel: 'Retail and supermarkets',
    eyebrow: 'Retail POS',
    h1: 'Retail and supermarket POS with barcode checkout and stock control',
    lede:
      'ZestPoint is point of sale and inventory management software for shops, convenience stores and supermarkets. Scan a barcode or type part of a name, take payment, and share the receipt. Behind the till are stock cards, purchase orders, goods receiving, labels, customers and reports, with stock counted on the website or on a phone.',
    sections: [
      {
        heading: 'Checkout that reads barcodes',
        paragraphs: [
          'At the till a cashier scans a barcode or types part of an item name and taps the product, and it goes onto the bill at the price on its stock card. The till keeps all of your items for working without a signal, and a cash sale is saved on the device and sent when the connection returns.',
          'A receipt can be printed, or shared by WhatsApp, e-mail, SMS or a QR code that opens a web page of the receipt. A refund asks a manager who may refund for their own code and PIN, and ZestPoint makes a slip for it.'
        ]
      },
      {
        heading: 'Stock control for every product',
        paragraphs: [
          'Each product has a stock card with its units and packages, stock group, barcode, tax rate and prices. Add many items at once from a spreadsheet file that is checked before anything is added, print shelf and barcode labels, put goods in bins, and count stock with a stock take on the website or on the phone, even without a signal.',
          'Every change to stock is written down as a movement. Expiry dates are kept when goods are received and the Stock Expiry Report lists what has expired or soon will.'
        ],
        points: [
          'Purchase orders approved by a second person, with the order shared with the supplier by a link',
          'Goods receiving against the order, returns to a supplier and supplier payments',
          'Stock adjustments with a reason, and a second person above the limit you set',
          'Consignment out, for goods sent to an agent'
        ]
      },
      {
        heading: 'Customers, loyalty and gift cards',
        paragraphs: [
          'Keep customers with their points, sell and accept gift cards at any branch, hold goods for a customer on layby, and record back orders for what is out of stock. Points and gift cards need a connection.'
        ]
      },
      {
        heading: 'Tax, shifts and reports',
        paragraphs: [
          'Set tax rates by date and by branch, let an item use a rate or be exempt, and choose whether a price includes its tax. The bill, the receipt and the Sales Tax Report show the tax rate by rate. Cashiers start and end a shift with the cash counted, and managers review the differences.'
        ]
      }
    ],
    goodToKnow: [
      'ZestPoint does not yet run promotions, show a price look-up screen, offer multi-lane checkout or read a weighing scale at the till, and there is no online store.',
      'Card and bank-transfer payments are recorded, not charged: the customer pays on your own card machine or by transfer and the cashier confirms it.',
      'A refund gives money back; it does not put the goods back in stock, which you add back with a stock adjustment.',
      'There is no iPhone app yet; the phone app is for Android.'
    ],
    related: [
      { label: 'Multi-branch POS', path: '/industries/multi-branch-pos' },
      { label: 'Restaurant POS', path: '/industries/restaurant-pos' },
      ...COMMON_RELATED
    ],
    ctaHeading: 'See ZestPoint on your shop floor'
  },
  {
    slug: 'multi-branch-pos',
    summary: 'Head office reports, central and branch prices, branch-by-branch staff access and an audit trail for businesses with several branches.',
    menuLabel: 'Multi-branch businesses',
    eyebrow: 'Multi-branch POS',
    h1: 'Multi-branch POS with head office reporting and central prices',
    lede:
      'ZestPoint is multi-branch point of sale software: one company, as many branches as you open, one set of items and rules. Head Office shows your branches side by side, sets prices and menus for the company or for one branch, and every person sees only the branches they work at.',
    sections: [
      {
        heading: 'Head Office: all your branches together',
        paragraphs: [
          'Head Office brings the reports of your branches onto one page: an overview, a side-by-side comparison and loss-prevention alerts. The owner can also follow the daily summary, the branches side by side, alerts and what waits for approval on the phone app.'
        ],
        points: [
          'Branch comparison of sales and other figures',
          'A daily summary sent to the people who should have it',
          'Notices and Android phone notifications for what needs a person'
        ]
      },
      {
        heading: 'Prices and menus, centrally',
        paragraphs: [
          'Prices and Menus shows what each item costs at each branch and why: the branch’s own price, a price list the branch uses, or the company price. You can change prices now or from a date, take an item off one branch’s till, and a price below an item’s minimum price is refused. By default only head office sets prices; a setting lets branch managers set their own branch’s prices and what it sells.'
        ]
      },
      {
        heading: 'Branches, people and rights',
        paragraphs: [
          'Add a branch and ZestPoint does not show it to existing staff until you give it to them. A window asks who works at the new branch, so a new branch never reaches people by accident. A person sees only the branch menu, reports and till of the branches they work at, and roles list exactly which screens and actions each person may use.',
          'Gift cards work at any branch, and a transfer between branches is one of the stock documents ZestPoint records.'
        ]
      },
      {
        heading: 'Control that scales',
        paragraphs: [
          'The same controls apply in every branch: two people for the risky things, a supervisor’s code and PIN for every void, a manager for refunds, an approval step for stock takes and large stock adjustments, and an activity log of who did what. Loss-prevention rules point at unusual voids, discounts and cash differences across branches.',
          'The ledger, with its profit and loss report, trial balance and balance sheet, covers the whole company. The balance sheet is management accounts, not audited statements.'
        ]
      }
    ],
    goodToKnow: [
      'Loss prevention cannot show a supervisor only the people below them, because ZestPoint has no record of who reports to whom.',
      'A role changed while someone is connected reaches their live connection when it reconnects, within about 15 minutes.',
      'Card and bank-transfer payments are recorded, not charged.',
      'The phone app is for Android; there is no iPhone app yet.'
    ],
    related: [
      { label: 'Restaurant POS', path: '/industries/restaurant-pos' },
      { label: 'Retail and supermarket POS', path: '/industries/retail-pos' },
      ...COMMON_RELATED
    ],
    ctaHeading: 'See how ZestPoint runs several branches'
  }
];

export function industryBySlug(slug: string): IndustryPage | undefined {
  return INDUSTRIES.find((i) => i.slug === slug);
}

/** The visible words of an industry page, in reading order (used to count them in tests). */
export function industryPlainText(i: IndustryPage): string {
  return [i.h1, i.lede, ...i.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.points ?? [])]), ...i.goodToKnow].join(' ');
}
