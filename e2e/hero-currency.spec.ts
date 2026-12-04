import { Page, expect, test } from '@playwright/test';
import { CURRENCIES, detectCurrency, formatMoney } from '../src/app/public/currency';
import { sceneFor } from '../src/app/public/pages/hero-scenes.data';

/** The home page's sample POS screen shows illustrative prices in the visitor's currency, worked out from the browser alone. */

/** Minor units back out of formatted text ("-GH₵1,750.00" is -175000), to prove the screen adds up without trusting the code under test. */
const minorOf = (text: string): number => (text.startsWith('-') ? -1 : 1) * Number(text.replace(/\D/g, ''));

test.describe('Choosing the currency (logic)', () => {
  test('the device time zone settles the country, even when the language says otherwise', () => {
    expect(detectCurrency('Africa/Lagos', ['en-US'])).toBe('NGN');
    expect(detectCurrency('Africa/Accra', ['en-US'])).toBe('GHS');
    expect(detectCurrency('Africa/Nairobi', ['en-GB'])).toBe('KES');
    expect(detectCurrency('Africa/Johannesburg', ['en-US'])).toBe('ZAR');
    expect(detectCurrency('Europe/London', ['en-US'])).toBe('GBP');
    expect(detectCurrency('Europe/Berlin', ['en-US'])).toBe('EUR');
    expect(detectCurrency('Europe/Dublin', ['en-IE'])).toBe('EUR');
    expect(detectCurrency('America/Chicago', ['en-NG'])).toBe('USD'); // a Nigerian-language laptop that is in the US
  });

  test('when the time zone says nothing the language region decides, first match wins', () => {
    expect(detectCurrency('UTC', ['en-NG'])).toBe('NGN');
    expect(detectCurrency(undefined, ['en-GH'])).toBe('GHS');
    expect(detectCurrency('UTC', ['fr-FR'])).toBe('EUR');
    expect(detectCurrency('UTC', ['en-GB'])).toBe('GBP');
    expect(detectCurrency('Asia/Tokyo', ['ja-JP', 'en-GH'])).toBe('GHS'); // an unlisted region is skipped, not a stop
    expect(detectCurrency('UTC', ['en-US', 'en-NG'])).toBe('USD');
  });

  test('anything it cannot tell is dollars, and bad input never throws', () => {
    expect(detectCurrency(undefined, [])).toBe('USD');
    expect(detectCurrency('Asia/Tokyo', ['ja-JP'])).toBe('USD');
    expect(detectCurrency('Not/AZone', ['not a tag!!', '', 'en'])).toBe('USD');
  });
});

test.describe('Writing an amount (logic)', () => {
  test('whole minor units, grouped, signed, to two places', () => {
    expect(formatMoney(0, 'USD')).toBe('$0.00');
    expect(formatMoney(5, 'USD')).toBe('$0.05');
    expect(formatMoney(12_00, 'USD')).toBe('$12.00');
    expect(formatMoney(7_000_00, 'NGN')).toBe('₦7,000.00');
    expect(formatMoney(1_234_567_89, 'GBP')).toBe('£1,234,567.89');
    expect(formatMoney(-1_75, 'USD')).toBe('-$1.75');
    expect(formatMoney(90_00, 'GHS')).toBe('GH₵90.00');
    expect(formatMoney(1_200_00, 'KES')).toBe('KSh 1,200.00');
  });

  test('a fraction of a minor unit or a made-up currency is refused, not rounded', () => {
    expect(() => formatMoney(12.5, 'USD')).toThrow(RangeError);
    expect(() => formatMoney(Number.NaN, 'USD')).toThrow(RangeError);
    expect(() => formatMoney(100, 'XXX' as never)).toThrow(RangeError);
  });
});

