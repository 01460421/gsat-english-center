/**
 * 基礎能力（docs/design/foundation.md §16）：訪客真的走一遍。桌機與手機各跑一次。
 *
 * 能力的資料由建置程式當場產生（含草稿，只取示範能力），用 page.route 換掉 /data/foundation，
 * 所以不受內容進度影響。不用預覽：入口沒開或建置沒有發布任何短課，這裡就會失敗。程式與產生器是 dist/ 裡真的那一份。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXAMPLES = ['f.math.linear-eq', 'f.phy.motion', 'f.en.passive', 'f.his.tw-periods', 'f.zh.locate'];
let files: Map<string, unknown>;
test.beforeAll(() => {
  test.setTimeout(120_000);
  const code = `import('./scripts/lib/foundation-data.mjs').then((m)=>process.stdout.write(JSON.stringify([...m.buildFoundationData({drafts:true,only:${JSON.stringify(EXAMPLES)},subjectsDir:'/nonexistent'}).files])))`;
  files = new Map(JSON.parse(execFileSync(process.execPath, ['-e', code], { cwd: WEB, encoding: 'utf8', maxBuffer: 1e9 })) as Array<[string, unknown]>);
});
test.setTimeout(90_000);

interface Watch {
  /** 頁面錯誤與未捕捉的例外。 */
  errors: string[];
  /** 問過的 /api 路徑。 */
  api: string[];
}
async function setup(page: Page, features: object = { auth: false, ai: false, ocr: false, aiPaused: false }): Promise<Watch> {
  const watch: Watch = { errors: [], api: [] };
  page.on('pageerror', (e) => watch.errors.push(e.message));
  page.on('request', (r) => {
    const p = new URL(r.url()).pathname;
    if (p.startsWith('/api/')) watch.api.push(p);
  });
  await page.route(/\/(api|auth)\//, (r) => r.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'e2e' } } }));
  await page.route('**/api/features', (r) => r.fulfill({ json: features }));
  await page.route('**/api/me', (r) => r.fulfill({ json: { user: null } }));
  await page.route(/\/data\/foundation\//, (r) => {
    const key = new URL(r.request().url()).pathname.replace('/data/', '');
    if (key.endsWith('.svg')) return r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200" width="300" height="200"><path d="M0 0h300v200H0z" fill="none" stroke="#777"/></svg>' });
    return files.has(key) ? r.fulfill({ json: files.get(key) }) : r.fulfill({ status: 404, json: {} });
  });
  return watch;
}
/** 直接放偏好：選過數學、一天 5 分鐘、問過考試年。 */
const choose = (page: Page) =>
  page.evaluate(() => localStorage.setItem('gsat-foundation:v1:prefs', JSON.stringify({ v: 1, owner: 'guest', data: { subjects: ['math'], minutes: 5, asked_exam: true, picked: [], updated_at: 1 } })));

async function noOverflow(page: Page, what: string): Promise<void> {
  const o = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    return { over: document.documentElement.scrollWidth - vw, who: [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > vw + 1).slice(0, 5).map((e) => `${e.tagName}.${e.className}`) };
  });
  expect(o.over, `${what} 超出 ${o.over}px：${o.who.join('\n')}`).toBeLessThanOrEqual(0);
}
/** 隨便填一個看得懂的答案。 */
async function anyAnswer(page: Page): Promise<void> {
  const main = page.getByRole('main');
  await expect(main.getByTestId('stem')).toBeVisible();
  for (const role of ['radio', 'checkbox'] as const) {
    const first = main.getByRole(role).first();
    if (await first.count()) return first.press('Space');
  }
  const box = main.getByRole('textbox', { name: '你的答案' });
  if (await box.count()) await box.fill('2');
}
const button = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('button', { name });

