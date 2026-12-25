/**
 * f.phy.sig-figs 有效數字。題目的數字以「字串」為準，因為 12 和 12.0 在這裡不一樣。
 * judge 直接數字串的位數、比較進位後的差，不使用 build 的進位函式。
 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, qAdd, qDecimal, qMul, qNum, qRound, toQ, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { tag } from './kit';

const SKILL = sid('f.phy.sig-figs');

interface Count {
  text: string;
  /** 1–10 之間的寫法與次方：text ＝ mant × 10^e。 */
  mant: string;
  e: number;
  n: number;
  /** 題目直接給科學記號（第 3 級）。 */
  sci: boolean;
}
const put = (digits: string, point: number): string => (point <= 0 ? `0.${'0'.repeat(-point)}${digits}` : `${digits.slice(0, point)}.${digits.slice(point)}`);
const count = defineGenerator<Count>({
  skill: SKILL,
  family: 'count',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const n = r.int(level === 1 ? 3 : 2, level === 1 ? 5 : 4);
    const mid = Array.from({ length: n - 2 }, () => r.int(0, 9)).join('');
    const last = level === 1 ? r.int(1, 9) : r.next() < 0.6 ? 0 : r.int(1, 9);
    const digits = `${r.int(1, 9)}${mid}${last}`;
    const mant = put(digits, 1);
    if (level === 1) {
      const point = r.int(1, n - 1);
      return { text: put(digits, point), mant, e: point - 1, n, sci: false };
    }
    if (level === 2) {
      const e = -r.int(1, 3);
      return { text: put(digits, e + 1), mant, e, n, sci: false };
    }
    // 第 3 級：科學記號。
    const e = r.nonzero(-3, 8);
    return { text: mant, mant, e, n, sci: true };
  },
  fallback: (level) => (level === 1 ? { text: '40.5', mant: '4.05', e: 1, n: 3, sci: false } : level === 2 ? { text: '0.0450', mant: '4.50', e: -2, n: 3, sci: false } : { text: '4.50', mant: '4.50', e: 3, n: 3, sci: true }),
  build(p, level) {
    const shown = p.sci ? `${p.text}\\times10^{${p.e}}` : p.text;
    const all = p.text.replace('.', '').length;
    const nonzero = p.mant.replace(/[.0]/g, '').length;
    const noTail = p.mant.replace('.', '').replace(/0+$/, '').length;
    const steps: Step[] = [
      p.sci
        ? { do: `只看 $10^{${p.e}}$ 前面的 $${p.mant}$`, why: '10 的次方只告訴我們小數點在哪裡，不算有效數字。' }
        : { do: '從左邊第一個不是 0 的數字開始看', why: '前面的 0 只是用來標出小數點的位置。' },
      {
        do: `$${p.mant}$ 有 $${p.n}$ 個數字，所以是 $${p.n}$ 位`,
        show: p.sci ? { l: `${p.mant}*10^${p.e}`, op: '=', r: qDecimal(toQ(`${p.mant}e${p.e}`), 6)! } : { l: p.text, op: '=', r: `${p.mant}*10^${p.e}` },
        why: /0$/.test(p.mant) ? '中間的 0 和小數點後面最尾端的 0 都是量出來的，都要算。' : '第一個不是 0 的數字之後，每一個數字都要算，包括中間的 0。',
      },
    ];
    return {
      kind: 'number',
      stem: `某次測量的結果是 $${shown}\\ \\mathrm{m}$。這個數有幾位有效數字？`,
      answer: String(p.n),
      traps: numberTraps(q(p.n), [
        { v: q(all), note: '前面的 0 只是標出小數點的位置，不算有效數字。', mistake: 'concept' },
        { v: q(noTail), note: '小數點後面最尾端的 0 是量出來的，要算進去。', mistake: 'concept' },
        { v: q(nonzero), note: '夾在中間的 0 也是量出來的，要算進去。', mistake: 'concept' },
        { v: q(p.text.split('.')[1]!.length), note: '數成小數點後面有幾位了。有效數字從第一個不是 0 的數字開始數。', mistake: 'concept' },
      ]),
      hints: [level === 3 ? '先分開看：前面的數，和 10 的幾次方。' : '先找出左邊第一個不是 0 的數字。', '開頭的 0 不算；中間的 0 和小數點後面尾端的 0 要算。', '從第一個不是 0 的數字，一個一個數到最後一個數字。'],
      steps,
      seconds: 25,
    };
  },
  judge: (p, candidate) => p.text.replace('.', '').replace(/^0+/, '').length === Number(candidate),
});

