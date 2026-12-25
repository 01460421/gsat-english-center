/**
 * 首頁、導覽、聊天接到單元複習（docs/design/one-study.md §4、§7.2 的 16、17、19，學生路徑 12 與 18）。
 */
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, expectNoHorizontalOverflow, FEATURES_CHAT_ON, fakeBackend } from './support/backend';

const DAY = 24 * 3600_000;
const NOW = new Date('2026-12-24T04:00:00Z');
const card = (due: number) => ({ due, stability: 3, difficulty: 5, elapsed_days: 3, scheduled_days: 3, learning_steps: 0, reps: 2, lapses: 0, state: 2, last_review: due - 3 * DAY, added_at: due - 10 * DAY, updated_at: due - 3 * DAY });
/** 三筆單元到期、兩個單字到期。words 為 false 時單字今天已經做完。 */
async function seed(page: Page, words = true) {
  const now = NOW.getTime();
  const units = ['ma/exp_log', 'ma/trig', 'ma/circle'].map((key) => ({ kind: 'unit', key, at: now - DAY, data: { stage: 0, due: '2026-12-24', seen: [] } }));
  const srs = {
    schema: 'gsat-vocab-srs', version: 1, settings: { daily_new: 10, levels: [3, 4, 5] },
    cards: { 'apple|n.|3': card(words ? now - DAY : now + 3 * DAY), 'bridge|n.|3': card(words ? now - DAY : now + 3 * DAY) },
    today: { day: '2026-12-24', new_count: 0, review_count: words ? 0 : 2 }, streak: { current: 1, longest: 1, last_day: '2026-12-23' }, updated_at: now,
  };
  await page.clock.setSystemTime(NOW);
  await page.addInitScript(([a, b]) => {
    localStorage.setItem('gsat-tutor:v1', a!);
    localStorage.setItem('gsat-vocab-srs', b!);
  }, [JSON.stringify(units), JSON.stringify(srs)]);
}

for (const words of [true, false]) {
  test(`同一天看首頁、單元清單、基礎能力、今天的複習、單字：說法一致（單字${words ? '到期' : '做完了'}）`, async ({ page }) => {
    const errors = collectErrors(page);
    await fakeBackend(page, { me: { user: null } });
    await seed(page, words);
    await page.goto('/');
    const main = page.getByRole('main');
    const step = main.getByRole('link').filter({ hasText: '今天的複習' }).or(main.getByTestId('primary-step').getByRole('link', { name: '開始複習' }));
    await expect(main).toContainText('今天的複習');
    expect(await step.count()).toBeGreaterThan(0);
    // 單元複習那一列一直都在，不重複第二個「今天的複習」。
    await expect(main.getByRole('link', { name: /^單元複習/ })).toHaveAttribute('href', '/review');
    expect(await main.locator('a[href="/review/today"]').count()).toBe(1);
    if (words) await expect(main).toContainText('2 個');

    await page.goto('/review');
    await expect(main.getByRole('link', { name: /今天的複習/ })).toContainText('有以前錯的題，或該確認的單元');
    await page.goto('/foundation');
    await expect(main.getByRole('link', { name: '今天的複習' })).toHaveAttribute('href', '/review/today');

    await page.goto('/review/today');
    await expect(page.getByTestId('today-line')).toHaveText(words ? /^單元 \d+ 題、單字 2 個$/ : /^單元 \d+ 題$/);
    await expect(main.getByText('單字複習完了')).toHaveCount(words ? 0 : 1);
    await expect(main.getByRole('link', { name: '複習單字 2 個' })).toHaveCount(words ? 1 : 0);

    await page.goto('/words?tab=study');
    if (words) await expect(main).toContainText('2');
    await expect(main).not.toContainText('今天的複習完成');
    expect(errors).toEqual([]);
  });
}

for (const api of [true, false]) {
  test(`聊天指路（${api ? '有' : '沒有'} API）：單元複習、今天要複習什麼、補基礎；還沒開放的頁不出現`, async ({ page, isMobile }) => {
    await fakeBackend(page, { features: FEATURES_CHAT_ON, me: { user: null } });
    if (!api) await page.route('**/api/**', (r) => r.abort());
    const sent: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/chat')) sent.push(r.url());
    });
    await page.goto('/chat');
    const ask = async (text: string, n: number) => {
      await page.getByRole('textbox', { name: '輸入問題' }).fill(text);
      await page.getByRole('button', { name: /^(送出|查詢)$/ }).click();
      return page.getByTestId('chat-local').nth(n);
    };
    await expect((await ask('單元複習在哪', 0)).getByRole('link', { name: '單元複習' })).toHaveAttribute('href', '/review');
    await expect((await ask('今天要複習什麼', 1)).getByRole('link', { name: '做今天的複習' })).toHaveAttribute('href', '/review/today');
    await expect((await ask('補基礎', 2)).getByRole('link', { name: '單元複習' })).toHaveAttribute('href', '/review');
    await expect((await ask('考前重點', 3)).getByRole('link', { name: '看考前重點' })).toHaveAttribute('href', '/review/last');
    expect(await page.getByTestId('chat-local').locator('a[href^="/review/plan"], a[href^="/foundation"], a[href$="/lesson"]').count()).toBe(0);
    expect(sent.filter((u) => /messages/.test(u))).toEqual([]);
    await expectNoHorizontalOverflow(page, isMobile);
    await page.screenshot({ path: test.info().outputPath('chat.png') });
  });
  test(`出一題指數（${api ? '有' : '沒有'} API，預覽）：站內題庫出題`, async ({ page }) => {
    await fakeBackend(page, { features: FEATURES_CHAT_ON, me: { user: null } });
    if (!api) await page.route('**/api/**', (r) => r.abort());
    await page.addInitScript(() => localStorage.setItem('gsat-tutor-preview', '1'));
    await page.goto('/chat');
    await page.getByRole('textbox', { name: '輸入問題' }).fill('出一題指數與對數');
    await page.getByRole('button', { name: /^(送出|查詢)$/ }).click();
    await expect(page.getByTestId('tutor-card')).toBeVisible({ timeout: 15_000 });
  });
}

test('基礎能力還沒開放的說明：窄螢幕、深色不超出，兩個按鈕去得了', async ({ page, isMobile }) => {
  const errors = collectErrors(page);
  await fakeBackend(page, { me: { user: null } });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/foundation/check/math');
  await expect(page.getByText('基礎短課還在準備。先從單元的重點開始：每個單元都有 10 分鐘版。')).toBeVisible();
  await expectNoHorizontalOverflow(page, isMobile);
  await page.screenshot({ path: test.info().outputPath('foundation.png') });
  await page.getByRole('main').getByRole('link', { name: '單元複習' }).click();
  await expect(page).toHaveURL(/\/review$/);
  await expect(page.locator('[aria-current="page"]:visible')).toHaveCount(isMobile ? 0 : 1);
  expect(errors).toEqual([]);
});
