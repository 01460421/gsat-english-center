/** 聊天頁的純函式與元件：回覆的標記、可不可以用 AI、沒有 AI 時不丟字、中文輸入法的 Enter。 */
import type { FeaturesResponse } from '@gsat/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FEATURES_ON, apiError, json, mockApi, renderApp, signedInMe } from '../account/testing';
import { clearDataCache } from '../../data/client';
import { ApiRequestError } from '../../lib/api';
import { setDesktopViewport } from '../../test/viewport';
import { AiExchange } from './components/parts';
import { RichText, parseBlocks, parseInline } from './components/RichText';
import { chatAccessOf } from './lib/access';
import { chatErrorMessage, chatQuotaPeriodOf } from './lib/errors';
import { claimSession, resetChatSession } from './lib/session';

const SOURCES = import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true });

const CHAT_ON: FeaturesResponse = { ...FEATURES_ON, chat: true };
const APPROVED = signedInMe({ user: { ai_status: 'approved' } });
const LIST = { threads: [], next_cursor: null };
const VOCAB = { version: 't', count: 1, entries: [{ id: 'affect|v.|2', word: 'affect', level: 2, pos: ['v.'], zh: '影響, 感動', cefr: null, exam_total: 0, exam_answer: 0 }] };

afterEach(() => {
  resetChatSession();
  claimSession(null);
  clearDataCache();
});

