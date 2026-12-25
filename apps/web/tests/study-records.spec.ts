/**
 * 學習紀錄不可以不見、不可以混到別人的（docs/design/one-study.md §7.2 的 4、7，學生路徑 11、23）：
 *   共用電腦換人、/api/me 回 500、兩個分頁同時做題、舊版紀錄搬過來。
 */
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectNoHorizontalOverflow, fakeBackend, signedInMe } from './support/backend';

const KEY = 'gsat-tutor:v1';
const UNIT = '/review/ma/exp_log';
const PRACTICE = `${UNIT}/practice`;
const read = (page: Page, key = KEY) => page.evaluate((k) => localStorage.getItem(k), key);
const records = async (page: Page, kind: string) => (JSON.parse((await read(page)) ?? '[]') as { kind: string; key: string; data: { seen?: Record<string, unknown> } | null }[]).filter((r) => r.kind === kind && r.data);
const notice = (page: Page) => page.getByText('這台有上一位使用者的學習紀錄，登入就看得到。');

/** 開始自由練習，第 n 題直接看答案（算錯）。 */
async function missOne(page: Page, n = 0) {
  await page.goto(PRACTICE);
  await page.getByRole('button', { name: '開始練習' }).click();
  await page.getByRole('button', { name: /^不會做，直接看答案/ }).nth(n).click();
  await expect(page.getByText('沒有作答').first()).toBeVisible();
}
async function logout(page: Page, options: { wipe?: boolean } = {}) {
  await page.getByRole('button', { name: /帳號|小明/ }).filter({ visible: true }).first().click();
  const box = page.getByRole('checkbox', { name: /也清掉這台的學習紀錄（共用電腦）/ }).filter({ visible: true });
  await expect(box).not.toBeChecked();
  if (options.wipe) {
    await box.check();
    await expect(page.getByText('有做到一半的練習，登出後會一起清掉。').filter({ visible: true })).toBeVisible();
  }
  await expectNoHorizontalOverflow(page, test.info().project.name === 'mobile');
  await page.getByRole('button', { name: '登出', exact: true }).filter({ visible: true }).click();
}

test('共用電腦：A 做題、登出 → 沒登入與 B 都看不到 → A 再登入看得到', async ({ page }) => {
  const errors = collectErrors(page);
  const [a, b] = [signedInMe({ id: 'u-a' }), signedInMe({ id: 'u-b' })];
  const backend = await fakeBackend(page, { me: a });
  backend.on('POST /auth/logout', () => ((backend.me = { user: null }), { status: 204 }));
  await missOne(page);
  expect(await records(page, 'item')).toHaveLength(1);
  expect(await read(page, 'gsat-tutor-owner:v1')).toBe('u-a');
  const before = await read(page);
  await logout(page);

  // 同一頁：畫面上 A 的作答也不見了，之後做的不會寫進去。
  await expect(notice(page)).toBeVisible();
  await expect(page.getByText('沒有作答')).toHaveCount(0);
  await expectNoHorizontalOverflow(page, test.info().project.name === 'mobile');
  await missOne(page, 1);
  await expect(page.getByText(/屬於另一位使用者，這次的作答沒有存起來/)).toBeVisible();
  expect(await read(page)).toBe(before);

  backend.me = b;
  await page.goto('/review');
  await expect(page.getByText(/這台的學習紀錄屬於另一個帳號/)).toBeVisible();
  await page.goto('/review/today');
  await expect(page.getByText(/這台的學習紀錄屬於另一個帳號/)).toBeVisible();
  await expect(page.getByText('還在複習的題')).toHaveCount(0);
  expect(await read(page)).toBe(before);

  backend.me = a;
  await page.goto('/review/today');
  await expect(page.getByText('還在複習的題')).toBeVisible();
  await page.goto(PRACTICE);
  await expect(page.getByRole('button', { name: '接著做' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('共用電腦：登出時勾「也清掉」，這台什麼都不留；下一位直接能用', async ({ page }) => {
  const backend = await fakeBackend(page, { me: signedInMe({ id: 'u-a' }) });
  backend.on('POST /auth/logout', () => ((backend.me = { user: null }), { status: 204 }));
  await missOne(page);
  await logout(page, { wipe: true });
  await expect(page.getByText('沒有作答')).toHaveCount(0);
  for (const k of [KEY, 'gsat-unit-practice:v1', 'gsat-tutor-owner:v1', 'gsat-tutor-kept:v1']) await expect.poll(() => read(page, k)).toBeNull();
  await expect(notice(page)).toHaveCount(0);
  await missOne(page);
  expect(await records(page, 'item')).toHaveLength(1);
});

test('鎖住時「清掉，從頭開始」：窄螢幕與深色都放得下、鍵盤按得到，確認後才清', async ({ page }) => {
  await page.addInitScript((key) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('gsat-tutor-owner:v1', 'someone');
    localStorage.setItem(key, JSON.stringify([{ kind: 'unit', key: 'ma/exp_log', at: Date.now(), data: { stage: 0, due: '2020-01-02', seen: [] } }]));
  }, KEY);
  await fakeBackend(page, { me: { user: null } });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(UNIT);
  await expect(notice(page)).toBeVisible();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    await expectNoHorizontalOverflow(page, test.info().project.name === 'mobile');
  }
  const clear = page.getByRole('button', { name: '清掉，從頭開始' });
  await clear.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '不要清' })).toBeFocused();
  await expectNoHorizontalOverflow(page, test.info().project.name === 'mobile');
  expect(await read(page)).not.toBeNull();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(notice(page)).toHaveCount(0);
  expect(await read(page)).toBeNull();
});

