/**
 * f.bio.division 有絲分裂與減數分裂。
 * build 用倍數算；judge 用一個小模型真的把染色體複製、分開，再數有幾條。
 */
import type { GeneratorSpec, Rand } from '../../generator';
import { q, qEq, qMul, type Q } from '../../rational';
import type { Step } from '../../types';
import { sid } from '../util';
import { calc, level, numFamily, say } from './kit';

const SKILL = sid('f.bio.division');
const EXP = sid('f.math.exponents');
const ORGS = ['某種昆蟲', '某種魚', '某種蛙', '某種蕨類', '某種草本植物', '某種鳥', '某種蝸牛', '某種果樹'] as const;

/** 細胞＝一串染色體；每條記來源（父或母）與染色分體數。 */
type Cell = Array<{ from: 'p' | 'm'; sister: number }>;
const body = (n: number): Cell => (['p', 'm'] as const).flatMap((from) => Array.from({ length: n }, () => ({ from, sister: 1 })));
const copy = (c: Cell): Cell => c.map((x) => ({ ...x, sister: 2 }));
const split = (c: Cell): Cell => c.flatMap((x) => [{ ...x, sister: 1 }, { ...x, sister: 1 }]);
const halfSet = (c: Cell): Cell => c.filter((x) => x.from === 'p');
/** 各階段的細胞；n 是配子的染色體數。 */
const STAGES = {
  body: (n: number) => body(n),
  mitosisMeta: (n: number) => copy(body(n)),
  mitosisAna: (n: number) => split(copy(body(n))),
  meiosis1Meta: (n: number) => copy(body(n)),
  afterMeiosis1: (n: number) => halfSet(copy(body(n))),
  meiosis2Ana: (n: number) => split(halfSet(copy(body(n)))),
  gamete: (n: number) => halfSet(body(n)),
} as const;
type Stage = keyof typeof STAGES;
type What = 'chromosome' | 'chromatid';
const count = (n: number, s: Stage, w: What): number => {
  const c = STAGES[s](n);
  return w === 'chromosome' ? c.length : c.reduce((a, x) => a + (x.sister === 2 ? 2 : 0), 0);
};

