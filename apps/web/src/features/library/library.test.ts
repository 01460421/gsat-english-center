/** 國文專區的純函式：間隔複習、答錯的題、壞掉的紀錄、題目排法、接著讀。 */
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import type { UnitItem } from '../../data/units';
import { maskMembers } from './check';
import { quickFace } from './CardFaces';
import { mixNew } from './CardsPage';
import type { CoreText, LibraryCard, LibraryQuestion, SearchRow } from './data';
import { kindOfId, recordPath } from './kinds';
import { today } from '../review/store';
import { readingPlan } from './plan';
import { besideQuestions, parasOf, pickShort, recordOfRef, toPicked } from './quiz';
import { onlyZhuyin, searchLibrary, searchPlaces } from './search';
import { LIBRARY_KEY, clearRead, newCards, stopCards, dayEnd, dueCards, freshToday, libraryState, markCard, markCardsDone, markRead, missesOf, parseLibraryState, recordLibraryResults, resetLibraryForTests, saveDraft, saveQuiz, setReadStyle } from './store';
import { charCount, draftList } from './store';
import { openSession, saveSession } from '../review/store';
import { newSession } from '../review/Quiz';
import { spotsOf } from './spots';

const D = '2026-12-24';
beforeEach(() => {
  localStorage.clear();
  resetLibraryForTests();
});