/** 去看基礎短課，再按「回到…」：回到同一個網址。 */
async function backFrom(page: Page, label: string, url: RegExp | string): Promise<void> {
  await expect(page).toHaveURL(/\/foundation\//);
  await expect(page.getByRole('region', { name: '短課' })).toBeVisible();
  await noOverflow(page, `短課（${label}）`);
  await page.getByRole('main').getByRole('link', { name: label, exact: true }).first().click();
  await expect(page).toHaveURL(url);
}

test('訪客做完今天的複習：載好之後斷網也做得完；重新整理停在同一題；沒有呼叫 AI', async ({ page, context }) => {
  const watch = await setup(page);
  await page.goto('/foundation');
  await expect(page.getByRole('region', { name: '找一個適合開始的地方' })).toBeVisible();
  await choose(page);
  // 舊網址也到同一份清單；/foundation 沒有自己的。
  await page.goto('/foundation/today');
  await expect(page).toHaveURL('/review/today');
  await expect(page.getByText(/^基礎能力 \d 個$/)).toBeVisible();
  await expect(page.getByText(/可以離線/)).toBeVisible();
  await noOverflow(page, '開始之前');
  await button(page, /^開始，約/).click();
  await button(page, '看完了，換我補一步').waitFor();
  await expect(page.getByText('都載好了，可以離線做完')).toBeVisible();
  await context.setOffline(true);
  await button(page, '看完了，換我補一步').click();
  // 補一步的答案在資料檔裡，這一題填對的。
  const faded = (files.get('foundation/s/f.math.linear-eq.json') as { faded: { item: { answer: string } } }).faded.item;
  await page.getByRole('textbox', { name: '你的答案' }).fill(faded.answer);
  await button(page, '對答案').click();
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-ok', 'true');
  await button(page, '下一步').click();
  const done = page.getByRole('heading', { name: '這一輪做完了' });
  // 連錯幾題會先停下來看清楚那一題。
  const pause = page.getByRole('region', { name: /^先停一下/ }).getByRole('button', { name: '接著做' });
  for (let i = 0; i < 25; i++) {
    await expect(done.or(pause).or(page.getByTestId('stem')).first()).toBeVisible();
    if (await done.count()) break;
    if (await pause.count()) await pause.click();
    if (i === 1) {
      // 重新整理要連網（網頁本身沒有離線版）；進度與題目在這台裝置。
      const before = await page.getByTestId('stem').innerText();
      await context.setOffline(false);
      await page.reload();
      await expect(page.getByTestId('stem')).toBeVisible();
      expect(await page.getByTestId('stem').innerText()).toBe(before);
      await expect(page.getByText('都載好了，可以離線做完')).toBeVisible();
      await context.setOffline(true);
    }
    await anyAnswer(page);
    await button(page, '對答案').click();
    await page.getByTestId('feedback').getByRole('button').last().click();
  }
  await expect(done).toBeVisible();
  await noOverflow(page, '收尾');
  await context.setOffline(false);
  expect(watch.api.filter((p) => !/^\/api\/(features|me|health)$/.test(p))).toEqual([]);
  expect(watch.errors).toEqual([]);
});

test('從單元與今天的複習去看短課，回得到原來的地方；按鈕寫出那個地方', async ({ page }) => {
  const watch = await setup(page);
  // 單元對到哪些能力是真的建置結果。
  await page.unroute(/\/data\/foundation\//);
  await page.goto('/review/ma/exp_log');
  await page.locator('#basics > summary').click();
  await page.locator('#basics').getByRole('link').last().click();
  await backFrom(page, '回到〈指數與對數〉', '/review/ma/exp_log#basics');
  await expect(page.locator('#basics')).toHaveAttribute('open', '');
  await expect(page.locator('#basics')).toBeInViewport();
  await page.goto(`/foundation/math/linear-eq?back=${encodeURIComponent('/review/today')}`);
  await backFrom(page, '回到今天的複習', '/review/today');
  expect(watch.errors).toEqual([]);
});

test('側邊欄與手機的入口：基礎短課在，今天的複習只有一份', async ({ page, isMobile }) => {
  const watch = await setup(page);
  if (isMobile) {
    await page.goto('/practice');
    await page.getByRole('main').getByRole('link', { name: /^基礎短課/ }).click();
    await expect(page.getByRole('navigation').getByRole('link', { name: '題型練習' })).toHaveAttribute('aria-current', /page|true/);
  } else {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: '主要導覽' });
    await nav.getByRole('link', { name: '基礎短課' }).click();
    await expect(nav.locator('[aria-current="page"]')).toHaveText(['基礎短課']);
  }
  await expect(page).toHaveURL('/foundation');
  await expect(page.getByRole('main').getByText(/每天做多久|你哪一年考學測/)).toHaveCount(0);
  await noOverflow(page, '基礎能力');
  expect(watch.errors).toEqual([]);
});

