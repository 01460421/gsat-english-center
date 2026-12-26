/**
 * 各科模擬卷（docs/design/subject-mocks.md §5）：清單 → 開考前 → 作答 → 重新整理接續 → 交卷 → 自評 → 總分；
 * 另外：看過的題、兩個分頁、時間到、卷子更新過、還沒開放、列印頁、窄畫面與深色。
 * 卷子用 tests/fixtures/subject-mock 的兩份小卷（五種題型都有），不依賴真的內容；其他科目區塊外的資料是建置當下的。
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { collectErrors, expectNoHorizontalOverflow, fakeBackend } from './support/backend';
import { chooseOption } from './support/options';

const read = (name: string) => JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/subject-mock/${name}.json`, import.meta.url)), 'utf8')) as Record<string, unknown>;
const URL_1 = '/mock/subject/ph-1';
const REPORT = /\/mock\/subject\/report\/sm-ph-1-/;

/** patch：蓋掉第一份卷子的欄位（更新過的卷子）。 */
async function serve(page: Page, patch: () => Record<string, unknown> = () => ({})) {
  await page.route('**/data/mocks/index.json*', (r) => r.fulfill({ json: read('index') }));
  await page.route('**/data/mocks/ph-1.json*', (r) => r.fulfill({ json: { ...read('ph-1'), ...patch() } }));
  await page.route('**/data/mocks/ph-2.json*', (r) => r.fulfill({ json: read('ph-2') }));
  await page.route(/\/data\/mocks\/(?!index|ph-)[a-z]{2}-\d\.json/, (r) => r.fulfill({ status: 404, body: '' }));
}
const item = (page: Page, n: number) => page.getByRole('article').filter({ has: page.getByRole('heading', { name: new RegExp(`^第 ${n} 題`) }) }).last();
const start = async (page: Page) => {
  await page.goto(URL_1);
  await page.getByRole('button', { name: '開始作答' }).click();
  await expect(page.getByText('一、選擇與填充').first()).toBeVisible();
};
async function submit(page: Page) {
  await page.getByRole('button', { name: '交卷', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '確定交卷' }).click();
  await expect(page).toHaveURL(REPORT);
  await expect(page.getByRole('heading', { level: 1, name: '分科物理模擬卷（一）成績單' })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await fakeBackend(page, { features: { auth: false, ai: false, ocr: false, aiPaused: false, customEssay: false } });
});

