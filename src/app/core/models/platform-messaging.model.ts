/**
 * The operator console's e-mail screen: which mail account or mail service carries ZestPoint's mail, ZestPoint's own mail queue and what gave up.
 * Wire contract of the backend's `api/v1/platform/messaging` (ZestPoint.Service/Services/Mail/OperatorModels.cs, backend architecture.md section 78). Enums travel as their string names.
 * Mirrors that file, keep in sync (constitution Article 4). Nothing here ever holds a secret that is read back: a secret is shown as a mask, and one that is typed travels only in `secrets` of a request.
 */

import type { PagedResult } from './staff.model';

export type { PagedResult };

export type MailChannelName = 'InApp' | 'Email' | 'Sms' | 'WhatsApp' | 'Push';
export type ProviderRole = 'None' | 'Primary' | 'Fallback';
export type ProviderState = 'Verified' | 'Untested' | 'Failing' | 'Unusable' | 'Incomplete' | 'Disabled';
/** Where the value in force comes from: typed on the screen (wins), the server's own settings, the kind's default, or nowhere. */
export type FieldSource = 'None' | 'Host' | 'Screen' | 'Default';
export type ProviderOrigin = 'Host' | 'Added';
export type ProviderChangeMode = 'Immediate' | 'Approval' | 'Delay';
export type ProviderChangeStatus = 'Pending' | 'Applied' | 'Cancelled' | 'Rejected' | 'Expired' | 'Failed';
export type ProviderChangeKind = 'activate' | 'make-fallback' | 'swap' | 'disable' | 'credentials';
export type PlatformMessageStatus = 'Queued' | 'Sent' | 'Failed' | 'Cancelled';
export type MessagePriorityName = 'High' | 'Normal' | 'Bulk';
export type ProviderOutcomeKind = 'Sent' | 'Throttled' | 'RejectedProvider' | 'RejectedRecipient' | 'Ambiguous';
/** What a test of a provider came to: the outcomes above, or why nothing was tried. */
export type TestOutcome = ProviderOutcomeKind | 'NotConfigured' | 'BlockedByGuard';
export type EmailMode = 'Live' | 'AllowList' | 'Off';
/** The reasons a company's failed e-mail can be put back in the queue for. */
export type RequeueErrorClass = 'provider' | 'not-configured';

export interface FieldSpecDto {
  readonly key: string;
  readonly label: string;
  readonly secret: boolean;
  readonly required: boolean;
  readonly help: string | null;
  readonly default: string | null;
  readonly options: readonly string[] | null;
}

export interface ProviderKindDto {
  readonly kind: string;
  readonly label: string;
  readonly channel: MailChannelName;
  readonly fields: readonly FieldSpecDto[];
  readonly defaultRatePerMinute: number;
  readonly defaultDailyCap: number | null;
  readonly setupHint: string;
  /** False for a kind that sends nothing real (capture): it exists on a development or test server only. */
  readonly isReal: boolean;
}

export interface SealedUnderKeyDto { readonly keyId: string; readonly count: number; readonly isCurrent: boolean }

export interface VaultStatusDto {
  /** A current credential key is set: a secret can be stored on the screen. False: the server's own settings only. */
  readonly configured: boolean;
  readonly currentKeyId: string | null;
  readonly keyIds: readonly string[];
  /** What is wrong with the key settings, in words and never with a value. */
  readonly problems: readonly string[];
  /** One line on how to make a key (a command; never a key). */
  readonly keyHint: string;
  readonly sealedUnderKey: readonly SealedUnderKeyDto[];
  readonly unopenable: number;
  readonly notUnderCurrentKey: number;
}

export interface MessagingKindsDto {
  readonly kinds: readonly ProviderKindDto[];
  readonly vault: VaultStatusDto;
  readonly emailMode: EmailMode;
  readonly allowList: readonly string[];
}

export interface ProviderFieldDto {
  readonly key: string;
  readonly label: string;
  readonly secret: boolean;
  readonly isSet: boolean;
  readonly source: FieldSource;
  /** The value of a setting that is not a secret. Never set for a secret. */
  readonly value: string | null;
  /** For a secret that is set: bullets (plus the last four characters of a long key). Never the secret. */
  readonly mask: string | null;
  /** The server's own settings hold a value for it, so "put the server's value back" is possible. */
  readonly hostHasValue: boolean;
}

