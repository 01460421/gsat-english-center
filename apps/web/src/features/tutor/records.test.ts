/**
 * 學生的紀錄不可以不見、不可以混在一起（docs/design/one-study.md §7.2 的 1、3、4、7、8）。
 * 樣本照各分支實際寫出來的形狀：單元複習（unit、item、gsat-unit-review:v1）、家教、基礎能力寫的 prefs 與 unit。
 * 另一個分頁用重新載入的模組模擬：同一份 localStorage，各有各的記憶體。
 */
import { emptyNote, TUTOR_LIMITS, type MeResponse, type TutorAttempt, type TutorItem, type TutorRecord } from '@gsat/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ITEMS } from './testFixtures';

const KEY = 'gsat-tutor:v1';
const OLD = 'gsat-unit-review:v1';
const KEPT = 'gsat-tutor-kept:v1';
const OWNER = 'gsat-tutor-owner:v1';
const PRACTICE = 'gsat-unit-practice:v1';
const NOW = Date.parse('2026-12-24T10:00:00+08:00');
const UNIT = { subject: 'ma', unit: 'exp_log' } as const;
const R1 = 'unit:ma.exp_log.b01#1';
const R2 = 'unit:ma.exp_log.b02#1';

/** 一個分頁：自己的 store、動作、練習與登入狀態。 */
async function openTab() {
  vi.resetModules();
  const [store, actions, review, owner, api, leave, sync] = await Promise.all([import('./store'), import('./actions'), import('../review/store'), import('../study/owner'), import('../../lib/api'), import('../study/leave'), import('./sync')]);
  return { store, actions, review, owner, api, leave, sync };
}
type Tab = Awaited<ReturnType<typeof openTab>>;
const raw = (key = KEY): unknown => JSON.parse(localStorage.getItem(key) ?? 'null');
const list = () => raw() as TutorRecord[];
/** 瀏覽器只通知「別的」分頁；這裡全部通知，自己多讀一次沒有差。 */
const notify = (key: string | null) => window.dispatchEvent(new StorageEvent('storage', { key, newValue: key === null ? null : localStorage.getItem(key) }));
/** 包一層 localStorage：這幾個鍵寫不進去（空間滿了），或刪不掉。 */
function broken(o: { set?: readonly string[]; remove?: boolean }) {
  const real = globalThis.localStorage;
  vi.stubGlobal('localStorage', {
    get length() {
      return real.length;
    },
    key: (i: number) => real.key(i),
    getItem: (k: string) => real.getItem(k),
    setItem: (k: string, v: string) => {
      if (o.set?.includes(k)) throw new DOMException('full', 'QuotaExceededError');
      real.setItem(k, v);
    },
    removeItem: (k: string) => {
      if (o.remove) throw new Error('關掉了');
      real.removeItem(k);
    },
  });
  return { mockRestore: () => vi.stubGlobal('localStorage', real) };
}
const only = (...set: string[]) => broken({ set });

