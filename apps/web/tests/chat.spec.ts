import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { FAKE_CHAT_REPLY, FEATURES_CHAT_ON, collectErrors, expectNoHorizontalOverflow, fakeBackend, fakeChat, signedInMe } from './support/backend';
import { chooseOption } from './support/options';

/** 學習聊天（docs/design/chat.md §0、§3）：第一層、AI 一輪、失敗重問、不能用時不丟字、刪除、首頁帶過來的文字；
 * 站內題目（docs/design/chat-teaching.md）：對話裡作答與講解、從考卷與題庫的檢討帶題目進來、參考我的錯題、額度用完。 */

const APPROVED = signedInMe({ ai_status: 'approved' });
const box = (page: Page) => page.getByRole('textbox', { name: '輸入問題' });
/** 科目、回答方式、參考我的錯題收在設定面板裡：打開、改、按完成。 */
async function withSettings(page: Page, change: (sheet: Locator) => Promise<void>) {
  await page.getByRole('button', { name: /^聊天設定：/ }).click();
  const sheet = page.getByRole('dialog', { name: '聊天設定' });
  await change(sheet);
  await sheet.getByRole('button', { name: '完成' }).click();
  await expect(sheet).toHaveCount(0);
}
const QUESTION = '關係代名詞 that 和 which 怎麼選';

test('沒登入：查單字與找練習用本站資料回答，不呼叫聊天 API', async ({ page, isMobile }) => {
  const errors = collectErrors(page);
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON });
  await page.goto('/chat');
  await expect(page.getByRole('heading', { level: 1, name: '學習聊天' })).toBeVisible();

  await box(page).fill('affects 是什麼意思');
  await page.getByRole('button', { name: '查單字' }).click();
  const word = page.getByTestId('chat-local').first();
  await expect(word).toContainText('本站資料');
  await expect(word).toContainText('affect');
  await expect(word).toContainText('Level');
  await expect(box(page)).toHaveValue('');

  await box(page).fill('哪裡可以練閱讀測驗？');
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await expect(page.getByTestId('chat-local').nth(1).getByRole('link', { name: '練閱讀測驗' })).toHaveAttribute('href', /\/reading/);
  await expectNoHorizontalOverflow(page, isMobile);

  await word.getByRole('link', { name: /例句與用法/ }).click();
  await expect(page).toHaveURL(/\/words/);
  expect(backend.calls.filter((c) => c.path.startsWith('/api/chat'))).toEqual([]);
  expect(errors).toEqual([]);
});

test('AI 一輪：回答照文字顯示，建議問題填進輸入框，接著問', async ({ page, isMobile }) => {
  const errors = collectErrors(page);
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  await page.goto('/chat');
  await withSettings(page, (sheet) => sheet.getByRole('radio', { name: '直接講解' }).check({ force: true }));
  await expect(page.getByRole('button', { name: '聊天設定：英文・直接講解・不參考錯題' })).toBeVisible();
  await box(page).fill(QUESTION);
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/chat-1$/);
  await expect(page.getByText(/已等 \d+ 秒/)).toBeVisible();

  const reply = page.getByTestId('chat-reply');
  await expect(reply).toBeVisible({ timeout: 10_000 });
  await expect(reply.locator('strong')).toHaveText('逗號後面');
  await expect(reply.locator('.katex').first()).toBeVisible();
  await expect(reply).toContainText('<img src=x onerror=alert(1)>');
  await expect(reply.locator('img')).toHaveCount(0);
  await expect(reply.getByRole('link', { name: '練綜合測驗' })).toBeVisible();
  await expect(reply.getByText('回報不當內容')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'AI 回答好了' })).toBeAttached();

  await reply.getByRole('button', { name: '可以再給我一個例句嗎' }).click();
  await expect(box(page)).toHaveValue('可以再給我一個例句嗎');
  expect(chat.bodies).toHaveLength(1);
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await expect(page.getByTestId('chat-reply')).toHaveCount(2, { timeout: 10_000 });
  expect(chat.bodies).toEqual([
    { text: QUESTION, mode: 'explain', subject: 'english' },
    { text: '可以再給我一個例句嗎', mode: 'explain', subject: 'english' },
  ]);
  await expectNoHorizontalOverflow(page, isMobile);
  expect(errors).toEqual([]);
});

