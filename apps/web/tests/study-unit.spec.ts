/**
 * 單元的家與單元清單（docs/design/one-study.md §1、§7.2）：學生路徑 3、6、9、10、14、20、21，舊網址轉址，全站一個目前頁。
 * 單元資料是真的建置結果。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect as baseExpect, test, type Page } from '@playwright/test';
import { collectErrors, fakeBackend } from './support/backend';

const expect = baseExpect.configure({ timeout: 20_000 });
test.setTimeout(120_000);

interface Entry { code: string; name: string; home?: string; state: string; items: number; bank: [number, number, number]; exam_count: number }
interface Index { subjects: { code: string; name: string; exam: string; units: Entry[] }[] }
const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'data', 'units');
const index = JSON.parse(readFileSync(path.join(DATA, 'index.json'), 'utf8')) as Index;

const KEY = 'gsat-tutor:v1';
type Rec = { kind: string; key: string; data: Record<string, unknown> | null };
const records = (page: Page): Promise<Rec[]> => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]') as Rec[], KEY);
const seed = (page: Page, list: Rec[], at: number) =>
  page.addInitScript(
    ([key, raw]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(key!, raw!);
    },
    [KEY, JSON.stringify(list.map((r) => ({ ...r, at })))],
  );
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const small = (page: Page) =>
  page.locator('main').evaluate((main) =>
    [...main.querySelectorAll<HTMLElement>('button, a[href], summary')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().height < 43.5).map((el) => (el.textContent ?? '').trim().slice(0, 20)),
  );
const openAll = (page: Page) => page.locator('main details').evaluateAll((list) => list.forEach((d) => ((d as HTMLDetailsElement).open = true)));
const setup = (page: Page) => fakeBackend(page, { me: { user: null } });

test('路徑 3：小測錯的題在單元頁看得到，重做一題、移除一題，今天的複習就沒有它', async ({ page }) => {
  await setup(page);
  const errors = collectErrors(page);
  await page.goto('/review/ma/exp_log/practice?tier=basic&test=1');
  await expect(page.getByRole('article', { name: /^第 \d 題/ })).toHaveCount(4);
  await page.getByRole('button', { name: '全部對答案' }).click();
  await page.getByRole('button', { name: '還是要對答案' }).click();
  await expect(page.getByRole('heading', { name: /^穩定基礎小測：答對/ })).toBeVisible();
  await page.goto('/review/ma/exp_log');
  const box = page.locator('#missed');
  await expect(box.getByRole('link', { name: /^重做第/ })).toHaveCount(4);
  await box.getByRole('link', { name: '重做第 1 題' }).click();
  await expect(page.getByRole('article', { name: /^第 \d 題/ })).toHaveCount(1);
  await page.goBack();
  const before = (await records(page)).filter((r) => r.kind === 'item' && r.data).map((r) => r.key);
  for (let left = 3; left >= 0; left -= 1) {
    await box.getByRole('button', { name: '移除第 1 題' }).click();
    if (left > 0) await expect(box.getByRole('button', { name: /^移除第/ })).toHaveCount(left);
  }
  await expect(box).toHaveCount(0);
  expect(before).toHaveLength(4);
  expect((await records(page)).filter((r) => r.kind === 'item' && r.data)).toEqual([]);
  await page.goto('/review/today');
  await expect(page.getByRole('button', { name: /^移除這一題/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('路徑 6：數學B 的共用單元寫的是數學B，進度和數學A 同一份', async ({ page }) => {
  await setup(page);
  await page.goto('/review/mb/exp_log');
  await expect(page.locator('main header').getByRole('link', { name: '學測數學B的單元' })).toBeVisible();
  await expect(page.locator('main header')).toContainText('學測數學B・還沒學');
  await page.getByRole('button', { name: '排進複習' }).click();
  await page.goto('/review/mb/exp_log/practice?tier=basic&test=1');
  await page.getByRole('button', { name: '全部對答案' }).click();
  await page.getByRole('button', { name: '還是要對答案' }).click();
  await expect(page.getByRole('heading', { name: /^穩定基礎小測：答對/ })).toBeVisible();
  await page.goto('/review/ma/exp_log');
  await expect(page.locator('main header')).toContainText('學測數學A・學習中');
  await expect(page.locator('#missed')).toBeVisible();
});

test('路徑 9：國寫、翻譯、作文要自己寫；社會、自然、分科、國綜的練習打得開', async ({ page }) => {
  await setup(page);
  const errors = collectErrors(page);
  for (const code of ['zh', 'so', 'ns', 'mj', 'ph', 'ch', 'bi']) {
    const u = index.subjects.find((s) => s.code === code)!.units[0]!;
    await page.goto(`/review/${code}/${u.code}`);
    await expect(page.locator('main header').getByRole('link', { name: '練習', exact: true })).toBeVisible();
    await page.locator('main header').getByRole('link', { name: '練習', exact: true }).click();
    await page.getByRole('button', { name: '開始練習' }).click();
    await expect(page.getByRole('article', { name: /^第 1 題/ })).toBeVisible();
  }
  for (const [ref, to] of [['en/translation', '/writing/translation'], ['en/composition', '/writing/essay']] as const) {
    await page.goto(`/review/${ref}`);
    await expect(page.getByText(/這個單元要自己寫，沒有自動批改/)).toBeVisible();
    await expect(page.locator(`main a[href="${to}"]`).first()).toBeVisible();
    await expect(page.getByRole('link', { name: '去寫一題' }).first()).toHaveAttribute('href', to);
  }
  const zw = index.subjects.find((s) => s.code === 'zw')!.units[0]!;
  await page.goto(`/review/zw/${zw.code}`);
  await expect(page.getByText(/這個單元要自己寫，沒有自動批改/)).toBeVisible();
  await expect(page.getByRole('link', { name: '去寫一題' }).first()).toHaveAttribute('href', /^\/zh\/writing\?f=/);
  await page.goto('/review/ma/exp_log');
  await page.getByRole('link', { name: /^寫一寫/ }).click();
  await expect(page).toHaveURL('/review/ma/exp_log/practice?write=1');
  await page.getByRole('button', { name: /看示範答案/ }).first().click();
  await expect(page.getByRole('heading', { name: '示範答案' }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('舊網址都轉到新的；上課、計畫、幫我挑、混合練習寫明還沒開放', async ({ page }) => {
  await setup(page);
  for (const [from, to] of [
    ['/tutor?s=so', '/review?s=so'],
    ['/tutor/start?s=ma', '/review/start?s=ma'],
    ['/tutor/plan', '/review/plan'],
    ['/tutor/mixed', '/review/mixed'],
    ['/tutor/review', '/review/today'],
    ['/tutor/ma/exp_log', '/review/ma/exp_log/lesson'],
    ['/tutor/ma/exp_log?view=notes', '/review/ma/exp_log'],
    ['/tutor/ma/exp_log?view=write', '/review/ma/exp_log/practice?write=1'],
    ['/foundation/today', '/review/today'],
  ] as const) {
    await page.goto(from);
    await expect(page, from).toHaveURL(to);
  }
  for (const p of ['/review/start', '/review/plan', '/review/mixed', '/review/ma/exp_log/lesson']) {
    await page.goto(p);
    await expect(page.getByRole('heading', { level: 1, name: /還沒開放$/ })).toBeVisible();
    await expect(page.locator('main a[href^="/review"]').first()).toBeVisible();
  }
});

test('每一頁全站只有一個目前頁，手機底部導覽 5 項', async ({ page }, info) => {
  await setup(page);
  for (const p of ['/review', '/review/today', '/review/last', '/review/plan', '/review/start', '/review/mixed', '/review/ma/exp_log', '/review/ma/exp_log/lesson', '/review/ma/exp_log/practice']) {
    await page.goto(p);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const nav = page.getByRole('navigation', { name: '主要導覽' }).filter({ visible: true });
    await expect(nav.locator('[aria-current]'), p).toHaveCount(1);
    if (info.project.name === 'mobile') await expect(page.locator('[data-bottom-nav] a')).toHaveCount(5);
  }
});

test('路徑 20：116 分科，日期先留空，之後在設定補；分科排前面；不再問第二次', async ({ page }) => {
  await setup(page);
  await page.goto('/review');
  await page.getByRole('button', { name: '116 分科' }).click();
  await expect(page.getByText(/記下來了：116 分科/)).toBeFocused();
  await expect(page.getByLabel('分科考試第一天')).toHaveValue('');
  await expect(page.locator('main h3').first()).toHaveText('分科測驗');
  await page.reload();
  await expect(page.locator('main h3').first()).toHaveText('分科測驗');
  await expect(page.getByText('你準備哪一個考試、哪一年？')).toHaveCount(0);
  await page.getByRole('searchbox', { name: '找單元' }).fill('運動');
  await expect(page.getByRole('link', { name: /^牛頓運動定律/ })).toContainText('分科');
  await expect(page.getByRole('link', { name: /^運動與力/ })).toContainText('學測');
  // 別名：指的那個單元排最前面，不是剛好含這幾個字母的。
  await page.getByRole('searchbox', { name: '找單元' }).fill('log');
  await expect(page.locator('section[aria-label] a[href^="/review/"]').first()).toHaveAttribute('href', '/review/ma/exp_log');
  await page.goto('/settings');
  await page.getByLabel('分科考試第一天').fill('2099-07-10');
  await page.reload();
  await expect(page.getByLabel('分科考試第一天')).toHaveValue('2099-07-10');
  expect((await records(page)).find((r) => r.kind === 'prefs')?.data).toMatchObject({ exam: 'ast', exam_year: 116, exam_asked: true, exam_date: '2099-07-10' });
});

const GSAT: Rec = { kind: 'prefs', key: 'me', data: { exam: 'gsat', exam_year: 116, exam_asked: true, exam_date: null, target: null, math_track: null, daily: 10, timer: false, start: {} } };
const unitDue: Rec = { kind: 'unit', key: 'ma/exp_log', data: { stage: 0, due: '2027-01-11', seen: [] } };

test('路徑 21：考前第 10 天，首頁 → 考前重點 → 做兩題 → 列印一科；考試那天不排，考完恢復', async ({ page }) => {
  const day = (d: string) => new Date(`${d}T04:00:00Z`);
  await page.clock.setSystemTime(day('2027-01-12'));
  await setup(page);
  await seed(page, [GSAT, unitDue, { kind: 'note', key: 'ns/chem_react', data: null }].slice(0, 2), day('2027-01-10').getTime());
  await page.addInitScript(() => (window.print = () => void ((window as unknown as { printed: number }).printed = 1)));
  await page.goto('/');
  await page.getByRole('link', { name: /^考前重點/ }).click();
  await expect(page).toHaveURL('/review/last');
  await expect(page.getByRole('heading', { level: 3, name: '指數與對數' })).toBeVisible();
  await expect(page.getByText(/先放有錯題的單元，再放學習中的/)).toBeVisible();
  await page.getByRole('link', { name: '做 2 題：指數與對數' }).click();
  await expect(page).toHaveURL('/review/today?unit=ma/exp_log');
  await expect(page.getByRole('heading', { level: 1, name: '今天的複習' })).toBeVisible();
  await page.goBack();
  await page.getByRole('button', { name: '列印學測數學A' }).click();
  expect(await page.evaluate(() => (window as unknown as { printed?: number }).printed)).toBe(1);

  await page.clock.setSystemTime(day('2027-01-22'));
  await page.goto('/review');
  await expect(page.getByRole('link', { name: /^今天的複習\s*今天沒有要複習的/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^考前重點/ })).toBeVisible();
  await page.clock.setSystemTime(day('2027-01-25'));
  await page.goto('/review');
  await expect(page.getByRole('link', { name: /^今天的複習\s*有以前錯的題/ })).toBeVisible();
});

test('考前重點：沒有紀錄也有內容；其他科捲到才載；換一批；只看一科；一科印一份沒有按鈕', async ({ page }) => {
  await setup(page);
  const asked: string[] = [];
  page.on('request', (r) => /units\/\w+\/\w+\/review\.json/.test(r.url()) && asked.push(r.url()));
  await page.goto('/review/last');
  await expect(page.getByText(/還沒有學習紀錄，每一科先放近五年考最多的 3 個單元/)).toBeVisible();
  await expect(page.getByRole('heading', { level: 3 }).first()).toBeVisible();
  const first = asked.length;
  expect(first).toBeLessThan(12);
  await page.getByTestId('last-subject').last().scrollIntoViewIfNeeded();
  await expect.poll(() => asked.length).toBeGreaterThan(first);
  const names = await page.getByTestId('last-subject').getByRole('heading', { level: 2 }).allInnerTexts();
  await page.getByRole('button', { name: '換一批' }).click();
  await expect(page.getByText(/第 2／\d 批/)).toBeFocused();
  expect(await page.getByTestId('last-subject').getByRole('heading', { level: 2 }).allInnerTexts()).not.toEqual(names);
  await page.goto('/review/last?s=ph');
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(12);
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('link', { name: /^做 2 題/ }).first()).toBeHidden();
  await expect(page.getByRole('button', { name: /^列印/ })).toBeHidden();
  await expect(page.getByText('分科物理：考前重點')).toBeVisible();
  if (test.info().project.name === 'desktop') {
    const pdf = await page.pdf({ format: 'A4' });
    test.info().annotations.push({ type: 'pdf', description: `${(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length} 頁` });
  }
});

/** 最寬的表、最長的公式：四種寬度、深淺色都不左右捲動。 */
for (const scheme of ['light', 'dark'] as const) {
  test(`寬度 320、390、1366、1920（${scheme}）：清單、單元、練習、考前重點、設定都不左右捲動`, async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop');
    test.setTimeout(300_000);
    await setup(page);
    await page.emulateMedia({ colorScheme: scheme });
    const errors = collectErrors(page);
    await seed(page, [
      { kind: 'item', key: 'unit:ma.exp_log.b01#1', data: { unit: { subject: 'ma', unit: 'exp_log' }, skill: null, stage: 0, due: '2020-01-02', seen: [], mistake: null } },
      { kind: 'note', key: 'ma/exp_log', data: { quick: null, tests: {}, seen: {}, exam: { 'gsat-matha-115#3': [0, 5], 'gsat-math-109r#7': [0, 4] } } },
      // 單元確認過了、錯題還沒重做：狀態那一欄最長的寫法。
      { kind: 'unit', key: 'ma/exp_log', data: { stage: 1, due: '2030-01-02', seen: [] } },
    ], Date.now());
    for (const [width, height] of [[320, 640], [390, 844], [1366, 768], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      for (const p of ['/review?s=ma', '/review?f=miss', '/review/last', '/review/ma/exp_log', '/review/ma/trig', '/review/mj/integral_use', '/review/mj/synthesis', '/review/en/clauses', '/review/ma/exp_log/practice?write=1', '/settings']) {
        await page.goto(p);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        await expect(page.getByText(/載入中/)).toHaveCount(0);
        await openAll(page);
        expect(await overflow(page), `${p} ${width}`).toBeLessThanOrEqual(0);
        if (width < 1024 && p !== '/settings') expect(await small(page), `${p} ${width}`).toEqual([]);
      }
    }
    expect(errors).toEqual([]);
  });
}

test('只用鍵盤：回答考試、篩選、打開一科、進單元、移除錯題', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop');
  await setup(page);
  await seed(page, [{ kind: 'item', key: 'unit:ma.exp_log.b01#1', data: { unit: { subject: 'ma', unit: 'exp_log' }, skill: null, stage: 0, due: '2020-01-02', seen: [], mistake: null } }], Date.now());
  await page.goto('/review');
  const enter = async (name: string | RegExp, role: 'button' | 'link' = 'button') => {
    const el = page.getByRole(role, { name }).first();
    await expect(el).toBeVisible();
    await el.focus();
    await expect(el).toBeFocused();
    await page.keyboard.press('Enter');
  };
  await enter('先不選');
  await expect(page.getByText(/好，先不選/)).toBeFocused();
  await enter('有錯題');
  await enter(/^指數與對數/, 'link');
  await expect(page).toHaveURL('/review/ma/exp_log');
  await enter('移除第 1 題');
  await expect(page.locator('#missed')).toHaveCount(0);
  await expect(page.locator('#exams > summary')).toBeFocused();
});
