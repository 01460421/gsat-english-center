/** f.math.perm-comb 排列與組合。judge 用列舉（subsets／lineups），不用階乘公式。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qEq } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { comb, combExpr, factorial, fallExpr, lineups, perm, range, subsets, val } from './kit-b';

const SKILL = sid('f.math.perm-comb');
const COUNT = sid('f.math.counting');

/** order：做完之後，交換兩個人（或東西）會不會變成另一種。 */
const PICKS: ReadonlyArray<{ order: boolean; say: (n: number, k: number) => string; why: string }> = [
  { order: false, say: (n, k) => `從 $${n}$ 位同學中選 $${k}$ 位去參加座談，工作都相同。有幾種選法？`, why: '選到的人一樣，就是同一種，先選誰沒有差別。' },
  { order: true, say: (n, k) => `$${n}$ 位選手比賽，要頒出第 $1$ 名到第 $${k}$ 名（沒有同名次）。得獎結果有幾種？`, why: '同樣的人換了名次，就是不同的結果。' },
  { order: false, say: (n, k) => `$${n}$ 種口味的冰淇淋，選 $${k}$ 種不同的口味放進同一個碗。有幾種組合？`, why: '碗裡的口味一樣，就是同一種，放進去的先後沒有差別。' },
  { order: true, say: (n, k) => `有 $${n}$ 面不同顏色的旗子，選 $${k}$ 面由上到下掛成一列當信號。可以做出幾種信號？`, why: '同樣的顏色換了上下位置，就是不同的信號。' },
  { order: false, say: (n, k) => `一次測驗有 $${n}$ 題，任選 $${k}$ 題作答。有幾種選題的方式？`, why: '選到的題目一樣，就是同一種。' },
  { order: true, say: (n, k) => `$${n}$ 位委員中選出 $${k}$ 位，分別擔任 $${k}$ 個不同的職務。有幾種安排？`, why: '同樣的人換了職務，就是不同的安排。' },
  { order: false, say: (n, k) => `平面上有 $${n}$ 個點，任三點都不在同一條直線上。${k === 2 ? '每兩點連成一條線段，可以連出幾條不同的線段？' : k === 3 ? '以其中 $3$ 個點當頂點，可以畫出幾個不同的三角形？' : `從中選出 $${k}$ 個點，有幾種選法？`}`, why: '選到的點一樣，就是同一種，和先選哪一點無關。' },
  { order: true, say: (n, k) => `$${n}$ 本不同的書，選 $${k}$ 本由左到右排在書架上。有幾種排法？`, why: '同樣的書換了位置，就是不同的排法。' },
];
const GROUPS = [['男生', '女生', '位'], ['高一學生', '高二學生', '位'], ['紅色徽章', '藍色徽章', '枚'], ['小說', '漫畫', '本']] as const;
interface Pick {
  scene: number;
  n: number;
  k: number;
  /** 第 2、3 級：第二群的人數與選幾個。 */
  m?: number;
  j?: number;
}
const pick = defineGenerator<Pick>({
  skill: SKILL,
  family: 'order-or-not',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level === 1) return { scene: r.int(0, PICKS.length - 1), n: r.int(4, 11), k: r.int(2, 4) };
    const [n, m] = [r.int(3, 7), r.int(3, 6)];
    const scene = r.int(0, GROUPS.length - 1);
    if (level === 2) return { scene, n, m, k: r.int(1, Math.min(3, n - 1)), j: r.int(1, Math.min(3, m - 1)) };
    // 至少一個來自第二群。
    return { scene, n, m, k: r.int(2, 4) };
  },
  fallback: (level) => (level === 1 ? { scene: 0, n: 6, k: 3 } : level === 2 ? { scene: 0, n: 5, m: 4, k: 2, j: 1 } : { scene: 0, n: 5, m: 4, k: 3 }),
  build(p, level) {
    if (level === 1) {
      const s = PICKS[p.scene]!;
      const [P, C, f] = [perm(p.n, p.k), comb(p.n, p.k), factorial(p.k)];
      const ans = s.order ? P : C;
      const steps: Step[] = [{ do: `先照順序一個一個選，有 $${P}$ 種`, show: val(fallExpr(p.n, p.k), String(P)), why: '選過的不能再選，每次少 1。', skill: COUNT }];
      if (s.order) steps.push({ do: `順序不同就算不同的結果，所以答案就是 $${ans}$`, show: val(`${p.n}*${perm(p.n - 1, p.k - 1)}`, String(ans)), why: s.why });
      else steps.push({ do: `每一組 $${p.k}$ 個被重複數了 $${f}$ 次，要除掉，得到 $${ans}$`, show: val(`${P}/${f}`, String(ans)), why: `${s.why}同樣的 $${p.k}$ 個排成一列有 $${f}$ 種先後。` });
      return {
        kind: 'number',
        stem: s.say(p.n, p.k),
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: q(s.order ? C : P), note: s.order ? `除以 $${f}$ 了。${s.why}所以不用除。` : `多算了。${s.why}還要除以同一組的排法 $${f}$。`, mistake: 'concept' },
          { v: q(p.n ** p.k), note: '選過的又重複選了。每選一個，下一次就少一個。', mistake: 'concept', skill: COUNT },
          { v: s.order ? null : q(perm(p.n, p.k), p.k), note: `除以 $${p.k}$ 了。$${p.k}$ 個東西的先後有 $${f}$ 種，要除以 $${f}$。`, mistake: 'concept' },
          { v: q(p.n * p.k), note: '直接把兩個數字相乘了。第二次選的時候，還有 $' + String(p.n - 1) + '$ 種可以選。', mistake: 'concept', skill: COUNT },
        ]),
        hints: ['把選到的東西交換先後，想一想結果有沒有變。', '結果會變，就要管順序；不會變，就要把重複數的除掉。', `照順序選有 $${fallExpr(p.n, p.k).replace(/\*/g, '\\times ')}$ 種。接著判斷要不要除以 $${f}$。`],
        steps,
        seconds: 45,
      };
    }
    const [A, B, u] = GROUPS[p.scene]!;
    const [n, m, k] = [p.n, p.m!, p.k];
    if (level === 2) {
      const j = p.j!;
      const [x, y] = [comb(n, k), comb(m, j)];
      const ans = x * y;
      return {
        kind: 'number',
        stem: `有 $${n}$ ${u}${A}、$${m}$ ${u}${B}，每一${u}都不相同。選出 $${k}$ ${u}${A}和 $${j}$ ${u}${B}，不管先後，有幾種選法？`,
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: q(x + y), note: '用加的了。兩群都要選，是兩步都要做完，用乘的。', mistake: 'concept', skill: COUNT },
          { v: q(comb(n + m, k + j)), note: `變成從全部裡面隨便選 $${k + j}$ ${u}了，沒有照題目的分配。`, mistake: 'misread' },
          { v: q(perm(n, k) * perm(m, j)), note: '把先後順序也算進去了，要除掉重複的。', mistake: 'concept' },
          { v: q(ans * factorial(k + j)), note: '選完之後又多排了一次順序。題目只要選，不用排。', mistake: 'misread' },
        ]),
        hints: ['先把兩群分開看，各選幾個。', '每一群裡不管先後，用組合；兩群都要選，用乘的。', `$${n}$ 選 $${k}$ 有 $${x}$ 種，再算 $${m}$ 選 $${j}$。`],
        steps: [
          { do: `從 $${n}$ ${u}${A}選 $${k}$，有 $${x}$ 種`, show: val(combExpr(n, k), String(x)), why: '不管先後，要除掉重複的。' },
          { do: `從 $${m}$ ${u}${B}選 $${j}$，有 $${y}$ 種`, show: val(combExpr(m, j), String(y)), why: '同樣不管先後。' },
          { do: `兩群都要選，相乘得到 $${ans}$`, show: val(`${x}*${y}`, String(ans)), why: '第一群的每一種，都可以配第二群的每一種。', skill: COUNT },
        ],
        seconds: 65,
      };
    }
    const total = comb(n + m, k);
    const none = comb(n, k);
    const ans = total - none;
    return {
      kind: 'number',
      stem: `有 $${n}$ ${u}${A}、$${m}$ ${u}${B}，每一${u}都不相同。從全部裡面選 $${k}$ ${u}，不管先後，**至少**要有一${u}${B}。有幾種選法？`,
      answer: String(ans),
      traps: numberTraps(q(ans), [
        { v: q(m * comb(n + m - 1, k - 1)), note: `先選一${u}${B}、再從剩下的隨便選，會重複數。例如選到兩${u}${B}時，哪一${u}先選會被當成兩種。`, mistake: 'logic' },
        { v: q(total), note: `還沒扣掉完全沒有${B}的情形。`, mistake: 'careless' },
        { v: q(none), note: `這是完全沒有${B}的選法，題目要的是相反的那些。`, mistake: 'misread' },
        { v: q(m * comb(n, k - 1)), note: `這是**剛好**一${u}${B}。「至少一」還包括兩${u}以上。`, mistake: 'misread' },
      ]),
      hints: [`「至少一${u}」的相反，是哪一種情形？`, '直接算要分很多類。用全部的選法，減掉相反的情形比較快。', `全部是 $${n + m}$ 選 $${k}$，相反的情形是全部都從 $${n}$ ${u}${A}裡選。`],
      steps: [
        { do: `全部的選法有 $${total}$ 種`, show: val(combExpr(n + m, k), String(total)), why: `不分${A}、${B}，從 $${n + m}$ ${u}裡選。` },
        { do: `完全沒有${B}的選法有 $${none}$ 種`, show: none === 0 ? val('0', '0') : val(combExpr(n, k), String(none)), why: none === 0 ? `${A}不夠選，不可能全部都是${A}。` : `全部都從${A}裡選。` },
        { do: `相減，至少有一${u}${B}的選法有 $${ans}$ 種`, show: val(`${total}-${none}`, String(ans)), why: '每一種選法，不是「沒有」就是「至少一」，剛好分成兩類。' },
      ],
      seconds: 90,
    };
  },
  judge(p, candidate, level) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    if (level === 1) return qEq(v, q((PICKS[p.scene]!.order ? lineups(range(p.n), p.k) : subsets(range(p.n), p.k)).length));
    const all = [...range(p.n).map((i) => `a${i}`), ...range(p.m!).map((i) => `b${i}`)];
    const b = (s: string[]): number => s.filter((x) => x[0] === 'b').length;
    const n = level === 2 ? subsets(all, p.k + p.j!).filter((s) => b(s) === p.j).length : subsets(all, p.k).filter((s) => b(s) > 0).length;
    return qEq(v, q(n));
  },
});

