/** f.chem.atom 質子、中子、電子與質量數。judge 用電中性與質量數守恆代回去，不重做減法。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { signed, val } from './util';

const SKILL = sid('f.chem.atom');
const INT = sid('f.math.integers');
/** 原子序、符號、名稱與天然存在（或常見）的質量數。 */
export const NUCLIDES: readonly (readonly [number, string, string, readonly number[]])[] = [
  [1, 'H', '氫', [1, 2, 3]], [2, 'He', '氦', [3, 4]], [3, 'Li', '鋰', [6, 7]], [4, 'Be', '鈹', [9]], [5, 'B', '硼', [10, 11]], [6, 'C', '碳', [12, 13, 14]], [7, 'N', '氮', [14, 15]], [8, 'O', '氧', [16, 17, 18]], [9, 'F', '氟', [19]], [10, 'Ne', '氖', [20, 21, 22]],
  [11, 'Na', '鈉', [23]], [12, 'Mg', '鎂', [24, 25, 26]], [13, 'Al', '鋁', [27]], [14, 'Si', '矽', [28, 29, 30]], [15, 'P', '磷', [31]], [16, 'S', '硫', [32, 33, 34]], [17, 'Cl', '氯', [35, 37]], [18, 'Ar', '氬', [36, 38, 40]], [19, 'K', '鉀', [39, 40, 41]], [20, 'Ca', '鈣', [40, 42, 43, 44]],
  [22, 'Ti', '鈦', [46, 47, 48, 49, 50]], [24, 'Cr', '鉻', [50, 52, 53, 54]], [25, 'Mn', '錳', [55]], [26, 'Fe', '鐵', [54, 56, 57, 58]], [27, 'Co', '鈷', [59]], [28, 'Ni', '鎳', [58, 60, 61, 62, 64]], [29, 'Cu', '銅', [63, 65]], [30, 'Zn', '鋅', [64, 66, 67, 68, 70]], [35, 'Br', '溴', [79, 81]],
  [36, 'Kr', '氪', [82, 83, 84, 86]], [37, 'Rb', '銣', [85, 87]], [38, 'Sr', '鍶', [86, 87, 88]], [47, 'Ag', '銀', [107, 109]], [53, 'I', '碘', [127]], [55, 'Cs', '銫', [133]], [56, 'Ba', '鋇', [134, 135, 136, 137, 138]], [79, 'Au', '金', [197]], [82, 'Pb', '鉛', [204, 206, 207, 208]],
];
/** 常見的簡單離子。 */
const CHARGE: Readonly<Record<string, readonly number[]>> = { Li: [1], Be: [2], N: [-3], O: [-2], F: [-1], Na: [1], Mg: [2], Al: [3], P: [-3], S: [-2], Cl: [-1], K: [1], Ca: [2], Cr: [3], Mn: [2], Fe: [2, 3], Co: [2], Ni: [2], Cu: [1, 2], Zn: [2], Br: [-1], Rb: [1], Sr: [2], Ag: [1], I: [-1], Cs: [1], Ba: [2], Pb: [2] };
/** 每個質量數各占一份；先抽元素的話，只有一種質量數的元素會一直重複。 */
const EACH = NUCLIDES.flatMap(([z, sym, name, as]) => as.map((a) => ({ z, sym, name, a })));
const nucTex = (a: number, z: number, sym: string, c = 0): string => `$^{${a}}_{${z}}\\mathrm{${sym}}${c === 0 ? '' : `^{${Math.abs(c) === 1 ? '' : Math.abs(c)}${c > 0 ? '+' : '-'}}`}$`;