/** 一種問法：已知什麼階段的條數、問什麼；倍數是「問的 ÷ 已知的」。 */
interface Ask {
  given: Stage;
  givenText: string;
  ask: Stage;
  what: What;
  askText: string;
  steps: (k: number) => Step[];
  /** 答案的算式。 */
  expr: (k: number) => string;
  traps: (k: number) => Array<readonly [string, string, 'concept' | 'misread']>;
  look: string;
  rule: string;
  near: (k: number) => string;
}
const N1 = '染色體只在有著絲點分開時才會變成兩倍；複製完但還沒分開時，仍然算一條。';
const ASKS: Record<1 | 2 | 3, Ask[]> = {
  1: [
    { given: 'body', givenText: '體細胞有 $K$ 條染色體', ask: 'gamete', what: 'chromosome', askText: '它的精子或卵有幾條染色體？', expr: (k) => `${k}/2`, look: '先分清楚題目給的是體細胞還是配子。', rule: '配子由減數分裂產生，每一對同源染色體只拿一條。', near: (k) => `$${k}$ 條剛好配成一對一對，想想每一對只留下一條會剩多少。`, steps: (k) => [calc('配子只拿到每一對裡的一條，條數減半', `${k}/2`, '減數分裂使染色體數變成一半，受精後才會恢復。')], traps: (k) => [[`${k}`, '這是體細胞的條數。配子要減半，不然每一代都會加倍。', 'concept'], [`${k}*2`, '用乘的了。減數分裂使條數減半。', 'concept']] },
    { given: 'gamete', givenText: '卵有 $K$ 條染色體', ask: 'body', what: 'chromosome', askText: '它的體細胞有幾條染色體？', expr: (k) => `${k}*2`, look: '題目給的是卵，問的是體細胞。', rule: '受精卵得到精子一套、卵一套，再用有絲分裂長成身體。', near: (k) => `卵提供 $${k}$ 條，精子也提供一樣多。`, steps: (k) => [calc('精子和卵各提供一套，兩套合起來', `${k}*2`, '體細胞由受精卵經有絲分裂而來，條數和受精卵相同。')], traps: (k) => [[`${k}`, '這是卵的條數，體細胞有兩套。', 'misread'], ...(k % 2 === 0 ? ([[`${k}/2`, '方向反了，體細胞比配子多。', 'concept']] as const) : [])] },
    { given: 'body', givenText: '體細胞有 $K$ 條染色體', ask: 'body', what: 'chromosome', askText: '皮膚細胞經過一次有絲分裂，每個子細胞有幾條染色體？', expr: (k) => `${k}*2/2`, look: '先看題目說的是哪一種分裂。', rule: '有絲分裂先複製一次，再平均分成兩個細胞。', near: () => '複製變兩倍，再分成兩份。', steps: (k) => [calc('複製一次、平分成兩個細胞，條數和原來一樣', `${k}*2/2`, '有絲分裂的目的就是做出和原來相同的細胞。')], traps: (k) => [[`${k}/2`, '這是減數分裂的結果，題目問的是有絲分裂。', 'misread'], [`${k}*2`, '只算了複製，還沒有平分到兩個子細胞。', 'concept']] },
  ],
  2: [
    { given: 'body', givenText: '體細胞有 $K$ 條染色體', ask: 'mitosisMeta', what: 'chromatid', askText: '有絲分裂中期的一個細胞裡，一共有幾條染色分體？', expr: (k) => `${k}*2`, look: '題目問的是染色分體，不是染色體。', rule: '複製後，每一條染色體帶著兩條染色分體，要到後期才分開。', near: (k) => `中期仍是 $${k}$ 條染色體，但每一條都是雙份。`, steps: (k) => [say(`中期還沒分開，染色體仍是 $${k}$ 條`, N1), calc('每一條帶兩條染色分體', `${k}*2`, '複製的結果是兩條一模一樣的染色分體。')], traps: (k) => [[`${k}`, '這是染色體數。題目問染色分體。', 'misread'], [`${k}*4`, '多乘了一次。複製只發生一次。', 'concept']] },
    { given: 'body', givenText: '體細胞有 $K$ 條染色體', ask: 'mitosisAna', what: 'chromosome', askText: '有絲分裂後期（染色分體已經分開、細胞還沒分成兩個），細胞裡有幾條染色體？', expr: (k) => `${k}*2`, look: '注意時間點：分體分開了，細胞還沒分開。', rule: '染色分體一分開，就各自算一條染色體。', near: (k) => `原本 $${k}$ 條，每一條分成兩條，還都在同一個細胞裡。`, steps: (k) => [say('後期時著絲點分開，每條染色分體各自算一條染色體', N1), calc('條數暫時變成兩倍', `${k}*2`, '細胞還沒分成兩個，所以全部都在裡面。')], traps: (k) => [[`${k}`, '這是分成兩個細胞以後的條數，後期還沒分完。', 'misread'], [`${k}/2`, '有絲分裂不會減半。', 'concept']] },
    { given: 'body', givenText: '體細胞有 $K$ 條染色體', ask: 'afterMeiosis1', what: 'chromatid', askText: '減數第一次分裂剛結束時，每個細胞有幾條染色分體？', expr: (k) => `${k}/2*2`, look: '先算染色體數，再算染色分體數。', rule: '第一次分裂分開的是同源染色體，兩條染色分體還黏在一起。', near: (k) => `染色體由 $${k}$ 條減半，但每一條仍是雙份。`, steps: (k) => [calc('同源染色體分開，每個細胞的染色體數減半', `${k}/2`, '第一次分裂時，成對的染色體各去一邊。'), calc('每一條仍有兩條染色分體', `${k}/2*2`, '染色分體要到第二次分裂才分開。')], traps: (k) => [[`${k}/2`, '這是染色體數。每一條還帶著兩條染色分體。', 'misread'], [`${k}*2`, '這是第一次分裂之前的染色分體數，忘了減半。', 'concept']] },
  ],
  3: [
    { given: 'gamete', givenText: '精子有 $K$ 條染色體', ask: 'meiosis1Meta', what: 'chromatid', askText: '減數第一次分裂中期的一個細胞裡，一共有幾條染色分體？', expr: (k) => `${k}*2*2`, look: '題目給精子，先換成體細胞；再看問的是染色體還是染色分體。', rule: '開始分裂前細胞有兩套，而且已經複製過。', near: (k) => `兩套是 $${k * 2}$ 條染色體，每一條都是雙份。`, steps: (k) => [calc('體細胞有兩套染色體', `${k}*2`, '精子只有一套。'), calc('複製後每一條帶兩條染色分體', `${k * 2}*2`, '第一次分裂中期，染色分體都還沒分開。')], traps: (k) => [[`${k}*2`, '這是染色體數，或是只乘了一次。還要算每條的兩條染色分體。', 'misread'], [`${k}`, '這是精子的條數。', 'misread']] },
    { given: 'gamete', givenText: '卵有 $K$ 條染色體', ask: 'meiosis2Ana', what: 'chromosome', askText: '減數第二次分裂後期（染色分體剛分開）的一個細胞裡，有幾條染色體？', expr: (k) => `${k}*2`, look: '先想第一次分裂結束時，每個細胞有幾條。', rule: '第一次分裂後條數已經減半；第二次分裂後期，染色分體分開，各算一條。', near: (k) => `第二次分裂一開始是 $${k}$ 條，每一條都是雙份，接著分開。`, steps: (k) => [say(`第一次分裂結束後，每個細胞有 $${k}$ 條染色體，和卵的條數相同`, '同源染色體已經分開，但染色分體還連著。'), calc('後期染色分體分開，條數暫時變兩倍', `${k}*2`, '細胞還沒分成兩個，全部都在裡面。')], traps: (k) => [[`${k}`, '這是分裂完成後每個配子的條數，後期還沒分完。', 'misread'], [`${k}*4`, '忘了第一次分裂已經減半。', 'concept']] },
    { given: 'mitosisMeta', givenText: '體細胞在有絲分裂後期有 $K$ 條染色體', ask: 'gamete', what: 'chromosome', askText: '它的配子有幾條染色體？', expr: (k) => `${k}/2/2`, look: '後期的條數不是平常體細胞的條數。', rule: '先把後期的暫時加倍還原，再想減數分裂。', near: (k) => `平常的體細胞是 $${k / 2}$ 條，配子還要再少一半。`, steps: (k) => [calc('後期的條數是平常的兩倍，先還原', `${k}/2`, '後期染色分體剛分開，條數暫時加倍。'), calc('配子只有一套', `${k / 2}/2`, '減數分裂使條數減半。')], traps: (k) => [[`${k}/2`, '這是平常體細胞的條數，配子還要再減半。', 'concept'], [`${k}`, '把後期的條數直接當成配子的了。', 'misread']] },
  ],
};
interface P {
  who: string;
  n: number;
  i: number;
}
/** 題目給的條數。 */
const givenOf = (a: Ask, n: number): number => (a.givenText.includes('後期') ? count(n, 'mitosisAna', 'chromosome') : count(n, a.given, 'chromosome'));
const chromosomes = numFamily({
  skill: SKILL,
  family: 'chromosomes',
  version: 1,
  levels: ([1, 2, 3] as const).map((l) =>
    level<P>({
      draw: (r: Rand) => ({ who: r.pick(ORGS), n: r.int(3, 30), i: r.int(0, ASKS[l].length - 1) }),
      fallback: { who: ORGS[0], n: 8, i: 0 },
      ans: (p) => ASKS[l][p.i]!.expr(givenOf(ASKS[l][p.i]!, p.n)),
      stem: (p) => {
        const a = ASKS[l][p.i]!;
        return `${p.who}的${a.givenText.replace('K', String(givenOf(a, p.n)))}。${a.askText}`;
      },
      hints: (p) => {
        const a = ASKS[l][p.i]!;
        return [a.look, a.rule, a.near(givenOf(a, p.n))];
      },
      steps: (p) => ASKS[l][p.i]!.steps(givenOf(ASKS[l][p.i]!, p.n)),
      traps: (p) => ASKS[l][p.i]!.traps(givenOf(ASKS[l][p.i]!, p.n)),
      check: (p, x) => qEq(x, q(count(p.n, ASKS[l][p.i]!.ask, ASKS[l][p.i]!.what))),
      seconds: l === 1 ? 25 : l === 2 ? 45 : 60,
    }),
  ),
});

