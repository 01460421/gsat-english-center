/**
 * 單元複習（/review）的端對端測試，桌機與手機各跑一次；用建置後的真實資料（public/data/units/）：
 *   1. 入口：每一個單元都列得出來、都有連結，還沒寫的照實寫；找單元；
 *   2. 單元頁：10 分鐘版在前、題庫按下才下載、逐步例題、必背先遮、排進複習後重新整理還在；
 *   3. 練習：鍵盤作答、分級小測交卷、部分給分、錯題重做、重新整理接著做；
 *   4. 歷屆題連結跳到那一題；各科歷屆試題與首頁都連得到；
 *   5. 每科一個單元：320px 不水平捲動、深色模式圖是白底、圖讀得到、公式沒有錯誤；
 *   6. 列印：收合的內容與答案都印出來，按鈕與導覽不印。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect as baseExpect, test, type Page } from '@playwright/test';

/** 單元頁要等資料與公式排版都載好；機器忙的時候 5 秒不夠。 */
const expect = baseExpect.configure({ timeout: 20_000 });
test.setTimeout(90_000);

interface Entry { code: string; name: string; home?: string; state: string; missing?: string[]; items: number; exams: number }
interface Index { count: { units: number }; subjects: { code: string; name: string; units: Entry[] }[] }
const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'data', 'units');
const json = <T,>(file: string) => JSON.parse(readFileSync(path.join(DATA, file), 'utf8')) as T;
const index = json<Index>('index.json');

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  // 沒有後端時 /api 會失敗，和這個功能無關。
  page.on('console', (m) => m.type() === 'error' && !m.location().url.includes('/api/') && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** 選一題的第 n 個選項：用鍵盤，順便確認鍵盤做得到。 */
async function pick(page: Page, no: number) {
  const card = page.getByRole('article', { name: new RegExp(`^第 ${no} 題`) });
  const first = card.locator('input').first();
  await first.focus();
  await page.keyboard.press('Space');
  return card;
}

test('入口列出全部單元，都有連結；還沒寫的照實寫；找得到單元', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/review');
  await expect(page.getByRole('heading', { level: 1, name: '單元複習' })).toBeVisible();
  await expect(page.getByText(`${index.subjects.length} 科，${index.count.units} 個單元`)).toBeVisible();
  for (const s of index.subjects) {
    const block = page.locator(`#subject-${s.code}`);
    await expect(block.locator('li a')).toHaveCount(s.units.length);
    const none = s.units.filter((u) => u.state === 'none');
    await expect(block.getByText('重點還沒寫好')).toHaveCount(none.length);
    // 題庫不夠的單元照實寫。
    await expect(block.getByText(/還缺分級題庫/)).toHaveCount(s.units.filter((u) => u.state === 'partial').length);
  }
  await page.locator('#subject-ma summary').click();
  await expect(page).toHaveURL(/s=ma/);
  await page.getByRole('searchbox', { name: '找單元' }).fill('指數');
  await page.getByRole('region', { name: '學測數學A' }).getByRole('link', { name: /指數與對數/ }).click();
  await expect(page).toHaveURL('/review/ma/exp_log');
  await expect(page.getByRole('heading', { level: 1, name: '指數與對數' })).toBeVisible();
  // 回來時找的字和打開的那一科都還在。
  await page.goBack();
  await expect(page.getByRole('searchbox', { name: '找單元' })).toHaveValue('指數');
  await page.getByRole('searchbox', { name: '找單元' }).fill('');
  await expect(page.locator('#subject-ma')).toHaveAttribute('open', '');
  expect(errors).toEqual([]);
});