export interface ProviderDto {
  readonly id: string;
  readonly channel: MailChannelName;
  readonly kind: string;
  readonly kindLabel: string;
  readonly slug: string;
  readonly name: string;
  readonly origin: ProviderOrigin;
  readonly enabled: boolean;
  readonly role: ProviderRole;
  readonly state: ProviderState;
  readonly isReal: boolean;
  /** Send it back when editing (`ifVersion`): the edit is refused if somebody else changed the provider first. */
  readonly version: string;
  readonly verifiedAtUtc: string | null;
  readonly lastTestAtUtc: string | null;
  readonly lastTestOutcome: string | null;
  readonly lastSuccessAtUtc: string | null;
  readonly lastFailureAtUtc: string | null;
  readonly lastFailureCode: string | null;
  readonly lastFailureDetail: string | null;
  /** Set while the provider is paused after repeated failures. */
  readonly failingUntilUtc: string | null;
  readonly acceptedToday: number;
  readonly ratePerMinute: number;
  readonly dailyCap: number | null;
  readonly limitsAreDefault: boolean;
  readonly fields: readonly ProviderFieldDto[];
  readonly missingFields: readonly string[];
  readonly unopenableFields: readonly string[];
  /** A change that has not taken effect yet concerns this provider. */
  readonly hasPendingChange: boolean;
}

export interface RoutingDto {
  readonly channel: MailChannelName;
  readonly primaryProviderId: string | null;
  readonly fallbackProviderId: string | null;
  readonly changedAtUtc: string | null;
  readonly changedBy: string | null;
  /** This server can send on the channel today. */
  readonly delivers: boolean;
  /** The server's own settings are used alone: the providers and routing in the database are ignored. */
  readonly forcedFromHost: boolean;
}

export interface ProviderChangeDto {
  readonly id: string;
  readonly kind: ProviderChangeKind;
  readonly providerId: string | null;
  readonly providerName: string | null;
  readonly summary: string;
  /** For a credentials change: the NAMES of the settings it sets and clears. */
  readonly fieldsSet: readonly string[];
  readonly fieldsCleared: readonly string[];
  readonly requestedBy: string;
  readonly requestedAtUtc: string;
  readonly mode: ProviderChangeMode;
  /** For a change that waits: when it takes effect unless it is cancelled. */
  readonly applyAfterUtc: string | null;
  readonly expiresAtUtc: string;
  readonly status: ProviderChangeStatus;
  readonly decidedBy: string | null;
  readonly decidedAtUtc: string | null;
  readonly result: string | null;
  readonly canApprove: boolean;
  readonly canCancel: boolean;
  readonly canReject: boolean;
}

export interface ProvidersDto {
  readonly routing: RoutingDto;
  readonly providers: readonly ProviderDto[];
  readonly vault: VaultStatusDto;
  /** Changes waiting for a decision, then the most recent decided ones. */
  readonly changes: readonly ProviderChangeDto[];
  readonly emailMode: EmailMode;
  readonly anotherAdministratorExists: boolean;
}

/** What an action on a provider did: it took effect, or it is waiting for approval or for its wait to end. */
export interface ProviderActionResultDto {
  readonly applied: boolean;
  readonly pending: boolean;
  readonly provider: ProviderDto | null;
  readonly change: ProviderChangeDto | null;
  readonly routing: RoutingDto;
}

export interface ProviderTestResultDto {
  readonly ok: boolean;
  readonly outcome: TestOutcome;
  readonly errorCode: string | null;
  /** What the provider said, cleaned of every secret and address, or the reason it was not tried. */
  readonly detail: string | null;
  readonly durationMs: number;
  /** The message went to this address only: the signed-in operator's own, masked. */
  readonly sentTo: string;
  /** The settings that were tested are now marked as proved (a test of the saved settings only). */
  readonly verified: boolean;
  /** Proof of a passing test of exactly these settings, good for 15 minutes. Sent back with the edit; not a secret, but it is kept in memory only. */
  readonly testToken: string | null;
  readonly testTokenExpiresAtUtc: string | null;
}

// ---- requests -------------------------------------------------------------------------------------------------------

/** Typed settings: `set` holds the settings that are not secrets, `secrets` the ones that are (write-only: never read back, never kept). */
export interface AddProviderRequest {
  kind: string;
  name: string;
  slug?: string | null;
  set: Record<string, string | null>;
  secrets: Record<string, string>;
  ratePerMinute?: number | null;
  dailyCap?: number | null;
  password: string;
}

export interface EditProviderRequest {
  ifVersion: string;
  name?: string | null;
  set?: Record<string, string | null>;
  secrets?: Record<string, string>;
  clear?: string[];
  /** 0 puts the kind's own default back. */
  ratePerMinute?: number | null;
  dailyCap?: number | null;
  testToken?: string | null;
  password?: string | null;
}

export interface TestProviderRequest {
  set?: Record<string, string | null>;
  secrets?: Record<string, string>;
  clear?: string[];
}

export interface StepUpRequest { password: string }

export interface RequeueRequest {
  fromUtc?: string | null;
  toUtc?: string | null;
  errorClass?: RequeueErrorClass | null;
  tenantId?: string | null;
  password: string;
}

