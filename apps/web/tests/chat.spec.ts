import { expect, test, type Page } from '@playwright/test';
import { FAKE_CHAT_REPLY, FEATURES_CHAT_ON, collectErrors, expectNoHorizontalOverflow, fakeBackend, fakeChat, signedInMe } from './support/backend';

/** 學習聊天（docs/design/chat.md §0、§3）：第一層 0 點、AI 一輪、失敗退還、不能用時不丟字、刪除、首頁帶過來的文字。 */

const APPROVED = signedInMe({ ai_status: 'approved' });
const box = (page: Page) => page.getByRole('textbox', { name: '輸入問題' });
const QUESTION = '關係代名詞 that 和 which 怎麼選';

test('沒登入：查單字與找練習用本站資料回答，不呼叫聊天 API', async ({ page, isMobile }) => {
  const errors = collectErrors(page);
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON });
  await page.goto('/chat');
  await expect(page.getByRole('heading', { level: 1, name: '學習聊天' })).toBeVisible();

  await box(page).fill('affects 是什麼意思');
  await page.getByRole('button', { name: '查單字（0 點）' }).click();
  const word = page.getByTestId('chat-local').first();
  await expect(word).toContainText('本站資料・0 點');
  await expect(word).toContainText('affect');
  await expect(word).toContainText('Level');
  await expect(box(page)).toHaveValue('');

  await box(page).fill('哪裡可以練閱讀測驗？');
  await page.getByRole('button', { name: '送出（0 點）' }).click();
  await expect(page.getByTestId('chat-local').nth(1).getByRole('link', { name: '練閱讀測驗' })).toHaveAttribute('href', /\/reading/);
  await expectNoHorizontalOverflow(page, isMobile);

  await word.getByRole('link', { name: /例句與用法/ }).click();
  await expect(page).toHaveURL(/\/words/);
  expect(backend.calls.filter((c) => c.path.startsWith('/api/chat'))).toEqual([]);
  expect(errors).toEqual([]);
});

test('AI 一輪：按鈕先寫點數，回答照文字顯示，建議問題填進輸入框，接著問', async ({ page, isMobile }) => {
  const errors = collectErrors(page);
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  await page.goto('/chat');
  await page.getByRole('radio', { name: '直接講解' }).check({ force: true });
  await box(page).fill(QUESTION);
  await page.getByRole('button', { name: '送出（2 點）' }).click();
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
  await page.getByRole('button', { name: '送出（2 點）' }).click();
  await expect(page.getByTestId('chat-reply')).toHaveCount(2, { timeout: 10_000 });
  expect(chat.bodies).toEqual([
    { text: QUESTION, mode: 'explain', subject: 'english' },
    { text: '可以再給我一個例句嗎', mode: 'explain', subject: 'english' },
  ]);
  await expectNoHorizontalOverflow(page, isMobile);
  expect(errors).toEqual([]);
});

test('失敗：說明點數已退還，可以再問一次', async ({ page }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  const chat = fakeChat(backend);
  chat.failNext = true;
  await page.goto('/chat');
  await box(page).fill(QUESTION);
  await page.getByRole('button', { name: '送出（2 點）' }).click();
  await expect(page.getByText('AI 回應逾時。這次的點數已經退還。')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: '再問一次（2 點）' }).click();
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
  await page.getByRole('dialog').getByRole('button', { name: '取消' }).click();
  expect(chat.threads).toHaveLength(1);
  await page.getByRole('button', { name: `刪除「${QUESTION}」` }).click();
  await page.getByRole('dialog').getByRole('button', { name: '刪除對話' }).click();
  await expect(page).toHaveURL(/\/chat$/);
  expect(chat.threads).toHaveLength(0);
});

test('首頁帶過來的文字只跑第一層：不會自動花點數，重新整理不重跑', async ({ page }) => {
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
  await expect(page.getByRole('button', { name: '送出（2 點）' })).toBeEnabled();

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
  const send = await page.getByRole('button', { name: '送出（2 點）' }).boundingBox();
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
  await box(page).fill('關係代名詞怎麼選才對呢');
  await page.getByRole('button', { name: '送出（2 點）' }).click();
  await expect(page).toHaveURL(/\/chat\/chat-1$/);
  await expect(group).toHaveCount(0);
});

test('先查幾個字再問 AI：換到新網址後停在剛送出的提問；Tab 的焦點不會停在輸入區底下，打字時頁面不動', async ({ page }) => {
  const backend = await fakeBackend(page, { features: FEATURES_CHAT_ON, me: APPROVED });
  fakeChat(backend);
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 390, height: 700 });
  await page.goto('/chat');
  for (const [i, word] of ['affect', 'benefit', 'struck', 'lying', 'abandon', 'phenomena'].entries()) {
    await box(page).fill(`${word} 是什麼意思`);
    await page.getByRole('button', { name: '查單字（0 點）' }).click();
    await expect(page.getByTestId('chat-local')).toHaveCount(i + 1);
  }
  await box(page).fill(QUESTION);
  await page.getByRole('button', { name: '送出（2 點）' }).click();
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
