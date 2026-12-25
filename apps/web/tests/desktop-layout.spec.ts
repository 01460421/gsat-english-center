/**
 * 桌機版面的量測（docs/design/desktop-polish.md §9）：每一條路由在 1280、1366、1440、1536、1920、2560 寬都要符合同一組規則。
 *
 *   1. 內容在側邊欄右邊的空間裡置中：左右留白相差不超過 2px；寬度是三種之一（reading、standard、wide）。
 *   2. 畫出來的東西（標題、清單、表格、框線、輸入框）碰得到內容的左緣，也撐到右緣附近，不是只佔左半邊；頁尾的線和內容同寬。
 *   3. 作答工具列、篩選列裡的東西和內容對齊；底色鋪滿 main。
 *   4. 沒有水平溢出、沒有超出內容區、沒有兩段字疊在一起。
 *   5. 同一組的頁（歷屆試題五個分頁、題型練習、寫作、英文作文的三個來源）左右緣完全相同，標題的上緣也相同。
 *      標題的上緣全站只有兩個位置：上面有返回連結的 56px、沒有的 32px（工作區的列是 24px）。
 *   6. 側邊欄「歷屆試題」的順序和頁面上的分頁相同；題號全部看得到，不用橫向捲動；整組題號只佔一站 Tab。
 *
 * 捲軸照 Windows 的樣子畫出來（不帶 --hide-scrollbars）：scrollbar-gutter 保留的 15px 才不會把溢出蓋掉。
 *
 * 量的程式在 tests/support/layout.ts。一條路由只載入一次，換視窗寬度重量。
 */
import { expect, test, type Page } from '@playwright/test';
import { CONTENT_MAX_PX, type WidthMode } from '../src/lib/desktopLayout';
import { chooseOption } from './support/options';
import { measureLayout } from './support/layout';
import {
  ADMIN_HEALTH,
  ADMIN_USAGE,
  adminUserRow,
  fakeAssist,
  fakeBackend,
  fakeChat,
  fakeExemplars,
  fakeReports,
  FEATURES_ZH_EXEMPLAR_ON,
  ok,
  signedInMe,
} from './support/backend';
import { BANK_CP_CODE, BANK_TR_CODE, SUBMISSIONS } from './visual/fixtures';

const WIDTHS = [1280, 1366, 1440, 1536, 1920, 2560] as const;
const MARGIN_TOLERANCE = 2;
/** 右緣：文字換行參差、選項的留白都會少一點；少超過這麼多就是只佔左邊。 */
const RIGHT_GAP_MAX = 48;
/** 標題上緣的位置。 */
const TITLE_TOPS = [32, 56] as const;
/** 首頁的大字上面有一行「下一步」；聊天紀錄的標題在對話欄的頂端列裡。這兩個不是頁首的標題。 */
const HERO = /^\/$|^\/chat\/./;

test.use({ launchOptions: [async ({ launchOptions }, use) => use({ ...launchOptions, ignoreDefaultArgs: ['--hide-scrollbars'] }), { scope: 'worker' }] });

type Who = 'anon' | 'student' | 'admin';

async function backendFor(page: Page, who: Who) {
  const features = { ...FEATURES_ZH_EXEMPLAR_ON, assistantPhoto: true, customEssay: true, essayExemplars: true, chat: true };
  const me = who === 'anon' ? { user: null } : who === 'admin' ? signedInMe({ role: 'admin', ai_status: 'approved' }) : signedInMe({ ai_status: 'approved' });
  const backend = await fakeBackend(page, { features, me });
  fakeAssist(backend);
  fakeReports(backend);
  fakeExemplars(backend);
  fakeChat(backend);
  if (who !== 'anon') for (const [id, d] of Object.entries(SUBMISSIONS)) backend.on(`GET /api/submissions/${id}`, () => ok(d));
  if (who === 'admin') {
    backend.on('GET /api/admin/health', () => ok(ADMIN_HEALTH));
    backend.on('GET /api/admin/users', () => ok({ users: [adminUserRow('u-101', '學生甲', {}), adminUserRow('u-102', '學生乙', { age_band: 'under18' })], next_cursor: null, approval: { cap: 49, approved: 12 } }));
    backend.on('GET /api/admin/usage', (call) => ok({ from: call.query.get('from'), to: call.query.get('to'), ...ADMIN_USAGE }));
  }
}

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

