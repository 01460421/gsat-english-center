/**
 * 煙霧測試：每個路由在桌機與手機各開一次（專案設定見 playwright.config.ts），檢查：
 *   1. 沒有 console error 與未捕捉的例外（pageerror）；
 *   2. 頁面標題（<title> 與 <h1>）存在且正確；
 *   3. 沒有水平捲動（手機最常見的版面問題：長字串、固定寬度的表格把頁面撐寬）；手機專案另外在 320px 再檢查一次。
 *      題型頁（/cloze 等）內嵌題庫練習、中譯英與作文頁內嵌題目列表，這裡用的是建置產生的真實資料，等它們出現後才檢查。
 * 標準沿用 Sekai Center 的 tests/smoke.mjs（docs/research/05-sekai-center-patterns.md §2.9）。
 *
 * 後端一律用 page.route 假造：煙霧測試不能依賴 wrangler 或線上 API，
 * 否則後端一出問題前端的 CI 就跟著紅（05 文件 §3.5 第 7 點）。
 */
import { expect, test, type Page } from '@playwright/test';
import { APP_NAME, EXAM_TABS, PAGES, documentTitle, getPage, isDevPage, type PagePath } from '../src/modules';
import { chooseOption } from './support/options';
import { closeTierNav, openTierNav } from './support/tiers';

const HEALTH = { ok: true, service: 'gsat-english-api', version: '0.0.0-smoke', time: '2026-10-07T00:00:00.000Z' };

async function mockBackend(page: Page, health: 'ok' | 'down' = 'ok') {
  // 先註冊的規則優先度較低：其他 /api、/auth 一律回統一格式的 404，最後才覆寫 /api/health。
  await page.route(/\/(api|auth)\//, (route) =>
    route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'smoke test' } } }),
  );
  // 功能開關：登入與 AI 都關閉（SessionProvider 載入時會讀；回 404 的話瀏覽器會印 console error）。
  await page.route('**/api/features', (route) =>
    route.fulfill({ json: { auth: false, ai: false, ocr: false, aiPaused: false } }),
  );
  await page.route('**/api/health', (route) =>
    health === 'ok'
      ? route.fulfill({ json: HEALTH })
      : route.fulfill({ status: 503, json: { error: { code: 'internal_error', message: 'down' } } }),
  );
}

/** 收集 console error 與未捕捉的例外；在 goto 之前呼叫，才不會漏掉載入期間的錯誤。 */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

/** 頁面寬度是否超出視窗；超出時列出肇事元素，失敗訊息直接告訴你要修哪裡。 */
async function horizontalOverflow(page: Page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const viewport = root.clientWidth;
    const offenders: string[] = [];
    if (root.scrollWidth > viewport) {
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
        const rect = el.getBoundingClientRect();
        if (rect.right > viewport + 1) {
          const cls = Array.from(el.classList).slice(0, 4).join('.');
          offenders.push(`<${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}> right=${Math.round(rect.right)}`);
          if (offenders.length >= 8) break;
        }
      }
    }
    return { scrollWidth: root.scrollWidth, viewport, offenders };
  });
}

async function expectNoHorizontalOverflow(page: Page) {
  const { scrollWidth, viewport, offenders } = await horizontalOverflow(page);
  expect(scrollWidth, `頁面寬 ${scrollWidth}px 超出視窗 ${viewport}px：\n${offenders.join('\n')}`).toBeLessThanOrEqual(viewport);
}

/** 頁首下面直接是題庫練習的六個題型頁（features/practice/SectionPractice.tsx）。 */
const PRACTICE_SECTION_PATHS: readonly string[] = ['/vocabulary', '/cloze', '/word-bank', '/structure', '/reading', '/mixed'];
/** 頁首下面直接是題目列表的寫作題型頁 → 作答頁的網址開頭。 */
const WRITING_LIST_PATHS: Readonly<Record<string, string>> = { '/translation': '/writing/translation/', '/composition': '/writing/essay/' };

