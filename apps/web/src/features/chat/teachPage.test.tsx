/** 聊天頁的站內題目：回覆附的作答卡、依答案講解、從檢討畫面帶題目進來、參考我的錯題、額度用完、刪除與登出時清掉。 */
import type { ChatAbout, ChatMessage, FeaturesResponse } from '@gsat/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { SessionProvider } from '../../lib/api';
import { clearDataCache } from '../../data/client';
import { FEATURES_ON, apiError, json, mockApi, renderApp, signedInMe } from '../account/testing';
import { recordOutcomes, resetOutcomesForTests, type OutcomeEntry, type OutcomeInput } from '../assistant/outcomes';
import { bankSlotMappings } from '../assistant/outcomeBuilders';
import { MINI_EXAM } from '../exams/testFixtures';
import { fakeBankPaper } from '../mock/bank/uiTestFixtures';
import { clearLocalWritingData } from '../writing/lib/drafts';
import { SettingsButton } from './components/ChatSettings';
import { aboutFromState, loadAttachment } from './lib/attachment';
import { claimSession, resetChatSession } from './lib/session';
import { followUpOf } from './lib/followUp';
import { loadWeakOn, saveWeakOn, weakSpotsOf } from './lib/weak';
import { bankPaperAbouts } from './teach/bankPaperRefs';
import { TEACH_ANSWERS_KEY, resetTeachAnswersForTests } from './teach/useTeachAnswers';

const CHAT_ON: FeaturesResponse = { ...FEATURES_ON, chat: true };
const APPROVED = signedInMe({ user: { ai_status: 'approved' } });
const REF = 'exam:gsat-115#1';
const reply = { reply: '先做一題。', chips: [], links: [], item_ref: REF, off_topic: false };
const message = (over: Partial<ChatMessage> = {}): ChatMessage => ({ id: 'm1', seq: 1, text: '出一題', mode: 'guide', status: 'done', reply, failure: null, created_at: 1, ...over });
const thread = (messages: ChatMessage[], pending: string | null = null) => ({ id: 't1', title: '詞彙', subject: 'english', rounds: messages.length, updated_at: 1, pending, messages });
const base = { 'GET /api/features': CHAT_ON, 'GET /api/me': APPROVED, 'GET /data/exams/gsat-115.json': MINI_EXAM };
const outcome = (over: Partial<OutcomeInput> = {}): OutcomeInput => ({ s: 'exam', r: 'gsat-115', g: 'gsat-115#1', l: '1', sec: 'vocabulary', k: [], ok: 0, a: 'A', at: Date.now(), ...over });

function renderWith(about: ChatAbout) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/chat', state: { chatAbout: about } }]}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </MemoryRouter>,
  );
}
const findBox = () => screen.findByRole('textbox', { name: '輸入問題' }, { timeout: 5000 });

beforeEach(() => {
  // 沒有 IntersectionObserver 時作答卡直接載入。
  vi.stubGlobal('IntersectionObserver', undefined);
  window.localStorage.clear();
  resetTeachAnswersForTests();
  resetOutcomesForTests();
});
afterEach(() => {
  resetChatSession();
  claimSession(null);
  clearDataCache();
});

describe('回覆附的題目', () => {
  it('在對話裡作答，按一次「依我的答案講解」只送出一次，帶題目代號與選項；等待中不能再按', async () => {
    const user = userEvent.setup();
    let current = thread([message()]);
    const api = mockApi({
      ...base,
      'GET /api/chat/threads': { threads: [], next_cursor: null },
      'GET /api/chat/threads/t1': () => json(current),
      'POST /api/chat/threads/t1/messages': () => {
        current = thread([message(), message({ id: 'm2', seq: 2, text: 'x', about: { ref: REF, choice: 'A' }, status: 'running', reply: null })], 'm2');
        return json({ thread_id: 't1', message_id: 'm2', op_id: 'o', points: 0 }, 202);
      },
    });
    renderApp('/chat/t1');
    await user.click(await screen.findByRole('radio', { name: '(A) hasty' }, { timeout: 5000 }));
    await user.click(screen.getByRole('button', { name: '對答案' }));
    expect(await screen.findByText('答錯了')).toBeInTheDocument();
    await user.dblClick(screen.getByRole('button', { name: '依我的答案講解' }));
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')).toHaveLength(1));
    expect(api.callsTo('POST', '/api/chat')[0]?.body).toEqual({ text: '我選 (A)，請依我的答案講解這一題。', mode: 'explain', subject: 'english', about: { ref: REF, choice: 'A' } });
    expect(await screen.findByText('問的是上面那一題')).toBeInTheDocument();
    expect(screen.getAllByTestId('teach-card')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: '依我的答案講解' }));
    expect(api.callsTo('POST', '/api/chat')).toHaveLength(1);
  });

  it('不認得的代號不顯示題目，文字照常；別台裝置上答過的，用伺服器記的選項', async () => {
    mockApi({
      ...base,
      'GET /api/chat/threads': { threads: [], next_cursor: null },
      'GET /api/chat/threads/t1': thread([
        message({ reply: { ...reply, item_ref: 'nope' } }),
        message({ id: 'm2', seq: 2, text: '講解', about: { ref: REF, choice: 'B' }, reply: { ...reply, item_ref: undefined } }),
      ]),
    });
    renderApp('/chat/t1');
    expect(await screen.findByText('答對了', undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getAllByText('先做一題。')).toHaveLength(2);
    expect(screen.getAllByTestId('teach-card')).toHaveLength(1);
  });
});