const round = (n: number) => Math.round(n * 10) / 10;

/** 在六種寬度量目前的頁，回傳不符合規則的地方。 */
async function problemsAt(page: Page, name: string, short = false): Promise<string[]> {
  const problems: string[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const m = await measureLayout(page);
    const at = `${name} @${width}`;
    const left = m.content.left - m.space.left;
    const right = m.space.right - m.content.right;
    if (Math.abs(left - right) > MARGIN_TOLERANCE) problems.push(`${at}：左右留白 ${round(left)}／${round(right)}`);
    // 寬度模式以頁面自己標的為準：開始畫面和作答中可以不同（lib/contentWidth.ts）；對照表由 desktopLayout.test.ts 守門。
    const mode = await page.locator('[data-page-content]').getAttribute('data-width-mode');
    const max = CONTENT_MAX_PX[mode as WidthMode];
    const expected = Math.min(max, m.space.right - m.space.left - 2 * Math.min(left, 40));
    if (Math.abs(m.content.right - m.content.left - expected) > MARGIN_TOLERANCE) problems.push(`${at}：內容寬 ${round(m.content.right - m.content.left)}，應該是 ${round(expected)}`);
    if (Math.abs(m.footer.left - m.content.left) > 1 || Math.abs(m.footer.right - m.content.right) > 1) problems.push(`${at}：頁尾 ${round(m.footer.left)}–${round(m.footer.right)} 和內容 ${round(m.content.left)}–${round(m.content.right)} 不同寬`);
    if (m.ink.left - m.content.left > 4) problems.push(`${at}：左邊空了 ${round(m.ink.left - m.content.left)}px`);
    if (!short && m.content.right - m.ink.right > RIGHT_GAP_MAX) problems.push(`${at}：右邊空了 ${round(m.content.right - m.ink.right)}px`);
    for (const bar of m.bars) {
      if (bar.left < m.content.left - 12 || bar.left > m.content.left + 4 || bar.right > m.content.right + 2) problems.push(`${at}：黏在頂端的列 ${round(bar.left)}–${round(bar.right)} 和內容 ${round(m.content.left)}–${round(m.content.right)} 沒對齊`);
    }
    if (m.titleTop !== null && !HERO.test(new URL(page.url()).pathname) && !TITLE_TOPS.some((t) => Math.abs(m.titleTop! - t) <= 1)) problems.push(`${at}：標題上緣在 ${round(m.titleTop)}`);
    if (m.overflow > 0) problems.push(`${at}：水平溢出 ${m.overflow}px`);
    if (m.outside.length > 0) problems.push(`${at}：超出內容區 ${m.outside.join('｜')}`);
    if (m.overlaps.length > 0) problems.push(`${at}：文字重疊 ${m.overlaps.join('｜')}`);
    if (m.longest.rem > 50) problems.push(`${at}：一行 ${m.longest.rem} 字寬「${m.longest.text}」`);
  }
  return problems;
}

