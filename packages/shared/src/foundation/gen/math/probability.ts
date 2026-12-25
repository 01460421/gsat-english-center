/** f.math.probability 機率與期望值。judge 把每一種可能列出來數，不用組合公式。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qDecimal, qDiv, qEq, qMul, qSub, qText, toQ, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { comb, combExpr, range, ratioClaim, val } from './kit-b';

const SKILL = sid('f.math.probability');
const COUNT = sid('f.math.counting');
const FRAC = sid('f.math.fractions');
const dec = (v: Q): string => qDecimal(v, 4) ?? qText(v);

const THINGS = [
  { box: '袋子裡', unit: '顆', names: ['紅球', '白球', '藍球'], same: '大小相同' },
  { box: '盒子裡', unit: '張', names: ['大獎籤', '安慰獎籤', '空白籤'], same: '外觀相同' },
  { box: '抽屜裡', unit: '枝', names: ['黑筆', '藍筆', '紅筆'], same: '摸起來相同' },
  { box: '桶子裡', unit: '個', names: ['合格品', '瑕疵品', '待檢品'], same: '外觀相同' },
] as const;
interface Draw {
  ctx: number;
  /** 各種的個數；第 2、3 級只用前兩種。 */
  n: number[];
  /** 問哪一種（第 1 級問「是」或「不是」）。 */
  ask: 'is' | 'not' | 'same' | 'mixed' | 'some';
  who: number;
  k: number;
}
const drawing = defineGenerator<Draw>({
  skill: SKILL,
  family: 'draw',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const ctx = r.int(0, THINGS.length - 1);
    if (level === 1) return { ctx, n: [r.int(1, 9), r.int(1, 9), r.int(1, 9)], ask: r.pick(['is', 'not'] as const), who: r.int(0, 2), k: 1 };
    const n = [r.int(2, 7), r.int(2, 7)];
    if (level === 2) return { ctx, n, ask: r.pick(['same', 'mixed'] as const), who: r.int(0, 1), k: 2 };
    return { ctx, n, ask: 'some', who: r.int(0, 1), k: r.int(2, 3) };
  },
  fallback: (level) => (level === 1 ? { ctx: 0, n: [3, 4, 5], ask: 'is', who: 0, k: 1 } : { ctx: 0, n: [3, 4], ask: level === 2 ? 'same' : 'some', who: 0, k: 2 }),
  build(p, level) {
    const t = THINGS[p.ctx]!;
    const total = p.n.reduce((a, b) => a + b, 0);
    const u = t.unit;
    const own = p.n[p.who]!;
    const name = t.names[p.who]!;
    const list = p.n.map((x, i) => `$${x}$ ${u}${t.names[i]!}`).join('、');
    const base = `${t.box}有 ${list}，${t.same}。`;
    if (level === 1) {
      const is = p.ask === 'is';
      const good = is ? own : total - own;
      const ans = q(good, total);
      return {
        kind: 'number',
        stem: `${base}隨意拿出一${u}，${is ? '拿到' : '拿到的**不是**'}${name}的機率是多少？`,
        answer: qText(ans),
        traps: numberTraps(ans, [
          { v: q(good, total - good), note: '分母用成「其他的」個數了。分母是全部的個數。', mistake: 'concept' },
          { v: q(total - good, total), note: is ? '這是拿到別種的機率。' : `這是拿到${name}的機率，題目問的是「不是」。`, mistake: 'misread' },
          { v: q(1, 3), note: `看到有三種就寫三分之一。三種的個數不一樣多，機會就不相等。`, mistake: 'concept' },
          { v: q(good), note: '這是個數。機率要再除以全部的個數。', mistake: 'careless' },
        ]),
        hints: ['先數全部有幾個，再數符合的有幾個。', '每一個被拿到的機會相同時，機率是「符合的個數」除以「全部的個數」。', `全部有 $${total}$ ${u}。${is ? '' : `「不是${name}」的，是把其他兩種加起來。`}`],
        steps: [
          { do: '數全部的個數', show: val(p.n.join('+'), String(total)), why: '每一個被拿到的機會都相同。' },
          { do: `符合的有 $${good}$ ${u}，機率是 $${good}$ 除以 $${total}$`, show: is ? ratioClaim(good, total) : val(`(${total}-${own})/${total}`, qText(ans)), why: '符合的個數除以全部的個數，再約分。', skill: FRAC },
        ],
        seconds: 30,
      };
    }
    const all = comb(total, p.k);
    const other = total - own;
    const names = t.names.slice(0, 2);
    if (level === 2) {
      const same = p.ask === 'same';
      const good = same ? comb(own, 2) : p.n[0]! * p.n[1]!;
      const ans = q(good, all);
      return {
        kind: 'number',
        stem: `${base}隨意一次拿出 $2$ ${u}，${same ? `兩${u}都是${name}` : `剛好一${u}是${names[0]}、一${u}是${names[1]}`}的機率是多少？`,
        answer: qText(ans),
        traps: numberTraps(ans, [
          { v: same ? q(own * own, total * total) : q(good, total * total), note: '第二次的個數沒有少 1。一次拿兩個，不會拿到同一個。', mistake: 'concept' },
          { v: same ? q(own, total) : q(good, total * (total - 1)), note: same ? '這只算了一個的機率。' : `分母有分先後，分子卻沒有分。先${names[0]}後${names[1]}、先${names[1]}後${names[0]}都要算。`, mistake: 'concept' },
          { v: same ? q(2, own) : q(1, 2), note: '不能只看「有幾種結果」。每種結果出現的機會不一樣多。', mistake: 'concept' },
          { v: q(good), note: '這是符合的拿法有幾種，還要除以全部的拿法。', mistake: 'careless' },
        ]),
        hints: [`一次拿 $2$ ${u}，不管先後。先數全部有幾種拿法。`, '符合的拿法除以全部的拿法。分子和分母要用同一種數法。', `全部是 $${total}$ 選 $2$，共 $${all}$ 種。${same ? `符合的是 $${own}$ 選 $2$。` : '符合的是兩種各選一個，用乘的。'}`],
        steps: [
          { do: '全部的拿法', show: val(combExpr(total, 2), String(all)), why: '一次拿出來，不管先後，所以除以 $2$。', skill: sid('f.math.perm-comb') },
          { do: '符合的拿法', show: val(same ? combExpr(own, 2) : `${p.n[0]!}*${p.n[1]!}`, String(good)), why: same ? `兩個都從 $${own}$ ${u}${name}裡選。` : '兩種各選一個，兩步都要做，用乘的。', skill: COUNT },
          { do: `相除，機率是 $${qText(ans).replace(/^(\d+)\/(\d+)$/, '\\dfrac{$1}{$2}')}$`, show: ratioClaim(good, all), why: '每一種拿法的機會都相同。', skill: FRAC },
        ],
        seconds: 70,
      };
    }
    const none = comb(other, p.k);
    const ans = q(all - none, all);
    return {
      kind: 'number',
      stem: `${base}隨意一次拿出 $${p.k}$ ${u}，**至少**有一${u}是${name}的機率是多少？`,
      answer: qText(ans),
      traps: numberTraps(ans, [
        { v: q(none, all), note: `這是完全沒有${name}的機率，還要用 $1$ 去減。`, mistake: 'careless' },
        { v: q(own * comb(other, p.k - 1), all), note: `這是**剛好**一${u}的機率。至少一${u}還包括更多的情形。`, mistake: 'misread' },
        { v: qMul(q(own, total), q(p.k)), note: `直接把一次的機率乘以 $${p.k}$ 了。這樣會重複算到「同時拿到好幾${u}」的情形。`, mistake: 'concept' },
        { v: q(own, total), note: '這是只拿一個時的機率。', mistake: 'misread' },
      ]),
      hints: [`「至少有一${u}」的相反是什麼？`, '相反的情形只有一種，比較好算。用 $1$ 減掉相反的機率。', `全部有 $${all}$ 種拿法；完全沒有${name}時，$${p.k}$ ${u}都從另外 $${other}$ ${u}裡拿。`],
      steps: [
        { do: '全部的拿法', show: val(combExpr(total, p.k), String(all)), why: '一次拿出來，不管先後。', skill: sid('f.math.perm-comb') },
        { do: `完全沒有${name}的拿法有 $${none}$ 種`, ...(none === 0 ? {} : { show: val(combExpr(other, p.k), String(none)) }), why: none === 0 ? `另一種只有 $${other}$ ${u}，不夠拿，所以一定會拿到${name}。` : `$${p.k}$ ${u}都從另外 $${other}$ ${u}裡選。` },
        { do: '用 $1$ 減掉相反的機率', show: val(`1-${none}/${all}`, qText(ans)), why: '所有情形的機率加起來是 $1$。', skill: FRAC },
      ],
      seconds: 90,
    };
  },
  judge(p, candidate, level) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const items = p.n.flatMap((n, i) => range(n).map(() => i));
    const m = items.length;
    let all = 0;
    let good = 0;
    // 有分先後地拿 k 個（分子分母一起分，比值不變）。
    const go = (taken: number[]): void => {
      if (taken.length === p.k) {
        all++;
        const mine = taken.filter((i) => items[i] === p.who).length;
        if (level === 1 ? (mine === 1) === (p.ask === 'is') : p.ask === 'same' ? mine === p.k : p.ask === 'mixed' ? mine === 1 : mine > 0) good++;
        return;
      }
      for (let i = 0; i < m; i++) if (!taken.includes(i)) go([...taken, i]);
    };
    go([]);
    return qEq(v, q(good, all));
  },
});

