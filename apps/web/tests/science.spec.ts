/**
 * 自然歷屆試題（/science）的端對端測試，桌機與手機各跑一次；用建置後的真實資料（public/data/science/）：
 *   1. 列表：五份卷子、依單元練習；不下載公式排版，也沒有還沒資料的考科；
 *   2. 練習模式：只用鍵盤作答多選、看答案與詳解；篩選寫進網址；放大圖；非選擇題自評；
 *   3. 考試模式：整份作答、交卷、成績與全國平均、列表進度、只看沒拿滿分的；
 *   4. 單元題組：從成績頁點過去，直接開始；
 *   5. 五份卷子：圖都讀得到、公式都排得出來、載入不推動版面、按鈕夠大、320px 不水平捲動、深色模式圖是白底。
 * 全程不呼叫 /api/（功能開關除外）。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { FEATURES_CHAT_ON, fakeBackend, fakeChat } from './support/backend';
import { chooseOption } from './support/options';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const YEARS = [115, 114, 113, 112, 111];
const ID = 'gsat-nat-115';

interface RawItem {
  label: string;
  type: 'single' | 'multi' | 'constructed';
  field: string;
  answer: string | string[] | null;
  points: number;
  tags: { units: string[] };
  options: Record<string, string> | null;
  stats?: { P: number } | null;
}
function rawItems(id: string): RawItem[] {
  const paper = JSON.parse(readFileSync(path.join(ROOT, 'data', 'exams', 'parsed-science', `${id}.json`), 'utf8')) as { sections: { groups: { items: RawItem[] }[] }[] };
  return paper.sections.flatMap((s) => s.groups.flatMap((g) => g.items));
}
const items = rawItems(ID);
const find = (type: RawItem['type']) => items.find((i) => i.type === type) as RawItem;
const letters = (item: RawItem) => [item.answer ?? []].flat();

const card = (page: Page, label: string) => page.locator(`#nq-${label}`);
const option = (page: Page, item: RawItem, letter: string) => card(page, item.label).getByRole(item.type === 'multi' ? 'checkbox' : 'radio', { name: new RegExp(`^${letter}`) }).first();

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

/** main 裡看得到的按鈕、連結、選項標籤：手機至少 44px 高、桌機 36px（highlighter-redesign.md §5；同 social.spec.ts）。 */
async function smallTargets(page: Page) {
  const min = (page.viewportSize()?.width ?? 0) < 1024 ? 43.5 : 31.5; // 桌機的膠囊與題號是 32px（desktop-polish.md §2.8、§9.2）
  return page.locator('main').evaluate(
    (main, min) =>
      [...main.querySelectorAll<HTMLElement>('button, a[href], summary, label:has(input)')]
        .filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < min)
        .map((el) => `${el.tagName} ${(el.textContent ?? '').trim().slice(0, 20)} ${el.getBoundingClientRect().height}`),
    min,
  );
}

async function start(page: Page, id = ID, mode: 'practice' | 'exam' = 'practice') {
  await page.goto(`/science/${id}`);
  if (mode === 'exam') await page.getByRole('radio', { name: /考試模式/ }).check();
  await page.getByRole('button', { name: '開始作答' }).click();
}