// ---- delivery -------------------------------------------------------------------------------------------------------

export interface QueueCountsDto {
  readonly queued: number;
  readonly queuedHigh: number;
  readonly queuedNormal: number;
  readonly queuedBulk: number;
  readonly sentToday: number;
  /** Tries (not messages) that were refused or that may have gone astray since 00:00 UTC. */
  readonly failedAttemptsToday: number;
  readonly failed: number;
  readonly cancelled: number;
  /** How long the oldest message that is due has been waiting, in seconds. Null when nothing is due. */
  readonly oldestDueAgeSeconds: number | null;
}

export interface ProviderUsageDto {
  readonly providerId: string;
  readonly slug: string;
  readonly name: string;
  readonly role: ProviderRole;
  readonly acceptedToday: number;
  readonly dailyCap: number | null;
  readonly ratePerMinute: number;
  readonly circuitOpenUntilUtc: string | null;
}

export interface DeadLettersDto {
  /** ZestPoint's own e-mails that failed or were too old. */
  readonly platformMessages: number;
  /** Companies' e-mails (their Messages screen) that failed. */
  readonly companyMessages: number;
  /** Companies' plan notices that used up their tries and were not dismissed. */
  readonly notices: number;
  readonly total: number;
}

export interface DeliverySummaryDto {
  readonly queue: QueueCountsDto;
  readonly providers: readonly ProviderUsageDto[];
  readonly deadLetters: DeadLettersDto;
  readonly delivers: boolean;
}

export interface DeliveryMessageDto {
  readonly id: string;
  readonly kind: string;
  readonly status: PlatformMessageStatus;
  readonly priority: MessagePriorityName;
  /** The address, masked (a***@example.com). */
  readonly to: string;
  readonly tenantId: string | null;
  readonly companyName: string | null;
  readonly attempts: number;
  readonly createdAtUtc: string;
  readonly availableAtUtc: string;
  readonly sentAtUtc: string | null;
  readonly expiresAtUtc: string | null;
  readonly lastError: string | null;
  readonly providerId: string | null;
  readonly providerName: string | null;
  readonly sensitive: boolean;
  /** It is being sent at this moment. */
  readonly inFlight: boolean;
  /** Resend is possible: it failed and its body was not removed. */
  readonly canResend: boolean;
  readonly canCancel: boolean;
}

export interface DeliveryAttemptDto {
  readonly atUtc: string;
  readonly providerId: string | null;
  readonly providerName: string | null;
  readonly attemptNo: number;
  readonly outcome: ProviderOutcomeKind;
  readonly errorCode: string | null;
  readonly detail: string | null;
  readonly durationMs: number;
}

export interface DeliveryMessageDetailDto {
  readonly message: DeliveryMessageDto;
  /** The subject and the body, only for a message that holds no secret and only for an operator who may manage e-mail. */
  readonly subject: string | null;
  readonly body: string | null;
  readonly attempts: readonly DeliveryAttemptDto[];
}

export interface CompanyFailureDto {
  readonly id: string;
  readonly tenantId: string;
  readonly companyName: string;
  readonly template: string;
  /** Masked. Never the whole address, never the body. */
  readonly to: string;
  readonly error: string | null;
  /** "provider", "not-configured", "expired", "recipient", "guard" or "other": only "provider" and "not-configured" can be put back in the queue. */
  readonly errorClass: string;
  readonly attempts: number;
  readonly createdAtUtc: string;
  readonly failedAtUtc: string | null;
  readonly canRequeue: boolean;
}

export interface CompanyFailureGroupDto {
  readonly tenantId: string;
  readonly companyName: string;
  readonly errorClass: string;
  readonly count: number;
  readonly oldestUtc: string | null;
  readonly newestUtc: string | null;
}

export interface CompanyFailuresDto {
  readonly groups: readonly CompanyFailureGroupDto[];
  readonly items: readonly CompanyFailureDto[];
  readonly total: number;
  /** More failed messages exist than were looked at: the groups and the list cover the newest ones. */
  readonly truncated: boolean;
}

export interface RequeuedCompanyDto { readonly tenantId: string; readonly companyName: string; readonly count: number }
export interface RequeueResultDto { readonly count: number; readonly companies: readonly RequeuedCompanyDto[] }

export interface NoticeDeadLetterDto {
  readonly id: string;
  readonly tenantId: string;
  readonly companyName: string;
  readonly type: string;
  readonly title: string | null;
  readonly attempts: number;
  readonly lastError: string | null;
  readonly createdAtUtc: string;
}

export interface ResealResultDto {
  /** Saved secrets and secrets in waiting changes that are now under the current key. */
  readonly resealed: number;
  /** Secrets that could not be moved (their key is not in this server's key ring). */
  readonly failed: number;
  readonly vault: VaultStatusDto;
}
