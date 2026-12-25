/**
 * 今天的複習（docs/design/one-study.md §3、§7.2 的 10、學生路徑 2 與 16）：單元資料是真的建置結果。
 *   隔天兩題新題 → 熟了；國寫回想 3 題 → 日期往後；開始後斷線做完整輪；重新整理接著做；窄螢幕、深色、只用鍵盤。
 */
import { expect, test, type Page } from '@playwright/test';
import type { TutorItem } from '@gsat/shared';
import { collectErrors, expectNoHorizontalOverflow, fakeBackend } from './support/backend';

const KEY = 'gsat-tutor:v1';
const DAY = 24 * 3600_000;
const NOW = new Date('2026-12-24T04:00:00Z');
const later = (days: number) => new Date(NOW.getTime() + days * DAY);

interface Rec {
  kind: string;
  key: string;
  at: number;
  data: Record<string, unknown>;
}
const records = (page: Page): Promise<Rec[]> => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]') as Rec[], KEY);
const unitRecord = async (page: Page, key: string) => (await records(page)).find((r) => r.kind === 'unit' && r.key === key)!.data;
/** 只在第一次開頁時放，重新整理不會蓋掉做過的。 */
const seed = (page: Page, list: Rec[]) =>
  page.addInitScript(
    ([key, raw]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(key!, raw!);
    },
    [KEY, JSON.stringify(list)],
  );
const check = (key: string, due = '2026-12-24'): Rec => ({ kind: 'unit', key, at: NOW.getTime() - DAY, data: { stage: 0, due, seen: [] } });
async function setup(page: Page, list: Rec[] = []) {
  await page.clock.setSystemTime(NOW);
  await fakeBackend(page, { me: { user: null } });
  if (list.length > 0) await seed(page, list);
}
/** 題庫檔裡的題目（選項與答案是本站自己寫的）。 */
async function itemsOf(page: Page, key: string): Promise<TutorItem[]> {
  const res = await page.request.get(`/data/units/${key}/bank.json`);
  return ((await res.json()) as { items: TutorItem[] }).items;
}
const card = (page: Page) => page.getByTestId('tutor-card');
const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).click();
const start = (page: Page) => page.getByRole('button', { name: /^開始，約 \d+ 分鐘$/ });
/** 把畫面上這一題做對。 */
async function solve(page: Page, items: readonly TutorItem[]) {
  const ref = (await card(page).getAttribute('data-ref'))!;
  const item = items.find((i) => i.ref === ref)!;
  const list = [item.answer].flat();
  if (item.mode === 'short') await card(page).getByLabel('你的答案').fill(list[0]!);
  else if (item.mode === 'cells') {
    const rows = card(page).locator('[data-fill-row]');
    for (const [i, v] of list.entries()) await rows.nth(i).locator(`input[aria-label="${v === '-' || v === '−' ? '負號' : v === '±' ? '正負號' : v}"]`).check({ force: true });
  } else for (const key of list) await card(page).locator(`label:has(input[value="${key}"])`).click();
  await press(page, '對答案');
  await expect(card(page).getByRole('heading', { name: /^答對了/ })).toBeVisible();
  return ref;
}

test('路徑 2：排進複習，隔天兩題新題都對才變「熟了」', async ({ page, isMobile }) => {
  const errors = collectErrors(page);
  await setup(page);
  await page.goto('/review/ma/exp_log');
  await press(page, '排進複習');
  await page.goto('/review/today');
  await expect(page.getByText('今天沒有要複習的。下一次是 12 月 25 日（五），指數與對數。')).toBeVisible();
  await expectNoHorizontalOverflow(page, isMobile);

  await page.clock.setSystemTime(later(1));
  await page.reload();
  await expect(page.getByTestId('today-line')).toHaveText('單元 2 題');
  await start(page).click();
  const items = await itemsOf(page, 'ma/exp_log');
  await solve(page, items);
  expect(await unitRecord(page, 'ma/exp_log')).toMatchObject({ stage: 0 });
  await press(page, '下一題');
  await solve(page, items);
  await press(page, '看結果');
  await expect(page.getByText('做了 2 題，自己做對 2 題。')).toBeVisible();
  expect(await unitRecord(page, 'ma/exp_log')).toMatchObject({ stage: 1, due: '2026-12-28' });
  await expect(page.getByText('今天的都做完了。下一次是 12 月 28 日（一），指數與對數。')).toBeVisible();
  expect(errors).toEqual([]);
});