const WORD = encodeURIComponent('abandon|v.|4');
const ROUTES: readonly (readonly [who: Who, urls: readonly string[]])[] = [
  ['anon', ['/', '/words', '/words?tab=study', '/words?tab=quiz', '/words?tab=mistakes', `/words?word=${WORD}`, '/words?handout=1']],
  ['anon', ['/practice', '/vocabulary', '/cloze', '/word-bank', '/structure', '/reading', '/mixed', '/practice/reading/basic', '/practice/vocabulary/basic', '/practice/word-bank/advanced']],
  ['anon', ['/exams', '/exams?year=115', '/math', '/chinese', '/social', '/science', '/mock']],
  ['anon', ['/exams/gsat-115', '/mock/gsat-115', '/math/gsat-matha-113', '/social/gsat-social-113', '/science/gsat-nat-115', '/math/units', '/social/units', '/math/units?unit=real_numbers', '/science/units/science/phy_newton', '/chinese/gsat-chinese-115', '/exams/no-such-exam']],
  // 單元複習：清單、單元頁、考前重點、練習、今天的複習與還沒開放的頁。
  ['anon', ['/review', '/review?s=ch', '/review/ma/exp_log', '/review/zh/classical_core', '/review/ma/exp_log/practice', '/review/ma/exp_log/practice?tier=basic&test=1', '/review/last', '/review/today', '/review/plan', '/review/ma/exp_log/lesson', '/foundation']],
  ['anon', ['/writing', '/translation', '/composition', '/zh-writing', '/writing/translation', '/writing/essay', '/writing/translation/ai', '/writing/essay/ai', '/writing/essay/gsat-115', '/writing/translation/gsat-115']],
  ['anon', ['/settings', '/about', '/privacy', '/terms', '/chat', '/account', '/assistant', '/ai/apply', '/no-such-page']],
  ['student', ['/', '/writing', '/zh-writing', '/writing/essay/gsat-115', '/writing/translation/gsat-115', `/writing/essay/ai/${BANK_CP_CODE}`, `/writing/translation/ai/${BANK_TR_CODE}`, '/writing/essay/custom', '/writing/essay/exemplars', '/zh-writing/nope', '/writing/essay/exemplars/nope']],
  ['student', ['/writing/submissions/sub-t1', '/writing/submissions/sub-e1', '/writing/submissions/sub-c1', '/writing/submissions/sub-q1', '/chat', '/settings', '/account', '/ai/apply']],
  ['student', ['/assistant', '/assistant/mistakes', '/assistant/new', '/assistant/new?mode=paste', '/assistant/papers', '/assistant/report']],
  ['admin', ['/admin', '/writing/essay/exemplars']],
];

/** 只有一兩句話和一個按鈕的頁（文意選填的右欄是短單字）：右邊本來就沒有東西，只檢查置中、頁尾與左緣。 */
const SHORT = new Set(['/review/today', '/review/plan', '/review/ma/exp_log/lesson', '/review/ma/exp_log/practice', '/foundation', '/assistant/mistakes', '/practice/word-bank/advanced', '/zh-writing/nope', '/writing/essay/exemplars/nope', '/account/welcome', '/exams/no-such-exam', '/no-such-page', '/account', '/chat']);

test.beforeEach(({ page: _page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-ui', '測試自己指定視窗');
  test.setTimeout(240_000);
});

for (const [who, urls] of ROUTES) {
  test(`置中、同寬、不溢出（${who}）：${urls[0]} 等 ${urls.length} 頁`, async ({ page }) => {
    await backendFor(page, who);
    const problems: string[] = [];
    for (const url of urls) {
      await open(page, url);
      // 單元頁：收合的重點、必背、例題也要量。
      if (/^\/review\/\w+\/\w+$/.test(url)) await page.locator('main details').evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)));
      problems.push(...(await problemsAt(page, url, SHORT.has(url) && !(url === '/chat' && who !== 'anon'))));
    }
    expect(problems).toEqual([]);
  });
}