/** DNA 量：每個階段相對於配子的倍數，用「有幾條雙螺旋」數出來。 */
const dna = (s: Stage): number => STAGES[s](1).reduce((a, x) => a + x.sister, 0);
interface D {
  who: string;
  given: Stage;
  givenText: string;
  ask: Stage;
  askText: string;
  a: number;
}
const DNA_CASES: Record<1 | 2 | 3, Array<Omit<D, 'who' | 'a'> & { expr: (a: number) => string; steps: (a: number) => Step[]; traps: (a: number) => Array<readonly [string, string, 'concept' | 'misread']>; hints: [string, string, (a: number) => string] }>> = {
  1: [
    { given: 'body', givenText: '體細胞在複製前的 DNA 量是', ask: 'mitosisMeta', askText: '複製完成、還沒分裂時，一個細胞的 DNA 量是多少？', expr: (a) => `${a}*2`, steps: (a) => [calc('複製一次，DNA 變成兩倍', `${a}*2`, '每一條都多做了一份一樣的。')], traps: (a) => [[`${a}`, '這是複製前的量。', 'misread'], [`${a}/2`, '複製會變多，不會變少。', 'concept']], hints: ['題目問的時間點是複製之後。', '複製是把全部的 DNA 再做一份。', (a) => `原本 $${a}$，再多一份一樣的。`] },
    { given: 'body', givenText: '體細胞在複製前的 DNA 量是', ask: 'gamete', askText: '減數分裂完成後，一個配子的 DNA 量是多少？', expr: (a) => `${a}/2`, steps: (a) => [calc('配子只有一套，是體細胞複製前的一半', `${a}/2`, '複製一次、分裂兩次，變成四份。')], traps: (a) => [[`${a}`, '這是體細胞的量，配子只有一套。', 'concept'], [`${a}/4`, '忘了分裂前先複製過一次。', 'concept']], hints: ['配子有幾套染色體？', '先複製成兩倍，再連續分裂兩次。', (a) => `$${a}$ 複製後是 $${tidy(a * 2)}$，平分到四個細胞。`] },
  ],
  2: [
    { given: 'mitosisMeta', givenText: '生殖母細胞複製完成後的 DNA 量是', ask: 'gamete', askText: '減數分裂完成後，每個配子的 DNA 量是多少？', expr: (a) => `${a}/2/2`, steps: (a) => [calc('第一次分裂，平分到兩個細胞', `${a}/2`, '同源染色體分開。'), calc('第二次分裂，再平分一次', `${tidy(a / 2)}/2`, '染色分體分開；中間沒有再複製。')], traps: (a) => [[`${a}/2`, '只分了一次。減數分裂要分兩次。', 'concept'], [`${a}`, '沒有分裂到兩次，還是原來的量。', 'misread']], hints: ['題目給的是複製「之後」的量。', '接下來分裂兩次，中間不再複製。', (a) => `第一次分裂後是 $${tidy(a / 2)}$，再分一次。`] },
    { given: 'mitosisMeta', givenText: '細胞複製完成後的 DNA 量是', ask: 'body', askText: '有絲分裂完成後，每個子細胞的 DNA 量是多少？', expr: (a) => `${a}/2`, steps: (a) => [say('有絲分裂只分裂一次', '題目給的已經是複製後的量，不必再乘。'), calc('平分到兩個子細胞', `${a}/2`, '每個子細胞拿到完全相同的一份。')], traps: (a) => [[`${a}/4`, '分了兩次，那是減數分裂。', 'concept'], [`${a}`, '忘了平分到兩個細胞。', 'concept']], hints: ['題目給的是複製前還是複製後？', '有絲分裂分裂幾次？', () => '把這個量平分成兩份。'] },
  ],
  3: [
    { given: 'gamete', givenText: '一個精子的 DNA 量是', ask: 'mitosisMeta', askText: '皮膚細胞在有絲分裂中期時，一個細胞的 DNA 量是多少？', expr: (a) => `${a}*2*2`, steps: (a) => [calc('體細胞有兩套，複製前是精子的兩倍', `${a}*2`, '精子和卵各提供一套。'), calc('中期已經複製過', `${tidy(a * 2)}*2`, '染色分體還在同一個細胞裡。')], traps: (a) => [[`${a}*2`, '這是複製前的體細胞。中期已經複製過了。', 'misread'], [`${a}`, '這是精子的量。', 'misread']], hints: ['分兩步：先由精子推到體細胞，再看時間點。', '體細胞有幾套？中期時複製過了嗎？', (a) => `體細胞複製前是 $${tidy(a * 2)}$。`] },
    { given: 'gamete', givenText: '一個卵的 DNA 量是', ask: 'afterMeiosis1', askText: '減數第一次分裂剛結束時，每個細胞的 DNA 量是多少？', expr: (a) => `${a}*2*2/2`, steps: (a) => [calc('分裂前兩套都複製過', `${a}*2*2`, '卵是一套，體細胞兩套，複製再乘 2。'), calc('第一次分裂平分成兩份', `${tidy(a * 4)}/2`, '第二次分裂還沒開始。')], traps: (a) => [[`${a}`, '這是第二次分裂也完成之後的量。', 'misread'], [`${a}*4`, '這是第一次分裂之前的量。', 'misread']], hints: ['從卵往回推，還差一次分裂。', '第二次分裂把 DNA 平分成兩份。', () => '還沒做第二次分裂時，會是卵的幾倍？'] },
  ],
};
const amounts = numFamily({
  skill: SKILL,
  family: 'dna-amount',
  version: 1,
  levels: ([1, 2, 3] as const).map((l) =>
    level<{ who: string; a: number; i: number }>({
      draw: (r) => ({ who: r.pick(ORGS), a: l === 2 ? r.int(2, 40) * 0.4 : r.int(6, 90) / 10, i: r.int(0, DNA_CASES[l].length - 1) }),
      fallback: { who: ORGS[0], a: 8, i: 0 },
      ans: (p) => DNA_CASES[l][p.i]!.expr(tidy(p.a)),
      stem: (p) => `${p.who}的${DNA_CASES[l][p.i]!.givenText} $${tidy(p.a)}$（相對值）。${DNA_CASES[l][p.i]!.askText}`,
      hints: (p) => {
        const h = DNA_CASES[l][p.i]!.hints;
        return [h[0], h[1], h[2](tidy(p.a))];
      },
      steps: (p) => DNA_CASES[l][p.i]!.steps(tidy(p.a)),
      traps: (p) => DNA_CASES[l][p.i]!.traps(tidy(p.a)),
      // 兩個階段各有幾份 DNA：問的 ÷ 問的份數 ＝ 已知的 ÷ 已知的份數。
      check: (p, x) => {
        const c = DNA_CASES[l][p.i]!;
        return qEq(qMul(x, q(dna(c.given))), qMul(q(Math.round(tidy(p.a) * 10), 10), q(dna(c.ask))));
      },
      seconds: l === 1 ? 25 : l === 2 ? 40 : 55,
    }),
  ),
});
/** 一位小數，避免浮點尾巴。 */
function tidy(a: number): number {
  return Math.round(a * 10) / 10;
}