test('失敗：說明原因，可以再問一次', async ({ page }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  chat.failNext = true;
  await page.goto('/chat');
  await box(page).fill(QUESTION);
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await expect(page.getByText('AI 回應逾時。可以再問一次。')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: '再問一次' }).click();
  await expect(page.getByTestId('chat-reply')).toBeVisible({ timeout: 10_000 });
  expect(chat.bodies.map((b) => b.text)).toEqual([QUESTION, QUESTION]);
});

test('還沒核准：說明要先申請，字留著，重新整理也在', async ({ page }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: signedInMe() });
  const chat = fakeChat(backend);
  await page.goto('/chat');
  await box(page).fill(QUESTION);
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await expect(page.getByRole('main').getByRole('link', { name: '申請使用 AI' })).toHaveAttribute('href', '/ai/apply');
  await expect(box(page)).toHaveValue(QUESTION);
  await page.reload();
  await expect(box(page)).toHaveValue(QUESTION);
  expect(chat.bodies).toEqual([]);
});

test('刪除：先確認，刪掉正在看的對話回到新對話', async ({ page, isMobile }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  chat.threads.push({ id: 'chat-1', title: QUESTION, subject: 'english', rounds: 0, updated_at: 1_798_000_000, messages: [], pending: null });
  await page.goto('/chat/chat-1');
  await expect(page.getByRole('heading', { level: 1, name: QUESTION })).toBeVisible();
  if (isMobile) await page.getByRole('button', { name: '對話列表' }).click();
  await page.getByRole('button', { name: `刪除「${QUESTION}」` }).click();
  await page.getByRole('dialog', { name: '刪除這段對話？' }).getByRole('button', { name: '取消' }).click();
  expect(chat.threads).toHaveLength(1);
  await page.getByRole('button', { name: `刪除「${QUESTION}」` }).click();
  await page.getByRole('dialog', { name: '刪除這段對話？' }).getByRole('button', { name: '刪除對話' }).click();
  await expect(page).toHaveURL(/\/chat$/);
  expect(chat.threads).toHaveLength(0);
});

test('刪除別段對話：留在原頁，焦點移到剩下的那一列', async ({ page, isMobile }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  for (const n of [1, 2]) chat.threads.push({ id: `chat-${n}`, title: `第 ${n} 段`, subject: 'english', rounds: 0, updated_at: 1_798_000_000, messages: [], pending: null });
  await page.goto('/chat/chat-2');
  await expect(page.getByRole('heading', { level: 1, name: '第 2 段' })).toBeVisible();
  if (isMobile) await page.getByRole('button', { name: '對話列表' }).click();
  await page.getByRole('button', { name: '刪除「第 1 段」' }).click();
  await page.getByRole('dialog', { name: '刪除這段對話？' }).getByRole('button', { name: '刪除對話' }).click();
  await expect(page.getByRole('dialog', { name: '刪除這段對話？' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/chat\/chat-2$/);
  await expect(page.getByRole('link', { name: /第 2 段/ })).toBeFocused();
  // 手機的列表是面板：頁面是 inert，面板裡另有一份 live region。
  await expect(page.getByText('已刪除對話。').last()).toBeAttached();
});

test('社會歷屆試題：本站資料指到 /social，不用 AI', async ({ page }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON });
  const chat = fakeChat(backend);
  await page.goto('/chat');
  await box(page).fill('哪裡可以練社會歷屆試題');
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await page.getByTestId('chat-local').getByRole('link', { name: '做社會歷屆試題' }).click();
  await expect(page).toHaveURL(/\/social$/);
  expect(chat.bodies).toEqual([]);
});