/** 要先有資料的頁：從頁面呼叫假後端建立，再打開。 */
test('置中、同寬、不溢出：案例、範文、國寫範文、學習報告版本、聊天紀錄、成績單、歡迎頁', async ({ page }) => {
  await backendFor(page, 'student');
  await open(page, '/about');
  const zhCase = await page.evaluate(async () => {
    const post = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json() as Promise<{ case_id?: string }>);
    await post('/api/assist/cases', { source: { source: 'bank', ref: 'ai.vo.basic.demo', labels: ['1'], answers: { '1': 'A' } }, doubt_kinds: [], doubt: null });
    await post('/api/assist/cases/case-1/analyze', {});
    const zh = await post('/api/assist/zh-exemplars', { source: 'past', prompt_id: 'zh-111-1' });
    await post('/api/exemplars', { source: 'site', group_id: 'gsat-115.s8g1@1' });
    await post('/api/chat/threads', { text: '關係代名詞 that 和 which 怎麼選', subject: 'english' });
    await post('/api/assist/reports', { target: 'top', weekly: '2-4' });
    const now = new Date();
    const startedAt = new Date(now.getTime() - 90 * 60_000).toISOString();
    const at = now.toISOString();
    localStorage.setItem('gsat-mock:v1:attempt:e2e-layout', JSON.stringify({
      v: 1, id: 'e2e-layout', paperId: 'gsat-115', strict: false, predictedScore: null, startedAt, deadlineAt: at, durationSec: 6000, status: 'submitted', submittedAt: at, submitReason: 'manual',
      activeSectionId: 's1', sectionTimeSec: {}, awaySec: 0, marked: [], selfScores: {}, selfDetail: {}, scaleYear: 115,
      attempt: { v: 1, examId: 'gsat-115', mode: 'exam', answers: { '1': 'B' }, revealed: [], timeLimitSec: 6000, elapsedSec: 5400, startedAt, updatedAt: at, submittedAt: at, submitReason: 'manual', result: { earned: 1, autoMax: 66 } },
    }));
    return zh.case_id;
  });
  const problems: string[] = [];
  const set = '00000000-0000-4000-8000-000000000001';
  // 名稱是頁面做好之後才有的字，避免量到載入中。
  const pages: readonly (readonly [url: string, ready: string | RegExp])[] = [
    ['/assistant/case/case-1', '解析'],
    [`/zh-writing/${zhCase}`, /範文/],
    [`/writing/essay/exemplars/${set}`, /範文/],
    ['/assistant/report/1', /學習報告/],
    ['/chat/chat-1', /that 和 which/],
    ['/mock/report/e2e-layout', /成績單/],
    ['/social/units?unit=his.Ba', /第 1 題|題/],
  ];
  for (const [url, ready] of pages) {
    await open(page, url);
    await expect(page.locator('main').getByText(ready).filter({ visible: true }).first()).toBeVisible();
    await expect(page.locator('main').getByText(/^找不到|^讀不到/)).toHaveCount(0);
    problems.push(...(await problemsAt(page, url)));
  }
  expect(problems).toEqual([]);
});

test('學習助手：從題目來問的頁（/assistant/ask）與歡迎頁也置中、不溢出', async ({ page }) => {
  await backendFor(page, 'student');
  await open(page, '/practice/vocabulary/basic');
  await page.locator('[data-attempt-bar]').getByRole('button', { name: '交卷', exact: true }).click();
  await page.getByRole('button', { name: '確定交卷' }).click();
  await page.getByRole('link', { name: '問學習助手' }).or(page.getByRole('button', { name: '問學習助手' })).first().click();
  await expect(page).toHaveURL(/\/assistant\/ask/);
  await expect(page.locator('main h1').first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  const problems = await problemsAt(page, '/assistant/ask');
  await open(page, '/account/welcome');
  problems.push(...(await problemsAt(page, '/account/welcome', true)));
  expect(problems).toEqual([]);
});

/** 沒選到的面板不佔高度，選到的那一個填滿整格（components/desktop/PaneTabs.tsx）。 */
test('案例頁：解析與追問各自填滿右邊那一格', async ({ page }) => {
  await backendFor(page, 'student');
  await open(page, '/about');
  await page.evaluate(async () => {
    const post = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    await post('/api/assist/cases', { source: { source: 'bank', ref: 'ai.vo.basic.demo', labels: ['1'], answers: { '1': 'A' } }, doubt_kinds: [], doubt: null });
    await post('/api/assist/cases/case-1/analyze', {});
  });
  await open(page, '/assistant/case/case-1');
  const tabs = page.locator('main').getByRole('tab');
  await expect(tabs.first()).toBeVisible();
  const count = await tabs.count();
  expect(count).toBeGreaterThan(1);
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (let i = 0; i < count; i += 1) {
      await tabs.nth(i).click();
      const box = await tabs.nth(i).evaluate((tab) => {
        const panels = Array.from(tab.closest('[role="tablist"]')!.ownerDocument.querySelectorAll<HTMLElement>('main [role="tabpanel"]'));
        const active = document.getElementById(tab.getAttribute('aria-controls')!)!;
        const pane = active.parentElement!.getBoundingClientRect();
        const a = active.getBoundingClientRect();
        const list = tab.closest('[role="tablist"]')!.getBoundingClientRect();
        return { gapTop: Math.round(a.top - list.bottom), gapBottom: Math.round(pane.bottom - a.bottom), others: panels.filter((p) => p !== active).map((p) => Math.round(p.getBoundingClientRect().height)) };
      });
      expect(box.others.every((h) => h === 0), `@${width} 沒選到的面板高度 ${box.others.join('、')}`).toBe(true);
      expect(box.gapTop, `@${width} 分頁和面板之間`).toBeLessThanOrEqual(24);
      expect(box.gapBottom, `@${width} 面板下面`).toBeLessThanOrEqual(4);
    }
  }
});

