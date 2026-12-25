/** 歷屆題與題型練習寫錯回到單元（docs/design/one-study.md §2.10、§7.2 的 8）。 */
import { emptyNote, type NoteMark, type TutorRecord } from '@gsat/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WAITING_KEY } from './owner';
import { pastRecords } from './pastPaper';

const NOW = Date.parse('2026-10-05T10:00:00+08:00');
const PAPER = 'gsat-matha-115';
const KEY = 'gsat-tutor:v1';
const day = (n: number): string => `2026-10-${String(5 + n).padStart(2, '0')}`;

type Rec = TutorRecord;
const mapOf = (...list: Rec[]) => new Map(list.map((r) => [`${r.kind} ${r.key}`, r]));
const stamp = () => NOW;
const wrong = (at = NOW): NoteMark => [0, at];
const right = (at = NOW): NoteMark => [1, at];
const unit = (key: string, data: object | null): Rec => ({ kind: 'unit', key, at: NOW - 86_400_000, data }) as Rec;
const dues = (list: readonly Rec[]) => Object.fromEntries(list.flatMap((r) => (r.kind === 'unit' && r.data ? [[r.key, r.data.due]] : [])));
const examIn = (list: readonly Rec[], key: string) => list.find((r) => r.kind === 'note' && r.key === key)?.data;

describe('寫進哪些紀錄、排哪一天', () => {
  it('錯的排明天的單元確認，對的只記；對不到單元的不記；題號「A」「一(1)」照記', () => {
    const out = pastRecords(mapOf(), stamp, 'ast-matha-105', { 3: wrong(), 4: right(), A: wrong(), '一(1)': wrong(), 9: wrong() }, { 3: ['mj/limit'], 4: ['mj/integral'], A: ['mj/limit'], '一(1)': ['mj/prob'] });
    expect(examIn(out, 'mj/limit')).toMatchObject({ exam: { 'ast-matha-105#3': [0, NOW], 'ast-matha-105#A': [0, NOW] }, seen: {}, quick: null });
    expect(examIn(out, 'mj/integral')).toMatchObject({ exam: { 'ast-matha-105#4': [1, NOW] } });
    expect(examIn(out, 'mj/prob')).toMatchObject({ exam: { 'ast-matha-105#一(1)': [0, NOW] } });
    expect(dues(out)).toEqual({ 'mj/limit': day(1), 'mj/prob': day(1) });
    expect(JSON.stringify(out)).not.toContain('#9');
  });
  it('錯 8 個單元：明天、後天、大後天 3、3、2 個，錯得多的先', () => {
    const marks: Record<string, NoteMark> = {};
    const units: Record<string, string[]> = {};
    let no = 0;
    // u1 錯 1 題 … u8 錯 8 題。
    for (let u = 1; u <= 8; u += 1) for (let k = 0; k < u; k += 1) {
      no += 1;
      marks[no] = wrong();
      units[no] = [`ma/u${u}`];
    }
    expect(dues(pastRecords(mapOf(), stamp, PAPER, marks, units))).toEqual({ 'ma/u8': day(1), 'ma/u7': day(1), 'ma/u6': day(1), 'ma/u5': day(2), 'ma/u4': day(2), 'ma/u3': day(2), 'ma/u2': day(3), 'ma/u1': day(3) });
  });
  it('同一天寫第二份：明天已經有 3 個就往後排', () => {
    const first = pastRecords(mapOf(), stamp, PAPER, { 1: wrong(), 2: wrong(), 3: wrong() }, { 1: ['ma/a'], 2: ['ma/b'], 3: ['ma/c'] });
    expect(dues(pastRecords(mapOf(...first), stamp, 'gsat-matha-114', { 1: wrong(), 2: wrong() }, { 1: ['ma/d'], 2: ['ma/a'] }))).toEqual({ 'ma/d': day(2) });
  });
  it('一題兩單元：兩邊都列，只排第一個', () => {
    const out = pastRecords(mapOf(), stamp, PAPER, { 5: wrong() }, { 5: ['ma/a', 'ma/b'] });
    expect([examIn(out, 'ma/a'), examIn(out, 'ma/b')].map((n) => Object.keys((n as { exam: object }).exam))).toEqual([[`${PAPER}#5`], [`${PAPER}#5`]]);
    expect(dues(out)).toEqual({ 'ma/a': day(1) });
  });
  it('更早的不動、比較晚的往前移、階段不變；取消過提醒的只列不排；走完四格的再排', () => {
    const map = mapOf(
      unit('ma/early', { stage: 1, due: day(0), seen: [] }),
      unit('ma/late', { stage: 2, due: day(9), seen: ['unit:ma.late.b01#1'] }),
      unit('ma/off', null),
      unit('ma/done', { stage: 4, due: null, seen: [] }),
    );
    const out = pastRecords(map, stamp, PAPER, { 1: wrong(), 2: wrong(), 3: wrong(), 4: wrong() }, { 1: ['ma/early'], 2: ['ma/late'], 3: ['ma/off'], 4: ['ma/done'] });
    expect(out.filter((r) => r.kind === 'unit').map((r) => [r.key, r.data])).toEqual([
      ['ma/late', { stage: 2, due: day(1), seen: ['unit:ma.late.b01#1'] }],
      ['ma/done', { stage: 4, due: day(1), seen: [] }],
    ]);
    expect(examIn(out, 'ma/off')).toMatchObject({ exam: { [`${PAPER}#3`]: [0, NOW] } });
  });
  it('同樣的再寫一次：沒有新的作答，也不再排', () => {
    const units = { 1: ['ma/a'] };
    const first = pastRecords(mapOf(), stamp, PAPER, { 1: wrong() }, units);
    // 學生之後複習過，排到更後面。
    const map = mapOf(...first.filter((r) => r.kind === 'note'), unit('ma/a', { stage: 1, due: day(4), seen: [] }));
    expect(pastRecords(map, stamp, PAPER, { 1: wrong() }, units)).toEqual(first.filter((r) => r.kind === 'note'));
  });
  it('之後做對就從清單消失；較早的作答蓋不過較晚的', () => {
    const map = mapOf({ kind: 'note', key: 'ma/a', at: NOW, data: { ...emptyNote(), exam: { [`${PAPER}#1`]: [0, NOW] } } });
    expect(examIn(pastRecords(map, stamp, PAPER, { 1: right(NOW + 5) }, { 1: ['ma/a'] }), 'ma/a')).toMatchObject({ exam: { [`${PAPER}#1`]: [1, NOW + 5] } });
    expect(examIn(pastRecords(map, stamp, PAPER, { 1: right(NOW - 5) }, { 1: ['ma/a'] }), 'ma/a')).toMatchObject({ exam: { [`${PAPER}#1`]: [0, NOW] } });
  });
  it('考前一天寫錯：列出來，但不排在考試那天', () => {
    const at = Date.parse('2027-01-21T10:00:00+08:00');
    const prefs = { kind: 'prefs', key: 'me', at: 1, data: { exam: 'gsat', exam_year: 116, exam_date: null } } as unknown as Rec;
    expect(dues(pastRecords(mapOf(prefs), stamp, PAPER, { 1: wrong(at) }, { 1: ['ma/a'] }))).toEqual({ 'ma/a': null });
  });
});

