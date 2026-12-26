/**
 * 全站 CSS 改版的截圖與量測（設定與用法見 theme.config.ts；設計文件 docs/design/css-overhaul.md §1、§9）。
 *
 * 每個主要路由進頁面就截一張整頁圖，並量：
 *   - overflow：文件比視窗寬（水平捲動）＋超出右緣最多的幾個元素；
 *   - tinyText：可見文字小於 12px／14px 的元素數（含例子）；
 *   - targets：可點的元素（a、button、input、select、summary、[role=button|tab|radio|checkbox]）寬或高小於 24／44px 的個數
 *     （examples 是 < 24 的例子、examples44 是 < 44 的例子）；
 *   - cls：layout-shift 的累計值（載入到截圖之間，不含使用者輸入後 500ms 內的位移）；
 *   - axe：有給 THEME_SHOTS_AXE 時，axe-core 的 WCAG 2.x A／AA 違規數（含例子）。
 * 主題：深色用 localStorage 的 gsat-theme（走手動切換那條路，index.html 的繪製前腳本會在第一次繪製前套用）。
 * 確定性：時間固定、Math.random 固定、關掉動畫（同 ../capture.shots.ts），後端一律用假的（tests/support/backend.ts）。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { ChatMessage, FeaturesResponse } from '@gsat/shared';
import { ADMIN_HEALTH, ADMIN_USAGE, FAKE_CHAT_REPLY, FEATURES_CUSTOM_ON, fakeAssist, fakeBackend, fakeChat, fakeReports, ok } from '../../support/backend';
import { BANK_CP_CODE, BANK_TR_CODE, FIXED_NOW, QUOTA_NOW, SUBMISSIONS, historyRows, meFor, type Who } from '../fixtures';

const OUT = process.env['THEME_SHOTS_OUT'];
if (!OUT) throw new Error('THEME_SHOTS_OUT 沒有設定：請用 tests/visual/theme/theme.config.ts 執行');
const AXE = process.env['THEME_SHOTS_AXE'];
const AXE_SRC = AXE ? readFileSync(AXE, 'utf8') : null;

const FEATURES_ASSISTANT: FeaturesResponse = { ...FEATURES_CUSTOM_ON, assistant: true, assistantPhoto: true };

/** [檔名, 網址, 帳號狀態, 學習助手開關]。帶參數的子頁用建置資料裡真的 id（同 ../capture.shots.ts）。 */
const ROUTES: Array<[string, string, Who, boolean?]> = [
  ['01-home', '/', 'anon'],
  ['01-home-student', '/', 'student'],
  ['02-words', '/words', 'anon'],
  ['02-words-quiz', '/words?tab=quiz', 'anon'],
  ['03-practice', '/practice', 'anon'],
  ['04-reading-section', '/reading', 'anon'],
  ['05-practice-session-cloze', '/practice/cloze/advanced', 'anon'],
  ['05-practice-session-reading', '/practice/reading/basic', 'anon'],
  ['06-exams', '/exams', 'anon'],
  ['07-exam-paper', '/exams/gsat-115', 'anon'],
  ['08-mock', '/mock', 'anon'],
  ['09-mock-paper', '/mock/gsat-115', 'anon'],
  ['10-writing', '/writing', 'student'],
  ['11-writing-essay-list', '/writing/essay', 'anon'],
  ['12-writing-essay-exam', '/writing/essay/gsat-115', 'student'],
  ['13-writing-translation-ai', `/writing/translation/ai/${BANK_TR_CODE}`, 'student'],
  ['14-writing-essay-ai', `/writing/essay/ai/${BANK_CP_CODE}`, 'student'],
  ['15-writing-submission', '/writing/submissions/sub-e1', 'student'],
  ['16-assistant', '/assistant', 'student', true],
  ['17-assistant-new', '/assistant/new?mode=paste', 'student', true],
  ['18-assistant-report', '/assistant/report', 'student', true],
  ['19-account-anon', '/account', 'anon'],
  ['20-account', '/account', 'student'],
  ['21-settings', '/settings', 'student'],
  ['22-admin', '/admin', 'admin'],
  ['23-about', '/about', 'anon'],
  ['24-zh-writing', '/zh-writing', 'student', true],
  ['25-chat', '/chat', 'anon'],
  ['25-chat-student', '/chat', 'student'],
  ['26-chat-thread', '/chat/chat-1', 'student'],
  ['27-chat-pending', '/chat/chat-2', 'student'],
  // 其餘的路由（螢光筆改版起每一頁都截）。
  ['28-words-study', '/words?tab=study', 'anon'],
  ['28-words-mistakes', '/words?tab=mistakes', 'anon'],
  ['28-words-handout', '/words?handout=1', 'anon'],
  ['28-words-detail', '/words?word=abandon%7Cv.%7C4', 'anon'],
  ['29-vocabulary', '/vocabulary', 'anon'],
  ['29-cloze', '/cloze', 'anon'],
  ['29-word-bank', '/word-bank', 'anon'],
  ['29-structure', '/structure', 'anon'],
  ['29-mixed', '/mixed', 'anon'],
  ['30-translation', '/translation', 'student'],
  ['30-composition', '/composition', 'student'],
  ['31-writing-anon', '/writing', 'anon'],
  ['31-writing-translation-list', '/writing/translation', 'anon'],
  ['31-writing-translation-ai-list', '/writing/translation/ai', 'anon'],
  ['31-writing-essay-ai-list', '/writing/essay/ai', 'anon'],
  ['31-writing-translation-exam', '/writing/translation/gsat-115', 'student'],
  ['31-writing-essay-custom', '/writing/essay/custom', 'student'],
  ['31-writing-exemplars', '/writing/essay/exemplars', 'student'],
  ['32-math', '/math', 'anon'],
  ['32-math-units', '/math/units', 'anon'],
  ['32-math-units-practice', '/math/units?unit=trigonometry', 'anon'],
  ['32-math-paper', '/math/gsat-matha-115', 'anon'],
  ['32-math-results-none', '/math/gsat-matha-115/results', 'anon'],
  ['33-chinese', '/chinese', 'anon'],
  ['33-chinese-paper', '/chinese/gsat-chinese-115', 'anon'],
  ['33-chinese-unit', '/chinese/units/poetry_classical', 'anon'],
  ['33-zh-library', '/zh', 'anon'],
  ['33-zh-library-text', '/zh/core/core-chibi?s=s03', 'anon'],
  ['33-zh-library-cards', '/zh/cards', 'anon'],
  ['33-social', '/social', 'anon'],
  ['33-social-paper', '/social/gsat-social-115', 'anon'],
  ['34-science', '/science', 'anon'],
  ['34-science-paper', '/science/gsat-nat-115', 'anon'],
  ['34-science-unit', '/science/units/science/phy_newton', 'anon'],
  ['34-science-chemistry', '/science?subject=chemistry', 'anon'],
  ['34-science-ast-paper', '/science/ast-chem-114', 'anon'],
  ['34-assistant-mistakes', '/assistant/mistakes', 'student', true],
  ['34-assistant-papers', '/assistant/papers?weakpaper=preview', 'student', true],
  ['35-welcome', '/account/welcome', 'student'],
  ['35-ai-apply', '/ai/apply', 'student'],
  ['35-ai-apply-anon', '/ai/apply', 'anon'],
  ['36-privacy', '/privacy', 'anon'],
  ['36-terms', '/terms', 'anon'],
  ['37-not-found', '/no-such-page', 'anon'],
  ['37-mock-report-none', '/mock/report/nope', 'anon'],
];