test('路徑 16：國寫「知性題」隔天回想 3 題，日期往後，仍是學習中', async ({ page, isMobile }) => {
  await setup(page);
  await page.goto('/review/zw/analytic');
  await press(page, '排進複習');
  await page.clock.setSystemTime(later(1));
  await page.goto('/review/today');
  await expect(page.getByTestId('today-line')).toHaveText('單元 3 題');
  await start(page).click();
  for (let i = 0; i < 3; i += 1) {
    await expect(page.getByRole('heading', { name: `想一想（${i + 1}／3）` })).toBeFocused();
    await press(page, '看答案');
    await expectNoHorizontalOverflow(page, isMobile);
    await press(page, '記得');
  }
  await expect(page.getByRole('heading', { name: '3 題都記得' })).toBeFocused();
  await expect(page.getByText('這個單元要自己寫，沒有自動批改；下次複習 12 月 28 日（一）。')).toBeVisible();
  await press(page, '看結果');
  await expect(page.getByText('回想 3 題，記得 3 題。')).toBeVisible();
  expect(await unitRecord(page, 'zw/analytic')).toMatchObject({ stage: 0, self_stage: 1, due: '2026-12-28' });
});

test('都載好之後斷線，整輪做得完：公式、圖、作答格都在', async ({ page, context }) => {
  test.setTimeout(120_000);
  const units = ['ma/exp_log', 'ma/trig', 'ph/optics', 'en/word_forms', 'zw/analytic'];
  // 找一題有圖的、一題選填的，確定不是只有純文字。
  const banks = Object.fromEntries(await Promise.all(units.slice(0, 4).map(async (u) => [u, await itemsOf(page, u).catch(() => [])] as const)));
  const all = Object.values(banks).flat();
  const special = [all.find((i) => i.figures.length > 0), all.find((i) => i.mode === 'cells')].filter((i) => i !== undefined);
  expect(special.length).toBe(2);
  await setup(page, [
    ...special.map((i): Rec => ({ kind: 'item', key: i.ref, at: NOW.getTime() - 9 * DAY, data: { unit: i.unit, skill: i.skills[0] ?? null, stage: 0, due: '2026-12-15', seen: [i.ref], mistake: null } })),
    ...units.filter((u) => u === 'zw/analytic' || banks[u]!.length > 0).map((u) => check(u)),
  ]);
  await page.goto('/review/today');
  await page.locator('label').filter({ hasText: '30 分鐘' }).click();
  await expect(page.getByText(/都載好了，可以離線做完/)).toBeVisible({ timeout: 30_000 });
  await context.setOffline(true);
  await start(page).click();
  const seen: string[] = [];
  const recalled = page.getByTestId('recall');
  const result = page.getByRole('heading', { name: '這一輪做完了' });
  for (let n = 0; n < 30; n += 1) {
    await expect(card(page).or(recalled).or(result).first()).toBeVisible();
    if (await result.isVisible()) break;
    if (await recalled.isVisible()) {
      for (let i = 0; i < 3; i += 1) {
        await press(page, '看答案');
        await press(page, '記得');
      }
    } else {
      seen.push(await solve(page, all));
      await expect(card(page).getByText(/圖片暫時讀不到/)).toHaveCount(0);
      const broken = await card(page).locator('img').evaluateAll(async (list) => {
        for (const img of list as HTMLImageElement[]) img.scrollIntoView();
        await new Promise((r) => setTimeout(r, 200));
        return (list as HTMLImageElement[]).filter((img) => img.naturalWidth === 0).length;
      });
      expect(broken).toBe(0);
      // 公式都排好了：沒有留下原始的 $…$。
      expect(await card(page).innerText()).not.toMatch(/\$[^$]*\\[a-z]+/);
    }
    await press(page, /^(下一題|看結果)$/);
  }
  await expect(result).toBeVisible();
  for (const i of special) expect(seen).toContain(i.ref);
  expect(await unitRecord(page, 'ma/exp_log')).toMatchObject({ stage: 1 });
  await context.setOffline(false);
});