// ───────────────────────── 下載、重試、換人 ─────────────────────────

const FILES: Record<string, unknown> = {
  [`by-paper/${PAPER}.json`]: { paper: PAPER, units: { 1: ['ma/numbers'], 2: ['ma/numbers', 'ma/circle'], 3: ['ma/circle'] } },
  'by-paper/gsat-math-105.json': { paper: 'gsat-math-105', units: { 1: ['ma/numbers', 'mb/trig_periodic'], 2: ['ma/circle'], 3: ['ma/space', 'mb/space_sphere'] } },
  'by-bank.json': { groups: { 'ai.cz.aaa@2': { 1: ['collocation', 'cloze'], 2: ['cloze'], 3: ['cloze'] } } },
  'index.json': { version: 'x', count: {}, subjects: [{ code: 'ma', name: '數學A', units: [] }, { code: 'mb', name: '數學B', units: [{ code: 'numbers', home: 'ma' }, { code: 'trig_periodic' }, { code: 'space_sphere' }] }] },
};
let down = false;
const fetched: string[] = [];

async function openTab() {
  vi.resetModules();
  const [past, store, actions, owner, api, review, units] = await Promise.all([import('./pastPaper'), import('../tutor/store'), import('../tutor/actions'), import('./owner'), import('../../lib/api'), import('../tutor/review'), import('../../data/units')]);
  return { past, store, actions, owner, api, review, units };
}
const list = (): Rec[] => JSON.parse(localStorage.getItem(KEY) ?? '[]') as Rec[];
const waiting = (): unknown => JSON.parse(sessionStorage.getItem(WAITING_KEY) ?? 'null');

