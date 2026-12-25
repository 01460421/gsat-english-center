/** 今天的複習這一頁（docs/design/one-study.md §3、§7.2 的 10）：空的、考試期間、升級、回想、重新整理、換日、讀不到、只確認一個單元。 */
import type { TutorItem } from '@gsat/shared';
import { act, cleanup, configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { FEATURES_ON, mockApi, renderApp } from '../account/testing';
import { statusIn } from '../tutor/catalog';
import { prefsOf, readRecord, recordsNow, reloadTutorStore, writePrefs, writeRecord } from '../tutor/store';
import { resetSync } from '../tutor/sync';
import { ITEMS, makeItem, REVIEW, tutorFetch } from '../tutor/testFixtures';
import { resetLibraryForTests } from '../library/store';
import { LIBRARY_KEY, OWNER_KEY, TODAY_KEY } from './owner';
import { readToday } from './today';

configure({ asyncUtilTimeout: 15_000 });
vi.setConfig({ testTimeout: 60_000 });

const TODAY = '2026-12-24';
const UNIT = { subject: 'ma', unit: 'exp_log' } as const;
const SELF = { subject: 'zw', unit: 'zw_essay' } as const;
const at = (day: string) => vi.setSystemTime(Date.parse(`${day}T04:00:00Z`));
let over: Record<string, unknown> = {};
const bank = (items: readonly TutorItem[]) => ({ subject: 'ma', unit: 'exp_log', items, solved: [] });

function open(path = '/review/today') {
  mockApi({ 'GET /api/features': FEATURES_ON, 'GET /api/me': { user: null } });
  const viaApi = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.includes('/data/')) return viaApi(input, init);
    const body = tutorFetch(over)(url);
    return body === undefined ? new Response('x', { status: 404 }) : new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return renderApp(path);
}
/** use() 等資料時，測試環境要在 act 裡等到載完才會重畫。 */
const press = (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) =>
  act(async () => {
    await user.click(screen.getByRole('button', { name }));
    await new Promise((r) => setTimeout(r, 30));
  });
const begin = async (user: ReturnType<typeof userEvent.setup>) => {
  await waitFor(() => expect(screen.getByRole('button', { name: /^(開始，約|再) \d+ 分鐘$/ })).not.toHaveAttribute('aria-disabled', 'true'));
  await press(user, /^(開始，約|再) \d+ 分鐘$/);
  return screen.findByTestId('tutor-card');
};
const card = () => screen.getByTestId('tutor-card');
const answer = async (user: ReturnType<typeof userEvent.setup>, key: string) => {
  await user.click(within(card()).getByRole('radio', { name: new RegExp(`選項${key}`) }));
  await user.click(within(card()).getByRole('button', { name: '對答案' }));
};
const scheduleUnit = (due: string, unit = 'ma/exp_log') => writeRecord('unit', unit, { stage: 0, due, seen: [] });
const miss = (n: number, due = TODAY) => {
  const ref = ITEMS[n]!.ref;
  writeRecord('item', ref, { unit: { ...UNIT }, skill: 'logs', stage: 0, due, seen: [ref], mistake: null });
  return ref;
};

beforeEach(() => {
  over = {};
  vi.useFakeTimers({ toFake: ['Date'] });
  at(TODAY);
  localStorage.clear();
  resetLibraryForTests();
  reloadTutorStore();
  resetSync();
});
afterEach(() => {
  clearDataCache();
  vi.useRealTimers();
});

describe('沒有要做的', () => {
  it('第一天：說怎麼排進來，連到選單元', async () => {
    open();
    expect(await screen.findByText('今天沒有要複習的。做完單元練習，或在單元頁按「排進複習」，隔天就會排進來。')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('link', { name: '選一個單元' })).toHaveAttribute('href', '/review');
    expect(within(screen.getByRole('main')).getByRole('link', { name: /單字/ })).toHaveAttribute('href', '/words?tab=study');
  });
  it('排過的寫下一次是哪一天、哪個單元', async () => {
    scheduleUnit('2026-12-27');
    open();
    expect(await screen.findByText('今天沒有要複習的。下一次是 12 月 27 日（日），指數與對數。')).toBeInTheDocument();
  });
  it('考試期間不排，考完隔天恢復', async () => {
    writePrefs({ exam: 'gsat', exam_year: 116 });
    scheduleUnit('2027-01-10');
    miss(0, '2027-01-10');
    at('2027-01-23');
    open();
    expect(await screen.findByText('考試這幾天不排複習，考完再繼續。')).toBeInTheDocument();
    expect(screen.getByText(/考完再複習・已過 0／4 次/)).toBeInTheDocument();
    expect(screen.queryByText(/今天複習/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^開始/ })).not.toBeInTheDocument();
    cleanup();
    at('2027-01-25');
    open();
    expect(await screen.findByRole('button', { name: /^開始，約/ })).toBeInTheDocument();
  });
});