describe('回覆的標記', () => {
  it('分段、條列、段內換行', () => {
    expect(parseBlocks('一\n二\n\n三\n- a\n- b\n四')).toEqual([
      { kind: 'p', text: '一\n二' },
      { kind: 'p', text: '三' },
      { kind: 'ul', items: ['a', 'b'] },
      { kind: 'p', text: '四' },
    ]);
  });
  it('粗體裡的公式；價錢與沒有成對的符號原樣', () => {
    expect(parseInline('先 **看 $x^2$** 再')).toEqual([
      { kind: 'text', text: '先 ', bold: false },
      { kind: 'text', text: '看 ', bold: true },
      { kind: 'math', text: 'x^2', bold: true },
      { kind: 'text', text: ' 再', bold: false },
    ]);
    for (const s of ['一個 $5 和一個 $10', '花了 $5，剩 $3', '**沒收尾', 'a * b']) expect(parseInline(s)).toEqual([{ kind: 'text', text: s, bold: false }]);
  });
  it('HTML 只是文字', () => {
    const { container } = render(<RichText text={'<img src=x onerror=alert(1)> **好**'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container).toHaveTextContent('<img src=x onerror=alert(1)> 好');
  });
});

it('等待秒數從送出的時間算起；時鐘比伺服器慢時不會是負的', () => {
  const now = Math.floor(Date.now() / 1000);
  const waiting = (created_at: number) => {
    const { container, unmount } = render(
      <AiExchange message={{ id: 'm', seq: 1, text: 'q', mode: 'guide', status: 'running', reply: null, failure: null, created_at }} poll={{ slow: false, trouble: false, stopped: false }} onRetry={null} onChip={null} />,
    );
    const seconds = Number(/已等 (\d+) 秒/.exec(container.textContent ?? '')?.[1]);
    unmount();
    return seconds;
  };
  expect(waiting(now - 30)).toBeGreaterThanOrEqual(30);
  expect(waiting(now - 30)).toBeLessThan(35);
  expect(waiting(now + 100)).toBe(0);
});

describe('可不可以請 AI 講解', () => {
  const state = (f: FeaturesResponse, me: Parameters<typeof chatAccessOf>[1], rounds = 0) => chatAccessOf(f, me, false, rounds).state;
  it('開關沒開時不請學生登入或申請；管理員預覽可以用', () => {
    expect(state(FEATURES_ON, { user: null })).toBe('closed');
    expect(state(FEATURES_ON, APPROVED)).toBe('closed');
    expect(state(FEATURES_ON, { ...APPROVED, chat_preview: true })).toBe('ready');
  });
  it('各種不能用的原因', () => {
    expect(state(CHAT_ON, { user: null })).toBe('signed_out');
    expect(state(CHAT_ON, signedInMe())).toBe('apply');
    expect(state({ ...CHAT_ON, aiPaused: true }, APPROVED)).toBe('paused');
    expect(state(CHAT_ON, APPROVED, 19)).toBe('ready');
    expect(state(CHAT_ON, APPROVED, 20)).toBe('full');
  });
});

describe('聊天頁', () => {
  it('沒登入：查單字不用登入；要用 AI 的問題說明要登入，字留在輸入框', async () => {
    const user = userEvent.setup();
    const api = mockApi({ 'GET /api/features': CHAT_ON, 'GET /api/me': { user: null }, 'GET /data/vocab/index.json': VOCAB });
    renderApp('/chat');
    const box = await screen.findByRole('textbox', { name: '輸入問題' }, { timeout: 5000 });
    await user.type(box, 'affect 是什麼意思');
    await user.click(screen.getByRole('button', { name: '查單字' }));
    expect(await screen.findByText('影響, 感動')).toBeInTheDocument();
    expect(screen.getByText('本站資料')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /請 AI 講解/ })).not.toBeInTheDocument();

    await user.type(box, '假設語氣怎麼用');
    await user.click(screen.getByRole('button', { name: '送出' }));
    expect(await screen.findByRole('link', { name: '用 Google 登入' })).toHaveAttribute('href', '/auth/google/start?next=%2Fchat');
    expect(box).toHaveValue('假設語氣怎麼用');
    expect(api.calls.filter((c) => c.path.startsWith('/api/chat'))).toEqual([]);
  });

  it('字表沒有的字不會自動送給 AI；送出失敗時把問題放回輸入框', async () => {
    const user = userEvent.setup();
    const api = mockApi({
      'GET /api/features': CHAT_ON,
      'GET /api/me': APPROVED,
      'GET /api/chat/threads': LIST,
      'POST /api/chat/threads': () => apiError('busy', 429),
      'GET /data/vocab/index.json': VOCAB,
    });
    renderApp('/chat');
    const box = await screen.findByRole('textbox', { name: '輸入問題' }, { timeout: 5000 });
    await user.type(box, 'qwerty 是什麼意思');
    await user.click(screen.getByRole('button', { name: '查單字' }));
    const ask = await screen.findByRole('button', { name: '請 AI 講解' });
    expect(api.callsTo('POST', '/api/chat')).toHaveLength(0);
    await user.click(ask);
    expect(await screen.findByText('請等前一個 AI 任務完成再送出。')).toBeInTheDocument();
    expect(box).toHaveValue('qwerty 是什麼意思');
    expect(api.callsTo('POST', '/api/chat')[0]?.body).toEqual({ text: 'qwerty 是什麼意思', mode: 'guide', subject: 'english' });
  });

  it('沒有開放 AI：不提 AI、範例都是本站資料能回答的；連按兩個範例仍能還原自己打的字；每次查詢都唸得到；科目重新開啟還在', async () => {
    const user = userEvent.setup();
    mockApi({ 'GET /api/features': FEATURES_ON, 'GET /api/me': { user: null }, 'GET /data/vocab/index.json': VOCAB });
    const first = renderApp('/chat');
    const box = await screen.findByRole('textbox', { name: '輸入問題' }, { timeout: 5000 });
    const examples = screen.getByRole('list', { name: /可以這樣問/ });
    expect(within(examples).getAllByRole('button').map((b) => b.textContent)).toEqual(['affect 是什麼意思', '哪裡可以練閱讀測驗', '哪裡可以練物理']);
    expect(screen.queryByText(/請 AI 講解/)).not.toBeInTheDocument();

    await user.type(box, '我自己打的');
    await user.click(within(examples).getByRole('button', { name: 'affect 是什麼意思' }));
    await user.click(within(examples).getByRole('button', { name: '哪裡可以練閱讀測驗' }));
    await user.click(screen.getByRole('button', { name: '還原剛才打的字' }));
    expect(box).toHaveValue('我自己打的');

    const live = screen.getAllByRole('status').find((el) => el.classList.contains('sr-only') && el.closest('main'))!;
    const spoken: Element[] = [];
    for (let i = 0; i < 2; i += 1) {
      await user.clear(box);
      await user.type(box, 'affect');
      await user.click(screen.getByRole('button', { name: '查單字' }));
      await waitFor(() => expect(screen.getAllByTestId('chat-local')).toHaveLength(i + 1));
      await waitFor(() => expect(live).toHaveTextContent('affect：影響, 感動'));
      spoken.push(live.firstElementChild!);
    }
    expect(spoken[0]).not.toBe(spoken[1]);

    // 科目收在設定面板裡；AI 沒開放時那一行只寫科目，面板裡也不提 AI。
    await user.click(screen.getByRole('button', { name: '聊天設定：英文' }));
    const sheet = screen.getByRole('dialog', { name: '聊天設定' });
    expect(sheet).not.toHaveTextContent('AI');
    await user.click(within(sheet).getByRole('radio', { name: '數學' }));
    first.unmount();
    renderApp('/chat');
    await user.click(await screen.findByRole('button', { name: '聊天設定：數學' }, { timeout: 5000 }));
    expect(screen.getByRole('radio', { name: '數學' })).toBeChecked();
  });

  it('桌機的 Enter 送出；選字中的 Enter 與 Shift＋Enter 不送', async () => {
    setDesktopViewport();
    // happy-dom 沒有 pointer: fine：只改這一個查詢。
    const original = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => (q === '(pointer: fine)' ? original('all') : original(q)));
    const accepted = { thread_id: 't1', message_id: 'm1', op_id: 'o1', points: 0 };
    const api = mockApi({
      'GET /api/features': CHAT_ON,
      'GET /api/me': APPROVED,
      'GET /api/chat/threads': LIST,
      'POST /api/chat/threads': () => json(accepted, 202),
      'GET /api/chat/threads/t1': {
        id: 't1', title: '假設語氣', subject: 'english', rounds: 0, updated_at: 1, pending: 'm1',
        messages: [{ id: 'm1', seq: 1, text: '假設語氣怎麼用', mode: 'guide', status: 'running', reply: null, failure: null, created_at: 1 }],
      },
    });
    renderApp('/chat');
    const box = await screen.findByRole('textbox', { name: '輸入問題' }, { timeout: 5000 });
    fireEvent.change(box, { target: { value: '假設語氣怎麼用' } });
    await screen.findByRole('button', { name: '送出' });
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(box, { key: 'Enter', keyCode: 229 });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(api.callsTo('POST', '/api/chat')).toHaveLength(0);
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(api.callsTo('POST', '/api/chat')).toHaveLength(1));
    expect(await screen.findByRole('heading', { level: 1, name: '假設語氣' })).toBeInTheDocument();
    expect(screen.getByText(/已等 \d+ 秒/)).toBeInTheDocument();
  });
});