const WHO = ['同學', '歌手', '選手', '講者', '演員'] as const;
const ACTS = ['站成一列拍照', '排成一列進場', '依序上台'] as const;
interface Line {
  n: number;
  who: number;
  act: number;
  rule: 'all' | 'some' | 'together' | 'ends' | 'apart' | 'notfirst' | 'three';
  k?: number;
}
const RULES: Record<Line['rule'], (n: number) => { ans: number; say: string }> = {
  all: (n) => ({ ans: factorial(n), say: '' }),
  some: (n) => ({ ans: factorial(n), say: '' }),
  together: (n) => ({ ans: 2 * factorial(n - 1), say: '甲、乙兩人一定要相鄰' }),
  ends: (n) => ({ ans: 2 * factorial(n - 2), say: '甲、乙兩人要排在頭尾兩端' }),
  apart: (n) => ({ ans: factorial(n) - 2 * factorial(n - 1), say: '甲、乙兩人**不可以**相鄰' }),
  notfirst: (n) => ({ ans: factorial(n) - 2 * factorial(n - 1) + factorial(n - 2), say: '甲不排第一個，乙不排最後一個' }),
  three: (n) => ({ ans: 6 * factorial(n - 2), say: '甲、乙、丙三人一定要排在一起' }),
};
const line = defineGenerator<Line>({
  skill: SKILL,
  family: 'line-up',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const base = { who: r.int(0, WHO.length - 1), act: r.int(0, ACTS.length - 1) };
    if (level === 1) {
      const n = r.int(4, 9);
      return r.next() < 0.4 ? { ...base, n: r.int(3, 7), rule: 'all' } : { ...base, n, rule: 'some', k: r.int(2, 4) };
    }
    return { ...base, n: r.int(4, 7), rule: r.pick(level === 2 ? (['together', 'ends', 'three'] as const) : (['apart', 'notfirst'] as const)) };
  },
  fallback: (level) => ({ n: 5, who: 0, act: 0, rule: level === 1 ? 'all' : level === 2 ? 'together' : 'apart' }),
  build(p, level) {
    const { n, rule } = p;
    const who = WHO[p.who]!;
    const act = ACTS[p.act]!;
    if (level === 1) {
      const k = rule === 'some' ? p.k! : n;
      const ans = perm(n, k);
      return {
        kind: 'number',
        stem: rule === 'some' ? `從 $${n}$ 位${who}中選 $${k}$ 位${act}。有幾種排法？` : `$${n}$ 位${who}${act}。有幾種排法？`,
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: rule === 'some' ? q(comb(n, k)) : null, note: '只選了人，還沒有排先後。位置不同就是不同的排法。', mistake: 'concept' },
          { v: q(n ** k), note: '同一個人被排了兩次。排過的人不能再排，每次少 1。', mistake: 'concept', skill: COUNT },
          { v: q(n * k), note: '直接把兩個數字相乘了。要把每個位置的選擇數一個一個乘起來。', mistake: 'concept', skill: COUNT },
          { v: q(range(k).reduce((s, i) => s + n - i, 0)), note: '用加的了。每個位置都要有人，要用乘的。', mistake: 'concept', skill: COUNT },
        ]),
        hints: [`先畫出 $${k}$ 個位置。`, '一個位置一個位置決定，用乘的；排過的人不能再排。', `第一個位置有 $${n}$ 種，第二個位置有 $${n - 1}$ 種，一直到填滿 $${k}$ 個位置。`],
        steps: [
          { do: `第一個位置有 $${n}$ 種，之後每個位置少 1`, why: '排過的人不能再排一次。', skill: COUNT },
          { do: `$${k}$ 個位置都要填，相乘得到 $${ans}$`, show: val(fallExpr(n, k), String(ans)), why: '每一步都要做，用乘法原理。', skill: COUNT },
        ],
        seconds: 30,
      };
    }
    const { ans, say } = RULES[rule](n);
    const all = factorial(n);
    const f1 = factorial(n - 1);
    const f2 = factorial(n - 2);
    const steps: Step[] = [];
    let hints: [string, string, string];
    if (rule === 'together' || rule === 'three') {
      const g = rule === 'three' ? 3 : 2;
      const names = g === 3 ? '甲、乙、丙' : '甲、乙';
      const units = n - g + 1;
      steps.push({ do: `把${names}綁成一個，變成 $${units}$ 個一起排`, show: val(fallExpr(units, units), String(factorial(units))), why: '要排在一起，就先當成一個人。' });
      steps.push({ do: `再排${names}裡面的先後，相乘得到 $${ans}$`, show: val(`${factorial(units)}*${factorial(g)}`, String(ans)), why: `${names}之間還有 $${factorial(g)}$ 種先後。` });
      hints = [`先處理有條件的${names}。`, '一定要在一起的人，先綁成一個，再和其他人一起排。', `綁好之後有 $${units}$ 個要排。別忘了裡面的 $${g}$ 個人也可以交換先後。`];
    } else if (rule === 'ends') {
      steps.push({ do: '先排頭尾：甲、乙誰在前面有 $2$ 種', show: val('2*1', '2'), why: '有條件的位置先填。' });
      steps.push({ do: `中間剩下的 $${n - 2}$ 人隨便排，相乘得到 $${ans}$`, show: val(`2*${n - 2 === 1 ? 1 : fallExpr(n - 2, n - 2)}`, String(ans)), why: '兩步都要做，用乘的。', skill: COUNT });
      hints = ['先看哪些位置已經指定要給誰。', '有條件的位置先填，再排其他人。', `頭尾有 $2$ 種排法，中間剩下 $${n - 2}$ 個人、$${n - 2}$ 個位置。`];
    } else if (rule === 'apart') {
      steps.push({ do: '全部的排法', show: val(fallExpr(n, n), String(all)), why: '先不管條件。' });
      steps.push({ do: '甲、乙相鄰的排法：綁成一個再排，裡面還有 $2$ 種先後', show: val(`${f1}*2`, String(2 * f1)), why: '不可以相鄰的相反，就是相鄰。' });
      steps.push({ do: `相減得到 $${ans}$`, show: val(`${all}-${2 * f1}`, String(ans)), why: '每一種排法不是相鄰就是不相鄰。' });
      hints = ['「不相鄰」的相反是什麼？哪一個比較好算？', '全部的排法，減掉甲、乙相鄰的排法。', `全部有 $${all}$ 種。相鄰的時候，把兩個人綁成一個來排，再乘以裡面的先後。`];
    } else {
      steps.push({ do: '全部的排法', show: val(fallExpr(n, n), String(all)), why: '先不管條件。' });
      steps.push({ do: '不合的有兩種：甲排第一個、乙排最後一個，各固定一個人', show: val(fallExpr(n - 1, n - 1), String(f1)), why: '固定一個人之後，其他人隨便排。' });
      steps.push({ do: '兩種同時發生的被扣了兩次，要加回來', show: val(n - 2 === 1 ? '1' : fallExpr(n - 2, n - 2), String(f2)), why: '甲第一又乙最後，只剩中間的人可以排。', skill: sid('f.math.set-logic') });
      steps.push({ do: `合起來得到 $${ans}$`, show: val(`${all}-${f1}-${f1}+${f2}`, String(ans)), why: '全部減掉兩種不合的，再加回重複扣掉的。' });
      hints = ['先找出「不合條件」的是哪兩種情形。', '全部減掉不合的；兩種不合同時發生時會扣兩次，要加回來。', `甲排第一個有 $${f1}$ 種，乙排最後一個也有 $${f1}$ 種；再算兩個同時發生的有幾種。`];
    }
    return {
      kind: 'number',
      stem: `甲、乙${rule === 'three' ? '、丙' : ''}等 $${n}$ 位${who}${act}，${say}。有幾種排法？`,
      answer: String(ans),
      traps: numberTraps(q(ans), [
        { v: q(all), note: '這是沒有條件的排法。', mistake: 'misread' },
        ...(rule === 'together' ? [{ v: q(f1), note: '綁在一起的兩個人，裡面還可以交換先後，要再乘 $2$。', mistake: 'careless' as const }] : []),
        ...(rule === 'three' ? [{ v: q(f2), note: '綁在一起的三個人，裡面還可以換先後，要再乘 $6$。', mistake: 'careless' as const }, { v: q(3 * f2), note: '三個人的先後有 $3\\times2\\times1=6$ 種，不是 $3$ 種。', mistake: 'calculation' as const }] : []),
        ...(rule === 'ends' ? [{ v: q(f2), note: '甲、乙誰在前面有 $2$ 種，要再乘 $2$。', mistake: 'careless' as const }, { v: q(2 * f1), note: '頭尾兩個人已經排好了，中間只剩 $' + String(n - 2) + '$ 個人。', mistake: 'calculation' as const }] : []),
        ...(rule === 'apart' ? [{ v: q(2 * f1), note: '這是甲、乙**相鄰**的排法，還要從全部裡面扣掉。', mistake: 'misread' as const }, { v: q(all - f1), note: '相鄰時裡面還有 $2$ 種先後，扣得不夠。', mistake: 'careless' as const }] : []),
        ...(rule === 'notfirst' ? [{ v: q(all - 2 * f1), note: '「甲第一又乙最後」被扣了兩次，要加回來一次。', mistake: 'logic' as const }, { v: q(all - f1), note: '只扣掉一個條件。', mistake: 'misread' as const }] : []),
      ]),
      hints,
      steps,
      seconds: level === 2 ? 60 : 95,
    };
  },
  // 真的把每一種排法列出來檢查。
  judge(p, candidate, level) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    if (level === 1) return qEq(v, q(lineups(range(p.n), p.rule === 'some' ? p.k! : p.n).length));
    return qEq(v, q(countLines(p.n, p.rule)));
  },
});
/** 0 是甲、1 是乙、2 是丙。同一個 n、同一條規則只列舉一次。 */
const seen = new Map<string, number>();
function countLines(n: number, rule: Line['rule']): number {
  const key = `${n}${rule}`;
  if (!seen.has(key)) {
    const ok = (s: number[]): boolean => {
      const [a, b, c] = [s.indexOf(0), s.indexOf(1), s.indexOf(2)];
      if (rule === 'together') return Math.abs(a - b) === 1;
      if (rule === 'apart') return Math.abs(a - b) !== 1;
      if (rule === 'ends') return Math.abs(a - b) === n - 1;
      if (rule === 'three') return Math.max(a, b, c) - Math.min(a, b, c) === 2;
      return a !== 0 && b !== n - 1;
    };
    seen.set(key, lineups(range(n)).filter(ok).length);
  }
  return seen.get(key)!;
}

export const PERM_COMB: readonly GeneratorSpec[] = [pick, line];
