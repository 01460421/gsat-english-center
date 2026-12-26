/** 單元複習的純函式：批改、文字格式、抽題、複習日期與錯題紀錄。 */
import { parseFillTemplate } from '@gsat/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UnitBank, UnitItem } from '../../data/units';
import { solveNote } from './components';
import { fillWith, gradeItem, matchesShort, numberedTemplate } from './grade';
import { allItems, earlierItems, groupPicked, inBankOrder, itemRef, pickItems, type Picked } from './pick';
import { recordsNow, reloadTutorStore } from '../tutor/store';
import { cancelReview, dueUnits, loadSession, markQuickDone, missReady, notesOf, planReview, recordResults, resetStoreForTests, saveSession, saveTest, unitMisses, unitPlan, type SessionState } from './store';
import { isEnglish, markersIn, parseBlocks, parseInline, plainText } from './text';

describe('核對狀態的說明', () => {
  it('只寫紀錄裡有的，並寫明不是老師核對', () => {
    expect(solveNote({ groups: [], total: 3 })).toContain('目前沒有');
    expect(solveNote({ groups: ['a'], total: 3 })).toMatch(/3 個題組中，1 組有.*不是老師核對.*其他還沒有/);
    expect(solveNote({ groups: ['a', 'b'], total: 2 })).toMatch(/^2 個題組都有.*不是老師核對）。$/);
  });
});

const base: UnitItem = { no: 1, type: 'single', stem: '題', skills: [], steps: [], hints: [], rev: 'r' };
const opts = ['A', 'B', 'C', 'D', 'E'].map((key) => ({ key, text: key }));

