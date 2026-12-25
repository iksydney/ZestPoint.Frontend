import { Page, expect, test } from '@playwright/test';
import { registerViaUi } from './helpers';

/**
 * The set-up wizard carries on past the brand. "Set up staff & roles" and "Choose your plan" on the "Your brand is live" panel open the
 * staff and plan steps INSIDE the wizard (the real Staff & roles and Subscription screens in their embedded form), so an owner is never
 * thrown out into the application frame with no way to choose a plan or go through the other options. Leaving is the owner's choice.
 */

/** Registers, publishes the starter brand and stops on the "Your brand is live" panel. */
async function brandIsLive(page: Page): Promise<void> {
  await registerViaUi(page);
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
}

test.describe('Set-up wizard: staff and plan are steps inside it', () => {
  test('the steps after the brand stay locked until the brand is published', async ({ page }) => {
    await registerViaUi(page);
    await expect(page.getByTestId('wizard-step-Branding')).toBeVisible();
    await expect(page.getByTestId('wizard-step-Staff')).toHaveCount(0);
    await expect(page.getByTestId('wizard-step-Subscription')).toHaveCount(0);
  });

  test('from "Your brand is live" the owner sets up staff and chooses a plan without leaving the wizard', async ({ page }) => {
    await brandIsLive(page);
    await expect(page.getByTestId('progress-percent')).toHaveText('50% complete');

    // Step 3: the real staff screen, without its own heading or the activity log.
    await page.getByTestId('go-staff').click();
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByTestId('panel-staff')).toBeVisible();
    await expect(page.getByText('Step 3 of 4: Staff & roles')).toBeVisible();
    await expect(page.getByTestId('tab-staff')).toBeVisible();
    await expect(page.getByTestId('tab-roles')).toBeVisible();
    await expect(page.getByTestId('tab-activity')).toHaveCount(0);
    await expect(page.getByTestId('staff-next')).toHaveText('Skip for now');

    await page.getByTestId('add-staff').click();
    await page.getByTestId('new-name').fill('Tunde Bello');
    await page.getByTestId('new-pin').fill('7391');
    await page.getByTestId('new-role-cashier').check();
    await page.getByTestId('create-staff').click();
    await page.getByTestId('staff-added-done').click();
    await expect(page.getByTestId('wizard-step-Staff')).toContainText('Done: Staff & roles');
    await expect(page.getByTestId('progress-percent')).toHaveText('75% complete');
    await expect(page.getByTestId('staff-next')).toHaveText('Next: choose your plan');

    // Step 4: the plan, the payment method and the plans; not the usage, billing history or notices.
    await page.getByTestId('staff-next').click();
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByTestId('panel-plan')).toBeVisible();
    await expect(page.getByText('Step 4 of 4: Plan')).toBeVisible();
    await expect(page.getByTestId('plan-name')).toHaveText('Premium');   // a new company's trial starts on the fullest plan the ladder offers to a customer
    await expect(page.getByTestId('usage')).toHaveCount(0);
    await expect(page.getByTestId('billing-table')).toHaveCount(0);

    // Choosing a plan asks for a confirmation, which the wizard has to host itself (it is outside the application frame).
    await page.getByTestId('choose-pro').click();
    await page.getByTestId('confirm-ok').click();
    await expect(page.getByTestId('plan-name')).toHaveText('Pro');
    await expect(page.getByTestId('progress-percent')).toHaveText('75% complete');   // a trial plan on its own does not finish the step

    await page.getByTestId('pm-token').fill('tok_ok');
    await page.getByTestId('pm-save').click();
    await expect(page.getByTestId('payment-method')).toContainText('Payment method saved.');
    await expect(page.getByTestId('wizard-step-Subscription')).toContainText('Done: Plan');
    await expect(page.getByTestId('progress-percent')).toHaveText('100% complete');

    await expect(page.getByTestId('finish-setup')).toHaveText('Finish and go to the dashboard');
    await page.getByTestId('finish-setup').click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    await expect(page.getByTestId('setup-checklist')).toHaveCount(0);   // nothing is left to set up
  });

  test('a step can be skipped, the tracker moves between steps, and a reload resumes at the first step not done', async ({ page }) => {
    await brandIsLive(page);

    // Straight to the plan from the brand panel, back to staff with the tracker, then skip staff.
    await page.getByTestId('go-subscription').click();
    await expect(page.getByTestId('panel-plan')).toBeVisible();
    await expect(page.getByText('Step 4 of 4: Plan')).toBeVisible();
    await page.getByTestId('plan-back').click();
    await expect(page.getByTestId('panel-staff')).toBeVisible();
    await page.getByTestId('wizard-step-Branding').click();
    await expect(page.getByTestId('save-continue')).toBeVisible();   // the brand editor again, not the "brand is live" panel
    await page.getByTestId('wizard-step-Staff').click();
    await page.getByTestId('staff-next').click();
    await expect(page.getByTestId('panel-plan')).toBeVisible();

    // Nothing was finished, so a fresh load opens at step 3 (the first not done), and still inside the wizard.
    await page.reload();
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByText('Step 3 of 4: Staff & roles')).toBeVisible();
    await expect(page.getByTestId('panel-staff')).toBeVisible();

    // Skipping the rest leaves for the dashboard, which lists what is still to do.
    await page.getByTestId('staff-next').click();
    await expect(page.getByTestId('finish-setup')).toHaveText('Skip for now and go to the dashboard');
    await page.getByTestId('finish-setup').click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    await expect(page.getByTestId('step-Staff')).toContainText('To do');
    await expect(page.getByTestId('step-Subscription')).toContainText('To do');
  });
});
