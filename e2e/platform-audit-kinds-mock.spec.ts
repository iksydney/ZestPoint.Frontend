import { expect, test } from '@playwright/test';
import { ApiMock, ok, session } from './console-mock-helpers';

/**
 * The audit screen and the nine kinds of action batch C adds (operator security programme; backend architecture.md section 91): the screen holds no list of action names of its own. The kinds, their
 * groups and their words come from `GET audit/filters`, and each row from `GET audit`, so a kind the server adds appears by itself. Against a MOCKED API (e2e/console-mock-helpers.ts).
 */
const NEW_KINDS = [
  ['platform.signin.ip_not_allowed', 'Sign-in refused: address not allowed', 'signin', true],
  ['platform.signin.enrolment_code_used', 'Set-up code used', 'signin', false],
  ['platform.signin.email_code_sent', 'E-mailed sign-in code sent', 'signin', false],
  ['platform.password.reset_requested', 'Password reset link asked for', 'password', false],
  ['platform.password.reset_completed', 'Password chosen with a reset link', 'password', false],
  ['platform.operator.activation_sent', 'Activation link sent', 'operators', false],
  ['platform.operator.reset_link_sent', 'Reset link sent to an operator', 'operators', false],
  ['platform.operator.factors_reset', 'Second step reset', 'operators', false],
  ['platform.operator.recovered_by_host', 'Operator recovered by the server\'s settings', 'operators', false]
] as const;

test('the nine new kinds are offered from what the server lists, narrowed by the kind of action, and each row shows the server\'s own words', async ({ page }) => {
  const filters = {
    groups: [{ id: 'signin', label: 'Signing in' }, { id: 'password', label: 'Passwords' }, { id: 'operators', label: 'Operators' }],
    actions: NEW_KINDS.map(([action, label, group, isFailure]) => ({ action, label, group, isFailure })),
    operators: [], hasUnknown: false, fromUtc: new Date().toISOString(), toUtc: new Date().toISOString()
  };
  const rows = NEW_KINDS.map(([action, label, group], i) => ({
    id: `r${i}`, occurredAtUtc: new Date().toISOString(), actorAdminId: null, actorLabel: 'Mock Operator', action, label, group, groupLabel: filters.groups.find((g) => g.id === group)!.label,
    what: `What happened for ${label}.`, ipAddress: '127.0.0.1', details: '{}'
  }));
  const mock = new ApiMock()
    .on('POST /api/v1/platform/auth/refresh', ok(session()))
    .on('GET /api/v1/platform/security', ok({}))
    .on('GET /api/v1/platform/audit/filters', ok(filters))
    .on('GET /api/v1/platform/audit', (call) => ok({ items: rows, nextCursor: null, total: rows.length, fromUtc: filters.fromUtc, toUtc: filters.toUtc }));
  await mock.install(page);
  await page.goto('/platform/audit');
  await expect(page.getByTestId('audit-row')).toHaveCount(9);
  for (const [action, label] of NEW_KINDS) {
    await expect(page.locator(`[data-testid="audit-row"][data-action="${action}"]`)).toContainText(label);
  }
  // Every one of the nine is a choice in the action box, with the server's words (a failure said as one), and the kind of action narrows the box to its own.
  const box = page.getByTestId('audit-action');
  await expect(box.locator('option')).toHaveCount(10);   // "Any action" and the nine
  await expect(box.locator('option', { hasText: 'Sign-in refused: address not allowed (a failure)' })).toHaveCount(1);
  await page.getByTestId('audit-group').selectOption('operators');
  await expect(box.locator('option')).toHaveCount(5);   // "Any action" and the four of the Operators group
  await expect(box.locator('option', { hasText: 'Second step reset' })).toHaveCount(1);
  await expect(box.locator('option', { hasText: 'Set-up code used' })).toHaveCount(0);
  await box.selectOption('platform.operator.factors_reset');
  await page.getByTestId('audit-apply').click();
  await expect.poll(() => mock.to('GET /api/v1/platform/audit').at(-1)?.query['action']).toBe('platform.operator.factors_reset');
  expect(mock.to('GET /api/v1/platform/audit').at(-1)!.query['group']).toBe('operators');
});
