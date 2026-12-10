import {
  EmailMode, FieldSource, PlatformMessageStatus, ProviderChangeDto, ProviderChangeStatus, ProviderOutcomeKind, ProviderRole, ProviderState, ProviderTestResultDto, TestOutcome
} from '../../../core/models/platform-messaging.model';

/**
 * The classes of a badge for a state or a role. The kit's `app-badge-success|warning|danger` colour the words with the status colour, which reads a little under 4.5:1 on the light token set
 * (found by `platform-email.spec.ts`, FND-315). Here the words are the ink and the status is the border and the wash, so the chip reads in both token sets and does not lean on colour alone
 * (the words say the state too). A neutral one is the ink at a low strength.
 */
export type Tone = 'success' | 'warning' | 'danger' | 'primary' | 'neutral';

export const TONE_CLASS: Readonly<Record<Tone, string>> = {
  success: 'app-badge border border-success/60 bg-success/15 text-ink',
  warning: 'app-badge border border-warning/60 bg-warning/15 text-ink',
  danger: 'app-badge border border-danger/60 bg-danger/15 text-ink',
  primary: 'app-badge app-badge-primary',
  neutral: 'app-badge bg-ink/10 text-ink'
};

export function toneClass(tone: Tone): string {
  return TONE_CLASS[tone];
}

export const STATE_TONE: Readonly<Record<ProviderState, Tone>> = {
  Verified: 'success', Untested: 'warning', Failing: 'danger', Unusable: 'danger', Incomplete: 'warning', Disabled: 'neutral'
};

export const STATE_WORDS: Readonly<Record<ProviderState, string>> = {
  Verified: 'Tested',
  Untested: 'Not tested with its present settings',
  Failing: 'Failing',
  Unusable: 'Cannot be used',
  Incomplete: 'A setting is missing',
  Disabled: 'Switched off'
};

export const ROLE_TONE: Readonly<Record<ProviderRole, Tone>> = { Primary: 'success', Fallback: 'primary', None: 'neutral' };
export const ROLE_WORDS: Readonly<Record<ProviderRole, string>> = { Primary: 'Primary', Fallback: 'Fallback', None: 'Not in use' };

export const SOURCE_WORDS: Readonly<Record<FieldSource, string>> = { Screen: 'This screen', Host: 'Server settings', Default: 'Default', None: 'Not set' };
export const SOURCE_TONE: Readonly<Record<FieldSource, Tone>> = { Screen: 'primary', Host: 'neutral', Default: 'neutral', None: 'warning' };

export const MODE_WORDS: Readonly<Record<EmailMode, string>> = {
  Live: 'This server sends real e-mail to anyone.',
  AllowList: 'This machine sends real e-mail only to the addresses on its allow-list. With an empty list nothing real leaves. A capture provider keeps messages on the server.',
  Off: 'This machine sends no real e-mail at all. A capture provider keeps messages on the server so that the whole path can be seen working.'
};

export const MESSAGE_STATUS_WORDS: Readonly<Record<PlatformMessageStatus, string>> = { Queued: 'Waiting', Sent: 'Sent', Failed: 'Gave up', Cancelled: 'Cancelled' };
export const MESSAGE_STATUS_TONE: Readonly<Record<PlatformMessageStatus, Tone>> = { Queued: 'warning', Sent: 'success', Failed: 'danger', Cancelled: 'neutral' };

export const OUTCOME_WORDS: Readonly<Record<ProviderOutcomeKind, string>> = {
  Sent: 'Accepted', Throttled: 'Asked to slow down', RejectedProvider: 'Refused by the provider', RejectedRecipient: 'Address refused', Ambiguous: 'May have gone astray'
};

export const CHANGE_STATUS_WORDS: Readonly<Record<ProviderChangeStatus, string>> = {
  Pending: 'Waiting', Applied: 'Took effect', Cancelled: 'Withdrawn', Rejected: 'Refused', Expired: 'Dropped (nobody decided in time)', Failed: 'Could not be applied'
};
export const CHANGE_STATUS_TONE: Readonly<Record<ProviderChangeStatus, Tone>> = {
  Pending: 'warning', Applied: 'success', Cancelled: 'neutral', Rejected: 'neutral', Expired: 'neutral', Failed: 'danger'
};

/** The kinds of ZestPoint's own mail, in words. A kind the screen does not know is shown as the server names it. */
export const MAIL_KIND_WORDS: Readonly<Record<string, string>> = {
  'ticket-reply': 'Reply to a support ticket', 'support-alert': 'New-ticket alert', 'support-deadline': 'Late-reply alert', 'demo-request': 'Demo request',
  'plan-notice': 'Plan notice', 'user-reset': 'Sign-in link for a person', 'provider-change': 'E-mail setting changed', incident: 'Incident notice'
};
export const MAIL_KINDS: readonly string[] = Object.keys(MAIL_KIND_WORDS);

export const mailKindWords = (kind: string): string => MAIL_KIND_WORDS[kind] ?? kind;

export const ERROR_CLASS_WORDS: Readonly<Record<string, string>> = {
  provider: 'The mail provider failed', 'not-configured': 'E-mail was not set up', expired: 'Too old to send', recipient: 'The address was refused', guard: 'This machine may not send', other: 'Another reason'
};
export const errorClassWords = (c: string): string => ERROR_CLASS_WORDS[c] ?? c;

/** "3 min", "2 h 5 min": how long the oldest due message has waited. */
export function waitedWords(seconds: number | null): string {
  if (seconds === null) return 'Nothing is waiting';
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min`;
}

/** What a test came to, in plain words, for a provider that sends real mail or one that only keeps it. "Accepted" is never "delivered": the providers send no receipts. */
export function testWords(r: ProviderTestResultDto, isReal: boolean): string {
  const outcome: TestOutcome = r.outcome;
  switch (outcome) {
    case 'Sent':
      return isReal
        ? `The provider accepted the test message for ${r.sentTo}. Check that inbox: "accepted" means the provider took it, not that it arrived.`
        : `The test message was kept on this server for ${r.sentTo}. Nothing was sent anywhere.`;
    case 'Throttled': return 'The provider asked ZestPoint to slow down. Nothing was accepted. Try again in a moment.';
    case 'RejectedProvider': return 'The provider refused it: the account, the key or the sender address is not accepted, or the connection failed.';
    case 'RejectedRecipient': return `The provider refused your address (${r.sentTo}).`;
    case 'Ambiguous': return 'The connection was lost after the message was handed over, so it may or may not have gone. Check the inbox before you test again.';
    case 'NotConfigured': return 'A setting this provider needs has no value, so nothing was tried.';
    case 'BlockedByGuard': return 'This machine may not send real e-mail (see the notice at the top of the page), so nothing was tried.';
  }
}

/** The words that say what a change that waits needs before it takes effect. The server's own summary says what the change is. */
export function waitingWords(c: ProviderChangeDto): string {
  switch (c.mode) {
    case 'Approval': return 'Another administrator has to approve it with their own password before it takes effect. You cannot approve your own change.';
    case 'Delay': return 'You are the only administrator, so it takes effect after a wait of 24 hours unless it is cancelled first. Every administrator is told by e-mail.';
    case 'Immediate': return 'It took effect at once: no provider was carrying mail yet.';
  }
}
