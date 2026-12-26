/**
 * 同一份考卷開在兩個分頁（五科共用 features/exams/attempt.ts）：分頁甲交卷、清除、重新作答之後，
 * 分頁乙還停在舊的成績；在乙按「清除作答，重新開始」不能刪掉甲剛寫的，乙接到那一次。
 * 題庫練習的紀錄（features/practice/history.ts）全部題組共用一個鍵：兩個分頁各做一組，兩組都要留著。
 */
import { expect, test, type Page } from '@playwright/test';
import { chooseOption } from './support/options';

const PAPERS = [
  { name: '英文', path: '/exams/gsat-115', key: 'gsat-exam-attempt:v1:gsat-115' },
  { name: '數學', path: '/math/ast-mathb-114', key: 'gsat-math-attempt:v1:ast-mathb-114' },
  { name: '國文', path: '/chinese/gsat-chinese-114', key: 'gsat-chinese-attempt:v1:gsat-chinese-114' },
  { name: '社會', path: '/social/gsat-social-114', key: 'gsat-social-attempt:v1:gsat-social-114' },
  { name: '物理', path: '/science/ast-phy-114', key: 'gsat-science-attempt:v1:ast-phy-114' },
];

async function begin(page: Page) {
  await page.getByRole('radio', { name: /考試模式/ }).check({ force: true });
  await page.getByRole('button', { name: '開始作答' }).click();
}
const pick = (page: Page, n: number) => chooseOption(page.locator('main article input[type="radio"], main fieldset input[type="radio"], main [role="radiogroup"] input[type="radio"]').nth(n));
const clear = async (page: Page) => {
  await page.getByRole('button', { name: /清除作答，重新開始|清除重來|清除作答/ }).first().click();
  await page.getByRole('button', { name: '確定清除' }).click();
};

for (const paper of PAPERS) {
  test(`${paper.name}：舊的成績頁按清除，不刪掉別的分頁剛寫的作答`, async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', '和螢幕大小無關，跑一次就好');
    await context.route(/\/(api|auth)\//, (route) => route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'e2e' } } }));
    await context.route('**/api/features', (route) => route.fulfill({ json: { auth: false, ai: false, ocr: false, aiPaused: false } }));
    const stored = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as { answers: object; submittedAt: string | null } | null, paper.key);

    await page.goto(paper.path);
    await begin(page);
    await pick(page, 0);
    await page.getByRole('button', { name: '交卷', exact: true }).click();
    await page.getByRole('button', { name: '確定交卷' }).click();
    await expect(page.getByRole('heading', { name: '交卷結果' })).toBeVisible();
    const old = await context.newPage();
    await old.goto(page.url());
    await expect(old.getByRole('heading', { name: '交卷結果' })).toBeVisible();

    await clear(page);
    await begin(page);
    await pick(page, 1);
    await expect.poll(async () => Object.keys((await stored())?.answers ?? {}).length).toBe(1);
    const written = (await stored())?.answers;

    await clear(old);
    await expect(old.getByText(/已接續上次的作答進度（考試模式，已答 1 題）/)).toBeVisible();
    expect(await stored()).toMatchObject({ answers: written, submittedAt: null });
    await page.reload();
    await expect(page.getByText(/已接續上次的作答進度/)).toBeVisible();
  });
}

test('題庫練習：兩個分頁各交一組，兩組都記得做過；別的分頁做完，這裡的「已做」跟著更新', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', '和螢幕大小無關，跑一次就好');
  await context.route(/\/(api|auth)\//, (route) => route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'e2e' } } }));
  await context.route('**/api/features', (route) => route.fulfill({ json: { auth: false, ai: false, ocr: false, aiPaused: false } }));
  type History = { done: Record<string, { tier: string }>; current: Record<string, string> };
  const history = () => page.evaluate(() => JSON.parse(localStorage.getItem('gsat-bank-practice:v1') ?? 'null') as History | null);
  const submit = async (tab: Page) => {
    await chooseOption(tab.locator('main input[type="radio"]').first());
    await tab.getByRole('button', { name: '交卷', exact: true }).click();
    await tab.getByRole('button', { name: '確定交卷' }).click();
    await expect(tab.getByRole('heading', { name: '交卷結果' })).toBeVisible();
  };
  const other = await context.newPage();
  await page.goto('/practice/vocabulary/basic');
  await expect(page.getByRole('button', { name: '交卷', exact: true })).toBeVisible();
  await other.goto('/vocabulary?tier=advanced');
  await expect(other.getByRole('button', { name: '交卷', exact: true })).toBeVisible();

  await submit(other);
  await submit(page);
  const both = await history();
  expect(Object.values(both?.done ?? {}).map((d) => d.tier).sort()).toEqual(['advanced', 'basic']);
  expect(Object.keys(both?.current ?? {}).sort()).toEqual(['vocabulary/advanced', 'vocabulary/basic']);
  await expect(other.getByRole('link', { name: /^穩定基礎：\d+ 組，已做 1 組$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: '交卷結果' })).toBeVisible();
  expect(await history()).toEqual(both);
});