test('首頁帶過來的文字只跑第一層：不會自動送給 AI，重新整理不重跑', async ({ page }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  // react-router 把 navigation state 放在 history.state.usr。
  const handOff = async (chatText: string) => {
    await page.goto('/');
    await page.evaluate((t) => history.replaceState({ usr: { chatText: t }, key: 'handoff', idx: 0 }, '', '/chat'), chatText);
    await page.reload();
  };
  await handOff(QUESTION);
  await expect(box(page)).toHaveValue(QUESTION);
  await expect(page.getByText(/本站資料答不了這個問題/)).toBeVisible();
  await expect(page.getByRole('button', { name: '送出', exact: true })).toBeEnabled();

  await handOff('哪裡可以練閱讀測驗');
  await expect(page.getByTestId('chat-local')).toBeVisible();
  await page.reload();
  await expect(box(page)).toBeVisible();
  await expect(page.getByTestId('chat-local')).toHaveCount(0);
  expect(chat.bodies).toEqual([]);
});

test('320 寬：沒有水平捲動，輸入框在底部導覽上方', async ({ page, isMobile }) => {
  test.skip(!isMobile, '只看手機');
  await page.setViewportSize({ width: 320, height: 568 });
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  fakeChat(backend);
  await page.goto('/chat');
  await box(page).fill(QUESTION);
  await expectNoHorizontalOverflow(page, isMobile);
  const send = await page.getByRole('button', { name: '送出', exact: true }).boundingBox();
  const nav = await page.locator('nav').filter({ has: page.getByRole('link', { name: '首頁' }) }).last().boundingBox();
  expect(send && nav && send.y + send.height <= nav.y + 1).toBe(true);
  expect(send?.height).toBeGreaterThanOrEqual(44);
});

test('手機的對話：輸入區不超過 120px，標題只占一行、按鈕同一列，最後一則回答捲得到輸入區上方', async ({ page, isMobile }) => {
  test.skip(!isMobile, '只看手機');
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  chat.threads.push({
    id: 'chat-1', title: QUESTION.repeat(2), subject: 'english', rounds: 1, updated_at: 1_798_000_000, pending: null,
    messages: [{ id: 'm1', seq: 1, text: QUESTION, mode: 'guide', status: 'done', reply: FAKE_CHAT_REPLY, failure: null, created_at: 1_798_000_000 }],
  });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/chat/chat-1');
    await expect(page.getByTestId('chat-reply')).toBeVisible();
    const form = page.locator('form').filter({ has: box(page) });
    for (const text of ['', 'affect 是什麼意思', QUESTION]) {
      await box(page).fill(text);
      expect((await form.boundingBox())?.height, `${width}：「${text}」`).toBeLessThanOrEqual(120);
    }
    const title = await page.getByRole('heading', { level: 1 }).boundingBox();
    const list = await page.getByRole('button', { name: '對話列表' }).boundingBox();
    expect(title?.height).toBeLessThanOrEqual(28);
    expect(title && list && title.y >= list.y - 4 && title.y < list.y + list.height).toBe(true);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const reply = await page.getByTestId('chat-reply').boundingBox();
    const bottom = await form.boundingBox();
    expect(reply && bottom && reply.y + reply.height <= bottom.y).toBe(true);
    await expectNoHorizontalOverflow(page, isMobile);
  }
});

test('科目：開新對話時每一個都看得到，鍵盤到得了最後一個；進入對話後不出現', async ({ page }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  fakeChat(backend);
  await page.goto('/chat');
  const group = page.getByRole('radiogroup', { name: '科目' });
  await withSettings(page, async () => {
    const radios = group.getByRole('radio');
    await expect(radios).toHaveCount(6);
    const count = await radios.count();
    const width = page.viewportSize()?.width ?? 0;
    for (const label of await group.locator('label').all()) {
      const b = await label.boundingBox();
      expect(b && b.x >= 0 && b.x + b.width <= width).toBe(true);
    }
    await radios.first().focus();
    for (let i = 1; i < count; i++) await page.keyboard.press('ArrowRight');
    await expect(radios.nth(count - 1)).toBeChecked();
  });
  await box(page).fill('關係代名詞怎麼選才對呢');
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/chat-1$/);
  await withSettings(page, async (sheet) => {
    await expect(sheet).toContainText('要換科目請開新對話');
    await expect(group).toHaveCount(0);
  });
});

