/** 聊天裡的家教：索引還沒載好就送出、帶著單元題來問、追問時題目還在。 */
import type { ChatAbout, ChatMessage, FeaturesResponse } from '@gsat/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App';
import { clearDataCache } from '../../data/client';
import { SessionProvider } from '../../lib/api';
import { FEATURES_ON, json, mockApi, renderApp, signedInMe } from '../account/testing';
import { ITEMS, tutorFetch } from '../tutor/testFixtures';
import { STUDY_PREVIEW_KEY } from '../study/open';
import { clearRecords } from '../tutor/store';
import { pointAbout } from './components/LocalTutor';
import { claimSession, resetChatSession } from './lib/session';

const ON: FeaturesResponse = { ...FEATURES_ON, chat: true, tutor: true };
const APPROVED = signedInMe({ user: { ai_status: 'approved' } });
const OUT = { user: null, consent_versions: {} };
const data = (file: string) => tutorFetch()(`/data/units/${file}`) as object;
const files = {
  'GET /data/units/index.json': data('index.json'),
  'GET /data/units/terms.json': data('terms.json'),
  'GET /data/units/ma/exp_log/review.json': data('ma/exp_log/review.json'),
  'GET /data/units/ma/exp_log/bank.json': data('ma/exp_log/bank.json'),
};
const Q = ITEMS[0]!;
const about: ChatAbout = { ref: Q.ref, choice: '1', rev: Q.rev };
const LAST = '先看底數。';
const message = (over: Partial<ChatMessage> = {}): ChatMessage => ({ id: 'm1', seq: 1, text: '請依我的答案講解這一題。', mode: 'explain', about, status: 'done', reply: { reply: LAST, chips: [], links: [], off_topic: false }, failure: null, created_at: 1, ...over }) as ChatMessage;
const thread = (messages: ChatMessage[], pending: string | null = null) => ({ id: 't1', title: '指數', subject: 'math', rounds: messages.length, updated_at: 1, pending, messages });
const box = () => screen.findByRole('textbox', { name: '輸入問題' }, { timeout: 5000 });
const send = () => screen.getByRole('button', { name: /送出|查詢中/ });
function open(state: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/chat', state }]}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  clearRecords(false);
  localStorage.setItem(STUDY_PREVIEW_KEY, '1');
});
afterEach(() => {
  resetChatSession();
  claimSession(null);
  clearDataCache();
});

it('問單元裡的一個詞：先講標題寫到它的重點，沒有才是第一個', () => {
  const points = [{ title: '指數律：底數相同' }, { title: '一般底的對數' }, { title: '對數就是次方' }];
  expect(pointAbout(points, '對數')).toBe(points[2]);
  expect(pointAbout(points, '真數')).toBe(points[0]);
  expect(pointAbout(points, undefined)).toBe(points[0]);
});

