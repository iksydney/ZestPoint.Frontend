import { EMAIL_API_PORT, dropRunDatabase } from './email-e2e-stack';

/** Warms the API's connection pool (see global-setup.ts), and returns the teardown that drops the run's own database. */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const base = `http://localhost:${EMAIL_API_PORT}`;
  await Promise.all(Array.from({ length: 16 }, () => fetch(`${base}/api/v1/registration/enterprise-types`).catch(() => undefined)));
  return async () => dropRunDatabase();
}