/** wip-units 寫的：資料與 store.ts（eb6ced6）的 put、recordResults 一樣。 */
const UNITS_TUTOR = [
  { kind: 'unit', key: 'ma/exp_log', at: NOW - 5000, data: { stage: 1, due: '2026-12-27', seen: [] } },
  { kind: 'item', key: R1, at: NOW - 4000, data: { unit: UNIT, skill: 'logs', stage: 0, due: '2026-12-25', seen: [R1], mistake: null } },
  { kind: 'item', key: 'bank:ai.cloze.basic.abc@2#1', at: NOW - 3000, data: { unit: { subject: 'en', unit: 'tense_voice' }, skill: null, stage: 2, due: '2027-01-02', seen: ['bank:ai.cloze.basic.abc@2#1'], mistake: null } },
];
/** 基礎能力寫的：prefs 沒有 exam_year、exam_asked、daily。 */
const FOUNDATION_TUTOR = [
  { kind: 'prefs', key: 'me', at: NOW - 9000, data: { target: 13, math_track: 'ma', timer: false, start: {}, exam: 'gsat', exam_date: '2027-01-22' } },
  { kind: 'unit', key: 'ns/motion', at: NOW - 8000, data: { stage: 0, due: '2026-12-25', seen: [] } },
];
/** 家教第一版寫的課。 */
const TUTOR_V1 = [
  { kind: 'lesson', key: 'ma/exp_log', at: NOW - 7000, data: { mode: 'full', step: 'practice', level: 'some', attempts: [{ ref: R2, rev: '0123abcd', step: 'check', answer: ['A'], result: 'correct', tries: 1, hints: 0, guess: false, secs: 20, mistake: null }], current: R1, forgot: [], outcome: null } },
];
const OLD_NOTES = {
  v: 1,
  units: {
    'ma/exp_log': { quick: '2026-12-20', tests: { basic: { right: 3, total: 4, at: '2026-12-21' } }, seen: { [R1]: 0, [R2]: 1 } },
    'en/tense_voice': { tests: {}, seen: { 'bank:ai.cloze.basic.abc@2#1': 1 } },
  },
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('各分支寫過的紀錄', () => {
  it('全部讀得出來，再寫一筆之後一筆都沒有少', async () => {
    localStorage.setItem(KEY, JSON.stringify([...UNITS_TUTOR, ...FOUNDATION_TUTOR, ...TUTOR_V1]));
    const { store, actions, review } = await openTab();
    expect(store.recordsNow().size).toBe(6);
    expect(store.prefsOf(store.recordsNow())).toMatchObject({ target: 13, math_track: 'ma', exam: 'gsat', exam_date: '2027-01-22', exam_year: null });
    expect(review.unitMisses(store.recordsNow(), 'ma/exp_log')).toMatchObject([{ ref: R1, due: '2026-12-25' }]);
    expect(review.unitMisses(store.recordsNow(), 'en/tense_voice')).toHaveLength(1);
    expect(actions.recordAnswers(UNIT, [{ ref: R2, skill: 'logs', result: 'wrong' }])).toBe(true);
    expect(list()).toHaveLength(8);
    for (const r of UNITS_TUTOR) expect(list()).toContainEqual(r);
  });
  it('正式站自己的紀錄（模擬考、題型練習、草稿）一個字都不動', async () => {
    const live = { 'gsat-exam-attempt:v1:gsat-115': '{"a":1}', 'gsat-bank-practice:v1': '[1]', 'gsat-mock:v1:x': '{壞', 'gsat-writing-draft:v1:essay:a': 'text' };
    for (const [k, v] of Object.entries(live)) localStorage.setItem(k, v);
    localStorage.setItem(OLD, JSON.stringify(OLD_NOTES));
    const { store, actions, owner } = await openTab();
    actions.finishQuick(UNIT);
    store.clearRecords(false);
    owner.eraseStudyKeys(true);
    expect(Object.fromEntries(Object.keys(live).map((k) => [k, localStorage.getItem(k)]))).toEqual(live);
    expect(localStorage.length).toBe(4);
  });
});

describe('搬 gsat-unit-review:v1', () => {
  it('正常：全部搬到 note，舊鍵刪掉；再開一次結果一樣', async () => {
    localStorage.setItem(KEY, JSON.stringify(UNITS_TUTOR));
    localStorage.setItem(OLD, JSON.stringify(OLD_NOTES));
    const { store, review } = await openTab();
    expect(store.readRecord('note', 'ma/exp_log')).toEqual({ quick: '2026-12-20', tests: { basic: { right: 3, total: 4, at: Date.parse('2026-12-21T00:00:00+08:00') } }, seen: { [R1]: [0, 0], [R2]: [1, 0] }, exam: {} });
    expect(review.notesOf('ma/exp_log')).toEqual({ quick: '2026-12-20', tests: { basic: { right: 3, total: 4, at: '2026-12-21' } }, seen: { [R1]: 0, [R2]: 1 } });
    expect(localStorage.getItem(OLD)).toBeNull();
    expect(localStorage.getItem(KEPT)).toBeNull();
    const text = localStorage.getItem(KEY);
    const again = await openTab();
    expect(again.store.recordsNow().size).toBe(5);
    expect(localStorage.getItem(KEY)).toBe(text);
  });
  it('已經有時間的紀錄贏過搬來的', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ kind: 'note', key: 'ma/exp_log', at: 5000, data: { ...emptyNote(), seen: { [R1]: [1, NOW - 10] } } }].map((r) => ({ ...r, at: NOW - 10 }))));
    localStorage.setItem(OLD, JSON.stringify(OLD_NOTES));
    const { store } = await openTab();
    expect(store.readRecord('note', 'ma/exp_log')?.seen).toEqual({ [R1]: [1, NOW - 10], [R2]: [1, 0] });
  });
  it('這台有「全部刪除」的紀錄時，搬來的不會靜靜不見', async () => {
    localStorage.setItem(KEY, JSON.stringify([{ kind: 'reset', key: 'me', at: NOW - 50, data: {} }]));
    localStorage.setItem(OLD, JSON.stringify(OLD_NOTES));
    const { store } = await openTab();
    expect(Object.keys(store.readRecord('note', 'ma/exp_log')?.seen ?? {})).toHaveLength(2);
    expect(localStorage.getItem(OLD)).toBeNull();
    // 只有日期的 10 分鐘版留不進去，原文留著。
    expect(JSON.parse((raw(KEPT) as { text: string }[])[0]!.text)).toEqual({ units: { 'ma/exp_log': { quick: '2026-12-20' } } });
  });
  it('部分損壞：好的搬走，搬不了的原文留著', async () => {
    const units = { ...OLD_NOTES.units, 'xx/bad': { seen: { a: 1 } }, 'ma/seq': { quick: 5, tests: { basic: 'x', top: { right: 1, total: 4, at: '2026-12-22' }, hard: 1 }, seen: { [R1]: 1, nope: 0, [R2]: 'x' }, later: 7 }, 'ma/vec': 3 };
    localStorage.setItem(OLD, JSON.stringify({ units }));
    const { store } = await openTab();
    expect(store.readRecord('note', 'ma/seq')).toMatchObject({ quick: null, tests: { top: { right: 1, total: 4 } }, seen: { [R1]: [1, 0] } });
    expect(localStorage.getItem(OLD)).toBeNull();
    const kept = raw(KEPT) as { from: string; text: string }[];
    expect(kept).toHaveLength(1);
    expect(kept[0]?.from).toBe(OLD);
    expect(JSON.parse(kept[0]!.text)).toEqual({ units: { 'xx/bad': { seen: { a: 1 } }, 'ma/seq': { quick: 5, tests: { basic: 'x', hard: 1 }, seen: { nope: 0, [R2]: 'x' }, later: 7 }, 'ma/vec': 3 } });
  });
  it.each(['{壞掉', '[]', 'null', '{"units":[]}', ''])('整份壞掉（%s）：原文先留好才刪舊鍵', async (text) => {
    localStorage.setItem(OLD, text);
    const { store } = await openTab();
    expect(store.recordsNow().size).toBe(0);
    expect(localStorage.getItem(OLD)).toBeNull();
    expect(raw(KEPT)).toMatchObject([{ from: OLD, text }]);
  });
  it('空間滿了：舊鍵還在，這一次照樣看得到；有空間之後再開就搬完', async () => {
    localStorage.setItem(OLD, JSON.stringify(OLD_NOTES));
    const full = only(KEY, KEPT);
    const { store, review } = await openTab();
    expect(review.notesOf('ma/exp_log').quick).toBe('2026-12-20');
    expect(localStorage.getItem(OLD)).toBe(JSON.stringify(OLD_NOTES));
    expect(localStorage.getItem(KEY)).toBeNull();
    full.mockRestore();
    // 同一個分頁：下一次寫入就連同搬來的一起存好。
    store.writePrefs({ timer: true });
    expect(list().map((r) => r.kind).sort()).toEqual(['note', 'note', 'prefs']);
    const next = await openTab();
    expect(next.review.notesOf('ma/exp_log').quick).toBe('2026-12-20');
    expect(localStorage.getItem(OLD)).toBeNull();
  });
  it('壞的部分沒有地方留：舊鍵不刪', async () => {
    localStorage.setItem(OLD, '{壞掉');
    only(KEPT);
    await openTab().then((t) => t.store.recordsNow());
    expect(localStorage.getItem(OLD)).toBe('{壞掉');
  });
  it('搬到一半關掉（寫好了、舊鍵還沒刪）：再開一次不會重複，刪掉舊鍵', async () => {
    localStorage.setItem(OLD, JSON.stringify(OLD_NOTES));
    const remove = broken({ remove: true });
    const first = await openTab();
    first.store.recordsNow();
    expect(localStorage.getItem(OLD)).not.toBeNull();
    const text = localStorage.getItem(KEY);
    remove.mockRestore();
    const { store } = await openTab();
    expect(store.recordsNow().size).toBe(2);
    expect(localStorage.getItem(KEY)).toBe(text);
    expect(localStorage.getItem(OLD)).toBeNull();
  });
  it('還開著的舊版分頁又寫了舊鍵：再搬一次', async () => {
    const { store } = await openTab();
    expect(store.recordsNow().size).toBe(0);
    localStorage.setItem(OLD, JSON.stringify(OLD_NOTES));
    notify(OLD);
    expect(store.recordsNow().size).toBe(2);
    expect(localStorage.getItem(OLD)).toBeNull();
  });
});

