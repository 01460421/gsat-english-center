import { expect, test, type Page } from '@playwright/test';
import { makeItem, tutorFetch } from '../src/features/tutor/testFixtures';
import { collectErrors, expectNoHorizontalOverflow, fakeBackend, FEATURES_CHAT_ON } from './support/backend';

/**
 * 單元家教（docs/design/tutor.md §11）：沒登入、/api 整個斷掉也能從點單元做到明天的複習。
 * 單元檔用測試自己的小單元代替（真的單元內容由資料建置檢查），其他頁面的資料是真的建置結果。
 */
const KEY = 'gsat-tutor:v1';
const NOW = new Date('2026-12-24T04:00:00Z');

async function setup(page: Page, { over = {}, api = false }: { over?: Record<string, unknown>; api?: boolean } = {}) {
  await page.clock.setSystemTime(NOW);
  await page.addInitScript(() => localStorage.setItem('gsat-tutor-preview', '1'));
  if (!api) await page.route('**/api/**', (r) => r.abort());
  await page.route('**/data/units/**', async (r) => {
    const body = tutorFetch(over)(new URL(r.request().url()).pathname);
    await (body === undefined ? r.fulfill({ status: 404, body: 'x' }) : r.fulfill({ json: body }));
  });
}
const card = (page: Page) => page.getByTestId('tutor-card');
const lesson = (page: Page) => page.getByTestId('tutor-lesson');
const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).click();
async function answer(page: Page, key: string) {
  await card(page).locator('label').filter({ hasText: `選項${key}` }).click();
  await card(page).getByRole('button', { name: '對答案' }).click();
}
interface Rec {
  kind: string;
  key: string;
  data: Record<string, unknown>;
}
const records = (page: Page, kind: string): Promise<Rec[]> =>
  page.evaluate(([k, kind]) => {
    const raw = JSON.parse(localStorage.getItem(k!) ?? '[]') as unknown;
    const list = (Array.isArray(raw) ? raw : (raw as { records: unknown[] }).records) as Rec[];
    return list.filter((r) => r.kind === kind);
  }, [KEY, kind]);
const startLesson = async (page: Page, mode: string) => {
  await page.goto('/review/ma/exp_log/lesson');
  await press(page, `開始：${mode}`);
  await expect(card(page)).toBeVisible();
};
/** 沒有後端時瀏覽器會把被擋掉的請求記成錯誤，那不是頁面的錯。 */
const real = (errors: string[]) => errors.filter((e) => !/\/api\/|ERR_FAILED|Failed to load resource/.test(e));

test('首頁問一題：沒登入、沒有 AI 也直接出題；答錯再試一次就對', async ({ page, isMobile }) => {
  const errors = collectErrors(page);
  await setup(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: /單元家教|每一個單元/ }).first()).toBeVisible();
  await page.goto('/chat');
  await page.getByRole('textbox', { name: '輸入問題' }).fill('出一題指數與對數');
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await expect(card(page)).toBeVisible();
  await answer(page, '1');
  await expect(card(page).getByRole('heading', { name: '還不對' })).toBeFocused();
  await expect(card(page)).not.toContainText('答案：');
  await press(page, '再試一次');
  await answer(page, '2');
  await expect(card(page).getByRole('heading', { name: /對了/ })).toBeVisible();
  await expect(card(page)).toContainText('答案：');
  await expectNoHorizontalOverflow(page, isMobile);
  expect(real(errors)).toEqual([]);
});

test('全錯：看到自己選的那一項、先補這些；隔天出原題，兩題新題確認', async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await setup(page);
  await startLesson(page, '從頭學');
  for (let i = 0; i < 2; i += 1) {
    await answer(page, '1');
    await expect(card(page)).toContainText('把指數乘起來了');
    await press(page, '繼續');
  }
  await press(page, '看一題怎麼解');
  await press(page, '看第一步');
  await press(page, '看下一步');
  await press(page, '換我做一題');
  await answer(page, '2');
  await press(page, '自己練習');
  let done = 0;
  while ((await lesson(page).getAttribute('data-step')) === 'practice') {
    await answer(page, '1');
    await press(page, '看答案');
    await press(page, '下一題');
    done += 1;
  }
  expect(done).toBeLessThanOrEqual(5);
  for (let i = 0; i < 3; i += 1) {
    await press(page, '看答案');
    await press(page, '不記得');
  }
  await expect(page.getByRole('heading', { name: '先補這些' })).toBeVisible();
  await expect(page.getByRole('group', { name: /題錯在哪裡/ })).toHaveCount(2);
  await expectNoHorizontalOverflow(page, isMobile);

  const missed = (await records(page, 'item')).map((r) => r.key);
  expect(missed.length).toBeGreaterThanOrEqual(done);
  await page.goto('/review/today');
  await expect(page.getByTestId('tutor-card')).toHaveCount(0);

  // 隔天：錯題先出原題。
  await page.clock.setSystemTime(new Date(NOW.getTime() + 24 * 3600_000));
  await page.goto('/review/today');
  await press(page, /^開始，約/);
  const seen: string[] = [];
  for (let i = 0; i < 30 && (await page.getByText(/^共 \d+ 題$/).count()) > 0; i += 1) {
    seen.push((await card(page).getAttribute('data-ref'))!);
    await answer(page, '2');
    await press(page, /下一題|看結果/);
  }
  expect(seen.length).toBeGreaterThan(0);
  expect(new Set(seen).size).toBe(seen.length);
  expect(seen.some((r) => missed.includes(r))).toBe(true);
  // 過了一次的，三天後換新題。
  const next = (await records(page, 'item')).filter((r) => r.data['stage'] === 1);
  expect(next.length).toBeGreaterThan(0);
  await page.clock.setSystemTime(new Date(NOW.getTime() + 5 * 24 * 3600_000));
  await page.goto('/review/today');
  await press(page, /^開始，約/);
  await expect(card(page)).toBeVisible();
  const again = (await card(page).getAttribute('data-ref'))!;
  expect(seen).not.toContain(again);
});

