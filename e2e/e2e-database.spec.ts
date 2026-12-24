import { expect, test } from '@playwright/test';
import { E2E_DATABASE, apiProject, connectionParts, developerSettingsFile, e2eConnectionString, e2eConnectionStringFor } from './e2e-database';

/** Pure logic, no browser: the rules that keep the e2e suite away from dev and prod data. The strings below are made up. */

const DEV = 'Host=db.example;Port=5432;Database=zestpoint;Username=app;Password=not-a-real-password;Pooling=true';

test.describe('e2e database selection', () => {
  test('falls back to the dev server and credentials but forces the e2e database name', () => {
    const connection = e2eConnectionString({}, () => DEV);

    expect(connection).toContain('Host=db.example');
    expect(connection).toContain('Username=app');
    expect(connection).toContain(`Database=${E2E_DATABASE}`);
    expect(connection).not.toMatch(/Database=zestpoint;/);
    expect(connection.match(/database=/gi)).toHaveLength(1);
  });

  test('replaces whichever spelling of the database key the dev string used', () => {
    const connection = e2eConnectionString({}, () => 'Host=db.example;DB=zestpoint;Username=app');

    expect(connection.match(/(^|;)(database|db)=/gi)).toHaveLength(1);
    expect(connection).toContain(`Database=${E2E_DATABASE}`);
  });

  test('accepts ZESTPOINT_E2E_PG when it names a database ending in _e2e', () => {
    const supplied = 'Host=ci.example;Database=checkout_e2e;Username=ci;Password=not-a-real-password';
    expect(e2eConnectionString({ ZESTPOINT_E2E_PG: supplied }, () => DEV)).toBe(supplied);
  });

  test('refuses ZESTPOINT_E2E_PG when it names any other database, without echoing the password', () => {
    const supplied = 'Host=ci.example;Database=zestpoint;Username=ci;Password=not-a-real-password';
    expect(() => e2eConnectionString({ ZESTPOINT_E2E_PG: supplied }, () => DEV)).toThrow(/ending in "_e2e"/);
    expect(() => e2eConnectionString({ ZESTPOINT_E2E_PG: supplied }, () => DEV)).not.toThrow(/not-a-real-password/);
  });

  test('refuses ZESTPOINT_E2E_PG when it names no database at all', () => {
    expect(() => e2eConnectionString({ ZESTPOINT_E2E_PG: 'Host=ci.example;Username=ci' }, () => DEV)).toThrow(/found none/);
  });

  test('explains what to set when there is no server configured anywhere', () => {
    expect(() => e2eConnectionString({}, () => null)).toThrow(/ZESTPOINT_E2E_PG/);
  });

  test('runs the backend beside this repo unless an override points at a scratch copy', () => {
    expect(apiProject({}).replace(/\\/g, '/')).toMatch(/\/ZestPoint\/ZestPoint\/ZestPoint\.API\.csproj$/);
    expect(apiProject({ ZESTPOINT_E2E_API_PROJECT: 'D:\\scratch\\ZestPoint.API.csproj' })).toBe('D:\\scratch\\ZestPoint.API.csproj');
  });

  test('looks for the developer settings beside the API project that will run, so a clean copy of the backend uses the copy of the file put beside it', () => {
    expect(developerSettingsFile({}).replace(/\\/g, '/')).toMatch(/\/ZestPoint\/ZestPoint\/appsettings\.Development\.json$/);
    expect(developerSettingsFile({ ZESTPOINT_E2E_API_PROJECT: 'D:\\scratch\\copy\\ZestPoint\\ZestPoint.API.csproj' }).replace(/\\/g, '/')).toBe('D:/scratch/copy/ZestPoint/appsettings.Development.json');
  });
});

test.describe('e2e database of its own (the e-mail console spec)', () => {
  test('names the given database and keeps the server and credentials of the usual run', () => {
    const connection = e2eConnectionStringFor('zestpoint_email_abc123_e2e', {}, () => DEV);
    expect(connection).toContain('Host=db.example');
    expect(connection).toContain('Username=app');
    expect(connection).toContain('Database=zestpoint_email_abc123_e2e');
    expect(connection.match(/database=/gi)).toHaveLength(1);
  });

  test('takes the server from ZESTPOINT_E2E_PG when that is set, and still names its own database', () => {
    const supplied = 'Host=ci.example;Database=checkout_e2e;Username=ci;Password=not-a-real-password';
    const connection = e2eConnectionStringFor('zestpoint_email_abc123_e2e', { ZESTPOINT_E2E_PG: supplied }, () => DEV);
    expect(connection).toContain('Host=ci.example');
    expect(connection).toContain('Database=zestpoint_email_abc123_e2e');
    expect(connection).not.toContain('checkout_e2e');
  });

  test('refuses a name that does not end in _e2e or has anything but lower-case letters, digits and underscores, without echoing the password', () => {
    for (const bad of ['zestpoint', 'zestpoint_email', 'zestpoint_e2e;Host=elsewhere', 'Zestpoint_E2E', 'x"; drop database y; --_e2e']) {
      expect(() => e2eConnectionStringFor(bad, {}, () => DEV)).toThrow(/must be lower-case letters, digits and underscores and end in "_e2e"/);
      expect(() => e2eConnectionStringFor(bad, {}, () => DEV)).not.toThrow(/not-a-real-password/);
    }
  });

  test('reads the parts a command-line client needs, with the usual defaults', () => {
    expect(connectionParts(DEV)).toEqual({ host: 'db.example', port: '5432', user: 'app', password: 'not-a-real-password', database: 'zestpoint' });
    expect(connectionParts('Server=127.0.0.1;Port=5433;User Id=pg;Password=p;Database=x_e2e')).toEqual({ host: '127.0.0.1', port: '5433', user: 'pg', password: 'p', database: 'x_e2e' });
  });
});
