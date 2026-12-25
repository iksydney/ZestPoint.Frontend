import type { TourDefinition, TourStep } from './tours';

/**
 * The guided tours of the operator console (/platform). They are kept apart from the company tours in tours.ts on purpose: that file is read by the backend's NavigationLayoutParityTests, which
 * hold the company menu and its tours to each other, and the console's screens are not in that menu. The shape is the same (TourStep, TourDefinition, `changes` for a later version), the host that
 * draws them is the same (zp-tour-host) and so is the rule: a change to a console screen a step points at, or to what the operator guide says about it, fixes the tour in the same change, raises
 * its `version` by one and adds a `changes` entry for people who took an earlier version.
 *
 * What an operator has seen is kept on the server for their account (`/api/v1/platform/me/tours`, FND-326), so it follows the person to every browser and device. The browser's own storage is only the
 * fallback for a server that cannot be reached; what it holds is sent up once the server can be reached. e2e/platform-tour.spec.ts walks every tour here on the real screens.
 */

export const PLATFORM_EMAIL_TOUR = 'platform-email';
export const PLATFORM_SECURITY_TOUR = 'platform-security';
export const PLATFORM_AUDIT_TOUR = 'platform-audit';

/** The two boxes version 2 of the Security tour added (the e-mailed code and the address list): they are steps of the tour and the whole of what a person who took version 1 is shown. */
const SECURITY_EMAIL_STEP: TourStep = {
  id: 'email', target: '[data-testid="sec-email"]', title: 'The e-mailed code',
  body: 'An extra second step: a six-digit code sent to your e-mail address when you sign in, asked for beside your authenticator app. It never replaces the app (you need one as well), and Administrators do not use it. When you can set it up a button is here; when you cannot, this box says why in the server\'s own words.'
};
const SECURITY_ALLOWLIST_STEP: TourStep = {
  id: 'allowlist', target: '[data-testid="sec-allowlist"]', title: 'Where operators can sign in from',
  body: 'This box says whether the server limits the addresses operators can sign in from and, when it does, whether your own address is on the list. The list is a setting of the server, kept by the person who runs it: it cannot be changed on this screen.'
};