test('先查幾個字再問 AI：換到新網址後停在剛送出的提問；Tab 的焦點不會停在輸入區底下，打字時頁面不動', async ({ page }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  fakeChat(backend);
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 390, height: 700 });
  await page.goto('/chat');
  for (const [i, word] of ['affect', 'benefit', 'struck', 'lying', 'abandon', 'phenomena'].entries()) {
    await box(page).fill(`${word} 是什麼意思`);
    await page.getByRole('button', { name: '查單字' }).click();
    await expect(page.getByTestId('chat-local')).toHaveCount(i + 1);
  }
  await box(page).fill(QUESTION);
  await page.getByRole('button', { name: '送出', exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/chat-1$/);
  await expect(page.getByText(/已等 \d+ 秒/)).toBeInViewport();
  await expect(page.getByTestId('chat-reply')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('listitem').filter({ hasText: QUESTION }).last()).toBeInViewport();

  const form = page.locator('form').filter({ has: box(page) });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByTestId('chat-local').first().getByRole('link', { name: /例句與用法/ }).focus();
  let checked = 0;
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Tab');
    if (await form.evaluate((el) => el.contains(document.activeElement))) break;
    const focus = await page.evaluate(() => document.activeElement?.getBoundingClientRect().bottom ?? 0);
    expect(focus, `第 ${i + 1} 次 Tab`).toBeLessThanOrEqual(((await form.boundingBox())?.y ?? 0) + 1);
    checked += 1;
  }
  expect(checked).toBeGreaterThan(8);

  await page.evaluate(() => window.scrollTo(0, 300));
  await box(page).click();
  const before = await page.evaluate(() => window.scrollY);
  await page.keyboard.type('打字時不要捲');
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  expect(before).toBe(300);
});

// ───────────────────────── 站內題目 ─────────────────────────

const REF = 'exam:gsat-115#1';
const ASK_BUTTON = '用聊天問這題：第 1 題';
const FIXTURE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'bank-public');
const send = (page: Page) => page.getByRole('button', { name: '送出', exact: true });

async function mockBank(page: Page) {
  await page.route('**/data/bank/**', (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/data\//, '');
    const file = path.join(FIXTURE_DIR, rel);
    if (!rel.startsWith('bank/') || rel.includes('..') || !existsSync(file)) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ contentType: 'application/json', body: readFileSync(file) });
  });
}

/** 模考與題庫的本機作答紀錄（學習助手的格式）。 */
const OUTCOMES = JSON.stringify({
  v: 1,
  items: [
    { s: 'exam', r: 'gsat-114', g: 'gsat-114#1', l: '1', sec: 'vocabulary', k: [], ok: 0, a: 'A', first: 1, at: Date.now() - 1000 },
    { s: 'exam', r: 'gsat-114', g: 'gsat-114#2', l: '2', sec: 'vocabulary', k: [], ok: 1, a: 'B', first: 1, at: Date.now() - 1000 },
    { s: 'exam', r: 'gsat-114', g: 'gsat-114', l: '35', sec: 'reading', k: [], ok: 1, a: 'B', first: 1, at: Date.now() - 1000 },
  ],
});

