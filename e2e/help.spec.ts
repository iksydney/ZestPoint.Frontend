import { Page, expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { TOURS } from '../src/app/core/tour/tours';
import { Block, MANUAL, ROLES, manualPlainText, screenshotIds } from '../src/app/features/help/manual.content';
import { AUDIT_AREAS } from '../src/app/features/staff-rbac/audit-areas';
import { registerViaUi } from './helpers';

/**
 * The manual: the Help screen (/app/help), the page the PDF is printed from (/manual-print) and the words they share (manual.content.ts).
 * Pictures are taken by manual-screenshots.spec.ts into public/manual/img, and the PDF is made by scripts/build-manual-pdf.mjs: these tests
 * check that both are there, that nothing in the manual is broken, and that it can be read on a phone and in a dark theme.
 */

async function ownerInApp(page: Page, type = 'Restaurant') {
  const who = await registerViaUi(page, { type });
  await page.getByTestId('save-continue').click();
  await expect(page.getByTestId('brand-done')).toBeVisible();
  await page.goto('/app/staff');
  await expect(page).toHaveURL(/\/app\/staff$/);
  return who;
}

/** WCAG contrast of the words in an element against the colours really behind them (every layer blended, a canvas used to read any colour format). */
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

/** Every heading in the order it appears: there is one h1, and a heading never skips a level going down. */
async function expectHeadingsInOrder(page: Page, within: string): Promise<void> {
  const levels = await page.evaluate((sel) => [...(document.querySelector(sel)?.querySelectorAll('h1, h2, h3, h4, h5, h6') ?? [])].map((h) => Number(h.tagName.slice(1))), within);
  expect(levels.length).toBeGreaterThan(2);
  expect(levels.filter((l) => l === 1).length, 'exactly one h1').toBe(1);
  expect(levels[0], 'the first heading is the h1').toBe(1);
  levels.forEach((l, i) => { if (i > 0) expect(l - levels[i - 1]!, `heading ${i} (h${l}) after h${levels[i - 1]}`).toBeLessThanOrEqual(1); });
}

test.describe('The manual content (no browser)', () => {
  test('chapters and sections have unique addresses, every section says something, and every picture it names exists', () => {
    const chapterIds = MANUAL.map((c) => c.id);
    expect(new Set(chapterIds).size, 'chapter ids are unique').toBe(chapterIds.length);
    const sectionIds = MANUAL.flatMap((c) => c.sections.map((s) => s.id));
    expect(new Set(sectionIds).size, 'section ids are unique across the manual').toBe(sectionIds.length);
    for (const id of sectionIds) expect(chapterIds, `a section id must not be a chapter id: ${id}`).not.toContain(id);
    for (const c of MANUAL) {
      expect(c.sections.length, `${c.id} has sections`).toBeGreaterThan(0);
      for (const s of c.sections) expect(s.blocks.length, `${s.id} has blocks`).toBeGreaterThan(0);
    }
    for (const id of screenshotIds()) expect(existsSync(join(__dirname, '..', 'public', 'manual', 'img', `${id}.png`)), `public/manual/img/${id}.png exists`).toBe(true);
  });

  test('every job has a chapter, the manual covers the four things asked for, and it is written in plain words', () => {
    for (const r of ROLES) expect(MANUAL.some((c) => c.roles !== 'all' && c.roles.includes(r.id)), `a chapter for ${r.label}`).toBe(true);
    const titles = MANUAL.map((c) => c.title.toLowerCase()).join(' | ');
    for (const part of ['how it all connects', 'first day', 'owner', 'manager', 'cashier', 'waiter', 'kitchen and bar', 'store keeper', 'accountant', 'a day in the kitchen', 'the phone app', 'when something looks wrong', 'glossary', 'questions people ask', 'does not do yet']) {
      expect(titles, `a chapter about "${part}"`).toContain(part);
    }
    const text = manualPlainText();
    // Words a person running a bar should never have to meet (a gloss is written where one cannot be avoided).
    for (const term of ['API', 'JSON', 'SQL', 'endpoint', 'middleware', 'tenant', 'GUID', 'idempotent', 'SignalR', 'Firebase', 'FCM', 'migration', 'backend', 'frontend', 'localStorage', 'TODO', 'FIXME', 'lorem']) {
      expect(new RegExp(`\\b${term}\\b`, 'i').test(text), `the manual must not use "${term}"`).toBe(false);
    }
    expect(/[\w.+-]+@[\w-]+\.[\w.]+/.test(text), 'no e-mail address appears in the manual').toBe(false);
    expect(/\b(password|pin)\s*[:=]\s*\S+/i.test(text), 'no secret is written in the manual').toBe(false);
  });

  test('the manual says what becomes of an e-mail that cannot be sent and how an invitation is sent again, and no longer says that e-mail depends on mail settings only', () => {
    const text = manualPlainText();
    expect(text, 'the reference chapter says it is tried again by itself').toContain('is tried again by itself');
    expect(text).toContain('it waits on **Messages** with the reason');
    expect(text).not.toContain('is sent only when the server has been given its mail settings');
    expect(text, 'the first-day chapter says how the invitation went').toContain('whether the e-mail was sent, is waiting for another try, or could not be sent');
    expect(text).toContain('Resend invite');
  });

  test('the manual says what W11 built: a gift card sale is refunded whole, a lost card is replaced at the till, a link is switched off for good, a batch is undone, phone sign-ins end after 90 days and a new phone is told, and the old "cannot" limits are gone', () => {
    const text = manualPlainText();
    const chapter = (id: string): string => (MANUAL.find((c) => c.id === id)?.sections ?? []).map((s) => `${s.title} ${s.blocks.map(textOf).join(' ')}`).join(' ');
    expect(text, 'a gift card sale is refunded in full, and the card goes with it').toContain('refunded in full');
    expect(text).toContain('Lost card**, beside **Gift card**');
    expect(text, 'the receipt and order links never expire and a manager switches them off').toContain('does not expire');
    expect(text).toContain('whose role may refund switches it off');
    expect(text, 'a batch recorded by mistake is undone by the person who recorded it').toContain('Undo** on its row under **Recent batches**');
    expect(text, 'the phone ceiling').toContain('90 days after the day it began**, however often the phone is used, and a renewal does not move that day');
    expect(text, 'the new phone notice').toContain('A new phone signed in**, with the person\'s name and the phone, marked **Warning**');
    expect(text, 'the troubleshooting chapter carries the new refusals').toContain('Part of this card has already been spent, so the money cannot be refunded here');
    expect(text).toContain('moved to a new card, so the money cannot be refunded here');
    expect(text).toContain('A run can be undone within 30 minutes of recording it, and that time has passed.');
    expect(text).toContain('Only the person who recorded a run can undo it.');
    expect(text).toContain('No card with something left on it matches that.');
    // What used to be listed as not built has come out of the limits.
    const limits = chapter('not-yet');
    expect(limits, 'the limits chapter no longer says a gift card sale cannot be refunded').not.toMatch(/gift card[^.]*cannot be refunded|cannot be refunded[^.]*gift card/i);
    expect(limits, 'the limits chapter no longer says the next try time is not shown').not.toContain('at what time the next try will be');
    expect(text, 'no sentence says a link cannot be switched off or withdrawn').not.toMatch(/(link|receipt|order)[^.]*cannot be (switched off|withdrawn|cancelled)/i);
  });

  test('the manual says what W12 built: goods and added stock above the second-person limit wait for another person, a bar ticket can be taken over, the table menu can carry stock notes, a recorded-offline payment says so on the receipt, an untaken order sends a notice, and the old "does not say it" limit is gone', () => {
    const text = manualPlainText();
    const chapter = (id: string): string => (MANUAL.find((c) => c.id === id)?.sections ?? []).map((s) => `${s.title} ${s.blocks.map(textOf).join(' ')}`).join(' ');
    // Goods without an order, and stock added, wait for a second person.
    expect(text, 'the sentence the screen shows when goods are sent to wait').toContain('Sent for a second person to confirm. Nothing is booked yet.');
    expect(text, 'the waiting list has its name').toContain('Goods without an order, waiting to be confirmed');
    expect(text, 'the person who made the booking never confirms it, and has a way out').toContain('The person who made the booking cannot confirm it**, and that includes the owner');
    expect(text).toContain('**Another person confirms**');
    expect(text, 'what becomes of one nobody decides').toContain('within **7 days** is **let go**');
    expect(text, 'the limit is set in Settings').toContain('A second person must confirm more than');
    // W14 (FND-341): the old sentence said both rights were needed; one that waits for a second person is confirmed by the right to approve stock takes alone.
    expect(text, 'the confirmer of added stock needs the right to approve stock takes, and no longer both rights').toContain('You need the right to approve stock takes (the right to approve stock adjustments is for the other adjustments)');
    expect(text).not.toContain('You need the rights to approve stock adjustments and to approve stock takes');
    expect(text, 'the glossary names the limit').toContain('**Second person (limit)**');
    expect(chapter('troubleshooting'), 'the stock troubleshooting steps name goods sent for a second person').toContain('sent for a second person');
    // The bar: taking a ticket over, and what the ready-made Supervisor cannot do (FND-335).
    expect(text, 'the take over paragraph').toContain('**Take over.** If a person who is allowed to approve voids');
    expect(text, 'the person who had the ticket is told').toContain('Your order was taken over');
    expect(chapter('not-yet'), 'the Supervisor role opens Bar Orders to take a ticket over and then cannot work it').toContain('The ready-made **Supervisor** role opens **Bar Orders** to look at the tickets and take one over');
    // Settings: the stock note, the days messages are kept, phones, and the stations and summary switches.
    expect(text).toContain('Show a quiet note on the customers\' menu');
    expect(text).toContain('Keep the words of a sent message for (days)');
    expect(text).toContain('Do not allow screenshots or screen recordings');
    expect(text, 'a station\'s untaken notice').toContain('**Untaken notice**');
    expect(text, 'the daily summary switch').toContain('Send it one hour after the last shift closes');
    // The receipt of a payment recorded offline says so; the old limit that it does not is gone.
    expect(chapter('cashier'), 'the cashier chapter tells what the words mean').toContain('Recorded offline, not checked with the terminal');
    const limits = chapter('not-yet');
    expect(limits, 'the limits chapter says a receipt carries the words').toContain('says so under that payment');
    expect(limits, 'the limits chapter no longer says a receipt does not say it').not.toContain('does not say so yet');
    expect(chapter('phone'), 'the phone chapter no longer says a receipt does not carry the words').not.toContain('does not carry the words yet');
    expect(limits, 'the limits chapter names what a second person can and cannot be asked about').toContain('Only goods without an order, and stock added by an adjustment, can wait for a second person');
  });

  test('the manual says what W13 built: a supervisor who does not work the bar finds Bar Orders and can take a ticket over, the owner is asked Create it anyway for a look-alike group, Purchasing in the Activity log covers both names, and the old "cannot open Bar Orders" limit is gone', () => {
    const text = manualPlainText();
    const chapter = (id: string): string => (MANUAL.find((c) => c.id === id)?.sections ?? []).map((s) => `${s.title} ${s.blocks.map(textOf).join(' ')}`).join(' ');
    // FND-335: the ready-made Supervisor opens Bar Orders; the manual says what they see and what they are not offered.
    expect(text, 'the paragraph about a supervisor who does not work the bar').toContain('**A supervisor who does not work the bar.**');
    expect(text, 'they find Bar Orders in the menu').toContain('finds **Bar Orders** in the menu too');
    // W14 (FND-345, FND-343): the Supervisor can hand back a ticket it holds, and its list follows the bar by itself; Hand back is no longer in the list of what they are not offered.
    expect(text, 'what they are not offered').toContain('They are offered no **Take order**, **Ready** or **Can\'t make**');
    expect(text, 'their list follows the bar, and the bell does not count them').toContain('Their list follows the bar by itself while the screen says **Live**');
    expect(text).toContain('and the bell, the pop-up prompts and the sound do not count them');
    expect(text, 'they hand back a ticket they hold').toContain('and **Hand back** on a ticket they hold: it goes back in the queue and a person who works the bar takes it');
    expect(text, 'no sentence says their list does not update by itself').not.toMatch(/list does not update by itself/);
    expect(text, 'no sentence says the Supervisor cannot open Bar Orders').not.toMatch(/cannot open \*\*Bar Orders\*\*/);
    expect(text, 'no sentence says a supervisor cannot see a ticket to take over').not.toMatch(/cannot see a ticket to take (it )?over/);
    expect(chapter('kitchen-staff'), 'the old note (a supervisor cannot hand back, a manager with both rights must take it over) is gone').not.toContain('can take a ticket over but then cannot make it, hand it back or send it');
    expect(chapter('kitchen-staff')).not.toContain('a manager who has both rights takes it over from them');
    expect(chapter('not-yet'), 'the limits chapter says the rest of the Taking over note').toContain('The ready-made **Supervisor** role opens **Bar Orders** to look at the tickets and take one over');
    // FND-160: only the owner is asked Create it anyway.
    expect(chapter('first-day'), 'the groups paragraph says only the owner is asked').toContain('Only the company\'s **owner** is asked **Create it anyway?**');
    expect(chapter('first-day'), 'the careful note says where and what the Activity log says').toContain('the Activity log says that they confirmed it and which group it looks like');
    expect(chapter('troubleshooting'), 'the troubleshooting row says only the owner is offered it').toContain('The company\'s owner is also offered **Create it anyway** for a name that only looks like another\'s');
    // FND-342: Purchasing in the Activity log covers both names.
    expect(chapter('owner'), 'the Activity log paragraph says what Purchasing picks out').toContain('the goods that waited for a second person');
    expect(chapter('owner'), 'a stock group made anyway says so').toContain('A stock group that the owner made or renamed anyway, under a name that only looks like another group\'s, says so in its line');
  });

  test('the manual says what phone batch P2 left for W12: a gift card sale refunded, a lost card replaced at the till, a switched-off link, a gift slip reported, the 90 days, the screenshot block, stock above the limit, an approved stock take booked, a second person confirming, a station ticket taken over, a cash out that sends first, the receiving boxes, and what the phone still lacks', () => {
    const text = manualPlainText();
    const chapter = (id: string): string => (MANUAL.find((c) => c.id === id)?.sections ?? []).map((s) => `${s.title} ${s.blocks.map(textOf).join(' ')}`).join(' ');
    // The phone chapter.
    expect(text, 'a gift card sale is refunded whole on the phone').toContain('the whole payment goes back at once and the card is cancelled with it');
    expect(text, 'the three reasons it is refused').toContain('was replaced by a new card, or is not issued yet');
    expect(text, 'a lost card at the till').toContain('**Lost a gift card.**');
    expect(text).toContain('Cancel it and issue a new one');
    expect(text, 'a link a manager switched off').toContain('This link was switched off. The receipt can still be printed.');
    expect(text, 'a printed gift slip is reported, never the code').toContain('never the card\'s code');
    expect(text, 'the 90 days message').toContain('Your sign-in on this phone ended after 90 days. Sign in again.');
    expect(text, 'the screenshot block').toContain('shows a black picture in screenshots, in screen recordings and in the list of open apps');
    expect(text, 'stock above the second-person limit on the phone').toContain('Adding stock worth more than the company\'s second-person limit is held');
    // The owner, the station, the cashier, the store keeper.
    expect(text, 'an approved stock take is booked').toContain('Stock takes approved, waiting to be booked');
    expect(text).toContain('**Book the stock**');
    expect(text, 'a second person confirms with their own details').toContain('**Someone else confirms, with their own details**');
    // W14 (P3): such a person has the Station tab now.
    expect(text, 'the phone Station tab take over').toContain('has the **Station** tab as well, to look at the tickets and take one over');
    expect(text).not.toContain('has no Station tab and cannot do this from a phone');
    expect(text, 'a cash out sends what waits first').toContain('first sends what is waiting from the phone');
    expect(text, 'the receiving boxes').toContain('the delivery\'s temperature must be a number');
    // What the phone lacks, and the old limits that are gone.
    expect(chapter('not-yet'), 'the limits chapter says what is not on the phone').toContain('to undo a production run, to receive goods without an order');
    // W14 (P3): the arrived, refused and empty-weight boxes say what they want too, so the limit is gone from the limits chapter.
    expect(chapter('not-yet'), 'the three boxes no longer ignore text').not.toContain('treat text that is not a number as nothing');
    expect(chapter('phone'), 'the boxes say what they want').toContain('how many arrived, how many were refused and the weight of an empty container must be numbers');
    expect(chapter('troubleshooting'), 'the 90 days is in troubleshooting').toContain('ended after 90 days');
    expect(chapter('troubleshooting'), 'a gift card sale not yet issued').toContain('has not been issued yet because the bill is not paid in full');
    expect(chapter('phone'), 'the old stock limit is gone').not.toContain('or approve and reconcile a stock take');
    expect(chapter('phone'), 'the old cash out limit is gone').not.toContain('while earlier changes of the shift are still waiting to be sent) nobody');
    expect(text, 'no sentence says the settings have no box').not.toMatch(/(second-person limit|screenshots)[^.]*no box on the website/i);
  });

  test('the manual says what W14 built: who confirms which adjustment, a supervisor who hands a ticket back and whose list is live, every kind of activity named, the group the window names, and what phone batches P3 and P4 added and still lack', () => {
    const text = manualPlainText();
    const chapter = (id: string): string => (MANUAL.find((c) => c.id === id)?.sections ?? []).map((s) => `${s.title} ${s.blocks.map(textOf).join(' ')}`).join(' ');
    // FND-341, FND-344: each kind of adjustment has its own right, and a person who only approves stock takes finds the screen.
    expect(chapter('owner'), 'an adjustment that waits for a second person is confirmed by the stock take right, the others by the adjustment right').toContain('A person who may approve stock takes confirms an adjustment that waits for a second person; a person who may approve stock adjustments approves the other adjustments');
    expect(chapter('manager'), 'the table row says which right decides which').toContain('An adjustment needs the right to approve stock adjustments; a stock take needs the right to approve stock takes.');
    expect(chapter('manager'), 'another person confirms with their own details and needs the same right').toContain('with **Another person confirms**, and they need that right too');
    expect(chapter('manager'), 'a person who only approves stock takes finds Adjustments').toContain('A person whose role may only approve stock takes finds **Adjustments** under **Stock** as well, with the adjustments that waited for a second person and what each is worth');
    expect(chapter('troubleshooting'), 'the troubleshooting step says it too').toContain('a person whose role may only approve stock takes finds **Adjustments** under **Stock** too');
    // FND-345, FND-343: a supervisor who does not work the bar hands a ticket back, and the limits say what is left.
    expect(chapter('not-yet'), 'the limit says the role can hand back and its list is live').toContain('it can hand the ticket back, and the bar takes it. Its list follows the bar by itself.');
    // Phone batch P5 (phone 984c7b8): the phone hands a ticket back too, so no limit says it cannot.
    expect(chapter('not-yet'), 'the phone hands a ticket back now').toContain('On a phone the role has the **Station** tab to look, take over and hand a ticket back.');
    expect(chapter('not-yet'), 'no limit says the phone cannot hand a ticket back').not.toContain('cannot yet hand a ticket back there');
    expect(chapter('phone'), 'the Station tab for a person who may only approve voids').toContain('has the Station tab too. It shows the tickets and **Take over** on a ticket another person is preparing');
    expect(chapter('phone'), 'a person who may only approve voids hands a ticket back on the phone').toContain('Once you have taken a ticket over, **Hand back** puts it back in the queue for the bar to take. **Take order**, **Ready** and **Can\'t make** are for people whose role works at a station, and the screen says so. **Hand back** needs a signal.');
    expect(chapter('phone'), 'the old limit is gone').not.toContain('cannot hand a ticket back on the phone');
    expect(chapter('phone'), 'the old sentence that offered no Hand back is gone').not.toContain('offers no **Take order**, **Ready**, **Can\'t make** or **Hand back**');
    expect(chapter('kitchen-staff'), 'the phone paragraph names the tab').toContain('has the **Station** tab as well, to look at the tickets and take one over');
    expect(chapter('kitchen-staff'), 'the phone paragraph says Hand back is there').toContain('On the phone such a person has **Hand back** on a ticket they took over, as on **Bar Orders**; **Ready** and **Can\'t make** stay with the roles that work at a station.');
    expect(chapter('kitchen-staff'), 'the old phone limit is gone').not.toContain('On the phone such a person cannot yet hand a ticket back');
    // FND-346: every kind of activity the Activity log can pick out is named in the owner chapter, and the ones this batch added come with what they hold.
    const firstNew = AUDIT_AREAS.findIndex(([, name]) => name === 'Preparation stations');
    expect(firstNew, 'the new kinds are in the list').toBeGreaterThan(0);
    for (const [, name] of AUDIT_AREAS.slice(firstNew)) expect(chapter('owner'), `the owner chapter names the area ${name}`).toContain(`**${name}**`);
    expect(chapter('owner'), 'Roles also picks out the rights given to ready-made roles').toContain('**Roles** also picks out the rights given to the ready-made roles');
    expect(chapter('owner'), 'what the ZestPoint team area holds').toContain('**Done by the ZestPoint team** picks out what ZestPoint\'s own team did on your company');
    // FND-347: which group the window names.
    expect(chapter('first-day'), 'the group the window names').toContain('the window names the one with the very same name first (even if it is switched off), then one that is switched on, then the first in the list');
    // P3: the 90 days, and the receiving boxes.
    expect(chapter('phone'), 'the phone believes the server about the 90 days').toContain('ZestPoint tells the phone when it is the 90 days, and the phone believes it; if ZestPoint gives no reason, the phone counts the 90 days itself');
    expect(chapter('troubleshooting'), 'the troubleshooting row has the fallback').toContain('ZestPoint tells the phone when it is the 90 days. If it does not say why');
    expect(chapter('troubleshooting')).not.toContain('A phone that was signed in before it began to keep that day says only');
    // P3: a waiting adjustment is shown on the phone to the stock take approver, an ordinary one to the adjustment approver.
    expect(chapter('phone'), 'who is shown which adjustment on the phone').toContain('An adjustment that waits for a second person is shown to a person who may approve stock takes, with **Confirm** and what it is worth when ZestPoint sends a value; that person need not be able to see stock. An ordinary one is shown to a person who may approve stock adjustments and can see stock (or approve stock takes), with **Approve**.');
    expect(chapter('phone'), 'a person who may only approve adjustments, and sees no stock, is not offered the list').toContain('A person who may approve stock adjustments only, and can neither see stock nor approve stock takes, is not offered the list.');
    expect(chapter('phone'), 'the old rule that both need the right to see stock is gone').not.toContain('both need the right to see stock');
    // P4: seven sentences.
    expect(chapter('phone'), 'a bill refunded in full stays in the list').toContain('A bill that was refunded in full stays in this list, with **Refunded** beside its number: open it to see its refund slips.');
    expect(chapter('phone'), 'an old refund gets its slip').toContain('under **Refunds with no slip yet**, with its amount, its day and **Make its slip**');
    expect(chapter('phone'), 'a receipt says the cash owed back and the shortfall forgiven').toContain('a receipt says **Cash owed back to the customer** when more cash was taken than the bill came to, and **Shortfall forgiven by a manager** when a manager forgave what was missing');
    expect(chapter('phone'), 'the receipt link switched off on the phone').toContain('A person whose role may refund sees **Switch the link off** under **Copy the link**');
    expect(chapter('phone')).toContain('**Keep the link** leaves it as it is. It needs a signal and is never kept to be sent later.');
    expect(chapter('phone'), 'what a stock take difference is worth').toContain('(**All the differences together: 550.00 short**), and a line whose item has no known cost is not in the total, which says how many are left out');
    expect(chapter('phone'), 'the loss-prevention alert filters').toContain('**Any rule**, **Any branch** and **Anyone** narrow the alerts to one rule, one branch or one person, and **Clear the filters** puts all back');
    expect(chapter('phone'), 'the photo viewer is built').toContain('You can look at the photos of a problem');
    // What the phone still lacks (FND-349 and the others), and what is no longer listed.
    // Phone batch P5: a refund slip's link is switched off on the phone (FND-349), so it is described and not listed as a limit.
    expect(chapter('phone'), 'a refund slip\'s link is switched off on the phone').toContain('On a refund slip, a person who may refund sees **Switch the link off** under **Share** and **Copy**. The phone asks first: the link will stop working for good, anyone who has it will see nothing, and a new link is never made; the slip can still be printed. Press **Keep the link** to leave it. It needs a signal and is never kept to be sent later. When it is done the slip says the link was switched off, shows no link, and the printed slip has no QR code.');
    expect(chapter('not-yet'), 'FND-349 is no longer a limit').not.toContain('cannot switch a refund slip');
    expect(chapter('not-yet'), 'no layby screen on the phone').toContain('**The phone has no layby screen.**');
    expect(chapter('not-yet'), 'a stock take approver who cannot view stock takes sees only the adjustments on the phone (FND-360)').toContain('**On the phone, a person who may approve stock takes but cannot view them** sees the stock adjustments waiting for them on **Waiting for your approval**, and not the stock takes themselves; the website\'s **Stock Take** has them.');
    expect(chapter('not-yet'), 'the old limit, that such a person is shown no adjustments on the phone, is gone').not.toContain('is not shown, on the phone\'s **Waiting for your approval**, the stock adjustments that wait for a second person');
    expect(chapter('not-yet'), 'the photo viewer is not listed as missing').not.toMatch(/photo[^.]*(cannot|not yet)[^.]*phone|phone[^.]*photo[^.]*(cannot|not yet)/i);
    expect(text, 'no sentence says the phone cannot show what a stock take difference is worth').not.toMatch(/phone[^.]*(does not|cannot)[^.]*what a stock take difference is worth/i);
  });

  test('the manual says what the plans and pricing change built: five plans, build your own, naira and US dollars, yearly with two months free, an agreed price, and the limits that are left', () => {
    const text = manualPlainText();
    const chapter = (id: string): string => (MANUAL.find((c) => c.id === id)?.sections ?? []).map((s) => `${s.title} ${s.blocks.map(textOf).join(' ')}`).join(' ');
    expect(chapter('owner'), 'the owner chapter names the five plans').toContain('**Essential**, **Plus**, **Pro**, **Premium** and **Enterprise**');
    expect(chapter('owner'), 'and building your own').toContain('**build your own**');
    expect(chapter('owner'), 'an agreed price is named').toContain('**Agreed price**');
    expect(chapter('first-day'), 'registration shows the plan').toContain('Your plan');
    // The names of the plans that were sold for bars alone are gone, and the old yearly claim with them.
    for (const old of ['Express Bar', 'Cocktail Pro', 'Enterprise Lounge']) expect(text, `the manual no longer names ${old}`).not.toContain(old);
    expect(text, 'the old yearly discount is gone').not.toMatch(/20 ?%[^.]*(year|annual)|(year|annual)[^.]*20 ?%/i);
    // What is not built stays listed as not built (Hard stop 9).
    expect(chapter('not-yet'), 'only naira and US dollars').toMatch(/naira and US dollars/i);
    expect(chapter('not-yet'), 'a real payment provider is not there yet').toMatch(/payment provider/i);
  });
});

test.describe('The manual: the Price Checker that hides the other screens (no browser)', () => {
  test('the manual says what the Price Checker programme built, and says what is not proved or not possible', () => {
    const chapter = (id: string): string => (MANUAL.find((c) => c.id === id)?.sections ?? []).map((s) => `${s.title} ${s.blocks.map(textOf).join(' ')}`).join(' ');
    // The wizard has an optional fifth step, and the checklist on the dashboard reopens the wizard.
    expect(chapter('first-day'), 'the wizard has an optional fifth step').toContain('there is also an optional fifth step, **Price Checker**, after Plan');
    expect(chapter('first-day'), 'a row of the checklist reopens the wizard at its step').toContain('Each row of that list has an **Open** button that takes you back into the wizard at that step');
    expect(chapter('first-day'), 'the optional step is marked and never counts').toContain('it never counts towards the percentage, and the list goes away once Brand, Staff & roles and Plan are done');
    // The question, who is asked, what yes does, and how the screens come back.
    const owner = chapter('owner');
    expect(owner, 'who will use it').toContain('**Who will use the Price Checker?**: **Customers**, **Staff** or **Both**');
    expect(owner, 'the hiding question is only for customers').toContain('Only when customers are among them it asks **Hide the other screens on the Price Checker?**');
    expect(owner, 'the next step after saving').toContain('add a person with the role **Price Checker (customer)**');
    expect(owner, 'full screen needs a touch').toContain('a big **Tap to start** screen asks for one touch, because a browser goes full screen only from a touch');
    expect(owner, 'nothing else is shown and there is no sign-out').toContain('no menu, no search for other screens, no Help, no bell, and no way to sign out');
    expect(owner, 'the device remembers it').toContain('**The device remembers it.**');
    expect(owner, 'two ways to bring the screens back, one pair').toContain('a staff code and PIN, or an e-mail and password, of someone who holds the right to set the Price Checker up at this branch');
    expect(owner, 'a hidden Price Checker has no sign-out: the hold opens the restore window').toContain('there is no sign-out at all: the hold opens **Bring the screens back** instead');
    expect(owner, 'pinning can be left unless the phone is managed').toContain('a person can leave it by holding Back and Overview');
    expect(chapter('troubleshooting'), 'the hold does not sign a hidden device out').toContain('where the company hides the other screens, the hold opens **Bring the screens back** instead');
    expect(chapter('not-yet'), 'a Price Checker phone that restarts with no signal asks for a PIN').toContain('A Price Checker phone that restarts with no signal asks for a PIN');
    expect(owner, 'a keyboard has a way in too').toContain('press Tab until the hidden **Bring the screens back** button shows');
    expect(owner, 'a wrong pair changes nothing').toContain('the window says so in one line and the Price Checker stays as it was');
    expect(owner, 'the set-up panel on the look-up screen').toContain('**Shoppers\' price checkers show only the look-up**');
    expect(owner, 'the phone does the same its own way').toContain('in place of **Tap to start** the app hides the phone\'s own bars and pins itself to the screen');
    // Honesty: what is not proved, and what the website cannot do.
    expect(owner, 'screen pinning has not been tried on a real phone, and it is not a lock').toContain('Screen pinning and the hidden bars have not been tried on a real phone yet.');
    expect(owner).toContain('Pinning is not a lock');
    expect(chapter('not-yet'), 'the limit chapter lists it too').toContain('neither has been tried on a real phone yet');
    expect(chapter('not-yet'), 'the website cannot stop Esc, closing the tab or the address bar').toContain('a person at a keyboard can still leave full screen with the Esc key (it asks again), close the tab or use the browser\'s address bar');
    expect(chapter('troubleshooting'), 'a row for Tap to start').toContain('A screen that says **Tap to start**');
    expect(chapter('troubleshooting'), 'a row for the details not being right').toContain('says the details are not right');
  });
});

/**
 * Where the manual describes the screen of each guided tour (FND-154). A tour is the sign that a screen is one of the main ones, and the owner's rule is that the manual
 * follows every screen: a new tour with no place here fails the test below, and so does a place that does not name the screen (a section moved, renamed or never written).
 * `screen` is the name the section uses for the screen, as the menu does.
 */
const TOUR_IN_MANUAL: Readonly<Record<string, { readonly section: string; readonly screen: string }>> = {
  'pos': { section: 'till', screen: 'The till' },
  'stock.items': { section: 'fd-items', screen: 'Items' },
  'purchasing.orders': { section: 'buying', screen: 'Purchase Orders' },
  'purchasing.receiving': { section: 'sk-waiting', screen: 'Goods Receiving' },
  'customers': { section: 'cashier-points-cards', screen: 'Customers' },
  'stock.prices': { section: 'owner-branches', screen: 'Prices and Menus' },
  'head.report.overview': { section: 'owner-screens', screen: 'Head Office Overview' },
  'head.report.compare': { section: 'owner-screens', screen: 'Branch Comparison' },
  'messages': { section: 'who-is-told', screen: 'Messages' },
  'head.report.loss': { section: 'owner-loss', screen: 'Loss Prevention' },
  'pos.report.giftcards': { section: 'owner-money', screen: 'Gift Cards' },
  'pos.report.summary': { section: 'owner-morning', screen: 'Daily Summary' },
  'dailysummary': { section: 'owner-morning', screen: 'Daily Summary Set-up' },
  'pos.kitchen': { section: 'ks-tickets', screen: 'Kitchen Display' },
  'pos.stations': { section: 'fd-stations', screen: 'Preparation Stations' },
  'inventory.production': { section: 'kd-batches', screen: 'Production' },
  'inventory.issues': { section: 'sk-issues', screen: 'Store Issues' },
  'inventory.foodcost': { section: 'kd-cost', screen: 'Food Cost' },
  'purchasing.marketruns': { section: 'kd-buy', screen: 'Market Runs' },
  'pos.tables': { section: 'fd-tables', screen: 'Tables' },
  'pos.printers': { section: 'fd-stations', screen: 'Printers' },
  'pos.taxrates': { section: 'fd-tax', screen: 'Tax Rates' },
  'pos.sales': { section: 'cashier-receipt', screen: 'My Sales' },
  'pos.report.tax': { section: 'acc-sales-tax', screen: 'Sales Tax Report' },
  'pos.report.pricediffs': { section: 'owner-price-differences', screen: 'Offline Price Differences' },
  'pos.tips': { section: 'owner-money', screen: 'Tips' },
  'pos.laybys': { section: 'cashier-points-cards', screen: 'Laybys' },
  'pos.pricelookup': { section: 'cashier-lookup', screen: 'Price Look-up' },
  'stock.consignment': { section: 'sk-consignment', screen: 'Consignment Out' },
  'ledger.accounts': { section: 'acc-ledger', screen: 'Chart of Accounts' },
  'ledger.entries': { section: 'acc-entries', screen: 'Ledger Entries' },
  'ledger.lock': { section: 'acc-lock', screen: 'Period Lock' },
  'ledger.report.balance': { section: 'acc-statements', screen: 'Balance Sheet' },
  'ledger.report.statement': { section: 'acc-statements', screen: 'Account Statement' },
  'subscription': { section: 'owner-subscription', screen: 'Subscription' }
};

const textOf = (b: Block): string => {
  switch (b.kind) {
    case 'p': case 'note': return b.text;
    case 'steps': case 'list': return b.items.join(' ');
    case 'table': return [b.caption ?? '', ...b.head, ...b.rows.map((r) => r.join(' '))].join(' ');
    case 'screenshot': case 'diagram': return `${b.caption} ${b.alt}`;
  }
};

test.describe('Every screen with a guided tour has its place in the manual (FND-154)', () => {
  test('each tour names the section of the manual that describes its screen, and that section does name it', () => {
    const sections = new Map(MANUAL.flatMap((c) => c.sections.map((s) => [s.id, `${s.title} ${s.blocks.map(textOf).join(' ')}`.replace(/\*\*/g, '').toLowerCase()] as const)));
    const tours = TOURS.filter((t) => t.nav).map((t) => t.key);
    for (const key of tours) {
      const place = TOUR_IN_MANUAL[key];
      expect(place, `The tour "${key}" has no place in the manual: write the section that describes its screen and add it to TOUR_IN_MANUAL (e2e/help.spec.ts)`).toBeDefined();
      const text = sections.get(place!.section);
      expect(text, `The tour "${key}" is placed in the manual section "${place!.section}", and there is no such section`).toBeDefined();
      expect(text!, `The manual section "${place!.section}" does not name "${place!.screen}", the screen of the tour "${key}"`).toContain(place!.screen.toLowerCase());
    }
    for (const key of Object.keys(TOUR_IN_MANUAL)) expect(tours, `TOUR_IN_MANUAL names the tour "${key}", which does not exist (a tour removed or renamed)`).toContain(key);
  });
});

test.describe('The manual in ZestPoint', () => {
  test('Help opens it, the contents list every chapter, a chapter shows its title, and the PDF link points at a real PDF', async ({ page }) => {
    test.slow();
    await ownerInApp(page);
    await page.getByTestId('help-open').click();
    const item = page.getByTestId('help-manual');
    await expect(item).toBeVisible();
    await expect(item).toContainText('The manual');
    await expect(item).toContainText('How everything works and connects');
    await item.click();
    await expect(page).toHaveURL(/\/app\/help$/);
    await expect(page.getByTestId('help-title')).toHaveText('The ZestPoint manual');

    // The contents list every chapter, in order, and the first chapter is open.
    const toc = page.getByTestId('help-toc');
    for (const c of MANUAL) await expect(toc.getByTestId(`help-toc-${c.id}`)).toContainText(c.title);
    await expect(page.getByTestId('help-chapter-title')).toHaveText(MANUAL[0]!.title);

    await page.getByTestId('help-toc-cashier').click();
    await expect(page).toHaveURL(/\/app\/help\/cashier$/);
    await expect(page.getByTestId('help-chapter-title')).toHaveText('For the cashier');
    await expect(page.getByTestId('help-audience')).toContainText('Cashier');
    await expect(page.getByTestId('help-next')).toBeVisible();
    await expect(page.getByTestId('help-prev')).toBeVisible();

    // An address that is not a chapter says so plainly instead of showing nothing.
    await page.goto('/app/help/no-such-chapter');
    await expect(page.getByTestId('help-unknown')).toContainText('There is no chapter called "no-such-chapter"');

    // The PDF link points at a file that exists and is a PDF.
    const link = page.getByTestId('help-pdf');
    await expect(link).toHaveAttribute('href', '/manual/ZestPoint-Manual.pdf');
    await expect(link).toHaveAttribute('download', /\.pdf$/);
    const response = await page.request.get('/manual/ZestPoint-Manual.pdf');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('pdf');
    const body = await response.body();
    expect(body.length, 'a real PDF is more than a few kilobytes').toBeGreaterThan(20_000);
    expect(body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  test('search narrows the sections and says plainly when nothing matches; a job narrows the contents; a section link opens its section', async ({ page }) => {
    test.slow();
    await ownerInApp(page);
    await page.goto('/app/help');
    const toc = page.getByTestId('help-toc');
    const all = MANUAL.length;
    await expect(toc.locator('a[data-testid^="help-toc-"]:not([data-testid^="help-toc-section-"])')).toHaveCount(all);

    // A word narrows the list to the sections that mention it.
    await page.getByTestId('help-search').fill('expiry');
    await expect(page.getByTestId('help-result-count')).toContainText('match');
    const narrowed = await toc.locator('a[data-testid^="help-toc-"]:not([data-testid^="help-toc-section-"])').count();
    expect(narrowed).toBeGreaterThan(0);
    expect(narrowed).toBeLessThan(all);
    await expect(page.getByTestId('help-content')).toContainText(/expiry/i);
    // Every word must be there, in any order.
    await page.getByTestId('help-search').fill('expiry shelf');
    await expect(page.getByTestId('help-section-kd-receive')).toBeVisible();

    // Nothing matches: it says so, plainly, and the contents say so too.
    await page.getByTestId('help-search').fill('zzzqqqxx');
    await expect(page.getByTestId('help-no-match')).toContainText('No section matches "zzzqqqxx"');
    await expect(page.getByTestId('help-result-count')).toContainText('Nothing matches');
    await expect(page.getByTestId('help-toc-empty')).toBeVisible();
    await page.getByTestId('help-no-match-clear').click();
    await expect(page.getByTestId('help-search')).toHaveValue('');
    await expect(page.getByTestId('help-no-match')).toHaveCount(0);
    await expect(toc.getByTestId(`help-toc-${MANUAL[0]!.id}`)).toBeVisible();

    // A job chip narrows the contents to the chapters written for it (and those for everyone), and pressing it again undoes it.
    await page.getByTestId('help-role-store').click();
    await expect(page.getByTestId('help-role-store')).toHaveAttribute('aria-pressed', 'true');
    await expect(toc.getByTestId('help-toc-store-keeper')).toBeVisible();
    await expect(toc.getByTestId('help-toc-accountant')).toHaveCount(0);
    await expect(toc.getByTestId('help-toc-cashier')).toHaveCount(0);
    await expect(toc.getByTestId('help-toc-connects')).toBeVisible();          // for everyone
    await expect(page.getByTestId('help-chapter-title')).toBeVisible();
    await page.getByTestId('help-role-store').click();
    await expect(toc.getByTestId('help-toc-accountant')).toBeVisible();
    await page.getByTestId('help-role-cashier').click();
    await expect(toc.getByTestId('help-toc-cashier')).toBeVisible();
    await expect(toc.getByTestId('help-toc-store-keeper')).toHaveCount(0);
    // Opening a chapter keeps the job that was picked.
    await toc.getByTestId('help-toc-cashier').click();
    await expect(page).toHaveURL(/\/app\/help\/cashier$/);
    await expect(page.getByTestId('help-role-cashier')).toHaveAttribute('aria-pressed', 'true');
    await expect(toc.getByTestId('help-toc-store-keeper')).toHaveCount(0);
    await page.getByTestId('help-role-all').click();
    await expect(toc.getByTestId('help-toc-store-keeper')).toBeVisible();

    // A link to a section opens that chapter and brings the section to the top of the screen.
    await page.goto('/app/help/kitchen-day#kd-expiry');
    const section = page.getByTestId('help-section-kd-expiry');
    await expect(section).toBeVisible();
    await expect(section).toBeInViewport();
    await expect(section.getByRole('heading', { level: 3 })).toContainText('Expiry alerts');
    // The link beside a section's title carries the address to copy.
    await expect(page.getByTestId('help-anchor-kd-expiry')).toHaveAttribute('href', /\/app\/help\/kitchen-day#kd-expiry$/);
    // The contents of the open chapter list its sections, each a link.
    await page.getByTestId('help-toc-section-kd-batches').click();
    await expect(page).toHaveURL(/\/app\/help\/kitchen-day#kd-batches$/);
    await expect(page.getByTestId('help-section-kd-batches')).toBeInViewport();
  });

  test('every picture in the manual loads, in the Help screen and on the page the PDF is printed from; the two pages carry the same chapters', async ({ page }) => {
    test.slow();
    const expected = MANUAL.flatMap((c) => c.sections.flatMap((s) => s.blocks)).filter((b) => b.kind === 'screenshot').length;
    expect(expected).toBeGreaterThan(20);

    await page.goto('/manual-print');
    await expect(page.getByTestId('manual-print')).toBeVisible();
    await expect(page.getByTestId('manual-cover')).toBeVisible();
    await page.waitForFunction(() => [...document.images].every((i) => i.complete), undefined, { timeout: 60_000 });
    const pictures = await page.evaluate(() => [...document.images].map((i) => ({ src: i.getAttribute('src') ?? '', ok: i.naturalWidth > 0, alt: i.alt })));
    expect(pictures.length).toBe(expected);
    expect(pictures.filter((p) => !p.ok).map((p) => p.src), 'pictures that did not load').toEqual([]);
    expect(pictures.filter((p) => p.alt.trim().length < 20).map((p) => p.src), 'pictures with no real description').toEqual([]);
    await expect(page.locator('article[data-chapter]')).toHaveCount(MANUAL.length);
    await expect(page.locator('[data-toc-page]')).toHaveCount(MANUAL.length);
    await expectHeadingsInOrder(page, '[data-testid="manual-print"]');

    // The same pictures in the Help screen: open every chapter that has one and look at them.
    await ownerInApp(page);
    for (const c of MANUAL.filter((m) => m.sections.some((s) => s.blocks.some((b) => b.kind === 'screenshot')))) {
      await page.goto(`/app/help/${c.id}`);
      await expect(page.getByTestId('help-chapter-title')).toHaveText(c.title);
      const images = page.locator('[data-testid="help-content"] img');
      const n = await images.count();
      expect(n, `pictures in ${c.id}`).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) await images.nth(i).scrollIntoViewIfNeeded();
      await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="help-content"] img')].every((i) => (i as HTMLImageElement).complete), undefined, { timeout: 20_000 });
      const broken = await images.evaluateAll((list) => list.filter((i) => (i as HTMLImageElement).naturalWidth === 0).map((i) => i.getAttribute('src')));
      expect(broken, `broken pictures in ${c.id}`).toEqual([]);
      await expect(page.locator('[data-testid="help-content"] .blk-missing')).toHaveCount(0);
    }
  });

  test('the headings of every chapter are in order, and both pictures (diagrams) are drawn with a description', async ({ page }) => {
    test.slow();
    await ownerInApp(page);
    for (const c of MANUAL) {
      await page.goto(`/app/help/${c.id}`);
      await expect(page.getByTestId('help-chapter-title')).toHaveText(c.title);
      await expectHeadingsInOrder(page, '[data-testid="help"]');
    }
    await page.goto('/app/help/connects');
    for (const id of ['connect', 'journey']) {
      const svg = page.getByTestId(`diagram-${id}`);
      await expect(svg).toBeVisible();
      expect(((await svg.getAttribute('aria-label')) ?? '').length, `the ${id} diagram has a description`).toBeGreaterThan(80);
    }
  });

  test('a phone can read it: no sideways scrolling in any chapter, the contents fold away, and the controls can be pressed', async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 320, height: 640 });
    await ownerInApp(page);
    await page.goto('/app/help');
    await expect(page.getByTestId('help-toc')).toBeHidden();
    await page.getByTestId('help-toc-toggle').click();
    await expect(page.getByTestId('help-toc')).toBeVisible();
    for (const c of MANUAL) await expect(page.getByTestId(`help-toc-${c.id}`)).toBeVisible();
    await page.getByTestId('help-toc-first-day').click();
    await expect(page.getByTestId('help-chapter-title')).toHaveText(MANUAL.find((c) => c.id === 'first-day')!.title);
    await expect(page.getByTestId('help-toc')).toBeHidden();

    const sideways = async (): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    for (const c of MANUAL) {
      await page.goto(`/app/help/${c.id}`);
      await expect(page.getByTestId('help-chapter-title')).toBeVisible();
      expect(await sideways(), `${c.id} scrolls sideways on a phone`).toBeLessThanOrEqual(0);
    }
    // Searching and picking a job work with a thumb: the search result list does not push the page sideways either.
    await page.goto('/app/help');
    await page.getByTestId('help-search').fill('payment');
    await expect(page.getByTestId('help-result-count')).toContainText('match');
    expect(await sideways()).toBeLessThanOrEqual(0);
    for (const sel of ['help-role-owner', 'help-pdf', 'help-search']) {
      const box = await page.getByTestId(sel).boundingBox();
      expect(box?.height ?? 0, `${sel} is tall enough to press`).toBeGreaterThanOrEqual(36);
    }
  });

  test('in a dark theme the manual is readable: words, contents, notes, tables and chips all have the contrast the rules ask for', async ({ page }) => {
    test.slow();
    await ownerInApp(page, 'Nightclub');                              // its theme preset has a dark background
    await page.goto('/app/help/troubleshooting');
    await expect(page.getByTestId('help-chapter-title')).toBeVisible();
    const canvas = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--canvas-rgb').trim());
    expect(Number(canvas.split(/\s+/)[0]), `the theme under test is dark (canvas ${canvas})`).toBeLessThan(80);
    for (const [what, selector] of [['a paragraph', '.blk-p'], ['a table cell', '.blk-table td'], ['a table heading', '.blk-table th'], ['the contents', '.toc-link'], ['a chip', '.chip:not(.chip-on)'], ['the section title', '.section-title']] as const) {
      expect(await contrastOf(page, selector), `${what} in the dark theme`).toBeGreaterThanOrEqual(4.5);
    }
    await page.goto('/app/help/phone');
    await expect(page.getByTestId('help-chapter-title')).toBeVisible();
    expect(await contrastOf(page, '.blk-note-label'), 'a note\'s label').toBeGreaterThanOrEqual(4.5);
    await page.goto('/app/help/connects');
    await expect(page.getByTestId('diagram-connect')).toBeVisible();
    const svgText = await page.getByTestId('diagram-connect').locator('text.line').first().evaluate((el) => getComputedStyle(el).fill);
    expect(svgText, 'diagram writing is drawn in the theme\'s text colour, not a fixed dark one').not.toBe('rgb(0, 0, 0)');
  });

  test('in a light theme the same things are readable too', async ({ page }) => {
    test.slow();
    await ownerInApp(page, 'Restaurant');                             // its theme preset is light
    await page.goto('/app/help/troubleshooting');
    await expect(page.getByTestId('help-chapter-title')).toBeVisible();
    const canvas = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--canvas-rgb').trim());
    expect(Number(canvas.split(/\s+/)[0]), `the theme under test is light (canvas ${canvas})`).toBeGreaterThan(180);
    for (const selector of ['.blk-p', '.blk-table td', '.blk-table th', '.toc-link', '.chip:not(.chip-on)', '.section-title']) {
      expect(await contrastOf(page, selector), selector).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('printing the manual page: the whole book is on one page in print order, with a cover and contents', async ({ page }) => {
    await page.goto('/manual-print');
    await expect(page.getByTestId('manual-toc')).toBeVisible();
    for (const c of MANUAL) await expect(page.getByTestId('manual-toc')).toContainText(c.title);
    await page.goto('/manual-print?only=cashier');
    await expect(page.locator('article[data-chapter]')).toHaveCount(1);
    await expect(page.getByTestId('manual-cover')).toHaveCount(0);
    await page.goto('/manual-print?only=front');
    await expect(page.locator('article[data-chapter]')).toHaveCount(0);
    await expect(page.getByTestId('manual-cover')).toBeVisible();
  });

  test('somebody who is not signed in is asked to sign in before the manual in the application opens', async ({ page }) => {
    await page.goto('/app/help');
    await expect(page).toHaveURL(/\/login/);
  });
});
