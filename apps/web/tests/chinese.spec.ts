/**
 * 國綜歷屆試題（/chinese）的端對端測試，桌機與手機各跑一次；用建置後的真實資料（public/data/chinese/）：
 *   1. 列表：從歷屆試題的分頁進來，五份卷子、主題；搜尋到題目直接跳過去；
 *   2. 練習模式：只用鍵盤作答多選、看答案與詳解；篩選寫進網址；
 *   3. 長選文：桌機在左欄自己捲動，手機用「看選文」面板，記得上次看到哪裡；「第三段」跳到那一段；
 *   4. 非選擇題：打字、對照給分點自評、重新整理還在；
 *   5. 考試模式：整份作答、交卷、成績、只看沒拿滿分的、主題題組；
 *   6. 五份卷子：圖都讀得到、沒有露出標記、按鈕夠大、390 與 320px 不水平捲動、深色模式圖是白底；
 *   7. 下架的選文：用假的資料檔確認畫面。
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
const ID = 'gsat-chinese-115';

interface RawItem {
  label: string;
  type: 'single' | 'multi' | 'constructed';
  answer: string | string[] | null;
  points: number;
  tags: { units: string[] };
  options: Record<string, string> | null;
  stats?: { P: number } | null;
}
function rawItems(id: string): RawItem[] {
  const paper = JSON.parse(readFileSync(path.join(ROOT, 'data', 'exams', 'parsed-chinese', `${id}.json`), 'utf8')) as { sections: { groups: { items: RawItem[] }[] }[] };
  return paper.sections.flatMap((s) => s.groups.flatMap((g) => g.items));
}
const items = rawItems(ID);
const find = (type: RawItem['type']) => items.find((i) => i.type === type) as RawItem;
const letters = (item: RawItem) => [item.answer ?? []].flat();

const card = (page: Page, label: string) => page.locator(`#zq-${label}`);
const cards = (page: Page) => page.locator('[id^="zq-"]');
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

/** main 裡看得到的按鈕、連結、選項標籤：手機至少 44px 高、桌機 32px（highlighter-redesign.md §5；同 social.spec.ts）。 */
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
  await page.goto(`/chinese/${id}`);
  if (mode === 'exam') await page.getByRole('radio', { name: /考試模式/ }).check();
  await page.getByRole('button', { name: '開始作答' }).click();
}