test('清單 → 作答 → 重新整理接續 → 交卷 → 自評 → 總分', async ({ page }, testInfo) => {
  test.slow(); // 載入九次頁面
  const mobile = testInfo.project.name === 'mobile';
  const errors = collectErrors(page, [/\/data\/mocks\//]);
  await serve(page);
  await page.goto('/mock');
  const list = page.getByRole('region', { name: '其他科目' });
  await expect(list).toContainText('本站自製模擬卷，不是官方試題');
  await expect(list.getByRole('link', { name: /^開始\s?：分科物理模擬卷（一）/ })).toBeVisible();
  await expect(list.getByRole('link', { name: /題本 PDF.*分科物理模擬卷（一）/ })).toHaveAttribute('href', /\/data\/mocks\/pdf\/ph-1-q\.pdf/);
  await list.getByRole('link', { name: /^開始\s?：分科物理模擬卷（一）/ }).click();
  await expect(page).toHaveURL(URL_1);
  await expect(page.locator('main')).toContainText('本站自製模擬卷，不是官方試題');
  await expect(page.locator('main')).toContainText('沒有經過老師審查');
  await expectNoHorizontalOverflow(page, mobile);
  await page.getByRole('button', { name: '開始作答' }).click();

  await chooseOption(item(page, 1).getByRole('radio').nth(1));
  await chooseOption(item(page, 2).getByRole('checkbox').nth(0));
  await item(page, 4).getByLabel('第 4 題的答案').fill('牛頓');
  // 作答中不顯示單元、答案與解法。
  await expect(page.locator('main')).not.toContainText('答案與解法');
  await expect(page.locator('main')).not.toContainText('再算出答案');
  await page.reload();
  await expect(page.getByText(/已接續上次的作答進度/)).toBeVisible();
  await expect(item(page, 1).getByRole('radio').nth(1)).toBeChecked();
  await expect(item(page, 4).getByLabel('第 4 題的答案')).toHaveValue('牛頓');
  await page.getByRole('button', { name: /下一大題/ }).click();
  await expect(page.getByText('題組第 2 小題')).toBeVisible();
  await expect(page.getByText('一輛車沿直線前進')).toHaveCount(1);
  await page.getByLabel(/^第 6 題的作答/).fill('合力是零，所以速度不變。');
  await expectNoHorizontalOverflow(page, mobile);
  await submit(page);

  const summary = page.getByRole('region', { name: '分數' });
  await expect(summary).toContainText('8／20 分');
  await expect(summary).toContainText('還有 2 題非選擇題沒評');
  await expect(page.getByRole('link', { name: '再寫一次' }).first()).toBeInViewport();
  // 表格和頁面其他區塊右緣對齊。
  const right = async (l: Locator) => l.evaluate((el) => Math.round(el.getBoundingClientRect().right));
  expect(await right(page.getByRole('region', { name: '各大題的得分' }).getByRole('table'))).toBe(await right(summary));
  await summary.getByRole('link', { name: '去評分：第 6 題' }).click();
  await expect(page.getByRole('checkbox', { name: /寫出合力是零/ })).toBeInViewport();
  await expect(page.locator('main')).toContainText('合力是零，所以速度不變。');
  await page.getByRole('checkbox', { name: /寫出合力是零/ }).check();
  await page.getByRole('button', { name: /這題評好了，得 3／6 分/ }).click();
  await expect(page.getByText(/^已評好：3／6 分/)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: '下一題還沒評的：第 7 題' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /這題評好了，得 0／4 分/ }).click();
  await expect(summary).toContainText('11／30 分');
  await expect(page.getByRole('region', { name: '各單元' }).getByRole('link', { name: /牛頓|力/ }).first()).toHaveAttribute('href', '/review/ph/newton');
  await expectNoHorizontalOverflow(page, mobile);
  await page.reload();
  await expect(page.getByRole('region', { name: '分數' })).toContainText('11／30 分');
  await expect(page.locator('main')).not.toContainText(/級分：|大考中心|CEEC/);

  // 列表留下分數；第二份排到前面。
  await page.goto('/mock');
  await expect(list).toContainText('最近 11／30 分');
  await expect(list.getByRole('link', { name: /^(開始|再寫一次)\s?：/ }).first()).toHaveAccessibleName(/^開始\s?：分科物理模擬卷（二）/);
  // 再打開這份：說題目都看過了，建議另一份。
  await page.goto(URL_1);
  await expect(page.getByText('這份卷你交過 1 次，題目都看過了')).toBeVisible();
  await expect(page.getByText('「分科物理模擬卷（二）」你看過的題比較少，建議先做那一份。')).toBeVisible();
  expect(errors).toEqual([]);
});

test('短答改判可以取消；放棄之後記得開過；開考前的表格和其他區塊對齊', async ({ page }) => {
  await serve(page);
  await page.goto(URL_1);
  const right = async (l: Locator) => l.evaluate((el) => Math.round(el.getBoundingClientRect().right));
  const table = page.locator('main').getByRole('table');
  await expect(table).toBeVisible();
  const notice = page.locator('main p', { hasText: '本站自製模擬卷，不是官方試題' }).first();
  expect(await right(table)).toBe(await right(notice));
  await page.getByRole('button', { name: '開始作答' }).click();
  await item(page, 4).getByLabel('第 4 題的答案').fill('牛頓力');
  await submit(page);
  const summary = page.getByRole('region', { name: '分數' });
  await expect(summary).toContainText('0／20 分');
  await item(page, 4).getByRole('button', { name: /算我答對/ }).click();
  await expect(summary).toContainText('2／20 分');
  await item(page, 4).getByRole('button', { name: /^取消/ }).click();
  await expect(summary).toContainText('0／20 分');
  await expect(item(page, 4).getByRole('button', { name: /算我答對/ })).toBeVisible();

  await page.goto('/mock/subject/ph-2');
  await page.getByRole('button', { name: '開始作答' }).click();
  await page.getByRole('button', { name: /放棄/ }).first().click();
  await page.getByRole('button', { name: '確定放棄' }).click();
  await expect(page.getByText('這份卷你開過，沒有交卷')).toBeVisible();
  await page.goto('/mock');
  await expect(page.getByRole('region', { name: '其他科目' })).toContainText('開過，沒有交卷');
});

test('兩個分頁：後來打開的接手，原本的變成唯讀', async ({ page, context }) => {
  await serve(page);
  await start(page);
  const second = await context.newPage();
  await fakeBackend(second, { features: { auth: false, ai: false, ocr: false, aiPaused: false, customEssay: false } });
  await serve(second);
  await second.goto(URL_1);
  await expect(second.getByText(/已接續上次的作答進度/)).toBeVisible();
  await expect(page.getByText('這份模擬考正在另一個分頁作答。')).toBeVisible();
  await expect(item(page, 1).getByRole('radio').first()).toBeDisabled();
  await submit(second);
  await expect(page.getByRole('link', { name: '看成績單' })).toHaveAttribute('href', REPORT);
  await second.close();
});

test('時間到自動交卷；關掉之後才超過時間，打開就交卷', async ({ page }) => {
  await page.clock.install();
  await serve(page);
  await start(page);
  await chooseOption(item(page, 1).getByRole('radio').nth(1));
  await page.clock.fastForward('01:20:05');
  await expect(page).toHaveURL(REPORT);
  await expect(page.getByRole('region', { name: '分數' })).toContainText('時間到自動交卷');
  await expect(page.getByRole('region', { name: '分數' })).toContainText('3／20 分');

  await start(page);
  const due = await page.evaluate(() => new Date(Date.now() + 80 * 60_000).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hour12: false }));
  await page.goto('/mock');
  await page.clock.fastForward('02:00:00');
  await expect(page.getByText('已超過作答時間，打開後交卷').first()).toBeVisible();
  await page.goto(URL_1);
  await expect(page).toHaveURL(REPORT);
  // 交卷時間是時間到的那一刻，不是再打開的時候。
  await expect(page.getByText(new RegExp(`${due} 交卷`))).toBeVisible();
});

