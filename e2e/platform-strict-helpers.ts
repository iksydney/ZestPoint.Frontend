import { Page, expect } from '@playwright/test';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STRICT_API_PORT, STRICT_BOOTSTRAP, strictRunId } from './strict-e2e-stack';
import { TotpPhone } from './totp';

/**
 * What the Strict sign-in specs need that is not a browser: the stack's Administrator (the operator the server made from its own settings, taken through the whole sign-in once, in the global setup),
 * and a way to make every other operator a spec needs, in the state it needs: brand new (a handed-over password, nothing set up) or ready (own password, an authenticator app, recovery codes).
 * Everything here talks to the API directly with plain HTTP, the way a script would, and plays the part of the phone with e2e/totp.ts. The Administrator's access token and what is left of their
 * recovery codes are kept in a small file for the run (they are secrets of a throw-away database only), because the global setup and the spec workers are different processes.
 */
export const STRICT_ADMIN_PASSWORD = 'Strict-Admin-Passw0rd-1!';
export const API = `http://localhost:${STRICT_API_PORT}`;

export interface ApiResult<T = unknown> { status: number; ok: boolean; body: { result?: T; message?: string; code?: string; errors?: Record<string, string[]> } }

/** One call to the API, with the answer's status and body (a refusal is an answer here, not a throw: the specs look at it). */
export async function call<T = unknown>(method: string, path: string, body?: unknown, token?: string): Promise<ApiResult<T>> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let parsed: ApiResult<T>['body'] = {};
  try { parsed = text ? JSON.parse(text) : {}; } catch { parsed = { message: text }; }
  return { status: response.status, ok: response.ok, body: parsed };
}

interface StepBody { step: string; ticket?: string; secret?: string; recoveryCodes?: string[]; accessToken?: string; id?: string }

/** The result of taking a sign-in to its end through the API. */
export interface Finished {
  token: string;
  /** The operator's own id (the id of the operator in the operators list). */
  id: string;
  /** The authenticator app the sign-in set up (absent when the operator signed in with one they already had). */
  phone?: TotpPhone;
  /** The recovery codes the set-up showed (absent when none were made). */
  recoveryCodes?: string[];
}

function must<T>(r: ApiResult<T>, what: string): T {
  if (!r.ok) throw new Error(`${what} failed: ${r.status} ${r.body.message ?? ''}`);
  return r.body.result as T;
}

/**
 * Signs an operator in through every step the server asks for, doing what the person would: choosing the new password it asks for, setting up an authenticator app (kept as `phone`), storing the
 * recovery codes, or giving a code from the phone they already have. `newPassword` is needed when the server asks for one.
 */
export async function signInToTheEnd(email: string, password: string, options: { newPassword?: string; phone?: TotpPhone; label?: string } = {}): Promise<Finished> {
  let step = must(await call<StepBody>('POST', '/api/v1/platform/auth/login', { email, password }), 'the sign-in');
  let phone = options.phone;
  let recoveryCodes: string[] | undefined;
  for (let guard = 0; guard < 8; guard++) {
    switch (step.step) {
      case 'signed_in':
        return { token: step.accessToken!, id: step.id!, phone, recoveryCodes };
      case 'change_password': {
        if (!options.newPassword) throw new Error('the server asked for a new password and none was given');
        step = must(await call<StepBody>('POST', '/api/v1/platform/auth/change-password', { ticket: step.ticket, newPassword: options.newPassword }), 'choosing the new password');
        break;
      }
      case 'enrol_factor': {
        const begun = must(await call<StepBody>('POST', '/api/v1/platform/auth/enrol/totp/begin', { ticket: step.ticket }), 'starting the set-up');
        phone = new TotpPhone(begun.secret!);
        step = must(await call<StepBody>('POST', '/api/v1/platform/auth/enrol/totp/confirm', { ticket: begun.ticket, code: await phone.next(), label: options.label ?? 'Test phone' }), 'confirming the app');
        break;
      }
      case 'recovery_codes': {
        recoveryCodes = step.recoveryCodes;
        step = must(await call<StepBody>('POST', '/api/v1/platform/auth/enrol/acknowledge', { ticket: step.ticket }), 'storing the recovery codes');
        break;
      }
      case 'second_factor': {
        if (!phone) throw new Error('the server asked for a second step and there is no phone');
        step = must(await call<StepBody>('POST', '/api/v1/platform/auth/second-factor/verify', { ticket: step.ticket, kind: 'totp', code: await phone.next() }), 'the second step');
        break;
      }
      default: throw new Error(`an unknown step: ${step.step}`);
    }
  }
  throw new Error('the sign-in did not end');
}

// ---- The Administrator of the stack ------------------------------------------------------------------------------------------------------------

interface AdminState { token: string; recoveryCodes: string[]; id: string; secret: string; lastStep: number }
const statePath = (): string => join(tmpdir(), `zestpoint-strict-e2e-${strictRunId()}.json`);

export function readAdmin(): AdminState {
  if (!existsSync(statePath())) throw new Error('the stack\'s Administrator has not been prepared (the global setup of playwright.strict.config.ts does it)');
  return JSON.parse(readFileSync(statePath(), 'utf8')) as AdminState;
}
const writeAdmin = (s: AdminState): void => writeFileSync(statePath(), JSON.stringify(s));
export function forgetAdmin(): void { rmSync(statePath(), { force: true }); }

/**
 * The next code of the Administrator's phone. The count of the codes already used is kept with the rest of the Administrator's state, so that the global setup, every spec and every helper share one
 * phone (the server accepts a code from one authenticator once only).
 */
