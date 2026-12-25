/**
 * f.math.set-logic 集合與「若…則…」。條件來自 tables/conditions.json。
 * build 用作者寫的 set 判斷包含關係；judge 只讀 text，把一串數字逐一代進去看成不成立。
 */
import { defineGenerator, type GeneratorSpec, type Rand } from '../../generator';
import { parseNumber, q } from '../../rational';
import type { TableRow } from '../../types';
import { numberTraps, sid } from '../util';
import { range } from './kit-b';

const SKILL = sid('f.math.set-logic');
export interface CondRow extends TableRow {
  group: 'real' | 'int' | 'two';
  text: string;
  set?: string;
  b?: string;
  unit?: string;
}

/** 作者寫的 set → 這個數在不在裡面。 */
export function inSet(set: string, x: number): boolean {
  const mod = /^(\d+):([\d,]+)$/.exec(set);
  if (mod) return mod[2]!.split(',').map(Number).includes(((x % Number(mod[1])) + Number(mod[1])) % Number(mod[1]));
  return set.split('|').some((part) => {
    if (part[0] === '{') return part.slice(1, -1).split(',').map(Number).includes(x);
    const [lo, hi] = part.slice(1, -1).split(',') as [string, string];
    return (lo === '-inf' || x > Number(lo) || (part[0] === '[' && x === Number(lo))) && (hi === 'inf' || x < Number(hi) || (part.at(-1) === ']' && x === Number(hi)));
  });
}
/** 只看條件的文字（給 judge 與測試用）；看不懂就丟錯，不要默默當成不成立。 */
export function saysTrue(text: string, x: number): boolean {
  const s = text.replace(/\$|\s/g, '');
  let m: RegExpExecArray | null;
  if (s === 'n是奇數') return x % 2 === 1;
  if (s === 'n是偶數') return x % 2 === 0;
  if ((m = /^n是(\d+)的倍數$/.exec(s))) return Number.isInteger(x / Number(m[1]));
  if ((m = /^n同時是(\d+)和(\d+)的倍數$/.exec(s))) return Number.isInteger(x / Number(m[1])) && Number.isInteger(x / Number(m[2]));
  if ((m = /^n的個位數字是(\d)$/.exec(s))) return String(x).at(-1) === m[1];
  if ((m = /^n除以(\d+)餘(\d+)$/.exec(s))) return x - Math.floor(x / Number(m[1])) * Number(m[1]) === Number(m[2]);
  const parts = s.replace(/\\ge/g, '≥').replace(/\\le/g, '≤').replace(/\\ne/g, '≠').split(/([<>=≥≤≠])/);
  const value = (e: string): number => {
    if (/^-?\d+$/.test(e)) return Number(e);
    const abs = /^\|x\|$/.exec(e);
    if (abs) return Math.abs(x);
    let v = 1;
    for (const f of e.match(/\([^)]*\)|x\^\{\d\}|x/g) ?? []) {
      const p = /^\(x([+-]\d+)\)$/.exec(f);
      const w = /^x\^\{(\d)\}$/.exec(f);
      if (f !== 'x' && !p && !w) throw new Error(`看不懂的條件：${text}`);
      v *= p ? x + Number(p[1]) : w ? x ** Number(w[1]) : x;
    }
    return v;
  };
  if (parts.length < 3 || parts.length % 2 === 0) throw new Error(`看不懂的條件：${text}`);
  return range((parts.length - 1) / 2).every((i) => {
    const [a, op, b] = [value(parts[2 * i]!), parts[2 * i + 1]!, value(parts[2 * i + 2]!)];
    return op === '<' ? a < b : op === '>' ? a > b : op === '=' ? a === b : op === '≥' ? a >= b : op === '≤' ? a <= b : a !== b;
  });
}
/** 檢查用的數：實數條件取 −12 到 12 每 1/2 一個，整數條件取 1 到 360（所有除數的公倍數）。 */
export const PROBES: Readonly<Record<'real' | 'int', readonly number[]>> = { real: range(49, -24).map((i) => i / 2), int: range(360, 1) };

type Kind = 'real' | 'int';
const kindOf = (r: CondRow): Kind => r.group as Kind;
const implies = (a: CondRow, b: CondRow): boolean => PROBES[kindOf(a)].every((x) => !inSet(a.set!, x) || inSet(b.set!, x));
const scope = (r: CondRow): string => (r.group === 'real' ? '$x$ 是實數。' : '$n$ 是正整數。');
const v = (r: CondRow): string => (r.group === 'real' ? 'x' : 'n');
const pickPair = (r: Rand, rows: readonly CondRow[], kind: Kind | null): [CondRow, CondRow] => {
  const k = kind ?? r.pick(['real', 'int'] as const);
  const [a, b] = r.shuffle(rows.filter((x) => x.group === k)) as [CondRow, CondRow];
  return [a, b];
};
/** 用來舉例的數：小一點、整數優先。 */
const examples = (r: CondRow): number[] => (r.group === 'real' ? range(17, -8) : range(60, 1));