test('找起點只用鍵盤做完，最後焦點在結果標題', async ({ page }) => {
  const watch = await setup(page);
  await page.goto('/foundation/check/math');
  await button(page, '開始').press('Enter');
  const start = page.getByRole('link', { name: '開始這一課' });
  for (let i = 0; i < 16; i++) {
    const skip = button(page, '還沒學過');
    const together = page.getByText('先一起做一題');
    await expect(start.or(skip).or(together).first()).toBeVisible();
    if ((await together.count()) || (await start.count())) break;
    await noOverflow(page, `第 ${i + 1} 題`);
    await skip.focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
  }
  // 換到「先一起做一題」時焦點也跟過去。
  expect(await page.evaluate(() => document.activeElement?.tagName)).toMatch(/^H[12]$/);
  if (await page.getByText('先一起做一題').count()) {
    await page.getByRole('textbox', { name: '你的答案' }).fill('99');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('feedback')).toBeVisible();
    await button(page, '看從哪裡開始').press('Enter');
  }
  await expect(start).toBeVisible();
  expect(await page.evaluate(() => document.activeElement?.tagName)).toMatch(/^H[12]$/);
  expect(await page.getByRole('main').innerText()).not.toMatch(/測驗|診斷|精熟/);
  expect(watch.errors).toEqual([]);
});

test('鍵盤：H 看提示、數字鍵選、Enter 對答案與下一題', async ({ page, isMobile }) => {
  test.skip(isMobile, '手機沒有鍵盤快速鍵');
  await setup(page);
  await page.goto('/foundation/en/passive');
  await button(page, '開始練習').click();
  await expect(page.getByTestId('stem')).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('h');
  await expect(page.getByRole('list', { name: '提示' })).toBeVisible();
  if (await page.getByRole('main').getByRole('radio').count()) await page.keyboard.press('1');
  else await page.getByRole('textbox', { name: '你的答案' }).fill('x');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('feedback')).toBeVisible();
  // 說明的標題拿到焦點，讀屏軟體接著念。
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-testid=feedback]') !== null)).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('feedback')).toHaveCount(0);
});

test('從考題來：先試 2 題，回到考題時記得是第幾題', async ({ page }) => {
  const watch = await setup(page);
  await page.goto(`/foundation/fix?skill=f.math.linear-eq&from=${encodeURIComponent('/math/gsat-matha-115#mq-3')}`);
  await button(page, /^先試 2 題/).click();
  await expect(page.getByTestId('stem')).toBeVisible();
  await noOverflow(page, '從錯題來');
  await page.getByRole('link', { name: '回到 115 數學A 第 3 題' }).first().click();
  await expect(page.getByText(/會直接到第 3 題/)).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: '開始作答' }).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const at = document.activeElement?.closest('[id]') as HTMLElement | null;
        const r = at?.getBoundingClientRect();
        return at && r && r.top < innerHeight && r.bottom > 0 ? at.id : '';
      }),
    )
    .toMatch(/3/);
  expect(watch.errors).toEqual([]);
});

test('換你補一步：手機先收成一個按鈕，鍵盤打開後焦點跟過去；桌機直接攤開', async ({ page, isMobile }) => {
  const watch = await setup(page);
  await page.goto('/foundation/math/linear-eq');
  const open = button(page, '看前面幾步，補最後一步');
  const input = page.getByRole('region', { name: '換你補一步' }).getByRole('textbox', { name: '你的答案' });
  await expect(page.getByRole('heading', { name: '換你補一步' })).toBeVisible();
  if (isMobile) {
    await expect(input).toBeHidden();
    await open.press('Enter');
    expect(await page.evaluate(() => document.activeElement?.closest('section')?.querySelector('h2')?.textContent)).toBe('換你補一步');
  }
  await expect(open).toBeHidden();
  await expect(input).toBeVisible();
  await noOverflow(page, '補一步');
  expect(watch.errors).toEqual([]);
});