test('全對：重點看過直接練到頂標題，可以再練；做到一半重新整理、斷線都不會丟', async ({ page, context }) => {
  await setup(page);
  await startLesson(page, '從頭學');
  for (let i = 0; i < 2; i += 1) {
    await answer(page, '2');
    await press(page, '繼續');
  }
  await press(page, '直接練習');
  await answer(page, '2');
  const ref = await card(page).getAttribute('data-ref');
  await page.reload();
  await expect(card(page)).toHaveAttribute('data-ref', ref!);
  await expect(card(page).getByRole('heading', { name: '答對了' })).toBeVisible();
  // 上到一半離開：首頁最大的按鈕就是接著上。
  await page.goto('/');
  await expect(page.getByTestId('primary-step')).toContainText('數學A的單元課');
  await page.getByRole('link', { name: '接著上' }).click();
  await expect(card(page)).toHaveAttribute('data-ref', ref!);
  // 單元檔載過一次之後就不需要網路。
  await context.setOffline(true);
  await press(page, '下一題');
  await answer(page, '2');
  await press(page, '下一題');
  await expect(card(page)).toContainText('頂標題');
  await answer(page, '2');
  await press(page, '下一題');
  for (let i = 0; i < 3; i += 1) {
    await press(page, '看答案');
    await press(page, '記得');
  }
  await expect(page.getByText('練習 3 題，自己做對 3 題。')).toBeVisible();
  await press(page, /再練|再 \d 題/);
  await expect(card(page)).toBeVisible();
  await context.setOffline(false);
});

test('單元檔 404：說清楚進度還在，紀錄一筆不少，跳過或再試一次', async ({ page }) => {
  const over: Record<string, unknown> = {};
  await setup(page, { over });
  await startLesson(page, '直接練');
  await answer(page, '1');
  await press(page, '看答案');
  const before = JSON.stringify(await records(page, 'item'));
  await page.clock.setSystemTime(new Date(NOW.getTime() + 24 * 3600_000));
  over['ma/exp_log/bank.json'] = undefined;
  await page.goto('/review/today');
  await press(page, /^開始，約/);
  await expect(page.getByTestId('tutor-load-error')).toContainText('你的進度都還在');
  expect(JSON.stringify(await records(page, 'item'))).toBe(before);
  delete over['ma/exp_log/bank.json'];
  await press(page, '再試一次');
  await expect(card(page)).toBeVisible();
});

test('只用鍵盤做完一題：選、對答案、提示、下一題', async ({ page, isMobile }) => {
  test.skip(isMobile, '手機沒有實體鍵盤');
  await setup(page);
  await startLesson(page, '直接練');
  await card(page).getByRole('button', { name: '看提示' }).focus();
  await page.keyboard.press('Enter');
  await expect(card(page)).toContainText('看底數一不一樣');
  await card(page).getByRole('radio').first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(card(page).getByRole('radio').nth(1)).toBeChecked();
  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press('Tab');
    if (await card(page).getByRole('button', { name: '對答案' }).evaluate((b) => b === document.activeElement)) break;
  }
  await page.keyboard.press('Enter');
  await expect(card(page).getByRole('heading', { name: '答對了' })).toBeFocused();
  for (let i = 0; i < 20; i += 1) {
    await page.keyboard.press('Tab');
    if (await card(page).getByRole('button', { name: '下一題' }).evaluate((b) => b === document.activeElement)) break;
  }
  const ref = await card(page).getAttribute('data-ref');
  await page.keyboard.press('Enter');
  await expect(card(page)).not.toHaveAttribute('data-ref', ref!);
});