/** 作答中：開始作答後量一次，捲下去再量一次；交卷後的成績也量。 */
const SESSIONS: readonly (readonly [url: string, start: string | null])[] = [
  ['/exams/gsat-115', '開始作答'],
  ['/mock/gsat-115', '不預估，直接開始'],
  ['/math/gsat-matha-113', '開始作答'],
  ['/social/gsat-social-113', '開始作答'],
  ['/science/gsat-nat-115', '開始作答'],
  ['/chinese/gsat-chinese-115', '開始作答'],
  ['/practice/reading/basic', null],
  ['/practice/vocabulary/basic', null],
];

for (const [url, start] of SESSIONS) {
  test(`作答中與交卷後：工具列和題目對齊、題號全部看得到（${url}）`, async ({ page }) => {
    await backendFor(page, 'anon');
    await open(page, url);
    if (start) await page.getByRole('button', { name: start }).click();
    const bar = page.locator('[data-attempt-bar]');
    await expect(bar).toBeVisible();
    const problems = await problemsAt(page, `${url} 作答中`);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await measureLayout(page);
      const strip = await bar.locator('nav ol').first().evaluate((ol) => {
        const box = ol.getBoundingClientRect();
        const items = Array.from(ol.children).map((li) => li.getBoundingClientRect());
        const shown = items.filter((r) => r.left >= box.left - 1 && r.right <= box.right + 1);
        const tabStops = Array.from(ol.querySelectorAll<HTMLElement>('button')).filter((b) => b.tabIndex >= 0).length;
        return { total: items.length, shown: shown.length, tabStops };
      });
      if (strip.shown < strip.total) problems.push(`${url} @${width}：題號列只露出 ${strip.shown}／${strip.total}`);
      if (strip.tabStops !== 1) problems.push(`${url} @${width}：題號列佔 ${strip.tabStops} 站 Tab`);
    }
    await page.setViewportSize({ width: 1536, height: 900 });
    const radio = page.locator('main').getByRole('radio').first();
    await chooseOption(radio);
    // 捲到後面：目前這一題仍看得到。
    await page.mouse.move(900, 500);
    await page.mouse.wheel(0, 4000);
    await page.waitForTimeout(400);
    const seen = await bar.locator('nav ol').first().evaluate((ol) => {
      const current = ol.querySelector('[aria-current]');
      if (!current) return true;
      const [a, b] = [ol.getBoundingClientRect(), current.getBoundingClientRect()];
      return b.left >= a.left - 1 && b.right <= a.right + 1;
    });
    if (!seen) problems.push(`${url}：題號列看不到目前這一題`);
    await bar.getByRole('button', { name: '交卷', exact: true }).click();
    await page.getByRole('button', { name: '確定交卷' }).click();
    await expect(page.getByRole('button', { name: '交卷', exact: true })).toHaveCount(0);
    await expect(page.locator('main h1').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    // 有的科目交卷後換到成績頁（另外下載的程式）：等內容真的畫出來再量。
    await expect.poll(async () => Number.isFinite((await measureLayout(page)).content.left)).toBe(true);
    problems.push(...(await problemsAt(page, `${url} 交卷後`)));
    expect(problems).toEqual([]);
  });
}