describe('在對話裡打字追問', () => {
  const answers = (map: Record<string, string>) => (ref: string) => map[ref] ?? null;
  const OTHER = 'exam:gsat-115#2';
  const plain = { ...reply, item_ref: undefined };

  it('附哪一題：作答過的新題目 → 這一則問的題目 → 還沒作答的新題目', () => {
    expect(followUpOf([], answers({}))).toBeNull();
    expect(followUpOf([message({ reply: plain })], answers({}))).toBeNull();
    expect(followUpOf([message()], answers({}))).toEqual({ ref: REF, choice: null });
    expect(followUpOf([message()], answers({ [REF]: 'A' }))).toEqual({ ref: REF, choice: 'A' });
    const next = message({ about: { ref: REF, choice: 'A' }, reply: { ...reply, item_ref: OTHER } });
    expect(followUpOf([next], answers({}))).toEqual({ ref: REF, choice: 'A' });
    expect(followUpOf([next], answers({ [OTHER]: 'C' }))).toEqual({ ref: OTHER, choice: 'C' });
    // 換了話題之後不再附更早的題目；帶題目時沒作答、後來在卡片上作答，用後來的。
    expect(followUpOf([next, message({ id: 'm2', reply: plain })], answers({}))).toBeNull();
    expect(followUpOf([message({ about: { ref: REF, choice: null }, reply: plain })], answers({ [REF]: 'B' }))?.choice).toBe('B');
  });

  it('作答之後打字問，題目與選項跟著送；取消就不附；失敗時字留著', async () => {
    const user = userEvent.setup();
    const api = mockApi({
      ...base,
      'GET /api/chat/threads': { threads: [], next_cursor: null },
      'GET /api/chat/threads/t1': thread([message()]),
      'POST /api/chat/threads/t1/messages': () => Promise.reject(new TypeError('offline')),
    });
    renderApp('/chat/t1');
    const toggle = await screen.findByRole('checkbox', { name: /接著問這一題：115 學測・詞彙題・第 1 題/ }, { timeout: 5000 });
    expect(toggle).toBeChecked();
    await user.click(await screen.findByRole('radio', { name: '(A) hasty' }));
    await user.click(screen.getByRole('button', { name: '對答案' }));
    expect(toggle).toBeChecked();
    const box = await findBox();
    await user.type(box, '那選項 C 為什麼不行');
    await user.click(screen.getByRole('button', { name: '送出' }));
    expect(await screen.findByText(/你的問題還留在輸入框/)).toBeInTheDocument();
    expect(box).toHaveValue('那選項 C 為什麼不行');
    expect(api.callsTo('POST', '/api/chat')[0]?.body).toEqual({ text: '那選項 C 為什麼不行', mode: 'guide', subject: 'english', about: { ref: REF, choice: 'A' } });

    await user.click(toggle);
    await waitFor(() => expect(screen.getByRole('button', { name: '送出' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: '送出' }));
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')).toHaveLength(2));
    expect(api.callsTo('POST', '/api/chat')[1]?.body).not.toHaveProperty('about');
  });
});

describe('接著問的題目附不上時', () => {
  const GONE = 'bank:ai.vo.ffffff@1#1';
  const open = (messages: ChatMessage[], post: () => Response | Promise<Response>, data: Record<string, unknown> = {}) =>
    mockApi({ ...base, 'GET /api/chat/threads': { threads: [], next_cursor: null }, 'GET /api/chat/threads/t1': thread(messages), 'POST /api/chat/threads/t1/messages': post, ...data });
  const typeAndSend = async (text: string) => {
    const user = userEvent.setup();
    await user.type(await findBox(), text);
    await waitFor(() => expect(screen.getByRole('button', { name: '送出' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: '送出' }));
  };

  it('已經下架：沒有開關、寫明會直接問，送出時也不附', async () => {
    const api = open([message({ about: { ref: GONE, choice: 'A' }, reply: { ...reply, item_ref: undefined } })], () => apiError('busy', 429), { [`GET /data/bank/groups/ai.vo.ffffff@1.json`]: () => new Response('', { status: 404 }) });
    renderApp('/chat/t1');
    expect(await screen.findByText('剛才那一題現在不能附上，下一則會直接問。', undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /接著問這一題/ })).not.toBeInTheDocument();
    await typeAndSend('倒裝句怎麼用才對');
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')).toHaveLength(1));
    expect(api.callsTo('POST', '/api/chat')[0]?.body).not.toHaveProperty('about');
  });

  it('題目還在讀：先不能送，讀到之後附上', async () => {
    let release = (_: Response) => {};
    const slow = new Promise<Response>((resolve) => (release = resolve));
    const api = open([message()], () => apiError('busy', 429), { 'GET /data/exams/gsat-115.json': () => slow });
    renderApp('/chat/t1');
    await userEvent.setup().type(await findBox(), '給我一點提示');
    expect(screen.getByRole('button', { name: '送出' })).toBeDisabled();
    release(json(MINI_EXAM));
    await waitFor(() => expect(screen.getByRole('button', { name: '送出' })).toBeEnabled());
    await userEvent.setup().click(screen.getByRole('button', { name: '送出' }));
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')[0]?.body).toMatchObject({ about: { ref: REF, choice: null } }));
  });

  it('只有伺服器讀不到：取消附上，同一則再按送出就直接問', async () => {
    const user = userEvent.setup();
    const api = open([message()], () => json({ error: { code: 'assist_source_unavailable', message: 'x', reason: 'about_unavailable' } }, 409));
    renderApp('/chat/t1');
    await screen.findByRole('checkbox', { name: /接著問這一題/ }, { timeout: 5000 });
    await typeAndSend('倒裝句怎麼用才對');
    expect(await screen.findByText(/或不附題目直接問/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /接著問這一題/ })).not.toBeChecked();
    expect(await findBox()).toHaveValue('倒裝句怎麼用才對');
    await waitFor(() => expect(screen.getByRole('button', { name: '送出' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: '送出' }));
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')).toHaveLength(2));
    expect(api.callsTo('POST', '/api/chat')[0]?.body).toHaveProperty('about');
    expect(api.callsTo('POST', '/api/chat')[1]?.body).not.toHaveProperty('about');
  });
});

describe('從檢討畫面帶題目進來', () => {
  it('顯示題目與選的答案，不自動送出；選問題只填進輸入框，按送出才帶著題目送', async () => {
    const user = userEvent.setup();
    const api = mockApi({
      ...base,
      'GET /api/chat/threads': { threads: [], next_cursor: null },
      'POST /api/chat/threads': () => json({ thread_id: 't1', message_id: 'm1', op_id: 'o', points: 0 }, 202),
      'GET /api/chat/threads/t1': thread([message({ about: { ref: REF, choice: 'A' }, text: '為什麼我錯了？', status: 'running', reply: null })], 'm1'),
    });
    renderWith({ ref: REF, choice: 'A' });
    const box = await findBox();
    await user.click(await screen.findByRole('button', { name: '為什麼我錯了？' }));
    expect(box).toHaveValue('為什麼我錯了？');
    expect(screen.queryByRole('radiogroup', { name: '科目' })).not.toBeInTheDocument();
    expect(api.callsTo('POST', '/api/chat')).toHaveLength(0);
    expect(loadAttachment()).toEqual({ ref: REF, choice: 'A' });
    await user.click(screen.getByRole('button', { name: '送出' }));
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')[0]?.body).toEqual({ text: '為什麼我錯了？', mode: 'explain', subject: 'english', about: { ref: REF, choice: 'A' } }));
    expect(await screen.findByRole('heading', { level: 1, name: '詞彙' })).toBeInTheDocument();
    expect(loadAttachment()).toBeNull();
  });

  it('答對的題沒有「為什麼我錯了」；讀不到的題不能送給 AI，移除後可以', async () => {
    const user = userEvent.setup();
    const api = mockApi({ ...base, 'GET /api/chat/threads': { threads: [], next_cursor: null }, 'POST /api/chat/threads': () => apiError('busy', 429) });
    const first = renderWith({ ref: REF, choice: 'B' });
    expect(await screen.findByRole('button', { name: '講解這題' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '為什麼我錯了？' })).not.toBeInTheDocument();
    first.unmount();

    renderWith({ ref: 'exam:gsat-999#1', choice: 'B' });
    await user.type(await findBox(), '講解這一題給我聽');
    expect(await screen.findByText(/這一題現在不能用聊天問/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '送出' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: '移除這一題' }));
    await user.click(screen.getByRole('button', { name: '送出' }));
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')[0]?.body).not.toHaveProperty('about'));
  });

  it('navigation state 的形狀不對就當成沒有', () => {
    expect(aboutFromState({ chatAbout: { ref: 'x', choice: 'A' } })).toBeNull();
    expect(aboutFromState({ chatAbout: { ref: REF, choice: '<b>' } })).toEqual({ ref: REF, choice: null });
    expect(aboutFromState(null)).toBeNull();
  });
});

