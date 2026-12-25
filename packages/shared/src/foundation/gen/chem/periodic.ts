/** f.chem.periodic 週期表。build 用族與週期說明；judge 用電子層數與最外層電子數檢查（只用主族元素）。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { shells, some, type ElementRow } from './kit';
import { atomsOf, neutral, signed, tex, untex } from './util';

const SKILL = sid('f.chem.periodic');
const ATOM = sid('f.chem.atom');
const VAL = sid('f.chem.valence');
const S = (e: ElementRow): string => `$\\mathrm{${e.sym}}$`;
/** 主族的最外層電子數。 */
const outer = (e: ElementRow): number => (e.z === 2 ? 2 : e.group > 12 ? e.group - 10 : e.group);
const main = (rows: readonly ElementRow[]): ElementRow[] => rows.filter((e) => (e.group <= 2 || e.group >= 13) && e.group !== 18 && e.sym !== 'H' && !['Sn', 'Pb'].includes(e.sym));
/** 原子半徑大小：層數多的大；同層，最外層電子少的大。 */
const size = (e: ElementRow): number => e.period * 10 - outer(e);

type Ask = 'big' | 'small' | 'lose' | 'gain';
const ASK: Record<Ask, { q: string; big: boolean; rule: string }> = {
  big: { q: '原子半徑最大', big: true, rule: '往左、往下，原子比較大' },
  small: { q: '原子半徑最小', big: false, rule: '往右、往上，原子比較小' },
  lose: { q: '最容易失去電子（金屬性最強）', big: true, rule: '往左、往下，外層電子離原子核比較遠或被吸得比較鬆，容易失去' },
  gain: { q: '最容易吸引電子（非金屬性最強）', big: false, rule: '往右、往上，原子核對外層電子的吸引比較強' },
};
interface Trend {
  mode: 'pick' | 'order' | 'ion';
  ask: Ask;
  line: 'period' | 'group';
  els: ElementRow[];
}
const ISO: readonly (readonly string[])[] = [['O', 'F', 'Na', 'Mg', 'Al'], ['N', 'O', 'F', 'Na', 'Mg'], ['S', 'Cl', 'K', 'Ca']];
const ionQ = (e: ElementRow): number => (outer(e) <= 3 ? outer(e) : outer(e) - 8);
const ionTex = (e: ElementRow): string => tex(`${e.sym}^${Math.abs(ionQ(e)) === 1 ? '' : Math.abs(ionQ(e))}${ionQ(e) > 0 ? '+' : '-'}`);
const trend = defineGenerator<Trend, ElementRow>({
  skill: SKILL,
  family: 'trend',
  version: 1,
  source: 'table',
  table: 'elements',
  draw(r, level, rows) {
    const m = main(rows);
    if (level === 3 && r.next() < 0.4) {
      const set = r.pick(ISO);
      const syms = some(r, set, 4);
      return { mode: 'ion', ask: r.pick(['big', 'small'] as const), line: 'period', els: syms.map((s) => rows.find((x) => x.sym === s)!) };
    }
    const line = r.pick(['period', 'period', 'group'] as const);
    const key = line === 'period' ? r.pick([2, 3]) : r.pick([1, 2, 17]);
    const pool = m.filter((e) => e[line] === key);
    if (level === 3) {
      // 排序：三個同週期（或同族），再加一個在左下角或右上角的，大小關係仍然確定。
      const three = some(r, pool, 3);
      if (three.length < 3) return null;
      const far = m.filter((e) => !three.includes(e) && three.every((t) => (e.period > t.period && e.group <= t.group) || (e.period < t.period && e.group >= t.group)));
      return { mode: 'order', ask: r.pick(['big', 'small'] as const), line, els: far.length ? [...three, r.pick(far)] : three };
    }
    const n = 4;
    const els = some(r, pool, n);
    return els.length === n ? { mode: 'pick', ask: r.pick(level === 1 ? (['big', 'small'] as const) : (['lose', 'gain'] as const)), line, els } : null;
  },
  fallback: (level, rows) => ({ mode: 'pick', ask: level === 1 ? 'big' : 'lose', line: 'period', els: ['Na', 'Mg', 'S', 'Cl'].map((s) => rows.find((x) => x.sym === s)!) }),
  build(p) {
    const A = ASK[p.ask];
    if (p.mode === 'ion') {
      const list = [...p.els].sort((a, b) => a.z - b.z);
      const best = A.big ? list[0]! : list.at(-1)!;
      const n = best.z - ionQ(best);
      return {
        kind: 'single',
        stem: `下列離子的電子數都一樣。哪一個的**半徑最${A.big ? '大' : '小'}**？`,
        correct: { text: ionTex(best), note: `電子都是 $${n}$ 個，它的質子最${A.big ? '少，拉得最鬆' : '多，拉得最緊'}。` },
        wrong: list.filter((e) => e !== best).map((e) => ({ text: ionTex(e), note: `它有 $${e.z}$ 個質子，比 ${ionTex(best)} 的 $${best.z}$ 個${A.big ? '多，拉得比較緊' : '少，拉得比較鬆'}。`, mistake: 'concept' as const })),
        hints: ['電子數一樣時，要比質子數。', '質子越多，把同樣多的電子拉得越緊，離子越小。', `原子序：${list.map((e) => `${S(e)} $${e.z}$`).join('、')}。`],
        steps: [{ do: `每個離子都有 $${n}$ 個電子`, why: '原子序減去電荷，就是電子數。', skill: ATOM }, { do: `質子最${A.big ? '少' : '多'}的是 ${ionTex(best)}`, why: `質子數由小到大：${list.map((e) => `${ionTex(e)} $${e.z}$`).join('、')}。` }],
        seconds: 45,
      };
    }
    const sorted = [...p.els].sort((a, b) => (A.big ? size(b) - size(a) : size(a) - size(b)));
    const where = p.line === 'period' ? `都在第 $${p.els[0]!.period}$ 週期，電子層數一樣` : `都在第 $${p.els[0]!.group}$ 族，最外層電子數一樣`;
    if (p.mode === 'order')
      return {
        kind: 'order',
        stem: `把下列原子依**原子半徑**由${A.big ? '大到小' : '小到大'}排列。`,
        entries: sorted.map((e) => `${e.name}`),
        hints: ['先寫出每個元素在第幾週期、第幾族。', '電子層數多的比較大；層數一樣時，越往左越大。', p.els.map((e) => `${e.name}：第 $${e.period}$ 週期第 $${e.group}$ 族`).join('；') + '。'],
        steps: [{ do: `找位置：${p.els.map((e) => `${e.name}是第 $${e.period}$ 週期第 $${e.group}$ 族`).join('、')}`, why: '位置決定電子層數和最外層電子數。' }, { do: `由${A.big ? '大到小' : '小到大'}：${sorted.map((e) => e.name).join('、')}`, why: '往下多一層電子，變大；往右質子變多，把同一層電子拉得更緊，變小。' }],
        seconds: 60,
      };
    const best = sorted[0]!;
    return {
      kind: 'single',
      stem: `下列四種元素，哪一個**${A.q}**？`,
      correct: { text: `${best.name} ${S(best)}`, note: `四個${where}。它在最${p.line === 'period' ? (A.big ? '左邊' : '右邊') : A.big ? '下面' : '上面'}。` },
      wrong: sorted.slice(1).map((e) => ({ text: `${e.name} ${S(e)}`, note: `它在${best.name}的${p.line === 'period' ? (A.big ? '右邊' : '左邊') : A.big ? '上面' : '下面'}。${A.rule}。`, mistake: 'concept' as const })),
      hints: ['先找出這四個元素在週期表上的位置：同一列還是同一行？', p.line === 'period' ? '同一週期：電子層數一樣，越往右質子越多，把電子拉得越緊。' : '同一族：越往下電子層數越多，外層電子離原子核越遠。', `原子序由小到大是：${[...p.els].sort((a, b) => a.z - b.z).map((e) => `${S(e)} $${e.z}$`).join('、')}。`],
      steps: [{ do: `找位置：四個${where}`, why: p.line === 'period' ? '同一列只要比左右。' : '同一行只要比上下。' }, { do: `${A.q}的是${best.name} ${S(best)}`, why: `${A.rule}。` }],
      seconds: 35,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'order') {
      const want = candidate.split('|').map((n) => p.els.find((e) => e.name === n)!);
      // 每一對相鄰的都要符合：層數多的大；同層，最外層電子少的大。
      return want.length === p.els.length && want.every((e, i) => {
        if (i === 0) return true;
        const [a, b] = ASK[p.ask].big ? [want[i - 1]!, e] : [e, want[i - 1]!];
        return a.period > b.period || (a.period === b.period && a.group < b.group);
      });
    }
    const c = p.els.find((e) => candidate.includes(`{${e.sym}}`) || untex(candidate).startsWith(`${e.sym}^`));
    if (!c) return false;
    const big = ASK[p.ask].big;
    if (p.mode === 'ion') return p.els.every((e) => e === c || (big ? c.z < e.z : c.z > e.z));
    return p.els.every((e) => e === c || (e.period === c.period ? (big ? c.group < e.group : c.group > e.group) : big ? c.period > e.period : c.period < e.period));
  },
});