interface Counter {
  p: CondRow;
  q: CondRow;
  /** 正解、三個錯的（同時成立、只有後面成立、都不成立）。 */
  good: number;
  bad: number[];
  /** 第 3 級問逆敘述。 */
  back: boolean;
}
const counterexample = defineGenerator<Counter, CondRow>({
  skill: SKILL,
  family: 'counterexample',
  version: 1,
  source: 'table',
  table: 'conditions',
  draw(r, level, rows) {
    const [a, b] = pickPair(r, rows, level === 1 ? 'int' : level === 2 ? 'real' : null);
    // 兩個條件至少要能同時成立，不然那句話一看就是錯的。
    const back = level === 3;
    // 第 3 級：原敘述成立，逆敘述不成立。
    if (back ? !implies(a, b) || implies(b, a) : implies(a, b)) return null;
    const [P, Q] = back ? [b, a] : [a, b];
    const xs = r.shuffle(examples(a));
    const good = xs.find((x) => inSet(P.set!, x) && !inSet(Q.set!, x));
    const both = xs.filter((x) => inSet(P.set!, x) && inSet(Q.set!, x));
    const not = xs.filter((x) => !inSet(P.set!, x));
    if (good === undefined || not.length < 2 || both.length === 0) return null;
    const onlyQ = not.filter((x) => inSet(Q.set!, x));
    const bad = [...both.slice(0, 1), ...onlyQ.slice(0, 1), ...not.filter((x) => !onlyQ.slice(0, 1).includes(x))].slice(0, 3);
    return bad.length < 3 ? null : { p: a, q: b, good, bad, back };
  },
  fallback(level, rows) {
    const by = (id: string): CondRow => rows.find((x) => x.id === id)!;
    const back = level === 3;
    return { p: by(back ? 'm6' : 'm3'), q: by(back ? 'm3' : 'm6'), good: 9, bad: [12, 4, 5], back };
  },
  build(p, level) {
    const [P, Q] = p.back ? [p.q, p.p] : [p.p, p.q];
    const name = v(P);
    const say = (x: number): string => `$${name}=${x}$`;
    const statement = `「若 ${P.text}，則 ${Q.text}」`;
    const note = (x: number): string =>
      inSet(P.set!, x)
        ? `${say(x)} 時前面和後面都成立，符合這句話，不能拿來反駁。`
        : `${say(x)} 連前面的「${P.text}」都不成立。這句話沒有談到它，所以不能拿來反駁。`;
    return {
      kind: 'single',
      stem: p.back
        ? `${scope(P)}「若 ${p.p.text}，則 ${p.q.text}」是對的。把前後交換，變成${statement}，就不一定對了。哪一個是反例？`
        : `${scope(P)}${statement}這句話不對。哪一個可以當反例？`,
      correct: { text: say(p.good), note: `前面的「${P.text}」成立，後面的「${Q.text}」卻不成立，所以推翻了這句話。` },
      wrong: p.bad.map((x) => ({ text: say(x), note: note(x), mistake: inSet(P.set!, x) ? ('concept' as const) : ('logic' as const) })),
      hints: ['反例要做到什麼？先想：怎樣才能推翻「若…則…」？', '反例要讓「若」的部分成立，「則」的部分不成立。', `先留下符合「${P.text}」的選項，再看哪一個不符合「${Q.text}」。`],
      steps: [
        { do: `先找符合「${P.text}」的選項：${[p.good, ...p.bad].filter((x) => inSet(P.set!, x)).map(say).join('、')}`, why: '前面不成立的，這句話根本沒有談到。' },
        { do: `再看哪一個不符合「${Q.text}」，就是 ${say(p.good)}`, why: '前面對、後面錯，只要一個就能推翻整句話。' },
      ],
      seconds: level === 1 ? 35 : level === 2 ? 45 : 60,
    };
  },
  judge(p, candidate) {
    const x = Number(candidate.replace(/[$xn=\s]/g, ''));
    const [P, Q] = p.back ? [p.q, p.p] : [p.p, p.q];
    return saysTrue(P.text, x) && !saysTrue(Q.text, x);
  },
});

