/**
 * f.chem.ionization 游離能。數值來自資料表；build 用位置與價電子數說明，judge 直接比表裡的數值、或由電子排列數最外層。
 */
import { defineGenerator, type GeneratorSpec, type Rand } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { shells, some } from './kit';
import { tex, untex } from './util';

const SKILL = sid('f.chem.ionization');
const PERIODIC = sid('f.chem.periodic');
const KJ = '\\mathrm{kJ/mol}';

interface Row extends TableRow {
  sym: string;
  name: string;
  z: number;
  group: number;
  period: number;
  /** 第一、第二……游離能（kJ/mol，四捨五入到整數），最多列七個。 */
  ie: number[];
}
const S = (e: Row): string => tex(e.sym);
const N = (e: Row): string => `${e.name} ${S(e)}`;
const outer = (e: Row): number => shells(e.z).at(-1)!;
/** 位置說「a 的第一游離能一定比 b 大」：同週期 a 在右、同族 a 在上，或同時往右又往上。 */
const above = (a: Row, b: Row): boolean => a !== b && a.period <= b.period && a.group >= b.group;
/** 每一對都能用位置比，而且和實際數值一致（避開鈹硼、氮氧這些小折返）。 */
const clear = (els: readonly Row[]): boolean => els.every((a) => els.every((b) => a === b || (above(a, b) ? a.ie[0]! > b.ie[0]! : above(b, a) ? a.ie[0]! < b.ie[0]! : false)));
const byIe = (els: readonly Row[], k = 0): Row[] => [...els].sort((a, b) => a.ie[k]! - b.ie[k]!);
const ORD = ['一', '二', '三', '四', '五', '六', '七'];

interface Trend {
  els: Row[];
  mode: 'max' | 'min' | 'order' | 'next';
  /** next：比第幾游離能（2 或 3）。 */
  k: number;
}
const pickClear = (r: Rand, rows: readonly Row[], n: number): Row[] | null => {
  // 一半同週期、一半混著週期與族。
  const period = r.pick([2, 3, 0, 0]);
  const els = some(r, rows.filter((e) => e.z > 2 && (period === 0 || e.period === period)), n);
  return els.length === n && clear(els) ? els : null;
};
const trend = defineGenerator<Trend, Row>({
  skill: SKILL,
  family: 'trend',
  version: 1,
  source: 'table',
  table: 'ionization',
  draw(r, level, rows) {
    if (level === 3) {
      const k = r.pick([2, 3]);
      const period = r.pick([2, 3]);
      const row = rows.filter((e) => e.period === period && e.z >= k);
      const star = row.find((e) => outer(e) === k - 1)!;
      const els = [star, ...some(r, row, 3, [star])];
      return byIe(els, k - 1).at(-1) === star ? { els, mode: 'next', k } : null;
    }
    const els = pickClear(r, rows, 4);
    return els && { els, mode: level === 1 ? r.pick(['max', 'min'] as const) : 'order', k: 1 };
  },
  fallback(level, rows) {
    const by = (s: string): Row => rows.find((e) => e.sym === s)!;
    return level === 3 ? { els: ['Na', 'Mg', 'Al', 'Si'].map(by), mode: 'next', k: 2 } : { els: ['Na', 'Mg', 'Si', 'Cl'].map(by), mode: level === 1 ? 'max' : 'order', k: 1 };
  },
  build(p) {
    const where = (e: Row): string => `${e.name}在第 $${e.period}$ 週期第 $${e.group}$ 族`;
    const places = [...p.els].sort((a, b) => a.z - b.z).map(where).join('、');
    if (p.mode === 'next') {
      const star = p.els[0]!;
      const n = p.k - 1;
      return {
        kind: 'single',
        stem: `四種元素都在第 $${star.period}$ 週期。哪一個的**第${ORD[n]}游離能**最大？（第${ORD[n]}游離能：已經移去 $${n}$ 個電子之後，再移去下一個所需的能量）`,
        correct: { text: N(star), note: `最外層只有 $${n}$ 個電子，移去之後，下一個要從內層拿。` },
        wrong: p.els.slice(1).map((e) => ({ text: N(e), note: outer(e) < p.k ? `移去 $${n}$ 個之後已經動到內層，但它的質子比較少，所需的能量沒有${star.name}大。` : `最外層有 $${outer(e)}$ 個電子，移去 $${n}$ 個之後，外層還有電子可以拿。`, mistake: 'concept' as const })),
        hints: ['先寫出每一種原子最外層有幾個電子。', `想像已經移去了 $${n}$ 個電子，接下來的那一個在外層還是內層？`, '內層電子離原子核近，移去它需要的能量會突然變大。'],
        steps: [
          { do: `最外層電子數：${[...p.els].sort((a, b) => a.z - b.z).map((e) => `${e.name} $${outer(e)}$ 個`).join('、')}`, why: '主族元素的最外層電子數由族決定。', skill: PERIODIC },
          { do: `移去 $${n}$ 個之後，外層剛好拿完的是${star.name}`, why: '接下來要動到內層電子。' },
          { do: `第${ORD[n]}游離能最大的是 **${N(star)}**`, why: '內層電子離原子核近，被吸得很緊。' },
        ],
        seconds: 60,
      };
    }
    const up = byIe(p.els);
    if (p.mode === 'order')
      return {
        kind: 'order',
        stem: '把下列元素依**第一游離能由小到大**排列。',
        entries: up.map(N),
        hints: ['先寫出每個元素在第幾週期、第幾族。', '越往右、越往上，最外層電子被吸得越緊。', `${places}。`],
        steps: [{ do: `找位置：${places}`, why: '有了位置，才能比左右和上下。', skill: PERIODIC }, { do: `由小到大：${up.map(N).join('、')}`, why: '往右質子變多，往上電子離原子核比較近，都比較難移去。' }],
        seconds: 60,
      };
    const best = p.mode === 'max' ? up.at(-1)! : up[0]!;
    const big = p.mode === 'max';
    return {
      kind: 'single',
      stem: `下列四種元素，哪一個的**第一游離能最${big ? '大' : '小'}**？`,
      correct: { text: N(best), note: `它在四個裡最靠${big ? '右上' : '左下'}，最外層電子${big ? '被吸得最緊' : '最容易移去'}。` },
      wrong: p.els.filter((e) => e !== best).map((e) => ({ text: N(e), note: `${where(e)}，${best.name}在第 $${best.period}$ 週期第 $${best.group}$ 族。${big ? '往右或往上，游離能比較大' : '往左或往下，游離能比較小'}。`, mistake: 'concept' as const })),
      hints: ['第一游離能是移去最外層一個電子所需的能量。', '電子離原子核越近、質子越多，就越難移去。', `${places}。`],
      steps: [{ do: `找位置：${places}`, why: '有了位置，才能比左右和上下。', skill: PERIODIC }, { do: `最靠${big ? '右上' : '左下'}的是 **${N(best)}**`, why: big ? '往右質子變多、往上電子層數變少，電子都被吸得比較緊。' : '往左質子變少、往下電子層數變多，電子都比較容易移去。' }],
      seconds: 40,
    };
  },
  judge(p, candidate) {
    const find = (t: string): Row | undefined => p.els.find((e) => t.startsWith(`${e.name} `));
    if (p.mode === 'order') {
      const list = candidate.split('|').map(find);
      return list.length === p.els.length && list.every((e, i) => e !== undefined && (i === 0 || list[i - 1]!.ie[0]! < e.ie[0]!));
    }
    const c = find(candidate);
    const k = p.k - 1;
    return !!c && p.els.every((e) => e === c || (p.mode === 'min' ? c.ie[k]! < e.ie[k]! : c.ie[k]! > e.ie[k]!));
  },
});