/** 頁面的 h1：首頁是「現在先做的事」（全新的瀏覽器是每日學習；features/home/nextSteps.ts），其他頁就是頁名。 */
function pageHeading(page: Page, path: PagePath) {
  return page.getByRole('heading', { level: 1, name: path === '/' ? '先學 幾個新單字' : getPage(path).title });
}

test.describe('每個路由', () => {
  for (const meta of PAGES) {
    test(`${meta.title}（${meta.path}）`, async ({ page }, testInfo) => {
      const errors = collectErrors(page);
      await mockBackend(page);
      await page.goto(meta.path);

      const h1 = pageHeading(page, meta.path);
      await expect(h1).toBeVisible();
      await expect(page).toHaveTitle(documentTitle(meta));
      // 「開發中」標記與說明橫幅只出現在還沒完成的模組；完成的模組（status: 'ready'）標題旁不能再掛著。
      const titleRow = h1.locator('..');
      if (isDevPage(meta)) {
        await expect(titleRow.getByText('開發中', { exact: true })).toBeVisible();
        await expect(page.getByText('這個模組還在開發中')).toBeVisible();
      } else {
        await expect(titleRow.getByText('開發中', { exact: true })).toHaveCount(0);
        await expect(page.getByText('這個模組還在開發中')).toHaveCount(0);
      }

      // 版面：桌機看得到側邊欄、手機看得到底部導覽的 5 項（另一個用 CSS 隱藏，不在無障礙樹裡）。
      const nav = page.getByRole('navigation', { name: '主要導覽' });
      await expect(nav).toHaveCount(1);
      if (testInfo.project.name === 'mobile') {
        await expect(nav.getByRole('link')).toHaveCount(5);
        await expect(nav.getByRole('link', { name: '題型練習' })).toBeVisible();
      } else {
        // 展開時是可展開的組別按鈕，圖示欄（1024 寬的作答頁）時是連結。
        await expect(nav.getByRole('button', { name: '題型練習' }).or(nav.getByRole('link', { name: '題型練習' }))).toBeVisible();
        await expect(nav.getByRole('button', { name: '選單' })).toBeVisible();
      }

      if (PRACTICE_SECTION_PATHS.includes(meta.path)) {
        // 練習程式與題庫按需載入：難度切換出現、網址寫回選定的難度（題庫還沒有題組時也一樣，作答區顯示出題中）。
        await openTierNav(page, meta.title);
        await closeTierNav(page);
        await expect(page).toHaveURL(/\?tier=(basic|advanced|top)$/);
        await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      }
      const attemptPrefix = WRITING_LIST_PATHS[meta.path];
      if (attemptPrefix) await expect(page.locator(`main a[href^="${attemptPrefix}"]`).first()).toBeVisible();

      await page.waitForLoadState('networkidle');
      // 連得上後端時首頁不提後端。
      if (meta.path === '/') await expect(page.getByText('後端')).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
      if (testInfo.project.name === 'mobile') {
        // 再縮到 320px：WCAG 1.4.10（重排）的基準寬度，等同 1280px 螢幕放大 400%，也涵蓋小尺寸 Android 手機。
        await page.setViewportSize({ width: 320, height: 667 });
        await expectNoHorizontalOverflow(page);
      }
      expect(errors).toEqual([]);
    });
  }

  test('未知路徑顯示找不到頁面', async ({ page }) => {
    const errors = collectErrors(page);
    await mockBackend(page);
    await page.goto('/no-such-page');
    await expect(page.getByRole('heading', { level: 1, name: '找不到這個頁面' })).toBeVisible();
    await expect(page).toHaveTitle(`找不到這個頁面｜${APP_NAME}`);
    expect(errors).toEqual([]);
  });
});

