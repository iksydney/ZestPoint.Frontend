import { Page, expect } from '@playwright/test';

/**
 * The picture an authenticator app scans (the set-up on the sign-in and on the Security screen): an image drawn on this device, which has loaded (a picture the page could not draw has no width). What the picture
 * holds is not read here (no QR reader is a dependency of this site); the key under it, typed into an app, is what the specs use, and that an app reads the picture is on the list of things to try by hand.
 */
export async function expectQrPicture(page: Page): Promise<void> {
  const picture = page.getByTestId('totp-qr').locator('img');
  await expect(picture).toBeVisible();
  await expect.poll(() => picture.evaluate((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0), { message: 'the picture of the key loaded' }).toBe(true);
}