describe('壞掉的資料', () => {
  it.each(['{oops', '{"a":1}', '5', '[{"kind":"unit","key":"ma/exp'])('整份讀不懂（%s）：先留原文才覆蓋', async (text) => {
    localStorage.setItem(KEY, text);
    const { store } = await openTab();
    expect(store.recordsNow().size).toBe(0);
    expect(localStorage.getItem(KEY)).toBe(text);
    expect(store.writePrefs({ timer: true })).toBe(true);
    expect(list()).toHaveLength(1);
    expect(raw(KEPT)).toMatchObject([{ from: KEY, text }]);
    expect(store.keptTexts()).toHaveLength(1);
  });
  it('原文沒有地方留：不覆蓋，只留在記憶體並回報沒存；學生刪掉舊的之後就存得進去', async () => {
    localStorage.setItem(KEY, '{oops');
    const full = only(KEPT);
    const { store } = await openTab();
    expect(store.writePrefs({ timer: true })).toBe(false);
    expect(store.prefsOf(store.recordsNow()).timer).toBe(true);
    expect(localStorage.getItem(KEY)).toBe('{oops');
    expect(store.keptTexts()).toMatchObject([{ text: '{oops' }]);
    full.mockRestore();
    store.dropKept();
    expect(store.keptTexts()).toEqual([]);
    expect(list()).toMatchObject([{ kind: 'prefs', data: { timer: true } }]);
  });
  it('不認得的那幾筆：不顯示，寫回去原樣還在；清掉時一起清', async () => {
    const strange = [{ kind: 'thread', key: 'x', at: 1, data: { a: 1 } }, { v: 9, note: '以後的格式' }, { kind: 'unit', key: 'ma/z', at: 'x' }, null, 'text'];
    localStorage.setItem(KEY, JSON.stringify([strange[0], UNITS_TUTOR[0], ...strange.slice(1)]));
    const { store, actions } = await openTab();
    expect(store.recordsNow().size).toBe(1);
    actions.finishQuick(UNIT);
    actions.recordAnswers(UNIT, [{ ref: R1, skill: null, result: 'wrong' }]);
    expect(list().slice(-5)).toEqual(strange);
    expect(list()).toHaveLength(8);
    store.clearRecords(false);
    expect(localStorage.getItem(KEY)).toBeNull();
    actions.finishQuick(UNIT);
    expect(localStorage.getItem(KEY)).not.toContain('以後的格式');
  });
  it('不認得的超過 200 筆：多的另外留著，一筆都沒有少', async () => {
    localStorage.setItem(KEY, JSON.stringify(Array.from({ length: 230 }, (_, i) => ({ v: 9, i }))));
    const { store } = await openTab();
    store.writePrefs({ timer: true });
    expect(list()).toHaveLength(201);
    expect(JSON.parse((raw(KEPT) as { text: string }[])[0]!.text)).toHaveLength(30);
  });
  it('另外留的最多三份：滿了保留最早的，第四份不覆蓋', async () => {
    for (let i = 1; i <= 4; i += 1) {
      localStorage.setItem(KEY, `{壞${i}`);
      const { store } = await openTab();
      expect(store.writePrefs({ timer: true })).toBe(i < 4);
    }
    expect((raw(KEPT) as { text: string }[]).map((k) => k.text)).toEqual(['{壞1', '{壞2', '{壞3']);
    expect(localStorage.getItem(KEY)).toBe('{壞4');
  });
});