/** 清單、每一段的分隔線、收合的標題：左右緣都要和內容相同，不可以線鋪滿、列只到一半。 */
async function edgeProblems(page: Page, name: string): Promise<string[]> {
  const problems: string[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const { content } = await measureLayout(page);
    const off = await page.locator('[data-page-content]').evaluate((box, c) => {
      const seen = Array.from(box.querySelectorAll<HTMLElement>('ul.divide-y, ol.divide-y, section, details, .border-t')).filter((el) => el.checkVisibility() && !el.closest('footer, dialog, fieldset, li, [class*="bg-surface-2"]'));
      return seen.flatMap((el) => {
        const r = el.getBoundingClientRect();
        return Math.abs(r.left - c.left) > 1 || Math.abs(r.right - c.right) > 1 ? [`<${el.tagName.toLowerCase()} class="${el.className.slice(0, 50)}"> ${Math.round(r.left)}–${Math.round(r.right)}`] : [];
      });
    }, content);
    problems.push(...off.map((o) => `${name} @${width}：${o}，內容是 ${round(content.left)}–${round(content.right)}`));
  }
  return problems;
}

/** 基礎能力與今天的複習。開始畫面、清單與結果是 standard，做題與短課是 reading。 */
test('基礎能力每一頁：標題、清單、分隔線與頁尾同一組左右緣；只有做題與短課換寬度', async ({ page }) => {
  await backendFor(page, 'anon');
  const problems: string[] = [];
  const check = async (name: string, mode: WidthMode, short = false) => {
    await page.waitForLoadState('networkidle');
    await expect(page.locator('[data-page-content]'), name).toHaveAttribute('data-width-mode', mode);
    problems.push(...(await problemsAt(page, name, short)), ...(await edgeProblems(page, name)));
    await page.setViewportSize({ width: 1536, height: 900 });
  };
  const at = async (url: string, name: string, mode: WidthMode, short = false) => {
    await open(page, url);
    await expect(page.locator('main').getByText(/^載入中|^讀取/).filter({ visible: true })).toHaveCount(0);
    await check(name, mode, short);
  };
  await at('/foundation', '第一次來', 'standard');
  await page.locator('main summary').first().click();
  await check('第一次來，全部能力打開', 'standard');
  for (const s of ['math', 'en', 'common']) await at(`/foundation/${s}`, `一科 ${s}`, 'standard');
  for (const s of ['math/linear-eq', 'chem/ionization', 'civ/gdp']) await at(`/foundation/${s}`, `短課 ${s}`, 'reading');
  await at('/foundation/math/linear-eq?view=review', '短課的複習', 'reading');
  await at('/foundation/fix?skill=f.math.linear-eq&from=%2Fmath%2Fgsat-matha-115', '先確認基礎', 'standard');
  await page.getByRole('button', { name: /^先試 2 題/ }).click();
  await expect(page.getByTestId('stem')).toBeVisible();
  await check('先確認基礎，做題中', 'reading', true);
  await at('/foundation/check/math', '找起點', 'standard', true);
  await page.getByRole('button', { name: '開始', exact: true }).click();
  await expect(page.getByTestId('stem')).toBeVisible();
  await check('找起點，做題中', 'reading', true);
  for (let i = 0; i < 3; i += 1) {
    await expect(page.locator('main').getByText(`第 ${i + 1} 題`, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '還沒學過' }).click();
  }
  await page.getByRole('button', { name: '先看目前的結果' }).click();
  await expect(page.getByRole('heading', { name: /的結果$/ })).toBeVisible();
  await check('找起點的結果', 'standard', true);
  await at('/foundation', '選過科目', 'standard');
  await at('/foundation/math', '一科，有進度', 'standard');
  await at('/review/today', '今天的複習', 'standard');
  await page.getByRole('button', { name: /^開始，約/ }).click();
  await expect(page.locator('[data-page-content]')).toHaveAttribute('data-width-mode', 'reading');
  await check('今天的複習，做題中', 'reading', true);
  expect(problems).toEqual([]);
});

