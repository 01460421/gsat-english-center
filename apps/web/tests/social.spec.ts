/**
 * 社會歷屆試題（/social）的端對端測試，桌機與手機各跑一次；用建置後的真實資料（public/data/social/）：
 *   1. 列表：五份卷子、照實寫沒有詳解；
 *   2. 練習模式：看答案、篩選寫進網址、放大圖、非選擇題說明；
 *   3. 考試模式：整份作答、交卷、成績與列表進度；
 *   4. 五份卷子：每張圖都讀得到、圖載入不推動版面、按鈕夠大、320px 不水平捲動、深色模式圖是白底。
 * 設環境變數 SOCIAL_SHOTS_DIR 時另外存截圖（手動檢查用，不進版控）。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { chooseOption } from './support/options';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const YEARS = [115, 114, 113, 112, 111];
const ID = 'gsat-social-115';

interface RawItem {
  label: string;
  type: 'single' | 'constructed';
  subject: string;
  answer: string | null;
  points: number;
  stats?: { P: number } | null;
}
function rawItems(id: string): RawItem[] {
  const paper = JSON.parse(readFileSync(path.join(ROOT, 'data', 'exams', 'parsed-social', `${id}.json`), 'utf8')) as { sections: { groups: { items: RawItem[] }[] }[] };
  return paper.sections.flatMap((s) => s.groups.flatMap((g) => g.items));
}
const items = rawItems(ID);

const card = (page: Page, label: string) => page.locator(`#sq-${label}`);

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

async function expectNoHorizontalOverflow(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll).toBeLessThanOrEqual(client);
}

/** main 裡看得到的按鈕、連結、選項標籤：手機至少 44px 高、桌機是共用元件的緊湊尺寸 36px（highlighter-redesign.md §5；行內文字連結除外）。 */
async function smallTargets(page: Page) {
  const min = (page.viewportSize()?.width ?? 0) < 1024 ? 43.5 : 35.5;
  return page.locator('main').evaluate(
    (main, min) =>
    [...main.querySelectorAll<HTMLElement>('button, a[href], summary, label')]
      .filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < min)
      .map((el) => `${el.tagName} ${(el.textContent ?? '').trim().slice(0, 20)} ${el.getBoundingClientRect().height}`),
    min,
  );
}

async function shot(page: Page, testInfo: TestInfo, name: string, fullPage = false) {
  const dir = process.env['SOCIAL_SHOTS_DIR'];
  if (dir) await page.screenshot({ path: path.join(dir, `${name}-${testInfo.project.name}.png`), fullPage });
}

