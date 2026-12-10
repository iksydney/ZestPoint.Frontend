import { expect, test } from '@playwright/test';
import { dropCommand, emailConnectionString, emailDatabaseName, emailRunId, findPsql } from './email-e2e-stack';

/** Pure logic, no browser: the rules that keep the e-mail console spec's own database apart from every other one. The strings below are made up. */

const SERVER = 'Host=db.example;Port=5432;Database=zestpoint;Username=app;Password=not-a-real-password';

test.describe('the stack of the e-mail console spec', () => {
  test('a run id is made once and every later process gets the same one from the environment', () => {
    const env: NodeJS.ProcessEnv = {};
    const first = emailRunId(env);
    expect(first).toMatch(/^[a-z0-9]{1,16}$/);
    expect(env['ZESTPOINT_EMAIL_E2E_RUN']).toBe(first);
    expect(emailRunId(env)).toBe(first);
    expect(emailDatabaseName(first)).toBe(`zestpoint_email_${first}_e2e`);
  });

  test('a run id from outside may hold only lower-case letters and digits', () => {
    expect(() => emailRunId({ ZESTPOINT_EMAIL_E2E_RUN: 'a;drop' })).toThrow(/lower-case letters and digits/);
    expect(emailRunId({ ZESTPOINT_EMAIL_E2E_RUN: 'abc123' })).toBe('abc123');
  });

  test('the connection names the database of this run on the usual server', () => {
    const connection = emailConnectionString({ ZESTPOINT_EMAIL_E2E_RUN: 'abc123', ZESTPOINT_E2E_PG: 'Host=ci.example;Database=checkout_e2e;Username=ci;Password=not-a-real-password' });
    expect(connection).toContain('Host=ci.example');
    expect(connection).toContain('Database=zestpoint_email_abc123_e2e');
  });

  test('only a database this stack made can be dropped, and the password goes in the environment, not on the command line', () => {
    const own = dropCommand(SERVER.replace('Database=zestpoint', 'Database=zestpoint_email_abc123_e2e'), 'psql');
    expect(own).not.toBeNull();
    expect(own!.args.join(' ')).toContain('DROP DATABASE IF EXISTS zestpoint_email_abc123_e2e WITH (FORCE);');
    expect(own!.args.join(' ')).not.toContain('not-a-real-password');
    expect(own!.env['PGPASSWORD']).toBe('not-a-real-password');
    for (const other of ['zestpoint', 'zestpoint_e2e', 'zestpoint_email_e2e', 'zestpoint_email_ab-c_e2e']) {
      expect(dropCommand(SERVER.replace('Database=zestpoint', `Database=${other}`), 'psql')).toBeNull();
    }
  });

  test('finds the PostgreSQL client from PSQL, then the path, then the usual folders', () => {
    expect(findPsql({ PSQL: 'D:/tools/psql.exe', PATH: '' }, (p) => p === 'D:/tools/psql.exe')).toBe('D:/tools/psql.exe');
    expect(findPsql({ PATH: process.platform === 'win32' ? 'C:/one;C:/two' : '/one:/two' }, (p) => p.includes('two'))).toMatch(/two/);
    expect(findPsql({ PATH: '' }, () => false)).toBeNull();
  });
});