describe('兩個分頁', () => {
  it('各做不同的題、同時做同一單元：全部留下', async () => {
    const [a, b] = [await openTab(), await openTab()];
    a.store.recordsNow();
    b.store.recordsNow();
    // 沒有收到 storage 事件也一樣：寫入前會重讀。
    a.actions.recordAnswers(UNIT, [{ ref: R1, skill: 'logs', result: 'wrong' }]);
    b.actions.recordAnswers(UNIT, [{ ref: R2, skill: 'logs', result: 'wrong' }]);
    b.store.writePrefs({ timer: true });
    a.store.writePrefs({ math_track: 'mb' });
    notify(KEY);
    for (const t of [a, b]) {
      expect(t.store.listOf(t.store.recordsNow(), 'item')).toHaveLength(2);
      expect(Object.keys(t.store.readRecord('note', 'ma/exp_log')!.seen)).toHaveLength(2);
      expect(t.store.prefsOf(t.store.recordsNow())).toMatchObject({ timer: true, math_track: 'mb' });
    }
  });
  it('同一筆錯題與同一個單元確認在兩個分頁都做完：只前進一格', async () => {
    const [i1, i2] = [ITEMS[1]!, ITEMS[2]!];
    localStorage.setItem(KEY, JSON.stringify([
      { kind: 'item', key: ITEMS[0]!.ref, at: NOW - 2 * 86_400_000, data: { unit: UNIT, skill: 'logs', stage: 1, due: '2026-12-24', seen: [ITEMS[0]!.ref], mistake: null } },
      { kind: 'unit', key: 'ma/exp_log', at: NOW - 2 * 86_400_000, data: { stage: 0, due: '2026-12-24', seen: [] } },
    ]));
    const [a, b] = [await openTab(), await openTab()];
    const { dueEntries } = await import('./review');
    const due = dueEntries(a.store.recordsNow(), '2026-12-24');
    expect(due).toHaveLength(2);
    b.store.recordsNow();
    const good = (item: TutorItem): TutorAttempt => ({ ref: item.ref, rev: item.rev, step: 'practice', answer: ['A'], result: 'correct', tries: 1, hints: 0, guess: false, secs: 5, mistake: null });
    for (const t of [a, b]) {
      for (const e of due) t.actions.closeReview(e, e.kind === 'unit' ? [i1, i2] : [ITEMS[0]!], e.kind === 'unit' ? [good(i1), good(i2)] : [good(ITEMS[0]!)], '2026-12-24', 2);
    }
    expect(list().find((r) => r.kind === 'unit')?.data).toMatchObject({ stage: 1, due: '2026-12-27' });
    expect(list().find((r) => r.kind === 'item')?.data).toMatchObject({ stage: 2 });
  });
  it('一個分頁清掉之後，另一個分頁記憶體裡的不會寫回來', async () => {
    const [a, b] = [await openTab(), await openTab()];
    a.actions.finishQuick(UNIT);
    notify(KEY);
    expect(b.store.recordsNow().size).toBe(2);
    a.store.clearRecords(false);
    b.store.writePrefs({ timer: true });
    expect(list()).toHaveLength(1);
  });
  it('存不進去的留在記憶體；別的分頁寫了、空間有了之後，兩邊的都存好', async () => {
    const [a, b] = [await openTab(), await openTab()];
    const full = only(KEY);
    expect(a.actions.recordAnswers(UNIT, [{ ref: R1, skill: null, result: 'wrong' }])).toBe(false);
    full.mockRestore();
    b.actions.recordAnswers(UNIT, [{ ref: R2, skill: null, result: 'wrong' }]);
    notify(KEY);
    expect(a.store.listOf(a.store.recordsNow(), 'item')).toHaveLength(2);
    a.store.writePrefs({ timer: true });
    expect(list().filter((r) => r.kind === 'item')).toHaveLength(2);
  });
});