interface Jump {
  e: Row;
  /** 題目列出前幾個游離能。 */
  n: number;
  others: Row[];
  salt: 'Cl' | 'O';
}
const unit = (s: string, n: number): string => (n === 1 ? s : `${s}${n}`);
const g = (a: number, b: number): number => (b ? g(b, a % b) : a);
const compound = (v: number, x: 'Cl' | 'O'): string => {
  const a = x === 'Cl' ? 1 : 2;
  const d = g(v, a);
  return `${unit('M', a / d)}${unit(x, v / d)}`;
};
/** 哪一個比前一個大最多倍：回傳大跳升之前移去了幾個電子。 */
const beforeJump = (list: readonly number[]): number => list.slice(1).map((x, i) => x / list[i]!).reduce((best, x, i, all) => (x > all[best]! ? i : best), 0) + 1;
const successive = defineGenerator<Jump, Row>({
  skill: SKILL,
  family: 'successive',
  version: 2,
  source: 'table',
  table: 'ionization',
  draw(r, level, rows) {
    const e = r.pick(rows.filter((x) => x.ie.length > outer(x) && x.z > 2 && (level < 3 || outer(x) <= 3)));
    const v = outer(e);
    const n = r.int(v + 1, Math.min(e.ie.length, v + 3));
    if (n < 3 || beforeJump(e.ie.slice(0, n)) !== v) return null;
    const others = some(r, rows.filter((x) => x.period === e.period && x.group !== 18), 3, [e]);
    return level === 2 && others.length < 3 ? null : { e, n, others, salt: r.pick(['Cl', 'O'] as const) };
  },
  fallback(_level, rows) {
    const by = (s: string): Row => rows.find((x) => x.sym === s)!;
    return { e: by('Mg'), n: 5, others: ['Na', 'Al', 'Si'].map(by), salt: 'Cl' };
  },
  build(p, level) {
    const { e, n } = p;
    const v = outer(e);
    const list = e.ie.slice(0, n);
    const data = list.map((x) => `$${x}$`).join('、');
    const [a, b] = [list[v - 1]!, list[v]!];
    const find = { do: `找大跳升：第${ORD[v - 1]}個是 $${a}$，第${ORD[v]}個突然變成 $${b}$`, why: v === 1 ? '第二個一下子變成好幾倍，後面再也沒有這麼大的跳升。' : '前面都只是慢慢變大，這裡一下子大了好幾倍。' };
    const mean = { do: `大跳升之前移去了 $${v}$ 個電子，所以最外層有 $${v}$ 個電子`, why: '拿完外層才會動到內層，內層電子離原子核近，特別難移去。' };
    const hints: [string, string, string] = ['一個一個往後看，哪裡突然變大好幾倍？', '突然變大，表示外層的電子已經拿完，開始拿內層的。', '數一數大跳升**之前**有幾個數字。'];
    const head = `依序移去一個原子的電子，前 $${n}$ 個游離能是（單位 $${KJ}$）：${data}。`;
    if (level === 1) {
      const near = [v + 1, v - 1, n, v + 2, v + 3, v - 2, 8, 7].filter((x, i, all) => x >= 1 && x <= 8 && x !== v && all.indexOf(x) === i);
      return {
        kind: 'single',
        stem: `${head}這個原子的最外層有幾個電子？`,
        correct: { text: `$${v}$ 個`, note: `第${ORD[v]}個游離能突然變大，前面移去了 $${v}$ 個外層電子。` },
        wrong: near.map((x) => ({ text: `$${x}$ 個`, note: x === v + 1 ? '把大跳升的那一個也算進去了。那一個已經是內層電子。' : x === n ? '這是題目列了幾個數字，不是外層電子數。' : `大跳升不在第 $${x}$ 個之後。再把相鄰兩個數字比一次。`, mistake: x === n && x !== v + 1 ? ('misread' as const) : ('concept' as const) })),
        hints,
        steps: [find, mean],
        seconds: 45,
      };
    }
    if (level === 2)
      return {
        kind: 'single',
        stem: `某元素在第 $${e.period}$ 週期。${head}它是哪一種元素？`,
        correct: { text: N(e), note: `最外層有 $${v}$ 個電子，和大跳升的位置相符。` },
        wrong: p.others.map((x) => ({ text: N(x), note: `最外層有 $${outer(x)}$ 個電子，大跳升應該在第 $${outer(x)}$ 個之後。`, mistake: 'concept' as const })),
        hints: [hints[0], hints[1], '數大跳升之前有幾個數字，就是最外層電子數；再到那一個週期找是哪一族。'],
        steps: [find, mean, { do: `第 $${e.period}$ 週期最外層有 $${v}$ 個電子的是 **${N(e)}**`, why: `在第 $${e.group}$ 族。`, skill: PERIODIC }],
        seconds: 60,
      };
    const right = compound(v, p.salt);
    const other = p.salt === 'Cl' ? '氯' : '氧';
    const q = p.salt === 'Cl' ? 1 : 2;
    return {
      kind: 'single',
      stem: `主族元素 $\\mathrm{M}$ 的原子，${head.replace('一個原子的電子', '電子')}$\\mathrm{M}$ 用掉全部的最外層電子，和${other}形成化合物${p.salt === 'O' ? '（氧的氧化數是 $-2$）' : ''}。化學式是哪一個？`,
      correct: { text: tex(right), note: `$\\mathrm{M}$ 的最外層有 $${v}$ 個電子，氧化數是 $+${v}$；${other}是 $-${q}$。` },
      wrong: [1, 2, 3, 4].filter((x) => compound(x, p.salt) !== right).map((x) => ({ text: tex(compound(x, p.salt)), note: `這是 $\\mathrm{M}$ 有 $${x}$ 個最外層電子時的化學式。再數一次大跳升之前有幾個數字。`, mistake: 'concept' as const })),
      hints: [hints[0], '大跳升之前的個數，就是最外層的電子數，也是 $\\mathrm{M}$ 在化合物裡的氧化數。', `${other}在化合物裡的氧化數是 $-${q}$，全部加起來要等於 $0$。`],
      steps: [find, mean, { do: `${other}是 $-${q}$，正負要抵消，化學式是 ${tex(right)}`, why: `$\\mathrm{M}$ 是 $+${v}$。`, skill: sid('f.chem.formula') }],
      seconds: 75,
    };
  },
  judge(p, candidate, level) {
    const v = shells(p.e.z).at(-1)!;
    if (level === 1) return candidate === `$${v}$ 個`;
    if (level === 2) {
      const c = [p.e, ...p.others].find((x) => candidate.startsWith(`${x.name} `));
      // 只看數據：前 n 個游離能要和題目一樣。
      return !!c && p.e.ie.slice(0, p.n).every((x, i) => c.ie[i] === x);
    }
    const m = /^M(\d*)(Cl|O)(\d*)$/.exec(untex(candidate));
    return !!m && Number(m[1] || 1) * v === Number(m[3] || 1) * (m[2] === 'Cl' ? 1 : 2);
  },
});
export const IONIZATION: readonly GeneratorSpec[] = [trend, successive];
