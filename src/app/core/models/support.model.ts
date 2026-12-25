/** Support, CRM, user-care and operator contracts (ZestPoint.Data/ViewModel/SupportModels.cs). Enums travel as their string names. */

import type { PagedResult } from './staff.model';

export type { PagedResult };

export type PlatformRole = 'SupportAgent' | 'SupportLead' | 'Admin';
export type TicketStatus = 'Open' | 'AwaitingCustomer' | 'Resolved' | 'Closed';
export type TicketPriority = 'Low' | 'Normal' | 'High' | 'Urgent';
export type TicketCategory = 'Billing' | 'Technical' | 'Account' | 'HowTo' | 'Feedback' | 'Other';
export type MessageAuthorKind = 'Customer' | 'Operator' | 'System';
export type CrmStage = 'Lead' | 'Trial' | 'Onboarding' | 'Active' | 'AtRisk' | 'Churned';
export type CrmNoteKind = 'Note' | 'Call' | 'Email' | 'Meeting';

export const TICKET_STATUSES: readonly TicketStatus[] = ['Open', 'AwaitingCustomer', 'Resolved', 'Closed'];
export const TICKET_PRIORITIES: readonly TicketPriority[] = ['Low', 'Normal', 'High', 'Urgent'];
export const TICKET_CATEGORIES: readonly TicketCategory[] = ['Billing', 'Technical', 'Account', 'HowTo', 'Feedback', 'Other'];
export const CRM_STAGES: readonly CrmStage[] = ['Lead', 'Trial', 'Onboarding', 'Active', 'AtRisk', 'Churned'];
export const CRM_NOTE_KINDS: readonly CrmNoteKind[] = ['Note', 'Call', 'Email', 'Meeting'];

/** Plain labels for the screens (the wire names are CamelCase). */
export const STATUS_LABEL: Readonly<Record<TicketStatus, string>> = { Open: 'Open', AwaitingCustomer: 'Waiting for customer', Resolved: 'Resolved', Closed: 'Closed' };
export const CATEGORY_LABEL: Readonly<Record<TicketCategory, string>> = { Billing: 'Billing', Technical: 'Technical problem', Account: 'Account and access', HowTo: 'How do I...', Feedback: 'Feedback', Other: 'Other' };
export const STAGE_LABEL: Readonly<Record<CrmStage, string>> = { Lead: 'Lead', Trial: 'Trial', Onboarding: 'Onboarding', Active: 'Active', AtRisk: 'At risk', Churned: 'Churned' };
export const ROLE_LABEL: Readonly<Record<PlatformRole, string>> = { SupportAgent: 'Support agent', SupportLead: 'Support lead', Admin: 'Administrator' };

/** What an operator may do. Mirrors ZestPoint.Data/Authorization/PlatformPermissions.cs; the server re-checks every request. */
export const PLATFORM_PERMISSIONS = {
  TICKETS_VIEW: 'platform.tickets.view',
  TICKETS_REPLY: 'platform.tickets.reply',
  TICKETS_MANAGE: 'platform.tickets.manage',
  CRM_VIEW: 'platform.crm.view',
  CRM_WRITE: 'platform.crm.write',
  CRM_MANAGE: 'platform.crm.manage',
  USERS_VIEW: 'platform.users.view',
  USERS_MANAGE: 'platform.users.manage',
  BILLING_MANAGE: 'platform.billing.manage',
  OPERATORS_MANAGE: 'platform.operators.manage',
  STATUS_MANAGE: 'platform.status.manage',
  AUDIT_VIEW: 'platform.audit.view', // the audit trail of what operators did: Administrators and support leads (mirrors PlatformPermissions.AuditView)
  /** The e-mail providers (masked), their health, ZestPoint's own mail queue and what gave up. Administrators only. */
  EMAIL_VIEW: 'platform.email.view',
  /** Add, edit, test, switch, disable and delete providers; re-seal; resend, cancel, requeue and dismiss. Administrators only. */
  EMAIL_MANAGE: 'platform.email.manage'
} as const;

export interface CreateTicketRequest { subject: string; category: TicketCategory; priority: TicketPriority; body: string; idempotencyKey?: string | null }
export interface TicketReplyRequest { body: string; idempotencyKey?: string | null }

export interface TicketMessageDto {
  id: string;
  authorKind: MessageAuthorKind;
  authorName: string;
  body: string;
  isInternal: boolean;
  createdAtUtc: string;
  /** Operators only. */
  emailStatus: string | null;
}

export interface TicketListItemDto {
  id: string;
  number: number;
  subject: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  requesterName: string;
  createdAtUtc: string;
  lastActivityAtUtc: string;
  tenantId: string | null;
  companyName: string | null;
  companySlug: string | null;
  assignedToAdminId: string | null;
  assignedToName: string | null;
  /** When the company's plan promises a first reply by (inside its support hours). Null: the plan makes no promise. Stays as a record once answered. */
  respondByUtc: string | null;
  /** No reply yet and past the promised time. */
  late: boolean;
  /** Once answered: was the first reply inside the promised time. Null while unanswered or when nothing was promised. */
  answeredOnTime: boolean | null;
}

