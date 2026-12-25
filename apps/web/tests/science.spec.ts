/**
 * 自然歷屆試題（/science）的端對端測試，桌機與手機各跑一次；用建置後的真實資料（public/data/science/）：
 *   1. 列表：四個考科的切換，各有五份卷子，分科另有收起來的 101–110 指定科目考試；依主題挑歷屆題；不下載公式排版；
 *   2. 練習模式：只用鍵盤作答多選、看答案與詳解；篩選寫進網址；放大圖；非選擇題自評；
 *   3. 考試模式：整份作答、交卷、成績與全國平均、列表進度、只看沒拿滿分的；
 *   4. 主題題組：從成績頁點過去，直接開始；
 *   5. 分科測驗：參考資料、難度估計（沒有全國答對率）、爭議選項的說明、依主題挑題；
 *   6. 101–110：列表、題號、特別給分、超出現行課程的註明、有爭議的 18 題、依主題挑題分段下載；
 *   7. 每一份卷子（101–110 只在手機尺寸跑）：圖都讀得到、公式都排得出來、載入不推動版面、按鈕夠大、320px 不水平捲動、深色模式圖是白底。
 * 全程不呼叫 /api/（功能開關除外）。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect as baseExpect, test, type Page } from '@playwright/test';
import { FEATURES_CHAT_ON, fakeBackend, fakeChat } from './support/backend';
import { chooseOption } from './support/options';

/** 一份卷子有上百條公式，機器忙的時候光是打開就要好幾秒。 */
const expect = baseExpect.configure({ timeout: 20_000 });

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const YEARS = [115, 114, 113, 112, 111];
const ID = 'gsat-nat-115';
const AST = [
  { key: 'physics', code: 'phy', name: '物理' },
  { key: 'chemistry', code: 'chem', name: '化學' },
  { key: 'biology', code: 'bio', name: '生物' },
] as const;
/** 101–110 的指定科目考試；109r 是補考。 */
const OLD_KEYS = ['110', '109', '109r', '108', '107', '106', '105', '104', '103', '102', '101'];
const OLD_PAPERS = AST.flatMap((s) => OLD_KEYS.map((y) => `ast-${s.code}-${y}`));
const PAPERS = [...YEARS.map((y) => `gsat-nat-${y}`), ...AST.flatMap((s) => YEARS.map((y) => `ast-${s.code}-${y}`)), ...OLD_PAPERS];
/** 重解結果和官方答案不同、詳解裡寫了說明的選項。 */
const DISPUTED = [
  { id: 'ast-bio-113', label: '32', letter: 'C' },
  { id: 'ast-bio-114', label: '18', letter: 'C' },
  { id: 'ast-chem-114', label: '23', letter: 'D' },
];
/** 101–110 有爭議的 18 題：卷子 → 題號與選項。 */
const DISPUTED_OLD: Record<string, Record<string, string>> = {
  'ast-bio-101': { 35: 'A' },
  'ast-bio-102': { 27: 'B' },
  'ast-bio-104': { 16: 'A', 38: 'CD' },
  'ast-bio-105': { 27: 'D' },
  'ast-bio-106': { 22: 'D', 33: 'E', 35: 'CD' },
  'ast-bio-107': { 45: 'CD' },
  'ast-bio-109': { 7: 'BC', 34: 'DE' },
  'ast-bio-109r': { 34: 'BC', 46: 'D' },
  'ast-chem-108': { 10: 'CE', 20: 'B' },
  'ast-chem-110': { 8: 'CD', 9: 'E', 18: 'B' },
};

