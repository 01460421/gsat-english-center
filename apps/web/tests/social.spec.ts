/**
 * 社會歷屆試題（/social）的端對端測試，桌機與手機各跑一次；用建置後的真實資料（public/data/social/）：
 *   1. 列表：五份卷子、詳解題數、依主題挑歷屆題的入口；
 *   2. 練習模式：看答案與詳解（看了才下載）、篩選寫進網址、放大圖、非選擇題的自我檢查；
 *   3. 考試模式：整份作答、交卷、成績與詳解、列表進度；
 *   4. 依主題挑歷屆題：清單、跨年度作答、進度；
 *   5. 五份卷子：全部詳解都打得開、不水平捲動；
 *   6. 五份卷子：每張圖都讀得到、圖載入不推動版面、按鈕夠大、320px 不水平捲動、深色模式圖是白底。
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

interface RawSolution {
  no: number;
  units: string[];
  tested: string;
  takeaway: string;
  self_check: string[];
  check: { status: string };
}
const rawSolutions = (id: string) =>
  (JSON.parse(readFileSync(path.join(ROOT, 'data', 'exams', 'social-solutions', `${id}.json`), 'utf8')) as { items: RawSolution[] }).items;
const published = (s: RawSolution) => s.check.status === 'passed' || s.check.status === 'resolved';
const TOTAL = YEARS.reduce((n, y) => n + rawItems(`gsat-social-${y}`).length, 0);
const SOLVED = YEARS.reduce((n, y) => n + rawSolutions(`gsat-social-${y}`).filter(published).length, 0);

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
  const min = (page.viewportSize()?.width ?? 0) < 1024 ? 43.5 : 31.5; // 桌機的膠囊與題號是 32px（desktop-polish.md §2.8、§9.2）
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

test('列表：五份卷子、詳解題數與依主題挑歷屆題的入口', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await page.goto('/social');
  await expect(page.getByRole('heading', { level: 1, name: '社會歷屆試題' })).toBeVisible();
  await expect(page.locator('main a[href^="/social/gsat-social-"]')).toHaveCount(5);
  await expect(page.getByText(`詳解 ${SOLVED}／${TOTAL} 題`)).toBeVisible();
  await expect(page.locator('main a[href="/social/units"]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  expect(await smallTargets(page)).toEqual([]);
  await shot(page, testInfo, 'landing', true);
  expect(errors).toEqual([]);
});

test('練習模式：看答案與詳解、篩選（重新整理還在）、放大圖、非選擇題自我檢查', async ({ page }) => {
  const errors = collectErrors(page);
  const solutionRequests: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/social/solutions/')) solutionRequests.push(path.basename(r.url()));
  });
  await page.goto(`/social/${ID}`);
  await page.getByRole('button', { name: '開始作答' }).click();
  const first = items[0] as RawItem;
  const q1 = card(page, first.label);
  await chooseOption(q1.getByRole('radio', { name: new RegExp(`^${first.answer}`) }));
  await expect(q1).not.toContainText('答對率');
  expect(solutionRequests).toEqual([]);
  await q1.getByRole('button', { name: '看答案與詳解' }).click();
  await expect(q1.getByText('答對', { exact: true })).toBeVisible();
  await expect(q1).toContainText(`全國答對率 ${Math.round((first.stats?.P ?? 0) * 100)}%（官方統計）`);
  const sol1 = rawSolutions(ID).find((s) => String(s.no) === first.label) as RawSolution;
  await expect(q1.getByText('AI 撰寫・已獨立解題核對')).toBeVisible();
  await expect(q1.getByText(sol1.takeaway)).toBeVisible();
  await q1.getByText(/回報詳解錯誤/).click();
  await expect(q1.getByText(/線上回報即將開放/)).toBeVisible();
  expect(solutionRequests).toEqual([`${ID}.json`]);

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
  await card(page, paperOnly.label).getByRole('button', { name: '看示範答案與自我檢查' }).click();
  const check = card(page, paperOnly.label).getByRole('group', { name: '自我檢查' });
  const points = rawSolutions(ID).find((s) => String(s.no) === paperOnly.label)?.self_check ?? [];
  await expect(check.getByRole('checkbox')).toHaveCount(points.length);
  await check.getByRole('checkbox').first().check();
  await expect(check.getByText(`做到 1／${points.length} 點`)).toBeVisible();
  await page.reload();
  await expect(check.getByRole('checkbox').first()).toBeChecked();
  expect(errors).toEqual([]);
});

test('考試模式：整份作答、交卷看成績，列表顯示分數', async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const errors = collectErrors(page);
  await page.goto(`/social/${ID}`);
  await page.getByRole('radio', { name: /考試模式/ }).check();
  await page.getByRole('button', { name: '開始作答' }).click();
  await expect(page.getByRole('timer')).toHaveAccessibleName(/剩餘時間/);
  await expect(page.getByRole('button', { name: /^看(答案|示範)/ })).toHaveCount(0);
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
  // 答錯的詳解直接打開，答對的收起來。
  await expect(card(page, singles[0]?.label ?? '').getByRole('heading', { name: '推理步驟' })).toBeVisible();
  await expect(card(page, singles[1]?.label ?? '').getByText('本站詳解')).toBeVisible();
  await expect(card(page, singles[1]?.label ?? '').getByRole('heading', { name: '推理步驟' })).toBeHidden();
  await shot(page, testInfo, 'results');
  await page.goto('/social');
  await expect(page.getByRole('link', { name: /^115 社會/ })).toContainText(`已交卷・單選 ${earned}／${max}`);
  expect(errors).toEqual([]);
});

test('依主題挑歷屆題：選主題、跨年度作答、進度回到清單', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await page.goto('/social');
  await page.locator('main a[href="/social/units"]').click();
  await expect(page.getByRole('heading', { level: 1, name: '社會：依主題挑歷屆題' })).toBeVisible();
  await page.getByText('地理', { exact: true }).click();
  await expect(page).toHaveURL(/\/social\/units\?subject=geography/);
  expect(await smallTargets(page)).toEqual([]);
  await expectNoHorizontalOverflow(page);
  await shot(page, testInfo, 'units', true);

  const unit = 'geo.Bf';
  const expected = YEARS.map((y) => ({ year: y, nos: rawSolutions(`gsat-social-${y}`).filter((s) => s.units.includes(unit)).map((s) => s.no) }));
  const total = expected.reduce((n, e) => n + e.nos.length, 0);
  const row = page.locator(`main a[href="/social/units?unit=${unit}"]`);
  await expect(row).toContainText(`${total} 題`);
  await row.click();
  await expect(page.getByText(`列出全部 ${total} 題`)).toBeVisible();
  await expect(page.locator('[id^="sq-"]')).toHaveCount(total);
  for (const { year, nos } of expected) for (const no of nos) await expect(card(page, `${year}-${no}`)).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  expect(await smallTargets(page)).toEqual([]);

  // 兩個年度各做一題單選，詳解各讀各的。
  const picks = expected.flatMap(({ year, nos }) => {
    const item = rawItems(`gsat-social-${year}`).find((i) => i.type === 'single' && nos.includes(Number(i.label)));
    return item ? [{ year, item }] : [];
  });
  for (const { year, item } of picks.slice(0, 2)) {
    const q = card(page, `${year}-${item.label}`);
    await chooseOption(q.getByRole('radio', { name: new RegExp(`^${item.answer}`) }));
    await q.getByRole('button', { name: '看答案與詳解' }).click();
    const sol = rawSolutions(`gsat-social-${year}`).find((s) => String(s.no) === item.label) as RawSolution;
    await expect(q.getByText(sol.takeaway)).toBeVisible();
  }
  await expect(page.getByText(`這個主題的歷屆題看過 2／${total} 題・單選答對 2／2 題`)).toBeVisible();
  await page.getByText('113', { exact: true }).click();
  await expect(page.locator('[id^="sq-"]')).toHaveCount(expected.find((e) => e.year === 113)?.nos.length ?? 0);
  await page.getByRole('link', { name: '全部主題' }).click();
  await expect(page).toHaveURL(/subject=geography/);
  await expect(row).toContainText(`歷屆題看過 2／${total} 題`);
  expect(errors).toEqual([]);
});

for (const year of YEARS) {
  test(`${year} 詳解：公開的每一題都顯示、還在確認的照實寫，320px 不左右超出`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const id = `gsat-social-${year}`;
    const errors = collectErrors(page);
    // 直接放一筆已交卷、全部沒作答的紀錄：每題的詳解都打開。
    await page.addInitScript((examId) => {
      const at = '2026-01-01T00:00:00.000Z';
      const state = { v: 1, examId, mode: 'practice', answers: {}, revealed: [], timeLimitSec: null, elapsedSec: 1, startedAt: at, updatedAt: at, submittedAt: at, submitReason: 'manual', result: { earned: 0, autoMax: 1 } };
      localStorage.setItem(`gsat-social-attempt:v1:${examId}`, JSON.stringify(state));
    }, id);
    await page.goto(`/social/${id}`);
    const solutions = rawSolutions(id);
    const open = solutions.filter(published);
    await expect(page.getByRole('heading', { name: '推理步驟' })).toHaveCount(open.length);
    await expect(page.getByText('這一題的詳解還在確認，確認好才會放上來。')).toHaveCount(rawItems(id).length - open.length);
    for (const s of open) await expect(card(page, String(s.no)).getByText(s.tested, { exact: true })).toBeVisible();
    // 「怎麼讀資料」都對得到圖號、表號。
    await expect(page.getByText('資料：', { exact: true })).toHaveCount(0);
    expect(await smallTargets(page)).toEqual([]);
    await expectNoHorizontalOverflow(page);
    if (testInfo.project.name === 'mobile') {
      await page.setViewportSize({ width: 320, height: 667 });
      await expectNoHorizontalOverflow(page);
    }
    expect(errors).toEqual([]);
  });
}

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