test('對話裡作答：答錯看得到正解，按一次「依我的答案講解」送一次；答對；重新整理還在；刪除對話就清掉', async ({ page, isMobile }) => {
  const errors = collectErrors(page);
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  chat.reply = { ...FAKE_CHAT_REPLY, item_ref: REF };
  await page.goto('/chat');
  await box(page).fill('出一題詞彙題給我做');
  await send(page).click();
  const card = page.getByTestId('teach-card');
  await expect(card.getByRole('heading', { name: '115 學測・詞彙題・第 1 題' })).toBeVisible({ timeout: 10_000 });
  await expect(card.getByRole('button', { name: '依我的答案講解' })).toHaveCount(0);
  await card.getByRole('radio', { name: /hasty/ }).click();
  await card.getByRole('button', { name: '對答案' }).click();
  await expect(card.getByTestId('teach-result')).toContainText('答錯了，正確答案是 (B) tight');
  expect(chat.bodies).toHaveLength(1);

  chat.reply = { ...FAKE_CHAT_REPLY, item_ref: 'exam:gsat-115#2' };
  await card.getByRole('button', { name: '依我的答案講解' }).dblclick();
  await expect(page.getByText('我選 (A)，請依我的答案講解這一題。')).toBeInViewport();
  await expect(page.getByText('問的是上面那一題')).toBeVisible();
  await expect(card).toHaveCount(2, { timeout: 10_000 });
  expect(chat.bodies.slice(1)).toEqual([{ text: '我選 (A)，請依我的答案講解這一題。', mode: 'explain', subject: 'english', about: { ref: REF, choice: 'A' } }]);

  const exam = (await (await page.request.get('/data/exams/gsat-115.json')).json()) as { sections: { groups: { questions: { no: number; answer: string }[] }[] }[] };
  const right = exam.sections[0]!.groups.flatMap((g) => g.questions).find((q) => q.no === 2)!.answer;
  await card.nth(1).getByRole('radio', { name: new RegExp(`^\\(${right}\\)`) }).click();
  await card.nth(1).getByRole('button', { name: '對答案' }).click();
  await expect(card.nth(1).getByTestId('teach-result')).toContainText('答對了');
  await expectNoHorizontalOverflow(page, isMobile);

  // 打字追問：剛作答的那一題跟著送；取消之後不附。
  const follow = page.getByRole('checkbox', { name: /接著問這一題/ });
  await expect(follow).toBeChecked();
  // 手機多了這一列，輸入區仍然不超過 120px。
  if (isMobile) expect((await page.locator('form').filter({ has: box(page) }).boundingBox())?.height).toBeLessThanOrEqual(120);
  chat.reply = FAKE_CHAT_REPLY;
  await box(page).fill('其他選項為什麼不行');
  await send(page).click();
  await expect(page.getByTestId('chat-reply')).toHaveCount(3, { timeout: 10_000 });
  await follow.uncheck();
  await box(page).fill('換個話題，倒裝句怎麼用');
  await send(page).click();
  await expect(page.getByTestId('chat-reply')).toHaveCount(4, { timeout: 10_000 });
  await expect(follow).toHaveCount(0);
  expect(chat.bodies.slice(2)).toEqual([
    { text: '其他選項為什麼不行', mode: 'guide', subject: 'english', about: { ref: 'exam:gsat-115#2', choice: right } },
    { text: '換個話題，倒裝句怎麼用', mode: 'guide', subject: 'english' },
  ]);

  await page.reload();
  // 作答卡捲到附近才載入，重新整理後畫面停在最後一則。
  await card.first().scrollIntoViewIfNeeded();
  await expect(card.first().getByTestId('teach-result')).toContainText('答錯了');
  const stored = () => page.evaluate(() => Object.entries(localStorage).filter(([k, v]) => k.includes('chat') && v.includes('gsat-115#1')).length);
  expect(await stored()).toBe(1);
  if (isMobile) await page.getByRole('button', { name: '對話列表' }).click();
  await page.getByRole('button', { name: /^刪除「出一題/ }).click();
  await page.getByRole('dialog', { name: '刪除這段對話？' }).getByRole('button', { name: '刪除對話' }).click();
  await expect(page).toHaveURL(/\/chat$/);
  expect(await stored()).toBe(0);
  expect(errors).toEqual([]);
});