describe('這台的紀錄是誰的', () => {
  const me = (id: string) => ({ user: { id, email: `${id}@x.tw`, role: 'student', ai_status: 'none' }, pending_consents: [], onboarded: true }) as unknown as MeResponse;
  /** 用 /api/me 的回應決定登入狀態：和真的打開網頁走同一條路。 */
  async function visit(who: string | null | (() => Response | Promise<Response>), early?: (tab: Tab) => unknown): Promise<Tab> {
    const tab = await openTab();
    early?.(tab);
    const body = typeof who === 'function' ? who : () => new Response(JSON.stringify(who === null ? { user: null } : me(who)), { headers: { 'content-type': 'application/json' } });
    const { FEATURES_ON, signedInMe } = await import('../account/testing');
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const path = new URL(String(input instanceof Request ? input.url : input), 'http://x').pathname;
      if (path === '/api/features') return new Response(JSON.stringify(FEATURES_ON), { headers: { 'content-type': 'application/json' } });
      if (typeof who === 'string') {
        const m = signedInMe({}) as MeResponse & { user: { id: string } };
        return new Response(JSON.stringify({ ...m, user: { ...m.user, id: who } }), { headers: { 'content-type': 'application/json' } });
      }
      return body();
    });
    const { createElement } = await import('react');
    const { render, waitFor } = await import('@testing-library/react');
    let loading = true;
    const Probe = () => ((loading = tab.api.useMe().loading), null);
    render(createElement(tab.api.SessionProvider, null, createElement(Probe)));
    await waitFor(() => expect(loading).toBe(false));
    return tab;
  }
  const seed = (owner?: string) => {
    localStorage.setItem(KEY, JSON.stringify(UNITS_TUTOR));
    localStorage.setItem(PRACTICE, JSON.stringify({ k: { refs: [R1], revs: ['r'], mode: 'each', label: '', answers: { [R1]: ['A'] }, hints: {}, checked: [], accepted: [], self: {}, saved: [], finished: false, at: 1 } }));
    if (owner) localStorage.setItem(OWNER, owner);
  };
  const snapshot = () => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]));
  afterEach(async () => (await import('@testing-library/react')).cleanup());

  it.each([[undefined], ['guest']])('訪客的（%s）：登入後第一次寫入改成他的，只看不算', async (owner) => {
    seed(owner);
    const t = await visit('A');
    expect(t.store.recordsNow().size).toBe(3);
    expect(t.owner.studyOwner()).toBe('guest');
    t.actions.finishQuick(UNIT);
    expect(localStorage.getItem(OWNER)).toBe('A');
    expect(list()).toHaveLength(4);
  });
  it('訪客自己用：不寫擁有者以外的東西，登出狀態照樣可用', async () => {
    seed();
    const t = await visit(null);
    expect(t.api.getSessionNow().session).toBe('out');
    expect(t.store.recordsNow().size).toBe(3);
    expect(t.actions.finishQuick(UNIT)).toBe(true);
    expect(localStorage.getItem(OWNER)).toBeNull();
  });
  it('A 的，A 登入：可用', async () => {
    seed('A');
    const t = await visit('A');
    expect(t.owner.studyLock()).toBeNull();
    expect(t.store.recordsNow().size).toBe(3);
    expect(t.review.loadSession('k')).not.toBeNull();
  });
  it.each([['B', 'other'], [null, 'out']] as const)('A 的，現在是 %s：鎖住，不顯示、不寫入；練習只留在記憶體', async (who, lock) => {
    seed('A');
    localStorage.setItem(OLD, JSON.stringify(OLD_NOTES));
    localStorage.setItem(KEPT, JSON.stringify([{ at: 1, from: KEY, text: 'A 的' }]));
    const before = snapshot();
    const t = await visit(who);
    expect(t.owner.studyLock()).toBe(lock);
    expect(t.store.recordsNow().size).toBe(0);
    expect(t.store.keptTexts()).toEqual([]);
    expect(t.review.loadSession('k')).toBeNull();
    expect(t.actions.recordAnswers(UNIT, [{ ref: R2, skill: null, result: 'wrong' }])).toBe(false);
    expect(t.store.listOf(t.store.recordsNow(), 'item')).toHaveLength(1);
    expect(t.review.saveSession('mine', { refs: [], revs: [], mode: 'each', label: '', answers: {}, hints: {}, checked: [], accepted: [], self: {}, saved: [], finished: false, at: 1 })).toBe(false);
    t.store.clearRecords(false);
    expect(t.store.replaceRecords([], false)).toBe(false);
    t.store.dropKept();
    expect(snapshot()).toEqual(before);
  });
  it.each([
    ['500', () => new Response('{}', { status: 500 })],
    ['斷線', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['逾時', () => Promise.reject(new DOMException('timeout', 'TimeoutError'))],
    ['格式不對', () => new Response('{"user":{"id":3}}', { headers: { 'content-type': 'application/json' } })],
    ['HTML', () => new Response('<!doctype html><p>維護中</p>', { headers: { 'content-type': 'text/html' } })],
    ['空的', () => new Response('')],
  ])('/api/me 回來的是%s：unknown，自己的紀錄照用、照寫，擁有者不變', async (_, answer) => {
    seed('A');
    const t = await visit(answer);
    expect(t.api.getSessionNow().session).toBe('unknown');
    expect(t.owner.studyLock()).toBeNull();
    expect(t.store.recordsNow().size).toBe(3);
    expect(t.actions.finishQuick(UNIT)).toBe(true);
    expect(localStorage.getItem(OWNER)).toBe('A');
    expect(list()).toHaveLength(4);
  });
  it('A 的，還在讀是誰：先不顯示、不寫入；等太久（4 秒）或讀不到就照用，確定是 B 就鎖住', async () => {
    seed('A');
    const before = snapshot();
    let answer: (r: Response) => void = () => undefined;
    const answered = new Promise<Response>((done) => (answer = done));
    const t = await openTab();
    vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    const { FEATURES_ON, signedInMe } = await import('../account/testing');
    const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } });
    vi.stubGlobal('fetch', (url: string) => (String(url).endsWith('/api/features') ? Promise.resolve(json(FEATURES_ON)) : answered));
    const { createElement } = await import('react');
    const { act, render } = await import('@testing-library/react');
    await act(async () => void render(createElement(t.api.SessionProvider, null)));
    expect([t.owner.studyLock(), t.store.recordsNow().size, t.actions.finishQuick(UNIT)]).toEqual(['loading', 0, false]);
    expect(snapshot()).toEqual(before);
    await act(async () => void vi.advanceTimersByTime(t.api.SESSION_WAIT_MS));
    expect(t.owner.studyLock()).toBeNull();
    expect(t.store.recordsNow().size).toBe(3);
    await act(async () => {
      const m = signedInMe({}) as MeResponse & { user: { id: string } };
      answer(json({ ...m, user: { ...m.user, id: 'B' } }));
      await answered;
    });
    await vi.waitFor(() => expect(t.owner.studyLock()).toBe('other'));
    expect(t.store.recordsNow().size).toBe(0);
  });
  it('這個分頁確定過是 B：重新整理時讀不到 /api/me，A 的還是鎖著；B 登出之後就忘掉', async () => {
    seed('A');
    await visit('B');
    const down = () => new Response('{}', { status: 500 });
    expect((await visit(down)).owner.studyLock()).toBe('other');
    await visit(null);
    expect((await visit(down)).owner.studyLock()).toBeNull();
  });
  it.each([['A', 'A'], [null, null]] as const)('還不知道是誰時就做了題，後來確定是 %s：不等下一次寫入就記好', async (who, owner) => {
    // visit() 先開分頁、再問 /api/me；問到之前先寫一筆。
    const t = await visit(who, (tab) => tab.actions.finishQuick(UNIT));
    expect(localStorage.getItem(OWNER)).toBe(owner);
    expect(t.store.recordsNow().size).toBe(2);
  });
  it('還不知道是誰時只看沒寫：不改擁有者', async () => {
    seed();
    await visit('A', (tab) => tab.store.recordsNow());
    expect(localStorage.getItem(OWNER)).toBeNull();
  });
  it('擁有者記不下來（空間滿）：不寫進 localStorage，登出後也不留給下一個人看', async () => {
    const t = await visit('A');
    const full = only(OWNER);
    expect(t.actions.finishQuick(UNIT)).toBe(false);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(t.store.recordsNow().size).toBe(2);
    expect(t.owner.studyOwner()).toBe('A');
    full.mockRestore();
    expect(t.actions.recordAnswers(UNIT, [{ ref: R1, skill: null, result: 'wrong' }])).toBe(true);
    expect(localStorage.getItem(OWNER)).toBe('A');
    expect(list().map((r) => r.kind).sort()).toEqual(['item', 'note', 'unit']);
  });
  it('清掉：不認得的、另外留著的、做到一半的、還沒搬的、基礎能力的都不見，擁有者也拿掉', async () => {
    seed('A');
    localStorage.setItem(KEY, JSON.stringify([...UNITS_TUTOR, { v: 9 }]));
    localStorage.setItem(OLD, '{壞');
    localStorage.setItem(KEPT, '[]');
    localStorage.setItem('gsat-study-today:v1', '{}');
    localStorage.setItem('gsat-foundation:v1:math', '{}');
    localStorage.setItem('gsat-ui:v1', '{}');
    const t = await visit(null);
    t.owner.eraseStudyKeys(true);
    expect(Object.keys(snapshot())).toEqual(['gsat-ui:v1']);
    expect(t.owner.studyLock()).toBeNull();
    expect(t.actions.finishQuick(UNIT)).toBe(true);
    expect(localStorage.getItem(KEY)).not.toContain('"v":9');
  });

  describe('登出', () => {
    /** 會同步的帳號：server 是帳號裡存著的。 */
    const cloud = (o: { put?: () => Response | Promise<Response>; server?: TutorRecord[]; logout?: number } = {}) => {
      const server: TutorRecord[] = [...(o.server ?? [])];
      const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });
      vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(String(input instanceof Request ? input.url : input), 'http://x').pathname;
        if (path === '/auth/logout') return o.logout ? json({}, o.logout) : new Response(null, { status: 204 });
        if (init?.method === 'PUT') {
          if (o.put) return o.put();
          server.push(...(JSON.parse(String(init.body)) as { records: TutorRecord[] }).records);
          return json({ records: [] });
        }
        return json({ records: server, next_cursor: null });
      });
      return server;
    };
    const syncOn = (id: string) => localStorage.setItem('gsat-tutor-sync:v1', JSON.stringify({ user: id, reset: 0 }));

    it('有同步、確定都存好了：清掉，連同做到一半的', async () => {
      seed('A');
      const t = await visit('A');
      syncOn('A');
      const server = cloud();
      expect(t.leave.hasHalfDone()).toBe(true);
      await t.leave.leave('/auth/logout', false);
      expect(server).toHaveLength(3);
      expect(localStorage.length).toBe(0);
    });
    it.each([
      ['伺服器出錯', { put: () => new Response('{}', { status: 500 }) }],
      ['斷線', { put: () => Promise.reject(new TypeError('x')) }],
      ['伺服器說好了但其實沒有收', { put: () => new Response('{"records":[]}', { headers: { 'content-type': 'application/json' } }) }],
      ['有一筆太大', { put: () => new Response('{}', { status: 413 }) }],
    ])('有同步、%s：全部留著，擁有者不變，登出後鎖住，本人再登入看得到', async (_, o) => {
      seed('A');
      const t = await visit('A');
      syncOn('A');
      cloud(o);
      const before = localStorage.getItem(KEY);
      await t.leave.leave('/auth/logout', false);
      expect(localStorage.getItem(KEY)).toBe(before);
      expect(localStorage.getItem(OWNER)).toBe('A');
      expect((await visit(null)).store.recordsNow().size).toBe(0);
      expect((await visit('B')).store.recordsNow().size).toBe(0);
      expect((await visit('A')).store.recordsNow().size).toBe(3);
    });
    it('有同步、伺服器一直沒有回應：最多等 4 秒，留著', async () => {
      seed('A');
      const t = await visit('A');
      syncOn('A');
      cloud({ put: () => new Promise<Response>(() => undefined) });
      const from = performance.now();
      await t.leave.leave('/auth/logout', false);
      expect(performance.now() - from).toBeLessThan(6000);
      expect(list()).toHaveLength(3);
    }, 15_000);
    it('沒開同步：不清；勾了「也清掉」才清', async () => {
      seed('A');
      const t = await visit('A');
      cloud();
      await t.leave.leave('/auth/logout', false);
      expect(list()).toHaveLength(3);
      await t.leave.leave('/auth/logout', true);
      expect(localStorage.length).toBe(0);
    });
    describe('基礎能力那一份各自同步', () => {
      const FND = 'gsat-foundation:v1:math';
      const FND_SYNC = 'gsat-foundation:v1:sync';
      /** flush：帳號裡是不是有完整的一份。 */
      const withFoundation = async (user: string, flush: boolean) => {
        vi.doMock('../foundation/sync', () => ({ flushAll: () => Promise.resolve(flush) }));
        localStorage.setItem(FND, '{}');
        localStorage.setItem(FND_SYNC, JSON.stringify({ user }));
        return visit('A');
      };
      afterEach(() => vi.doUnmock('../foundation/sync'));
      it('兩邊都存好了：都清', async () => {
        seed('A');
        const t = await withFoundation('A', true);
        syncOn('A');
        cloud();
        await t.leave.leave('/auth/logout', false);
        expect(localStorage.length).toBe(0);
      });
      it.each([
        ['單元存好了、基礎能力沒送出去：只清單元，擁有者留著', 'A', false, true, 0, true],
        ['基礎能力存好了、單元沒開同步：只清基礎能力，擁有者留著', 'A', true, false, 3, false],
        ['基礎能力是替別人同步的：不清', 'B', true, true, 0, true],
      ])('%s', async (_, user, flush, unitSync, left, kept) => {
        seed('A');
        const t = await withFoundation(user, flush);
        if (unitSync) syncOn('A');
        cloud();
        await t.leave.leave('/auth/logout', false);
        expect(localStorage.getItem(KEY) === null ? 0 : list().length).toBe(left);
        expect(localStorage.getItem(FND) !== null).toBe(kept);
        expect(localStorage.getItem(OWNER)).toBe('A');
      });
      it('這台只有基礎能力、存好了：連擁有者的記號一起拿掉', async () => {
        localStorage.setItem(OWNER, 'A');
        const t = await withFoundation('A', true);
        cloud();
        await t.leave.leave('/auth/logout', false);
        expect(localStorage.length).toBe(0);
      });
    });
    it('登出沒有成功：什麼都不動', async () => {
      seed('A');
      const t = await visit('A');
      cloud({ logout: 500 });
      await expect(t.leave.leave('/auth/logout', true)).rejects.toThrow();
      expect(list()).toHaveLength(3);
    });
    it('B 登出、刪除帳號：不動 A 留在這台的', async () => {
      seed('A');
      const t = await visit('B');
      cloud();
      await t.leave.leave('/auth/logout', true);
      t.leave.eraseAfterDelete();
      expect(list()).toHaveLength(3);
      expect(localStorage.getItem(OWNER)).toBe('A');
    });
  });
  it('開始同步選「不是我的」：不認得的、另外留著的、上一個人的都不留；選「是我的」全部留著', async () => {
    for (const merge of [false, true]) {
      localStorage.clear();
      seed();
      localStorage.setItem(KEY, JSON.stringify([...UNITS_TUTOR, { kind: 'note', key: 'ma/exp_log', at: NOW - 1000, data: { quick: null, tests: {}, seen: { [R1]: [1, 0] }, exam: {} } }, { v: 9 }]));
      localStorage.setItem(KEPT, JSON.stringify([{ at: 1, from: KEY, text: 'x' }]));
      const t = await visit('A');
      vi.stubGlobal('fetch', async () => new Response('{"records":[],"next_cursor":null}', { headers: { 'content-type': 'application/json' } }));
      // 帳號以前刪除過：這台的時間都改到刪除之後，連不知道時間的那一題也要在。
      await t.sync.startSync('A', { records: [{ kind: 'reset', key: 'me', at: NOW - 500, data: {} }], hasProgress: false }, merge);
      expect(t.store.listOf(t.store.recordsNow(), 'item')).toHaveLength(merge ? 2 : 0);
      expect(Object.keys(t.store.readRecord('note', 'ma/exp_log')?.seen ?? {})).toHaveLength(merge ? 1 : 0);
      expect(localStorage.getItem(KEY)?.includes('"v":9')).toBe(merge);
      expect(localStorage.getItem(KEPT) !== null).toBe(merge);
    }
  });
});