describe('字詞卡的間隔', () => {
  it('第一次明天再看，之後記得隔 3、7、14 天，四次之後不再排', () => {
    const due = (day: string, ok = true) => (markCard('idiom-a', 'idioms', ok, undefined, day), libraryState().cards['idiom-a']!.due);
    expect(due('2026-12-01')).toBe('2026-12-02');
    expect(due('2026-12-02')).toBe('2026-12-05');
    expect(due('2026-12-05')).toBe('2026-12-12');
    expect(due('2026-12-12')).toBe('2026-12-26');
    expect(due('2026-12-26')).toBeNull();
  });
  it('忘了就從隔 1 天重來；到期的才列，過期最久的在前', () => {
    markCard('idiom-a', 'idioms', true, undefined, '2026-12-20');
    markCard('idiom-a', 'idioms', true, undefined, '2026-12-21');
    markCard('idiom-a', 'idioms', false, undefined, '2026-12-22');
    markCard('form-b', 'forms', true, undefined, '2026-12-20');
    markCard('word-c', 'words', true, undefined, D);
    expect(dueCards(libraryState(), D)).toEqual([{ id: 'form-b', kind: 'forms' }, { id: 'idiom-a', kind: 'idioms' }]);
  });
  it('新卡張數只算第一次看的，隔天歸零', () => {
    markCard('idiom-a', 'idioms', true, undefined, D);
    markCard('idiom-a', 'idioms', true, undefined, D);
    markCard('idiom-b', 'idioms', false, undefined, D);
    expect(freshToday(libraryState(), null, D)).toBe(2);
    expect(freshToday(libraryState(), null, '2026-12-25')).toBe(0);
  });
  it('每一類各算各的：成語學完 10 個，字音字形還有自己的 10 組', () => {
    for (let i = 0; i < 10; i++) markCard(`idiom-${i}`, 'idioms', true, undefined, D);
    expect(freshToday(libraryState(), 'idioms', D)).toBe(10);
    expect(freshToday(libraryState(), 'forms', D)).toBe(0);
  });
  it('網站拿掉的卡片不再算到期，看過幾次還在', () => {
    markCard('idiom-gone', 'idioms', true, undefined, '2026-12-01');
    markCard('idiom-a', 'idioms', true, undefined, '2026-12-01');
    stopCards(['idiom-gone']);
    expect(dueCards(libraryState(), D).map((c) => c.id)).toEqual(['idiom-a']);
    expect(libraryState().cards['idiom-gone']).toEqual({ kind: 'idioms', stage: 0, due: null });
  });
  it('到期的多就少給新的，加起來一天不超過 5 分鐘', () => {
    expect(newCards(libraryState(), 999, D)).toBe(10);
    for (let i = 0; i < 20; i++) markCard(`idiom-${i}`, 'idioms', true, undefined, '2026-12-01');
    expect(newCards(libraryState(), 999, D)).toBe(5);
    for (let i = 20; i < 45; i++) markCard(`idiom-${i}`, 'idioms', true, undefined, '2026-12-01');
    expect(newCards(libraryState(), 999, D)).toBe(0);
  });
  it('今天的新卡四類輪流；成語學完了由其他類補上；都沒有了就停', () => {
    const ids = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}-${i}`);
    const kinds = (list: { kind: string }[]) => list.map((x) => x.kind);
    expect(new Set(kinds(mixNew({ idioms: ids('idiom', 9), forms: ids('form', 9), words: ids('word', 9), lore: ids('lore', 9) }, 10, 0)))).toEqual(new Set(['idioms', 'forms', 'words', 'lore']));
    expect(kinds(mixNew({ idioms: [], forms: ids('form', 9), words: ids('word', 1), lore: [] }, 5, 0))).toEqual(['forms', 'forms', 'forms', 'words', 'forms']);
    expect(mixNew({ idioms: ['a'], forms: [], words: [], lore: [] }, 10, 3)).toHaveLength(1);
  });
  it('虛詞卡翻面寫的是意思，不是義項的代號', () => {
    const c = { kind: 'words', title: '以', senses: [{ id: 'h', label: '用來', examples: [] }], drills: [{ quote: '以光先帝遺德', from: '出師表', answer: 'h', why: '後面接目的。' }] } as unknown as LibraryCard;
    expect(renderToStaticMarkup(quickFace(c, 0).back)).toContain('<p class="text-card font-semibold">用來</p>');
  });
  it('常識卡的標題翻面才出現，因為標題常常就是答案', () => {
    const c = { kind: 'lore', title: '春聯與桃符', category: '節令', quick_checks: [{ q: '春聯的前身是什麼？', a: '桃符', why: '掛在門旁驅邪。' }] } as unknown as LibraryCard;
    const q = quickFace(c, 0);
    expect(q.ask + renderToStaticMarkup(q.front)).not.toContain('桃符');
    expect(renderToStaticMarkup(q.back)).toContain('春聯與桃符');
  });
  it('卡片正面的解釋不出現答案的字', () => {
    const c = { members: [{ char: '躊' }, { char: '躇' }] } as Parameters<typeof maskMembers>[0];
    expect(maskMembers(c, '只用在「躊躇」，拿不定主意')).toBe('只用在「○○」，拿不定主意');
  });
});

describe('練習紀錄', () => {
  const res = (ref: string, result: 'right' | 'helped' | 'wrong') => ({ ref, result, skill: null });
  it('答錯與看提示才對的留著，之後不看提示答對就移除；不寫進單元複習的紀錄', () => {
    recordLibraryResults([res('lib:core-x.q01#1', 'wrong'), res('lib:core-x.q02#1', 'helped'), res('lib:core-y.q01#1', 'right')]);
    expect(missesOf(libraryState(), 'core-x')).toHaveLength(2);
    recordLibraryResults([res('lib:core-x.q01#1', 'right')]);
    expect(libraryState().miss).toEqual(['lib:core-x.q02#1']);
    expect(localStorage.getItem('gsat-tutor:v1')).toBeNull();
  });
  it('壞掉的紀錄不會讓頁面打不開', () => {
    for (const bad of [null, 'x', [], { cards: { a: { kind: 'nope' }, b: 3 }, miss: [1, 'lib:a.q#1'], day: { date: 5 }, read: { c: { para: -1 } } }]) expect(() => parseLibraryState(bad)).not.toThrow();
    expect(parseLibraryState({ cards: { a: { kind: 'nope' } }, miss: [1, 'r'] })).toMatchObject({ cards: {}, miss: ['r'] });
    localStorage.setItem(LIBRARY_KEY, '{壞');
    expect(libraryState().miss).toEqual([]);
  });
  it('草稿記得題目名稱，最近寫的在前', () => {
    saveDraft('writing-a', { q1: '', body: '一 二', title: '甲' });
    saveDraft('writing-b', { q1: '三', body: '四', title: '乙' });
    expect(draftList(libraryState()).map((d) => d.title)).toEqual(['乙', '甲']);
    saveDraft('writing-a', { q1: '', body: '一二三', title: '甲' });
    expect(draftList(libraryState())[0]).toMatchObject({ id: 'writing-a', title: '甲' });
  });
  it('草稿清空就移除', () => {
    saveDraft('writing-a', { q1: '', body: '字' });
    expect(libraryState().drafts['writing-a']!.body).toBe('字');
    saveDraft('writing-a', { q1: '', body: '' });
    expect(libraryState().drafts).toEqual({});
  });
});

describe('題目的排法', () => {
  const item = (no: number): UnitItem => ({ no, type: 'single', stem: `題 ${no}`, skills: [], steps: [], hints: [], options: [], answer: ['A'], rev: 'r' });
  const q = (key: string, tier: LibraryQuestion['tier'], passage: string | null, extra: Partial<LibraryQuestion> = {}): LibraryQuestion => ({ key, unit: 'u', tier, para: null, passage, stem: null, figures: [], tables: [], items: [item(1)], ...extra });
  it('同一段原文只出現一次，每題保留自己的難度，由易到難', () => {
    const picked = toPicked('core-x', [q('q01', 'top', '甲文'), q('q02', 'basic', '乙文'), q('q03', 'basic', '甲文'), q('q04', 'advanced', '甲文', { stem: '另有題文' })]);
    expect(picked.map((p) => p.ref)).toEqual(['lib:core-x.q02#1', 'lib:core-x.q03#1', 'lib:core-x.q04#1', 'lib:core-x.q01#1']);
    expect(picked[1]!.group).toBe(picked[2]!.group);
    expect(picked[3]!.group).toBe(picked[1]!.group);
    expect(picked[3]!.tier).toBe('top');
    // 自己另有題文的也不再重複原文：題文跟著那一題。
    expect(picked[2]!.group.stem).toBe('甲文');
    expect(picked.map((p) => p.lead?.stem)).toEqual([undefined, undefined, '另有題文', undefined]);
    expect(recordOfRef(picked[0]!.ref)).toBe('core-x');
  });
  it('原文裡標了位置的圖表跟原文共用；沒標的是那一題自己的', () => {
    const table = { caption: null, head: null, rows: [['1']], source: null } as unknown as LibraryQuestion['tables'][number];
    const all = toPicked('modern-x', [q('q01', 'basic', '文\n[[TABLE:1]]', { tables: [table] }), q('q02', 'top', '文\n[[TABLE:1]]', { tables: [table], stem: '假設' }), q('q03', 'basic', '短文'), q('q04', 'top', '短文', { tables: [table] })]);
    const by = Object.fromEntries(all.map((p) => [p.ref.slice(13, 16), p]));
    expect(by['q02']!.group).toBe(by['q01']!.group);
    expect(by['q01']!.group.tables).toHaveLength(1);
    expect(by['q02']!.lead).toEqual({ stem: '假設', figures: [], tables: [] });
    expect(by['q04']!.group).toBe(by['q03']!.group);
    expect(by['q03']!.group.tables).toEqual([]);
    expect(by['q04']!.lead!.tables).toEqual([table]);
  });
  it('原文長、附圖表或一次問三題以上才左右對照', () => {
    const group = (stem: string | null, extra = {}) => ({ ...toPicked('core-x', [q('q01', 'basic', stem)])[0]!.group, ...extra });
    expect(besideQuestions(group('短句'), 2)).toBe(false);
    expect(besideQuestions(group('短句'), 3)).toBe(true);
    expect(besideQuestions(group('字'.repeat(150)), 1)).toBe(true);
    expect(besideQuestions(group('一\n二\n三\n\n四\n五\n六\n七\n八'), 1)).toBe(true);
    expect(besideQuestions(group(null), 3)).toBe(false);
  });
  it('做幾題：只出讀過的段落裡沒做過的與答錯的，湊不滿就少出；都做對了才出還沒讀到的，而且說得出來', () => {
    const qs = [q('q01', 'basic', '五', { para: 5 }), q('q02', 'basic', '一', { para: 1 }), q('q03', 'basic', '一', { para: 1 }), q('q04', 'advanced', '二', { para: 2 }), q('q05', 'top', '三', { para: 3 }), q('q06', 'top', null)];
    const all = toPicked('core-x', qs);
    const run = (read: number) => {
      const { picked, ahead } = pickShort(all, parasOf('core-x', qs), libraryState().seen, read, 3);
      return [picked.map((p) => p.ref.slice(11, 14)).sort().join(' '), ahead];
    };
    const answer = (key: string, result: 'right' | 'wrong') => recordLibraryResults([{ ref: `lib:core-x.${key}#1`, result, skill: null }]);
    // 還沒讀過：先出最前面的段落，並且標出來。
    expect(run(0)).toEqual(['q02 q03 q04', true]);
    expect(run(1)).toEqual(['q02 q03', false]);
    answer('q02', 'right');
    answer('q03', 'wrong');
    expect(run(1)).toEqual(['q03', false]);
    expect(run(2)).toEqual(['q03 q04', false]);
    answer('q03', 'right');
    answer('q04', 'right');
    expect(run(2)).toEqual(['q01 q05 q06', true]);
    expect(run(Infinity)).toEqual(['q01 q05 q06', false]);
    for (const k of ['q01', 'q05', 'q06']) answer(k, 'right');
    // 全部答對過：從最久沒做的開始。
    expect(run(Infinity)).toEqual(['q02 q03 q04', false]);
  });
});