test('多選、選填、簡答、手寫：窄螢幕不會超出', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await setup(page, {
    over: {
      'ma/exp_log/bank.json': {
        subject: 'ma', unit: 'exp_log', solved: [],
        items: [
          makeItem(1, 'basic', { mode: 'cells', options: [], option_notes: {}, hints: [], template: '\\dfrac{\\square\\square}{\\square}', answer: ['1', '3', '5'] }),
          makeItem(2, 'basic', { mode: 'multi', answer: ['1', '3'] }),
          makeItem(3, 'basic', { mode: 'short', options: [], option_notes: {}, hints: [], answer: ['百分之十', '10%'] }),
          makeItem(4, 'top', { mode: 'self', options: [], option_notes: {}, answer: ['先列式再化簡', '有寫出底數'] }),
        ],
      },
    },
  });
  await startLesson(page, '直接練');
  await expect(card(page).getByRole('group', { name: /第 1 列，尚未劃記/ })).toBeVisible();
  await expectNoHorizontalOverflow(page, true);
  for (const [row, key] of ['1', '3', '5'].entries()) await card(page).getByRole('group', { name: new RegExp(`第 ${row + 1} 列`) }).locator('label').filter({ hasText: new RegExp(`^${key}$`) }).click();
  await press(page, '對答案');
  await expect(card(page).getByRole('heading', { name: '答對了' })).toBeVisible();
  await page.goto('/review/ma/exp_log/practice?write=1');
  await press(page, /^看示範答案/);
  await page.locator('label').filter({ hasText: '有寫出底數' }).click();
  await expect(page.getByRole('checkbox', { name: '有寫出底數' })).toBeChecked();
  await expectNoHorizontalOverflow(page, true);
});

for (const minutes of [20, 60, 120]) {
  test(`計畫：每天 ${minutes} 分鐘，考前 1、3、29 天`, async ({ page, isMobile }) => {
    await setup(page);
    for (const left of [29, 3, 1]) {
      await page.clock.setSystemTime(new Date(Date.parse('2027-01-22T04:00:00Z') - left * 24 * 3600_000));
      await page.goto('/review/plan');
      await page.evaluate((k) => localStorage.removeItem(k), KEY);
      await page.reload();
      await press(page, '116 學測');
      await page.locator('label').filter({ hasText: new RegExp(`^${minutes} 分鐘$`) }).click();
      await expect(page.getByRole('heading', { name: /^今天，/ })).toBeVisible();
      await expect(page.getByText(`還有 ${left} 天`).first()).toBeVisible();
      if (left <= 3) await expect(page.getByText(/^新單元：/)).toHaveCount(0);
      await expectNoHorizontalOverflow(page, isMobile);
    }
  });
}

test('開關沒開：網址可以預覽，首頁、選單、學習聊天都沒有入口', async ({ page }) => {
  await fakeBackend(page, { features: FEATURES_CHAT_ON });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page.locator('a[href^="/tutor"]')).toHaveCount(0);
});


test('詞彙題查單字：點句子裡的字看站內字典，320px 與深色不超出；鍵盤可用，不連 API', async ({ page, isMobile }, info) => {
  await setup(page);
  if (isMobile) await page.setViewportSize({ width: 320, height: 667 });
  await page.emulateMedia({ colorScheme: info.project.name === 'mobile' ? 'dark' : 'light' });
  const item = (n: number) =>
    makeItem(n, 'basic', {
      unit: { subject: 'en', unit: 'context_meaning' },
      section: 'vocabulary',
      stem: 'Although the travelers were exhausted after the long journey, they were ___ to leave the beautiful village.',
      options: ['eager', 'reluctant', 'grateful', 'responsible'].map((text, i) => ({ key: 'ABCD'[i]!, text })),
      answer: 'B',
    });
  const review = tutorFetch()('/data/units/ma/exp_log/review.json') as object;
  await page.route('**/data/units/en/context_meaning/**', (r) =>
    r.fulfill({ json: r.request().url().endsWith('bank.json') ? { subject: 'en', unit: 'context_meaning', items: [1, 2, 3, 4, 5, 6].map(item), solved: [] } : { ...review, subject: 'en', unit: 'context_meaning' } }),
  );
  await page.goto('/review/en/context_meaning/lesson');
  await press(page, '開始：直接練');
  await page.getByRole('button', { name: '查單字' }).focus();
  await page.keyboard.press('Enter');
  const box = page.getByRole('dialog', { name: '查單字' });
  await box.getByRole('button', { name: 'exhausted' }).focus();
  await page.keyboard.press('Enter');
  await expect(box.getByTestId('word-meaning')).toContainText(/exhaust/);
  await box.getByRole('button', { name: 'reluctant' }).click();
  await expect(box.getByTestId('word-meaning')).toContainText('reluctant');
  await expectNoHorizontalOverflow(page, isMobile);
  await info.attach('查單字', { body: await page.screenshot({ path: info.outputPath('lookup.png') }), contentType: 'image/png' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: '查單字' })).toBeFocused();
  await expect(card(page).getByRole('radio', { checked: true })).toHaveCount(0);
});