type Ask = 'p' | 'n' | 'e' | 'sum' | 'gap' | 'many';
const ASK: Record<'p' | 'n' | 'e', string> = { p: '質子', n: '中子', e: '電子' };
interface Count {
  z: number;
  a: number;
  sym: string;
  name: string;
  c: number;
  ask: Ask;
  /** ask＝many：一共幾個離子。 */
  k: number;
}
const solve = (p: Count): number => ({ p: p.z, n: p.a - p.z, e: p.z - p.c, sum: p.a + p.z - p.c, gap: p.a - p.z - (p.z - p.c), many: (p.z - p.c) * p.k })[p.ask];
const particles = defineGenerator<Count>({
  skill: SKILL,
  family: 'particles',
  version: 2,
  source: 'calc',
  draw(r, level) {
    const { z, sym, name, a } = r.pick(EACH);
    if (level === 1) return { z, a, sym, name, c: 0, ask: r.pick(['p', 'n', 'e'] as const), k: 1 };
    const cs = CHARGE[sym];
    if (!cs) return null;
    const c = r.pick(cs);
    if (level === 2) return { z, a, sym, name, c, ask: r.pick(['e', 'e', 'n', 'p'] as const), k: 1 };
    const ask = r.pick(['sum', 'gap', 'many'] as const);
    return ask === 'gap' && a - z <= z - c ? null : { z, a, sym, name, c, ask, k: ask === 'many' ? r.int(2, 6) : 1 };
  },
  fallback: (level) => (level === 1 ? { z: 11, a: 23, sym: 'Na', name: '鈉', c: 0, ask: 'n', k: 1 } : { z: 12, a: 24, sym: 'Mg', name: '鎂', c: 2, ask: level === 2 ? 'e' : 'sum', k: 1 }),
  build(p, level) {
    const n = p.a - p.z;
    const e = p.z - p.c;
    const what = p.c === 0 ? '原子' : '離子';
    const steps: Step[] = [{ do: `左下角的 $${p.z}$ 是原子序，也就是質子數；左上角的 $${p.a}$ 是質量數`, why: '原子序決定是哪一種元素，質量數是質子加中子。' }];
    if (p.ask === 'n' || p.ask === 'sum' || p.ask === 'gap') steps.push({ do: '中子數＝質量數減質子數', show: val(`${p.a}-${p.z}`, String(n)), why: '質量數只算原子核裡的質子和中子，拿掉質子就剩中子。', skill: INT });
    if (p.ask !== 'n' && p.ask !== 'p')
      steps.push(p.c === 0 ? { do: `電子數和質子數一樣，是 $${p.z}$`, show: val(`${p.z}-0`, String(e)), why: '原子不帶電，正負電要剛好抵消。' } : { do: `帶 $${signed(p.c)}$ 的電荷，電子比質子${p.c > 0 ? '少' : '多'} $${Math.abs(p.c)}$ 個`, show: val(p.c > 0 ? `${p.z}-${p.c}` : `${p.z}+${-p.c}`, String(e)), why: p.c > 0 ? '失去電子，留下比較多的正電。' : '得到電子，負電比較多。', skill: INT });
    if (p.ask === 'p') steps.push({ do: `質子數就是原子序 $${p.z}$`, show: val(`${p.a}-${n}`, String(p.z)), why: '用質量數減中子數驗算，結果一樣。' });
    if (p.ask === 'sum') steps.push({ do: '三種粒子加起來', show: val(`${p.z}+${n}+${e}`, String(solve(p))), why: '題目問的是三種粒子一共幾個。' });
    if (p.ask === 'gap') steps.push({ do: '中子數減電子數', show: val(`${n}-${e}`, String(n - e)), why: '題目問的是兩種粒子差幾個。', skill: INT });
    if (p.ask === 'many') steps.push({ do: `一個離子有 $${e}$ 個，乘 $${p.k}$`, show: val(`${e}*${p.k}`, String(solve(p))), why: `一共有 $${p.k}$ 個離子。` });
    const question = p.ask === 'sum' ? `一個這種${what}裡，質子、中子與電子一共有多少個？` : p.ask === 'gap' ? `一個這種${what}裡，中子比電子多幾個？` : p.ask === 'many' ? `$${p.k}$ 個這種${what}裡，一共有多少個電子？` : `一個這種${what}裡，有多少個${ASK[p.ask]}？`;
    return {
      kind: 'number',
      stem: `${p.name}的一種${what}寫成 ${nucTex(p.a, p.z, p.sym, p.c)}。${question}`,
      answer: String(solve(p)),
      traps: numberTraps(q(solve(p)), [
        ...(p.ask === 'e' && p.c !== 0 ? [{ v: q(p.z + p.c), note: `正負號看反了。帶${p.c > 0 ? '正電是少了電子' : '負電是多了電子'}。`, mistake: 'concept' as const }, { v: q(p.z), note: '這是不帶電的原子的電子數，還沒把電荷算進去。', mistake: 'misread' as const }] : []),
        ...(p.ask === 'sum' ? [{ v: q(p.a + p.z), note: '電子數直接用了質子數，沒有看右上角的電荷。', mistake: 'misread' as const }, { v: q(p.a), note: '質量數只有質子加中子，還沒加電子。', mistake: 'concept' as const }, { v: q(p.a + p.z + p.c), note: `正負號看反了。帶${p.c > 0 ? '正電是少了電子' : '負電是多了電子'}。`, mistake: 'concept' as const }] : []),
        ...(p.ask === 'gap' ? [{ v: q(n - p.z), note: '電子數直接用了質子數，沒有看右上角的電荷。', mistake: 'misread' as const }, { v: q(p.a - e), note: '用質量數去減了。質量數是質子加中子，要先算出中子數。', mistake: 'misread' as const }, { v: q(n - p.z - p.c), note: `正負號看反了。帶${p.c > 0 ? '正電是少了電子' : '負電是多了電子'}。`, mistake: 'concept' as const }] : []),
        ...(p.ask === 'many' ? [{ v: q(e), note: `這是一個離子的，題目問 $${p.k}$ 個。`, mistake: 'misread' as const }, { v: q(p.z * p.k), note: '用質子數去乘了。離子的電子數和質子數不同。', mistake: 'concept' as const }, { v: q((p.z + p.c) * p.k), note: `正負號看反了。帶${p.c > 0 ? '正電是少了電子' : '負電是多了電子'}。`, mistake: 'concept' as const }] : []),
        ...(p.ask === 'p' || p.ask === 'n' || p.ask === 'e' ? [{ v: q(p.a), note: '左上角是質量數，是質子加中子的總數。', mistake: 'misread' as const }] : []),
        ...(p.ask === 'n' ? [{ v: q(p.z), note: '這是質子數。中子數還要用質量數去減。', mistake: 'misread' as const }] : []),
        ...(p.ask === 'p' || p.ask === 'e' ? [{ v: q(n), note: '這是中子數。', mistake: 'misread' as const }] : []),
        { v: p.ask === 'gap' || p.ask === 'many' ? null : q(p.a + p.z), note: '質量數裡已經有質子了，不能再加一次原子序。', mistake: 'concept' },
      ]),
      hints: ['先分清楚左上角和左下角的數字各代表什麼。', p.ask === 'n' ? '質量數是質子和中子合起來的數目。' : p.ask === 'gap' ? '中子數由質量數減質子數得到；電荷告訴你電子比質子多幾個或少幾個。' : p.c === 0 ? (p.ask === 'e' ? '不帶電的原子，質子和電子一樣多。' : '左上角數的是質子和中子，左下角只數質子。') : '正電荷代表電子變少，負電荷代表電子變多；質子不會變。', p.ask === 'sum' ? `質子有 $${p.z}$ 個、中子有 $${n}$ 個；算出電子數再全部加起來。` : p.ask === 'gap' ? `中子有 $${n}$ 個；再算電子有幾個，然後相減。` : p.ask === 'many' ? `先算一個離子有幾個電子，再乘 $${p.k}$。` : p.ask === 'n' ? `從 $${p.a}$ 裡扣掉質子。` : p.ask === 'e' ? `從質子數 $${p.z}$ 出發，看右上角要多幾個還是少幾個。` : '質子數和原子序是同一個數。'],
      steps,
      seconds: level === 3 ? 60 : 30,
    };
  },
  // 用候選值重建整個粒子：質量數與電荷都要對得回去。
  judge(p, candidate) {
    const v = parseNumber(candidate);
    if (!v || v.value.d !== 1n) return false;
    const x = Number(v.value.n);
    if (p.ask === 'p') return x === p.z;
    if (p.ask === 'n') return x + p.z === p.a;
    if (p.ask === 'e') return p.z - x === p.c;
    if (p.ask === 'gap') return p.z - (p.a - p.z - x) === p.c;
    if (p.ask === 'many') return p.k * p.z - x === p.k * p.c;
    return p.z - (x - p.a) === p.c;
  },
});

