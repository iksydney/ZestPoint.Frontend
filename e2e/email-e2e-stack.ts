import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { connectionParts, e2eConnectionStringFor } from './e2e-database';

/**
 * The stack of the e-mail console spec (platform-email.spec.ts). Which provider carries ZestPoint's mail is ONE setting for the whole server, so the spec cannot share the database of the
 * other specs (it would change what they see: "Not sent" on a ticket reply, "E-mail is not set up" on Messages). It runs its own API (port 5251) and website (port 4301) against a database
 * made for this run alone, and drops that database when the run is over. Nothing real is sent: the mode is Off, and the one provider the spec makes primary is the capture kind, which
 * keeps the mail in memory. The credential key below belongs to these throw-away databases only; it protects nothing.
 */
export const EMAIL_API_PORT = 5251;
export const EMAIL_WEB_PORT = 4301;
export const EMAIL_KEY_ID = 'e2e';
export const EMAIL_KEY = createHash('sha256').update('zestpoint-email-e2e-throwaway-key').digest('base64');

const RUN_PATTERN = /^[a-z0-9]{1,16}$/;
const NAME_PATTERN = /^zestpoint_email_[a-z0-9]+_e2e$/;

/** One id for the whole run: the first process to ask makes it and every other process (the workers) inherits it through the environment. */
export function emailRunId(env: NodeJS.ProcessEnv = process.env): string {
  const given = env['ZESTPOINT_EMAIL_E2E_RUN'];
  if (given) {
    if (!RUN_PATTERN.test(given)) throw new Error('ZESTPOINT_EMAIL_E2E_RUN may hold lower-case letters and digits only (16 at most).');
    return given;
  }
  const made = Date.now().toString(36);
  env['ZESTPOINT_EMAIL_E2E_RUN'] = made;
  return made;
}

export const emailDatabaseName = (run: string): string => `zestpoint_email_${run}_e2e`;

export function emailConnectionString(env: NodeJS.ProcessEnv = process.env): string {
  return e2eConnectionStringFor(emailDatabaseName(emailRunId(env)), env);
}

/** Where the PostgreSQL command-line client is: PSQL, the path, or the usual install folders of this machine. Null when it cannot be found. */
export function findPsql(env: NodeJS.ProcessEnv = process.env, exists: (p: string) => boolean = existsSync): string | null {
  if (env['PSQL'] && exists(env['PSQL'])) return env['PSQL'];
  for (const dir of (env['PATH'] ?? '').split(process.platform === 'win32' ? ';' : ':')) {
    const candidate = join(dir, process.platform === 'win32' ? 'psql.exe' : 'psql');
    if (dir && exists(candidate)) return candidate;
  }
  for (const version of [18, 17, 16, 15, 14, 13, 12]) {
    const candidate = `C:\\Program Files\\PostgreSQL\\${version}\\bin\\psql.exe`;
    if (exists(candidate)) return candidate;
  }
  return null;
}

/** The command that drops a run's database, or null when the name is not one this stack makes (nothing else may ever be dropped by it). */
export function dropCommand(connection: string, psql: string): { file: string; args: string[]; env: NodeJS.ProcessEnv } | null {
  const parts = connectionParts(connection);
  if (!NAME_PATTERN.test(parts.database)) return null;
  return {
    file: psql,
    args: ['-h', parts.host, '-p', parts.port, '-U', parts.user, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', `DROP DATABASE IF EXISTS ${parts.database} WITH (FORCE);`],
    env: { ...process.env, PGPASSWORD: parts.password, PGSSLMODE: process.env['PGSSLMODE'] ?? 'prefer' }
  };
}

/** Drops this run's database. Best effort: if the client is not found or the drop fails, the name is said (never the connection) so it can be dropped by hand. */
export function dropRunDatabase(env: NodeJS.ProcessEnv = process.env): void {
  if (env['ZESTPOINT_EMAIL_E2E_KEEP']) return;
  const name = emailDatabaseName(emailRunId(env));
  const psql = findPsql(env);
  const command = psql ? dropCommand(emailConnectionString(env), psql) : null;
  if (!command) { console.warn(`The e-mail e2e database ${name} was left in place (psql was not found). Drop it by hand when you no longer need it.`); return; }
  try { execFileSync(command.file, command.args, { env: command.env, stdio: 'ignore', timeout: 60_000 }); }
  catch { console.warn(`The e-mail e2e database ${name} could not be dropped. Drop it by hand when you no longer need it.`); }
}