describe('批改', () => {
  it('單選、沒作答、非選', () => {
    const q = { ...base, options: opts, answer: ['B'] };
    expect(gradeItem(q, ['B'])).toMatchObject({ outcome: 'right', score: 1 });
    expect(gradeItem(q, ['A']).outcome).toBe('wrong');
    expect(gradeItem(q, undefined).outcome).toBe('blank');
    expect(gradeItem({ ...base, type: 'constructed' }, ['x'])).toMatchObject({ outcome: 'self', score: 0 });
  });
  it('多選：五個選項錯一個得 3/5、錯兩個 1/5、錯三個 0', () => {
    const q: UnitItem = { ...base, type: 'multi', options: opts, answer: ['A', 'C'] };
    expect(gradeItem(q, ['A', 'C'])).toMatchObject({ outcome: 'right', score: 1, off: 0 });
    expect(gradeItem(q, ['A'])).toMatchObject({ outcome: 'partial', score: 0.6, off: 1 });
    expect(gradeItem(q, ['A', 'B'])).toMatchObject({ outcome: 'partial', score: 0.2, off: 2 });
    expect(gradeItem(q, ['B', 'D'])).toMatchObject({ outcome: 'wrong', score: 0, off: 4 });
  });
  it('選填：每一格都對才算對；算式的格子', () => {
    const q: UnitItem = { ...base, type: 'fill', fill: { template: '\\frac{\\square}{\\square\\square}', cells: ['-', '1', '2'] } };
    expect(gradeItem(q, ['-', '1', '2']).outcome).toBe('right');
    expect(gradeItem(q, ['-', '1', '3']).outcome).toBe('wrong');
    expect(numberedTemplate(q.fill!.template, 13)).toBe('\\frac{[[13-1]]}{[[13-2]][[13-3]]}');
    // 和共用的選填元件用同一種格號，格子才認得出來（不然畫面會直接印出 [[1]]）。
    expect(parseFillTemplate(numberedTemplate(q.fill!.template, 13)).filter((t) => t.kind === 'cell')).toEqual([{ kind: 'cell', id: '13-1' }, { kind: 'cell', id: '13-2' }, { kind: 'cell', id: '13-3' }]);
    expect(fillWith(q.fill!.template, q.fill!.cells)).toBe('\\frac{{-}}{{1}{2}}');
  });
  it('短答：空白、全形、公式外殼不影響；基因型與化學式分大小寫，一般英文字不分', () => {
    expect(matchesShort('２９ ', ['29'])).toBe(true);
    expect(matchesShort('Aabb', ['aabb'])).toBe(false);
    expect(matchesShort('aabb', ['aabb'])).toBe(true);
    expect(matchesShort('CO', ['Co'])).toBe(false);
    expect(matchesShort('Pyruvate', ['pyruvate'])).toBe(true);
    expect(matchesShort('1/2', ['$\\dfrac{1}{2}$'])).toBe(true);
    expect(matchesShort('披哆而色燥。', ['「披哆而色燥」'])).toBe(true);
    expect(matchesShort('', ['x'])).toBe(false);
  });
  it.each<[string, string[], string, boolean]>([
    ['cac', ['CAC'], '', true],
    ['cca', ["5'-CCA-3'", 'CCA'], '', true],
    ['met-his-phe-gly-cys', ['Met-His-Phe-Gly-Cys'], '', true],
    ['SE', ['Se'], '', false],
    ['x=3', ['3'], '', true],
    ['3個', ['3'], '', true],
    ['13個電子', ['13'], '共有幾個電子？', true],
    ['13個質子', ['13'], '共有幾個電子？', false],
    ['2.16公克', ['2.16', '2.16 g'], '', true],
    ['2.16 kg', ['2.16', '2.16 g'], '', false],
    ['0.17 mmol', ['0.170', '0.170 mmol'], '', true],
    ['12.5 毫升', ['12.5'], '需要多少 $\\mathrm{mL}$？', true],
    ['12.5 L', ['12.5'], '需要多少 $\\mathrm{mL}$？', false],
    ['3.50', ['3.5'], '', true],
    ['0.5', ['1/2'], '', true],
    ['½', ['1/2'], '', true],
    ['2/4', ['1/2'], '', false],
    ['12', ['1,2'], '', false],
    ['1、2', ['1,2'], '', true],
    ['1,000', ['1000'], '', true],
    ['48', ['0.48', '48%'], '', false],
    ['3', ['−3'], '', false],
    ['-3', ['−3'], '', true],
  ])('短答：%s 對 %j（題目「%s」）→ %s', (given, accepted, stem, ok) => {
    expect(matchesShort(given, accepted, stem)).toBe(ok);
  });
});

describe('文字格式', () => {
  it('公式、粗體、空格、錢字號', () => {
    expect(parseInline('若 **$x$ 是** \\$5 [[2]]')).toEqual([
      { kind: 'text', text: '若 ' },
      { kind: 'b', children: [{ kind: 'math', tex: 'x', display: false }, { kind: 'text', text: ' 是' }] },
      { kind: 'text', text: ' $5 ' },
      { kind: 'blank', label: '2' },
    ]);
  });
  it('沒有成對的 ** 與單獨的 < 照原樣；不解讀其他標籤', () => {
    expect(parseInline('a ** b')).toEqual([{ kind: 'text', text: 'a ** b' }]);
    expect(parseInline('a < b <img src=x>')).toEqual([{ kind: 'text', text: 'a < b <img src=x>' }]);
  });
  it('圖表標記切段，沒標到的找得出來', () => {
    expect(parseBlocks('看圖\n[[FIG:2]]\n- 甲').map((b) => b.kind)).toEqual(['line', 'fig', 'line']);
    expect([...markersIn(['[[FIG:2]]', null])]).toEqual(['fig1']);
    expect(plainText('**重點** $\\log a$')).toBe('重點 log a');
    expect(isEnglish('He has gone.')).toBe(true);
    expect(isEnglish('AaBb 的比')).toBe(false);
  });
  it('標記夾在句子中間時句子不斷開，圖排在那一段後面', () => {
    // 空行：後面那一行記著（詩的分節），開頭與結尾的空行不算。
    expect(parseBlocks('\n一\n二\n\n三\n').map((b) => b.kind === 'line' && b.gap)).toEqual([undefined, undefined, true]);
    const blocks = parseBlocks('根據 [[FIG:1]] ，何者正確？');
    expect(blocks.map((b) => b.kind)).toEqual(['line', 'fig']);
    expect(blocks[0]).toMatchObject({ children: [{ kind: 'text', text: '根據' }, { kind: 'ref', media: 'fig', index: 0 }, { kind: 'text', text: '，何者正確？' }] });
    expect(parseBlocks('結果如下圖。[[FIG:1]]問哪一個？').map((b) => b.kind)).toEqual(['line', 'fig', 'line']);
    expect(plainText('結果如 [[TABLE:1]]。')).toBe('結果如表。');
  });
});