test('後端未連線時首頁優雅降級', async ({ page }) => {
  // 這個測試刻意讓 /api/health 回 503，瀏覽器會為失敗的請求印一行 console error，所以不檢查 console。
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await mockBackend(page, 'down');
  await page.goto('/');
  await expect(page.getByText('後端未連線')).toBeVisible();
  await expect(page.getByRole('button', { name: '重新檢查' })).toBeVisible();
  await expect(pageHeading(page, '/')).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('選擇的主題在重新整理後仍然生效（index.html 的繪製前腳本）', async ({ page }) => {
  await mockBackend(page);
  await page.goto('/settings');
  await chooseOption(page.getByRole('radio', { name: /^深色/ }));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('radio', { name: /^深色/ })).toBeChecked();
  // 手機網址列顏色也要跟著選定的主題，而不是系統主題（瀏覽器預設是淺色，這裡選了深色）。
  for (const meta of await page.locator('meta[name="theme-color"]').all()) {
    await expect(meta).toHaveAttribute('content', '#121315');
  }
  await chooseOption(page.getByRole('radio', { name: /^跟隨系統/ }));
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.*/);
});

test('手機導覽：底部 5 項都能點、目前那一項最深；歷屆試題的分頁與右上角的選單到得了其他頁', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', '底部導覽與頂端列的選單只在手機版面出現');
  const errors = collectErrors(page);
  await mockBackend(page);
  await page.goto('/settings');

  const nav = page.getByRole('navigation', { name: '主要導覽' });
  const items = nav.locator('li > a, li > button');
  await expect(items).toHaveText(['首頁', '聊天', '單字', '題型練習', '歷屆試題']);
  for (const [path, label] of [
    ['/', '首頁'],
    ['/chat', '聊天'],
    ['/words', '單字'],
    ['/practice', '題型練習'],
    ['/exams', '歷屆試題'],
  ] as const) {
    await nav.getByRole('link', { name: label, exact: true }).click();
    await expect(pageHeading(page, path)).toBeVisible();
    await expect(nav.getByRole('link', { name: label, exact: true })).toHaveAttribute('aria-current', 'page');
  }

  // 標籤 12px、每一項至少 56 高；頂端列的選單鈕至少 44 見方。
  for (const item of await items.all()) {
    expect(await item.evaluate((el) => getComputedStyle(el).fontSize)).toBe('12px');
    expect((await item.boundingBox())?.height).toBeGreaterThanOrEqual(56);
  }
  const menuButton = page.getByRole('button', { name: '選單' });
  const menuBox = await menuButton.boundingBox();
  expect(Math.min(menuBox?.width ?? 0, menuBox?.height ?? 0)).toBeGreaterThanOrEqual(44);

  // 歷屆試題的四頁互相切換；底部導覽一直亮「歷屆試題」，其他項同一個顏色。
  for (const tab of EXAM_TABS) {
    await page.getByRole('navigation', { name: '歷屆試題的科目' }).getByRole('link', { name: tab.label, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: getPage(tab.path).title })).toBeVisible();
    const colors = await items.evaluateAll((els) => els.map((el) => getComputedStyle(el).color));
    expect(new Set(colors.slice(0, 4)).size).toBe(1);
    expect(colors[4]).not.toBe(colors[0]);
  }

  // 選單：每一項至少 44 高，最後的「關於」點得到，換頁後收起來。
  await menuButton.click();
  const list = page.getByRole('list', { name: '選單' });
  for (const el of await list.locator('li > a, li > button').all()) expect((await el.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await expect(list.getByRole('button', { name: /^切換為/ })).toBeVisible();
  await list.getByRole('link', { name: '關於' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '關於' })).toBeVisible();
  await expect(list).toBeHidden();
  expect(errors).toEqual([]);
});

test('手機的對話頁沒有底部導覽，左上角回到對話列表', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', '只在手機版面');
  await mockBackend(page);
  await page.goto('/chat/no-such-thread');
  await expect(page.getByRole('link', { name: '回到學習聊天' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: '主要導覽' })).toHaveCount(0);
  await page.getByRole('link', { name: '回到學習聊天' }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByRole('navigation', { name: '主要導覽' })).toBeVisible();
});