describe('參考我的錯題', () => {
  const entry = (over: Partial<OutcomeInput>): OutcomeEntry => ({ ...outcome(over), first: 1 });
  it('同一題只算最新一次；沒作答、先看答案、太舊、沒有答錯的大題不送', () => {
    const now = Date.now();
    const items = [
      entry({ l: '1', ok: 0, at: now - 1000 }),
      entry({ l: '1', s: 'mock', ok: 1, at: now - 5000 }),
      entry({ l: '2', ok: 1, at: now }),
      entry({ l: '3', a: null, at: now }),
      entry({ l: '4', rv: 1, at: now }),
      entry({ l: '5', at: now - 91 * 86_400_000 }),
      entry({ l: '35', sec: 'reading', ok: 1, at: now }),
    ];
    expect(weakSpotsOf(items, now)).toEqual([{ section: 'vocabulary', total: 2, wrong: 1 }]);
  });

  it('預設關閉不送；打開後寫明內容並附上，記在這台裝置；數學沒有這個開關；登出就清掉', async () => {
    const user = userEvent.setup();
    recordOutcomes([outcome(), outcome({ l: '2', ok: 1 })]);
    const api = mockApi({ ...base, 'GET /api/chat/threads': { threads: [], next_cursor: null }, 'POST /api/chat/threads': () => apiError('busy', 429) });
    const first = renderApp('/chat');
    const box = await findBox();
    // 開關收在設定面板裡，輸入框上面那一行寫出現在的設定。
    const openSettings = async (line: string) => user.click(await screen.findByRole('button', { name: `聊天設定：${line}` }, { timeout: 5000 }));
    const done = () => user.click(screen.getByRole('button', { name: '完成' }));
    await openSettings('英文・引導・不參考錯題');
    expect(screen.getByRole('checkbox', { name: /參考我的錯題/ })).not.toBeChecked();
    await done();
    await user.type(box, '假設語氣怎麼用');
    await user.click(screen.getByRole('button', { name: '送出' }));
    await screen.findByText(/請等前一個/);
    expect(api.callsTo('POST', '/api/chat')[0]?.body).not.toHaveProperty('weak');

    await openSettings('英文・引導・不參考錯題');
    await user.click(screen.getByRole('checkbox', { name: /參考我的錯題/ }));
    expect(screen.getByText(/詞彙題作答 2 題、答錯 1 題/)).toBeInTheDocument();
    await done();
    await user.click(screen.getByRole('button', { name: '送出' }));
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')).toHaveLength(2));
    expect(api.callsTo('POST', '/api/chat')[1]?.body).toMatchObject({ weak: [{ section: 'vocabulary', total: 2, wrong: 1 }] });

    await openSettings('英文・引導・參考錯題');
    await user.click(screen.getByRole('radio', { name: '數學' }));
    expect(screen.queryByRole('checkbox', { name: /參考我的錯題/ })).not.toBeInTheDocument();
    await done();
    await waitFor(() => expect(screen.getByRole('button', { name: '送出' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: '送出' }));
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')).toHaveLength(3));
    expect(api.callsTo('POST', '/api/chat')[2]?.body).not.toHaveProperty('weak');
    await openSettings('數學・引導');
    await user.click(screen.getByRole('radio', { name: '英文' }));
    await done();
    first.unmount();

    renderApp('/chat');
    await openSettings('英文・引導・參考錯題');
    expect(screen.getByRole('checkbox', { name: /參考我的錯題/ })).toBeChecked();
    clearLocalWritingData();
    expect(loadWeakOn('u-self')).toBe(false);
  });

  it('換了人就當成沒打開', () => {
    saveWeakOn('a', true);
    expect(loadWeakOn('a')).toBe(true);
    expect(loadWeakOn('b')).toBe(false);
    expect(loadWeakOn(null)).toBe(false);
  });
});

it.each([
  ['chat_budget_day', '今天的聊天額度用完了，明天再來；查單字和找練習照常。'],
  ['chat_budget_month', '這個月的聊天額度用完了，下個月再來；查單字和找練習照常。'],
])('額度用完（%s）：說明什麼時候再來，字留著', async (reason, text) => {
  const user = userEvent.setup();
  mockApi({
    ...base,
    'GET /api/chat/threads': { threads: [], next_cursor: null },
    'POST /api/chat/threads': () => json({ error: { code: 'site_budget', message: 'x', reason } }, 503),
  });
  renderApp('/chat');
  const box = await findBox();
  await screen.findByRole('button', { name: '聊天設定：英文・引導・不參考錯題' });
  await user.type(box, '假設語氣怎麼用');
  await user.click(screen.getByRole('button', { name: '送出' }));
  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(box).toHaveValue('假設語氣怎麼用');
});

it('同時太多人在用：請稍等再送，不說今天用完，也不說是自己的任務', async () => {
  const user = userEvent.setup();
  mockApi({
    ...base,
    'GET /api/chat/threads': { threads: [], next_cursor: null },
    'POST /api/chat/threads': () => json({ error: { code: 'busy', message: 'x', reason: 'chat_busy' } }, 429),
  });
  renderApp('/chat');
  const box = await findBox();
  await screen.findByRole('button', { name: '聊天設定：英文・引導・不參考錯題' });
  await user.type(box, '假設語氣怎麼用');
  await user.click(screen.getByRole('button', { name: '送出' }));
  expect(await screen.findByText('現在很多人在用聊天，請等一下再送出；查單字和找練習照常。')).toBeInTheDocument();
  expect(screen.queryByText(/額度用完/)).not.toBeInTheDocument();
  expect(box).toHaveValue('假設語氣怎麼用');
});

it('刪除別段對話：焦點移到下一列，沒有下一列就到上一列、最後是列表；都唸「已刪除對話」', async () => {
  const user = userEvent.setup();
  const row = (id: string) => ({ id, title: `對話${id}`, subject: 'english', rounds: 1, updated_at: 1 });
  mockApi({
    ...base,
    'GET /api/chat/threads': { threads: ['a', 'b', 'c'].map(row), next_cursor: null },
    ...Object.fromEntries(['a', 'b', 'c'].map((id) => [`DELETE /api/chat/threads/${id}`, () => new Response(null, { status: 204 })])),
  });
  renderApp('/chat');
  await findBox();
  const toggle = screen.queryByRole('button', { name: '對話列表' });
  if (toggle) await user.click(toggle);
  const remove = async (id: string) => {
    await user.click(await screen.findByRole('button', { name: `刪除「對話${id}」` }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '刪除對話' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getAllByRole('status').some((s) => s.textContent === '已刪除對話。')).toBe(true);
  };
  await remove('b');
  expect(screen.getByRole('link', { name: /對話c/ })).toHaveFocus();
  await remove('c');
  expect(screen.getByRole('link', { name: /對話a/ })).toHaveFocus();
  await remove('a');
  expect(document.activeElement).toHaveTextContent('還沒有對話。');
  expect(document.activeElement).not.toBe(document.body);
});

it('從作答卡送出時沒收到回應：不說字留在輸入框，按鈕可以再按', async () => {
  const user = userEvent.setup();
  mockApi({
    ...base,
    'GET /api/chat/threads': { threads: [], next_cursor: null },
    'GET /api/chat/threads/t1': thread([message()]),
    'POST /api/chat/threads/t1/messages': () => Promise.reject(new TypeError('offline')),
  });
  renderApp('/chat/t1');
  await user.click(await screen.findByRole('radio', { name: '(A) hasty' }, { timeout: 5000 }));
  await user.click(screen.getByRole('button', { name: '對答案' }));
  await user.click(screen.getByRole('button', { name: '依我的答案講解' }));
  expect(await screen.findByText(/沒有收到伺服器的回應。請先看這段對話/)).toBeInTheDocument();
  expect(await findBox()).toHaveValue('');
  await waitFor(() => expect(screen.getByRole('button', { name: '依我的答案講解' })).toBeEnabled());
});

it('刪除對話與登出都會清掉作答', async () => {
  const user = userEvent.setup();
  mockApi({
    ...base,
    'GET /api/chat/threads': { threads: [{ id: 't1', title: '詞彙', subject: 'english', rounds: 1, updated_at: 1 }], next_cursor: null },
    'GET /api/chat/threads/t1': thread([message()]),
    'DELETE /api/chat/threads/t1': () => new Response(null, { status: 204 }),
  });
  renderApp('/chat/t1');
  await user.click(await screen.findByRole('radio', { name: '(A) hasty' }, { timeout: 5000 }));
  await user.click(screen.getByRole('button', { name: '對答案' }));
  expect(window.localStorage.getItem(TEACH_ANSWERS_KEY)).toContain('t1');
  if (!screen.queryByRole('button', { name: '刪除「詞彙」' })) await user.click(screen.getByRole('button', { name: '對話列表' }));
  await user.click(screen.getByRole('button', { name: '刪除「詞彙」' }));
  await user.click(within(screen.getByRole('dialog', { name: '刪除這段對話？' })).getByRole('button', { name: '刪除對話' }));
  await waitFor(() => expect(window.localStorage.getItem(TEACH_ANSWERS_KEY) ?? '').not.toContain('t1'));
  // 刪掉正在看的對話：回到新對話，焦點在標題、唸出結果。
  expect(await screen.findByRole('heading', { level: 1, name: '學習聊天' })).toHaveFocus();
  await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent === '已刪除對話。')).toBe(true));

  window.localStorage.setItem(TEACH_ANSWERS_KEY, 'x');
  act(() => clearLocalWritingData());
  expect(window.localStorage.getItem(TEACH_ANSWERS_KEY)).toBeNull();
});