interface RawItem {
  label: string;
  type: 'single' | 'multi' | 'constructed';
  field: string;
  answer: string | string[] | null;
  points: number;
  tags: { units: string[] };
  options: Record<string, string> | null;
  stats?: { P: number } | null;
  out_of_syllabus?: string;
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

test.describe.configure({ timeout: 120_000 });

test.beforeEach(async ({ page }) => {
  await page.route(/\/(api|auth)\//, (route) => route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'e2e' } } }));
  await page.route('**/api/features', (route) => route.fulfill({ json: { auth: false, ai: false, ocr: false, aiPaused: false } }));
});

test('列表：從歷屆試題的分頁進來，五份卷子與主題；不下載公式排版', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  const scripts: string[] = [];
  page.on('request', (r) => scripts.push(r.url()));
  await page.goto('/exams');
  await page.getByRole('navigation', { name: '歷屆試題的科目' }).getByRole('link', { name: '自然', exact: true }).click();
  await expect(page).toHaveURL(/\/science$/);
  await expect(page.getByRole('heading', { level: 1, name: '自然歷屆試題' })).toBeVisible();
  await expect(page.locator('main a[href^="/science/gsat-nat-"]')).toHaveCount(YEARS.length);
  await expect(page.getByRole('navigation', { name: '自然科的考科' }).getByRole('link')).toHaveCount(4);
  // 六個科目分頁在最窄的手機也全部看得到，不必橫向捲動；英文在最前面。
  if (testInfo.project.name === 'mobile') {
    await page.setViewportSize({ width: 320, height: 667 });
    const tabs = page.getByRole('navigation', { name: '歷屆試題的科目' });
    expect(await tabs.getByRole('link').allInnerTexts()).toEqual(['英文', '數學', '國文', '社會', '自然', '模擬考']);
    for (const link of await tabs.getByRole('link').all()) await expect(link).toBeInViewport({ ratio: 0.95 });
    expect(await tabs.getByRole('list').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  }
  const units = new Set(YEARS.flatMap((y) => rawItems(`gsat-nat-${y}`).flatMap((i) => i.tags.units)));
  await expect(page.locator('main a[href^="/science/units/science/"]')).toHaveCount(units.size);
  await expectNoHorizontalOverflow(page);
  expect(await smallTargets(page)).toEqual([]);
  expect(scripts.filter((u) => /katex/i.test(u))).toEqual([]);
  expect(errors).toEqual([]);
});

test('列表：切換到分科物理、化學、生物，各有五份卷子、收起來的 101–110 與自己的主題；320px 放得下', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  if (testInfo.project.name === 'mobile') await page.setViewportSize({ width: 320, height: 667 });
  await page.goto('/science');
  const nav = page.getByRole('navigation', { name: '自然科的考科' });
  for (const { key, code, name } of AST) {
    await nav.getByRole('link', { name: new RegExp(`^分科\\s?${name}$`) }).click();
    await expect(page).toHaveURL(new RegExp(`subject=${key}$`));
    await expect(page.getByRole('heading', { level: 1, name: `分科${name}歷屆試題` })).toBeVisible();
    const links = page.locator(`main a[href^="/science/ast-${code}-"]`);
    await expect(links).toHaveCount(YEARS.length + OLD_KEYS.length);
    const older = page.locator('details').filter({ hasText: '101–110 學年度指定科目考試（11 份，舊課程）' });
    await expect(older).not.toHaveAttribute('open');
    await expect(older.locator('a[href^="/science/ast-"]')).toHaveCount(OLD_KEYS.length);
    await expect(page.locator('main a[href^="/science/gsat-nat-"]')).toHaveCount(0);
    const units = new Set([...YEARS, ...OLD_KEYS].flatMap((y) => rawItems(`ast-${code}-${y}`).filter((i) => i.out_of_syllabus === undefined).flatMap((i) => i.tags.units)));
    await expect(page.locator(`main a[href^="/science/units/${key}/"]`)).toHaveCount(units.size);
    await expect(page.locator('main')).toContainText('難度是本站估計的');
    await expectNoHorizontalOverflow(page);
    expect(await smallTargets(page)).toEqual([]);
    await page.getByText('101–110 學年度指定科目考試（11 份，舊課程）').click();
    await expect(older).toHaveAttribute('open');
    await expect(page.getByRole('link', { name: `109 ${name}補考` })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    expect(await smallTargets(page)).toEqual([]);
  }
  // 從主題進去：題目是歷年這個主題的，沒有全國答對率。
  await page.locator('main a[href^="/science/units/biology/"]').first().click();
  await expect(page.locator('[id^="nq-"]').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('main')).toContainText('難度是本站估計的，沒有全國答對率');
  await expectNoHorizontalOverflow(page);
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
  await page.getByLabel('主題', { exact: true }).selectOption('chem_bonding');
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

test('考試模式：整份作答、交卷看成績，只看沒拿滿分的，列表顯示分數，再練弱的主題', async ({ page }) => {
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

  const weak = page.getByRole('region', { name: '可以加強的單元' }).getByRole('listitem').first();
  const unit = ((await weak.getByRole('link').first().innerText()).split('（')[0] ?? '').trim();
  await expect(weak.getByRole('link').first()).toHaveAttribute('href', /^\/review\/[a-z]+\//);
  await weak.getByRole('link', { name: '這個主題的歷屆題' }).click();
  await expect(page).toHaveURL(/\/science\/units\/science\//);
  await expect(page.getByText('重點與練習：').getByRole('link', { name: unit })).toBeVisible();
  await expect(page.locator('[id^="nq-1"]').first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.goto('/science');
  await expect(page.getByRole('link', { name: /^115 自然/ })).toContainText(`已交卷・選擇題 ${earned}／${max}`);
  expect(errors).toEqual([]);
});

test('分科化學：作答時打開參考資料，難度寫明是本站估計，沒有全國答對率', async ({ page }, testInfo) => {
  const errors = collectErrors(page);
  const widths = testInfo.project.name === 'mobile' ? [390, 320] : [1280];
  await page.setViewportSize({ width: widths[0] as number, height: 740 });
  await start(page, 'ast-chem-114');
  for (const width of widths) {
    await page.setViewportSize({ width, height: 740 });
    // 很窄的畫面放在題號面板裡。
    if (width === 320) await page.getByRole('button', { name: /已答/ }).click();
    await page.getByRole('button', { name: '參考資料', exact: true }).and(page.locator('[aria-haspopup="dialog"]')).filter({ visible: true }).click();
    const sheet = page.getByRole('dialog', { name: '參考資料' });
    await expect(sheet).toContainText('Fe');
    await expect(sheet).toContainText('55.8');
    const body = await sheet.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(body.scroll).toBeLessThanOrEqual(body.client);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    if (width === 320) {
      // 關掉參考資料回到題號面板，再關一次才回到題目。
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
  }
  const paper = rawItems('ast-chem-114');
  const single = paper.find((i) => i.type === 'single') as RawItem;
  await card(page, single.label).getByRole('button', { name: '看答案' }).click();
  await expect(card(page, single.label)).toContainText(/難度 .+（本站估計）/);
  await expect(card(page, single.label)).not.toContainText('全國');
  expect(errors).toEqual([]);
});

for (const { id, label, letter } of DISPUTED) {
  test(`爭議選項：${id} 第 ${label} 題寫明 (${letter}) 有爭議，計分照官方答案`, async ({ page }) => {
    const raw = rawItems(id).find((i) => i.label === label) as RawItem;
    const solutions = JSON.parse(readFileSync(path.join(ROOT, 'data', 'exams', 'science-solutions', `${id}.json`), 'utf8')) as { items: { no: number; options: Record<string, { reason: string }> | null }[] };
    const reason = solutions.items.find((i) => String(i.no) === label)?.options?.[letter]?.reason ?? '';
    expect(reason.length).toBeGreaterThan(10);
    await start(page, id);
    const box = card(page, label);
    await expect(box).not.toContainText('有爭議');
    for (const l of letters(raw)) await chooseOption(option(page, raw, l));
    await box.getByRole('button', { name: '看答案' }).click();
    await expect(box).toContainText(`得分 ${raw.points}／${raw.points}`);
    await expect(box).toContainText(`選項 (${letter}) 有爭議`);
    await expect(box.getByText('有爭議', { exact: true })).toHaveCount(1);
    // 詳解原本寫的理由照樣顯示（取最長的一段中文比對）。
    const plain = reason.split(/[^\u4e00-\u9fff]+/).sort((a, b) => b.length - a.length)[0] ?? '';
    expect(plain.length).toBeGreaterThan(5);
    await expect(box).toContainText(plain);
    // 其他題沒有這個提醒。
    await expect(page.getByText('有爭議', { exact: true })).toHaveCount(1);
  });
}

for (const [id, marks] of Object.entries(DISPUTED_OLD)) {
  test(`爭議選項（101–110）：${id} 第 ${Object.keys(marks).join('、')} 題都有說明`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', '內容和桌機相同，只跑一次');
    await start(page, id);
    for (const [label, options] of Object.entries(marks)) {
      const box = card(page, label);
      await expect(box).not.toContainText('有爭議');
      await box.getByRole('button', { name: '看答案' }).click();
      await expect(box).toContainText(`選項 ${[...options].map((l) => `(${l})`).join('')} 有爭議`);
      await expect(box.getByText('有爭議', { exact: true })).toHaveCount(options.length);
      await expect(box).not.toContainText('已獨立驗算');
    }
  });
}

test('101–110 補考卷：題號照題本、非選擇題可以自評、超出現行課程的題目有註明', async ({ page }) => {
  const errors = collectErrors(page);
  await start(page, 'ast-phy-109r');
  await expect(page.getByRole('heading', { level: 1, name: '109 物理補考' })).toBeFocused();
  const outside = rawItems('ast-phy-109r').find((i) => i.out_of_syllabus) as RawItem;
  await expect(page.getByText('超出現行課程，看原因')).toHaveCount(1);
  await card(page, outside.label).getByText('超出現行課程，看原因').click();
  await expect(card(page, outside.label)).toContainText('惠司同電橋');
  const written = card(page, '一、1');
  await expect(written.getByRole('heading', { name: '非選擇題一、1' })).toBeVisible();
  await written.getByRole('button', { name: '看答案' }).click();
  await written.getByRole('checkbox').first().check();
  await expect(written).toContainText(/自評 \d/);
  await expectNoHorizontalOverflow(page);
  expect(errors).toEqual([]);
});

test('官方公布無答案、兩種答案都給分：沒作答也得分，答案寫清楚', async ({ page }) => {
  await start(page, 'ast-phy-108');
  await card(page, '7').getByRole('button', { name: '看答案' }).click();
  await expect(card(page, '7')).toContainText('無答案，一律給分');
  await expect(card(page, '7')).toContainText('所有到考考生均給分');
  await start(page, 'ast-chem-106');
  await chooseOption(card(page, '6').getByRole('radio', { name: /^B/ }).first());
  await card(page, '6').getByRole('button', { name: '看答案' }).click();
  await expect(card(page, '6')).toContainText('(A)或(B)');
  await expect(card(page, '6')).toContainText('答對');
  const row = (label: string, letter: string) => card(page, label).locator('label[data-result]').filter({ has: page.locator(`input[value="${letter}"]`) });
  await expect(row('6', 'B')).toHaveAttribute('data-result', 'correct');
  await expect(row('6', 'A')).toContainText('也給分');
  // 多選有兩種答案：照學生答對的那一種標，沒有「漏選」「選錯」。
  await start(page, 'ast-chem-101');
  for (const letter of ['C', 'E']) await chooseOption(card(page, '24').getByRole('checkbox', { name: new RegExp(`^${letter}`) }).first());
  await card(page, '24').getByRole('button', { name: '看答案' }).click();
  await expect(row('24', 'C')).toHaveAttribute('data-result', 'correct');
  await expect(row('24', 'D')).toHaveAttribute('data-result', 'neutral');
});

test('依主題挑題分段：預設只下載 111–115，切到舊的一段才下載那幾份；超出現行課程的不列', async ({ page }) => {
  const errors = collectErrors(page);
  const loaded: string[] = [];
  page.on('request', (r) => {
    const id = /\/data\/science\/(ast-[a-z]+-\d+r?)\.json/.exec(r.url())?.[1];
    if (id) loaded.push(id);
  });
  const count = (ids: readonly string[]) => ids.flatMap((id) => rawItems(id).filter((i) => i.tags.units.includes('phy_circuits') && i.out_of_syllabus === undefined)).length;
  const recent = YEARS.map((y) => `ast-phy-${y}`);
  await page.goto('/science/units/physics/phy_circuits');
  await expect(page.locator('[id^="nq-"]')).toHaveCount(count(recent));
  expect(loaded.filter((id) => !recent.includes(id))).toEqual([]);
  loaded.length = 0;
  await page.getByRole('navigation', { name: '學年度' }).getByRole('link', { name: '106–110' }).click();
  await expect(page).toHaveURL(/\?years=106-110$/);
  // 兩段的題數一樣，先等新的一段出現，不然數到的是上一段。
  await expect(page.locator('main')).toContainText('109 學年度補考');
  const middle = ['110', '109', '109r', '108', '107', '106'].map((y) => `ast-phy-${y}`);
  await expect(page.locator('[id^="nq-"]')).toHaveCount(count(middle));
  expect([...loaded].sort()).toEqual([...middle].sort().filter((id) => count([id]) > 0));
  await expectNoHorizontalOverflow(page);
  expect(await smallTargets(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('分科物理考試模式：成績列各難度（本站估計），不寫全國平均', async ({ page }, testInfo) => {
  const paper = rawItems('ast-phy-115');
  const choice = paper.filter((i) => i.type !== 'constructed');
  const max = choice.reduce((n, i) => n + i.points, 0);
  const first = choice[0] as RawItem;
  await start(page, 'ast-phy-115', 'exam');
  if (testInfo.project.name === 'mobile') {
    // 倒數有小時也放得下：交卷和計時在同一列。
    await page.setViewportSize({ width: 320, height: 740 });
    const timer = await page.getByRole('timer').boundingBox();
    const submit = await page.getByRole('button', { name: '交卷' }).boundingBox();
    expect(Math.abs((timer?.y ?? 0) + (timer?.height ?? 0) / 2 - (submit?.y ?? 99) - (submit?.height ?? 0) / 2)).toBeLessThan(10);
  }
  for (const l of letters(first)) await chooseOption(option(page, first, l));
  await page.getByRole('button', { name: '交卷' }).click();
  await page.getByRole('button', { name: '確定交卷' }).click();
  const result = page.getByRole('region', { name: '交卷結果' });
  await expect(result).toContainText(`${first.points}／${max}`);
  await expect(result.getByRole('table', { name: '各難度選擇題成績' })).toBeVisible();
  await expect(result).toContainText('本站估計');
  await expect(result).not.toContainText('全國平均約');
  await expectNoHorizontalOverflow(page);
  await page.goto('/science?subject=physics');
  await expect(page.getByRole('link', { name: /^115 物理/ })).toContainText(`已交卷・選擇題 ${first.points}／${max}`);
});

test('開始作答：回到頂端、焦點在卷子標題；時間到時開著的面板關掉，看得到成績', async ({ page }, testInfo) => {
  if (testInfo.project.name === 'mobile') await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.install();
  await page.goto('/science/ast-chem-115');
  await page.getByRole('radio', { name: /考試模式/ }).check();
  await page.getByRole('button', { name: '開始作答' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator('main')).toContainText('交卷後對照給分點自評');
  await expect(page.locator('main')).not.toContainText('寫完看答案');
  const reference = page.getByRole('button', { name: '參考資料', exact: true }).and(page.locator('[aria-haspopup="dialog"]')).filter({ visible: true });
  if (testInfo.project.name === 'mobile') await page.getByRole('button', { name: /已答/ }).click();
  await reference.click();
  await expect(page.getByRole('dialog', { name: '參考資料' })).toBeVisible();
  await page.clock.fastForward('01:21:00');
  const heading = page.getByRole('heading', { name: '交卷結果' });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await expect(page.getByText('時間到，已自動交卷。')).toBeInViewport();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('成績裡的題號連結：題目被篩選藏起來時照樣跳得到', async ({ page }) => {
  await start(page, 'ast-phy-115');
  await page.getByRole('button', { name: '交卷' }).click();
  await page.getByRole('button', { name: '確定交卷' }).click();
  await page.goto('/science/ast-phy-115?miss=1');
  const paper = rawItems('ast-phy-115').find((i) => i.type === 'constructed') as RawItem;
  await expect(page.locator('[id^="nq-"]').first()).toBeVisible();
  await expect(card(page, paper.label)).toHaveCount(0);
  await page.getByRole('region', { name: '交卷結果' }).getByRole('link', { name: `第 ${paper.label} 題` }).click();
  await expect(card(page, paper.label)).toBeFocused();
  await expect(card(page, paper.label)).toBeInViewport();
  await expect(page).not.toHaveURL(/miss=1/);
});

test('依主題挑題：題目要用到同題組的別題時，那一題的題文與圖就在上面', async ({ page }) => {
  await page.goto('/science/units/physics/phy_newton');
  const group = card(page, '113-26').locator('xpath=..');
  await expect(group.getByRole('region', { name: '113 學年度第 25 題（只供參考）' })).toContainText('圖11');
  await expect(group.getByRole('region', { name: '113 學年度第 24 題（只供參考）' })).toContainText('19齒');
  await expectNoHorizontalOverflow(page);
});

test('同一份開在兩個分頁：各自作答，重新整理後兩邊的答案都在', async ({ page, context }) => {
  await start(page, ID, 'exam');
  const other = await context.newPage();
  await other.route(/\/(api|auth)\//, (route) => route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'e2e' } } }));
  await other.goto(`/science/${ID}`);
  const [a, b, c] = items.filter((i) => i.type === 'single') as [RawItem, RawItem, RawItem];
  await expect(card(other, a.label)).toBeVisible();
  await chooseOption(option(page, a, 'A'));
  await chooseOption(option(page, b, 'B'));
  await chooseOption(option(other, c, 'C'));
  // 另一個分頁寫的，這裡也看得到。
  await expect(option(page, c, 'C')).toBeChecked();
  await other.waitForTimeout(2500);
  await page.close();
  await other.reload();
  await expect(option(other, a, 'A')).toBeChecked();
  await expect(option(other, b, 'B')).toBeChecked();
  await expect(option(other, c, 'C')).toBeChecked();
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

test('學習聊天：問分科化學在哪裡，直接指到化學的列表', async ({ page }) => {
  const chat = fakeChat(await fakeBackend(page, { features: FEATURES_CHAT_ON }));
  await page.goto('/chat');
  await page.getByRole('textbox', { name: '輸入問題' }).fill('哪裡可以練分科化學歷屆試題');
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await page.getByTestId('chat-local').getByRole('link', { name: '做分科化學歷屆試題' }).click();
  await expect(page).toHaveURL(/\/science\?subject=chemistry$/);
  await expect(page.getByRole('heading', { level: 1, name: '分科化學歷屆試題' })).toBeVisible();
  expect(chat.bodies).toEqual([]);
});

for (const id of PAPERS) {
  test(`${id}：圖與公式都在、載入不推動版面、點擊目標、窄螢幕與深色模式`, async ({ page }, testInfo) => {
    const old = OLD_PAPERS.includes(id);
    test.skip(old && testInfo.project.name !== 'mobile', '101–110 只在手機尺寸逐份跑');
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
    expect(await imgs.count()).toBeGreaterThan(old ? 1 : 5);
    expect(Math.abs((await height()) - before)).toBeLessThanOrEqual(2);
    // 生物的題目本來就沒幾條公式。
    expect(await page.locator('.katex').count()).toBeGreaterThan(id.startsWith('ast-bio') ? (old ? -1 : 1) : 20);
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
        // 長公式折得開或縮小到放得下，不必在自己的框裡左右捲。
        await expect.poll(() => page.locator('.math-long').evaluateAll((els) => els.filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1).map((el) => el.closest('article')?.id))).toEqual([]);
      }
    }
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    expect(await imgs.first().evaluate((el) => getComputedStyle(el.parentElement as HTMLElement).backgroundColor)).toBe('rgb(255, 255, 255)');
    expect(errors).toEqual([]);
  });
}

test('學測自然五年的成績頁在 320 px 不超出畫面', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', '只看手機');
  await page.setViewportSize({ width: 320, height: 667 });
  for (const y of YEARS) {
    await start(page, `gsat-nat-${y}`, 'exam');
    await page.getByRole('button', { name: '交卷', exact: true }).click();
    await page.getByRole('button', { name: '確定交卷' }).click();
    await expect(page.getByRole('heading', { name: '各領域' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});

test('舊課程那一區：打開一份再按上一頁，還是開著、也停在原本的地方', async ({ page }) => {
  await page.goto('/science?subject=physics');
  await page.getByText(/101–110 學年度指定科目考試（/).click();
  const link = page.getByRole('link', { name: /^105 / });
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect(page.getByRole('button', { name: '開始作答' })).toBeVisible();
  await page.goBack();
  await expect(link).toBeInViewport();
});
