/** f.civ.supply-demand 直線的供給與需求。數字都是假設的。judge 逐一試價格或反推。 */
import type { GeneratorSpec } from '../../generator';
import { q, qAdd, qEq, qMul, qNum, qSub, type Q } from '../../rational';
import { sid } from '../util';
import { calc, level, numFamily, say } from './kit';

const SKILL = sid('f.civ.supply-demand');
const FG = sid('f.math.function-graph');
const LIN = sid('f.math.linear-eq');
const U = '\\text{個}';
const Y = '\\text{元}';

/** 需求 Q=a−bP，供給 Q=c+dP；k 是移動量，t 是給定價格。 */
interface M { a: number; b: number; c: number; d: number; k: number; t: number }
const co = (n: number): string => (n === 1 ? '' : `${n}`);
const D = (p: M): string => `Q=${p.a}-${co(p.b)}P`;
const S = (p: M): string => `Q=${p.c === 0 ? '' : `${p.c}+`}${co(p.d)}P`;
const both = (p: M): string => `需求是 $${D(p)}$，供給是 $${S(p)}$（$P$ 是價格，單位元；$Q$ 是數量，單位個）`;
const dq = (p: M, x: number | Q): Q => qSub(q(p.a), qMul(q(p.b), typeof x === 'number' ? q(x) : x));
const sq = (p: M, x: number | Q): Q => qAdd(q(p.c), qMul(q(p.d), typeof x === 'number' ? q(x) : x));
type R = { int(a: number, b: number): number; pick<T>(x: readonly T[]): T };
/** 先決定均衡價格 e 和兩條斜率，再回推截距，讓均衡是整數。 */
const market = (r: R): M & { e: number } => {
  const e = r.int(5, 40);
  const b = r.int(1, 6);
  const d = r.int(1, 6);
  const c = r.int(0, 8) * 5;
  return { a: c + (b + d) * e, b, c, d, k: 0, t: 0, e };
};
const F: M = { a: 100, b: 2, c: 10, d: 1, k: 0, t: 0 };