it('自組卷：卷面題號與對調過的選項換回題庫原本的那一題', () => {
  const paper = fakeBankPaper();
  const abouts = bankPaperAbouts(paper);
  const byLabel = new Map(paper.exam.sections.flatMap((s) => s.groups.flatMap((g) => g.questions.map((q) => [q.label, q] as const))));
  let swapped = 0;
  for (const slot of bankSlotMappings(paper)) {
    const file = paper.source.files[slot.key]!;
    if (!('group' in file)) throw new Error('不是題組檔');
    for (const { label, display } of slot.questions) {
      const shown = byLabel.get(display)!;
      const original = file.group.questions.find((q) => q.label === label)!;
      const about = abouts.get(display);
      if (!['vocabulary', 'cloze', 'reading'].includes(slot.section)) {
        expect(about, display).toBeUndefined();
        continue;
      }
      if (shown.mode !== 'single_choice' || original.mode !== 'single_choice') throw new Error('不是單選');
      if (slot.swap?.[0] === label) swapped += 1;
      // 每一個選項：卷面上那個字母的文字，要等於原題換回來的字母的文字。
      for (const [letter, text] of Object.entries(shown.options ?? {})) {
        const back = about?.(letter);
        expect(back?.ref).toBe(`bank:${slot.key}#${original.no}`);
        expect(original.options?.[back!.choice as 'A']?.replace(/\d+/g, '')).toBe(text?.replace(/\d+/g, ''));
      }
      expect(about?.(shown.answer)?.choice).toBe(original.answer);
      expect(about?.(undefined)?.choice).toBeNull();
    }
  }
  expect(swapped).toBeGreaterThan(0);

  const masked = { ...paper, source: { ...paper.source, files: Object.fromEntries(Object.entries(paper.source.files).map(([k, f]) => [k, 'group' in f ? { ...f, masked: true as const } : f])) } };
  expect(bankPaperAbouts(masked).size).toBe(0);
});

describe('手機的聊天設定鈕（SettingsButton compact）', () => {
  it('參考我的錯題打開時，旁邊一直寫著「參考錯題」；關閉時只有圖示', () => {
    const { rerender } = render(<SettingsButton compact weak text="英文・引導・參考錯題" onOpen={() => {}} />);
    expect(screen.getByText('參考錯題')).toHaveClass('lg:hidden');
    rerender(<SettingsButton compact weak={false} text="英文・引導・不參考錯題" onOpen={() => {}} />);
    expect(screen.queryByText('參考錯題')).not.toBeInTheDocument();
  });
});
