import { Page, expect, test } from '@playwright/test';
import { addPinStaff, pinSignIn, roleIdOf } from './controls-helpers';
import { newContext } from './helpers';
import { api, ownerInApp } from './till-tax-helpers';

/**
 * W13, backend B9 (FND-160): "create anyway" for a stock group whose name only LOOKS like another group's. The server honours `confirmSimilar` for the company OWNER alone, and only for a look-alike (never for the same name, never for
 * an empty one); anyone else's flag is ignored and gets the ordinary refusal; the audit entry carries `similarTo`. The two places that make or rename a group ask the owner, "This looks like 'X'. Create it anyway?", and only their
 * yes sends the flag: the item form's window (a new group) and Stock Group Maintenance (a new group, and a rename). The website knows the owner from the session the server gave (`membership.isOwner`), not from what the person may do.
 * A person who is not the owner is shown the server's refusal in its own words, which do not name the option. Against the real server (the frozen export of backend commit aae427c, B9).
 */

interface GroupRow { id: string; name: string; isActive: boolean }
const groupsOf = async (page: Page): Promise<GroupRow[]> => (await api(page, 'GET', '/api/v1/inventory/groups?includeInactive=true')).body.result as GroupRow[];

/** The bodies of the requests that make or change a stock group, as the browser sent them. */
function watchGroupRequests(page: Page): { method: string; body: Record<string, unknown> }[] {
  const seen: { method: string; body: Record<string, unknown> }[] = [];
  page.on('request', (r) => {
    if ((r.method() === 'POST' || r.method() === 'PUT') && /\/api\/v1\/inventory\/groups(\/[0-9a-f-]+)?$/.test(new URL(r.url()).pathname)) seen.push({ method: r.method(), body: r.postDataJSON() as Record<string, unknown> });
  });
  return seen;
}

async function openNewItem(page: Page): Promise<void> {
  await page.goto('/app/inventory/items');
  await page.getByTestId('item-new').click();
  await expect(page.getByTestId('stock-card')).toBeVisible();
}

/** The Activity log's Stock kind, in the screen's own words beside the code. */
async function stockWords(page: Page, action: string): Promise<string> {
  await page.goto('/app/staff');
  await page.getByRole('tab', { name: 'Activity log' }).click();
  await page.getByTestId('audit-filter').selectOption({ label: 'Stock' });
  const line = page.getByTestId('audit-table').getByRole('row').filter({ hasText: action }).filter({ has: page.getByTestId('audit-words') }).first();
  await expect(line, `${action} with its words`).toBeVisible();
  return (await line.getByTestId('audit-words').innerText()).trim();
}

