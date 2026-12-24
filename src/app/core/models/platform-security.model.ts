/**
 * The operators' sign-in steps, their own account security and the audit trail (operator security programme, work packages 2 to 4; backend ZestPoint.Data/ViewModel/PlatformSignInModels.cs,
 * PlatformSecurityModels.cs and PlatformAuditModels.cs; backend architecture.md section 90). Contract parity (constitution Article 4): a change there is made here in the same change.
 * Nothing in these shapes is a secret that outlives the screen: the authenticator's secret and the recovery codes arrive once and are shown once.
 */

import type { PlatformSessionDto } from './subscription.model';

// ---- The sign-in, step by step --------------------------------------------------------------------------------------------------------------

/** The names a step has on the wire (the `step` field of every answer of the sign-in). */
export type PlatformSignInStepName = 'change_password' | 'enrol_factor' | 'recovery_codes' | 'second_factor';

/** The kinds of second step as they are written in a request: an authenticator app (`totp`) or one recovery code. */
export type PlatformSecondFactorKind = 'totp' | 'recovery';

export interface PlatformFactorHintDto { kind: string; label: string }

/** What the sign-in asks for next. `ticket` is the credential of the next call: opaque, usable once, valid for ten minutes, kept in memory only. */
export interface PlatformSignInStepDto {
  step: PlatformSignInStepName;
  ticket: string;
  /** `second_factor`: the operator's enrolled second steps. */
  factors?: PlatformFactorHintDto[];
  /** `second_factor` and `enrol_factor`: what the server accepts here. */
  allowedKinds?: string[];
  /** `enrol_factor` once the set-up was started: the key to type into an app that cannot read the picture. */
  secret?: string;
  /** `enrol_factor` once the set-up was started: what the picture (QR code) holds. */
  otpauthUri?: string;
  /** `recovery_codes`: the ten codes, shown this once. */
  recoveryCodes?: string[];
}

/** One answer of the sign-in as the screens use it: either a step still to take, or the finished session. */
export type PlatformSignInAnswer =
  | { readonly kind: 'step'; readonly next: PlatformSignInStepDto }
  | { readonly kind: 'signed_in'; readonly session: PlatformSessionDto };

// ---- The operator's own account security ----------------------------------------------------------------------------------------------------

export interface PlatformOwnFactorDto { id: string; kind: string; label: string; createdAtUtc: string; lastUsedAtUtc: string | null }

export interface PlatformOwnSessionDto {
  id: string;
  ipAddress: string | null;
  /** As the browser sent it. */
  userAgent: string | null;
  /** How they proved who they are: `pwd`, `pwd,otp` or `pwd,rec`; null for a sign-in made before the second step existed. */
  amr: string | null;
  signedInAtUtc: string;
  lastSeenAtUtc: string | null;
  /** The sign-in this very request belongs to. */
  current: boolean;
}

export interface PlatformOfferedKindsDto { totp: boolean; passkey: boolean; email: boolean }

export interface PlatformSecurityDto {
  factors: PlatformOwnFactorDto[];
  recoveryCodesLeft: number;
  sessions: PlatformOwnSessionDto[];
  passwordChangedAtUtc: string | null;
  mustChangePassword: boolean;
  /** How the server is set. */
  mode: 'strict' | 'relaxed';
  /** Until when this sign-in's recent proof lasts; null when it has none now. */
  stepUpUntilUtc: string | null;
  offeredKinds: PlatformOfferedKindsDto;
  /** Administrators only (absent for everyone else). True while the server's settings still hold the first operator's password. */
  bootstrapPasswordStillSet?: boolean;
  /** Administrators only (absent for everyone else). True while an active operator has no second step. */
  noSecondStepYet?: boolean;
}

/** What a recent proof can be given with now: `totp`, `recovery`, and `password` only on a relaxed server for an operator with no authenticator. */
export interface PlatformStepUpBeginDto { kinds: string[] }
export type PlatformStepUpKind = 'totp' | 'recovery' | 'password';
export interface PlatformStepUpVerifyRequest { kind: PlatformStepUpKind; code?: string; password?: string }
export interface PlatformStepUpResultDto { stepUpUntilUtc: string }

export interface PlatformTotpBeginDto { ticket: string; secret: string; otpauthUri: string }

/** The answer of a change the operator made to their own credentials: a fresh access token for the same sign-in, and the recovery codes when the change made some (shown once). */
export interface PlatformSecurityChangeDto { accessToken: string; accessTokenExpiresAtUtc: string; recoveryCodes?: string[] }

// ---- The audit trail --------------------------------------------------------------------------------------------------------------------------

/** What the audit screen filters by. Every field is optional; the range defaults to the last 7 days and may not span more than 90. */
export interface PlatformAuditQuery {
  /** A date (`2026-12-01`, the start of that day, UTC) or an instant. */
  from?: string;
  /** A date (the end of that day, UTC) or an instant. */
  to?: string;
  /** An operator's id, or the word `unknown` for rows that name no operator. */
  operator?: string;
  group?: string;
  action?: string;
  /** A company id: the rows whose details name it. */
  company?: string;
  text?: string;
  failures?: boolean;
  cursor?: string;
}

export interface PlatformAuditRowDto {
  id: string;
  occurredAtUtc: string;
  actorAdminId: string | null;
  actorLabel: string;
  /** The raw action name, as stored. */
  action: string;
  /** The action in plain words. */
  label: string;
  group: string;
  groupLabel: string;
  /** One line saying what happened. */
  what: string;
  ipAddress: string | null;
  /** The details as JSON text; every value that looks like a password, token, code, secret, ticket or hash is `[hidden]`. */
  details: string;
}

export interface PlatformAuditPageDto {
  items: PlatformAuditRowDto[];
  /** Send it back as `cursor` for the next 50 rows; null on the last page. */
  nextCursor: string | null;
  /** How many rows match all the filters, all pages together. */
  total: number;
  fromUtc: string;
  toUtc: string;
}

export interface PlatformAuditGroupDto { id: string; label: string }
export interface PlatformAuditActionDto { action: string; label: string; group: string; isFailure: boolean }
export interface PlatformAuditOperatorDto { id: string; label: string }

export interface PlatformAuditFiltersDto {
  groups: PlatformAuditGroupDto[];
  actions: PlatformAuditActionDto[];
  /** The operators who have a row in the range. */
  operators: PlatformAuditOperatorDto[];
  /** True when the range has rows that name no operator (so the box can offer `unknown`). */
  hasUnknown: boolean;
  fromUtc: string;
  toUtc: string;
}