const REL = ['充分但不必要條件', '必要但不充分條件', '充分且必要條件', '既不充分也不必要'] as const;
const PLAIN = ['只有「若 P 則 Q」成立', '只有「若 Q 則 P」成立', '兩句都成立', '兩句都不成立'] as const;
interface Relation {
  p: CondRow;
  q: CondRow;
  /** 第 3 級：四個候選條件，第一個是正解。 */
  picks?: CondRow[];
  want?: 0 | 1;
}
const relationOf = (a: CondRow, b: CondRow): number => (implies(a, b) ? (implies(b, a) ? 2 : 0) : implies(b, a) ? 1 : 3);
const relation = defineGenerator<Relation, CondRow>({
  skill: SKILL,
  family: 'relation',
  version: 1,
  source: 'table',
  table: 'conditions',
  draw(r, level, rows) {
    if (level < 3) {
      const want = r.int(0, 3);
      const [a, b] = pickPair(r, rows, level === 1 && want !== 2 ? 'int' : null);
      return relationOf(a, b) === want ? { p: a, q: b } : null;
    }
    const want = r.int(0, 1) as 0 | 1;
    const [target] = pickPair(r, rows, null);
    const pool = r.shuffle(rows.filter((x) => x.group === target.group && x.id !== target.id));
    const good = pool.find((x) => relationOf(x, target) === want);
    if (!good) return null;
    const rest = [2, 1 - want, 3].flatMap((k) => pool.filter((x) => relationOf(x, target) === k).slice(0, k === 3 ? 3 : 1));
    return rest.length < 3 ? null : { p: target, q: target, picks: [good, ...rest.slice(0, 3)], want };
  },
  fallback(level, rows) {
    const by = (id: string): CondRow => rows.find((x) => x.id === id)!;
    return level < 3 ? { p: by('m6'), q: by('m3') } : { p: by('m6'), q: by('m6'), picks: [by('m12'), by('b2-3'), by('m3'), by('m4')], want: 0 };
  },
  build(p, level) {
    const pq = (a: string, b: string): string => `「若 ${a}，則 ${b}」`;
    const small = (a: CondRow, b: CondRow): number | undefined => examples(a).sort((x, y) => Math.abs(x) - Math.abs(y) || y - x).find((x) => inSet(a.set!, x) && !inSet(b.set!, x));
    const verdict = (a: CondRow, b: CondRow): string => {
      const c = small(a, b);
      return implies(a, b) ? '成立' : `不成立，例如 $${v(a)}=${c ?? PROBES[kindOf(a)].find((x) => inSet(a.set!, x) && !inSet(b.set!, x))!}$`;
    };
    if (level < 3) {
      const k = relationOf(p.p, p.q);
      const names = level === 1 ? PLAIN : REL;
      const [go, back] = [verdict(p.p, p.q), verdict(p.q, p.p)];
      const why = (i: number): string =>
        i === 2 ? '兩個方向都成立才行。' : i === 3 ? '至少有一個方向是成立的，再檢查一次。' : i === 0 ? '這是說只有正著推成立。' : '這是說只有反著推成立。';
      return {
        kind: 'single',
        stem:
          level === 1
            ? `${scope(p.p)}P 是「${p.p.text}」，Q 是「${p.q.text}」。「若 P 則 Q」和「若 Q 則 P」，哪些成立？`
            : `${scope(p.p)}「${p.p.text}」是「${p.q.text}」的什麼條件？`,
        correct: { text: names[k]!, note: `${pq(p.p.text, p.q.text)}${go}；反過來${back}。` },
        wrong: range(4)
          .filter((i) => i !== k)
          .map((i) => ({ text: names[i]!, note: `${why(i)}這一題正著推${go}；反著推${back}。`, mistake: i + k === 1 ? ('misread' as const) : ('logic' as const) })),
        hints: [
          '一定要檢查兩個方向：從前面推後面、從後面推前面。',
          level === 1 ? '每個方向都試著找反例，找不到再想它為什麼一定對。' : '前面能推出後面，前面就「足夠」，叫做充分；後面能推出前面，前面就「少不了」，叫做必要。',
          `先看${pq(p.p.text, p.q.text)}：找得到反例嗎？`,
        ],
        steps: [
          { do: `正著推：${pq(p.p.text, p.q.text)}${go}`, why: '找到一個反例就不成立；範圍比較小的一定落在範圍比較大的裡面。' },
          { do: `反著推：${pq(p.q.text, p.p.text)}${back}`, why: '一句話成立，反過來不一定成立，要另外檢查。' },
          { do: `所以答案是：${names[k]!}`, why: level === 1 ? '兩個方向的結果合起來看。' : '正著推成立叫充分，反著推成立叫必要。' },
        ],
        seconds: level === 1 ? 45 : 55,
      };
    }
    const T = p.p;
    const [good, ...bad] = p.picks! as [CondRow, ...CondRow[]];
    const w = p.want!;
    const describe = (x: CondRow): string => `從它推到「${T.text}」${verdict(x, T)}；反過來${verdict(T, x)}`;
    return {
      kind: 'single',
      stem: `${scope(T)}下面哪一個是「${T.text}」的**${REL[w]!}**？`,
      correct: { text: good.text, note: `${describe(good)}。` },
      wrong: bad.map((x) => ({ text: x.text, note: `${describe(x)}，所以是${REL[relationOf(x, T)]!}。`, mistake: relationOf(x, T) === 1 - w ? ('misread' as const) : ('logic' as const) })),
      hints: [
        w === 0 ? '「充分」是足夠：從它可以推出題目的條件。' : '「必要」是少不了：從題目的條件可以推出它。',
        w === 0 ? '要找範圍比較小的那一個：它成立，題目的條件就一定成立，反過來卻不一定。' : '要找範圍比較大的那一個：題目的條件成立，它就一定成立，反過來卻不一定。',
        '每個選項都檢查兩個方向，兩個方向都成立的不能選。',
      ],
      steps: [
        { do: w === 0 ? '要找「從它推得出題目條件，反過來推不出」的選項' : '要找「從題目條件推得出它，反過來推不出」的選項', why: w === 0 ? '充分表示足夠，不必要表示不是非它不可。' : '必要表示少不了，不充分表示只有它還不夠。' },
        { do: `符合的是「${good.text}」：${describe(good)}`, why: '兩個方向都要檢查過，才能下結論。' },
      ],
      seconds: 85,
    };
  },
  judge(p, candidate, level) {
    const go = (a: string, b: string): boolean => PROBES[kindOf(p.p)].every((x) => !saysTrue(a, x) || saysTrue(b, x));
    if (level === 3) return go(candidate, p.p.text) === (p.want === 0) && go(p.p.text, candidate) === (p.want === 1);
    const [a, b] = [go(p.p.text, p.q.text), go(p.q.text, p.p.text)];
    return (level === 1 ? PLAIN : REL)[a && b ? 2 : a ? 0 : b ? 1 : 3] === candidate;
  },
});