export async function adminCode(): Promise<string> {
  const state = readAdmin();
  const phone = new TotpPhone(state.secret, state.lastStep);
  const code = await phone.next();
  writeAdmin({ ...readAdmin(), lastStep: phone.lastStep });
  return code;
}

/** Takes the operator the server made from its own settings through their whole first sign-in and keeps what the specs need of it. Called once, by the global setup. */
export async function prepareAdmin(): Promise<void> {
  const done = await signInToTheEnd(STRICT_BOOTSTRAP.email, STRICT_BOOTSTRAP.password, { newPassword: STRICT_ADMIN_PASSWORD, label: 'Stack admin phone' });
  writeAdmin({ token: done.token, recoveryCodes: done.recoveryCodes ?? [], id: done.id, secret: done.phone!.base32Secret, lastStep: done.phone!.lastStep });
}

/**
 * A call as the Administrator. A change that needs a recent proof is refused with `step_up_required` when the ten minutes since the Administrator's sign-in have passed; the proof is then given with the
 * next code of the Administrator's phone and the call is sent once more.
 */
export async function asAdmin<T = unknown>(method: string, path: string, body?: unknown): Promise<ApiResult<T>> {
  let state = readAdmin();
  let result = await call<T>(method, path, body, state.token);
  if (result.status === 401) {
    // The access token has run out (they are short): the Administrator signs in again, as a script would, and the call is sent once more.
    const phone = new TotpPhone(state.secret, state.lastStep);
    const again = await signInToTheEnd(STRICT_BOOTSTRAP.email, STRICT_ADMIN_PASSWORD, { phone });
    state = { ...state, token: again.token, lastStep: phone.lastStep };
    writeAdmin(state);
    result = await call<T>(method, path, body, state.token);
  }
  if (result.status === 403 && result.body.code === 'step_up_required') {
    const proof = await call('POST', '/api/v1/platform/security/step-up/verify', { kind: 'totp', code: await adminCode() }, state.token);
    if (!proof.ok) throw new Error(`the recent proof was refused: ${proof.status} ${proof.body.message ?? ''}`);
    result = await call<T>(method, path, body, state.token);
  }
  return result;
}

// ---- The browser ---------------------------------------------------------------------------------------------------------------------------------

/** Signs the Administrator of the stack in through the form: the password, then the next code of their phone. */
export async function signInAsAdmin(page: Page): Promise<void> {
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(STRICT_BOOTSTRAP.email);
  await page.getByTestId('platform-password').fill(STRICT_ADMIN_PASSWORD);
  await page.getByTestId('platform-submit').click();
  await expect(page.getByTestId('signin-second')).toBeVisible();
  await page.getByTestId('platform-second-code').fill(await adminCode());
  await page.getByTestId('platform-second-submit').click();
  await expect(page).toHaveURL(/\/platform\/overview$/);
}

/** Signs a ready operator in through the form: their own password, then the next code of their phone. */
export async function signInAs(page: Page, op: { email: string; ownPassword: string; phone: TotpPhone }): Promise<void> {
  await page.goto('/platform/login');
  await page.getByTestId('platform-email').fill(op.email);
  await page.getByTestId('platform-password').fill(op.ownPassword);
  await page.getByTestId('platform-submit').click();
  await expect(page.getByTestId('signin-second')).toBeVisible();
  await page.getByTestId('platform-second-code').fill(await op.phone.next());
  await page.getByTestId('platform-second-submit').click();
  await expect(page).toHaveURL(/\/platform\/overview$/);
}

// ---- Other operators ---------------------------------------------------------------------------------------------------------------------------

let made = 0;
const RUN = Math.random().toString(36).slice(2, 7);

/** An operator, as the Administrator's list knows them, before their first sign-in: a handed-over password and nothing set up. */
export interface NewOperator { id: string; name: string; email: string; password: string; role: 'SupportAgent' | 'SupportLead' | 'Admin' }

export async function newOperator(label: string, role: NewOperator['role'] = 'SupportAgent'): Promise<NewOperator> {
  const op = { name: `Strict ${label}`, email: `strict-${label}-${RUN}-${++made}@zestpoint.e2e`, password: `Handed-Over-Passw0rd-${made}!`, role };
  const created = await asAdmin<{ id: string }>('POST', '/api/v1/platform/operators', { displayName: op.name, email: op.email, role, initialPassword: op.password });
  if (!created.ok) throw new Error(`adding the operator ${label} failed: ${created.status} ${created.body.message ?? ''}`);
  return { ...op, id: created.body.result!.id };
}

/** An operator who has finished their first sign-in: their own password, an authenticator app and recovery codes. */
export interface ReadyOperator extends NewOperator {
  ownPassword: string;
  phone: TotpPhone;
  recoveryCodes: string[];
  /** The access token of the sign-in that set the operator up: that sign-in is still open, and is listed as one of the places they are signed in. */
  setupToken: string;
}

export async function readyOperator(label: string, role: NewOperator['role'] = 'SupportAgent'): Promise<ReadyOperator> {
  const op = await newOperator(label, role);
  const ownPassword = `Own-Passw0rd-${op.password.slice(-3)}-for-${label}!`;
  const done = await signInToTheEnd(op.email, op.password, { newPassword: ownPassword, label: `${label} phone` });
  return { ...op, ownPassword, phone: done.phone!, recoveryCodes: done.recoveryCodes ?? [], setupToken: done.token };
}