test('問過的題目已經下架：接著問別的，不會附上看不到的題目', async ({ page }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  const gone = { ref: 'bank:ai.vo.ffffff@1#1', choice: 'A' };
  const reply = { ...FAKE_CHAT_REPLY, chips: [], links: [] };
  chat.threads.push({ id: 'chat-1', title: '舊題目', subject: 'english', rounds: 1, updated_at: 1_798_000_000, pending: null, messages: [{ id: 'm1', seq: 1, text: '講解這一題', mode: 'explain', about: gone, status: 'done', reply, failure: null, created_at: 1_798_000_000 }] });
  await page.goto('/chat/chat-1');
  await expect(page.getByText('剛才那一題現在不能附上，下一則會直接問。')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /接著問這一題/ })).toHaveCount(0);
  await box(page).fill('倒裝句怎麼用才對');
  await send(page).click();
  await expect(page.getByTestId('chat-reply')).toHaveCount(2, { timeout: 10_000 });
  expect(chat.bodies).toEqual([{ text: '倒裝句怎麼用才對', mode: 'guide', subject: 'english' }]);
});

test('從考卷檢討帶題目進來：交卷前沒有按鈕；帶著代號與選的答案，按送出才送；重新整理還在', async ({ page, isMobile }) => {
  const errors = collectErrors(page);
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  await page.goto('/exams/gsat-115');
  await page.locator('label').filter({ hasText: '考試模式' }).click();
  await page.getByRole('button', { name: '開始作答' }).click();
  await chooseOption(page.locator('#q-1').getByRole('radio', { name: /hasty/ }));
  await expect(page.getByRole('link', { name: /用聊天問這題/ })).toHaveCount(0);
  await page.getByRole('button', { name: '交卷', exact: true }).click();
  await page.getByRole('button', { name: '確定交卷' }).click();
  await expect(page.getByRole('region', { name: '交卷結果' })).toBeVisible();
  // 文意選填不能在聊天裡作答：沒有按鈕。
  await expect(page.getByRole('link', { name: '用聊天問這題：第 11 題' })).toBeAttached();
  await expect(page.getByRole('link', { name: '用聊天問這題：第 21 題' })).toHaveCount(0);
  await page.getByRole('link', { name: ASK_BUTTON, exact: true }).click();

  await expect(page).toHaveURL(/\/chat$/);
  const card = page.getByTestId('teach-card');
  await expect(card.getByTestId('teach-result')).toContainText('答錯了');
  await expect(card.getByRole('radio', { name: /hasty/ })).toBeChecked();
  await expectNoHorizontalOverflow(page, isMobile);
  await page.reload();
  await page.getByRole('button', { name: '為什麼我錯了？' }).click();
  await expect(box(page)).toHaveValue('為什麼我錯了？');
  expect(chat.bodies).toEqual([]);
  await send(page).click();
  await expect(page.getByTestId('chat-reply')).toBeVisible({ timeout: 10_000 });
  await expect(card).toHaveCount(1);
  expect(chat.bodies).toEqual([{ text: '為什麼我錯了？', mode: 'explain', subject: 'english', about: { ref: REF, choice: 'A' } }]);

  await page.goto('/chat');
  await withSettings(page, (sheet) => expect(sheet.getByRole('radiogroup', { name: '科目' })).toBeVisible());
  await expect(card).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('從題庫練習帶題目進來：可以移除，也可以自己打問題', async ({ page }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  await mockBank(page);
  await page.goto('/practice/vocabulary/basic');
  await chooseOption(page.locator('#q-1').getByRole('radio', { name: /thirsty/ }));
  await expect(page.getByRole('link', { name: /用聊天問這題/ })).toHaveCount(0);
  await page.getByRole('button', { name: '交卷', exact: true }).click();
  await page.getByRole('button', { name: '確定交卷' }).click();
  await page.getByRole('link', { name: ASK_BUTTON, exact: true }).click();
  await expect(page.getByTestId('teach-result')).toContainText('答對了');
  await expect(page.getByRole('button', { name: '為什麼我錯了？' })).toHaveCount(0);
  await box(page).fill('其他三個選項為什麼不行');
  await send(page).click();
  await expect(page.getByTestId('chat-reply')).toBeVisible({ timeout: 10_000 });
  expect(chat.bodies).toEqual([{ text: '其他三個選項為什麼不行', mode: 'guide', subject: 'english', about: { ref: 'bank:ai.vo.1c2d3e@1#1', choice: 'A' } }]);
});

test('聊天沒有對學生開放：檢討畫面沒有「用聊天問這題」', async ({ page }) => {
  await fakeBackend(page, { me: APPROVED });
  await page.goto('/exams/gsat-115');
  await page.getByRole('button', { name: '開始作答' }).click();
  await chooseOption(page.locator('#q-1').getByRole('radio', { name: /hasty/ }));
  await page.locator('#q-1').getByRole('button', { name: '看答案' }).click();
  await expect(page.locator('#q-1').getByTestId('question-feedback')).toBeVisible();
  await expect(page.getByRole('link', { name: /用聊天問這題/ })).toHaveCount(0);
});

test('參考我的錯題：預設關閉、不送；打開後寫明數字並附上；重新整理還開著', async ({ page, isMobile }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  await page.addInitScript((v) => localStorage.setItem('gsat-assist:v1:outcomes', v), OUTCOMES);
  await page.goto('/chat');
  const toggle = page.getByRole('checkbox', { name: /參考我的錯題/ });
  await withSettings(page, () => expect(toggle).not.toBeChecked());
  await box(page).fill(QUESTION);
  await send(page).click();
  await expect(page.getByTestId('chat-reply')).toBeVisible({ timeout: 10_000 });
  await withSettings(page, async () => {
    await toggle.check();
    await expect(page.getByText('每次請 AI 講解會附上：詞彙題作答 2 題、答錯 1 題。不含題目、分數與姓名。')).toBeVisible();
  });
  await expect(page.getByRole('button', { name: '聊天設定：英文・引導・參考錯題' })).toBeVisible();
  await expectNoHorizontalOverflow(page, isMobile);
  await page.reload();
  await withSettings(page, () => expect(toggle).toBeChecked());
  await box(page).fill('那我該先練什麼');
  await send(page).click();
  await expect(page.getByTestId('chat-reply')).toHaveCount(2, { timeout: 10_000 });
  expect(chat.bodies[0]).not.toHaveProperty('weak');
  expect(chat.bodies[1]).toEqual({ text: '那我該先練什麼', mode: 'guide', subject: 'english', weak: [{ section: 'vocabulary', total: 2, wrong: 1 }] });
});

test('額度用完：說明明天再來，字留著；查單字照常；恢復後可以再送', async ({ page, isMobile }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  chat.quotaOut = 'day';
  await page.goto('/chat');
  await box(page).fill(QUESTION);
  await send(page).click();
  const notice = page.getByText('今天的聊天額度用完了，明天再來；查單字和找練習照常。', { exact: true }).last();
  await expect(notice).toBeVisible();
  // 手機上在輸入區上面，不能被蓋住；桌機的新對話輸入框在標題下面，說明緊接在它下面。
  const form = page.locator('form').filter({ has: box(page) });
  await expect
    .poll(async () => {
      const [n, f] = [(await notice.boundingBox())!, (await form.boundingBox())!];
      return isMobile ? n.y + n.height <= f.y : n.y >= f.y + f.height && n.y < f.y + f.height + 60;
    })
    .toBe(true);
  await expect(box(page)).toHaveValue(QUESTION);
  await box(page).fill('affect 是什麼意思');
  await page.getByRole('button', { name: '查單字', exact: true }).click();
  await expect(page.getByTestId('chat-local')).toBeVisible();
  chat.quotaOut = null;
  await box(page).fill(QUESTION);
  await send(page).click();
  await expect(page.getByTestId('chat-reply')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/聊天額度用完了/)).toHaveCount(0);
});