const equilibrium = numFamily({
  skill: SKILL,
  family: 'equilibrium',
  version: 1,
  levels: [
    level<M>({
      draw: (r) => {
        const m = market(r);
        const t = m.e + r.int(-4, 4);
        return t < 1 || t === m.e || m.a - m.b * t <= 0 ? null : { ...m, t };
      },
      fallback: { ...F, t: 20 },
      ans: (p) => `${p.a}-${p.b}*${p.t}`,
      stem: (p) => `某商品的需求是 $${D(p)}$（$P$ 是價格，單位元；$Q$ 是數量，單位個）。價格是 $${p.t}$ 元時，大家想買幾個？`,
      hints: () => ['需求的式子告訴你：某個價格下，大家想買多少。', '把價格代入 $P$。', '先算乘法，再用前面的數字去減。'],
      steps: (p) => [calc('把價格代入需求的式子', `${p.a}-${p.b}*${p.t}`, '先乘後減。', U, FG)],
      traps: (p) => [[`${p.a}+${p.b}*${p.t}`, '需求的式子是減號：越貴，想買的越少。', 'misread'], [`(${p.a}-${p.b})*${p.t}`, '要先算乘法，再算減法。', 'calculation'], [`${p.b}*${p.t}`, '這是少買的數量，還要從前面的數字減掉。', 'misread']],
      check: (p, x) => {
        // 從價格 0 開始，每漲 1 元少買 b 個。
        let n = p.a;
        for (let i = 0; i < p.t; i++) n -= p.b;
        return qEq(x, q(n));
      },
      seconds: 30,
    }),
    level<M>({
      draw: market,
      fallback: F,
      ans: (p) => `(${p.a}-${p.c})/(${p.b}+${p.d})`,
      stem: (p) => `某商品的${both(p)}。均衡價格是幾元？`,
      hints: () => ['均衡的意思是：想買的數量，剛好等於想賣的數量。', '把兩個式子的右邊畫上等號。', '把有 $P$ 的移到一邊，數字移到另一邊。'],
      steps: (p) => [say(`想買的等於想賣的：$${D(p).slice(2)}=${S(p).slice(2)}$`, '沒有人買不到，也沒有東西賣不掉。', LIN), calc('兩邊的 $P$ 合起來有幾個', `${p.b}+${p.d}`, '把需求那邊的移過來，變成加。'), calc('數字相減，再除以幾個 $P$', `(${p.a}-${p.c})/${p.b + p.d}`, '得到均衡價格。', Y)],
      traps: (p) => [[`(${p.a}+${p.c})/(${p.b}+${p.d})`, '供給的數字移到另一邊要變號，用減的。', 'calculation'], [`${p.a}-${p.b}*(${p.a}-${p.c})/(${p.b}+${p.d})`, '這是均衡數量，題目問的是價格。', 'misread']],
      check: (p, x) => qEq(dq(p, x), sq(p, x)),
      seconds: 65,
    }),
    level<M>({
      draw: (r) => {
        const m = market(r);
        const step = r.int(1, 6) * r.pick([1, -1]);
        const k = step * (m.b + m.d);
        const e2 = m.e + step;
        return e2 < 2 || m.a + k - m.b * e2 <= 0 ? null : { ...m, k };
      },
      fallback: { ...F, k: 15 },
      ans: (p) => `(${p.a}+(${p.k})-${p.c})/(${p.b}+${p.d})`,
      stem: (p) => `某商品的${both(p)}。後來因為${p.k > 0 ? '天氣變熱' : '有了更便宜的替代品'}，在**每一個價格**下，大家想買的數量都${p.k > 0 ? '增加' : '減少'} $${Math.abs(p.k)}$ 個。新的均衡價格是幾元？`,
      hints: () => ['變的是需求還是供給？只改那一個式子。', '每個價格的想買數量都變一樣多，所以只改需求式子前面的數字。', '再令新的需求等於原來的供給。'],
      steps: (p) => [calc('新的需求，前面的數字', `${p.a}+(${p.k})`, `需求線往${p.k > 0 ? '右' : '左'}移，斜的程度不變。`, undefined, FG), say(`令 $${p.a + p.k}-${co(p.b)}P=${S(p).slice(2)}$`, '供給沒有改變。', LIN), calc('解出 $P$', `(${p.a + p.k}-${p.c})/(${p.b}+${p.d})`, `需求${p.k > 0 ? '增加，價格上升' : '減少，價格下降'}，方向合理。`, Y)],
      traps: (p) => [[`(${p.a}-${p.c})/(${p.b}+${p.d})`, '這是原來的均衡價格。', 'misread'], [`(${p.a}-(${p.k})-${p.c})/(${p.b}+${p.d})`, '移動的方向反了，再看一次是增加還是減少。', 'misread'], [`(${p.a}-${p.c})/(${p.b}+${p.d})+(${p.k})`, '數量變多少，不等於價格變多少。', 'concept']],
      check: (p, x) => qEq(qAdd(dq(p, x), q(p.k)), sq(p, x)),
      seconds: 95,
    }),
  ],
});

