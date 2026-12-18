import type { TourDefinition } from './tours';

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
  }
];

/** The console screen each tour belongs to (the address without its query). */
const PLATFORM_TOUR_PATHS: Readonly<Record<string, string>> = { '/platform/email': PLATFORM_EMAIL_TOUR };

export const platformTourByKey = (key: string): TourDefinition | null => PLATFORM_TOURS.find((t) => t.key === key) ?? null;

/** The tour of the console screen at this address, if it has one. */
export function platformTourForUrl(url: string): TourDefinition | null {
  const path = url.split(/[?#]/)[0].replace(/\/+$/, '');
  const key = PLATFORM_TOUR_PATHS[path];
  return key ? platformTourByKey(key) : null;
}