const bank = (): UnitBank => ({
  subject: 'ma', unit: 'u', counts: { basic: 6, advanced: 1, top: 0 }, solved: { groups: [], total: 4 },
  groups: [
    { key: 'g1', tier: 'basic', stem: '共用', figures: [], tables: [], items: [1, 2].map((no) => ({ ...base, no, skills: ['a'] })) },
    { key: 'g2', tier: 'basic', stem: null, figures: [], tables: [], items: [{ ...base, skills: ['b'] }] },
    { key: 'g3', tier: 'basic', stem: null, figures: [], tables: [], items: [{ ...base, skills: ['c'], type: 'constructed' }] },
    { key: 'g4', tier: 'basic', stem: null, figures: [], tables: [], items: [{ ...base, skills: ['a'] }] },
    { key: 'g5', tier: 'advanced', stem: null, figures: [], tables: [], items: [{ ...base }], origin: 'ai.cloze.basic.abc@2' },
  ],
});
describe('抽題', () => {
  it('只抽那一級、小測不出非選、題組相鄰', () => {
    const picked = pickItems(bank(), { tier: 'basic', count: 4, autoOnly: true, random: () => 0.3 });
    expect(picked).toHaveLength(4);
    expect(picked.every((p) => p.group.tier === 'basic' && p.item.type !== 'constructed')).toBe(true);
    expect(groupPicked(picked).filter((g) => g.group.key === 'g1')).toHaveLength(1);
  });
  it('沒做過的先出，再來是上次錯的', () => {
    const seen = { 'unit:ma.u.g1#1': 1, 'unit:ma.u.g1#2': 1, 'unit:ma.u.g2#1': 0 } as const;
    const first = pickItems(bank(), { tier: 'basic', count: 1, autoOnly: true, seen, random: () => 0 });
    expect(first[0]?.group.key).toBe('g4');
    expect(pickItems(bank(), { tier: 'basic', count: 2, autoOnly: true, seen, random: () => 0 }).map((p) => p.group.key)).toEqual(['g4', 'g2']);
    // 沒看過但在模擬卷裡的，排在其他沒看過的後面、看過的前面。
    const mocked = bank();
    const inMock = mocked.groups.map((g) => (g.key === first[0]!.group.key ? { ...g, items: g.items.map((i) => ({ ...i, mock: 'ma-1' })) } : g));
    const later = pickItems({ ...mocked, groups: inMock }, { tier: 'basic', count: 4, autoOnly: true, seen: {}, random: () => 0 });
    expect(later.at(-1)?.group.key).toBe(first[0]!.group.key);
  });
  it('英文 10 分鐘版：先挑讀得少的，不超過字數上限，至少出一組', () => {
    const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ');
    const b = bank();
    const group = (key: string, n: number, items = 1) => ({ ...b.groups[1]!, key, stem: words(n), items: Array.from({ length: items }, (_, i) => ({ ...base, no: i + 1 })) });
    const pick = (groups: UnitBank['groups']) => pickItems({ ...b, groups }, { tier: 'basic', count: 4, autoOnly: true, maxWords: 450, random: () => 0.5 }).map((p) => p.group.key);
    expect(pick([group('long', 400), group('short', 100), group('mid', 200)])).toEqual(['short', 'mid']);
    expect(pick([group('huge', 900, 2)])).toEqual(['huge', 'huge']);
  });
  it('錯題照題庫的順序排；沒出的前面小題找得出來，接著問的一定附上', () => {
    const b = bank();
    const items = [1, 2, 3].map((no) => ({ ...base, no, stem: no === 2 ? '承上題，戊分到多少？' : `題目${no}` }));
    const g = { ...b.groups[0]!, items };
    const two = { ...b, groups: [g, ...b.groups.slice(1)] };
    const [p1, p2, p3] = allItems(two).slice(0, 3) as [Picked, Picked, Picked];
    expect(inBankOrder(two, [p3, p1]).map((p) => p.item.no)).toEqual([1, 3]);
    expect(earlierItems(g, [p2])).toEqual({ items: [items[0]], needed: true });
    expect(earlierItems(g, [p3])).toEqual({ items: [items[0], items[1]], needed: false });
    expect(earlierItems(g, [p1, p2])).toEqual({ items: [], needed: false });
    expect(earlierItems({ ...g, origin: 'ai.x@1' }, [p2]).items).toEqual([]);
  });
  it('代號：單元題用單元，英文用本站題庫的代號', () => {
    const b = bank();
    expect(itemRef(b, b.groups[0]!, 2)).toBe('unit:ma.u.g1#2');
    expect(itemRef(b, b.groups[4]!, 1)).toBe('bank:ai.cloze.basic.abc@2#1');
  });
});