describe('接著讀與網址', () => {
  const index = {
    kinds: [{ kind: 'idioms' as const, records: 501, questions: 0 }],
    core: [
      { id: 'core-a', title: '甲', chars: [150, 160], asks: [['q01#1', 1], ['q02#1', 1], ['q03#1', 1], ['q04#1', 2], ['q05#1', null]] as [string, number | null][] },
      { id: 'core-b', title: '乙', chars: [30, 40, 300], asks: [['q01#1', 2], ['q02#1', 3]] as [string, number | null][] },
    ],
    modern: [{ id: 'modern-a', title: '丙', chars: 600 }],
  };
  const [A, B] = index.core as [(typeof index.core)[0], (typeof index.core)[0]];
  const plan = () => readingPlan(libraryState(), index);
  it('第一次從第一篇開始；讀完一段就接下一段，題目是剛讀的那一篇', () => {
    expect(plan()).toMatchObject({ read: { to: '/zh/core/core-a?p=1', title: '〈甲〉第 1 段', started: false }, quiz: { to: '/zh/core/core-a?tab=quiz&n=3', title: '做 3 題', note: '〈甲〉，讀完再做' }, cards: { to: '/zh/cards', title: '學 10 張新的字詞卡' } });
    markRead(A, 1, A.chars);
    expect(plan().read).toMatchObject({ to: '/zh/core/core-a?p=2', started: true });
    saveQuiz('core-a', 2, 3, { part: true, daily: true });
    expect(plan().quiz).toMatchObject({ title: '再做 3 題', note: '〈甲〉' });
    // 讀完全文：接著的是下一篇，題目還是剛讀的那一篇。
    markRead(A, 2, A.chars);
    expect(plan()).toMatchObject({ read: { to: '/zh/core/core-b?p=1' }, quiz: { to: '/zh/core/core-a?tab=quiz&n=3' } });
    // 換讀別篇，題目跟著換。
    markRead(B, 1, B.chars);
    expect(plan().quiz).toMatchObject({ to: '/zh/core/core-b?tab=quiz&n=3', title: '做 2 題', note: '〈乙〉，會考到還沒讀的段落' });
    markRead(B, 2, B.chars);
    expect(plan().quiz).toMatchObject({ title: '做 1 題', note: '〈乙〉' });
  });
  it('隔天接下一段；讀完一篇換下一篇；從頭再讀就回到那一篇', () => {
    markRead(A, 1, A.chars, '2026-12-01');
    expect(plan().read!.to).toBe('/zh/core/core-a?p=2');
    markRead(A, 2, A.chars, '2026-12-02');
    expect(plan().read!.to).toBe('/zh/core/core-b?p=1');
    clearRead('core-a');
    expect(plan().read!.to).toBe('/zh/core/core-a?p=1');
  });
  it('短的段落合在一起，長的段落照實寫比較久；中途離開寫剩下的段落', () => {
    expect([dayEnd(B.chars, 1), dayEnd(B.chars, 3), dayEnd(B.chars, 9)]).toEqual([2, 3, 9]);
    markRead(A, 2, A.chars, '2026-12-01');
    expect(plan().read).toMatchObject({ title: '〈乙〉第 1–2 段', minutes: 2 });
    markRead(B, 1, B.chars);
    expect(plan().read).toMatchObject({ title: '〈乙〉第 2 段', to: '/zh/core/core-b?p=2' });
    markRead(B, 2, B.chars);
    expect(plan().read).toMatchObject({ title: '〈乙〉第 3 段' });
  });
  it('可以改讀現代文，題目跟著換；讀了一首詩，題目就是那一首', () => {
    setReadStyle('modern');
    expect(plan()).toMatchObject({ read: { title: '〈丙〉', to: '/zh/modern/modern-a', minutes: 3 }, quiz: { to: '/zh/modern/modern-a?tab=quiz&n=3' } });
    markRead({ id: 'poem-1-x', title: '丁' }, 1, [40]);
    expect(plan()).toMatchObject({ read: { title: '〈丙〉' }, quiz: { title: '做 3 題', note: '〈丁〉', to: '/zh/poems/poem-1-x?tab=quiz&n=3' } });
  });
  it('一份讀到一半也可以改讀現代文；換回來從原來的地方接，題目還是讀過的那一篇', () => {
    markRead(B, 1, B.chars);
    setReadStyle('modern');
    expect(plan()).toMatchObject({ read: { title: '〈丙〉' }, quiz: { note: '〈乙〉，會考到還沒讀的段落' } });
    setReadStyle('core');
    expect(plan().read).toMatchObject({ to: '/zh/core/core-b?p=2' });
  });
  it('一次標到後面的段落：前面的都算讀過，這一次的份從上次的下一段算起', () => {
    markRead(B, 3, B.chars);
    expect(libraryState().read['core-b']).toMatchObject({ para: 3, done: true });
    expect(libraryState().day.read).toMatchObject({ from: 1, to: 3, end: 2 });
  });
  it('做到一半的「做幾題」在首頁接著做；別篇的題目照樣列', () => {
    const picked = toPicked('core-a', [{ key: 'q01', unit: 'u', tier: 'basic', para: 1, passage: null, stem: null, figures: [], tables: [], items: [{ no: 1, type: 'single', stem: '題', skills: [], steps: [], hints: [], options: [], answer: ['A'], rev: 'r' }] }]);
    const few = (key: string) => /\/few$/.test(key);
    const state = newSession(picked, 'each', '甲（1 題）', '甲');
    saveSession('zhlib/core-a/few', state);
    expect(openSession(few)).toBeNull();
    saveSession('zhlib/core-a/few', { ...state, answers: { [picked[0]!.ref]: ['A'] } });
    expect(openSession(few)?.key).toBe('zhlib/core-a/few');
    const half = { id: 'core-a', title: '甲', left: 2 };
    expect(readingPlan(libraryState(), index, half)).toMatchObject({ half: { title: '接著做，還有 2 題', note: '〈甲〉', to: '/zh/core/core-a?tab=quiz&n=3' }, quiz: null });
    markRead(B, 2, B.chars);
    expect(readingPlan(libraryState(), index, half)).toMatchObject({ half: { note: '〈甲〉' }, quiz: { note: '〈乙〉' } });
  });
  it('字詞卡只列新的：學過的張數扣掉，今天學完就不列；到期的多就先不推新的', () => {
    for (let i = 0; i < 4; i++) markCard(`idiom-${i}`, 'idioms', true);
    expect(plan().cards!.title).toBe('學 6 張新的字詞卡');
    for (let i = 4; i < 10; i++) markCard(`idiom-${i}`, 'idioms', true);
    expect(plan().cards).toBeNull();
    resetLibraryForTests();
    localStorage.clear();
    markCardsDone();
    expect(plan().cards).toBeNull();
    resetLibraryForTests();
    localStorage.clear();
    for (let i = 10; i < 55; i++) markCard(`idiom-${i}`, 'idioms', true, undefined, '2026-12-01');
    expect(plan().cards).toBeNull();
    expect(readingPlan(libraryState(), { ...index, kinds: [] }).cards).toBeNull();
  });
  it('以前存的紀錄照樣讀得到，每一欄都留著', () => {
    const day = today();
    const old = { cards: { 'idiom-a': { kind: 'idioms', stage: 1, due: day } }, read: { 'core-a': { para: 1, done: false, at: 5 } }, miss: ['lib:core-a.q01#1'], seen: { 'lib:core-a.q01#1': 0 }, style: 'core', quiz: { 'core-a': { right: 2, total: 3, at: day } }, drafts: { 'writing-x': { q1: '一', body: '二' } }, day: { date: day, fresh: { idioms: 3 }, cards: true, read: { id: 'core-a', title: '甲', from: 1, to: 1, end: 1 }, quiz: true } };
    localStorage.setItem('gsat-zh-library:v1', JSON.stringify(old));
    expect(libraryState()).toEqual(old);
    expect(plan()).toMatchObject({ read: { to: '/zh/core/core-a?p=2' }, quiz: { title: '再做 3 題', note: '〈甲〉' }, cards: null });
    setReadStyle('modern');
    expect(JSON.parse(localStorage.getItem('gsat-zh-library:v1')!)).toEqual({ ...old, style: 'modern' });
  });
  it('只做 3 題不蓋掉整份的成績；一題的小測不算做過那一篇的 3 題', () => {
    saveQuiz('idiom-a', 1, 1);
    expect(plan().quiz).toMatchObject({ title: '做 3 題', note: '〈甲〉，讀完再做' });
    saveQuiz('core-a', 12, 16);
    saveQuiz('core-a', 1, 3, { part: true, daily: true });
    expect(libraryState().quiz['core-a']).toMatchObject({ right: 12, total: 16 });
    expect(plan().quiz).toMatchObject({ title: '再做 3 題', note: '〈甲〉，讀完再做' });
  });
  it('代號換成網址', () => {
    expect(recordPath('poem-1-chilege#l03')).toBe('/zh/poems/poem-1-chilege?s=l03');
    expect(recordPath('link-moe-concised')).toBe('/zh/links#link-moe-concised');
    expect(kindOfId('nope-1')).toBeNull();
    expect(charCount('一 二，\n三')).toBe(4);
  });
});