describe('交卷之後', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    down = false;
    fetched.length = 0;
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    vi.stubGlobal('fetch', (url: string) => {
      const name = String(url).split('/data/units/')[1] ?? '';
      fetched.push(name);
      if (down) return Promise.reject(new TypeError('offline'));
      return Promise.resolve(name in FILES ? new Response(JSON.stringify(FILES[name]), { headers: { 'content-type': 'application/json' } }) : new Response('', { status: 404 }));
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('記進單元，還沒寫進去的那一份就清掉', async () => {
    const { past, store } = await openTab();
    await past.notePastPaper(PAPER, [{ label: '1', ok: false }, { label: '2', ok: false }, { label: '3', ok: true }]);
    expect(past.missesIn(store.recordsNow(), PAPER)).toEqual({ count: 2, units: [{ unit: 'ma/numbers', n: 2 }, { unit: 'ma/circle', n: 1 }], refs: ['1', '2'] });
    expect(dues(list())).toEqual({ 'ma/numbers': day(1) });
    expect(waiting()).toBeNull();
  });
  it('開始作答時對照沒載到：交卷時自己再載一次', async () => {
    const { past, units } = await openTab();
    down = true;
    await expect(units.loadPaperUnits(PAPER)).rejects.toThrow();
    down = false;
    await past.notePastPaper(PAPER, [{ label: '1', ok: false }]);
    expect(dues(list())).toEqual({ 'ma/numbers': day(1) });
  });
  it('斷線交卷 → 重新整理 → 隔天再試一次：時間仍是交卷那一刻，排的日子也一樣；再按一次不重複', async () => {
    down = true;
    const first = await openTab();
    await first.past.notePastPaper(PAPER, [{ label: '1', ok: false }]);
    expect(list()).toEqual([]);
    expect(waiting()).toEqual({ [PAPER]: { owner: 'guest', marks: { 1: [0, NOW] } } });

    vi.setSystemTime(NOW + 86_400_000);
    down = false;
    const { past } = await openTab();
    await Promise.all([past.savePast(PAPER), past.savePast(PAPER)]);
    expect(list().find((r) => r.kind === 'note')?.data).toMatchObject({ exam: { [`${PAPER}#1`]: [0, NOW] } });
    expect(dues(list())).toEqual({ 'ma/numbers': day(1) });
    const before = localStorage.getItem(KEY);
    await past.savePast(PAPER);
    expect(localStorage.getItem(KEY)).toBe(before);
  });
  it('空間滿了：留著可以再試，再試成功才拿掉', async () => {
    const { past } = await openTab();
    const real = globalThis.localStorage;
    vi.stubGlobal('localStorage', { getItem: (k: string) => real.getItem(k), removeItem: (k: string) => real.removeItem(k), setItem: () => { throw new DOMException('full', 'QuotaExceededError'); }, key: () => null, length: 0 });
    await past.notePastPaper(PAPER, [{ label: '1', ok: false }]);
    expect(waiting()).toMatchObject({ [PAPER]: { marks: { 1: [0, NOW] } } });
    vi.stubGlobal('localStorage', real);
    await past.savePast(PAPER);
    expect(dues(list())).toEqual({ 'ma/numbers': day(1) });
    expect(waiting()).toBeNull();
  });
  it('等對照的時候換了人：不寫進下一個人的紀錄', async () => {
    const { past, owner } = await openTab();
    localStorage.setItem(owner.OWNER_KEY, 'user-a');
    down = true;
    await past.notePastPaper(PAPER, [{ label: '1', ok: false }]);
    down = false;
    // 共用電腦：A 的清掉了，現在是 B 的。
    localStorage.setItem(owner.OWNER_KEY, 'user-b');
    await past.savePast(PAPER);
    expect(list()).toEqual([]);
    expect(waiting()).toBeNull();
  });
  describe('登入的人', () => {
    /** 用真的 SessionProvider 走一次：who 換了就是換人登入或登出。 */
    async function session(t: Awaited<ReturnType<typeof openTab>>) {
      const { FEATURES_ON, signedInMe } = await import('../account/testing');
      const { createElement } = await import('react');
      const { act, render } = await import('@testing-library/react');
      const files = globalThis.fetch;
      let refresh: () => Promise<void> = async () => undefined;
      let answer: Promise<string | null> = Promise.resolve(null);
      const json = (v: unknown) => new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } });
      vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
        if (String(url).endsWith('/api/features')) return json(FEATURES_ON);
        if (!String(url).endsWith('/api/me')) return files(url, init);
        const who = await answer;
        const m = signedInMe({}) as { user: object };
        return json(who === null ? { user: null } : { ...m, user: { ...m.user, id: who } });
      });
      const Probe = () => ((refresh = t.api.useMe().refresh), null);
      return async (who: string | null | Promise<string | null>) => {
        answer = Promise.resolve(who);
        await act(async () => {
          if (document.querySelector('[data-me]')) return refresh();
          const box = document.createElement('div');
          box.dataset['me'] = '';
          document.body.append(box);
          render(createElement(t.api.SessionProvider, null, createElement(Probe)), { container: box });
        });
      };
    }
    afterEach(async () => {
      (await import('@testing-library/react')).cleanup();
      document.querySelector('[data-me]')?.remove();
    });
    it('還沒有學習紀錄的 A 沒記成：不算訪客的，登出之後不留給 B', async () => {
      const t = await openTab();
      const as = await session(t);
      await as('user-a');
      down = true;
      await t.past.notePastPaper(PAPER, [{ label: '1', ok: false }]);
      expect(waiting()).toEqual({ [PAPER]: { owner: 'user-a', marks: { 1: [0, NOW] } } });
      expect(t.owner.studyOwner()).toBe('guest');
      expect(t.owner.hasStudyData()).toBe(true);
      down = false;
      await as(null);
      expect(waiting()).toBeNull();
      await as('user-b');
      await t.past.savePast(PAPER);
      expect(list()).toEqual([]);
    });
    it('重新整理之後才換人，也一樣不寫', async () => {
      sessionStorage.setItem(WAITING_KEY, JSON.stringify({ [PAPER]: { owner: 'user-a', marks: { 1: [0, NOW] } } }));
      const t = await openTab();
      await (await session(t))('user-b');
      await t.past.savePast(PAPER);
      expect(waiting()).toBeNull();
      expect(list()).toEqual([]);
    });
    it.each([['user-a', { 'ma/numbers': day(1) }], ['user-b', {}]])('A 的裝置，還在讀是誰時交卷，後來是 %s', async (who, want) => {
      localStorage.setItem('gsat-tutor-owner:v1', 'user-a');
      const t = await openTab();
      let known: (v: string) => void = () => undefined;
      await (await session(t))(new Promise<string>((done) => (known = done)));
      expect(t.owner.studyLock()).toBe('loading');
      await t.past.notePastPaper(PAPER, [{ label: '1', ok: false }]);
      expect(list()).toEqual([]);
      expect(waiting()).not.toBeNull();
      known(who);
      await vi.waitFor(() => expect(waiting()).toBeNull());
      expect(dues(list())).toEqual(want);
    });
  });
  it('清掉這台的學習紀錄時，還沒寫進去的一起清', async () => {
    down = true;
    const { past, owner } = await openTab();
    await past.notePastPaper(PAPER, [{ label: '1', ok: false }]);
    owner.eraseStudyKeys(true);
    expect(waiting()).toBeNull();
  });
  it('舊課綱數學：預設記到數學A，準備數學B 的記到數學B（共用的單元放在 ma）', async () => {
    const answers = ['1', '2', '3'].map((label) => ({ label, ok: false }));
    const a = await openTab();
    await a.past.notePastPaper('gsat-math-105', answers);
    expect(Object.keys(dues(list())).sort()).toEqual(['ma/circle', 'ma/numbers', 'ma/space']);
    localStorage.clear();
    const b = await openTab();
    b.store.updateRecords((_, s) => [b.store.recordOf('prefs', 'me', s('prefs', 'me'), { ...b.store.prefsOf(new Map()), math_track: 'mb' })]);
    await b.past.notePastPaper('gsat-math-105', answers);
    expect(Object.keys(dues(list())).sort()).toEqual(['ma/numbers', 'mb/space_sphere']);
  });

  it('題型練習：沒做對的變成錯題，兩個單元的放第一個；做對的不記', async () => {
    const { past, store } = await openTab();
    await past.notePractice('ai.cz.aaa@2', { 1: { status: 'wrong' }, 2: { status: 'correct' }, 3: { status: 'partial' }, 9: { status: 'unanswered' } });
    const items = list().filter((r) => r.kind === 'item');
    expect(items.map((r) => [r.key, (r.data as { unit: unknown }).unit])).toEqual([
      ['bank:ai.cz.aaa@2#1', { subject: 'en', unit: 'collocation' }],
      ['bank:ai.cz.aaa@2#3', { subject: 'en', unit: 'cloze' }],
    ]);
    expect(past.missesIn(store.recordsNow(), 'ai.cz.aaa@2').count).toBe(2);
    expect(waiting()).toBeNull();
  });
  it('題型練習做過的題組，在英文單元算看過（不看版本）；21 天後又算新題；別科不受影響', async () => {
    localStorage.setItem('gsat-bank-practice:v1', JSON.stringify({ v: 1, done: { 'ai.cz.aaa': { version: 1, section: 'cloze', tier: 'basic', at: new Date(NOW).toISOString(), correct: 3, total: 3, hinted: 0 } } }));
    const { review, store } = await openTab();
    const seen = review.seenAtOf(store.recordsNow(), { subject: 'en', unit: 'cloze' });
    expect(seen.get('bank:ai.cz.aaa@2#3')).toBe(NOW);
    expect(seen.has('bank:ai.cz.aaa@2#4')).toBe(false);
    expect([day(0), day(21), day(22)].map((d) => review.isFresh('bank:ai.cz.aaa@2#3', seen, d))).toEqual([false, false, true]);
    expect(review.seenAtOf(store.recordsNow(), { subject: 'ma', unit: 'numbers' }).size).toBe(0);
  });
});