test('單元頁：10 分鐘版、題庫按下才下載、逐步例題、排進複習存得住', async ({ page }) => {
  const errors = watchErrors(page);
  const asked: string[] = [];
  page.on('request', (r) => r.url().includes('/data/') && asked.push(new URL(r.url()).pathname));
  await page.goto('/review/ma/exp_log');
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('10 分鐘版');
  expect(asked.filter((u) => /bank|\/units\/(?!index|ma\/exp_log|figures\/ma\/exp_log)/.test(u))).toEqual([]);

  const steps = page.getByRole('button', { name: /第 1 題例題/ });
  await steps.first().click();
  await expect(page.getByRole('button', { name: /看下一步（1／|收起解法/ }).first()).toBeVisible();

  const essentials = page.locator('#essentials');
  await page.getByRole('navigation', { name: '完整版的段落' }).getByRole('button', { name: '必背' }).click();
  await expect(essentials).toHaveAttribute('open', '');
  await essentials.getByRole('button', { name: '全部顯示' }).click();
  await expect(essentials.getByRole('button', { name: /^收起/ }).first()).toBeVisible();

  await page.getByRole('button', { name: '排進複習' }).click();
  await expect(page.getByText(/下次複習：.*（明天）/)).toBeVisible();

  await page.getByRole('button', { name: '開始做 4 題' }).click();
  const card = await pick(page, 1);
  await card.getByRole('button', { name: /^對答案|直接看答案/ }).click();
  await expect(card.getByRole('group', { name: '解析' })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/下次複習：.*（明天）/)).toBeVisible();
  await expect(page.getByText('對過答案 1／4 題')).toBeVisible();
  expect(errors).toEqual([]);
});

test('有到期的單元時，入口最上面說今天有要複習的，也是首頁的下一步', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gsat-tutor:v1', JSON.stringify([{ kind: 'unit', key: 'ma/exp_log', at: Date.now(), data: { stage: 0, due: '2020-01-02', seen: [] } }])));
  await page.goto('/review');
  await expect(page.getByRole('link', { name: /^今天的複習\s*有以前錯的題/ })).toHaveAttribute('href', '/review/today');
  await page.goto('/');
  await expect(page.getByTestId('primary-step')).toContainText('今天的複習');
  await expect(page.getByRole('main').getByRole('link', { name: /^單元複習/ })).toHaveAttribute('href', '/review');
  await page.goto('/review/ma/exp_log');
  await expect(page.getByText(/今天該確認這個單元/)).toBeVisible();
  // 只有做題才會前進：頁面上沒有「大部分記得」這種按一下就過關的按鈕。
  await expect(page.getByRole('button', { name: /記得|忘了|再排一輪/ })).toHaveCount(0);
  await page.getByRole('link', { name: '做 2 題確認' }).click();
  await expect(page).toHaveURL('/review/today?unit=ma/exp_log');
});