/** 窮舉每一對各選一條，數有幾種。 */
const choose = (n: number): Q => {
  let set = [''];
  for (let i = 0; i < n; i++) set = set.flatMap((s) => [`${s}父`, `${s}母`]);
  return q(new Set(set).size);
};
const combos = numFamily({
  skill: SKILL,
  family: 'gamete-kinds',
  version: 1,
  levels: [
    level<{ who: string; n: number }>({
      draw: (r) => ({ who: r.pick(ORGS), n: r.int(3, 7) }),
      fallback: { who: ORGS[0], n: 3 },
      ans: (p) => `2^${p.n}`,
      stem: (p) => `${p.who}有 $${p.n}$ 對同源染色體。只考慮每一對隨機分開，不考慮互換，一個個體最多能產生幾種染色體組合的配子？`,
      hints: (p) => ['一對一對來想。', '每一對，配子只會拿到兩條中的一條。', `$${p.n}$ 對各有兩種選擇，選擇的數目要相乘。`],
      steps: (p) => [say('每一對有 $2$ 種選擇：拿父方來的，或拿母方來的', '同源染色體在第一次分裂時分到兩邊。'), calc('每一對的選擇互不影響，全部相乘', `2^${p.n}`, '獨立的選擇，總數用乘的。', undefined, EXP)],
      traps: (p) => [[`2*${p.n}`, '用加的了。每一對的選擇要相乘。', 'concept'], [`${p.n}^2`, '底數和次方寫反了。', 'calculation']],
      check: (p, x) => qEq(x, choose(p.n)),
      seconds: 35,
    }),
    level<{ who: string; n: number }>({
      draw: (r) => ({ who: r.pick(ORGS), n: r.int(3, 10) }),
      fallback: { who: ORGS[0], n: 4 },
      ans: (p) => `2^${p.n}`,
      stem: (p) => `${p.who}的體細胞有 $${2 * p.n}$ 條染色體（兩套）。只考慮同源染色體隨機分開，不考慮互換，一個個體最多能產生幾種染色體組合的配子？`,
      hints: (p) => ['先把條數換成「幾對」。', '每一對有兩種選擇。', `$${2 * p.n}$ 條是 $${p.n}$ 對。`],
      steps: (p) => [calc('先算有幾對', `${2 * p.n}/2`, '兩條同源染色體配成一對。'), calc('每對兩種選擇，全部相乘', `2^${p.n}`, '各對的分配互不影響。', undefined, EXP)],
      traps: (p) => [[`2^${2 * p.n}`, '用了條數，沒有先換成幾對。', 'misread'], [`2*${p.n}`, '用加的了，選擇要相乘。', 'concept']],
      check: (p, x) => qEq(x, choose(p.n)),
      seconds: 45,
    }),
    level<{ who: string; n: number }>({
      draw: (r) => ({ who: r.pick(ORGS), n: r.int(3, 7) }),
      fallback: { who: ORGS[0], n: 3 },
      ans: (p) => `2^${p.n}*2^${p.n}`,
      stem: (p) => `${p.who}的體細胞有 $${2 * p.n}$ 條染色體（兩套）。不考慮互換，由一對親代產生的受精卵，最多有幾種「精子的組合配上卵的組合」？`,
      hints: (p) => ['先算一個親代能產生幾種配子。', '再想精子和卵怎麼搭配。', `每個親代各有 $2^{${p.n}}$ 種配子，搭配的數目要相乘。`],
      steps: (p) => [calc('每個親代的配子種類', `2^${p.n}`, `$${2 * p.n}$ 條是 $${p.n}$ 對，每對兩種選擇。`, undefined, EXP), calc('精子的種類乘卵的種類', `${2 ** p.n}*${2 ** p.n}`, '任何一種精子都可能遇到任何一種卵。')],
      traps: (p) => [[`2^${p.n}`, '只算了一個親代的配子。', 'misread'], [`2^${p.n}+2^${p.n}`, '精子和卵的搭配要相乘，不是相加。', 'concept']],
      check: (p, x) => qEq(x, qMul(choose(p.n), choose(p.n))),
      seconds: 60,
    }),
  ],
});

export const DIVISION: readonly GeneratorSpec[] = [chromosomes, amounts, combos];