describe('上限', () => {
  const item = (n: number, o: { stage?: number; due?: string | null; at?: number }) => ({ kind: 'item', key: `unit:ma.exp_log.q${n}#1`, at: o.at ?? NOW - n, data: { unit: UNIT, skill: null, stage: o.stage ?? 0, due: o.due === undefined ? '2026-12-25' : o.due, seen: [], mistake: null } });
  it('1001 題錯題：先刪走完四次的，還排著的與考前沒有日期的都在', async () => {
    const max = TUTOR_LIMITS.records.item;
    const list0 = Array.from({ length: max }, (_, i) => item(i, i === 0 ? { at: NOW - 99 * 86_400_000 } : i === 1 ? { stage: 2, due: null, at: NOW - 98 * 86_400_000 } : i === 2 ? { stage: 4, due: null, at: NOW } : {}));
    localStorage.setItem(KEY, JSON.stringify(list0));
    const { store, actions } = await openTab();
    actions.recordAnswers(UNIT, [{ ref: 'unit:ma.exp_log.new#1', skill: null, result: 'wrong' }]);
    const keys = new Set(store.listOf(store.recordsNow(), 'item').map((r) => r.key));
    expect(keys.size).toBe(max);
    expect([0, 1, 2].map((n) => keys.has(`unit:ma.exp_log.q${n}#1`))).toEqual([true, true, false]);
    expect(keys.has('unit:ma.exp_log.new#1')).toBe(true);
  });
});