export interface TicketDetailDto {
  ticket: TicketListItemDto;
  requesterEmail: string | null;
  firstResponseAtUtc: string | null;
  resolvedAtUtc: string | null;
  closedAtUtc: string | null;
  rowVersion: string;
  messages: TicketMessageDto[];
}

export interface AssignTicketRequestDto { adminId: string | null }
export interface PlatformTicketReplyRequest { body: string; internal: boolean; setStatus?: TicketStatus | null; idempotencyKey?: string | null }

/** The named contact a company's plan gives it. */
export interface SupportContactDto { name: string; email: string | null; phone: string | null }

/** What a company's plan promises about support (the company's Support screen shows it). */
export interface SupportPromiseDto {
  planName: string;
  /** Minutes to a first reply, counted inside the support hours. Null: no promise. */
  normalMinutes: number | null;
  urgentMinutes: number | null;
  /** The hours the minutes are counted in, in words. */
  hours: string;
  hasNamedContact: boolean;
  contact: SupportContactDto | null;
}

export interface ResponseReportRowDto {
  plan: string;
  operator: string;
  tickets: number;
  answeredOnTime: number;
  answeredLate: number;
  /** No answer yet and already past the time promised. */
  stillLate: number;
  averageFirstResponseMinutes: number | null;
}

export interface ResponseReportDto {
  month: string;
  rows: ResponseReportRowDto[];
  tickets: number;
  answeredOnTime: number;
  answeredLate: number;
  stillLate: number;
  withoutPromise: number;
}

export interface SupportSummaryDto { open: number; awaitingCustomer: number; unassigned: number; urgent: number; myOpen: number; emailConfigured: boolean }

export interface CrmNoteDto { id: string; kind: CrmNoteKind; body: string; authorName: string; createdAtUtc: string }

export interface CrmProfileDto {
  tenantId: string;
  stage: CrmStage;
  ownerAdminId: string | null;
  ownerName: string | null;
  tags: string[];
  nextFollowUpUtc: string | null;
  rowVersion: string;
  notes: CrmNoteDto[];
  openTickets: number;
}

export interface SaveCrmProfileRequest { stage: CrmStage; ownerAdminId: string | null; tags: string[]; nextFollowUpUtc: string | null; rowVersion: string | null }

export interface CrmListItemDto {
  tenantId: string;
  name: string;
  slug: string;
  stage: CrmStage;
  ownerName: string | null;
  tags: string[];
  nextFollowUpUtc: string | null;
  openTickets: number;
  planCode: string | null;
  subscriptionStatus: string | null;
  dateCreated: string;
}

export type MembershipStatus = 'Invited' | 'Active' | 'Deactivated';

export interface PlatformUserListItemDto {
  membershipId: string;
  tenantId: string;
  companyName: string;
  companySlug: string;
  displayName: string;
  email: string | null;
  staffCode: string;
  status: MembershipStatus;
  isOwner: boolean;
  roles: string[];
  activeSessions: number;
  locked: boolean;
  lastSeenAtUtc: string | null;
}

export type PlatformUserAction = 'deactivate' | 'reactivate' | 'unlock' | 'revoke-sessions' | 'send-reset';

export interface PlatformUserActionResultDto { user: PlatformUserListItemDto; message: string }

export interface PlatformOperatorDto { id: string; displayName: string; email: string; role: PlatformRole; isActive: boolean; lastLoginAtUtc: string | null }
/** One second step of another operator, as an Administrator sees it in the operators list: what it is and when it was used, never an id that opens anything and never a secret. */
export interface PlatformOperatorFactorDto { kind: string; label: string; createdAtUtc: string; lastUsedAtUtc: string | null }
/** A row of the operators list (`GET platform/operators`): the operator and what the screen needs about their sign-in. The list of people a ticket may go to answers with the plain PlatformOperatorDto. */
export interface PlatformOperatorListItemDto extends PlatformOperatorDto {
  /** The operator must choose a new password at the next sign-in (on a server set to strict). */
  mustChangePassword: boolean;
  /** Locked out now: the account's own counter, or the operator from one address. */
  locked: boolean;
  /** The operator has never signed in. */
  waitingForFirstSignIn: boolean;
  factors: PlatformOperatorFactorDto[];
  /** The password an Administrator handed over stops working at this moment if the operator has not chosen their own by then (a server set to strict enforces it). Absent or null: none is waiting. */
  initialPasswordExpiresAtUtc?: string | null;
  /** A link to choose a password was e-mailed and has not been used or run out. */
  resetPending?: boolean;
  /** An Administrator reset the operator's second step and the one-time set-up code has not been used or run out. */
  factorsResetPending?: boolean;
}
/** How a new operator gets in: with a password the Administrator types and hands over (`password`, the call as it always was) or with an e-mailed link to choose their own (`link`). */
export type OperatorDelivery = 'password' | 'link';
export interface CreateOperatorRequest { displayName: string; email: string; role: PlatformRole; initialPassword?: string; delivery?: OperatorDelivery }
/** The answer of resetting an operator's second step: the one-time set-up code (shown once; keep it on the screen only while the dialog is open), when it runs out, and the operator's row as it is now. */
export interface PlatformFactorsResetDto { enrolmentCode: string; expiresAtUtc: string; operator: PlatformOperatorListItemDto }
export interface UpdateOperatorRequest { role: PlatformRole; isActive: boolean }