describe('國文專區的字詞卡', () => {
  const cards = (n: number, due: string) =>
    localStorage.setItem(LIBRARY_KEY, JSON.stringify({ cards: Object.fromEntries(Array.from({ length: n }, (_, i) => [`idiom-${i}`, { kind: 'idioms', stage: 0, due }])) }));
  const link = () => screen.findByRole('link', { name: /^複習國文字詞卡 \d+ 張$/ });
  it('有到期的多一行，和單字一樣連過去做；不說今天沒有要複習的；一次最多一輪', async () => {
    cards(45, TODAY);
    open();
    expect(await link()).toHaveAttribute('href', '/zh/cards?k=due');
    expect(await link()).toHaveTextContent('複習國文字詞卡 30 張');
    expect(screen.getByText('今天還有國文字詞卡要複習。')).toBeInTheDocument();
    expect(screen.queryByText(/今天沒有要複習的/)).toBeNull();
  });
  it('單元也有到期的：寫在同一行，單元那一輪還是主要的按鈕', async () => {
    scheduleUnit(TODAY);
    cards(3, TODAY);
    open();
    await waitFor(() => expect(screen.getByTestId('today-line')).toHaveTextContent(/單元 2 題.*國文字詞卡 3 張/));
    expect(await link()).toBeInTheDocument();
  });
  it('還沒到期、考試期間、紀錄是別人的：都不出現', async () => {
    cards(3, '2026-12-25');
    open();
    expect(await screen.findByText(/今天沒有要複習的/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /國文字詞卡/ })).toBeNull();
    cleanup();
    writePrefs({ ...prefsOf(recordsNow()), exam: 'gsat', exam_year: 116 });
    at('2027-01-22');
    open();
    expect(await screen.findByText('考試這幾天不排複習，考完再繼續。')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /國文字詞卡/ })).toBeNull();
    cleanup();
    at(TODAY);
    cards(3, TODAY);
    localStorage.setItem(OWNER_KEY, 'someone');
    open();
    expect(await screen.findByRole('heading', { level: 1, name: '今天的複習' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /國文字詞卡/ })).toBeNull();
  });
});