describe('搜尋', () => {
  const rows: SearchRow[] = [
    { id: 'core-chibi', k: 'core', t: '赤壁賦', s: '蘇軾・北宋', x: [['s01', '壬戌之秋，七月既望'], ['s02', '清風徐來，水波不興']] },
    { id: 'idiom-a', k: 'idioms', t: '破釜沉舟', s: '下定決心，沒有退路' },
    { id: 'extra-a', k: 'extra', t: '記一件事', s: '蘇軾・北宋' },
  ];
  const ids = (q: string) => searchLibrary(rows, q).hits.map((h) => h.id);
  it('打作者的字號、句式與手法的名稱也找得到', () => {
    expect(ids('蘇東坡')).toEqual(['core-chibi', 'extra-a']);
    expect(ids('東坡 赤壁')).toEqual(['core-chibi']);
    const named: SearchRow[] = [{ id: 'core-x', k: 'core', t: '甲文', s: '某人', x: [['s01', '一'], ['s02', '何厭之有']], p: [['倒裝句', 's02'], ['譬喻', 's01']] }];
    expect(searchLibrary(named, '倒裝句').hits[0]).toMatchObject({ id: 'core-x', line: { id: 's02', text: '何厭之有' } });
    expect(searchLibrary(named, '比喻').hits[0]?.line?.id).toBe('s01');
    expect(searchLibrary(named, '被動句').total).toBe(0);
  });
  it('學生會打、內容裡不會寫的詞，帶到那一類的清單', () => {
    const to = (q: string) => searchPlaces(q).map((p) => p.to);
    for (const [q, path] of Object.entries({ 文言文: '/zh/core', 倒裝句: '/zh/unit/grammar_rhetoric', 判斷句: '/zh/unit/grammar_rhetoric', 被動句: '/zh/unit/grammar_rhetoric', 修辭: '/zh/unit/grammar_rhetoric', 通同字: '/zh/words', 通假字: '/zh/words', 詞性: '/zh/words', 論說文: '/zh/writing', 國寫: '/zh/writing', 作文: '/zh/writing', 成語: '/zh/idioms' })) expect(to(q), q).toContain(path);
    expect(to('文言文')).toEqual(['/zh/core', '/zh/extra']);
    expect(to('明月')).toEqual([]);
    expect(to('')).toEqual([]);
  });
  it('異體字一樣找得到', () => {
    expect(ids('破釜沈舟')).toEqual(['idiom-a']);
    expect(ids('清風徐来')).toEqual([]);
  });
  it('作者和篇名連在一起、順序相反都找得到；只有作者對的不算', () => {
    expect(ids('蘇軾赤壁賦')).toEqual(['core-chibi']);
    expect(ids('赤壁賦蘇軾')).toEqual(['core-chibi']);
    expect(ids('蘇軾北宋')).toEqual(expect.arrayContaining(['core-chibi', 'extra-a']));
    expect(ids('蘇軾桃花源記')).toEqual([]);
  });
  it('注音還沒選字時不搜尋', () => {
    expect(onlyZhuyin('ㄙㄨ')).toBe(true);
    expect(onlyZhuyin('')).toBe(false);
    expect(onlyZhuyin('，')).toBe(false);
    expect(ids('赤壁ㄈ')).toEqual(['core-chibi']);
  });
});

describe('容易考的地方', () => {
  const note = (term: string, text: string) => ({ term, reading: null, note: text });
  const text = (notes: ReturnType<typeof note>[], uses: { quote: string; use: string }[]) =>
    ({ kind: 'core', words: [], allusions: [], technique: [], sentences: [{ id: 's01', para: 1, notes }], function_words: [{ word: '於', uses: uses.map((u) => ({ ...u, go: 's01' })) }] }) as unknown as CoreText;
  it('註解寫過的不再列；同一句有兩個一樣的字，寫出是哪一個', () => {
    const uses = [{ quote: '以其無禮於晉', use: '對' }, { quote: '且貳於楚也，晉軍函陵', use: '向' }];
    expect(spotsOf(text([], uses)).get('s01')).toEqual([{ label: '虛詞「於」（以其無禮於晉）', text: '對' }, { label: '虛詞「於」（於楚）', text: '向' }]);
    expect(spotsOf(text([note('於', '對，介詞'), note('貳於楚', '向楚國靠攏')], uses)).get('s01')).toEqual([{ label: '虛詞「於」（於楚）', text: '向' }]);
  });
});