test('瀏覽器不能儲存：說清楚，照樣能練', async ({ page }) => {
  const watch = await setup(page);
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await page.goto('/foundation/math/linear-eq');
  await button(page, '開始練習').click();
  await anyAnswer(page);
  await button(page, '對答案').click();
  await expect(page.getByTestId('feedback')).toBeVisible();
  await expect(page.getByText('這個瀏覽器現在不能儲存')).toBeVisible();
  expect(watch.errors).toEqual([]);
});

const PAGES = ['/foundation', '/foundation/math', '/foundation/math/linear-eq', '/foundation/his/tw-periods?view=review', '/foundation/zh/locate', '/foundation/phy/motion'];
for (const scheme of ['light', 'dark'] as const)
  test(`每一頁都不左右捲、沒有錯誤：${scheme}`, async ({ page, isMobile }) => {
    const watch = await setup(page);
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/foundation');
    await choose(page);
    for (const width of isMobile ? [320, 390] : [1280]) {
      await page.setViewportSize({ width, height: isMobile ? 667 : 900 });
      for (const url of PAGES) {
        await page.goto(url);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByRole('main').getByText(/載入中…/)).toHaveCount(0);
        await noOverflow(page, `${url}（${width}）`);
        // 只有一個 h1；看得到的按鈕與連結都有名字。
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
        expect(await page.getByRole('main').getByRole('button', { name: /^$/ }).count(), url).toBe(0);
      }
    }
    expect(watch.errors).toEqual([]);
  });

test('真的建置結果：不用預覽就開著；每個有發布的能力都有短課，沒檢查完的不列也不壞', async ({ page, isMobile }) => {
  test.skip(isMobile, '和寬度無關，跑一次就好');
  const watch = await setup(page);
  await page.unroute(/\/data\/foundation\//);
  type Index = { subjects: { subject: string; name: string; groups: { skills: { id: string; name: string }[] }[] }[] };
  const { subjects } = (await (await page.request.get('/data/foundation/index.json')).json()) as Index;
  const ids = subjects.flatMap((s) => s.groups.flatMap((g) => g.skills.map((k) => k.id)));
  expect(ids.length).toBeGreaterThan(0);
  for (const id of ids) expect((await page.request.get(`/data/foundation/s/${id}.json`)).ok(), id).toBe(true);
  // 首頁一定進得來。
  await page.goto('/');
  await page.getByRole('main').getByRole('link', { name: /^從基礎補起/ }).click();
  await expect(page).toHaveURL('/foundation');
  await expect(page.getByRole('region', { name: '找一個適合開始的地方' })).toBeVisible();
  await expect(page.getByText('還在準備')).toHaveCount(0);
  for (const s of subjects) {
    await page.goto(`/foundation/${s.subject}`);
    await expect(page.getByRole('heading', { level: 1 }), s.subject).toContainText(s.name);
    const mine = s.groups.flatMap((g) => g.skills);
    for (const k of mine) await expect(page.locator(`main a[href^="/foundation/${k.id.slice(2).replace('.', '/')}"]`).first(), k.id).toBeAttached();
    await page.goto(`/foundation/${mine[0]!.id.slice(2).replace('.', '/')}`);
    await expect(page.getByRole('region', { name: '短課' }), mine[0]!.id).toBeVisible();
  }
  // 這次沒發布的（內容清單裡有、建置結果沒有）：直接打網址不會是空白頁。
  const root = path.join(WEB, '../../data/foundation');
  const all = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(root, d.name, 'skills.json')))
    .flatMap((d) => (JSON.parse(readFileSync(path.join(root, d.name, 'skills.json'), 'utf8')) as Index['subjects'][number]).groups.flatMap((g) => g.skills.map((k) => k.id)));
  for (const id of [...all.filter((x) => !ids.includes(x)), 'f.geo.no-such-skill']) {
    await page.goto(`/foundation/${id.slice(2).replace('.', '/')}`);
    await expect(page.getByRole('heading', { level: 1 }), id).toBeVisible();
    await expect(page.getByRole('region', { name: '短課' }), id).toHaveCount(0);
    await expect(page.getByRole('main').getByRole('link').first(), id).toBeVisible();
  }
  expect(watch.errors).toEqual([]);
});

