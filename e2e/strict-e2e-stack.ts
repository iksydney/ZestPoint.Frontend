import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { connectionParts, e2eConnectionStringFor } from './e2e-database';
import { findPsql } from './email-e2e-stack';

/**
 * The stack of the operator console's STRICT sign-in specs (`playwright.strict.config.ts`, the specs named `platform-*-strict.spec.ts`; operator security programme, work package 11).
 * The other specs run against a server set to Relaxed, where the password alone signs an operator in, because most of what they test is not the sign-in. These specs are about the sign-in itself:
 * a new operator must choose their own password, set up an authenticator app and keep ten recovery codes, and every sign-in then asks for a code. That is the server's default (Strict), and it cannot
 * share a database or a server with the Relaxed specs (the bootstrap operator of one is a different operator in the other), so this stack has its own API (port 5293), its own website (port 4393)
 * and a database made for this run alone, dropped when the run is over (set ZESTPOINT_STRICT_E2E_KEEP=1 to keep it). Nothing real is sent: the e-mail mode is Off.
 * The secret that seals the authenticator keys belongs to these throw-away databases only; it protects nothing.
 */
export const STRICT_API_PORT = 5293;
export const STRICT_WEB_PORT = 4393;
export const STRICT_FACTOR_KEY = createHash('sha256').update('zestpoint-strict-e2e-throwaway-factor-key').digest('base64');

/** The operator the server makes from its own settings at the first start: the stack's Administrator, who then makes every other operator the specs need. */
export const STRICT_BOOTSTRAP = { email: 'operator@zestpoint.e2e', password: 'Operat0r-E2E-Passw0rd!', name: 'Strict Stack Admin' } as const;

const RUN_PATTERN = /^[a-z0-9]{1,16}$/;
const NAME_PATTERN = /^zestpoint_strict_[a-z0-9]+_e2e$/;

/** One id for the whole run: the first process to ask makes it and every other process (the workers) inherits it through the environment. */
export function strictRunId(env: NodeJS.ProcessEnv = process.env): string {
  const given = env['ZESTPOINT_STRICT_E2E_RUN'];
  if (given) {
    if (!RUN_PATTERN.test(given)) throw new Error('ZESTPOINT_STRICT_E2E_RUN may hold lower-case letters and digits only (16 at most).');
    return given;
  }
  const made = Date.now().toString(36);
  env['ZESTPOINT_STRICT_E2E_RUN'] = made;
  return made;
}

export const strictDatabaseName = (run: string): string => `zestpoint_strict_${run}_e2e`;

export function strictConnectionString(env: NodeJS.ProcessEnv = process.env): string {
  return e2eConnectionStringFor(strictDatabaseName(strictRunId(env)), env);
}

/** The command that drops a run's database, or null when the name is not one this stack makes (nothing else may ever be dropped by it). */
export function strictDropCommand(connection: string, psql: string): { file: string; args: string[]; env: NodeJS.ProcessEnv } | null {
  const parts = connectionParts(connection);
  if (!NAME_PATTERN.test(parts.database)) return null;
  return {
    file: psql,
    args: ['-h', parts.host, '-p', parts.port, '-U', parts.user, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', `DROP DATABASE IF EXISTS ${parts.database} WITH (FORCE);`],
    env: { ...process.env, PGPASSWORD: parts.password, PGSSLMODE: process.env['PGSSLMODE'] ?? 'prefer' }
  };
}

/** Drops this run's database. Best effort: if the client is not found or the drop fails, the name is said (never the connection) so it can be dropped by hand. */
export function dropStrictDatabase(env: NodeJS.ProcessEnv = process.env): void {
  if (env['ZESTPOINT_STRICT_E2E_KEEP']) return;
  const name = strictDatabaseName(strictRunId(env));
  const psql = findPsql(env);
  const command = psql ? strictDropCommand(strictConnectionString(env), psql) : null;
  if (!command) { console.warn(`The strict e2e database ${name} was left in place (psql was not found). Drop it by hand when you no longer need it.`); return; }
  try { execFileSync(command.file, command.args, { env: command.env, stdio: 'ignore', timeout: 60_000 }); }
  catch { console.warn(`The strict e2e database ${name} could not be dropped. Drop it by hand when you no longer need it.`); }
}