test.beforeEach(async ({ page }) => {
  await page.route(/\/(api|auth)\//, (route) => route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'e2e' } } }));
  await page.route('**/api/features', (route) => route.fulfill({ json: { auth: false, ai: false, ocr: false, aiPaused: false } }));
});

test('列表：從歷屆試題的分頁進來，五份卷子與單元；不下載公式排版', async ({ page }) => {
  const errors = collectErrors(page);
  const scripts: string[] = [];
  page.on('request', (r) => scripts.push(r.url()));
  await page.goto('/exams');
  await page.getByRole('navigation', { name: '歷屆試題的科目' }).getByRole('link', { name: '自然', exact: true }).click();
  await expect(page).toHaveURL(/\/science$/);
  await expect(page.getByRole('heading', { level: 1, name: '自然歷屆試題' })).toBeVisible();
  await expect(page.locator('main a[href^="/science/gsat-nat-"]')).toHaveCount(YEARS.length);
  // 分科測驗還沒有卷子：不顯示考科切換。
  await expect(page.getByRole('navigation', { name: '自然科的考科' })).toHaveCount(0);
  const units = new Set(YEARS.flatMap((y) => rawItems(`gsat-nat-${y}`).flatMap((i) => i.tags.units)));
  await expect(page.locator('main a[href^="/science/units/science/"]')).toHaveCount(units.size);
  await expectNoHorizontalOverflow(page);
  expect(await smallTargets(page)).toEqual([]);
  expect(scripts.filter((u) => /katex/i.test(u))).toEqual([]);
  expect(errors).toEqual([]);
});

test('練習模式只用鍵盤：多選用空白鍵選、看答案後焦點留在題目，有部分給分與詳解', async ({ page }) => {
  const errors = collectErrors(page);
  await start(page);
  const multi = find('multi');
  const right = letters(multi);
  const wrong = Object.keys(multi.options ?? {}).find((l) => !right.includes(l)) as string;
  await option(page, multi, right[0] as string).focus();
  await page.keyboard.press('Space');
  await expect(option(page, multi, right[0] as string)).toBeChecked();
  // 選錯一個再取消。
  await option(page, multi, wrong).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Space');
  await expect(option(page, multi, wrong)).not.toBeChecked();
  await expect(card(page, multi.label)).not.toContainText('全國');
  await card(page, multi.label).getByRole('button', { name: '看答案' }).focus();
  await page.keyboard.press('Enter');
  await expect(card(page, multi.label)).toBeFocused();
  const n = Object.keys(multi.options ?? {}).length;
  const earned = Math.round(((multi.points * (n - 2 * (right.length - 1))) / n) * 100) / 100;
  await expect(card(page, multi.label)).toContainText(`得分 ${Math.max(0, earned)}／${multi.points}`);
  await expect(card(page, multi.label)).toContainText(`全國得分率 ${Math.round((multi.stats?.P ?? 0) * 100)}%（官方統計）`);
  await expect(card(page, multi.label).getByText('AI 撰寫・已獨立驗算')).toBeVisible();
  await expect(card(page, multi.label).getByRole('heading', { name: '每個選項' })).toBeVisible();

  // 單選用方向鍵。
  const single = find('single');
  await option(page, single, 'A').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await expect(option(page, single, 'B')).toBeChecked();
  expect(errors).toEqual([]);
});

test('篩選寫進網址、重新整理還在；圖可以放大；非選擇題對照給分點自評', async ({ page }) => {
  const errors = collectErrors(page);
  await start(page);
  const filterButton = page.getByRole('button', { name: '篩選', exact: true });
  const inSheet = await filterButton.isVisible();
  if (inSheet) await filterButton.click();
  await page.getByText('化學', { exact: true }).click();
  await page.getByLabel('單元', { exact: true }).selectOption('chem_bonding');
  if (inSheet) await page.getByRole('button', { name: /^看 \d+ 題$/ }).click();
  await expect(page).toHaveURL(/field=chemistry&unit=chem_bonding/);
  const expected = items.filter((i) => i.field === 'chemistry' && i.tags.units.includes('chem_bonding'));
  expect(expected.length).toBeGreaterThan(0);
  await expect(page.locator('[id^="nq-"]')).toHaveCount(expected.length);
  await page.reload();
  await expect(page.locator('[id^="nq-"]')).toHaveCount(expected.length);
  await page.goto(`/science/${ID}`);

  const zoom = page.getByRole('button', { name: /^放大/ }).first();
  await zoom.click();
  await expect(page.getByRole('button', { name: /^縮回/ })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.getByRole('button', { name: /^縮回/ }).click();

  const paper = find('constructed');
  await card(page, paper.label).getByRole('button', { name: '看答案' }).click();
  const points = card(page, paper.label).getByRole('checkbox');
  await expect(points.first()).toBeVisible();
  for (const box of await points.all()) await box.check();
  await expect(card(page, paper.label)).toContainText(`自評 ${paper.points}／${paper.points} 分`);
  await page.reload();
  await expect(card(page, paper.label)).toContainText(`自評 ${paper.points}／${paper.points} 分`);
  expect(errors).toEqual([]);
});

test('考試模式：整份作答、交卷看成績，只看沒拿滿分的，列表顯示分數，再練弱的單元', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = collectErrors(page);
  await start(page, ID, 'exam');
  await expect(page.getByRole('timer')).toHaveAccessibleName(/剩餘時間/);
  await expect(page.getByRole('button', { name: '看答案' })).toHaveCount(0);
  const choice = items.filter((i) => i.type !== 'constructed');
  const max = choice.reduce((n, i) => n + i.points, 0);
  const first = choice[0] as RawItem;
  for (const item of choice) {
    // 第一題故意答錯。
    const picks = item === first ? [Object.keys(item.options ?? {}).find((l) => !letters(item).includes(l)) as string] : letters(item);
    for (const l of picks) await chooseOption(option(page, item, l));
  }
  await page.getByRole('button', { name: '交卷' }).click();
  await expect(page.getByRole('button', { name: '繼續作答' })).toBeFocused();
  await page.getByRole('button', { name: '確定交卷' }).click();
  const heading = page.getByRole('heading', { name: '交卷結果' });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  const result = page.getByRole('region', { name: '交卷結果' });
  const earned = max - first.points;
  const national = Math.round(choice.reduce((n, i) => n + i.points * (i.stats?.P ?? 0), 0));
  await expect(result).toContainText(`${earned}／${max}`);
  await expect(result).toContainText(`全國平均約 ${national} 分`);
  await result.getByText(`逐題結果（${items.length} 題）`).click();
  await expect(result.getByRole('table', { name: '逐題結果' }).getByRole('row')).toHaveCount(items.length + 1);
  await expectNoHorizontalOverflow(page);
  expect(await smallTargets(page)).toEqual([]);

  const filterButton = page.getByRole('button', { name: '篩選', exact: true });
  if (await filterButton.isVisible()) await filterButton.click();
  await page.getByText('只看沒拿滿分的選擇題').click();
  const done = page.getByRole('button', { name: /^看 \d+ 題$/ });
  if (await done.isVisible()) await done.click();
  await expect(page.locator('[id^="nq-"]')).toHaveCount(1);

  const weak = result.getByRole('listitem').getByRole('link').first();
  const name = (await weak.innerText()).split('\n')[0]?.trim() ?? '';
  await weak.click();
  await expect(page).toHaveURL(/\/science\/units\/science\//);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.locator('[id^="nq-1"]').first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.goto('/science');
  await expect(page.getByRole('link', { name: /^115 自然/ })).toContainText(`已交卷・選擇題 ${earned}／${max}`);
  expect(errors).toEqual([]);
});

test('學習聊天：問自然歷屆試題在哪裡，直接指到這一頁，不用 AI', async ({ page }) => {
  const chat = fakeChat(await fakeBackend(page, { features: FEATURES_CHAT_ON }));
  await page.goto('/chat');
  await page.getByRole('textbox', { name: '輸入問題' }).fill('哪裡可以練自然歷屆試題');
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await page.getByTestId('chat-local').getByRole('link', { name: '做自然歷屆試題' }).click();
  await expect(page).toHaveURL(/\/science$/);
  expect(chat.bodies).toEqual([]);
});

for (const year of YEARS) {
  test(`${year} 卷：圖與公式都在、載入不推動版面、點擊目標、窄螢幕與深色模式`, async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    const id = `gsat-nat-${year}`;
    const errors = collectErrors(page);
    // 先擋住圖：量到的是「圖還沒來」的版面高度。
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/data/science/figures/**', async (route) => {
      await gate;
      await route.continue();
    });
    await start(page, id);
    await expect(page.locator('[id^="nq-"]')).toHaveCount(rawItems(id).length);
    await page.evaluate(() => document.fonts.ready);
    const height = () => page.locator('main').evaluate((el) => el.scrollHeight);
    const before = await height();
    release();
    const imgs = page.locator('main img');
    await imgs.evaluateAll((els) => els.forEach((el) => ((el as HTMLImageElement).loading = 'eager')));
    await expect.poll(() => imgs.evaluateAll((els) => els.filter((el) => (el as HTMLImageElement).naturalWidth === 0).length)).toBe(0);
    expect(await imgs.count()).toBeGreaterThan(5);
    expect(Math.abs((await height()) - before)).toBeLessThanOrEqual(2);
    expect(await page.locator('.katex').count()).toBeGreaterThan(20);
    expect(await smallTargets(page)).toEqual([]);
    // 交卷後所有詳解都展開：公式沒有排版失敗，也不撐寬頁面。
    await page.getByRole('button', { name: '交卷' }).click();
    await page.getByRole('button', { name: '確定交卷' }).click();
    await expect(page.getByText('本站詳解', { exact: true })).toHaveCount(rawItems(id).length);
    await expect(page.getByText('詳解準備中')).toHaveCount(0);
    expect(await page.locator('.katex-error').count()).toBe(0);
    expect(await page.locator('main').innerText()).not.toMatch(/\$|\\[a-z]+\{|\[\[(?:FIG|TABLE)/);
    await expectNoHorizontalOverflow(page);
    if (testInfo.project.name === 'mobile') {
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 667 });
        await expectNoHorizontalOverflow(page);
      }
    }
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    expect(await imgs.first().evaluate((el) => getComputedStyle(el.parentElement as HTMLElement).backgroundColor)).toBe('rgb(255, 255, 255)');
    expect(errors).toEqual([]);
  });
}
