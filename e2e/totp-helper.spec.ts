import { expect, test } from '@playwright/test';
import { TotpPhone, WINDOW, base32Decode, hotp, stepAt, totpAt } from './totp';

/**
 * The part of the phone that the Strict sign-in specs play (e2e/totp.ts), held to RFC 6238's own test values, so a wrong helper cannot make a spec pass or fail for the wrong reason. Nothing here
 * touches a server or a browser.
 */

// RFC 6238, appendix B: the SHA-1 key is the ASCII text 12345678901234567890; the codes are the last 6 of the 8 digits given there.
const KEY = Buffer.from('12345678901234567890', 'ascii');
const BASE32_OF_KEY = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

test.describe('The authenticator phone used by the end-to-end specs', () => {
  test('it makes the codes RFC 6238 gives for its test key', () => {
    const vectors: [number, string][] = [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130']];
    for (const [seconds, code] of vectors) expect(totpAt(KEY, seconds * 1000), `t=${seconds}`).toBe(code);
    expect(hotp(KEY, 1)).toBe('287082');
  });

  test('a Base32 key is read the way an authenticator app reads it (spaces, lower case and padding ignored)', () => {
    expect(base32Decode(BASE32_OF_KEY).equals(KEY)).toBe(true);
    expect(base32Decode('gezd gnbv gy3t qojq gezd gnbv gy3t qojq').equals(KEY)).toBe(true);
    expect(base32Decode(BASE32_OF_KEY + '====').equals(KEY)).toBe(true);
    expect(() => base32Decode('NOT-BASE32-1')).toThrow();
  });

  test('it never gives the same code twice, stays inside the window the server accepts, and moves forward one step at a time', async () => {
    let now = 1_000_000_000_000;
    const phone = new TotpPhone(BASE32_OF_KEY, 0, () => now);
    const first = await phone.next();
    const current = stepAt(now);
    expect(first).toBe(hotp(KEY, current - WINDOW));          // the earliest step the server still accepts
    expect(await phone.next()).toBe(hotp(KEY, current));
    expect(await phone.next()).toBe(hotp(KEY, current + WINDOW));
    expect(phone.lastStep).toBe(current + WINDOW);

    // Nothing is left in the window: it waits for the clock instead of repeating a code.
    let waited = false;
    const timer = setTimeout(() => { now += 30_000; waited = true; }, 100);   // the clock moves on by one step
    const after = await phone.next();
    clearTimeout(timer);
    expect(waited).toBe(true);
    expect(after).toBe(hotp(KEY, current + WINDOW + 1));
  });

  test('a code a test typed from shown() is counted as used, and a wrong code is none of the codes the server accepts', async () => {
    const now = 1_234_567_890_000;
    const phone = new TotpPhone(BASE32_OF_KEY, 0, () => now);
    expect(phone.shown()).toBe('005924');
    phone.used();
    expect(phone.lastStep).toBe(stepAt(now));
    // The next one is a LATER step than the one typed.
    expect(await phone.next()).toBe(hotp(KEY, stepAt(now) + 1));
    const wrong = phone.wrong();
    expect(wrong).toMatch(/^\d{6}$/);
    for (let step = stepAt(now) - WINDOW - 1; step <= stepAt(now) + WINDOW + 1; step++) expect(wrong).not.toBe(hotp(KEY, step));
  });
});