interface Venn {
  row: CondRow;
  /** 只有甲、只有乙、兩者都有、都沒有。 */
  n: [number, number, number, number];
  ask: 'union' | 'none' | 'onlyA' | 'both' | 'onlyB';
}
const venn = defineGenerator<Venn, CondRow>({
  skill: SKILL,
  family: 'venn-count',
  version: 1,
  source: 'table',
  table: 'conditions',
  draw(r, level, rows) {
    const row = r.pick(rows.filter((x) => x.group === 'two'));
    const n: Venn['n'] = [r.int(3, 25), r.int(3, 25), r.int(2, 15), r.int(1, 15)];
    return n[0] === n[1] ? null : { row, n, ask: level === 1 ? r.pick(['union', 'onlyA'] as const) : level === 2 ? r.pick(['none', 'onlyB'] as const) : 'both' };
  },
  fallback: (level, rows) => ({ row: rows.find((x) => x.group === 'two')!, n: [10, 7, 5, 3], ask: level === 1 ? 'union' : level === 2 ? 'none' : 'both' }),
  build(p, level) {
    const [oa, ob, both, none] = p.n;
    const [A, B, U] = [oa + both, ob + both, p.row.unit!];
    const all = oa + ob + both + none;
    const union = oa + ob + both;
    const [ta, tb] = [p.row.text, p.row.b!];
    const u = U[0]!;
    const val = (l: string, r: number): { l: string; op: '='; r: string } => ({ l, op: '=', r: String(r) });
    const known = `$${A}$ ${u}${ta}，$${B}$ ${u}${tb}`;
    const single = `${known}，其中 $${both}$ ${u}兩項都符合`;
    if (p.ask === 'both')
      return {
        kind: 'number',
        stem: `調查 $${all}$ ${U}：${known}，另外有 $${none}$ ${u}兩項都不符合。兩項都符合的有幾${u}？`,
        answer: String(both),
        traps: numberTraps(q(both), [
          { v: q(A + B - all), note: `忘了先把兩項都不符合的 $${none}$ ${u}扣掉。`, mistake: 'careless' },
          { v: q(union), note: '這是「至少符合一項」的總數。', mistake: 'misread' },
          { v: q(Math.abs(A - B)), note: '兩個數相減，得不到重疊的部分。', mistake: 'concept' },
        ]),
        hints: ['先算「至少符合一項」的有多少。', '把兩個數加起來會太多，多出來的就是重複算的。', `至少符合一項的是 $${all}-${none}$。再和 $${A}+${B}$ 比一比。`],
        steps: [
          { do: '至少符合一項的', show: val(`${all}-${none}`, union), why: '全部扣掉兩項都不符合的。' },
          { do: `兩個數相加會多出 $${both}$，這就是兩項都符合的`, show: val(`${A}+${B}-${union}`, both), why: '兩項都符合的人被數了兩次，所以多出來的就是他們。' },
        ],
        seconds: 80,
      };
    const ans = p.ask === 'union' ? union : p.ask === 'none' ? none : p.ask === 'onlyA' ? oa : ob;
    const only = p.ask === 'onlyA' || p.ask === 'onlyB';
    const [mine, name, other] = p.ask === 'onlyB' ? [B, tb, ta] : [A, ta, tb];
    return {
      kind: 'number',
      stem: `調查${level === 1 ? '一群人' : ` $${all}$ ${U}`}：${single}。${p.ask === 'union' ? `至少符合一項的有幾${u}？` : only ? `**只**符合「${name}」、不符合「${other}」的有幾${u}？` : `兩項都不符合的有幾${u}？`}`,
      answer: String(ans),
      traps: numberTraps(
        q(ans),
        only
          ? [
              { v: q(mine), note: `這裡面還包含兩項都符合的 $${both}$ ${u}，要扣掉。`, mistake: 'misread' },
              { v: q(mine + both), note: '兩項都符合的已經算在裡面了，要用減的。', mistake: 'concept' },
              { v: q(p.ask === 'onlyA' ? ob : oa), note: '看成另一項了。', mistake: 'misread' },
            ]
          : p.ask === 'union'
            ? [
                { v: q(A + B), note: `兩項都符合的 $${both}$ ${u}被數了兩次。`, mistake: 'concept' },
                { v: q(A + B - 2 * both), note: '兩項都符合的全部扣光了。多數一次，扣一次就好。', mistake: 'concept' },
                { v: q(A + B + both), note: '重複的要扣掉，不是再加一次。', mistake: 'concept' },
              ]
            : [
                { v: q(all - A - B), note: `兩項都符合的 $${both}$ ${u}被扣了兩次。`, mistake: 'concept' },
                { v: q(union), note: '這是「至少符合一項」的，題目問的是都沒有。', mistake: 'misread' },
                { v: q(all - both), note: '只扣掉兩項都符合的，還有只符合一項的要扣。', mistake: 'logic' },
              ],
      ),
      hints: ['先畫兩個重疊的圓，把兩項都符合的寫在中間。', only ? '題目給的人數，包含了中間重疊的部分。' : '兩個數直接相加，中間重疊的會被數兩次。', only ? `從 $${mine}$ 裡面，把重疊的 $${both}$ 拿掉。` : `先算 $${A}+${B}$，再扣掉重複的 $${both}$。`],
      steps: only
        ? [{ do: `從「${name}」的人數裡扣掉兩項都符合的，剩下 $${ans}$ ${u}`, show: val(`${mine}-${both}`, ans), why: '題目說的人數包含兩項都符合的，要拿掉才是「只有」。' }]
        : [
            { do: `至少符合一項的是 $${union}$ ${u}`, show: val(`${A}+${B}-${both}`, union), why: '兩項都符合的被數了兩次，扣掉一次。' },
            ...(p.ask === 'none' ? [{ do: `全部扣掉它，兩項都不符合的是 $${none}$ ${u}`, show: val(`${all}-${union}`, none), why: '每個人不是至少符合一項，就是都沒有。' }] : []),
          ],
      seconds: level === 1 ? 35 : 60,
    };
  },
  // 把每一個人列出來，照題目給的數字分組，再數一次。
  judge(p, candidate) {
    const c = parseNumber(candidate)?.value;
    if (!c || c.d !== 1n) return false;
    const [oa, ob, both, none] = p.n;
    const people = [...range(oa).map(() => 'a'), ...range(ob).map(() => 'b'), ...range(both).map(() => 'ab'), ...range(none).map(() => '')];
    const n = people.filter((x) => (p.ask === 'union' ? x !== '' : p.ask === 'none' ? x === '' : p.ask === 'onlyA' ? x === 'a' : p.ask === 'onlyB' ? x === 'b' : x === 'ab')).length;
    return Number(c.n) === n;
  },
});

export const SET_LOGIC: readonly GeneratorSpec[] = [counterexample, relation, venn];