interface Pos {
  mode: 'place' | 'alike' | 'pair';
  e: ElementRow;
  others: ElementRow[];
}
const place = (p: number, g: number): string => `第 $${p}$ 週期、第 $${g}$ 族`;
const pairF = (a: ElementRow, b: ElementRow): string => neutral({ f: 'M', q: ionQ(a), name: '', salt: '' }, { f: 'X', q: ionQ(b), name: '', salt: '' }).f;
const position = defineGenerator<Pos, ElementRow>({
  skill: SKILL,
  family: 'position',
  version: 1,
  source: 'table',
  table: 'elements',
  draw(r, level, rows) {
    const low = rows.filter((e) => e.z <= 20);
    if (level === 1) return { mode: 'place', e: r.pick(low.filter((e) => e.z > 2)), others: [] };
    if (level === 2) {
      // 只用同族性質真的很像的族；鈹和同族差很多，不放。
      const close = (x: ElementRow): boolean => [1, 2, 16, 17].includes(x.group) && x.sym !== 'H' && x.sym !== 'Be';
      const e = r.pick(low.filter(close));
      const twins = rows.filter((x) => close(x) && x.group === e.group && x !== e);
      const rest = low.filter((x) => x.group !== e.group && x.z > 2 && (Math.abs(x.z - e.z) <= 2 || x.period === e.period || x.group === 18));
      return twins.length && rest.length >= 3 ? { mode: 'alike', e, others: [r.pick(twins), ...some(r, rest, 3)] } : null;
    }
    const a = r.pick(low.filter((x) => ['Li', 'Na', 'K', 'Mg', 'Ca', 'Al'].includes(x.sym)));
    const b = r.pick(low.filter((x) => ['N', 'O', 'F', 'S', 'Cl'].includes(x.sym)));
    // 氯化鋁不是典型的離子化合物；鈉、鉀的氮化物很不穩定。
    if ((a.sym === 'Al' && b.sym === 'Cl') || (['Na', 'K'].includes(a.sym) && b.sym === 'N')) return null;
    return { mode: 'pair', e: a, others: [b] };
  },
  fallback: (level, rows) => {
    const by = (s: string): ElementRow => rows.find((x) => x.sym === s)!;
    return level === 1 ? { mode: 'place', e: by('Na'), others: [] } : level === 2 ? { mode: 'alike', e: by('Na'), others: [by('K'), by('Mg'), by('Ne'), by('F')] } : { mode: 'pair', e: by('Al'), others: [by('O')] };
  },
  build(p) {
    const cfg = (z: number): string => shells(z).join('、');
    const e = p.e;
    if (p.mode === 'place') {
      const o = shells(e.z).at(-1)!;
      return {
        kind: 'single',
        stem: `某元素的原子序是 $${e.z}$。它在週期表的哪個位置？`,
        correct: { text: place(e.period, e.group), note: `電子排列是 ${cfg(e.z)}：有 $${e.period}$ 層，最外層 $${o}$ 個。` },
        wrong: [
          { text: place(e.period, o === e.group ? e.group + 10 : o), note: o === e.group ? '最外層 $1$ 或 $2$ 個電子，就是第 $1$ 或第 $2$ 族，不用加 $10$。' : `最外層 $3$ 個以上時，族數要加 $10$（中間隔了過渡元素）。`, mistake: 'concept' },
          { text: place(e.period === 1 ? 2 : e.period - 1, e.group), note: '週期數等於電子的層數，再數一次有幾層。', mistake: 'careless' },
          { text: place(e.period + 1, e.group), note: '多算了一層。週期數等於電子的層數。', mistake: 'careless' },
        ],
        hints: ['先把電子一層一層排進去。', '第一層最多 $2$ 個，第二層最多 $8$ 個，第三層先排 $8$ 個。', `$${e.z}$ 個電子排成 ${cfg(e.z)}。層數是週期；最外層決定族。`],
        steps: [{ do: `排電子：${cfg(e.z)}`, why: '中性原子的電子數等於原子序。', skill: ATOM }, { do: `有 $${e.period}$ 層、最外層 $${o}$ 個，在${place(e.period, e.group)}`, why: o > 2 ? '主族元素最外層 $3$ 到 $8$ 個時，族數是最外層電子數加 $10$。' : '最外層 $1$、$2$ 個電子的主族元素在第 $1$、$2$ 族。' }],
        seconds: 40,
      };
    }
    if (p.mode === 'alike') {
      const [t, ...rest] = p.others as [ElementRow, ...ElementRow[]];
      return {
        kind: 'single',
        stem: `某元素的原子序是 $${e.z}$。下列哪一種元素的化學性質和它**最相似**？`,
        correct: { text: `${t.name} ${S(t)}`, note: `兩個都在第 $${e.group}$ 族，最外層都是 $${outer(e)}$ 個電子。` },
        wrong: rest.map((x) => ({ text: `${x.name} ${S(x)}`, note: `它在第 $${x.group}$ 族，最外層有 $${outer(x)}$ 個電子，和題目的元素不同。${x.period === e.period ? '同一週期不代表性質相似。' : ''}`, mistake: 'concept' as const })),
        hints: ['化學性質主要看最外層電子。', '同一族（同一直行）的元素，最外層電子數相同。', `原子序 $${e.z}$ 的電子排列是 ${cfg(e.z)}，它在第 $${e.group}$ 族。`],
        steps: [{ do: `電子排列是 ${cfg(e.z)}，在第 $${e.group}$ 族`, why: '最外層電子數決定族。', skill: ATOM }, { do: `同一族的是${t.name} ${S(t)}`, why: '同族元素的最外層電子數相同，反應的方式就相似。' }],
        seconds: 40,
      };
    }
    const b = p.others[0]!;
    const right = pairF(e, b);
    const [m, n] = [atomsOf(right).M!, atomsOf(right).X!];
    const f = (x: number, y: number): string => tex(`M${x === 1 ? '' : x}X${y === 1 ? '' : y}`);
    return {
      kind: 'single',
      stem: `元素 $\\mathrm{M}$ 的原子序是 $${e.z}$，元素 $\\mathrm{X}$ 的原子序是 $${b.z}$。兩者形成的離子化合物，化學式是哪一個？`,
      correct: { text: tex(right), note: `$\\mathrm{M}$ 形成 $${signed(ionQ(e))}$ 的離子，$\\mathrm{X}$ 形成 $${ionQ(b)}$ 的離子，正負電抵消。` },
      wrong: [
        ...(m !== n ? [{ text: f(n, m), note: '個數寫反了。要讓正電總和等於負電總和。', mistake: 'concept' as const }] : []),
        ...[[1, 1], [1, 2], [2, 1], [2, 3], [1, 3], [3, 2]].filter(([x, y]) => !(x === m && y === n) && !(x === n && y === m)).map(([x, y]) => ({ text: f(x!, y!), note: `正電是 $${ionQ(e) * x!}$、負電是 $${-ionQ(b) * y!}$，不能抵消。`, mistake: 'concept' as const })),
      ],
      hints: ['先排出兩種原子的電子，看最外層各有幾個。', '最外層 $1$ 到 $3$ 個的容易失去，$5$ 到 $7$ 個的容易補到 $8$ 個。', `$\\mathrm{M}$ 的排列是 ${cfg(e.z)}，$\\mathrm{X}$ 的排列是 ${cfg(b.z)}。各帶多少電？`],
      steps: [{ do: `$\\mathrm{M}$（${cfg(e.z)}）失去 $${ionQ(e)}$ 個電子，$\\mathrm{X}$（${cfg(b.z)}）得到 $${-ionQ(b)}$ 個電子`, why: '兩邊都變成和鈍氣一樣的電子排列。', skill: VAL }, { do: `讓正負電抵消，化學式是 ${tex(right)}`, why: `正電 $${ionQ(e)}\\times ${m}$，負電 $${-ionQ(b)}\\times ${n}$，一樣多。`, skill: sid('f.chem.formula') }],
      seconds: 60,
    };
  },
  judge(p, candidate) {
    const sh = shells(p.e.z);
    if (p.mode === 'place') {
      const m = /第 \$(\d+)\$ 週期、第 \$(\d+)\$ 族/.exec(candidate);
      const o = sh.at(-1)!;
      return !!m && Number(m[1]) === sh.length && Number(m[2]) === (o <= 2 ? o : o + 10);
    }
    if (p.mode === 'alike') {
      const c = p.others.find((x) => candidate.includes(`{${x.sym}}`));
      const o = sh.at(-1)!;
      return !!c && c.group === (o <= 2 ? o : o + 10);
    }
    const at = atomsOf(untex(candidate));
    const [a, b] = [sh.at(-1)!, 8 - shells(p.others[0]!.z).at(-1)!];
    const g = (x: number, y: number): number => (y ? g(y, x % y) : x);
    return at.M! * a === at.X! * b && g(at.M!, at.X!) === 1;
  },
});
export const PERIODIC: readonly GeneratorSpec[] = [trend, position];