describe('做一輪', () => {
  it('兩題新題都自己做對才變「熟了」；畫面不寫欠幾題', async () => {
    scheduleUnit(TODAY);
    open();
    const user = userEvent.setup();
    expect(await screen.findByText('單元 2 題')).toBeInTheDocument();
    await begin(user);
    expect(screen.queryByText(/不升級/)).not.toBeInTheDocument();
    await answer(user, '2');
    expect(statusIn(recordsNow(), UNIT)).toBe('learning');
    await press(user, '下一題');
    await answer(user, '2');
    expect(statusIn(recordsNow(), UNIT)).toBe('solid');
    await press(user, '看結果');
    expect(screen.getByText('做了 2 題，自己做對 2 題。')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '這一輪做完了' })).toHaveFocus();
    expect(screen.getByRole('main').textContent).not.toMatch(/欠|累積|還剩/);
    expect(readToday(TODAY).entries).toEqual([]);
  });
  it('錯一題：不升級，那一題進錯題', async () => {
    scheduleUnit(TODAY);
    open();
    const user = userEvent.setup();
    await screen.findByText('單元 2 題');
    const ref = (await begin(user)).dataset['ref']!;
    await answer(user, '1');
    await user.click(screen.getByRole('button', { name: '看答案' }));
    await press(user, '下一題');
    await answer(user, '2');
    expect(statusIn(recordsNow(), UNIT)).toBe('learning');
    expect(readRecord('item', ref)?.due).toBe('2026-12-25');
  });
  it('做完第一題就停：那一題照算、錯的當下就記；今天再做接著第二題，不重出', async () => {
    scheduleUnit(TODAY);
    open();
    const user = userEvent.setup();
    await screen.findByText('單元 2 題');
    const first = (await begin(user)).dataset['ref']!;
    await answer(user, '1');
    await user.click(screen.getByRole('button', { name: '看答案' }));
    expect(readRecord('item', first)?.due).toBe('2026-12-25');
    await press(user, '先做到這裡');
    // 沒做完就不說「做完了」。
    expect(screen.getByRole('heading', { name: '先做到這裡' })).toHaveFocus();
    expect(screen.getByText(/做了 1 題，自己做對 0 題。/)).toBeInTheDocument();
    expect(readRecord('unit', 'ma/exp_log')?.due).toBe(TODAY);
    expect(await screen.findByText('單元 1 題')).toBeInTheDocument();
    const second = (await begin(user)).dataset['ref']!;
    expect(second).not.toBe(first);
    expect(screen.getByRole('heading', { name: '第 1 題' })).toBeInTheDocument();
    await answer(user, '2');
    await press(user, '看結果');
    expect(screen.getByText(/做了 1 題，自己做對 1 題。/)).toBeInTheDocument();
    // 一對一錯：單元不升級。
    expect(statusIn(recordsNow(), UNIT)).toBe('learning');
    expect(readRecord('unit', 'ma/exp_log')?.due).toBe('2026-12-25');
    expect(readToday(TODAY).part).toBeNull();
  });
  it('做完第一題就重新整理：接著第二題，兩題都對照樣升級', async () => {
    scheduleUnit(TODAY);
    open();
    const user = userEvent.setup();
    await screen.findByText('單元 2 題');
    const first = (await begin(user)).dataset['ref']!;
    await answer(user, '2');
    cleanup();
    reloadTutorStore();
    open();
    expect((await screen.findByTestId('tutor-card')).dataset['ref']).not.toBe(first);
    expect(screen.getByRole('heading', { name: '第 2 題' })).toBeInTheDocument();
    expect(screen.queryByText(/不升級/)).not.toBeInTheDocument();
    await answer(user, '2');
    await press(user, '看結果');
    expect(screen.getByText('做了 2 題，自己做對 2 題。')).toBeInTheDocument();
    expect(statusIn(recordsNow(), UNIT)).toBe('solid');
  });
  it('題都做過了：先說這次不升級，兩題都對也不升', async () => {
    over = { 'ma/exp_log/bank.json': bank(ITEMS.slice(0, 2)) };
    writeRecord('note', 'ma/exp_log', { ...EMPTY_NOTE, seen: Object.fromEntries(ITEMS.slice(0, 2).map((i) => [i.ref, [1, Date.now() - 86_400_000]])) });
    scheduleUnit(TODAY);
    open();
    const user = userEvent.setup();
    await screen.findByText('單元 2 題');
    await begin(user);
    expect(screen.getByText('這個單元的題你都做過了，這次只複習，不升級。')).toBeInTheDocument();
    await answer(user, '2');
    await press(user, '下一題');
    await answer(user, '2');
    expect(readRecord('unit', 'ma/exp_log')).toMatchObject({ stage: 0, due: '2026-12-25' });
  });
  it('改分鐘數只改今天，不動設定', async () => {
    for (let n = 0; n < 8; n += 1) miss(n);
    open();
    const user = userEvent.setup();
    await screen.findByText(/^單元 \d+ 題$/);
    const ten = screen.getByTestId('today-line').textContent;
    await user.click(screen.getByRole('radio', { name: '5 分鐘' }));
    await waitFor(() => expect(screen.getByTestId('today-line').textContent).toMatch(/^單元 1 題$/));
    expect(ten).not.toBe('單元 1 題');
    expect(readToday(TODAY).minutes).toBe(5);
    expect(prefsOf(recordsNow()).daily).toBe(10);
  });
  it('一個單元讀不到：說清楚、紀錄不動，跳過之後照樣做別的', async () => {
    over = { 'ma/trig/review.json': REVIEW };
    writeRecord('unit', 'ma/trig', { stage: 0, due: '2026-12-01', seen: [] });
    miss(0);
    open();
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByRole('button', { name: /^開始，約/ })).not.toHaveAttribute('aria-disabled', 'true'));
    await press(user, /^開始，約/);
    expect(await screen.findByTestId('tutor-load-error')).toHaveTextContent('你的進度都還在');
    expect(screen.queryByText(/可以離線做完/)).not.toBeInTheDocument();
    await press(user, '先跳過這一題');
    expect(await screen.findByTestId('tutor-card')).toHaveAttribute('data-ref', ITEMS[0]!.ref);
    expect(readRecord('unit', 'ma/trig')).toMatchObject({ stage: 0, due: '2026-12-01' });
  });
  it('別的分頁先做完了下一筆：直接跳過', async () => {
    const [a, b] = [miss(0, '2026-12-01'), miss(1)];
    open();
    const user = userEvent.setup();
    await screen.findByText('單元 2 題');
    expect(await begin(user)).toHaveAttribute('data-ref', a);
    await answer(user, '2');
    act(() => void writeRecord('item', b, { ...readRecord('item', b)!, stage: 1, due: '2026-12-27' }));
    await press(user, '下一題');
    expect(screen.getByText('做了 1 題，自己做對 1 題。')).toBeInTheDocument();
    expect(readRecord('item', b)?.stage).toBe(1);
  });
});
const EMPTY_NOTE = { seen: {}, exam: {}, quick: null, tests: {} } as const;