export const PLATFORM_TOURS: readonly TourDefinition[] = [
  {
    key: PLATFORM_EMAIL_TOUR, title: 'The E-mail screen', version: 1,
    steps: [
      { id: 'what', target: '[data-testid="email-help"]', title: 'ZestPoint\'s own e-mail', body: 'This screen is where you choose how ZestPoint\'s own e-mail goes out: replies to support tickets, alerts, notices to companies, sign-in links and incident notices. A provider is a mail account or a mail service. Only administrators see this screen. A company\'s own e-mail (its invitations and orders) is on that company\'s Messages screen, not here.' },
      { id: 'tabs', target: '[data-testid="email-tab-providers"]', title: 'Providers', body: 'This tab is where you set mail up: who sends it, the key that seals the passwords, the changes that are waiting, and one card for each provider.' },
      { id: 'routing', target: '[data-testid="email-routing"]', title: 'Who sends the mail', body: 'The primary provider carries the mail; the fallback, if there is one, takes over when the primary cannot send. With no primary, ZestPoint\'s own mail is not sent at all. A note here tells you when this server is set to send no real e-mail, or only to an allow-list: that is the server\'s own setting and is not changed on this screen.' },
      { id: 'add', target: '[data-testid="email-add"]', optional: true, title: 'Add a provider', body: 'Choose the kind (an SMTP mail account such as Gmail, Mailgun, Postmark, or a capture provider that keeps mail on the server and sends nothing) and the form shows that kind\'s own fields. The passwords and keys you type are masked and sealed, and are never shown again, only a mask. A new provider carries no mail: send yourself a test message from its card, and after a passing test make it primary or fallback.' },
      { id: 'changes', target: '[data-testid="email-changes"]', title: 'Why a change waits', body: 'The first provider you make primary takes effect at once. Every later change of who carries mail needs another administrator to approve it with their own password; if you are the only administrator it takes effect after 24 hours and you can cancel it until then. Open Why a change waits for the reason.' },
      { id: 'vault', target: '[data-testid="email-vault"]', title: 'The credential key', body: 'The passwords and keys typed on this screen are sealed under a key kept in the server\'s own settings. Without one, no password or key can be saved here. When a key is replaced, Re-seal moves the saved secrets to the current one.' },
      { id: 'delivery', target: '[data-testid="email-tab-delivery"]', title: 'Delivery', body: 'This tab shows what became of the mail: what is waiting, what a provider took today, what was refused, and what gave up. A red number on the tab is the count of messages that gave up. Open it to resend or cancel a message, or to put a company\'s failed e-mails back in the queue.' }
    ]
  },
  {
    key: PLATFORM_SECURITY_TOUR, title: 'Your sign-in and security', version: 2,
    changes: [{ version: 2, steps: [SECURITY_EMAIL_STEP, SECURITY_ALLOWLIST_STEP] }],
    steps: [
      { id: 'what', target: '[data-testid="sec-status"]', title: 'Your own account', body: 'This screen is about your own sign-in and nobody else\'s. The first box says how this server is set: on a strict server every operator needs a second step to sign in, and on a relaxed one a second step is asked only of operators who have set one up. It also says whether this server can set up an authenticator app, and how long ago you last confirmed it is you.' },
      { id: 'factors', target: '[data-testid="sec-factors"]', title: 'Your second step', body: 'Your second step is a code from an authenticator app on your phone, typed after your password. The apps you have set up are listed here with when each was last used. Remove takes one away; on a strict server the last one cannot be removed, because you could not sign in without it.' },
      { id: 'add', target: '[data-testid="sec-add-totp"]', title: 'Add an authenticator app', body: 'This opens a picture to scan with an authenticator app and, under it, the same key as text. Give the device a name, type the six digits the app shows now, and it is added. The first one you add also makes your ten recovery codes. Adding one needs you to confirm it is you first: the screen asks for a code (or, on a relaxed server with no app yet, your password) and carries on.' },
      SECURITY_EMAIL_STEP,
      SECURITY_ALLOWLIST_STEP,
      { id: 'recovery', target: '[data-testid="sec-recovery"]', title: 'Recovery codes', body: 'Ten single-use codes for the day you lose your phone: each takes the place of one code from the app. They are shown once, when they are made, and never again, so keep them somewhere safe. This box says how many are still unused; Make new recovery codes retires the old ones and shows ten new ones.' },
      { id: 'password', target: '[data-testid="sec-password"]', title: 'Your password', body: 'Change your password here: type the one you have now, then the new one twice (at least 12 characters). Changing it signs you out of every other place you are signed in. This one stays.' },
      { id: 'sessions', target: '[data-testid="sec-sessions"]', title: 'Where you are signed in', body: 'Every place you are signed in to the platform, with the browser, the address, how you signed in and when. Sign out ends one of them at once; Sign out everywhere else ends all but this one. If a line is not you, end it and change your password.' }
    ]
  },
  {
    key: PLATFORM_AUDIT_TOUR, title: 'The Audit trail', version: 1,
    steps: [
      { id: 'what', target: '[data-testid="audit-help"]', title: 'What operators did', body: 'The audit trail is the record of what operators did on the platform: sign-ins and security changes, adding and changing operators, billing and plans, support and people, the status page and the e-mail settings. Each row says who, what, when and from which address. It is kept for good: nothing on this screen can change or delete a row. Administrators and support leads see this screen; support agents do not.' },
      { id: 'range', target: '[data-testid="audit-from"]', title: 'The dates come first', body: 'It begins with the last seven days. Change the first and last date to look further back; one view shows at most 90 days. The list of operators in the Who box is the people who did something in the dates you chose.' },
      { id: 'filters', target: '[data-testid="audit-group"]', title: 'Narrow it down', body: 'Choose a kind of action (Sign-in, Security, Operators, Billing and plans, Support and people, Status page or E-mail) and then one action in it. You can also pick one operator, one company, search for words, or show only what went wrong, such as wrong passwords and refused sign-ins. Press Show to apply them.' },
      { id: 'table', target: '[data-testid="audit-table"]', title: 'The rows', body: 'The newest first. The line under each action says what happened in words. The time is on your clock; hold the pointer over it for the UTC time.' },
      { id: 'details', target: '[data-testid="audit-details-toggle"]', optional: true, title: 'Show details', body: 'Show details opens the row\'s own record. The server has already hidden every value that looks like a password, a code, a key or a token, so nothing secret is ever shown here.' },
      { id: 'pages', target: '[data-testid="audit-next"]', title: 'Pages and the count', body: 'Fifty rows come at a time, with a count of all that match. Older goes to older rows and Newer comes back.' },
      { id: 'export', target: '[data-testid="audit-export"]', title: 'Download as CSV', body: 'This saves the rows that match your filters as a file for a spreadsheet, up to 50,000 rows (narrow the dates if there are more). It asks you to confirm it is you first, and the server writes down that the file was made.' }
    ]
  }
];

/** The console screen each tour belongs to (the address without its query). */
const PLATFORM_TOUR_PATHS: Readonly<Record<string, string>> = {
  '/platform/email': PLATFORM_EMAIL_TOUR,
  '/platform/security': PLATFORM_SECURITY_TOUR,
  '/platform/audit': PLATFORM_AUDIT_TOUR
};

export const platformTourByKey = (key: string): TourDefinition | null => PLATFORM_TOURS.find((t) => t.key === key) ?? null;

/** The tour of the console screen at this address, if it has one. */
export function platformTourForUrl(url: string): TourDefinition | null {
  const path = url.split(/[?#]/)[0].replace(/\/+$/, '');
  const key = PLATFORM_TOUR_PATHS[path];
  return key ? platformTourByKey(key) : null;
}
