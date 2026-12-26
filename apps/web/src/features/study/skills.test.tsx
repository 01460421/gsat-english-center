/** 今天的複習裡的基礎能力（docs/design/one-study.md §7.2 的 9、10、17）：兩種來源排成一輪、中斷、換日、一邊讀不到、鎖住時不寫、每一處的數字相同。 */
import type { ProgressRow, SkillId } from '@gsat/shared/foundation';
import { addDays, addEvidence, emptyRow, statusOf } from '@gsat/shared/foundation/engine';
import { act, cleanup, configure, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { getSessionNow } from '../../lib/api';
import { setDesktopViewport } from '../../test/viewport';
import { FEATURES_ON, json, mockApi, renderApp, signedInMe } from '../account/testing';
import { skillSource } from '../foundation/day';
import { loadMap, type SkillMap } from '../foundation/data';
import { dueNow, dueRows, dueView, nextSkillDay } from '../foundation/due';
import { FOUNDATION_PREFIX, foundationState, joinSubject, resetFoundationStore, savePrefs, saveRows } from '../foundation/store';
import { buildFiles, currentItem, currentRef, fill, fullFor, type Files } from '../foundation/testing';
import { readRecord, recordsNow, reloadTutorStore, writePrefs, writeRecord } from '../tutor/store';
import { resetSync } from '../tutor/sync';
import { ITEMS, tutorFetch } from '../tutor/testFixtures';
import { dueStudy } from './dueCounts';
import { examOf } from './examDate';
import { STUDY_PREVIEW_KEY } from './open';
import { OWNER_KEY, TODAY_KEY } from './owner';
import { readToday, todayRound } from './today';

configure({ asyncUtilTimeout: 20_000 });
vi.setConfig({ testTimeout: 60_000 });

const TODAY = '2026-12-24';
const at = (day: string) => vi.setSystemTime(Date.parse(`${day}T04:00:00Z`));
const EQ = 'f.math.linear-eq' as SkillId;
const HIS = 'f.his.tw-periods' as SkillId;
const PASSIVE = 'f.en.passive' as SkillId;
let files: Files;
/** 載不到的網址片段；asked 是問過的資料檔。 */
let broken: RegExp | null = null;
let asked: string[] = [];
beforeAll(async () => {
  files = await buildFiles({ drafts: true });
}, 60_000);
beforeEach(() => {
  broken = null;
  asked = [];
  vi.useFakeTimers({ toFake: ['Date'] });
  at(TODAY);
  localStorage.clear();
  localStorage.setItem(STUDY_PREVIEW_KEY, '1');
  reloadTutorStore();
  resetFoundationStore();
  resetSync();
  vi.stubGlobal('scrollTo', () => undefined);
  vi.stubGlobal('Image', class { onload: (() => void) | null = null; set src(_: string) { queueMicrotask(() => this.onload?.()); } });
});
afterEach(() => {
  clearDataCache();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
function install(me: object = { user: null }) {
  mockApi({ 'GET /api/features': FEATURES_ON, 'GET /api/me': me });
  const viaApi = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.includes('/data/')) return viaApi(input, init);
    asked.push(url);
    const body = broken?.test(url) ? undefined : (files.get(url.replace(/^.*\/data\//, '')) ?? tutorFetch()(url));
    return body === undefined ? new Response('x', { status: 404 }) : new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
}
const open = (path = '/review/today') => {
  install();
  return renderApp(path);
};
const solid = (id: SkillId, due: string | null, over: Partial<ProgressRow['core']> = {}): ProgressRow => {
  const row = emptyRow(id);
  return { ...row, updated_at: Date.now(), core: { ...row.core, phase: 'solid', solid_day: '2026-12-20', stage: 1, at: Date.parse('2026-12-20T04:00:00Z'), due, ...over } };
};
const miss = (n: number, due = TODAY) => writeRecord('item', ITEMS[n]!.ref, { unit: { subject: 'ma', unit: 'exp_log' }, skill: 'logs', stage: 0, due, seen: [ITEMS[n]!.ref], mistake: null });
const press = (user: UserEvent, name: string | RegExp) =>
  act(async () => {
    await user.click(await screen.findByRole('button', { name }));
    await new Promise((r) => setTimeout(r, 50));
  });
const START = /^(開始，約|再) \d+ 分鐘$/;
const begin = async (user: UserEvent) => {
  await waitFor(() => expect(screen.getByRole('button', { name: START })).not.toHaveAttribute('aria-disabled', 'true'));
  await press(user, START);
};
/** 做完現在這一題基礎能力。 */
const skillItem = async (user: UserEvent, right = true) => {
  await screen.findByTestId('stem');
  await waitFor(() => expect(currentRef('session')).not.toBeNull());
  await fill(user, await currentItem('session'), right);
  await user.click(await screen.findByRole('button', { name: '對答案' }));
  await screen.findByTestId('feedback');
};
const nextSkillItem = async (user: UserEvent) => user.click(within(screen.getByTestId('feedback')).getAllByRole('button').at(-1)!);
/** 一直做到這一輪結束。 */
const finishSkills = async (user: UserEvent) => {
  for (let i = 0; i < 25 && !screen.queryByRole('heading', { name: '這一輪做完了' }); i++) {
    await skillItem(user);
    await nextSkillItem(user);
    await waitFor(() => expect(screen.queryByRole('heading', { name: '這一輪做完了' }) ?? screen.queryByTestId('stem')).not.toBeNull());
  }
};
const unitItem = async (user: UserEvent, next: string | RegExp) => {
  const card = await screen.findByTestId('tutor-card');
  await user.click(within(card).getByRole('radio', { name: /選項2/ }));
  await user.click(within(card).getByRole('button', { name: '對答案' }));
  await press(user, next);
};

describe('一輪裡有兩種', () => {
  it('先單元、再基礎能力、最後一起說結果；開始之後不再連網', async () => {
    miss(0);
    saveRows([solid(HIS, TODAY)]);
    open();
    const user = userEvent.setup();
    expect(await screen.findByText('單元 1 題、基礎能力 1 個')).toBeInTheDocument();
    await screen.findByText(/可以離線/);
    await begin(user);
    asked.length = 0;
    broken = /./;
    await unitItem(user, '接著做基礎能力');
    expect(await screen.findByRole('heading', { level: 2, name: /^複習/ })).toHaveFocus();
    await finishSkills(user);
    expect(screen.getByRole('heading', { name: '這一輪做完了' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent(/做了 \d 題，自己做對 \d 題/);
    expect(screen.getByRole('main')).toHaveTextContent('做到的基礎能力');
    expect(screen.getByRole('main').textContent).not.toMatch(/欠|累積|還剩/);
    expect(asked).toEqual([]);
    expect(foundationState().session).toBeNull();
    expect(foundationState().rows.get(HIS)!.core.due! > TODAY).toBe(true);
    expect(readToday(TODAY)).toMatchObject({ entries: [], skillBlocks: [] });
  });
  it('只有基礎能力：不寫「單元 0 題」', async () => {
    saveRows([solid(HIS, TODAY)]);
    open();
    expect(await screen.findByText('基礎能力 1 個')).toBeInTheDocument();
    expect(screen.getByRole('main').textContent).not.toMatch(/單元 0 題/);
  });
  it('從來沒用過基礎能力：不出現，也不下載', async () => {
    miss(0);
    open();
    expect(await screen.findByText('單元 1 題')).toBeInTheDocument();
    expect(screen.getByRole('main').textContent).not.toMatch(/基礎能力/);
    expect(asked.filter((u) => u.includes('/data/foundation/'))).toEqual([]);
  });
  it('選過科目、沒有到期的：排新的短課，看完接著練', async () => {
    savePrefs({ subjects: ['math'] });
    open();
    const user = userEvent.setup();
    expect(await screen.findByText('今天沒有到期的，接著學基礎能力。')).toBeInTheDocument();
    await begin(user);
    await press(user, '看完了，換我補一步');
    expect(await screen.findByTestId('stem')).toBeInTheDocument();
  });
  it('按鍵盤：數字鍵選、Enter 對答案', async () => {
    setDesktopViewport();
    saveRows([solid(HIS, TODAY)]);
    open();
    const user = userEvent.setup();
    await screen.findByText('基礎能力 1 個');
    await begin(user);
    await screen.findByTestId('stem');
    await waitFor(() => expect(currentRef('session')).not.toBeNull());
    const item = await currentItem('session');
    act(() => screen.getByRole('heading', { level: 2, name: /^複習/ }).focus());
    if (item.kind === 'single') await user.keyboard(String(item.options.findIndex((o) => o.key === item.answer) + 1));
    else await fill(user, item);
    act(() => screen.getByRole('heading', { level: 2, name: /^複習/ }).focus());
    await user.keyboard('{Enter}');
    expect((await screen.findByTestId('feedback')).dataset['ok']).toBe('true');
  });
});

describe('中斷', () => {
  it('重新整理：停在同一題基礎能力，做過的單元不重來', async () => {
    miss(0);
    saveRows([solid(HIS, TODAY)]);
    open();
    const user = userEvent.setup();
    await screen.findByText('單元 1 題、基礎能力 1 個');
    await begin(user);
    await unitItem(user, '接著做基礎能力');
    await screen.findByTestId('stem');
    await waitFor(() => expect(currentRef('session')).not.toBeNull());
    const before = currentRef('session');
    cleanup();
    reloadTutorStore();
    resetFoundationStore();
    open();
    await screen.findByTestId('stem');
    expect(currentRef('session')).toEqual(before);
    expect(screen.queryByTestId('tutor-card')).toBeNull();
    await finishSkills(user);
    // 重新整理之前做的那一題單元也算在結果裡。
    expect(screen.getByRole('main')).toHaveTextContent(/做了 [3-9] 題/);
  });
  it('登入的人重新整理：等確認是他本人之後，停在同一題，不會先當成沒有紀錄', async () => {
    const me = signedInMe();
    saveRows([solid(HIS, TODAY)]);
    install(me);
    renderApp('/review/today');
    const user = userEvent.setup();
    await waitFor(() => expect(getSessionNow().user).toBe('u-self'));
    await screen.findByText('基礎能力 1 個');
    await begin(user);
    await screen.findByTestId('stem');
    await waitFor(() => expect(currentRef('session')).not.toBeNull());
    const before = currentRef('session');
    cleanup();
    let answer: (v: unknown) => void = () => undefined;
    const late = new Promise((r) => (answer = r));
    install(async () => {
      await late;
      return json(me);
    });
    renderApp('/review/today');
    await waitFor(() => expect(foundationState().waiting).toBe(true));
    expect(screen.queryByText(/今天沒有要複習的/)).toBeNull();
    await act(async () => {
      answer(null);
      await new Promise((r) => setTimeout(r, 50));
    });
    await screen.findByTestId('stem');
    expect(currentRef('session')).toEqual(before);
  });
  it('換日：昨天沒做完的不接，重新排', async () => {
    saveRows([solid(HIS, TODAY)]);
    open();
    const user = userEvent.setup();
    await screen.findByText('基礎能力 1 個');
    await begin(user);
    await screen.findByTestId('stem');
    cleanup();
    at('2026-12-25');
    resetFoundationStore();
    open();
    expect(await screen.findByRole('button', { name: START })).toBeInTheDocument();
    expect(screen.queryByTestId('stem')).toBeNull();
  });
  it('先停在單元：基礎能力不接著跑，紀錄不動', async () => {
    miss(0);
    miss(1);
    saveRows([solid(HIS, TODAY)]);
    open();
    const user = userEvent.setup();
    await screen.findByText('單元 2 題、基礎能力 1 個');
    await begin(user);
    await press(user, '先做到這裡');
    expect(await screen.findByRole('button', { name: START })).toBeInTheDocument();
    expect(foundationState().rows.get(HIS)!.core.due).toBe(TODAY);
  });
});

describe('兩個分頁、存不進去', () => {
  it('別的分頁先做完同一個複習：這裡的作答留著，不再往前一格', async () => {
    saveRows([solid(HIS, TODAY)]);
    open();
    const user = userEvent.setup();
    await screen.findByText('基礎能力 1 個');
    await begin(user);
    await skillItem(user);
    const key = `${FOUNDATION_PREFIX}his`;
    const box = JSON.parse(localStorage.getItem(key)!) as { data: ProgressRow[] };
    const there = box.data[0]!;
    there.core = { ...there.core, stage: 2, due: '2026-12-31', at: Date.now() + 1000 };
    act(() => {
      localStorage.setItem(key, JSON.stringify(box));
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: JSON.stringify(box) }));
    });
    await nextSkillItem(user);
    await finishSkills(user);
    const row = foundationState().rows.get(HIS)!;
    expect(row.core).toMatchObject({ stage: 2, due: '2026-12-31' });
    expect(row.ev.filter((e) => e.source === 'review')).toHaveLength(2);
  });
  it('基礎能力存不進去：今天的複習也要說', async () => {
    saveRows([solid(HIS, TODAY)]);
    open();
    const user = userEvent.setup();
    await screen.findByText('基礎能力 1 個');
    await begin(user);
    const back = fullFor(`${FOUNDATION_PREFIX}his`);
    await skillItem(user);
    expect(await screen.findByText(/進度沒有存起來/)).toBeInTheDocument();
    back();
  });
});

describe('一邊讀不到', () => {
  it('做到一半重新整理、能力表讀不到：不說做完了；再試一次接著同一題', async () => {
    miss(0);
    saveRows([solid(HIS, TODAY)]);
    open();
    const user = userEvent.setup();
    await screen.findByText('單元 1 題、基礎能力 1 個');
    await begin(user);
    await unitItem(user, '接著做基礎能力');
    await skillItem(user);
    cleanup();
    reloadTutorStore();
    resetFoundationStore();
    clearDataCache();
    broken = /\/data\/foundation\//;
    open();
    expect(await screen.findByText(/這一輪還有基礎能力沒做完/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '這一輪做完了' })).toBeNull();
    expect(screen.queryByRole('button', { name: START })).toBeNull();
    broken = null;
    await press(user, '再試一次');
    await screen.findByTestId('stem');
    expect(foundationState().session!.done).toHaveLength(1);
    await finishSkills(user);
    expect(screen.getByRole('main')).toHaveTextContent(/做了 [3-9] 題/);
    // 結果裡的能力點進去，回得到今天的複習。
    for (const a of within(screen.getByRole('main')).getAllByRole('link').filter((x) => x.getAttribute('href')!.startsWith('/foundation/his'))) expect(a).toHaveAttribute('href', expect.stringContaining('?back=%2Freview%2Ftoday'));
  });
  it('基礎能力讀不到：單元照做，說清楚', async () => {
    miss(0);
    saveRows([solid(HIS, TODAY)]);
    broken = /\/data\/foundation\//;
    open();
    const user = userEvent.setup();
    expect(await screen.findByText('基礎能力這次沒有載入，你的進度都還在。')).toBeInTheDocument();
    expect(await screen.findByText('單元 1 題')).toBeInTheDocument();
    await begin(user);
    await unitItem(user, '看結果');
    expect(await screen.findByRole('heading', { name: '這一輪做完了' })).toBeInTheDocument();
    expect(foundationState().rows.get(HIS)!.core.due).toBe(TODAY);
  });
  it('單元讀不到：基礎能力照做，單元的紀錄不動', async () => {
    miss(0);
    saveRows([solid(HIS, TODAY)]);
    broken = /\/data\/units\//;
    open();
    const user = userEvent.setup();
    expect(await screen.findByText('單元的題目這次沒有載入，你的進度都還在。')).toBeInTheDocument();
    await screen.findByText('基礎能力 1 個');
    await begin(user);
    expect(await screen.findByTestId('stem')).toBeInTheDocument();
    expect(readRecord('item', ITEMS[0]!.ref)?.due).toBe(TODAY);
  });
});

describe('還不知道是誰、或是別人的', () => {
  const mine = () => {
    saveRows([solid(HIS, TODAY)]);
    const raw = localStorage.getItem(`${FOUNDATION_PREFIX}skills`) ?? localStorage.getItem(`${FOUNDATION_PREFIX}rows`);
    return { raw, all: () => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith(FOUNDATION_PREFIX)).map((k) => [k, localStorage.getItem(k)])) };
  };
  it('還在確認登入：不顯示、不寫入；確認之後才出現', async () => {
    const { all } = mine();
    for (const k of Object.keys(all())) localStorage.setItem(k, localStorage.getItem(k)!.replace(/"owner":"[^"]*"/, '"owner":"7"'));
    localStorage.setItem(OWNER_KEY, '7');
    reloadTutorStore();
    resetFoundationStore();
    const before = all();
    install(() => new Promise(() => undefined));
    renderApp('/foundation/math/linear-eq');
    await waitFor(() => expect(foundationState().waiting).toBe(true));
    expect(foundationState().rows.size).toBe(0);
    act(() => {
      saveRows([solid(EQ, TODAY)]);
      savePrefs({ subjects: ['math'] });
    });
    expect(all()).toEqual(before);
    expect(localStorage.getItem(TODAY_KEY)).toBeNull();
  });
  it('整台是上一位使用者的：基礎能力也不顯示、不寫入', async () => {
    const { all } = mine();
    localStorage.setItem(OWNER_KEY, 'someone');
    reloadTutorStore();
    const before = all();
    open();
    expect(await screen.findByText('這台有上一位使用者的學習紀錄，登入就看得到。')).toBeInTheDocument();
    await waitFor(() => expect(foundationState().foreign).toBe(true));
    act(() => saveRows([solid(EQ, TODAY)]));
    expect(all()).toEqual(before);
    expect(screen.queryByRole('button', { name: START })).toBeNull();
  });
});

describe('到期的數字每一處都一樣', () => {
  it('首頁、基礎能力、今天的複習', async () => {
    miss(0);
    saveRows([solid(HIS, TODAY), solid(PASSIVE, '2026-12-22'), solid(EQ, '2026-12-30')]);
    expect(dueStudy(recordsNow(), TODAY, foundationState().rows)).toEqual({ units: 1, skills: 2, cards: 0 });
    open('/');
    expect((await screen.findAllByRole('link', { name: /今天的複習/ })).length).toBeGreaterThan(0);
    expect(await screen.findByText('上次沒做對的題，和學過的單元與基礎能力')).toBeInTheDocument();
    cleanup();
    open('/foundation');
    expect(await screen.findByText('基礎能力 2 個到期')).toBeInTheDocument();
    cleanup();
    open('/review/today');
    expect(await screen.findByText('單元 1 題、基礎能力 2 個')).toBeInTheDocument();
  });
  it('這一版沒有發布的能力不算到期：今天的複習拿不到它的題', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_FOUNDATION_HELD', `f.x.y,${HIS}`);
    const ready = await import('../foundation/ready');
    expect([ready.isHeld(HIS), ready.isHeld(EQ)]).toEqual([true, false]);
    vi.unstubAllEnvs();
  });
  it('沒開放時不算；考試那幾天也不算', () => {
    saveRows([solid(HIS, TODAY)]);
    localStorage.removeItem(STUDY_PREVIEW_KEY);
    expect(dueStudy(recordsNow(), TODAY, foundationState().rows).skills).toBe(1);
    vi.stubEnv('VITE_FOUNDATION_READY', '0');
    expect(dueStudy(recordsNow(), TODAY, foundationState().rows).skills).toBe(0);
    vi.unstubAllEnvs();
    writePrefs({ exam: 'gsat', exam_year: 116 });
    expect(dueStudy(recordsNow(), '2027-01-23', foundationState().rows).skills).toBe(0);
    expect(dueStudy(recordsNow(), '2027-01-25', foundationState().rows).skills).toBe(1);
  });
});

describe('到期日照考試調整，只改看到的、不改紀錄', () => {
  const gsat = () => {
    writePrefs({ exam: 'gsat', exam_year: 116 });
    return (today: string) => examOf(readRecord('prefs', 'me')!, today);
  };
  it('排到考試之後的提早到考前；考完照原本的日期', () => {
    const exam = gsat();
    const row = solid(HIS, '2027-02-10', { stage: 3 });
    const view = dueView(row, TODAY, exam(TODAY));
    expect(view.core.due! < '2027-01-22').toBe(true);
    expect(row.core.due).toBe('2027-02-10');
    expect(dueView(row, '2027-02-01', exam('2027-02-01'))).toBe(row);
    expect(nextSkillDay(new Map([[HIS, row]]), TODAY, exam(TODAY))).toBe(view.core.due);
  });
  it('因為提早而今天到期、今天已經練過的：不再叫他做一次', () => {
    const exam = gsat();
    const day = dueView(solid(HIS, '2027-02-10', { stage: 3 }), TODAY, exam(TODAY)).core.due!;
    const row = { ...solid(HIS, '2027-02-10', { stage: 3 }), ev: [{ eid: 'evidence-1', at: 1, day, ref: null, family: 'x', level: 1, correct: true, hints: 0, first: true, source: 'review' }] } as unknown as ProgressRow;
    expect(dueNow(dueRows(new Map([[HIS, row]]), day, exam(day)), day)).toEqual([]);
    expect(dueNow(dueRows(new Map([[HIS, { ...row, ev: [] }]]), day, exam(day)), day)).toEqual([HIS]);
  });
});

describe('開始之前寫的', () => {
  it('到期和新的混在一起時，寫出到期幾個；這一輪只有基礎能力就不提單元', async () => {
    savePrefs({ subjects: ['math'] });
    saveRows([solid(HIS, TODAY)]);
    open();
    expect(await screen.findByText(/^基礎能力 [2-9] 個（到期 1 個）$/)).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent('複習學過的基礎能力。');
    expect(screen.getByRole('main')).not.toHaveTextContent('上次沒做對的題');
  });
  it('只有單元到期時，說明不說要複習基礎能力', async () => {
    miss(0);
    saveRows([solid(HIS, '2027-01-20')]);
    open();
    await screen.findByText('單元 1 題');
    expect(screen.getByRole('main')).toHaveTextContent('複習上次沒做對的題，和學過的單元。');
  });
});

describe('排什麼', () => {
  let map: SkillMap;
  beforeEach(async () => {
    install();
    map = await loadMap('map');
  });
  const round = (minutes: 5 | 10 | 15 | 20 | 30) => {
    const s = skillSource(map, foundationState(), minutes, null);
    const r = todayRound({ minutes, due: s.due.map((d) => ({ source: 'skill' as const, key: d.id as string, urgency: d.urgency, secs: d.secs, passages: 0 })), fresh: (t) => s.fresh(new Set(t.map((c) => c.key as SkillId))).map((f) => ({ ...f, key: JSON.stringify(f.block) })) });
    return { s, r, lesson: r.lesson.map((f) => f.block) };
  };
  it('沒選過科目：只有到期的，不替他塞新的', () => {
    saveRows([solid(HIS, TODAY)]);
    const { r } = round(30);
    expect(r.skills).toHaveLength(1);
    expect(r.lesson).toEqual([]);
  });
  it('選過科目：短課之後接著練；5 分鐘不排新短課', () => {
    savePrefs({ subjects: ['math'] });
    expect(round(20).lesson.slice(0, 2)).toMatchObject([{ kind: 'lesson', part: 'a' }, { kind: 'lesson', part: 'b' }]);
    expect(round(5).lesson.filter((b) => b.kind === 'lesson')).toEqual([]);
  });
  it('從短課直接開始練、沒做完的：隔天接著那一課', () => {
    joinSubject(PASSIVE);
    const row = emptyRow(PASSIVE);
    const at = Date.now() - 86_400_000;
    saveRows([addEvidence(row, { eid: 'evidence-1', at, day: addDays(TODAY, -1), ref: null, family: 'pick-form', level: 1, correct: true, hints: 0, first: true, source: 'practice' }, { now: at, today: addDays(TODAY, -1) } as never)]);
    expect(round(10).lesson[0]).toMatchObject({ kind: 'lesson', skill: PASSIVE, part: 'b' });
  });
  it('剛過隔天的三個混成一段，熟了的各一段；記牢之後的不算到期', () => {
    const today = (id: SkillId) => solid(id, TODAY, { phase: 'today', stage: 0 });
    saveRows([today(EQ), today(PASSIVE), solid(HIS, TODAY)]);
    const { s } = round(20);
    expect(s.blocks(s.due.map((d) => d.id)).map((b) => (b.kind === 'mixed' ? [...b.skills].sort() : b.kind))).toEqual(['review', [PASSIVE, EQ].sort()]);
    saveRows([solid(EQ, TODAY, { stage: 4, at: Date.parse('2026-11-01T04:00:00Z') }), solid(PASSIVE, addDays(TODAY, 3))]);
    expect(round(20).s.due.map((d) => d.id)).toEqual([HIS]);
    expect(['kept', 'precram']).toContain(statusOf(foundationState().rows.get(EQ)));
  });
});