it('送出的錯誤：輪數滿了、額度用完；都不提點數', () => {
  const err = (code: 'assist_limit' | 'site_budget' | 'busy' | 'quota_day' | 'quota_month', reason?: string) => new ApiRequestError(429, code, '', { reason: reason ?? null });
  expect(chatErrorMessage(err('assist_limit', 'rounds_per_thread'), 'send')).toContain('請開新對話');
  expect(chatQuotaPeriodOf(err('site_budget'))).toBe('day');
  expect(chatQuotaPeriodOf(err('site_budget', 'chat_budget_month'))).toBe('month');
  expect(chatQuotaPeriodOf(err('quota_day'))).toBe('day');
  expect(chatQuotaPeriodOf(err('busy'))).toBeNull();
  expect(chatErrorMessage(new ApiRequestError(429, 'rate_limited', '', { reason: 'chat_refunds' }), 'send')).toContain('明天再來');
  expect(chatErrorMessage(new ApiRequestError(409, 'assist_source_unavailable', '', { reason: 'about_unavailable' }), 'send')).toContain('讀不到這一題');
  expect(chatQuotaPeriodOf(new TypeError('offline'))).toBeNull();
});

it('畫面不提點數', () => {
  const visible = Object.entries(SOURCES).map(([f, s]) => [f, s.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')] as const);
  expect(visible.filter(([, s]) => /點數|扣點|\d 點|POINTS/.test(s)).map(([f]) => f)).toEqual([]);
});

it('登入過期不清輸入框的字；換成另一個人才清', () => {
  claimSession('a');
  expect(claimSession(null)).toBe('left');
  expect(claimSession('a')).toBe('same');
  expect(claimSession('b')).toBe('switched');
});

it('文案不出現官方考試機構與 AI 模型的名稱', () => {
  expect(Object.keys(SOURCES)).toContain('./ChatPage.tsx');
  const hits = Object.entries(SOURCES).filter(([, s]) => /大考中心|CEEC|\b(?:claude|anthropic|sonnet|opus|haiku|gpt|gemini)\b/i.test(s));
  expect(hits.map(([f]) => f)).toEqual([]);
});