test('真的建置結果：英文的 4 個單字用鍵盤一個接一個；320 寬時的長表格寫出可以滑，算式不切掉', async ({ page, isMobile }) => {
  test.skip(isMobile, '自己設寬度，跑一次就好');
  const watch = await setup(page);
  await page.unroute(/\/data\/foundation\//);
  await page.goto('/foundation/check/en');
  await button(page, '開始').press('Enter');
  for (let i = 1; i <= 4; i++) {
    await expect(page.getByText(`第 ${i} 個，共 4 個`)).toBeVisible();
    // 焦點就在這個字上：往後按 Tab 就到選項。
    await expect.poll(() => page.evaluate(() => document.activeElement?.querySelector('[lang="en"]') !== null && document.activeElement?.tagName)).toBe('P');
    await button(page, '不知道').press('Enter');
  }
  await expect(page.getByTestId('stem')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/foundation/chem/ionization');
  await expect(page.getByText('表格比畫面寬，可以左右滑動').first()).toBeVisible();
  await page.goto('/foundation/civ/gdp');
  await expect(page.getByRole('region', { name: '短課' })).toBeVisible();
  const cut = await page.locator('main .math-display').evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1).length);
  expect(await page.getByText('算式比畫面寬，可以左右滑動').count()).toBe(cut);
  await noOverflow(page, 'GDP（320）');
  expect(watch.errors).toEqual([]);
});