test.describe('Create it anyway: a stock group under a name that only looks like another (FND-160)', () => {
  test('the owner is asked on the item form, may use the group that exists or create the new one anyway, is never offered it for the same name, and the Activity log says it was confirmed', async ({ page }) => {
    test.slow();
    await ownerInApp(page);
    const sent = watchGroupRequests(page);
    await openNewItem(page);
    await page.getByTestId('item-group-new').click();
    await page.getByTestId('ng-name').fill('Soft Drinks');
    await page.getByTestId('ng-save').click();
    await expect(page.getByTestId('ng-form')).toHaveCount(0);
    await expect(page.getByTestId('item-group')).toHaveValue('Soft Drinks');
    expect(sent, 'an ordinary group is sent as before, with no flag').toHaveLength(1);
    expect(sent[0]!.body).not.toHaveProperty('confirmSimilar');

    // A name that only looks like it: the owner is asked, may use the group that exists, and Create group still sends nothing.
    await page.getByTestId('item-group-new').click();
    const name = page.getByTestId('ng-name');
    await name.fill('Soft Drink');
    await expect(page.getByTestId('ng-similar')).toHaveText("This looks like 'Soft Drinks'. Create it anyway?");
    await expect(page.getByTestId('ng-use-existing')).toHaveText("Use 'Soft Drinks'");
    await expect(page.getByTestId('ng-create-anyway')).toBeVisible();
    await page.getByTestId('ng-save').click();
    await expect(page.getByTestId('ng-form')).toBeVisible();
    expect(sent, 'the Create group button never sends a look-alike').toHaveLength(1);

    // The same name apart from capitals is never offered: the owner is told it exists, as anyone is.
    await name.fill('SOFT DRINKS');
    await expect(page.getByTestId('ng-clash')).toContainText("A stock group called 'Soft Drinks' already exists.");
    await expect(page.getByTestId('ng-create-anyway')).toHaveCount(0);
    await expect(page.getByTestId('ng-similar')).toHaveCount(0);

    // Their yes: the flag is sent, the group is made and chosen for the item.
    await name.fill('Soft Drink');
    await page.getByTestId('ng-create-anyway').click();
    await expect(page.getByTestId('ng-form')).toHaveCount(0);
    await expect(page.getByTestId('item-group')).toHaveValue('Soft Drink');
    await expect(page.getByText("Group 'Soft Drink' created and chosen.")).toBeVisible();
    expect(sent).toHaveLength(2);
    expect(sent[1]!.body).toMatchObject({ name: 'Soft Drink', confirmSimilar: true });
    expect((await groupsOf(page)).map((g) => g.name).sort()).toEqual(['Soft Drink', 'Soft Drinks']);

    // The server wrote what the owner confirmed, and the Activity log says it in words.
    const entries = (await api(page, 'GET', '/api/v1/audit?action=inventory.group.created&pageSize=10')).body.result.items as { detailsJson: string | null }[];
    expect(entries.some((e) => (JSON.parse(e.detailsJson ?? '{}') as { similarTo?: string }).similarTo === 'Soft Drinks'), 'one entry carries similarTo').toBe(true);
    expect(await stockWords(page, 'inventory.group.created')).toBe("A stock group was made under a name that only looks like 'Soft Drinks': the owner said to create it anyway");
  });

  test('on Stock Group Maintenance the owner is asked for a new group and for a rename, may change the name instead, and is never offered it for the same name', async ({ page }) => {
    test.slow();
    await ownerInApp(page);
    await page.goto('/app/inventory/groups');
    const sent = watchGroupRequests(page);
    const open = async (testId: string, name: string): Promise<void> => { await page.getByTestId(testId).click(); await page.getByTestId('group-name').fill(name); };
    await open('group-new', 'Soft Drinks');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-Soft Drinks')).toBeVisible();
    await open('group-new', 'Beef');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-Beef')).toBeVisible();
    await open('group-new', 'Wines');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-Wines')).toBeVisible();
    expect(sent).toHaveLength(3);
    for (const s of sent) expect(s.body).not.toHaveProperty('confirmSimilar');

    // A new group under a look-alike name: asked first, nothing sent; Change the name takes the question away and the name can be changed.
    await open('group-new', 'soft-drink');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-similar')).toContainText("This looks like 'Soft Drinks'. Create it anyway?");
    expect(sent, 'asked before anything is sent').toHaveLength(3);
    await page.getByTestId('group-change-name').click();
    await expect(page.getByTestId('group-similar')).toHaveCount(0);
    await page.getByTestId('group-name').fill('soft-drink');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-similar')).toBeVisible();
    await page.getByTestId('group-name').fill('Gin');                                            // typing another name takes the question away
    await expect(page.getByTestId('group-similar')).toHaveCount(0);
    await page.getByTestId('group-name').fill('soft-drink');
    await page.getByTestId('group-save').click();
    await page.getByTestId('group-save-anyway').click();
    await expect(page.getByTestId('group-soft-drink')).toBeVisible();
    expect(sent).toHaveLength(4);
    expect(sent[3]).toMatchObject({ method: 'POST', body: { name: 'soft-drink', confirmSimilar: true } });

    // A rename to a look-alike (of one group only: with two the server names one by a fixed rule, which the last test of this file proves): the question says Save it anyway; the flag goes with the PUT.
    await page.getByTestId('group-edit-Beef').click();
    await page.getByTestId('group-name').fill('Wine');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-similar')).toContainText("This looks like 'Wines'. Save it anyway?");
    await page.getByTestId('group-save-anyway').click();
    await expect(page.getByTestId('group-Wine')).toBeVisible();
    expect(sent).toHaveLength(5);
    expect(sent[4]).toMatchObject({ method: 'PUT', body: { name: 'Wine', confirmSimilar: true } });

    // The same name apart from capitals: not asked; the server refuses it in its own words, whoever asks.
    await open('group-new', 'SOFT DRINKS');
    await page.getByTestId('group-save').click();
    await expect(page.getByRole('alert').filter({ hasText: 'A stock group called "Soft Drinks" already exists' })).toBeVisible();
    await expect(page.getByTestId('group-similar')).toHaveCount(0);
    expect(sent, 'the same name is sent without the flag and refused').toHaveLength(6);
    expect(sent[5]!.body).not.toHaveProperty('confirmSimilar');
    await page.getByTestId('group-name').fill('Cider');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-Cider')).toBeVisible();

    // The Activity log says both.
    expect(await stockWords(page, 'inventory.group.updated')).toBe("A stock group was renamed to a name that only looks like 'Wines': the owner said to save it anyway");
  });

  test('a Company Administrator, who is not the owner, is refused a look-alike in the server\'s own words, is never asked, and the server ignores the flag if it is sent', async ({ page, browser }) => {
    test.slow();
    const who = await ownerInApp(page);
    await page.goto('/app/inventory/groups');
    await page.getByTestId('group-new').click();
    await page.getByTestId('group-name').fill('Soft Drinks');
    await page.getByTestId('group-save').click();
    await expect(page.getByTestId('group-Soft Drinks')).toBeVisible();
    const adminCode = await addPinStaff(page, 'Ada Admin', await roleIdOf(page, 'company-admin'), '7391');

    const admin = await newContext(browser);
    const ap = admin.page;
    await pinSignIn(ap, who.slug, adminCode, '7391');
    await ap.goto('/app/inventory/groups');
    const sent = watchGroupRequests(ap);
    await ap.getByTestId('group-new').click();
    await ap.getByTestId('group-name').fill('soft-drink');
    await ap.getByTestId('group-save').click();
    const refusal = ap.getByRole('alert').filter({ hasText: 'looks the same as the existing stock group "Soft Drinks"' });
    await expect(refusal).toBeVisible();
    await expect(ap.getByTestId('group-similar')).toHaveCount(0);
    await expect(ap.getByTestId('group-save-anyway')).toHaveCount(0);
    expect(await refusal.innerText(), 'the refusal does not name the option').not.toMatch(/anyway/i);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body, 'the flag is never sent by a person who is not the owner').not.toHaveProperty('confirmSimilar');

    // Even if the flag is sent by hand, the server ignores it for them and gives the ordinary refusal; nothing is made.
    const forced = await api(ap, 'POST', '/api/v1/inventory/groups', { name: 'soft-drink', code: null, description: null, parentId: null, sortOrder: 0, isActive: true, confirmSimilar: true });
    expect(forced.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(forced.body.errors ?? forced.body)).toContain('Soft Drinks');
    expect(JSON.stringify(forced.body)).not.toMatch(/anyway/i);
    expect((await groupsOf(page)).map((g) => g.name)).toEqual(['Soft Drinks']);
    await admin.context.close();
  });

  test('with a switched-off group of the very same name beside a switched-on look-alike, the owner is told the name exists and is not asked "Create it anyway?": the website names the group the server names (FND-347)', async ({ page }) => {
    test.slow();
    await ownerInApp(page);
    const body = (name: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ name, code: null, description: null, parentId: null, sortOrder: 0, isActive: true, ...extra });
    // Two groups the new name clashes with: the same name, switched off, and a look-alike, switched on (made by the owner's yes).
    const same = await api(page, 'POST', '/api/v1/inventory/groups', body('soft drinks'));
    expect(same.status, JSON.stringify(same.body).slice(0, 300)).toBeLessThan(300);
    const off = await api(page, 'PUT', `/api/v1/inventory/groups/${same.body.result.id as string}`, body('soft drinks', { isActive: false }));
    expect(off.status, JSON.stringify(off.body).slice(0, 300)).toBe(200);
    const look = await api(page, 'POST', '/api/v1/inventory/groups', body('Soft-Drinks', { confirmSimilar: true }));
    expect(look.status, JSON.stringify(look.body).slice(0, 300)).toBeLessThan(300);

    // What the server says for the new name: it names the switched-off group with the same name, and nothing can follow.
    const refused = await api(page, 'POST', '/api/v1/inventory/groups', body('Soft Drinks'));
    expect(refused.status).toBeGreaterThanOrEqual(400);
    const said = JSON.stringify(refused.body.errors ?? refused.body).replace(/\\"/g, '"');
    expect(said, 'the server names the same name first').toContain('A stock group called "soft drinks" already exists');
    expect(said).toContain('That group is switched off');

    // Stock Group Maintenance: the owner is not asked about the look-alike; the request goes and the server's words are shown.
    await page.goto('/app/inventory/groups');
    const sent = watchGroupRequests(page);
    await page.getByTestId('group-new').click();
    await page.getByTestId('group-name').fill('Soft Drinks');
    await page.getByTestId('group-save').click();
    await expect(page.getByRole('alert').filter({ hasText: 'A stock group called "soft drinks" already exists' })).toBeVisible();
    await expect(page.getByTestId('group-similar'), 'not asked about the switched-on look-alike').toHaveCount(0);
    expect(sent, 'the same name is sent, without the flag, and refused').toHaveLength(1);
    expect(sent[0]!.body).not.toHaveProperty('confirmSimilar');

    // The item form's window says the same: the group of that name exists, switched off, and there is no way to create it anyway.
    await page.goto('/app/inventory/items');
    await page.getByTestId('item-new').click();
    await expect(page.getByTestId('stock-card')).toBeVisible();
    await page.getByTestId('item-group-new').click();
    await page.getByTestId('ng-name').fill('Soft Drinks');
    await expect(page.getByTestId('ng-clash')).toContainText("A stock group called 'soft drinks' exists but is switched off.");
    await expect(page.getByTestId('ng-similar')).toHaveCount(0);
    await expect(page.getByTestId('ng-create-anyway')).toHaveCount(0);
  });
});