test('卷子更新過：做到一半的要重新開始；舊的成績單只留分數', async ({ page }) => {
  let sha = 'sha-1';
  await serve(page, () => ({ paper_sha: sha }));
  await start(page);
  sha = 'sha-new';
  await page.reload();
  await expect(page.getByText('這份卷子更新過，上次做到一半的不能接著做')).toBeVisible();
  await page.getByRole('button', { name: '刪掉舊的，重新開始' }).click();
  await page.getByRole('button', { name: '開始作答' }).click();
  await submit(page);
  sha = 'sha-newer';
  await page.reload();
  await expect(page.getByText('這份卷子後來更新過')).toBeVisible();
  await expect(page.getByText(/自動批改 0／20 分/)).toBeVisible();
});

test('還沒開放、卷名打錯、找不到成績單都有說明', async ({ page }) => {
  await serve(page);
  await page.goto('/mock/subject/ma-1');
  await expect(page.getByText('這一份還沒開放。')).toBeVisible();
  await page.goto('/mock/subject/xx-9');
  await expect(page.getByRole('heading', { name: '找不到這份模擬卷' })).toBeVisible();
  await page.goto('/mock/subject/report/sm-nothing');
  await expect(page.getByRole('heading', { name: '找不到這份成績單' })).toBeVisible();
});

test('一份都沒開放時，模擬考頁沒有「其他科目」，其他區塊照常', async ({ page }) => {
  await page.route('**/data/mocks/index.json*', (r) => r.fulfill({ json: { version: 'test', count: 0, papers: [] } }));
  await page.goto('/mock');
  await expect(page.getByRole('region', { name: '本站自組模擬考' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { name: '其他科目' })).toHaveCount(0);
});

test('列印頁：題本沒有解答，詳解有；外框不印', async ({ page }) => {
  await serve(page);
  await page.goto(`${URL_1}/print?part=q`);
  const paper = page.locator('[data-mock-print="q"]');
  await expect(paper).toHaveAttribute('data-print-sha', 'p-1');
  await expect(paper).toContainText('本站自製模擬卷，不是官方試題');
  await expect(paper).toContainText('答案卷');
  await expect(paper).not.toContainText('再算出答案');
  await expect(paper).not.toContainText('因為合力是零');
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation').first()).toBeHidden();
  await page.goto(`${URL_1}/print?part=a`);
  await expect(page.locator('[data-mock-print="a"]')).toContainText('因為合力是零');
});

test('320px 與深色：開考前、作答、成績單都不會左右捲動；鍵盤可以作答與交卷', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await serve(page);
  await page.goto(URL_1);
  const fits = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await fits();
  await page.getByRole('button', { name: '開始作答' }).focus();
  await page.keyboard.press('Enter');
  await item(page, 1).getByRole('radio').first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(item(page, 1).getByRole('radio').nth(1)).toBeChecked();
  await fits();
  await page.getByRole('button', { name: '交卷', exact: true }).focus();
  await page.keyboard.press('Enter');
  await fits();
  await page.getByRole('dialog').getByRole('button', { name: '確定交卷' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(REPORT);
  await expect(page.getByRole('region', { name: '分數' })).toContainText('3／20 分');
  // 標題從「成績單」前面斷，不留一個「單」字在第二行。
  expect(await page.getByRole('heading', { level: 1 }).getByText('成績單', { exact: true }).evaluate((el) => el.getClientRects().length)).toBe(1);
  await fits();
});