function determinism() {
  Math.random = () => 0.5;
  // layout-shift 從頁面一開始就記（buffered 也拿得到，但先掛好比較保險）。
  const w = window as unknown as { __cls: number; __clsSources: string[] };
  w.__cls = 0;
  w.__clsSources = [];
  try {
    new PerformanceObserver((list) => {
      type Shift = PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: Array<{ node?: Node | null }> };
      for (const e of list.getEntries() as Shift[]) {
        if (e.hadRecentInput) continue;
        w.__cls += e.value;
        const node = e.sources?.[0]?.node;
        if (node instanceof Element && w.__clsSources.length < 8) {
          const cls = typeof node.className === 'string' ? node.className.split(/\s+/).slice(0, 5).join('.') : '';
          w.__clsSources.push(`${e.value.toFixed(3)} @${Math.round(e.startTime)}ms ${node.tagName.toLowerCase()}.${cls}`);
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch {
    // 不支援就是 0。
  }
}

const STABLE_CSS =
  '*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;transition-duration:0s!important;transition-delay:0s!important;caret-color:transparent!important}';

async function settle(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await expect(page.getByText(/^載入中…$/)).toHaveCount(0, { timeout: 15_000 }).catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  });
  await page.mouse.move(0, 0);
}

/** 在頁面裡量版面（字級、點擊目標、水平溢出）。 */
function measure() {
  const vw = document.documentElement.clientWidth;
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0;
  };
  const describe = (el: Element) => {
    const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
    const cls = typeof el.className === 'string' ? el.className.split(/\s+/).slice(0, 6).join('.') : '';
    return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}${text ? ` "${text}"` : ''}`;
  };
  // 字級：有直接文字子節點的可見元素。
  const sizes: Record<string, number> = {};
  const tiny12: string[] = [];
  const tiny14: string[] = [];
  let tiny12Count = 0;
  let tiny14Count = 0;
  for (const el of Array.from(document.querySelectorAll('body *'))) {
    const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? '').trim() !== '');
    if (!hasText || !visible(el)) continue;
    if (el.closest('.sr-only, svg')) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    sizes[String(fs)] = (sizes[String(fs)] ?? 0) + 1;
    if (fs < 12) {
      tiny12Count += 1;
      if (tiny12.length < 8) tiny12.push(`${fs}px ${describe(el)}`);
    } else if (fs < 14) {
      tiny14Count += 1;
      if (tiny14.length < 8) tiny14.push(`${fs}px ${describe(el)}`);
    }
  }
  // 點擊目標。
  const sel = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=radio], [role=checkbox], [role=link]';
  let lt24 = 0;
  let lt44 = 0;
  let total = 0;
  const small: string[] = [];
  const small44: string[] = [];
  for (const raw of Array.from(document.querySelectorAll(sel))) {
    // 包在 label 裡的 input（含視覺隱藏的 sr-only）由外層的 label 當點擊目標；跳到主要內容的連結只在聚焦時出現，不算。
    const el = raw.tagName === 'INPUT' && raw.closest('label') ? raw.closest('label') : raw.classList.contains('sr-only') ? null : raw;
    if (!el || el.closest('.sr-only') || !visible(el)) continue;
    // 文字段落裡的行內連結不算（WCAG 2.5.8 的例外）。
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p, li')) continue;
    total += 1;
    const r = el.getBoundingClientRect();
    const m = Math.min(r.width, r.height);
    if (m < 44) {
      lt44 += 1;
      if (small44.length < 10) small44.push(`${Math.round(r.width)}×${Math.round(r.height)} ${describe(el)}`);
    }
    if (m < 24) {
      lt24 += 1;
      if (small.length < 8) small.push(`${Math.round(r.width)}×${Math.round(r.height)} ${describe(el)}`);
    }
  }
  // 水平溢出：超出視窗右緣的元素（只列最外層的幾個）。
  const over: string[] = [];
  for (const el of Array.from(document.querySelectorAll('body *'))) {
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 && r.width > 0 && visible(el)) {
      const parent = el.parentElement?.getBoundingClientRect();
      if (parent && parent.right > vw + 1) continue;
      if (over.length < 6) over.push(`${Math.round(r.right - vw)}px ${describe(el)}`);
    }
  }
  return {
    clientWidth: vw,
    scrollWidth: document.documentElement.scrollWidth,
    docHeight: document.documentElement.scrollHeight,
    overflowX: document.documentElement.scrollWidth > vw,
    overflowing: over,
    fontSizes: sizes,
    tiny12: { count: tiny12Count, examples: tiny12 },
    tiny12to14: { count: tiny14Count, examples: tiny14 },
    targets: { total, lt24, lt44, examples: small, examples44: small44 },
    cls: (window as unknown as { __cls?: number }).__cls ?? 0,
    clsSources: (window as unknown as { __clsSources?: string[] }).__clsSources ?? [],
    dataTheme: document.documentElement.dataset['theme'] ?? 'system',
  };
}

test.describe.configure({ mode: 'parallel' });

for (const [name, url, who, assistant] of ROUTES) {
  test(name, async ({ page }, testInfo) => {
    const theme = (testInfo.project.metadata as { theme: 'light' | 'dark' }).theme;
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.clock.setFixedTime(FIXED_NOW);
    await page.addInitScript(determinism);
    await page.addInitScript((t) => {
      try {
        if (t === 'dark') localStorage.setItem('gsat-theme', 'dark');
      } catch {
        // 無痕模式
      }
    }, theme);
    const chat = url.startsWith('/chat');
    const backend = await fakeBackend(page, {
      features: assistant ? FEATURES_ASSISTANT : chat ? { ...FEATURES_CUSTOM_ON, chat: true } : FEATURES_CUSTOM_ON,
      me: meFor(who),
      quota: QUOTA_NOW,
    });
    if (who === 'student' || who === 'admin') {
      backend.on('GET /api/submissions', (call) => ok({ submissions: historyRows(call.query.get('kind')), next_cursor: null }));
      for (const [id, d] of Object.entries(SUBMISSIONS)) backend.on(`GET /api/submissions/${id}`, () => ok(d));
    }
    if (who === 'admin') {
      backend.on('GET /api/admin/health', () => ok(ADMIN_HEALTH));
      backend.on('GET /api/admin/users', () => ok({ users: [], next_cursor: null, approval: { cap: 49, approved: 12 } }));
      backend.on('GET /api/admin/usage', (call) => ok({ from: call.query.get('from'), to: call.query.get('to'), ...ADMIN_USAGE }));
    }
    if (assistant) {
      fakeAssist(backend);
      fakeReports(backend);
    }
    if (chat) {
      const threads = fakeChat(backend).threads;
      const updated_at = Math.floor(FIXED_NOW.getTime() / 1000);
      const first: ChatMessage = { id: 'm1', seq: 1, text: '關係代名詞 that 和 which 怎麼選？', mode: 'guide', status: 'done', reply: FAKE_CHAT_REPLY, failure: null, created_at: updated_at };
      const thread = { id: 'chat-1', title: '關係代名詞 that 和 which 怎麼選', subject: 'english' as const, rounds: 1, updated_at, pending: null, messages: [first] };
      threads.push(thread);
      if (url === '/chat/chat-2') {
        // 一直停在等待中（假後端平常第二次讀就完成）。
        const waiting = { ...thread, id: 'chat-2', pending: 'm2', messages: [first, { ...first, id: 'm2', seq: 2, text: '那 what 呢？', status: 'running' as const, reply: null }] };
        threads.push(waiting);
        backend.on('GET /api/chat/threads/chat-2', () => ok(waiting));
      }
    }
    await page.goto(url);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
    await settle(page);
    const metrics = await page.evaluate(measure);
    let axe: { incomplete: number; violations: number; nodes: number; examples: string[] } | null = null;
    if (AXE_SRC) {
      await page.addScriptTag({ content: AXE_SRC });
      axe = await page.evaluate(async () => {
        const w = window as unknown as {
          axe: { run: (ctx: Document, opts: object) => Promise<{ incomplete: Array<{ nodes: unknown[] }>; violations: Array<{ id: string; nodes: Array<{ target: string[]; any: Array<{ message: string }> }> }> }> };
        };
        const res = await w.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } });
        const nodes = res.violations.flatMap((v) => v.nodes.map((n) => ({ ...n, id: v.id })));
        return {
          incomplete: res.incomplete.flatMap((v) => v.nodes).length,
          violations: res.violations.length,
          nodes: nodes.length,
          examples: nodes.slice(0, 10).map((n) => `${n.id}: ${n.target.join(' ')} — ${n.any[0]?.message ?? ''}`),
        };
      });
    }
    await page.addStyleTag({ content: STABLE_CSS });
    const dir = path.join(OUT as string, testInfo.project.name);
    mkdirSync(dir, { recursive: true });
    // 桌機不用 fullPage（Chromium 截圖時會暫時縮小視窗，(min-width: 64rem) 失效、頁面換成手機的樹；見 ../capture.shots.ts），
    // 改成把視窗拉高到整頁高度再截；側邊欄固定成原本的視窗高。
    const vp = page.viewportSize();
    const tall = vp !== null && vp.width >= 1024;
    if (tall) {
      await page.addStyleTag({ content: `aside[data-sidebar]{bottom:auto!important;height:${vp.height}px!important}` });
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width: vp.width, height: Math.min(Math.max(vp.height, h), 16_000) });
      await settle(page);
    }
    await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: !tall, animations: 'disabled', caret: 'hide' });
    const metaDir = path.join(OUT as string, '_meta', testInfo.project.name);
    mkdirSync(metaDir, { recursive: true });
    writeFileSync(path.join(metaDir, `${name}.json`), JSON.stringify({ name, url, who, theme, ...metrics, axe, errors }, null, 2));
  });
}
