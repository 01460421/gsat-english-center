/** f.civ.voting 得票率、不分區席次（5% 門檻、最大餘數）與公民投票門檻。數字都是假設的。judge 用數人頭或反推。 */
import type { GeneratorSpec } from '../../generator';
import { q, qDiv, qEq, qMul, qNum, qSub } from '../../rational';
import { sid } from '../util';
import { calc, level, num, numFamily, say, val } from './kit';

const SKILL = sid('f.civ.voting');
const RATIO = sid('f.math.ratio');
const VOTE = '\\text{票}';
const SEATS = 34;

interface V { e: number; t: number; bad: number; a: number }
const share = numFamily({
  skill: SKILL,
  family: 'vote-share',
  version: 1,
  levels: [
    level<V>({
      draw: (r) => {
        const e = r.int(20, 400) * 100;
        return { e, t: (e * r.int(8, 18)) / 20, bad: 0, a: 0 };
      },
      fallback: { e: 20000, t: 14000, bad: 0, a: 0 },
      ans: (p) => `${p.t}/${p.e}*100`,
      stem: (p) => `某選區有 $${p.e}$ 位選舉人，其中 $${p.t}$ 人去投票。投票率是百分之幾？`,
      hints: () => ['投票率比較的是：去投票的人、有資格投票的人。', '有資格投票的全部人數放在下面。', '相除之後，乘 100 換成百分比。'],
      steps: (p) => [calc('投票的人除以選舉人總數', `${p.t}/${p.e}*100`, '看全部有資格的人裡面，多少人去投。', '\\%', RATIO)],
      traps: (p) => [[`(${p.e}-${p.t})/${p.e}*100`, '這是沒有去投票的比例。', 'misread'], [`${p.t}/${p.e}*10`, '換成百分比要乘 100。', 'calculation']],
      check: (p, x) => qEq(qDiv(qMul(x, q(p.e)), q(100)), q(p.t)),
      seconds: 30,
    }),
    level<V>({
      draw: (r) => {
        const valid = r.int(10, 200) * 100;
        const bad = r.int(1, 9) * 20;
        return { e: 0, t: valid + bad, bad, a: (valid * r.int(20, 65)) / 100 };
      },
      fallback: { e: 0, t: 10100, bad: 100, a: 4500 },
      ans: (p) => `${p.a}/(${p.t}-${p.bad})*100`,
      stem: (p) => `某次選舉一共投出 $${p.t}$ 張票，其中 $${p.bad}$ 張是無效票。甲候選人得到 $${p.a}$ 票。甲的得票率（占有效票的比例）是百分之幾？`,
      hints: () => ['題目說「占有效票」，下面放的不是全部的票。', '先扣掉無效票。', '甲的票除以有效票，再乘 100。'],
      steps: (p) => [calc('先求有效票', `${p.t}-${p.bad}`, '無效票不算給任何人。', VOTE), calc('甲的票除以有效票', `${p.a}/${p.t - p.bad}*100`, '換成百分比。', '\\%', RATIO)],
      traps: (p) => [[`${p.a}/${p.t}*100`, '下面用了全部的票，要先扣掉無效票。', 'misread'], [`${p.a}/(${p.t}+${p.bad})*100`, '無效票已經算在總數裡，要減掉，不是加上。', 'misread']],
      check: (p, x) => {
        // 有效票的 x% 是甲，其餘是別人；加回無效票要等於全部。
        const valid = q(p.t - p.bad);
        const other = qDiv(qMul(qSub(q(100), x), valid), q(100));
        return qNum(other) + p.a + p.bad === p.t;
      },
      seconds: 50,
    }),
    level<V>({
      draw: (r) => {
        const e = r.int(4, 60) * 10000;
        const t = r.pick([40, 50, 60, 70, 75, 80]);
        return { e, t, bad: 0, a: r.pick([30, 35, 40, 45, 48, 52, 55]) };
      },
      fallback: { e: 100000, t: 60, bad: 0, a: 45 },
      ans: (p) => `${p.t}*${p.a}/100`,
      stem: (p) => `某縣有 $${p.e}$ 位選舉人，投票率 $${p.t}\\%$，沒有無效票。當選人的得票率是 $${p.a}\\%$。投給當選人的人，占**全體選舉人**的百分之幾？`,
      hints: () => ['得票率的分母是投票的人，題目最後問的是全體選舉人。', '兩個比例的分母不同，不能相減。', '全體裡先取去投票的，再取其中投給他的。'],
      steps: (p) => [calc('去投票的人數', `${p.e}*${p.t}/100`, '選舉人總數乘投票率。', '\\text{人}', RATIO), calc('投給當選人的票', `${(p.e * p.t) / 100}*${p.a}/100`, '得票率是占投票人數的比例。', VOTE), calc('除以全體選舉人', `${(p.e * p.t * p.a) / 10000}/${p.e}*100`, '沒有去投票的人也算在下面。', '\\%')],
      traps: (p) => [[`${p.a}`, '這是占投票人數的比例，下面要改成全體選舉人。', 'misread'], [`100-${p.t}`, '這是沒有去投票的比例。', 'misread'], [`${p.t}-${p.a}`, '兩個比例的分母不同，不能相減。', 'concept']],
      check: (p, x) => {
        const votes = ((p.e / 100) * p.t * p.a) / 100;
        return qEq(qMul(x, q(p.e)), q(Math.round(votes * 100)));
      },
      seconds: 75,
    }),
  ],
});