test('/api/me 回 500：自己的錯題還在，沒有「清掉」，照樣存得進去', async ({ page }) => {
  const backend = await fakeBackend(page, { me: signedInMe({ id: 'u-a' }) });
  await missOne(page);
  backend.on('GET /api/me', () => ({ status: 500, body: '<p>維護中</p>', contentType: 'text/html' }));
  await page.goto('/review/today');
  await expect(page.getByText('還在複習的題')).toBeVisible();
  await expect(page.getByRole('button', { name: /清掉/ })).toHaveCount(0);
  await expect(notice(page)).toHaveCount(0);
  await page.goto(UNIT);
  await page.getByRole('button', { name: '排進複習' }).click();
  await expect(page.getByText(/下次複習：.*（明天）/)).toBeVisible();
  expect(await records(page, 'unit')).toHaveLength(1);
  expect(await read(page, 'gsat-tutor-owner:v1')).toBe('u-a');
});

test('兩個分頁各做不同的題，全部留下；一個分頁登出，另一個跟著鎖住', async ({ page, context }) => {
  const backend = await fakeBackend(page, { me: signedInMe({ id: 'u-a' }) });
  backend.on('POST /auth/logout', () => ((backend.me = { user: null }), { status: 204 }));
  const other = await context.newPage();
  const second = await fakeBackend(other, { me: signedInMe({ id: 'u-a' }) });
  await page.goto(`${PRACTICE}?tier=basic&test=1`);
  await other.goto(`${PRACTICE}?tier=top&test=1`);
  for (const p of [page, other]) await expect(p.getByRole('button', { name: '全部對答案' })).toBeVisible();
  for (const p of [page, other]) {
    await p.getByRole('button', { name: '全部對答案' }).click();
    await p.getByRole('button', { name: '還是要對答案' }).click();
    await expect(p.getByRole('heading', { name: /小測：答對 0／/ })).toBeVisible();
  }
  const misses = await records(page, 'item');
  const [note] = await records(page, 'note');
  expect(misses.length).toBeGreaterThan(4);
  expect(Object.keys(note?.data?.seen ?? {})).toHaveLength(misses.length);

  second.me = { user: null };
  await logout(page);
  await expect(notice(page)).toBeVisible();
  await expect(notice(other)).toBeVisible();
  await expect(other.getByRole('heading', { name: /小測：答對 0／/ })).toHaveCount(0);
});

test('舊版單元複習的紀錄：打開就搬好，舊鍵不留', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('gsat-tutor:v1')) return;
    localStorage.setItem('gsat-unit-review:v1', JSON.stringify({ v: 1, units: { 'ma/exp_log': { quick: '2026-12-20', tests: { basic: { right: 3, total: 4, at: '2026-12-21' } }, seen: { 'unit:ma.exp_log.b01#1': 0 } } } }));
  });
  await fakeBackend(page, { me: { user: null } });
  await page.goto('/review?s=ma');
  await expect(page.getByText('做過 10 分鐘版').first()).toBeAttached();
  expect(await records(page, 'note')).toMatchObject([{ key: 'ma/exp_log', data: { quick: '2026-12-20', seen: { 'unit:ma.exp_log.b01#1': [0, 0] } } }]);
  expect(await read(page, 'gsat-unit-review:v1')).toBeNull();
});
