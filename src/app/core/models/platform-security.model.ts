/**
 * The operators' sign-in steps, their own account security and the audit trail (operator security programme, work packages 2 to 4; backend ZestPoint.Data/ViewModel/PlatformSignInModels.cs,
 * PlatformSecurityModels.cs and PlatformAuditModels.cs; backend architecture.md section 90). Contract parity (constitution Article 4): a change there is made here in the same change.
 * Nothing in these shapes is a secret that outlives the screen: the authenticator's secret and the recovery codes arrive once and are shown once.
 */

import type { PlatformSessionDto } from './subscription.model';

// ---- The sign-in, step by step --------------------------------------------------------------------------------------------------------------

/** The names a step has on the wire (the `step` field of every answer of the sign-in). */
export type PlatformSignInStepName = 'change_password' | 'enrolment_code' | 'enrol_factor' | 'recovery_codes' | 'second_factor';

/** The kinds of second step as they are written in a request: an authenticator app (`totp`), one recovery code, or a code sent to the operator's e-mail address (`email`). */
export type PlatformSecondFactorKind = 'totp' | 'recovery' | 'email';

/** One of the operator's second steps as the sign-in lists it. An `email` one carries `emailHint`: the address with most of it hidden (`a***@e***.com`), never the address. */
export interface PlatformFactorHintDto { kind: string; label: string; emailHint?: string | null }

/** The answer of asking for an e-mailed code at the second step (the ticket is not used up by it): where it went (hidden), when it stops working and from when another may be asked for. */
export interface PlatformEmailCodeSentDto { emailHint: string; expiresAtUtc: string; resendAfterUtc: string }

/** What the sign-in asks for next. `ticket` is the credential of the next call: opaque, usable once, valid for ten minutes, kept in memory only. */
export interface PlatformSignInStepDto {
  step: PlatformSignInStepName;
  ticket: string;
  /** `second_factor`: the operator's enrolled second steps (and, when the server offers it, the e-mailed code). `enrolment_code` carries none. */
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

export interface PlatformOwnFactorDto {
  id: string;
  kind: string;
  label: string;
  createdAtUtc: string;
  lastUsedAtUtc: string | null;
  /** False for a second step the server keeps but does not use now (see `notInUseReason`). Absent on an older server: treat as in use. */
  effective?: boolean;
  /** Why it is not in use: `administrator` (an Administrator never uses the e-mailed code), `no_authenticator` (it only goes with an authenticator app) or `cannot_be_read`. */
  notInUseReason?: string | null;
}

export interface PlatformOwnSessionDto {
  id: string;
  ipAddress: string | null;
  /** As the browser sent it. */
  userAgent: string | null;
  /** How they proved who they are: `pwd`, `pwd,otp`, `pwd,rec` or `pwd,mail`; null for a sign-in made before the second step existed. */
  amr: string | null;
  signedInAtUtc: string;
  lastSeenAtUtc: string | null;
  /** The sign-in this very request belongs to. */
  current: boolean;
}

export interface PlatformOfferedKindsDto { totp: boolean; passkey: boolean; email: boolean }

/** Whether this operator may set up the e-mailed code now. `reason` (when not offered): `administrator`, `no_authenticator`, `blocked`, `not_delivering` or `already_set_up`; `message` is the server's own sentence about it. */
export interface PlatformEmailOfferDto {
  offered: boolean;
  reason?: string | null;
  message?: string | null;
  /** When `reason` is `blocked`: until when. */
  blockedUntilUtc?: string | null;
  /** The address with most of it hidden, never the address. */
  emailHint: string;
}

/** The address list as the host holds it, in words the screen can show. `entries` is a count only: the list itself is never sent. The screen cannot change it: it is a setting of the server. */
export interface PlatformAllowListDto {
  mode: 'off' | 'report_only' | 'enforcing';
  yourAddress?: string | null;
  yourAddressAllowed?: boolean | null;
  entries: number;
}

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
  /** True when the server can send an e-mail to operators now (a sending service is set up and its link address is known). Absent on an older server. */
  emailDelivers?: boolean;
  emailOffer?: PlatformEmailOfferDto;
  allowList?: PlatformAllowListDto;
  /** Administrators only (absent for everyone else). True while the host's address list only reports and does not refuse. */
  allowListReportOnly?: boolean;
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

/** Setting up the e-mailed code, part one: the code is on its way to the address (hidden). The ticket is kept in memory and goes back with the code. */
export interface PlatformEmailBeginDto { ticket: string; emailHint: string; expiresAtUtc: string }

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