test.beforeEach(async ({ page }) => {
  await page.route(/\/(api|auth)\//, (route) => route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'e2e' } } }));
  await page.route('**/api/features', (route) => route.fulfill({ json: { auth: false, ai: false, ocr: false, aiPaused: false } }));
});

test('列表：五份卷子，照實寫目前沒有詳解', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await page.goto('/social');
  await expect(page.getByRole('heading', { level: 1, name: '社會歷屆試題' })).toBeVisible();
  await expect(page.locator('main a[href^="/social/gsat-social-"]')).toHaveCount(5);
  await expect(page.getByText('目前還沒有詳解。', { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  expect(await smallTargets(page)).toEqual([]);
  await shot(page, testInfo, 'landing', true);
  expect(errors).toEqual([]);
});

test('練習模式：看答案、篩選（重新整理還在）、放大圖、非選擇題紙上作答', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto(`/social/${ID}`);
  await page.getByRole('button', { name: '開始作答' }).click();
  const first = items[0] as RawItem;
  const q1 = card(page, first.label);
  await chooseOption(q1.getByRole('radio', { name: new RegExp(`^${first.answer}`) }));
  await expect(q1).not.toContainText('答對率');
  await q1.getByRole('button', { name: '看答案' }).click();
  await expect(q1.getByText('答對', { exact: true })).toBeVisible();
  await expect(q1).toContainText(`全國答對率 ${Math.round((first.stats?.P ?? 0) * 100)}%（官方統計）`);

  // 手機的篩選收在「篩選」按鈕後面，桌機直接看得到。
  const filterButton = page.getByRole('button', { name: '篩選', exact: true });
  const inSheet = await filterButton.isVisible();
  if (inSheet) await filterButton.click();
  await page.getByText('地理', { exact: true }).click();
  await page.getByText('難', { exact: true }).click();
  if (inSheet) await page.getByRole('button', { name: /^看 \d+ 題$/ }).click();
  await expect(page).toHaveURL(/subject=geography&level=hard/);
  const expected = items.filter((i) => i.subject === 'geography' && i.stats && Math.round(i.stats.P * 100) < 40);
  await expect(page.locator('[id^="sq-"]')).toHaveCount(expected.length);
  await page.reload();
  await expect(page.locator('[id^="sq-"]')).toHaveCount(expected.length);
  await page.goto(`/social/${ID}`);

  const zoom = card(page, '12').getByRole('button', { name: /^放大/ });
  const img = card(page, '12').getByRole('img');
  await zoom.click();
  await expect.poll(async () => (await img.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(990);
  await expectNoHorizontalOverflow(page);
  await card(page, '12').getByRole('button', { name: /^縮回/ }).click();

  const paperOnly = items.find((i) => i.type === 'constructed') as RawItem;
  await expect(card(page, paperOnly.label).getByText('請在紙上作答', { exact: true })).toBeVisible();
  await expect(card(page, paperOnly.label).getByRole('button', { name: '看答案' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('考試模式：整份作答、交卷看成績，列表顯示分數', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const errors = collectErrors(page);
  await page.goto(`/social/${ID}`);
  await page.getByRole('radio', { name: /考試模式/ }).check();
  await page.getByRole('button', { name: '開始作答' }).click();
  await expect(page.getByRole('timer')).toHaveAccessibleName(/剩餘時間/);
  await expect(page.getByRole('button', { name: '看答案' })).toHaveCount(0);
  const singles = items.filter((i) => i.type === 'single');
  const max = singles.reduce((n, i) => n + i.points, 0);
  for (const [n, item] of singles.entries()) {
    // 第一題故意答錯。
    const pick = n === 0 ? ['A', 'B', 'C', 'D'].find((o) => o !== item.answer) : item.answer;
    await chooseOption(card(page, item.label).getByRole('radio', { name: new RegExp(`^${pick}`) }));
  }
  await page.getByRole('button', { name: '交卷' }).click();
  await expect(page.getByRole('button', { name: '繼續作答' })).toBeFocused();
  await page.getByRole('button', { name: '確定交卷' }).click();
  const heading = page.getByRole('heading', { name: '交卷結果' });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  const earned = max - (singles[0]?.points ?? 0);
  await expect(page.locator('section', { has: heading })).toContainText(`${earned}／${max}`);
  await expect(card(page, singles[0]?.label ?? '').getByText('答錯', { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await shot(page, testInfo, 'results');
  await page.goto('/social');
  await expect(page.getByRole('link', { name: /^115 社會/ })).toContainText(`已交卷・單選 ${earned}／${max}`);
  expect(errors).toEqual([]);
});

test('寬表格：手機上提示可以左右捲動，桌機放得下就不提示', async ({ page }, testInfo) => {
  await page.goto('/social/gsat-social-113');
  await page.getByRole('button', { name: '開始作答' }).click();
  await expect(card(page, '7').getByRole('table')).toBeVisible();
  await expect(card(page, '7').getByText('表格比畫面寬，可以左右捲動。')).toHaveCount(testInfo.project.name === 'mobile' ? 1 : 0);
});

for (const year of YEARS) {
  test(`${year} 卷：圖都讀得到、載入不推動版面、點擊目標、窄螢幕與深色模式`, async ({ page }, testInfo) => {
    const id = `gsat-social-${year}`;
    const errors = collectErrors(page);
    // 先擋住圖：量到的是「圖還沒來」的版面高度。
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/data/social/figures/**', async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto(`/social/${id}`);
    await page.getByRole('button', { name: '開始作答' }).click();
    await expect(page.locator('[id^="sq-"]')).toHaveCount(rawItems(id).length);
    const height = () => page.locator('main').evaluate((el) => el.scrollHeight);
    const before = await height();
    release();
    const imgs = page.locator('main img');
    await imgs.evaluateAll((els) => els.forEach((el) => ((el as HTMLImageElement).loading = 'eager')));
    await expect.poll(() => imgs.evaluateAll((els) => els.filter((el) => (el as HTMLImageElement).naturalWidth === 0).length)).toBe(0);
    expect(await imgs.count()).toBeGreaterThan(5);
    expect(await height()).toBe(before);
    expect(await smallTargets(page)).toEqual([]);
    await expectNoHorizontalOverflow(page);
    if (testInfo.project.name === 'mobile') {
      await page.setViewportSize({ width: 320, height: 667 });
      await expectNoHorizontalOverflow(page);
    }
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    expect(await imgs.first().evaluate((el) => getComputedStyle(el.parentElement as HTMLElement).backgroundColor)).toBe('rgb(255, 255, 255)');
    expect(errors).toEqual([]);
  });
}