test('分級小測：做到一半重新整理還在，交卷看結果，錯題可以重做', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/review/ma/exp_log/practice?tier=basic&test=1');
  await expect(page.getByRole('article', { name: /^第 \d 題/ })).toHaveCount(4);
  const first = await pick(page, 1);
  await expect(first.locator('input:checked')).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole('article', { name: /^第 1 題/ }).locator('input:checked')).toHaveCount(1);
  await page.getByRole('button', { name: '全部對答案' }).click();
  await page.getByRole('button', { name: '還是要對答案' }).click();
  await expect(page.getByRole('heading', { name: /^穩定基礎小測：答對 [01]／4 題$/ })).toBeFocused();
  await expect(page.getByRole('heading', { name: '每個選項為什麼對或錯' }).first()).toBeVisible();
  await page.getByRole('button', { name: '還是想試進階練習' }).click();
  await expect(page.getByRole('heading', { name: /進階練習小測/ })).toBeVisible();
  await page.goto('/review/ma/exp_log');
  await expect(page.getByRole('link', { name: /穩定基礎小測.*上次 [01]／4/ })).toBeVisible();
  await page.getByRole('link', { name: /重做答錯的題/ }).click();
  await expect(page.getByRole('heading', { name: /^重做錯題/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('自由練習：選難度與題數；多選部分給分；說明題目來源', async ({ page }) => {
  await page.goto('/review/ma/exp_log/practice');
  await expect(page.getByText(/不是歷屆試題，也沒有經過老師審查/)).toBeVisible();
  await page.getByText(/^混合難度/).click();
  await page.getByText(/^全部 \d+ 題/).click();
  await page.getByRole('button', { name: '開始練習' }).click();
  const multi = page.getByRole('article', { name: /多選/ }).first();
  await multi.locator('input').first().focus();
  await page.keyboard.press('Space');
  await multi.getByRole('button', { name: /^對答案/ }).click();
  await expect(multi.getByRole('group', { name: '解析' }).getByText(/^(部分答對：\d 個選項錯 \d 個|答錯|答對)/).first()).toBeVisible();
});

test('選填：每一格有題號與格號，作答格式排得出來，鍵盤劃記會跳下一格', async ({ page }) => {
  await page.goto('/review/ma/exp_log/practice?tier=basic');
  await page.getByText(/^混合難度/).click();
  await page.getByText(/^全部 \d+ 題/).click();
  await page.getByRole('button', { name: '開始練習' }).click();
  const card = page.getByRole('article', { name: /選填/ }).first();
  const rows = card.locator('[data-fill-row]');
  await expect(rows.first()).toBeVisible();
  const n = await rows.count();
  await rows.first().locator('input').first().focus();
  for (let i = 0; i < n; i++) await page.keyboard.press('7');
  await expect(card.locator('[data-fill-row] input:checked')).toHaveCount(n);
  expect(await card.innerText()).not.toContain('[[');
  await expect(card.locator('.katex .boxed, .katex .fbox').first()).toBeAttached();
  await card.getByRole('button', { name: /^對答案/ }).click();
  await expect(card.getByRole('group', { name: '解析' })).toBeVisible();
});

test('換到下一級後網址跟著換，重新整理還在那一級；做完的重新整理看得到結果', async ({ page }) => {
  await page.goto('/review/ph/circuits/practice?tier=basic&test=1');
  await page.getByRole('button', { name: '全部對答案' }).click();
  await page.getByRole('button', { name: '還是要對答案' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: /^穩定基礎小測：答對/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: '每個選項為什麼對或錯' }).first()).toBeVisible();
  await page.getByRole('button', { name: '還是想試進階練習' }).click();
  await expect(page).toHaveURL(/tier=advanced&test=1/);
  await expect(page.getByRole('heading', { level: 2, name: /^進階練習小測/ })).toBeFocused();
  const input = page.getByRole('article', { name: /^第 \d 題/ }).locator('input[type=radio], input[type=checkbox]').first();
  await input.focus();
  await page.keyboard.press('Space');
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: /^進階練習小測/ })).toBeVisible();
  await expect(page.locator('main input:checked')).toHaveCount(1);
  await page.goBack();
  await expect(page.getByRole('heading', { name: /^穩定基礎小測：答對/ })).toBeVisible();
});

/** 裝作答錯過這一題（格式同 store.ts）。 */
const missed = (page: Page, subject: string, unit: string, item: string) =>
  page.addInitScript((key) => localStorage.setItem('gsat-tutor:v1', JSON.stringify([{ kind: 'item', key, at: Date.now(), data: { unit: null, skill: null, stage: 0, due: '2020-01-02', seen: [key], mistake: null } }])), `unit:${subject}.${unit}.${item}`);

test('只重做題組後面的一題：圖和「承上題」的前一題都看得到', async ({ page }) => {
  await missed(page, 'so', 'his10', 'b05#2');
  await page.goto('/review/so/his10/practice?mistakes=1');
  await expect(page.getByRole('article', { name: /^第 1 題/ })).toContainText('圖中丙國');
  await expect(page.locator('main figure img')).toHaveCount(1);
  await expect(page.locator('main figure img')).toBeVisible();
});
test('「承上題」附上前一題和它的答案', async ({ page }) => {
  await missed(page, 'so', 'civ10', 'b07#2');
  await page.goto('/review/so/civ10/practice?mistakes=1');
  await expect(page.getByRole('article', { name: /^第 1 題/ })).toContainText('承上題');
  const before = page.locator('main details').filter({ hasText: '先看同一組前面的題目' });
  await expect(before).toHaveAttribute('open', '');
  await expect(before.getByText('答案', { exact: true })).toBeVisible();
});