describe('回想 3 題', () => {
  it('沒有自動批改題的單元：日期往後、仍是學習中；上次不記得的下次先出', async () => {
    over = {
      'zw/zw_essay/review.json': { ...REVIEW, ...SELF },
      'zw/zw_essay/bank.json': { ...SELF, items: [], solved: [] },
      'zw/zw_essay/more.json': { exams: [], topics: [], foundation: [], writing: '/writing/essay', papers: false },
    };
    scheduleUnit(TODAY, 'zw/zw_essay');
    open();
    const user = userEvent.setup();
    expect(await screen.findByText('單元 3 題')).toBeInTheDocument();
    await press(user, /^開始，約 3 分鐘$/);
    for (const remembered of ['記得', '不記得', '記得']) {
      await user.click(await screen.findByRole('button', { name: '看答案' }));
      await press(user, remembered);
    }
    expect(screen.getByRole('heading', { name: '記得 2 題，不記得 1 題' })).toHaveFocus();
    expect(screen.getByText('這個單元要自己寫，沒有自動批改；下次複習 12 月 25 日（五）。')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: '去寫一題' })).toHaveAttribute('href', '/writing/essay');
    expect(statusIn(recordsNow(), SELF)).toBe('learning');
    await press(user, '看結果');
    expect(screen.getByText('回想 3 題，記得 2 題。')).toBeInTheDocument();
    cleanup();
    at('2026-12-25');
    open();
    await screen.findByText('單元 3 題');
    await press(user, /^開始，約 3 分鐘$/);
    // 第 2 題（log 1 是多少）上次不記得。
    expect(await screen.findByTestId('recall')).toHaveTextContent('是多少？');
  });
});