/** 依最大餘數法分配；votes 是各黨票數。回傳席次（票數不到 5% 的是 0）。 */
export function allocate(votes: readonly number[], seats: number): number[] {
  const total = votes.reduce((a, b) => a + b, 0);
  const ok = votes.map((v) => v * 20 >= total);
  const base = votes.reduce((a, v, i) => a + (ok[i] ? v : 0), 0);
  const whole = votes.map((v, i) => (ok[i] ? Math.floor((v * seats) / base) : 0));
  const rest = votes.map((v, i) => (ok[i] ? (v * seats) % base : -1));
  let left = seats - whole.reduce((a, b) => a + b, 0);
  for (const i of rest.map((_, k) => k).sort((a, b) => rest[b]! - rest[a]!)) if (left > 0 && ok[i]) {
    whole[i]!++;
    left--;
  }
  return whole;
}
const NAMES = ['甲', '乙', '丙', '丁'];
interface S { v: number[] }
const sum = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0);
const list = (p: S): string => p.v.map((x, i) => `${NAMES[i]}黨 $${x}$ 萬票`).join('、');
/** 三黨過門檻、第四黨沒過；過門檻的票數合計是 base 萬。 */
const parties = (r: { int(a: number, b: number): number; pick<T>(x: readonly T[]): T }): S | null => {
  const base = r.pick([200, 250, 400, 500]);
  const a = r.int(30, 55);
  const b = r.int(20, 40);
  const c = 100 - a - b;
  if (c < 8 || new Set([a, b, c]).size < 3) return null;
  const small = Math.floor(base * r.pick([1, 2, 3, 4]) / 100);
  return { v: [(a * base) / 100, (b * base) / 100, (c * base) / 100, small] };
};
const seats = numFamily({
  skill: SKILL,
  family: 'list-seats',
  version: 1,
  levels: [
    level<S>({
      draw: (r) => ({ v: [r.int(50, 700), 1000, r.pick([20, 30, 34, 40, 50])] }),
      fallback: { v: [315, 1000, 34] },
      ans: (p) => `${Math.floor((p.v[0]! * p.v[2]!) / p.v[1]!)}`,
      stem: (p) => `假設應選 $${p.v[2]}$ 席，甲黨的得票比率是 $${num(val(`${p.v[0]}/10`))}\\%$，而且通過門檻。第一次分配時，用「應選席次乘得票比率」取**整數**，甲黨先得到幾席？`,
      hints: () => ['先把應選席次乘上得票比率。', '算出來多半有小數。', '第一次只看整數的部分，小數先留著，不進位。'],
      steps: (p) => {
        const e = `${p.v[2]}*${num(val(`${p.v[0]}/1000`))}`;
        return [calc('應選席次乘得票比率', e, '百分比要先換成小數。', '\\text{席}', RATIO), say(`只取整數，得到 $${Math.floor((p.v[0]! * p.v[2]!) / p.v[1]!)}$ 席`, '小數的部分，留到分配剩餘席次時再比大小。')];
      },
      traps: (p) => {
        const w = Math.floor((p.v[0]! * p.v[2]!) / p.v[1]!);
        return [[`${w + 1}`, '第一次分配只取整數，不進位。', 'misread'], [`${p.v[0]}*${p.v[2]}/${p.v[1]}`, '這是還沒取整數的結果。', 'misread']];
      },
      check: (p, x) => {
        // 找最大的整數 n，使 n 席需要的票不超過得到的票。
        let n = 0;
        while ((n + 1) * p.v[1]! <= p.v[0]! * p.v[2]!) n++;
        return qEq(x, q(n));
      },
      seconds: 40,
    }),
    level<S>({
      draw: parties,
      fallback: { v: [100, 70, 30, 6] },
      ans: (p) => `${p.v[0]}/${p.v[0]! + p.v[1]! + p.v[2]!}*100`,
      stem: (p) => `政黨票的結果是：${list(p)}。得票不到 $5\\%$ 的政黨不能分席次，它的票也不列入計算。甲黨用來分席次的得票比率是百分之幾？`,
      hints: () => ['先算每個黨占全部政黨票的比例，找出沒過門檻的黨。', '沒過門檻的票，從總數裡拿掉。', '甲黨的票，除以過門檻各黨的票數和。'],
      steps: (p) => {
        const all = sum(p.v);
        const base = all - p.v[3]!;
        return [calc('全部政黨票的 5% 是多少', `${all}*5/100`, `丁黨只有 $${p.v[3]}$ 萬票，沒有過門檻。`, '\\text{萬票}', RATIO), calc('過門檻各黨的票數和', `${p.v[0]}+${p.v[1]}+${p.v[2]}`, '丁黨的票不列入。', '\\text{萬票}'), calc('甲黨的比率', `${p.v[0]}/${base}*100`, '分母只放過門檻的黨。', '\\%')];
      },
      traps: (p) => [[`${p.v[1]}/${sum(p.v) - p.v[3]!}*100`, '這是乙黨的比率。', 'misread'], [`${p.v[0]}/(${p.v[0]}+${p.v[1]})*100`, '丙黨有過門檻，它的票也要算進去。', 'misread'], [`${p.v[0]}/${sum(p.v)}*100`, '下面多算了沒過門檻的票。', 'concept']],
      check: (p, x) => {
        const ok = p.v.filter((v) => v / sum(p.v) >= 0.05);
        return ok.length === 3 && qEq(qMul(x, q(sum(ok))), q(p.v[0]! * 100));
      },
      seconds: 70,
    }),
    level<S>({
      draw: parties,
      fallback: { v: [100, 70, 30, 6] },
      ans: (p) => `${allocate(p.v, SEATS)[2]}`,
      stem: (p) => `不分區立委應選 $${SEATS}$ 席。政黨票的結果是：${list(p)}。得票不到 $5\\%$ 的不分配。先取整數席次，剩下的席次依小數由大到小各給 1 席。**丙黨**最後有幾席？`,
      hints: () => ['先刪掉沒過門檻的黨，它的票也不算進總數。', `每黨的比率乘 ${SEATS}，先取整數。`, '整數席次加起來，看還剩幾席，再比小數的大小。'],
      steps: (p) => {
        const base = p.v[0]! + p.v[1]! + p.v[2]!;
        const raw = [0, 1, 2].map((i) => (p.v[i]! * SEATS) / base);
        const w = raw.map(Math.floor);
        const left = SEATS - sum(w);
        const fin = allocate(p.v, SEATS);
        return [
          say('丁黨沒過 5% 的門檻，刪掉', `它有 $${p.v[3]}$ 萬票，全部有 $${sum(p.v)}$ 萬票。`),
          ...[0, 1, 2].map((i) => calc(`${NAMES[i]}黨應得的席次`, `${p.v[i]}/${base}*${SEATS}`, `先取整數 ${w[i]} 席。`, '\\text{席}', RATIO)),
          calc('還剩幾席', `${SEATS}-${w[0]}-${w[1]}-${w[2]}`, '應選席次減掉已經分配的席次。', '\\text{席}'),
          say(`小數大的先拿，丙黨最後有 $${fin[2]}$ 席`, fin[2] === w[2] ? `剩下的 ${left} 席給了小數比較大的黨。` : '丙黨的小數夠大，多得 1 席。'),
        ];
      },
      traps: (p) => {
        const f = allocate(p.v, SEATS);
        const base = p.v[0]! + p.v[1]! + p.v[2]!;
        const w = Math.floor((p.v[2]! * SEATS) / base);
        return [[`${f[2] === w ? w + 1 : w}`, f[2] === w ? '丙黨的小數不夠大，拿不到剩下的席次。' : '這是只取整數的席次，還要看剩下的席次給誰。', 'misread'], [`${f[1]}`, '這是乙黨的席次。', 'misread'], [`${f[0]}`, '這是甲黨的席次。', 'misread']];
      },
      check: (p, x) => {
        // 另一條路：從每黨 0 席開始，每次把 1 席給「應得減已得」最大的黨。
        const base = p.v[0]! + p.v[1]! + p.v[2]!;
        const got = [0, 0, 0];
        for (let k = 0; k < SEATS; k++) {
          let best = 0;
          for (let i = 1; i < 3; i++) if (p.v[i]! * SEATS - got[i]! * base > p.v[best]! * SEATS - got[best]! * base) best = i;
          got[best]!++;
        }
        return qEq(x, q(got[2]!));
      },
      seconds: 150,
    }),
  ],
});