test.describe('The sample screen adds up in every currency (logic)', () => {
  for (const currency of CURRENCIES) {
    for (const mode of ['bar', 'store'] as const) {
      test(`${mode} in ${currency.code}: the total is the sum of the lines and every price carries the symbol`, () => {
        const scene = sceneFor(mode, currency.code);
        expect(scene.lines.reduce((sum, l) => sum + minorOf(l.amount), 0)).toBe(minorOf(scene.total));
        for (const item of scene.items) {
          expect(item.price.startsWith(currency.symbol), item.name).toBe(true);
          expect(minorOf(item.price), item.name).toBeGreaterThan(0);
        }
      });
    }
  }

  test('the dollar screen still shows the figures it always did', () => {
    expect(sceneFor('bar', 'USD').total).toBe('$34.00');
    const store = sceneFor('store', 'USD');
    expect(store.total).toBe('$4.91');
    expect(store.lines.map((l) => l.amount)).toEqual(['$4.80', '$1.86', '-$1.75']);
  });

  test('local prices are local, not dollar figures with another symbol', () => {
    expect(sceneFor('bar', 'NGN').total).toBe('₦19,000.00');
    expect(sceneFor('bar', 'GHS').total).toBe('GH₵250.00');
    expect(sceneFor('store', 'NGN').total).toBe('₦5,700.00');
  });
});

const screen = (page: Page) => page.locator('[role="img"][aria-label^="Illustration of the ZestPoint"]');
const picker = (page: Page) => page.locator('#hero-currency');

test.describe('A visitor in Nigeria', () => {
  test.use({ timezoneId: 'Africa/Lagos', locale: 'en-US' });

  test('sees naira on the sample screen, and the pricing cards stay in dollars', async ({ page }) => {
    await page.goto('/');
    await expect(screen(page)).toContainText('₦7,000.00');
    await expect(screen(page)).toContainText('₦19,000.00');
    await expect(screen(page)).not.toContainText('$');
    await expect(picker(page)).toHaveValue('NGN');
    await expect(page.getByText('Prices shown in USD, excluding taxes.')).toBeVisible();
  });
});

test.describe('A visitor in Ghana', () => {
  test.use({ timezoneId: 'Africa/Accra', locale: 'en-GH' });

  test('sees cedis', async ({ page }) => {
    await page.goto('/');
    await expect(screen(page)).toContainText('GH₵250.00');
    await expect(picker(page)).toHaveValue('GHS');
  });
});

test.describe('A visitor in the United States', () => {
  test.use({ timezoneId: 'America/New_York', locale: 'en-US' });

  test('sees dollars, with the same figures the page always had', async ({ page }) => {
    await page.goto('/');
    await expect(screen(page)).toContainText('$34.00');
    await expect(picker(page)).toHaveValue('USD');
  });
});

test.describe('A visitor the browser says nothing about', () => {
  test.use({ timezoneId: 'Asia/Tokyo', locale: 'ja-JP' });

  test('sees dollars', async ({ page }) => {
    await page.goto('/');
    await expect(screen(page)).toContainText('$34.00');
    await expect(picker(page)).toHaveValue('USD');
  });
});

test.describe('Choosing a currency by hand', () => {
  test.use({ timezoneId: 'Europe/Berlin', locale: 'en-US' });

  test('changes both scenarios at once and is remembered, while the guess is not', async ({ page }) => {
    await page.goto('/');
    await expect(picker(page)).toHaveValue('EUR');
    await expect(screen(page)).toContainText('€31.00');

    await picker(page).selectOption('ZAR');
    await expect(screen(page)).toContainText('R305.00');
    await expect(screen(page)).not.toContainText('€');

    await page.getByRole('button', { name: 'Supermarket' }).click();
    await expect(screen(page)).toContainText('R55.00');

    await page.reload();
    await expect(picker(page)).toHaveValue('ZAR');
    await expect(screen(page)).toContainText('R305.00');
  });

  test('every preview control can be reached by a pointer (the glow behind the screen must not cover them)', async ({ page }) => {
    await page.goto('/');
    await picker(page).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -120)); // keep the sticky header off the controls
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    for (const control of [picker(page), button('Bar'), button('Supermarket'), button('Light'), button('Dark')]) {
      const onTop = await control.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      });
      expect(onTop, await control.innerText().catch(() => 'currency select')).toBe(true);
    }
  });

  test('works for the visit when the browser refuses to store anything', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get: () => { throw new Error('storage blocked'); } });
    });
    await page.goto('/');
    await expect(screen(page)).toContainText('€31.00');

    await picker(page).selectOption('KES');
    await expect(screen(page)).toContainText('KSh 3,300.00');
  });
});