test('題目不夠的單元照實寫題數；沒有題目的小測說得出原因', async ({ page }) => {
  await page.goto('/review/en/clauses');
  await expect(page.getByRole('button', { name: '開始做 1 題' })).toBeVisible();
  await page.locator('details').evaluateAll((list) => list.forEach((d) => ((d as HTMLDetailsElement).open = true)));
  await expect(page.getByText('還沒有題目', { exact: true })).toBeVisible();
  await page.goto('/review/en/clauses/practice?tier=advanced&test=1');
  await expect(page.getByText(/進階練習小測還沒有能自動批改的題目/)).toBeVisible();
});

test('英文 10 分鐘版要讀的字不超過一篇短文', async ({ page }) => {
  for (const u of ['word_forms', 'reading_main', 'mixed']) {
    await page.goto(`/review/en/${u}`);
    await page.getByRole('button', { name: /^開始做/ }).click();
    await expect(page.getByRole('article', { name: /^第 1 題/ })).toBeVisible();
    const words = await page.getByRole('heading', { level: 3, name: '基礎題' }).locator('..').innerText().then((t) => t.match(/[A-Za-z][A-Za-z'’-]*/g)?.length ?? 0);
    test.info().annotations.push({ type: 'words', description: `${u} ${words}` });
    expect(words, u).toBeLessThan(600);
  }
});

test('手機上寬的表格寫明可以左右滑動，第一欄固定', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/review/ma/trig');
  await page.locator('details').evaluateAll((list) => list.forEach((d) => ((d as HTMLDetailsElement).open = true)));
  const box = page.getByText('表格比畫面寬，可以左右滑動').first().locator('..').getByRole('region');
  await box.scrollIntoViewIfNeeded();
  const fade = box.locator('..').locator('[data-more]');
  await expect(fade).toBeAttached();
  const cell = box.locator('tbody td').first();
  const x = (await cell.boundingBox())!.x;
  await box.evaluate((el) => el.scrollTo({ left: 9999, behavior: 'instant' }));
  await expect(fade).toHaveCount(0);
  expect(Math.abs((await cell.boundingBox())!.x - x)).toBeLessThan(2);
});

test('英文歷屆題：文意選填、篇章結構、混合題也跳得到那一題', async ({ page }) => {
  for (const [year, label] of [[115, '11'], [115, '21'], [115, '31'], [115, '48'], [111, '47B']] as const) {
    await page.goto(`/exams/gsat-${year}#q-${label}`);
    // 上一輪已經開始作答，清掉才會再出現「開始作答」。
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByRole('button', { name: '開始作答' }).click();
    // 有自己區塊的題目（綜合測驗等）跳到區塊；只有選文裡有空格的跳到空格。
    await expect(page.locator('main [id^="q-"]').first()).toBeAttached();
    const block = page.locator(`[id="q-${label}"]`);
    const target = (await block.count()) > 0 ? block : page.locator(`main [data-question="${label}"]`).first();
    await expect(target).toBeInViewport();
  }
});

test('歷屆題連結：選好模式就到那一題', async ({ page }) => {
  await page.goto('/review/ma/exp_log');
  await page.locator('#exams summary').click();
  const link = page.locator('#exams a[href*="#mq-"]').first();
  const id = (await link.getAttribute('href'))!.split('#')[1]!;
  await link.click();
  await page.getByRole('button', { name: '開始作答' }).click();
  await expect(page.locator(`#${id}`)).toBeInViewport();
});

for (const [name, unit, paper] of [
  ['國綜', 'zh/classical_core', /gsat-chinese-\d+#/],
  ['舊課綱數學的選填', 'ma/exp_log', /gsat-math-\d+#mq-[A-Z]/],
  ['數學甲的非選擇題', 'mj/integral_use', /ast-matha-1(?:0\d|10)#mq-./],
  ['指考化學的非選擇題', 'ch/organic', /ast-chem-1(?:0\d|10)#nq-[一二三]/],
] as const) {
  test(`歷屆題連結：${name}也到得了那一題`, async ({ page }) => {
    const href = json<{ exams: { to: string }[] }>(`${unit}/more.json`).exams.map((e) => e.to).find((to) => paper.test(to));
    expect(href, unit).toBeTruthy();
    await page.goto(href!);
    await page.getByRole('button', { name: '開始作答' }).click();
    const id = decodeURIComponent(href!.split('#')[1]!);
    await expect(page.locator(`[id="${id}"]`)).toBeInViewport();
  });
}

for (const s of index.subjects) {
  test(`每個單元的頁面都打得開，有重點、例題與自測：${s.name}`, async ({ page }, info) => {
    // 內容和版面大小無關，跑一種就夠。
    test.skip(info.project.name !== 'desktop');
    test.setTimeout(180_000);
    const errors = watchErrors(page);
    for (const u of s.units) {
      await page.goto(`/review/${s.code}/${u.code}`);
      await expect(page.getByRole('heading', { level: 1, name: u.name })).toBeVisible();
      for (const id of ['points', 'self-check']) await expect(page.locator(`#${id}`), `${u.code} ${id}`).toBeAttached();
      await expect(page.getByRole('button', { name: /第 1 題例題/ }).first(), u.code).toBeAttached();
      expect(await page.locator('.katex-error').count(), u.code).toBe(0);
    }
    expect(errors).toEqual([]);
  });
}

test('各科歷屆試題都連得到單元複習', async ({ page }) => {
  for (const [from, code] of [['/exams', 'en'], ['/math', 'ma'], ['/math', 'my'], ['/social', 'so'], ['/science', 'ns'], ['/science', 'bi']] as const) {
    await page.goto(from);
    await expect(page.locator(`main a[href="/review?s=${code}"]`)).toBeVisible();
  }
});

for (const s of index.subjects) {
  const unit = s.units.find((u) => u.state !== 'none' && !u.home) ?? s.units[0]!;
  test(`${s.name}：320px 與深色，圖和公式都正常`, async ({ page }) => {
    test.skip(!['desktop', 'mobile'].includes(test.info().project.name));
    const errors = watchErrors(page);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`/review/${s.code}/${unit.code}`);
    await expect(page.getByRole('heading', { level: 1, name: unit.name })).toBeVisible();
    await page.locator('details').evaluateAll((list) => list.forEach((d) => ((d as HTMLDetailsElement).open = true)));
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expect(page.locator('.katex-error')).toHaveCount(0);
    expect(await page.locator('main').innerText()).not.toMatch(/\[\[|\]\]/);
    // 按鈕、連結、收合的標題至少 44px 高。
    const small = await page.locator('main').evaluate((main) =>
      [...main.querySelectorAll<HTMLElement>('button, a[href], summary')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < 43.5).map((el) => (el.textContent ?? '').trim().slice(0, 20)),
    );
    expect(small).toEqual([]);
    const figures = page.locator('main figure img');
    const n = await figures.count();
    if (n > 0) {
      await figures.first().scrollIntoViewIfNeeded();
      await expect.poll(() => figures.first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
      expect(await figures.first().locator('..').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(255, 255, 255)');
      expect(await figures.evaluateAll((list) => list.filter((i) => !(i.getAttribute('alt') ?? '').trim()).length)).toBe(0);
      const zoom = page.getByRole('button', { name: /放大/ }).first();
      await zoom.click();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });
}

test('列印：答案與收合的內容都印，按鈕不印', async ({ page }) => {
  await page.goto('/review/ma/exp_log');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: '排進複習' })).toBeHidden();
  await expect(page.locator('#essentials li p').nth(1)).toBeVisible();
  await expect(page.locator('#self-check').getByText('答案', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: '完整版的段落' })).toBeHidden();
});