describe('索引還沒載好就送出', () => {
  /** terms.json 等到 release 才回。 */
  function slow(fail = false) {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const api = mockApi({
      ...files,
      'GET /api/features': ON,
      'GET /api/me': APPROVED,
      'GET /api/chat/threads': { threads: [], next_cursor: null },
      'POST /api/chat/threads': () => json({ thread_id: 't1', message_id: 'm1', op_id: 'o', points: 0 }, 202),
      'GET /api/chat/threads/t1': thread([message({ about: undefined })]),
      'GET /data/units/terms.json': async () => {
        await gate;
        return fail ? new Response('', { status: 500 }) : json(files['GET /data/units/terms.json']);
      },
    });
    return { api, release };
  }
  it('站內答得了的：等索引，不送 AI；等的時候寫「查詢中」，字還在', async () => {
    const user = userEvent.setup();
    const { api, release } = slow();
    renderApp('/chat');
    await user.type(await box(), '出一題指數與對數');
    await waitFor(() => expect(send()).toBeEnabled());
    await user.click(send());
    expect(await screen.findByRole('button', { name: '查詢中…' })).toBeDisabled();
    expect(await box()).toHaveValue('出一題指數與對數');
    await act(async () => release());
    expect(await screen.findByTestId('tutor-card', undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(await box()).toHaveValue('');
    expect(api.callsTo('POST', '/api/chat')).toHaveLength(0);
  });
  it('站內答不了的：等到索引再送給 AI，只送一次', async () => {
    const user = userEvent.setup();
    const { api, release } = slow();
    renderApp('/chat');
    await user.type(await box(), '為什麼指數律底數要一樣');
    await waitFor(() => expect(send()).toBeEnabled());
    await user.click(send());
    expect(api.callsTo('POST', '/api/chat')).toHaveLength(0);
    await act(async () => release());
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')).toHaveLength(1));
  });
  it('索引讀不到：要題目的不送 AI，請學生再按一次；問觀念的照常請 AI', async () => {
    const user = userEvent.setup();
    const { api, release } = slow(true);
    release();
    renderApp('/chat');
    await user.type(await box(), '出一題機率');
    await waitFor(() => expect(send()).toBeEnabled());
    await user.click(send());
    expect(await screen.findByText(/題目還沒載好，請再按一次送出/)).toBeInTheDocument();
    expect(await box()).toHaveValue('出一題機率');
    expect(api.callsTo('POST', '/api/chat')).toHaveLength(0);
    await user.clear(await box());
    await user.type(await box(), '為什麼指數律底數要一樣');
    await user.click(send());
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')).toHaveLength(1));
  });
});

describe('帶著單元題來問', () => {
  const base = { ...files, 'GET /api/features': ON, 'GET /api/chat/threads': { threads: [], next_cursor: null } };
  it('沒登入：登入的按鈕在題目上面，沒有按了也沒用的「給我提示」；題目收成一行，可以展開', async () => {
    const user = userEvent.setup();
    mockApi({ ...base, 'GET /api/me': OUT });
    open({ chatAbout: about });
    const section = (await screen.findByRole('heading', { name: '要問的題目' }, { timeout: 5000 })).closest('section')!;
    const login = await within(section).findByRole('link', { name: '用 Google 登入' });
    const fold = await within(section).findByText('題目：');
    expect(login.compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole('link', { name: '用 Google 登入' }).filter((l) => section.contains(l))).toHaveLength(1);
    expect(screen.queryByRole('button', { name: '給我提示' })).toBeNull();
    expect(screen.queryByRole('button', { name: '講解這題' })).toBeNull();
    const details = fold.closest('details')!;
    expect(details.open).toBe(false);
    await user.click(fold);
    expect(details.open).toBe(true);
  });
  it('核准的學生：有「給我提示」，送出時帶題目、選項與版本', async () => {
    const user = userEvent.setup();
    const api = mockApi({ ...base, 'GET /api/me': APPROVED, 'POST /api/chat/threads': () => json({ thread_id: 't1', message_id: 'm1', op_id: 'o', points: 0 }, 202), 'GET /api/chat/threads/t1': thread([message()]) });
    open({ chatAbout: about });
    await user.click(await screen.findByRole('button', { name: '給我提示' }, { timeout: 5000 }));
    await user.click(send());
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')[0]?.body).toMatchObject({ text: '給我提示', subject: 'math', about }));
  });
  it('題目改過了：不拿舊的選擇去對，說找不到、不能送', async () => {
    mockApi({ ...base, 'GET /api/me': APPROVED });
    open({ chatAbout: { ...about, rev: 'ffffffff' } });
    expect(await screen.findByText(/這一題已經換掉或找不到了/, undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '給我提示' })).toBeNull();
  });
  it('對話裡題目收成一行；打字追問會再附同一題，可以取消', async () => {
    const user = userEvent.setup();
    const api = mockApi({ ...base, 'GET /api/me': APPROVED, 'GET /api/chat/threads/t1': thread([message()]), 'POST /api/chat/threads/t1/messages': () => json({ thread_id: 't1', message_id: 'm2', op_id: 'o', points: 0 }, 202) });
    renderApp('/chat/t1');
    expect((await screen.findByText('題目：', undefined, { timeout: 5000 })).closest('details')!.open).toBe(false);
    expect(await screen.findByRole('checkbox', { name: /接著問這一題：數學A・指數與對數/ })).toBeChecked();
    await user.type(await box(), '再講一次第一步');
    await user.click(send());
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')[0]?.body).toMatchObject({ text: '再講一次第一步', about }));
  });
  it('多選的追問：選過的選項一起附上', async () => {
    const user = userEvent.setup();
    const multi: ChatAbout = { ref: Q.ref, choice: null, answer: ['1', '3'], rev: Q.rev };
    const api = mockApi({ ...base, 'GET /api/me': APPROVED, 'GET /api/chat/threads/t1': thread([message({ about: multi })]), 'POST /api/chat/threads/t1/messages': () => json({ thread_id: 't1', message_id: 'm2', op_id: 'o', points: 0 }, 202) });
    renderApp('/chat/t1');
    expect(await screen.findByRole('checkbox', { name: /題目與你的答案會一起送出/ }, { timeout: 5000 })).toBeChecked();
    await user.type(await box(), '為什麼不選 2');
    await user.click(send());
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')[0]?.body).toMatchObject({ about: multi }));
  });
});
