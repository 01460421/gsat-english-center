/**
 * 題庫練習在平板與筆電上的排版（真實題庫的資料，不用範例）：
 *   1. 文意選填的每一組：任何一個選項單字都不會從中間斷成兩行（右欄的選項庫、空格下方的面板；1024、1280、390、320）；
 *   2. 平板橫放（1024×768、1180×820）：十題的題號全部看得到，不用捲；放得下時才顯示計時的說明與模式；
 *   3. 單元連結折行時，頓號不會排到下一行的開頭；連結手機至少 44px、桌機 32px 高；
 *   4. 87 學測的文意選填：空格上的題號和題目相同（61–70）。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/data');
const data = (rel: string): unknown => JSON.parse(readFileSync(path.join(DATA, rel), 'utf8'));
const { groups } = data('bank/index.json') as { groups: { uid: string; section_type: string; tier: string; question_count: number }[] };

test.beforeEach(async ({ page }) => {
  await page.route(/\/(api|auth)\//, (route) => route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'e2e' } } }));
  await page.route('**/api/features', (route) => route.fulfill({ json: { auth: false, ai: false, ocr: false, aiPaused: false } }));
});

/** 選項裡跨兩行的英文單字。 */
const brokenWords = (scope: Locator) =>
  scope.evaluateAll((roots) =>
    roots.flatMap((root) => {
      const out: string[] = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        for (const m of (n.textContent ?? '').matchAll(/[A-Za-z’']{2,}/g)) {
          const r = document.createRange();
          r.setStart(n, m.index);
          r.setEnd(n, m.index + m[0].length);
          if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) out.push(m[0]);
        }
      }
      return out;
    }),
  );
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const bankList = (page: Page) => page.getByRole('heading', { level: 4, name: '選項', exact: true }).locator('xpath=..').getByRole('list');

for (const tier of ['basic', 'advanced', 'top']) {
  test(`文意選填的選項單字不跨行：${tier}`, async ({ page }) => {
    test.setTimeout(180_000);
    const list = groups.filter((g) => g.section_type === 'word_bank' && g.tier === tier);
    expect(list.length).toBeGreaterThan(0);
    const bad: string[] = [];
    for (const g of list) {
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.goto(`/practice/word-bank/${tier}?group=${g.uid}`);
      await expect(bankList(page).getByRole('button').first(), g.uid).toBeVisible();
      // 這台機器沒有 Georgia，用的是比較窄的替代字型；加字距讓英文和 Georgia 一樣寬（environment 約 103px），量到的才是學生看到的。
      await page.addStyleTag({ content: '[lang="en"] { letter-spacing: 0.06em }' });
      // 有一個選項標了「已用於第 1 題」時最寬。
      await bankList(page).getByRole('button').first().click();
      await page.getByRole('button', { name: /第 \d+ 題空格，未作答/ }).first().click();
      const panel = page.getByRole('group', { name: /的選項$/ });
      await expect(panel).toBeVisible();
      for (const width of [1024, 1280, 390, 320]) {
        await page.setViewportSize({ width, height: 768 });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        for (const [where, scope] of [['右欄', bankList(page)], ['面板', panel]] as const) {
          const words = await brokenWords(scope);
          if (words.length > 0) bad.push(`${g.uid} ${width} ${where}：${words.join('、')}`);
        }
        if ((await overflow(page)) > 0) bad.push(`${g.uid} ${width} 水平溢出`);
      }
    }
    expect(bad).toEqual([]);
  });
}

test.describe('平板橫放', () => {
  test.use({ hasTouch: true });
  for (const [width, height] of [[1024, 768], [1180, 820], [1280, 900]] as const) {
    test(`十題的題號全部看得到：${width}×${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      for (const url of ['/word-bank', '/practice/word-bank/advanced', '/vocabulary']) {
        await page.goto(url);
        const strip = page.locator('[data-attempt-bar] nav').first();
        await expect(strip.getByRole('button').first(), url).toBeVisible();
        const seen = () =>
          strip.evaluate((nav) => {
            const box = (nav.querySelector('ol') as HTMLElement).getBoundingClientRect();
            const all = [...nav.querySelectorAll('ol button')].map((b) => b.getBoundingClientRect());
            return { total: all.length, visible: all.filter((b) => b.left >= box.left - 3 && b.right <= box.right + 3).length };
          });
        await expect.poll(seen, { message: url }).toEqual({ total: 10, visible: 10 });
        // 工具列仍然是一行：題號、已答、交卷都在同一條線上。
        const rows = await page.locator('[data-attempt-bar] > div').first().evaluate((row) => new Set([...row.children].filter((c) => (c as HTMLElement).offsetWidth > 0).map((c) => Math.round(c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2))).size);
        if (url !== '/vocabulary') expect(rows, url).toBe(1);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      }
    });
  }

  test('視窗變窄再拉寬，計時的說明與模式會回來', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/word-bank');
    const hint = page.getByText('作答後開始計時', { exact: true });
    const mode = page.locator('[data-bar-mode]');
    await expect(hint).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(hint).toBeHidden();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(hint).toBeVisible();
    await expect(mode).toBeVisible();
  });
});

test('單元連結折行：頓號不在行首；手機的連結夠高', async ({ page }) => {
  const { topics } = data('units/by-topic.json') as { topics: Record<string, Record<string, string[]>> };
  const [topic, refs] = Object.entries(topics['so'] ?? {}).sort((a, b) => b[1].length - a[1].length)[0] ?? ['', []];
  expect(refs.length).toBeGreaterThan(1);
  for (const [width, minHeight] of [[1280, 32], [1024, 32], [390, 44], [320, 44]] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/social/units?unit=${topic}`);
    const line = page.getByText('重點與練習：');
    await expect(line.getByRole('link').first()).toBeVisible();
    const found = await line.evaluate((p) => {
      const left = p.getBoundingClientRect().left;
      const starts: number[] = [];
      const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (n.textContent !== '、') continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        starts.push(r.getBoundingClientRect().left - left);
      }
      return { starts, heights: [...p.querySelectorAll('a')].map((a) => a.getBoundingClientRect().height) };
    });
    expect(found.starts.length).toBe((await line.getByRole('link').count()) - 1);
    expect(Math.min(...found.starts), `${width}`).toBeGreaterThan(10);
    expect(Math.min(...found.heights), `${width}`).toBeGreaterThanOrEqual(minHeight);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  }
});

test('87 學測文意選填：空格上的題號和題目相同', async ({ page }) => {
  await page.goto('/exams/gsat-87');
  await page.getByRole('button', { name: '開始作答' }).click();
  const blank = page.getByRole('button', { name: '第 61 題空格，未作答' });
  await expect(blank).toBeVisible();
  await expect(blank).toHaveText(/^61/);
  await expect(page.getByRole('button', { name: '第 70 題空格，未作答' })).toHaveText(/^70/);
});
