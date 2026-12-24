/**
 * 桌機版面的量測（docs/design/desktop-polish.md §9）：每一條路由在 1280、1366、1440、1536、1920、2560 寬都要符合同一組規則。
 *
 *   1. 內容在側邊欄右邊的空間裡置中：左右留白相差不超過 2px；寬度是三種之一（reading、standard、wide）。
 *   2. 畫出來的東西（標題、清單、表格、框線、輸入框）碰得到內容的左緣，也撐到右緣附近，不是只佔左半邊；頁尾的線和內容同寬。
 *   3. 作答工具列、篩選列裡的東西和內容對齊；底色鋪滿 main。
 *   4. 沒有水平溢出、沒有超出內容區、沒有兩段字疊在一起。
 *   5. 同一組的頁（歷屆試題五個分頁、題型練習、寫作）左右緣完全相同，標題的上緣也相同。
 *   6. 側邊欄「歷屆試題」的順序和頁面上的分頁相同；題號列放得下幾題就放幾題，沒有空著不用。
 *
 * 量的程式在 tests/support/layout.ts。一條路由只載入一次，換視窗寬度重量。
 */
import { expect, test, type Page } from '@playwright/test';
import { CONTENT_MAX_PX, desktopWidthMode } from '../src/lib/desktopLayout';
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
    const max = CONTENT_MAX_PX[desktopWidthMode(new URL(page.url()).pathname)];
    const expected = Math.min(max, m.space.right - m.space.left - 2 * Math.min(left, 40));
    if (Math.abs(m.content.right - m.content.left - expected) > MARGIN_TOLERANCE) problems.push(`${at}：內容寬 ${round(m.content.right - m.content.left)}，應該是 ${round(expected)}`);
    if (Math.abs(m.footer.left - m.content.left) > 1 || Math.abs(m.footer.right - m.content.right) > 1) problems.push(`${at}：頁尾 ${round(m.footer.left)}–${round(m.footer.right)} 和內容 ${round(m.content.left)}–${round(m.content.right)} 不同寬`);
    if (m.ink.left - m.content.left > 4) problems.push(`${at}：左邊空了 ${round(m.ink.left - m.content.left)}px`);
    if (!short && m.content.right - m.ink.right > RIGHT_GAP_MAX) problems.push(`${at}：右邊空了 ${round(m.content.right - m.ink.right)}px`);
    for (const bar of m.bars) {
      if (bar.left < m.content.left - 12 || bar.left > m.content.left + 4 || bar.right > m.content.right + 2) problems.push(`${at}：黏在頂端的列 ${round(bar.left)}–${round(bar.right)} 和內容 ${round(m.content.left)}–${round(m.content.right)} 沒對齊`);
    }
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
  ['anon', ['/exams', '/exams?year=115', '/math', '/social', '/science', '/mock']],
  ['anon', ['/exams/gsat-115', '/mock/gsat-115', '/math/gsat-matha-113', '/social/gsat-social-113', '/science/gsat-nat-115', '/math/units', '/social/units', '/exams/no-such-exam']],
  ['anon', ['/writing', '/translation', '/composition', '/zh-writing', '/writing/translation', '/writing/essay', '/writing/translation/ai', '/writing/essay/ai', '/writing/essay/gsat-115', '/writing/translation/gsat-115']],
  ['anon', ['/settings', '/about', '/privacy', '/terms', '/chat', '/account', '/assistant', '/ai/apply', '/no-such-page']],
  ['student', ['/', '/writing', '/zh-writing', '/writing/essay/gsat-115', '/writing/translation/gsat-115', `/writing/essay/ai/${BANK_CP_CODE}`, `/writing/translation/ai/${BANK_TR_CODE}`, '/writing/essay/custom', '/writing/essay/exemplars']],
  ['student', ['/writing/submissions/sub-t1', '/writing/submissions/sub-e1', '/writing/submissions/sub-c1', '/writing/submissions/sub-q1', '/chat', '/settings', '/account', '/ai/apply']],
  ['student', ['/assistant', '/assistant/mistakes', '/assistant/new', '/assistant/new?mode=paste', '/assistant/papers', '/assistant/report']],
  ['admin', ['/admin', '/writing/essay/exemplars']],
];

/** 只有一兩句話和一個按鈕的頁：右邊本來就沒有東西，只檢查置中、頁尾與左緣。 */
const SHORT = new Set(['/exams/no-such-exam', '/no-such-page', '/account', '/chat']);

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
      problems.push(...(await problemsAt(page, url, who === 'anon' && SHORT.has(url))));
    }
    expect(problems).toEqual([]);
  });
}

/** 作答中：開始作答後量一次，捲下去再量一次；交卷後的成績也量。 */
const SESSIONS: readonly (readonly [url: string, start: string | null])[] = [
  ['/exams/gsat-115', '開始作答'],
  ['/mock/gsat-115', '不預估，直接開始'],
  ['/math/gsat-matha-113', '開始作答'],
  ['/social/gsat-social-113', '開始作答'],
  ['/science/gsat-nat-115', '開始作答'],
  ['/practice/reading/basic', null],
  ['/practice/vocabulary/basic', null],
];

for (const [url, start] of SESSIONS) {
  test(`作答中與交卷後：工具列和題目對齊、題號列不留空位（${url}）`, async ({ page }) => {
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
        const nav = ol.closest('nav')!.getBoundingClientRect();
        return { total: items.length, shown: shown.length, cut: items.filter((r) => r.right > box.left + 1 && r.left < box.right - 1).length - shown.length, spare: Math.round(nav.right - Math.max(...shown.map((r) => r.right))) };
      });
      // 看得到的都是完整的圓圈；放不下全部時，剩下的位置放不下再一題（箭頭另佔 24px）。
      if (strip.cut > 0) problems.push(`${url} @${width}：題號列切到 ${strip.cut} 題`);
      if (strip.shown < strip.total && strip.spare > 40 + 28) problems.push(`${url} @${width}：題號列只露出 ${strip.shown}／${strip.total}，右邊還空 ${strip.spare}px`);
    }
    await page.setViewportSize({ width: 1536, height: 900 });
    const radio = page.locator('main').getByRole('radio').first();
    await chooseOption(radio);
    // 捲到後面：題號列跟著捲到目前這一題。
    await page.mouse.move(900, 500);
    await page.mouse.wheel(0, 4000);
    await page.waitForTimeout(400);
    const seen = await bar.locator('nav ol').first().evaluate((ol) => {
      const current = ol.querySelector('[aria-current]');
      if (!current) return true;
      const [a, b] = [ol.getBoundingClientRect(), current.getBoundingClientRect()];
      return b.left >= a.left - 1 && b.right <= a.right + 1;
    });
    if (!seen) problems.push(`${url}：題號列沒有捲到目前這一題`);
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

const GROUPS: readonly (readonly [name: string, urls: readonly string[]])[] = [
  ['歷屆試題', ['/exams', '/math', '/social', '/science', '/mock']],
  ['題型練習', ['/practice', '/vocabulary', '/cloze', '/word-bank', '/structure', '/reading', '/mixed']],
  ['寫作', ['/writing', '/translation', '/composition', '/zh-writing']],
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

test('歷屆試題：側邊欄的順序和頁面上的分頁相同（英文、數學、社會、自然、模擬考）', async ({ page }) => {
  await backendFor(page, 'anon');
  await open(page, '/exams');
  const order = ['/exams', '/math', '/social', '/science', '/mock'];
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