interface Round {
  kind: 'round' | 'times' | 'plus';
  a: string;
  b: string;
  /** 取幾位有效數字（round、times）或幾位小數（plus）。 */
  keep: number;
}
const sf = (s: string): number => s.replace('.', '').replace(/^0+/, '').length;
const places = (s: string): number => (s.split('.')[1] ?? '').length;
/** 取 k 位有效數字時，要留幾位小數。 */
const placesFor = (v: Q, k: number): number => k - 1 - Math.floor(Math.log10(Math.abs(qNum(v))) + 1e-12);
const valueOf = (p: Round): Q => (p.kind === 'round' ? toQ(p.a) : p.kind === 'times' ? qMul(toQ(p.a), toQ(p.b)) : qAdd(toQ(p.a), toQ(p.b)));
const digitsOf = (p: Round): number => (p.kind === 'plus' ? p.keep : placesFor(valueOf(p), p.keep));
const cut = (v: Q, d: number): string => {
  const s = qDecimal(v, 8)!;
  const [i, f = ''] = s.split('.');
  return d === 0 ? i! : `${i}.${f.padEnd(d, '0').slice(0, d)}`;
};
const round = defineGenerator<Round>({
  skill: SKILL,
  family: 'round-calc',
  version: 1,
  source: 'calc',
  draw(r, level) {
    let p: Round;
    if (level === 1) p = { kind: 'round', a: put(String(r.int(10001, 99999)), r.int(1, 2)), b: '', keep: r.pick([2, 3]) };
    else if (level === 2) {
      const a = put(String(r.int(11, 99)), 1);
      const b = put(String(r.int(101, 999)), 1);
      p = { kind: 'times', a, b, keep: 2 };
    } else p = { kind: 'plus', a: put(String(r.int(101, 2999)), r.int(101, 2999) > 1000 ? 3 : 2), b: put(String(r.int(111, 999)), r.pick([0, 1])), keep: 1 };
    if (level === 3 && (places(p.a) !== 1 || places(p.b) < 2 || /0$/.test(p.b))) return null;
    const v = valueOf(p);
    const d = digitsOf(p);
    const s = qDecimal(v, 8)!;
    // 小數位要真的變少；剛好一半（5）的進位說法不一，不出。
    if (d < 0 || places(s) <= d + (p.kind === 'times' ? 1 : 0) || /^50*$/.test((s.split('.')[1] ?? '').slice(d))) return null;
    if (p.kind === 'round' && d > 0 && qRound(v, d - 1).split('.')[0]!.length !== s.split('.')[0]!.length) return null;
    // 9.96 取兩位會進位成 10，位數變多：不出。
    if (p.kind !== 'plus' && sf(qRound(v, d)) !== p.keep) return null;
    if (qRound(v, d) === cut(v, d) && r.next() < 0.6) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { kind: 'round', a: '3.1467', b: '', keep: 3 } : level === 2 ? { kind: 'times', a: '3.2', b: '4.16', keep: 2 } : { kind: 'plus', a: '12.5', b: '0.378', keep: 1 }),
  build(p) {
    const v = valueOf(p);
    const d = digitsOf(p);
    const raw = qDecimal(v, 8)!;
    const unit = p.kind === 'times' ? '\\mathrm{cm^2}' : '\\mathrm{cm}';
    const right = qRound(v, d);
    const say = (s: string): string => tag(s, unit);
    const other = p.kind === 'plus' ? Math.min(sf(p.a), sf(p.b)) : 0;
    const otherPlaces = p.kind === 'plus' ? placesFor(v, other) : -1;
    const full: Step = p.kind === 'round' ? { do: `先看要留幾位：$${p.keep}$ 位有效數字`, why: '從第一個不是 0 的數字開始數。' } : { do: p.kind === 'times' ? '先照常相乘' : '先照常相加', show: { l: p.kind === 'times' ? `${p.a}*${p.b}` : `${p.a}+${p.b}`, op: '=', r: raw, unit }, why: '中間的計算先多留幾位，最後才進位。' };
    const last: Step = {
      do: `四捨五入，寫成 ${say(right)}`,
      show: { l: raw, op: '~=', r: right, tol: qDecimal(q(5, 10 ** (d + 1)), 9)!, unit },
      why: p.kind === 'round' ? `第 $${p.keep}$ 位後面的數字決定要不要進位。` : p.kind === 'times' ? `$${p.a}$ 只有 $${sf(p.a)}$ 位，$${p.b}$ 有 $${sf(p.b)}$ 位；結果跟位數最少的一樣。` : `$${p.a}$ 只量到小數第 $1$ 位，相加的結果也只能確定到那一位。`,
    };
    return {
      kind: 'single',
      stem:
        p.kind === 'round'
          ? `把 $${p.a}\\ \\mathrm{cm}$ 寫成 $${p.keep}$ 位有效數字，應該是哪一個？`
          : p.kind === 'times'
            ? `量得一張紙片的寬是 $${p.a}\\ \\mathrm{cm}$、長是 $${p.b}\\ \\mathrm{cm}$。面積照有效數字的規則應該寫成多少？`
            : `兩段鐵絲分別量得 $${p.a}\\ \\mathrm{cm}$ 和 $${p.b}\\ \\mathrm{cm}$，頭尾相接。總長度照有效數字的規則應該寫成多少？`,
      correct: { text: say(right), note: last.why! },
      wrong: [
        { text: say(cut(v, d)), note: '後面的數字直接丟掉了，要四捨五入。', mistake: 'careless' },
        ...(p.kind === 'times' ? [{ text: say(qRound(v, placesFor(v, 3))), note: '跟著位數多的那一個了。乘除的結果要跟位數最少的一樣。', mistake: 'concept' as const }] : []),
        ...(p.kind === 'plus' && otherPlaces !== d && otherPlaces >= 0 ? [{ text: say(qRound(v, otherPlaces)), note: '用了乘除的規則（看位數）。加減要看小數點後面量到第幾位。', mistake: 'concept' as const }] : []),
        ...(p.kind === 'round' ? [{ text: say(qRound(v, p.keep)), note: '數成小數點後面的位數了。有效數字從第一個不是 0 的數字開始數。', mistake: 'concept' as const }] : [{ text: say(raw), note: '算出來的數字全寫上去了，但後面幾位其實沒有量到那麼準。', mistake: 'concept' as const }]),
        { text: say(qRound(v, d + 1)), note: '多留了一位。', mistake: 'careless' },
        // 9.54 少留一位會變成 10，看起來也像兩位：不列。
        ...(d > 0 && qRound(v, d - 1).split('.')[0]!.length === raw.split('.')[0]!.length ? [{ text: say(qRound(v, d - 1)), note: '少留了一位，把量到的資訊丟掉了。', mistake: 'careless' as const }] : []),
        { text: say(qRound(qAdd(toQ(cut(v, d)), q(2, 10 ** d)), d)), note: '進位多加了一。', mistake: 'calculation' },
      ],
      hints: [
        p.kind === 'round' ? '先找出第一個不是 0 的數字。' : '先看兩個測量值各量到多準。',
        p.kind === 'round' ? '從那個數字開始往右數，數到要留的位數為止。' : p.kind === 'times' ? '乘除：結果的有效數字位數，跟位數最少的一樣。' : '加減：看小數點後面，跟量得最粗的那一個一樣。',
        '看要留的最後一位的下一個數字，5 以上就進位。',
      ],
      steps: [full, last],
      seconds: p.kind === 'round' ? 30 : 55,
    };
  },
  judge(p, candidate) {
    const s = /^\$([\d.]+)\\ /.exec(candidate)?.[1];
    if (!s) return false;
    // 位數對、而且離沒進位的值不到最後一位的一半。
    const enough = p.kind === 'plus' ? places(s) === Math.min(places(p.a), places(p.b)) : sf(s) === (p.kind === 'round' ? p.keep : Math.min(sf(p.a), sf(p.b)));
    const gap = Math.abs(Number(s) - (p.kind === 'round' ? Number(p.a) : p.kind === 'times' ? Number(p.a) * Number(p.b) : Number(p.a) + Number(p.b)));
    return enough && gap < 0.5 * 10 ** -places(s);
  },
});

export const SIG_FIGS: readonly GeneratorSpec[] = [count, round];
