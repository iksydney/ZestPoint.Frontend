import { expect, test } from '@playwright/test';
import { personOnTheirOwnScreen } from './controls-helpers';
import { choose, registerViaUi } from './helpers';
import { roleOf } from './second-person-helpers';
import { api } from './till-tax-helpers';

/**
 * W12, backend B8 (FND-191, the website's half): the stations are asked for the branch the person is working at (`?branchId=`), on the Preparation Stations screen and for the pickers and the bar screens, and read
 * again when they pick another branch, because which screen a station's tickets show on depends on the branch. A branch the person does not work at is refused by the server (403). Everything is against the real server.
 */
test.describe('Stations are asked for per branch', () => {
  test('the stations screen and the person\'s own stations carry the branch, a branch switch asks again, and a branch the person cannot use is refused', async ({ page, browser }) => {
    test.slow();
    const asked: string[] = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (r.method() === 'GET' && /^\/api\/v1\/(me\/)?stations$/.test(u.pathname)) asked.push(`${u.pathname}${u.search}`); });

    const who = await registerViaUi(page, { type: 'Nightclub', barManMethod: true });
    await page.getByTestId('save-continue').click();
    await expect(page.getByTestId('brand-done')).toBeVisible();
    await page.goto('/app/staff');
    await expect(page).toHaveURL(/\/app\/staff$/);
    await page.goto('/app/settings/branches');
    await page.getByTestId('add-branch').click();
    await page.getByTestId('branch-name').fill('Lekki');
    await page.getByTestId('branch-code').fill('LEK');
    await page.getByTestId('save-branch').click();
    await page.getByTestId('bp-done').click();
    await expect(page.getByTestId('branch-people')).toHaveCount(0);
    const branches = (await api(page, 'GET', '/api/v1/branches')).body.result as { id: string; name: string }[];
    const main = branches.find((b) => b.name !== 'Lekki')!.id;
    const lekki = branches.find((b) => b.name === 'Lekki')!.id;

    // The stations screen asks for the branch the owner is working at.
    asked.length = 0;
    await page.goto('/app/settings/stations');
    await expect(page.getByTestId('station-list')).toBeVisible();
    await expect.poll(() => asked.some((a) => a.startsWith('/api/v1/stations?') && a.includes(`branchId=${main}`))).toBe(true);
    expect(asked.filter((a) => a.startsWith('/api/v1/stations')).every((a) => a.includes('branchId=')), `every read of the stations screen names a branch: ${asked.join(' ')}`).toBe(true);

    // The person's own stations (for the pickers and the bar screens) carry it too, and are read again for the branch they switch to.
    asked.length = 0;
    await page.goto('/app/inventory/adjustments');
    await expect.poll(() => asked.some((a) => a.startsWith('/api/v1/me/stations?') && a.includes(`branchId=${main}`))).toBe(true);
    asked.length = 0;
    await choose(page, 'branch-picker', 'Lekki');
    await expect.poll(() => asked.some((a) => a.startsWith('/api/v1/me/stations?') && a.includes(`branchId=${lekki}`)), { message: `asked again for Lekki: ${asked.join(' ')}` }).toBe(true);
    expect(asked.filter((a) => a.startsWith('/api/v1/me/stations')).every((a) => a.includes('branchId=')), `never without a branch: ${asked.join(' ')}`).toBe(true);

    // A person who works at the main branch only: the server refuses another branch, on both routes, in words.
    const staff = await api(page, 'POST', '/api/v1/staff', { displayName: 'Tunde Bello', email: null, roleIds: [await roleOf(page, 'Station reader', ['pos.stations.manage'])], hasAllBranches: false, branchIds: [main], pin: '4826', sendInvitation: false });
    expect(staff.status, JSON.stringify(staff.body).slice(0, 300)).toBeLessThan(300);
    const code = (staff.body.result.staff.staffCode as string).trim();
    const tunde = await personOnTheirOwnScreen(browser, who.slug, code, '4826');
    expect((await api(tunde.page, 'GET', `/api/v1/stations?branchId=${main}`)).status).toBe(200);
    expect((await api(tunde.page, 'GET', `/api/v1/me/stations?branchId=${main}`)).status).toBe(200);
    const foreign = await api(tunde.page, 'GET', `/api/v1/stations?branchId=${lekki}`);
    expect(foreign.status, 'a branch the person does not work at').toBe(403);
    expect((await api(tunde.page, 'GET', `/api/v1/me/stations?branchId=${lekki}`)).status).toBe(403);
    await tunde.context.close();
  });
});