const PAPERS = [
  ['gsat-115', 'exams', 'q-', '英文', 'parsed'],
  ['gsat-chinese-115', 'chinese', 'zq-', '國綜', 'parsed-chinese'],
  ['gsat-matha-115', 'math', 'mq-', '數學A', 'parsed-math'],
  ['gsat-mathb-115', 'math', 'mq-', '數學B', 'parsed-math'],
  ['ast-matha-115', 'math', 'mq-', '數學甲', 'parsed-math'],
  ['gsat-social-115', 'social', 'sq-', '社會', 'parsed-social'],
  ['gsat-nat-115', 'science', 'nq-', '自然', 'parsed-science'],
] as const;
for (const [paper, home, anchor, name, dir] of PAPERS)
  test(`考卷答錯（${name}）：看得到可能用到哪個能力，看完短課回到同一題`, async ({ page }) => {
    // 用真的資料：連結檔要和考卷對得上。
    const watch = await setup(page);
    await page.unroute(/\/data\/foundation\//);
    const bridge = (await (await page.request.get('/data/foundation/bridge.json')).json()) as { items: Record<string, string[]> };
    // 有對應能力、答案不是第一個選項的單選題：選第一個一定錯。只讀題號、題型與選擇題答案。
    type Q = { no: number; type?: string; mode?: string; options?: unknown; answer: unknown };
    const { sections } = JSON.parse(readFileSync(path.join(WEB, `../../data/exams/${dir}/${paper}.json`), 'utf8')) as { sections: { type: string; groups: { items?: Q[]; questions?: Q[] }[] }[] };
    const list = sections.flatMap((x) => x.groups.flatMap((g) => g.items?.filter((q) => q.type === 'single') ?? (x.type === 'vocabulary' ? (g.questions ?? []) : [])));
    const no = list.find((q) => typeof q.answer === 'string' && q.answer !== 'A' && q.answer !== '1' && bridge.items[`exam:${paper}#${q.no}`])!.no;
    await page.goto(`/${home}/${paper}#${anchor}${no}`);
    await expect(page.getByText(`會直接到第 ${no} 題`, { exact: false })).toBeVisible();
    const main = page.getByRole('main');
    await main.getByRole('button', { name: '開始作答' }).click();
    const item = page.locator(`[id="${anchor}${no}"]`);
    await expect(item).toBeInViewport();
    const hint = page.getByRole('link', { name: /這一題可能用到/ });
    await item.getByRole('radio').first().press('Space');
    await item.getByRole('button', { name: /看答案/ }).click();
    await expect(hint).toBeVisible();
    await noOverflow(page, paper);
    await hint.click();
    await page.getByRole('region', { name: '用到的基礎' }).getByRole('link').first().click();
    await backFrom(page, `回到 115 ${name} 第 ${no} 題`, `/${home}/${paper}#${anchor}${no}`);
    // 作答還在：不必重新開始，直接看得到那一題與它的答案。
    await expect(item).toBeInViewport();
    await expect(hint).toBeVisible();
    expect(watch.errors).toEqual([]);
  });

test('進度存到帳號：一台做的另一台看得到；一台刪除，另一台下次打開也清掉', async ({ browser, isMobile }) => {
  test.skip(isMobile, '和寬度無關，跑一次就好');
  const db = { epoch: 1, rows: new Map<string, unknown>(), prefs: null as unknown };
  const me = { user: { id: 'u-self', display_name: '小明', role: 'student', status: 'active', age_band: '18plus', ai_status: 'none', ai_tier: 'standard', created_at: 1_790_000_000 }, pending_consents: [], onboarded: true, consent_versions: { privacy: '2026-12-23', terms: '2026-12-23', ai: '2026-12-23' }, login_at: 1_790_000_000 };
  const device = async (): Promise<{ page: Page; ctx: BrowserContext }> => {
    const ctx = await browser.newContext({ locale: 'zh-TW', timezoneId: 'Asia/Taipei' });
    const page = await ctx.newPage();
    await setup(page, { auth: true, ai: false, ocr: false, aiPaused: false, foundationSync: true });
    await page.route('**/api/me', (r) => r.fulfill({ json: me }));
    await page.route('**/api/foundation', async (r) => {
      const m = r.request().method();
      if (m === 'PUT') {
        const b = r.request().postDataJSON() as { epoch: number; rows: Array<{ id: string }>; prefs?: unknown };
        if (b.epoch !== db.epoch) return r.fulfill({ status: 409, json: { error: { code: 'conflict', message: 'x', reason: 'epoch' } } });
        for (const row of b.rows) db.rows.set(row.id, row);
        db.prefs = b.prefs ?? db.prefs;
      }
      if (m === 'DELETE') Object.assign(db, { epoch: db.epoch + 1, rows: new Map(), prefs: null });
      return r.fulfill({ json: { epoch: db.epoch, prefs: db.prefs, rows: [...db.rows.values()] } });
    });
    return { page, ctx };
  };
  const a = await device();
  await a.page.goto('/foundation/math/linear-eq');
  await button(a.page, '開始練習').click();
  await anyAnswer(a.page);
  await button(a.page, '對答案').click();
  await expect(a.page.getByTestId('feedback')).toBeVisible();
  await a.page.goto('/foundation');
  await button(a.page, '把進度存到帳號').click();
  await a.page.getByRole('button', { name: '開始存到帳號' }).click();
  await expect(a.page.getByText('已經存到帳號。')).toBeVisible();
  expect([...db.rows.keys()]).toEqual(['f.math.linear-eq']);

  const b = await device();
  await b.page.goto('/foundation');
  await expect(b.page.getByText('還沒有紀錄。之後做過的會存在這台裝置。')).toBeVisible();
  await button(b.page, '把進度存到帳號').click();
  await b.page.getByRole('button', { name: '開始存到帳號' }).click();
  await expect(b.page.getByText('這台裝置上有 1 個能力的紀錄。')).toBeVisible();
  await button(b.page, '刪除帳號裡的進度').click();
  await b.page.getByRole('button', { name: '刪除', exact: true }).click();
  await expect(button(b.page, '把進度存到帳號')).toBeVisible();
  expect(db.rows.size).toBe(0);

  await a.page.reload();
  await expect(a.page.getByText('這台裝置的進度已經清除')).toBeVisible();
  await expect(a.page.getByText('還沒有紀錄。之後做過的會存在這台裝置。')).toBeVisible();
  expect(db.rows.size).toBe(0);
  await a.ctx.close();
  await b.ctx.close();
});