interface Expect {
  /** 每一種結果：獎金與個數（第 1、2 級）或機率（第 3 級）。 */
  prize: number[];
  weight: number[];
  fee: number;
  ctx: number;
}
const GAMES = ['摸彩箱', '轉盤', '戳戳樂', '抽獎箱'] as const;
const expected = defineGenerator<Expect>({
  skill: SKILL,
  family: 'expected-value',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const ctx = r.int(0, GAMES.length - 1);
    const total = r.pick([10, 20, 50, 100]);
    const a = r.int(1, Math.max(1, total / 10));
    const b = r.int(1, Math.floor(total / 3));
    const big = r.pick([100, 200, 300, 500, 1000]);
    const small = r.pick([10, 20, 30, 50]);
    if (level === 1) return { ctx, prize: [big, 0], weight: [b, total - b], fee: 0 };
    if (level === 2) return { ctx, prize: [big, small, 0], weight: [a, b, total - a - b], fee: 0 };
    const mean = qDiv(qAdd(q(a * big), q(b * small)), q(total));
    const fee = r.int(1, 12) * 5;
    return Number(mean.n) / Number(mean.d) > 100 || qEq(mean, q(fee)) ? null : { ctx, prize: [big, small, 0], weight: [a, b, total - a - b], fee };
  },
  fallback: (level) => ({ ctx: 0, prize: level === 1 ? [200, 0] : [200, 50, 0], weight: level === 1 ? [1, 9] : [1, 3, 6], fee: level === 3 ? 30 : 0 }),
  build(p, level) {
    const total = p.weight.reduce((a, b) => a + b, 0);
    const pay = p.prize.reduce((s, x, i) => s + x * p.weight[i]!, 0);
    const mean = q(pay, total);
    const paid = p.prize.slice(0, -1);
    const g = GAMES[p.ctx]!;
    const lines = paid.map((x, i) => `$${p.weight[i]!}$ 張可以得到 $${x}$ 元`).join('、');
    const base = `${g === '轉盤' ? `轉盤平均分成 $${total}$ 格，${lines.replace(/張/g, '格')}` : `${g}裡共有 $${total}$ 張籤，${lines}`}，其餘沒有獎金。${g === '轉盤' ? '每一格被轉到的機會相同。' : '每一張被抽到的機會相同。'}`;
    const terms = paid.map((x, i) => `${x}*${p.weight[i]!}/${total}`).join('+');
    const ans = level === 3 ? qSub(mean, q(p.fee)) : mean;
    const steps: Step[] = [
      ...(level === 1
        ? [{ do: '得到獎金的機率', show: ratioClaim(p.weight[0]!, total), why: '有獎的個數除以全部的個數。', skill: FRAC }]
        : [{ do: '先求「所有獎金加起來」是多少', show: val(paid.map((x, i) => `${x}*${p.weight[i]!}`).join('+'), String(pay)), why: '把每一種獎金乘上它的個數，再加起來。' }]),
      { do: `每玩一次平均得到 $${dec(mean)}$ 元`, show: val(level === 1 ? `${p.prize[0]!}*${p.weight[0]!}/${total}` : terms, dec(mean)), why: '期望值是「金額乘以機率」再全部加起來；沒有獎金的那一項是 0。' },
    ];
    if (level === 3) steps.push({ do: `扣掉付出的 $${p.fee}$ 元，平均${ans.n < 0n ? '賠' : '賺'}，期望值是 $${dec(ans)}$ 元`, show: val(`${dec(mean)}-${p.fee}`, dec(ans)), why: '每次都要先付同樣的錢，直接從平均獎金裡扣掉。負的代表平均會賠錢。' });
    return {
      kind: 'number',
      stem: `${base}${level === 3 ? `每玩一次要付 $${p.fee}$ 元。玩一次淨賺金額（獎金減去付的錢）的期望值是多少元？（平均賠錢就寫負數）` : '玩一次所得獎金的期望值是多少元？'}`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: level === 3 ? mean : null, note: '這是平均獎金，還沒有扣掉付出去的錢。', mistake: 'misread' },
        { v: level === 3 ? qSub(q(p.fee), mean) : null, note: '減的方向反了。淨賺是獎金減去付的錢。', mistake: 'careless' },
        { v: q(p.prize.reduce((a, b) => a + b, 0), p.prize.length), note: '把獎金直接平均了。每一種的個數不一樣，要乘上各自的機率。', mistake: 'concept' },
        { v: q(pay), note: '這是全部獎金的總和，還要除以全部的個數。', mistake: 'careless' },
        { v: level === 2 ? q(pay, p.weight[0]! + p.weight[1]!) : null, note: '只除以有獎的個數了。沒有獎的也是可能的結果，要算在全部裡面。', mistake: 'concept' },
      ]),
      hints: ['期望值是「玩很多次，平均一次得到多少」。', '把每一種金額乘上它的機率，再加起來。', level === 1 ? `拿到 $${p.prize[0]!}$ 元的機率是 $\\dfrac{${p.weight[0]!}}{${total}}$，其餘是 0 元。` : `獎金總和是 $${pay}$ 元，全部有 $${total}$ 種結果。${level === 3 ? '最後別忘了付出去的錢。' : ''}`],
      steps,
      seconds: level === 1 ? 40 : level === 2 ? 60 : 80,
    };
  },
  // 假裝把每一種結果各玩一次，總收入要等於候選期望值乘以次數。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    let sum = 0;
    let times = 0;
    p.prize.forEach((x, i) => range(p.weight[i]!).forEach(() => ((sum += x - p.fee), times++)));
    return qEq(qMul(v, q(times)), toQ(String(sum)));
  },
});

export const PROBABILITY: readonly GeneratorSpec[] = [drawing, expected];