interface Which {
  z: number;
  sym: string;
  n: number;
  /** 電荷；第 3 級只給離子的電子數，要先推質子數。 */
  c: number;
}
const identify = defineGenerator<Which>({
  skill: SKILL,
  family: 'identify',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const { z, sym, a } = r.pick(EACH);
    const c = level === 1 ? 0 : r.pick(CHARGE[sym] ?? [0]);
    if (level > 1 && c === 0) return null;
    // 中子數和質子數相同、或選項會撞在一起時不出。
    return a - z === z || a - z === 0 || a - z === z - c ? null : { z, sym, n: a - z, c };
  },
  fallback: (level) => (level === 1 ? { z: 11, sym: 'Na', n: 12, c: 0 } : { z: 26, sym: 'Fe', n: 30, c: 3 }),
  build(p, level) {
    const a = p.z + p.n;
    const e = p.z - p.c;
    const name = (mass: number, z: number, c: number): string => nucTex(mass, z, p.sym, c);
    const given = level === 3 ? `某離子帶 $${signed(p.c)}$ 的電荷，有 $${e}$ 個電子、$${p.n}$ 個中子` : `某${level === 1 ? '原子' : '離子'}有 $${p.z}$ 個質子、$${p.n}$ 個中子、$${e}$ 個電子`;
    const steps: Step[] = [];
    if (level === 3) steps.push({ do: '先由電子數和電荷推出質子數', show: val(p.c > 0 ? `${e}+${p.c}` : `${e}-${-p.c}`, String(p.z)), why: p.c > 0 ? '帶正電代表電子比質子少，所以質子數要加回來。' : '帶負電代表電子比質子多，所以質子數比較少。', skill: INT });
    else steps.push({ do: '用質子數減電子數得到電荷', show: val(`${p.z}-${e}`, String(p.c)), why: '質子帶正電、電子帶負電，每對剛好抵消。' });
    steps.push({ do: '質子加中子得到質量數', show: val(`${p.z}+${p.n}`, String(a)), why: '質量數不算電子。' });
    steps.push({ do: `左上寫質量數、左下寫原子序${p.c === 0 ? '' : '、右上寫電荷'}：**${name(a, p.z, p.c)}**`, why: '三個位置各有固定的意思，不能互換。' });
    return {
      kind: 'single',
      stem: `${given}。它的符號要怎麼寫？（元素是 $\\mathrm{${p.sym}}$）`,
      correct: { text: name(a, p.z, p.c), note: `質量數 $${p.z}+${p.n}=${a}$，原子序 $${p.z}$${p.c === 0 ? '，不帶電' : `，電荷 $${signed(p.c)}$`}。` },
      wrong: [
        ...(p.c === 0 ? [] : [{ text: name(a, p.z, -p.c), note: '電荷的正負號寫反了：電子比質子少是正電，多是負電。', mistake: 'concept' as const }]),
        ...(level === 3 ? [{ text: name(e + p.n, e, p.c), note: '把電子數當成原子序了。離子的電子數和質子數不同，要先用電荷換算。', mistake: 'concept' as const }] : []),
        { text: name(p.n, p.z, p.c), note: '左上角寫成中子數了。左上角是質量數，要把質子也加進去。', mistake: 'misread' },
        { text: name(a, p.n, p.c), note: '左下角寫成中子數了。左下角是原子序，也就是質子數。', mistake: 'misread' },
        { text: name(a + e, p.z, p.c), note: '把電子也加進質量數了。電子非常輕，質量數不算它。', mistake: 'concept' },
      ],
      hints: ['先想左上、左下、右上三個位置各寫什麼。', '質量數只算原子核裡的質子和中子；電荷看質子和電子差幾個。', level === 3 ? `電荷是 $${signed(p.c)}$，電子有 $${e}$ 個，先推出質子有幾個，再加上中子。` : `原子核裡一共有 $${p.z}+${p.n}$ 個粒子，再比較 $${p.z}$ 和 $${e}$ 決定電荷。`],
      steps,
      seconds: level === 1 ? 40 : 60,
    };
  },
  judge(p, candidate) {
    const m = /^\$\^\{(\d+)\}_\{(\d+)\}\\mathrm\{(\w+)\}(?:\^\{(\d*)([+-])\})?\$$/.exec(candidate);
    if (!m) return false;
    const c = m[5] === undefined ? 0 : Number(m[4] || 1) * (m[5] === '+' ? 1 : -1);
    return m[3] === p.sym && Number(m[2]) === p.z && Number(m[1]) - Number(m[2]) === p.n && c === p.c;
  },
});
export const ATOM: readonly GeneratorSpec[] = [particles, identify];