interface R { e: number; y: number; n: number }
const referendum = numFamily({
  skill: SKILL,
  family: 'referendum',
  version: 1,
  levels: [
    level<R>({
      draw: (r) => ({ e: r.int(12, 500) * 4000, y: 0, n: 0 }),
      fallback: { e: 1200000, y: 0, n: 0 },
      ans: (p) => `${p.e}/4`,
      stem: (p) => `某次公民投票有 $${p.e}$ 位投票權人。要通過，有效同意票至少要達到投票權人總額的四分之一。這個門檻是幾票？`,
      hints: () => ['分母是全部有投票權的人，不是去投票的人。', '四分之一就是平均分成 4 份，取 1 份。', '投票權人總數除以 4。'],
      steps: (p) => [calc('投票權人總數除以 4', `${p.e}/4`, '門檻是四分之一。', VOTE)],
      traps: (p) => [[`${p.e}/2`, '這是二分之一，題目的門檻是四分之一。', 'misread'], [`${p.e}/40`, '少了一個零，再對一次位數。', 'calculation']],
      check: (p, x) => qEq(qMul(x, q(4)), q(p.e)),
      seconds: 25,
    }),
    level<R>({
      draw: (r) => {
        const e = r.int(12, 300) * 4000;
        const y = r.int(40, 95) * 10 * Math.round(e / 4000);
        const n = Math.round(r.int(10, 80) * y / 10000) * 100;
        return y >= e / 4 || n >= y || n === 0 ? null : { e, y, n };
      },
      fallback: { e: 1200000, y: 240000, n: 100000 },
      ans: (p) => `${p.e}/4-${p.y}`,
      stem: (p) => `某次公民投票有 $${p.e}$ 位投票權人，同意 $${p.y}$ 票、不同意 $${p.n}$ 票。同意票還差幾票，才達到投票權人總額的四分之一？`,
      hints: () => ['同意票比不同意票多，但還要過第二個條件。', '先算四分之一是幾票。', '門檻減掉已經有的同意票。'],
      steps: (p) => [calc('門檻是幾票', `${p.e}/4`, '分母是全部的投票權人。', VOTE), calc('減掉現在的同意票', `${p.e / 4}-${p.y}`, '所以雖然同意票比較多，這個案子仍然沒有通過。', VOTE)],
      traps: (p) => [[`${p.e}/4-(${p.y}-${p.n})`, '門檻只看同意票，不必減掉不同意票。', 'concept'], [`${p.e}/4`, '這是門檻，還要減掉現在的同意票。', 'misread'], [`${p.e}/4-(${p.y}+${p.n})`, '不同意票不能拿來湊門檻。', 'concept']],
      check: (p, x) => (qNum(x) + p.y) * 4 === p.e,
      seconds: 50,
    }),
    level<R>({
      draw: (r) => {
        const e = r.int(12, 300) * 4000;
        return { e, y: 0, n: Math.round((e * r.int(10, 40)) / 10000) * 100 };
      },
      fallback: { e: 1200000, y: 0, n: 350000 },
      ans: (p) => `${Math.max(p.e / 4, p.n + 1)}`,
      stem: (p) => `某次公民投票有 $${p.e}$ 位投票權人，不同意票是 $${p.n}$ 票。要通過，同意票要**多於**不同意票，而且要達到投票權人總額的四分之一。同意票**至少**要幾票？`,
      hints: () => ['有兩個條件，兩個都要符合。', '第一個條件：比不同意票多，最少多 1 票。第二個條件：四分之一。', '兩個數字裡，要取比較大的那一個。'],
      steps: (p) => [calc('條件一：比不同意票多', `${p.n}+1`, '「多於」最少要多 1 票。', VOTE), calc('條件二：四分之一', `${p.e}/4`, '分母是全部的投票權人。', VOTE), say(`兩個都要符合，取比較大的 $${Math.max(p.e / 4, p.n + 1)}$ 票`, p.n + 1 > p.e / 4 ? '這時候已經超過四分之一。' : '這時候也已經多於不同意票。')],
      traps: (p) => [[`${Math.min(p.e / 4, p.n + 1)}`, '只符合其中一個條件。兩個都要符合，取比較大的。', 'logic'], [`${p.n}`, '一樣多不算「多於」。', 'misread'], [`${p.n}+${p.e}/4`, '兩個條件要分開看，不能相加。', 'concept']],
      check: (p, x) => {
        const y = qNum(x);
        const pass = (v: number): boolean => v > p.n && v * 4 >= p.e;
        return pass(y) && !pass(y - 1);
      },
      seconds: 65,
    }),
  ],
});
export const VOTING: readonly GeneratorSpec[] = [share, seats, referendum];