const GROUPS: readonly (readonly [name: string, urls: readonly string[]])[] = [
  ['歷屆試題', ['/exams', '/math', '/chinese', '/social', '/science', '/mock']],
  ['題型練習', ['/practice', '/vocabulary', '/cloze', '/word-bank', '/structure', '/reading', '/mixed']],
  ['英文作文的三個來源', ['/writing/essay', '/writing/essay/ai', '/writing/essay/custom']],
  ['中譯英的兩個來源', ['/writing/translation', '/writing/translation/ai']],
  ['寫作', ['/writing', '/translation', '/composition', '/zh-writing']],
  ['學習：考前重點與今天的複習的開始畫面', ['/review/last', '/review/today']],
];

for (const [name, urls] of GROUPS) {
  test(`${name}：換頁時左右緣與標題都不動`, async ({ page }) => {
    await backendFor(page, 'student');
    const seen = new Map<number, Map<string, string>>(WIDTHS.map((w) => [w, new Map()]));
    for (const url of urls) {
      await open(page, url);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        const m = await measureLayout(page);
        const h1 = await page.locator('main h1').first().evaluate((el) => ({ left: Math.round(el.getBoundingClientRect().left), top: Math.round(el.getBoundingClientRect().top) }));
        seen.get(width)!.set(url, JSON.stringify({ left: round(m.content.left), right: round(m.content.right), h1 }));
      }
    }
    for (const [width, byUrl] of seen) {
      expect(new Set(byUrl.values()).size, `${name} @${width}：${JSON.stringify([...byUrl], null, 1)}`).toBe(1);
    }
  });
}

test('歷屆試題：側邊欄的順序和頁面上的分頁相同（英文、數學、國文、社會、自然、模擬考）', async ({ page }) => {
  await backendFor(page, 'anon');
  await open(page, '/exams');
  const order = ['/exams', '/math', '/chinese', '/social', '/science', '/mock'];
  const hrefs = (scope: string) => page.locator(scope).evaluateAll((as, want) => as.map((a) => a.getAttribute('href') ?? '').filter((h) => want.includes(h)), order);
  expect(await hrefs('aside[data-sidebar] a')).toEqual(order);
  expect(await hrefs('main nav a')).toEqual(order);
});

test('收合側邊欄：內容仍在右邊的空間置中', async ({ page }) => {
  await backendFor(page, 'student');
  const problems: string[] = [];
  await open(page, '/');
  await page.locator('aside[data-sidebar]').getByRole('button', { name: '收合側邊欄' }).click();
  await expect(page.locator('aside[data-sidebar]')).toHaveAttribute('data-sidebar', 'collapsed');
  for (const url of ['/', '/exams', '/practice', '/reading', '/writing', '/social/gsat-social-113', '/settings']) {
    await open(page, url);
    problems.push(...(await problemsAt(page, `${url}（收合）`)));
  }
  expect(problems).toEqual([]);
});

test('題號列：視窗變窄再拉寬，18 題都放得下時不留箭頭；鍵盤方向鍵在題號裡移動', async ({ page }) => {
  await backendFor(page, 'anon');
  await open(page, '/math/gsat-matha-113');
  await page.getByRole('button', { name: '開始作答' }).click();
  const nav = page.locator('[data-attempt-bar] nav').first();
  for (const width of [1440, 1024, 1440]) {
    // 視窗矮：題號維持一排，放不下時才有箭頭。
    await page.setViewportSize({ width, height: 560 });
    await measureLayout(page);
  }
  await expect(nav.locator(':scope > button:visible')).toHaveCount(0);
  await nav.getByRole('button').first().focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(nav.getByRole('button', { name: /^第 3 題/ })).toBeFocused();
  await page.keyboard.press('End');
  await expect(nav.getByRole('button').last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(nav.locator('button:focus')).toHaveCount(0);
});
