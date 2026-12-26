/**
 * 網站剛更新的瞬間打開或換頁，/assets/ 檔要不到（404）：不會整頁空白，自動重新載入最多一次，
 * 沒有網路或考卷在計時就不自動（規則在 index.html 的行內腳本與 src/lib/recover.ts）。
 *
 * Playwright 的 page.route 會關掉瀏覽器快取，測不到「404 被快取住」，所以在建置產物前面放一個小伺服器：
 * 內容向 baseURL 要，標頭照 vercel.json，missing 裡的檔回 404。
 */
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';

const { headers } = JSON.parse(readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
const cacheOf = (source: string) => headers.find((h) => h.source === source)?.headers.find((h) => h.key === 'Cache-Control')?.value ?? '';
const ASSET_CACHE = cacheOf('/assets/(.*)');

let server: Server;
let origin = '';
/** 要不到的檔（路徑要符合的樣式）。 */
let missing: RegExp | null = null;
let asked: string[] = [];

test.beforeEach(async ({ baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop' && testInfo.project.name !== 'mobile');
  missing = null;
  asked = [];
  server = createServer((req, res) => {
    const url = req.url ?? '/';
    const asset = url.startsWith('/assets/');
    asked.push(url);
    if (/^\/(api|auth)\//.test(url)) {
      res.writeHead(url.startsWith('/api/features') ? 200 : 404, { 'Content-Type': 'application/json' }).end(JSON.stringify({ auth: false, ai: false, ocr: false, aiPaused: false }));
      return;
    }
    if (asset && missing?.test(url)) {
      res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': ASSET_CACHE }).end('not found');
      return;
    }
    void fetch(new URL(url, baseURL)).then(async (r) => {
      const type = r.headers.get('content-type') ?? 'application/octet-stream';
      res.writeHead(r.status, { 'Content-Type': type, 'Cache-Control': asset ? ASSET_CACHE : 'public, max-age=0, must-revalidate' }).end(Buffer.from(await r.arrayBuffer()));
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.afterEach(async () => {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
});

/** 打開過幾次這一頁：重新載入前另外用 fetch 要的那一次不算。 */
function countLoads(page: Page): () => number {
  let n = 0;
  page.on('request', (r) => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) n += 1;
  });
  return () => n;
}
/** 等到不會再自己重新載入（重新載入前最多等 8 秒，這裡的伺服器都是馬上回）。 */
const settle = (page: Page) => page.waitForTimeout(1500);
const failed = (page: Page) => page.getByRole('heading', { name: '網站沒有載入成功' });
const ENTRY = /^\/assets\/index-[^/]+\.js$/;

for (const [name, file] of [
  ['入口腳本', ENTRY],
  ['入口腳本匯入的檔', /^\/assets\/react-[^/]+\.js$/],
] as const) {
  test(`${name} 404：看得到中文說明，只自動重新載入一次；檔案回來後按重新整理就好`, async ({ page }) => {
    const loads = countLoads(page);
    missing = file;
    await page.goto(`${origin}/words`);
    await expect(failed(page)).toBeVisible();
    await expect.poll(loads).toBe(2);
    await settle(page);
    await expect(failed(page)).toBeVisible();
    expect(loads()).toBe(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // 404 已經在瀏覽器的快取裡，還是要拿得到新的。
    missing = null;
    await page.getByRole('button', { name: '重新整理' }).click();
    await expect(page.getByRole('navigation').first()).toBeVisible();
    await expect(failed(page)).toHaveCount(0);
  });
}

test('更新完成得快：自動重新載入一次就好了，學生不必做任何事', async ({ page }) => {
  const loads = countLoads(page);
  missing = ENTRY;
  // 第一次要到 404，之後就有了。
  page.on('response', (r) => {
    if (r.status() === 404 && ENTRY.test(new URL(r.url()).pathname)) missing = null;
  });
  await page.goto(`${origin}/words`);
  await expect(page.getByRole('navigation').first()).toBeVisible();
  expect(loads()).toBe(2);
});

test('沒有網路：說明狀況，不自動重新載入，按了也不會離開這一頁', async ({ page }) => {
  const loads = countLoads(page);
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false }));
  missing = ENTRY;
  await page.goto(`${origin}/words`);
  await expect(page.getByRole('heading', { name: '現在沒有網路' })).toBeVisible();
  await page.getByRole('button', { name: '再試一次' }).click();
  await expect(page.getByRole('status')).toHaveText('還是沒有網路。');
  await settle(page);
  expect(loads()).toBe(1);
});

test('瀏覽器說有網路、其實連不到網站：不自動重新載入（會變成瀏覽器的錯誤頁）', async ({ page }) => {
  const loads = countLoads(page);
  missing = ENTRY;
  await page.addInitScript(() => {
    window.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
  });
  await page.goto(`${origin}/words`);
  await expect(failed(page)).toBeVisible();
  await settle(page);
  expect(loads()).toBe(1);
});

const exam = (examId: string) => ({ v: 1, examId, mode: 'exam', answers: { '1': 'A' }, revealed: [], timeLimitSec: 6000, elapsedSec: 60, startedAt: '2026-12-25T00:00:00.000Z', updatedAt: '2026-12-25T00:01:00.000Z', submittedAt: null, submitReason: null, result: null });
const mock = (deadline: number) => ({
  'gsat-mock:v1:active:gsat-114': 'm1',
  'gsat-mock:v1:attempt:m1': JSON.stringify({ v: 1, id: 'm1', paperId: 'gsat-114', status: 'in_progress', deadlineAt: new Date(deadline).toISOString() }),
});
const HOUR = 3_600_000;
for (const [name, path, store, reloads] of [
  ['這一頁的考卷在計時', '/exams/gsat-115', { 'gsat-exam-attempt:v1:gsat-115': JSON.stringify(exam('gsat-115')) }, 0],
  ['這一頁的數學考卷在計時', '/math/gsat-matha-115', { 'gsat-math-attempt:v1:gsat-matha-115': JSON.stringify(exam('gsat-matha-115')) }, 0],
  ['模擬考還在倒數', '/words', mock(Date.now() + HOUR), 0],
  ['模擬考已經過了時間', '/words', mock(Date.now() - HOUR), 1],
  ['計時的是別份考卷（離開那一頁就暫停）', '/exams/gsat-114', { 'gsat-exam-attempt:v1:gsat-115': JSON.stringify(exam('gsat-115')) }, 1],
] as const) {
  test(`${name}：自動重新載入 ${reloads} 次`, async ({ page }) => {
    await page.addInitScript((items) => {
      for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);
    }, store);
    const loads = countLoads(page);
    missing = ENTRY;
    await page.goto(origin + path);
    await expect(failed(page)).toBeVisible();
    await settle(page);
    await expect(failed(page)).toBeVisible();
    expect(loads()).toBe(1 + reloads);
    if (reloads === 0) await expect(page.getByText(/你有計時中的考卷，所以沒有自動重新整理/)).toBeVisible();
  });
}

test('開著的舊分頁換到檔案已經不在的頁：自動重新載入一次，還是不行就請學生按', async ({ page }) => {
  await page.goto(`${origin}/`);
  await expect(page.getByTestId('primary-step')).toBeVisible();
  const loads = countLoads(page);
  missing = /^\/assets\/PolicyPage-[^/]+\.js$/;
  await page.locator('footer a[href="/privacy"]:visible').first().click();
  await expect(page.getByRole('heading', { name: '這個頁面載入失敗' })).toBeVisible();
  await expect.poll(loads).toBe(1);
  await settle(page);
  await expect(page.getByRole('heading', { name: '這個頁面載入失敗' })).toBeVisible();
  expect(loads()).toBe(1);
  missing = null;
  await page.getByRole('button', { name: '重新整理' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /隱私權/ })).toBeVisible();
});
