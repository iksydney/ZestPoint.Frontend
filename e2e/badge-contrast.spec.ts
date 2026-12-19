import { Page, expect, test } from '@playwright/test';
import { newContext } from './helpers';
import { ownerInApp } from './till-tax-helpers';

/**
 * W13, FND-315: the kit's status badges (`app-badge-success`, `-warning`, `-danger`) put their words in the status colour over a 15% wash of that colour, which measured 4.10:1 for the success one on the light token set, under the
 * 4.5:1 that Article 8 asks for. The words are now the ink colour and the status is the border and the wash. This reads the real colours behind and in each of the three classes, in a light and in a dark theme, on a guest page and in the
 * signed-in application, and asks 4.5:1 of each. (The badges are drawn into the page here, so that the test does not depend on which screen happens to show which colour.)
 */

/** WCAG contrast of the words in an element against the colours really behind them (every layer blended). */
async function contrastOf(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`Nothing matches ${sel}`);
    const ctx = document.createElement('canvas').getContext('2d')!;
    const rgba = (c: string): [number, number, number, number] => {
      ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      return [d[0]!, d[1]!, d[2]!, d[3]! / 255];
    };
    const layers: [number, number, number, number][] = [];
    for (let e: Element | null = el; e; e = e.parentElement) {
      const c = rgba(getComputedStyle(e).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] === 1) break;
    }
    let bg: [number, number, number] = [255, 255, 255];
    for (const l of layers.reverse()) bg = [0, 1, 2].map((i) => l[i]! * l[3] + bg[i]! * (1 - l[3])) as [number, number, number];
    const fg = rgba(getComputedStyle(el).color);
    const text = [0, 1, 2].map((i) => fg[i]! * fg[3] + bg[i]! * (1 - fg[3]));
    const lum = (c: number[]): number => { const f = (v: number): number => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!); };
    const [hi, lo] = [lum(text), lum(bg)].sort((a, b) => b - a) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  }, selector);
}

const TONES = ['success', 'warning', 'danger'] as const;

/** Draws one badge of each tone into the page (the main part of the app, or the body of a guest page) and says how readable each is. */
async function badgeContrasts(page: Page): Promise<Record<string, number>> {
  await page.evaluate((tones) => {
    const host = document.querySelector('main') ?? document.body;
    const wrap = document.createElement('div');
    wrap.setAttribute('data-probe-badges', '');
    for (const t of tones) {
      const s = document.createElement('span');
      s.className = `app-badge app-badge-${t}`;
      s.id = `probe-${t}`;
      s.textContent = t;
      wrap.appendChild(s);
    }
    host.appendChild(wrap);
  }, TONES);
  const out: Record<string, number> = {};
  for (const t of TONES) out[t] = await contrastOf(page, `#probe-${t}`);
  return out;
}

function expectReadable(found: Record<string, number>, where: string): void {
  for (const t of TONES) expect(found[t]!, `the ${t} badge, ${where}`).toBeGreaterThanOrEqual(4.5);
}

test.describe('The kit\'s status badges are readable (FND-315)', () => {
  test('on the light and the dark guest pages', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/register');
    await expect(page.locator('html')).toHaveClass(/\bzp-entry\b/);
    expectReadable(await badgeContrasts(page), 'on the light guest page');

    await page.getByRole('switch').click();
    await expect(page.locator('html')).toHaveClass(/\bdark\b/);
    await page.evaluate(() => document.querySelector('[data-probe-badges]')?.remove());
    expectReadable(await badgeContrasts(page), 'on the dark guest page');
  });

  test('in the application with a light venue theme and with a dark one', async ({ page, browser }) => {
    test.slow();
    await ownerInApp(page, 'Restaurant');                                                    // its theme preset is light
    const light = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--canvas-rgb').trim());
    expect(Number(light.split(/\s+/)[0]), `the theme under test is light (canvas ${light})`).toBeGreaterThan(180);
    expectReadable(await badgeContrasts(page), 'in a light venue theme');

    const other = await newContext(browser);
    const dark = other.page;
    await ownerInApp(dark, 'Nightclub');                                                     // its theme preset has a dark background
    const canvas = await dark.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--canvas-rgb').trim());
    expect(Number(canvas.split(/\s+/)[0]), `the theme under test is dark (canvas ${canvas})`).toBeLessThan(80);
    expectReadable(await badgeContrasts(dark), 'in a dark venue theme');
    await other.context.close();
  });
});