test('做到一半重新整理：接著做下一筆；換日重新排', async ({ page }) => {
  await setup(page, [check('ma/exp_log', '2026-12-20'), check('ma/trig')]);
  await page.goto('/review/today');
  await page.locator('label').filter({ hasText: '30 分鐘' }).click();
  await expect(page.getByTestId('today-line')).toHaveText('單元 4 題');
  await start(page).click();
  const items = await itemsOf(page, 'ma/exp_log');
  await solve(page, items);
  await press(page, '下一題');
  await solve(page, items);
  await page.reload();
  await expect(card(page).getByRole('heading', { name: '第 3 題' })).toBeVisible();
  await expect(card(page)).toContainText('三角');
  expect(await unitRecord(page, 'ma/exp_log')).toMatchObject({ stage: 1 });
  await page.clock.setSystemTime(later(1));
  await page.reload();
  await expect(start(page)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test('兩個分頁做同一輪：做過的跳過，不會升兩格', async ({ page, context }) => {
  await setup(page, [check('ma/exp_log', '2026-12-20'), check('ma/trig')]);
  await page.goto('/review/today');
  await start(page).click();
  await expect(card(page)).toBeVisible();
  const other = await context.newPage();
  await other.clock.setSystemTime(NOW);
  await fakeBackend(other, { me: { user: null } });
  const items = await itemsOf(page, 'ma/exp_log');
  await other.goto('/review/today?unit=ma/exp_log');
  await solve(other, items);
  await press(other, '下一題');
  await solve(other, items);
  expect(await unitRecord(other, 'ma/exp_log')).toMatchObject({ stage: 1 });
  await solve(page, items);
  await press(page, '下一題');
  await solve(page, items);
  expect(await unitRecord(page, 'ma/exp_log')).toMatchObject({ stage: 1, due: '2026-12-27' });
});

test('窄螢幕、深色放得下；只用鍵盤做得完一題', async ({ page }) => {
  await setup(page, [check('ma/exp_log'), { kind: 'item', key: 'unit:ma.exp_log.b01#1', at: NOW.getTime() - DAY, data: { unit: { subject: 'ma', unit: 'exp_log' }, skill: null, stage: 0, due: '2026-12-26', seen: [], mistake: null } }]);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/review/today');
  await expect(page.getByTestId('today-line')).toHaveText('單元 2 題');
  await expect(page.getByRole('heading', { name: '還在複習的題' })).toBeVisible();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    await expectNoHorizontalOverflow(page, false);
  }
  await start(page).focus();
  await page.keyboard.press('Enter');
  await expect(card(page).getByRole('heading', { name: '第 1 題' })).toBeFocused();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    await expectNoHorizontalOverflow(page, false);
  }
  // 全程只按鍵：Tab 到作答格選一個，再 Tab 到「對答案」。
  const tabTo = async (selector: string) => {
    for (let i = 0; i < 40; i += 1) {
      if (await page.evaluate((q) => document.activeElement?.matches(q) ?? false, selector)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`Tab 走不到 ${selector}`);
  };
  await tabTo('[data-testid="tutor-card"] input');
  if (await page.evaluate(() => document.activeElement?.getAttribute('type') === 'text')) await page.keyboard.type('0');
  else await page.keyboard.press('Space');
  for (let i = 0; i < 40 && !(await page.evaluate(() => document.activeElement?.textContent === '對答案')); i += 1) await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '對答案' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(card(page).getByRole('heading', { name: /^答對了/ }).or(card(page).getByRole('button', { name: '看答案' })).first()).toBeVisible();
});