describe('中斷', () => {
  it('重新整理：做完的跳過，題號與題數接著算', async () => {
    const [a, b] = [miss(0, '2026-12-01'), miss(1)];
    open();
    const user = userEvent.setup();
    await screen.findByText('單元 2 題');
    expect(await begin(user)).toHaveAttribute('data-ref', a);
    await answer(user, '2');
    cleanup();
    reloadTutorStore();
    open();
    expect(await screen.findByTestId('tutor-card')).toHaveAttribute('data-ref', b);
    expect(screen.getByRole('heading', { name: '第 2 題' })).toBeInTheDocument();
    await answer(user, '2');
    await press(user, '看結果');
    expect(screen.getByText('做了 2 題，自己做對 2 題。')).toBeInTheDocument();
  });
  it('換日：丟掉昨天那一輪，重新排', async () => {
    miss(0);
    miss(1);
    open();
    const user = userEvent.setup();
    await screen.findByText('單元 2 題');
    await begin(user);
    cleanup();
    at('2026-12-25');
    open();
    expect(await screen.findByRole('button', { name: /^開始，約/ })).toBeInTheDocument();
    expect(screen.queryByTestId('tutor-card')).not.toBeInTheDocument();
  });
  it('存的那一輪壞掉：照常重排', async () => {
    miss(0);
    localStorage.setItem(TODAY_KEY, '{"v":1,"day":"2026-12-24","entries":"x"');
    open();
    expect(await screen.findByRole('button', { name: /^開始，約/ })).toBeInTheDocument();
  });
  it('上一位使用者的：不接著做、不寫進去', async () => {
    const ref = miss(0);
    const raw = JSON.stringify({ v: 1, day: TODAY, minutes: 5, entries: [{ source: 'item', key: ref }], skillBlocks: [], at: 0, tally: {} });
    localStorage.setItem(TODAY_KEY, raw);
    localStorage.setItem('gsat-tutor-owner:v1', 'someone');
    reloadTutorStore();
    open();
    expect(await screen.findByText('這台有上一位使用者的學習紀錄，登入就看得到。')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByTestId('tutor-card')).not.toBeInTheDocument());
    expect(localStorage.getItem(TODAY_KEY)).toBe(raw);
  });
});

describe('只確認一個單元', () => {
  it('還沒到期：寫明不升級；做對只記做過，日期不動', async () => {
    scheduleUnit('2026-12-27');
    open('/review/today?unit=ma/exp_log');
    const user = userEvent.setup();
    await screen.findByTestId('tutor-card');
    expect(screen.getByText(/還沒到複習的日子，下一次是 12 月 27 日/)).toBeInTheDocument();
    await answer(user, '2');
    await press(user, '下一題');
    await answer(user, '2');
    await press(user, '看結果');
    expect(readRecord('unit', 'ma/exp_log')).toMatchObject({ stage: 0, due: '2026-12-27' });
    expect(Object.keys(readRecord('note', 'ma/exp_log')!.seen)).toHaveLength(2);
    expect(screen.getByRole('link', { name: '回到這個單元' })).toHaveAttribute('href', '/review/ma/exp_log');
  });
  it('到期了：兩題都對就升級；今天那一輪存的進度不受影響', async () => {
    scheduleUnit(TODAY);
    open('/review/today?unit=ma/exp_log');
    const user = userEvent.setup();
    await screen.findByTestId('tutor-card');
    expect(screen.queryByText(/還沒到/)).not.toBeInTheDocument();
    await answer(user, '2');
    await press(user, '下一題');
    await answer(user, '2');
    await press(user, '看結果');
    expect(statusIn(recordsNow(), UNIT)).toBe('solid');
    expect(screen.getByText('下次複習：12 月 27 日（日）。')).toBeInTheDocument();
    expect(localStorage.getItem(TODAY_KEY)).toBeNull();
  });
  it('數B 的共用單元用同一份紀錄；網址寫錯照實說', async () => {
    scheduleUnit(TODAY);
    const view = open('/review/today?unit=mb/exp_log');
    expect(await screen.findByTestId('tutor-card')).toBeInTheDocument();
    expect(screen.queryByText(/還沒/)).not.toBeInTheDocument();
    view.unmount();
    open('/review/today?unit=../x');
    expect(await screen.findByText('找不到這個單元。')).toBeInTheDocument();
  });
});

it('做過的錯題換題時，不出這個單元剛做過的', async () => {
  const items = [makeItem(1, 'basic'), makeItem(3, 'basic'), makeItem(5, 'basic')];
  over = { 'ma/exp_log/bank.json': bank(items) };
  writeRecord('item', items[0]!.ref, { unit: { ...UNIT }, skill: 'logs', stage: 1, due: TODAY, seen: [items[0]!.ref, items[0]!.ref], mistake: null });
  writeRecord('note', 'ma/exp_log', { ...EMPTY_NOTE, seen: { [items[1]!.ref]: [1, Date.now() - 1000] } });
  open();
  const user = userEvent.setup();
  await screen.findByText('單元 1 題');
  expect(await begin(user)).toHaveAttribute('data-ref', items[2]!.ref);
});