describe('下次複習與錯題', () => {
  const KEY = 'gsat-tutor:v1';
  const D = '2026-12-24';
  const seed = (list: unknown[]) => {
    localStorage.setItem(KEY, JSON.stringify(list));
    reloadTutorStore();
  };
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse(`${D}T10:00:00+08:00`), toFake: ['Date'] });
    localStorage.clear();
    resetStoreForTests();
    reloadTutorStore();
  });
  afterEach(() => vi.useRealTimers());

  it('排進複習是明天、第一格；已經排了的再按不動；取消之後做完小測不自動排，自己按才排', () => {
    planReview('ma/u', D);
    expect(unitPlan(recordsNow(), 'ma/u', D)).toMatchObject({ stage: 0, due: '2026-12-25', done: false });
    planReview('ma/u', '2026-12-26');
    expect(unitPlan(recordsNow(), 'ma/u', D)).toMatchObject({ stage: 0, due: '2026-12-25' });
    cancelReview('ma/u');
    expect(unitPlan(recordsNow(), 'ma/u', D)).toBeNull();
    saveTest('ma/u', 'top', 4, 4, D);
    expect(unitPlan(recordsNow(), 'ma/u', D)).toBeNull();
    planReview('ma/u', D);
    expect(unitPlan(recordsNow(), 'ma/u', D)).toMatchObject({ stage: 0, due: '2026-12-25' });
  });
  it('做完 10 分鐘版、小測全對：排明天，但不升格', () => {
    markQuickDone('ma/u', D);
    saveTest('ma/v', 'top', 4, 4, D);
    expect(unitPlan(recordsNow(), 'ma/u', D)).toMatchObject({ stage: 0, due: '2026-12-25' });
    expect(unitPlan(recordsNow(), 'ma/v', D)).toMatchObject({ stage: 0, due: '2026-12-25' });
    expect(notesOf('ma/u').quick).toBe(D);
  });
  it('走完四次', () => {
    seed([{ kind: 'unit', key: 'ma/v', at: Date.now(), data: { stage: 4, due: null, seen: [] } }]);
    expect(unitPlan(recordsNow(), 'ma/v', D)).toMatchObject({ due: null, done: true });
  });
  it('錯題：剛錯的和到期的現在能重做，其他等日子到', () => {
    const m = { ref: 'a', stage: 1, due: '2026-12-27' };
    expect([missReady(m, D), missReady(m, '2026-12-27'), missReady({ ...m, stage: 0 }, D)]).toEqual([false, true, true]);
  });
  it('到期的單元，過期最久的在前', () => {
    planReview('ma/a', '2026-12-22');
    planReview('ma/b', '2026-12-20');
    planReview('ma/c', D);
    expect(dueUnits(recordsNow(), D).map((d) => d.ref)).toEqual(['ma/b', 'ma/a']);
  });
  it('做錯進錯題；沒到期做對不前進，到期做對才前進一格，同一天最多一格；四次移出', () => {
    const r = (result: 'right' | 'wrong' | 'helped' | 'partial', day = D) => recordResults('ma/u', [{ ref: 'unit:ma.u.g1#1', result, skill: 's' }], day);
    const miss = (day = D) => unitMisses(recordsNow(), 'ma/u', day)[0];
    r('right');
    expect(miss()).toBeUndefined();
    r('wrong');
    expect(miss()).toMatchObject({ ref: 'unit:ma.u.g1#1', stage: 0, due: '2026-12-25' });
    expect(unitMisses(recordsNow(), 'ma/u2', D)).toEqual([]);
    r('helped');
    r('right');
    expect(miss()).toMatchObject({ stage: 0, due: '2026-12-25' });
    r('right', '2026-12-25');
    r('right', '2026-12-25');
    expect(miss('2026-12-25')).toMatchObject({ stage: 1, due: '2026-12-28' });
    // 還沒到期又做錯：退回第一格。
    r('wrong', '2026-12-26');
    expect(miss('2026-12-26')).toMatchObject({ stage: 0, due: '2026-12-27' });
    for (const d of ['2026-12-27', '2026-12-30', '2027-01-06', '2027-01-20']) r('right', d);
    expect(miss('2027-01-20')).toBeUndefined();
    expect(notesOf('ma/u').seen).toEqual({ 'unit:ma.u.g1#1': 1 });
  });
  it('英文題的代號看不出單元，靠紀錄裡的單元找', () => {
    recordResults('en/tense_voice', [{ ref: 'bank:ai.x@1#3', result: 'wrong', skill: null }], D);
    expect(unitMisses(recordsNow(), 'en/tense_voice', D)).toHaveLength(1);
  });
  it('小測成績與進行中的練習', () => {
    saveTest('ma/u', 'basic', 3, 4, D);
    expect(notesOf('ma/u').tests.basic).toEqual({ right: 3, total: 4, at: D });
    const s: SessionState = { refs: ['a'], revs: ['r'], mode: 'all', label: '', answers: {}, hints: {}, checked: [], accepted: [], self: {}, saved: [], finished: false, at: 1 };
    saveSession('half', { ...s, answers: { a: ['A'] }, at: 0 });
    for (let i = 1; i < 60; i += 1) saveSession(`k${i}`, { ...s, finished: true, at: i });
    // 滿了先刪做完的：最早那份做到一半的還在。
    expect(loadSession('half')?.answers).toEqual({ a: ['A'] });
    expect(loadSession('k1')).toBeNull();
    expect(loadSession('k59')?.refs).toEqual(['a']);
  });
  it('欄位型別不對的練習當成沒有', () => {
    saveSession('good', { refs: ['a'], revs: ['r'], mode: 'all', label: '', answers: {}, hints: {}, checked: [], accepted: [], self: {}, saved: [], finished: false, at: 1 });
    expect(loadSession('good')).not.toBeNull();
    localStorage.setItem('gsat-unit-practice:v1', localStorage.getItem('gsat-unit-practice:v1')!.replace('"answers":{}', '"answers":{"a":"A"}'));
    expect(loadSession('good')).toBeNull();
  });
  it('存不進去時回傳 false，這一次瀏覽仍然看得到', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => undefined,
    });
    expect(saveTest('ma/u', 'top', 1, 4, D)).toBe(false);
    expect(notesOf('ma/u').tests.top?.right).toBe(1);
    vi.unstubAllGlobals();
  });
});