const control = numFamily({
  skill: SKILL,
  family: 'price-control',
  version: 1,
  levels: [
    level<M>({
      draw: (r) => {
        const m = market(r);
        const t = m.e + r.pick([-1, 1]) * r.int(1, 4);
        return t < 1 || m.a - m.b * t <= 0 ? null : { ...m, t };
      },
      fallback: { ...F, t: 20 },
      ans: (p) => `${Math.abs(qNum(dq(p, p.t)) - qNum(sq(p, p.t)))}`,
      stem: (p) => `某商品的${both(p)}。價格是 $${p.t}$ 元時，${qNum(dq(p, p.t)) > qNum(sq(p, p.t)) ? '會有人買不到。短缺' : '東西會賣不完。過剩'}幾個？`,
      hints: () => ['同一個價格，分別代入兩個式子。', '一個是想買的數量，一個是想賣的數量。', '大的減小的，就是差距。'],
      steps: (p) => {
        const m = qNum(dq(p, p.t));
        const n = qNum(sq(p, p.t));
        return [calc('想買的數量', `${p.a}-${p.b}*${p.t}`, '代入需求。', U, FG), calc('想賣的數量', `${p.c}+${p.d}*${p.t}`, '代入供給。', U, FG), calc('大的減小的', `${Math.max(m, n)}-${Math.min(m, n)}`, m > n ? '想買的比較多，所以短缺。' : '想賣的比較多，所以過剩。', U)];
      },
      traps: (p) => [[`${p.a}-${p.b}*${p.t}`, '這是想買的數量，還要和想賣的比較。', 'misread'], [`${p.c}+${p.d}*${p.t}`, '這是想賣的數量，還要和想買的比較。', 'misread'], [`${p.a}-${p.b}*${p.t}+${p.c}+${p.d}*${p.t}`, '問的是差距，要相減，不是相加。', 'concept']],
      check: (p, x) => {
        const gap = qSub(dq(p, p.t), sq(p, p.t));
        return qEq(x, gap) || qEq(qAdd(x, gap), q(0));
      },
      seconds: 60,
    }),
    level<M>({
      draw: (r) => {
        const m = market(r);
        const t = m.e + r.pick([-1, 1]) * r.int(1, 5);
        return t < 1 || m.a - m.b * t <= 0 ? null : { ...m, t, k: t < m.e ? -1 : 1 };
      },
      fallback: { ...F, t: 20, k: -1 },
      ans: (p) => `${Math.min(qNum(dq(p, p.t)), qNum(sq(p, p.t)))}`,
      stem: (p) => `某商品的${both(p)}。政府規定價格不可以${p.k < 0 ? '高於' : '低於'} $${p.t}$ 元，大家都遵守，政府也不收購。實際成交幾個？`,
      hints: (p) => ['先算均衡價格，看這個規定會不會改變市場。', `規定的價格比均衡${p.k < 0 ? '低' : '高'}，所以交易會停在規定的價格。`, '買賣要雙方都願意，數量比較少的那一方決定成交量。'],
      steps: (p) => [calc('原來的均衡價格', `(${p.a}-${p.c})/(${p.b}+${p.d})`, `規定的價格${p.k < 0 ? '比它低' : '比它高'}，所以規定有作用。`, Y, LIN), calc('規定價格下想買的數量', `${p.a}-${p.b}*${p.t}`, '代入需求。', U), calc('規定價格下想賣的數量', `${p.c}+${p.d}*${p.t}`, '代入供給。', U), say(`比較少的是 $${Math.min(qNum(dq(p, p.t)), qNum(sq(p, p.t)))}$ 個`, p.k < 0 ? '賣的人只拿出這麼多，其他人買不到。' : '買的人只要這麼多，剩下的賣不掉。')],
      traps: (p) => [[`${Math.max(qNum(dq(p, p.t)), qNum(sq(p, p.t)))}`, '這是比較多的那一方。另一方不願意，就不會成交。', 'logic'], [`${p.a}-${p.b}*(${p.a}-${p.c})/(${p.b}+${p.d})`, '這是沒有管制時的成交量。', 'misread']],
      check: (p, x) => {
        // 一個一個配對：買方和賣方都還願意時才成交。
        let n = 0;
        const [m, k] = [qNum(dq(p, p.t)), qNum(sq(p, p.t))];
        while (n < m && n < k) n++;
        return qEq(x, q(n));
      },
      seconds: 95,
    }),
    level<M>({
      draw: (r) => {
        const m = market(r);
        const t = m.e + r.int(1, 6);
        return m.a - m.b * t <= 0 ? null : { ...m, t };
      },
      fallback: { ...F, t: 36 },
      ans: (p) => `${p.t}*((${p.c}+${p.d}*${p.t})-(${p.a}-${p.b}*${p.t}))`,
      stem: (p) => `某農產品的${both(p)}。政府保證價格是 $${p.t}$ 元，並且用這個價格買下所有賣不掉的部分。政府要花幾元？`,
      hints: () => ['先算這個價格下，會剩下幾個。', '想賣的減掉想買的，就是剩下的。', '剩下的數量，乘上保證的價格。'],
      steps: (p) => {
        const m = qNum(dq(p, p.t));
        const n = qNum(sq(p, p.t));
        return [calc('想賣的數量', `${p.c}+${p.d}*${p.t}`, '代入供給。', U, FG), calc('想買的數量', `${p.a}-${p.b}*${p.t}`, '代入需求。', U, FG), calc('賣不掉的數量', `${n}-${m}`, '價格比均衡高，所以有剩。', U), calc('乘上保證的價格', `${n - m}*${p.t}`, '政府買下全部剩下的。', Y)];
      },
      traps: (p) => [[`(${p.c}+${p.d}*${p.t})-(${p.a}-${p.b}*${p.t})`, '這是剩下的數量，還要乘上價格。', 'misread'], [`${p.t}*(${p.c}+${p.d}*${p.t})`, '一部分已經有人買走，政府只買剩下的。', 'misread']],
      check: (p, x) => {
        // 農民全部的收入，減掉民眾付的，就是政府付的。
        const farmer = qMul(q(p.t), sq(p, p.t));
        const people = qMul(q(p.t), dq(p, p.t));
        return qEq(qAdd(x, people), farmer);
      },
      seconds: 100,
    }),
  ],
});
export const SUPPLY_DEMAND: readonly GeneratorSpec[] = [equilibrium, control];