test.beforeEach(async ({ page }) => {
  await page.route(/\/(api|auth)\//, (route) => route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'e2e' } } }));
  await page.route('**/api/features', (route) => route.fulfill({ json: { auth: false, ai: false, ocr: false, aiPaused: false } }));
});

test('列表：從歷屆試題的分頁進來，五份卷子與主題；搜尋作者，點進去就在那一題', async ({ page }) => {
  const errors = collectErrors(page);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('/exams');
  const tabs = page.getByRole('navigation', { name: '歷屆試題的科目' });
  await expect(tabs.getByRole('link', { name: '國文', exact: true })).toBeVisible();
  expect((await tabs.getByRole('link').allInnerTexts()).join()).toContain('數學,國文,社會');
  await tabs.getByRole('link', { name: '國文', exact: true }).click();
  await expect(page).toHaveURL(/\/chinese$/);
  await expect(page.getByRole('heading', { level: 1, name: '國文歷屆試題' })).toBeVisible();
  await expect(page.locator('main a[href^="/chinese/gsat-chinese-"]')).toHaveCount(YEARS.length);
  const units = new Set(YEARS.flatMap((y) => rawItems(`gsat-chinese-${y}`).flatMap((i) => i.tags.units)));
  await expect(page.locator('main a[href^="/chinese/units/"]')).toHaveCount(units.size);
  expect(await smallTargets(page)).toEqual([]);
  expect(requests.filter((u) => u.includes('/chinese/search.json'))).toEqual([]);

  await page.getByRole('searchbox', { name: '搜尋題目與選文' }).fill('柯南 道爾');
  await page.getByRole('link', { name: /115 國綜 第 9–10 題/ }).click();
  await expect(card(page, '9')).toBeFocused();
  await expect(card(page, '9')).toBeInViewport();
  await page.goBack();
  await expect(page.getByRole('searchbox', { name: '搜尋題目與選文' })).toHaveValue('柯南 道爾');
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test('練習模式只用鍵盤：多選用空白鍵選、看答案後焦點留在題目，有部分給分與詳解；篩選寫進網址', async ({ page }) => {
  const errors = collectErrors(page);
  await start(page);
  const multi = find('multi');
  const right = letters(multi);
  await option(page, multi, right[0] as string).focus();
  await page.keyboard.press('Space');
  await expect(option(page, multi, right[0] as string)).toBeChecked();
  await card(page, multi.label).getByRole('button', { name: '看答案' }).focus();
  await page.keyboard.press('Enter');
  await expect(card(page, multi.label)).toBeFocused();
  const n = Object.keys(multi.options ?? {}).length;
  const earned = Math.max(0, Math.round(((multi.points * (n - 2 * (right.length - 1))) / n) * 100) / 100);
  await expect(card(page, multi.label)).toContainText(`得分 ${earned}／${multi.points}`);
  await expect(card(page, multi.label)).toContainText(`全國得分率 ${Math.round((multi.stats?.P ?? 0) * 100)}%（官方統計）`);
  await expect(card(page, multi.label).getByRole('heading', { name: '每個選項' })).toBeVisible();
  const single = find('single');
  await option(page, single, 'A').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await expect(option(page, single, 'B')).toBeChecked();

  const filterButton = page.getByRole('button', { name: '篩選', exact: true });
  const inSheet = await filterButton.isVisible();
  if (inSheet) await filterButton.click();
  await page.getByRole('group', { name: '題型' }).getByText('多選題', { exact: true }).click();
  await page.getByLabel('主題', { exact: true }).selectOption('poetry_classical');
  if (inSheet) await page.getByRole('button', { name: /^看 \d+ 題$/ }).click();
  await expect(page).toHaveURL(/type=multi&unit=poetry_classical/);
  const expected = items.filter((i) => i.type === 'multi' && i.tags.units.includes('poetry_classical'));
  expect(expected.length).toBeGreaterThan(0);
  await expect(cards(page)).toHaveCount(expected.length);
  await page.reload();
  await expect(cards(page)).toHaveCount(expected.length);
  expect(errors).toEqual([]);
});

test('長選文：桌機左欄自己捲動，手機「看選文」記得看到哪裡；「第三段」跳到那一段', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await page.goto(`/chinese/${ID}?item=9`);
  // 整份卷子一次畫完，機器忙的時候要好幾秒；載入的時間不是這裡要測的。
  await expect(card(page, '9')).toBeFocused({ timeout: 20_000 });
  const paragraph = /^第3段至於〈獅鬃毛〉/;
  if (testInfo.project.name === 'mobile') {
    const group = card(page, '9').locator('xpath=..');
    await expect(group.getByRole('button', { name: '看選文' })).toBeInViewport();
    const before = await page.evaluate(() => window.scrollY);
    await group.getByRole('button', { name: '看選文' }).click();
    const sheet = page.getByRole('dialog', { name: '第 9–10 題的選文' });
    await expect(sheet).toBeVisible();
    const scroller = sheet.getByRole('region', { name: '選文' }).locator('xpath=ancestor::*[contains(@class,"overflow")][1]');
    await scroller.evaluate((el) => (el.scrollTop = 200));
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThanOrEqual(2);
    await group.getByRole('button', { name: '看選文' }).click();
    await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(200);
    await page.keyboard.press('Escape');
    await card(page, '9').getByRole('button', { name: '看「第三段」' }).click();
    await expect(sheet.locator(':focus')).toHaveText(paragraph);
    await expect(sheet.locator(':focus')).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(card(page, '9').getByRole('button', { name: '看「第三段」' })).toBeFocused();
  } else {
    await card(page, '9').getByRole('button', { name: '看「第三段」' }).click();
    const focused = page.locator('[data-pane-scroll] :focus');
    await expect(focused).toHaveText(paragraph);
    await expect(focused).toBeInViewport();
    await expect(card(page, '9')).toBeInViewport();
  }
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test('非選擇題：打字算字數，看答案後對照給分點自評，重新整理還在', async ({ page }) => {
  const errors = collectErrors(page);
  await start(page);
  const item = find('constructed');
  const q = card(page, item.label);
  await q.getByRole('textbox').first().fill('自己寫的答案');
  await expect(q).toContainText('6');
  await q.getByRole('button', { name: '看答案' }).click();
  await expect(q).toContainText('你寫的');
  const points = q.getByRole('checkbox');
  await expect(points.first()).toBeVisible();
  for (const box of await points.all()) await box.check();
  await expect(q).toContainText(`自評 ${item.points}／${item.points} 分`);
  await page.reload();
  await expect(q).toContainText(`自評 ${item.points}／${item.points} 分`);
  await expect(q.getByRole('textbox').first()).toHaveValue('自己寫的答案');
  expect(errors).toEqual([]);
});

test('依據指到沒有段號的選文：桌機左欄、手機面板都捲到那一篇，桌機可以回到原本的題目', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  await page.goto(`/chinese/${ID}?item=33`);
  await expect(card(page, '33')).toBeFocused({ timeout: 20_000 });
  await card(page, '33').getByRole('button', { name: '看答案' }).click();
  const button = card(page, '33').getByRole('button', { name: '看丙文' }).first();
  await button.click();
  const mobile = testInfo.project.name === 'mobile';
  const focused = mobile ? page.getByRole('dialog').locator(':focus') : page.locator('[data-pane-scroll] :focus');
  await expect(focused).toHaveAttribute('aria-label', '丙文');
  await expect(focused).toBeInViewport();
  if (!mobile) {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: '回到第 33 題' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(button).toBeFocused();
  }
  expect(errors).toEqual([]);
});

test('同一份卷子開兩個分頁：兩邊的作答都留著，一邊交卷另一邊跟著交卷，重新整理還在', async ({ page, context }) => {
  test.setTimeout(90_000);
  await start(page);
  const other = await context.newPage();
  await other.goto(`/chinese/${ID}`);
  const [one, two, five] = [items[0], items[1], items[4]] as [RawItem, RawItem, RawItem];
  await chooseOption(option(page, one, 'A'));
  await chooseOption(option(page, two, 'B'));
  await chooseOption(option(other, five, 'C'));
  await expect(option(page, five, 'C')).toBeChecked();
  // 兩邊的計時各走幾秒：以前就是這時候把對方的作答蓋掉。
  await page.waitForTimeout(2500);
  await other.getByRole('button', { name: '交卷' }).click();
  await other.getByRole('button', { name: '確定交卷' }).click();
  await expect(page.getByRole('heading', { name: '交卷結果' })).toBeVisible();
  await page.waitForTimeout(1500);
  await other.close();
  await page.reload();
  await expect(page.getByRole('heading', { name: '交卷結果' })).toBeVisible({ timeout: 20_000 });
  for (const [item, letter] of [[one, 'A'], [two, 'B'], [five, 'C']] as const) await expect(option(page, item, letter)).toBeChecked();
});

test('考試模式：整份作答、交卷看成績，只看沒拿滿分的，列表顯示分數，再練弱的主題', async ({ page }) => {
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

  const filterButton = page.getByRole('button', { name: '篩選', exact: true });
  if (await filterButton.isVisible()) await filterButton.click();
  await page.getByText('只看沒拿滿分的選擇題').click();
  const done = page.getByRole('button', { name: /^看 \d+ 題$/ });
  if (await done.isVisible()) await done.click();
  await expect(cards(page)).toHaveCount(1);

  const weak = page.getByRole('region', { name: '可以加強的單元' }).getByRole('listitem').first();
  const unit = ((await weak.getByRole('link').first().innerText()).split('（')[0] ?? '').trim();
  await expect(weak.getByRole('link').first()).toHaveAttribute('href', /^\/review\/[a-z]+\//);
  await weak.getByRole('link', { name: '這個主題的歷屆題' }).click();
  await expect(page).toHaveURL(/\/chinese\/units\//);
  await expect(page.getByText('重點與練習：').getByRole('link', { name: unit })).toBeVisible();
  await expect(cards(page).first()).toBeVisible();
  expect(await smallTargets(page)).toEqual([]);
  await expectNoHorizontalOverflow(page);
  await page.goto('/chinese');
  await expect(page.getByRole('link', { name: /^115 國綜/ })).toContainText(`已交卷・選擇題 ${earned}／${max}`);
  expect(errors).toEqual([]);
});

test('下架的選文：原處只留出處，題目註明，仍然可以作答；語譯與內文都沒有', async ({ page }) => {
  await page.route(`**/data/chinese/${ID}.json`, async (route) => {
    const paper = JSON.parse(readFileSync(path.join(ROOT, 'apps', 'web', 'public', 'data', 'chinese', `${ID}.json`), 'utf8')) as { sections: { groups: { passages: Record<string, unknown>[] }[] }[] };
    for (const p of paper.sections.flatMap((s) => s.groups.flatMap((g) => g.passages))) if (p.id === 'p9a') Object.assign(p, { removed: true, paragraphs: [], notes: [], figures: [], tables: [] });
    await route.fulfill({ json: paper });
  });
  await page.goto(`/chinese/${ID}?item=9`);
  await expect(card(page, '9')).toContainText('這一題用到的選文已移除，請對照官方試題作答。');
  await expect(page.getByText('選文已移除，請看官方試題。')).toHaveCount(1);
  await expect(page.locator('main')).toContainText('出處：改寫自馬丁');
  await expect(page.locator('main')).not.toContainText('獅鬃毛');
  await chooseOption(option(page, items[8] as RawItem, 'A'));
  await card(page, '9').getByRole('button', { name: '看答案' }).click();
  await expect(card(page, '9')).toContainText('答對');
  await expectNoHorizontalOverflow(page);
});

test('學習聊天：問國綜歷屆試題在哪裡，直接指到這一頁，不用 AI', async ({ page }) => {
  const chat = fakeChat(await fakeBackend(page, { features: FEATURES_CHAT_ON }));
  await page.goto('/chat');
  await page.getByRole('textbox', { name: '輸入問題' }).fill('哪裡可以練國文歷屆試題');
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await page.getByTestId('chat-local').getByRole('link', { name: '做國文歷屆試題' }).click();
  await expect(page).toHaveURL(/\/chinese$/);
  expect(chat.bodies).toEqual([]);
});

for (const year of YEARS) {
  test(`${year} 卷：圖都在、沒有露出標記、點擊目標、窄螢幕與深色模式`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    const id = `gsat-chinese-${year}`;
    const errors = collectErrors(page);
    await start(page, id);
    await expect(cards(page)).toHaveCount(rawItems(id).length);
    const imgs = page.locator('main img');
    await imgs.evaluateAll((els) => els.forEach((el) => ((el as HTMLImageElement).loading = 'eager')));
    await expect.poll(() => imgs.evaluateAll((els) => els.filter((el) => (el as HTMLImageElement).naturalWidth === 0).length)).toBe(0);
    expect(await smallTargets(page)).toEqual([]);
    // 交卷後所有詳解與語譯都展開：不露出標記，也不撐寬頁面。
    await page.getByRole('button', { name: '交卷' }).click();
    await page.getByRole('button', { name: '確定交卷' }).click();
    await expect(page.getByText('本站詳解', { exact: true })).toHaveCount(rawItems(id).length);
    await expect(page.getByText('詳解準備中')).toHaveCount(0);
    await page.locator('main summary').evaluateAll((els) => els.forEach((el) => ((el.parentElement as HTMLDetailsElement).open = true)));
    expect(await page.locator('main').innerText()).not.toMatch(/\[\[|\]\]|<\/?(?:u|w|b|i|box|small)>|undefined|null/);
    expect(await smallTargets(page)).toEqual([]);
    await expectNoHorizontalOverflow(page);
    if (testInfo.project.name === 'mobile') {
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 667 });
        await expectNoHorizontalOverflow(page);
      }
    }
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    if ((await imgs.count()) > 0) expect(await imgs.first().evaluate((el) => getComputedStyle(el.parentElement as HTMLElement).backgroundColor)).toBe('rgb(255, 255, 255)');
    expect(errors).toEqual([]);
  });
}
