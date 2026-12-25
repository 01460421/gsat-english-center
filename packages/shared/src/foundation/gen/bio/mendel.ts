/**
 * f.bio.mendel 遺傳法則與棋盤方格。
 * build 用「每個性狀分開算再相乘」；judge 把親代的配子一種一種配起來數。
 */
import { defineGenerator, type GeneratorSpec, type Rand } from '../../generator';
import { q, qEq, qMul, qText, type Q } from '../../rational';
import { sid } from '../util';
import { calc, level, numFamily, say, val } from './kit';

const SKILL = sid('f.bio.mendel');
const RATIO = sid('f.math.ratio');
const PROB = sid('f.math.fractions');
interface Trait {
  who: string;
  /** 大寫字母；小寫是隱性。 */
  D: string;
  dom: string;
  rec: string;
}
/** 都設定成一對基因、完全顯性；題幹會寫明。同一種生物的性狀要在不同染色體上（果蠅的黑身與殘翅相連，不能放在一起，所以用黑檀色）。 */
const TRAITS: readonly Trait[] = [
  { who: '豌豆', D: 'T', dom: '高莖', rec: '矮莖' },
  { who: '豌豆', D: 'R', dom: '圓形種子', rec: '皺縮種子' },
  { who: '豌豆', D: 'Y', dom: '黃色種子', rec: '綠色種子' },
  { who: '豌豆', D: 'G', dom: '綠色豆莢', rec: '黃色豆莢' },
  { who: '果蠅', D: 'E', dom: '灰身', rec: '黑檀色身體' },
  { who: '果蠅', D: 'N', dom: '長翅', rec: '殘翅' },
  { who: '某種老鼠', D: 'E', dom: '黑毛', rec: '棕毛' },
  { who: '某種老鼠', D: 'H', dom: '短毛', rec: '長毛' },
  { who: '某種花', D: 'A', dom: '紅花', rec: '白花' },
  { who: '某種花', D: 'M', dom: '香花', rec: '無香味的花' },
];
type G = 0 | 1 | 2;
/** 0 隱性同型、1 異型、2 顯性同型。 */
const tex = (t: Trait, g: G): string => (g === 2 ? t.D + t.D : g === 1 ? t.D + t.D.toLowerCase() : t.D.toLowerCase().repeat(2));
/** 配子：每個親代兩個等位基因各一次。 */
const gametes = (g: G): number[] => (g === 2 ? [1, 1] : g === 1 ? [1, 0] : [0, 0]);
const kids = (a: G, b: G): G[] => gametes(a).flatMap((x) => gametes(b).map((y) => (x + y) as G));
const share = (list: G[], want: (g: G) => boolean): Q => q(list.filter(want).length, list.length);

type Want = 'dom' | 'rec' | 'het' | 'homo';
const isWant: Record<Want, (g: G) => boolean> = { dom: (g) => g > 0, rec: (g) => g === 0, het: (g) => g === 1, homo: (g) => g !== 1 };
const wantText = (t: Trait, w: Want): string => (w === 'dom' ? t.dom : w === 'rec' ? t.rec : w === 'het' ? `異型合子（$${tex(t, 1)}$）` : '同型合子');
/** 兩種有變化的交配：Aa×Aa、Aa×aa；加上 AA×Aa 的基因型題。 */
const PROB_OF: Record<string, Record<Want, string>> = {
  '1x1': { dom: '3/4', rec: '1/4', het: '2/4', homo: '2/4' },
  '1x0': { dom: '2/4', rec: '2/4', het: '2/4', homo: '2/4' },
  '2x1': { dom: '4/4', rec: '0/4', het: '2/4', homo: '2/4' },
};
const SQUARE: Record<string, (t: Trait) => string> = {
  '1x1': (t) => `四格是 $${tex(t, 2)}$、$${tex(t, 1)}$、$${tex(t, 1)}$、$${tex(t, 0)}$`,
  '1x0': (t) => `四格是 $${tex(t, 1)}$、$${tex(t, 1)}$、$${tex(t, 0)}$、$${tex(t, 0)}$`,
  '2x1': (t) => `四格是 $${tex(t, 2)}$、$${tex(t, 2)}$、$${tex(t, 1)}$、$${tex(t, 1)}$`,
};
/** 2/4 → 2/(2*2)：分母是兩個親代各兩種配子。 */
const cells = (e: string): string => `${e.split('/')[0]}/(2*2)`;
const fr = (e: string): string => `$\\dfrac{${e.split('/')[0]}}{${e.split('/')[1]}}$`;
const keyOf = (a: G, b: G): string => `${Math.max(a, b)}x${Math.min(a, b)}`;
const CROSSES: Array<[G, G]> = [[1, 1], [1, 0], [0, 1], [2, 1]];
const note = (t: Trait): string => `${t.who}的${t.dom}（$${t.D}$）對${t.rec}（$${t.D.toLowerCase()}$）是顯性，由一對基因控制。`;
/** 有兩種以上結果的問法才考。 */
const drawOne = (r: Rand): { a: G; b: G; w: Want } | null => {
  const [a, b] = r.pick(CROSSES);
  const w = r.pick(['dom', 'rec', 'het', 'homo'] as const);
  const e = PROB_OF[keyOf(a, b)]![w];
  return e === '4/4' || e === '0/4' ? null : { a, b, w };
};
interface One { t: Trait; a: G; b: G; w: Want; N: number }

const probability = numFamily({
  skill: SKILL,
  family: 'cross-chance',
  version: 1,
  levels: [
    level<One>({
      fraction: true,
      draw: (r) => {
        const c = drawOne(r);
        return c && { t: r.pick(TRAITS), ...c, N: 0 };
      },
      fallback: { t: TRAITS[0]!, a: 1, b: 1, w: 'rec', N: 0 },
      ans: (p) => PROB_OF[keyOf(p.a, p.b)]![p.w],
      stem: (p) => `${note(p.t)}讓 $${tex(p.t, p.a)}$ 和 $${tex(p.t, p.b)}$ 交配，一個後代是${wantText(p.t, p.w)}的機率是多少？（用分數表示）`,
      hints: (p) => ['先寫出兩個親代各能產生哪些配子。', '畫四格的棋盤方格，每一格的機會相同。', `${SQUARE[keyOf(p.a, p.b)]!(p.t)}，數一數哪幾格符合。`],
      steps: (p) => [say(SQUARE[keyOf(p.a, p.b)]!(p.t), '兩個親代的配子兩兩配對，每一格的機會相同。'), { do: '數出符合的格數，除以四格', show: { l: cells(PROB_OF[keyOf(p.a, p.b)]![p.w]), op: '=', r: qText(val(PROB_OF[keyOf(p.a, p.b)]![p.w])) }, why: p.w === 'dom' ? `只要有一個 $${p.t.D}$ 就表現${p.t.dom}。` : p.w === 'rec' ? `要兩個都是 $${p.t.D.toLowerCase()}$ 才表現${p.t.rec}。` : '看兩個字母是不是一大一小。', skill: PROB }],
      traps: (p) => [
        [`1-${PROB_OF[keyOf(p.a, p.b)]![p.w]}`, '數成另外一群了，回頭看題目問的是哪一種。', 'misread'],
        ...(p.w === 'het' || p.w === 'homo' ? ([['1/4', '四格裡符合的有兩格，不是一格。', 'concept'], ['3/4', keyOf(p.a, p.b) === '1x1' ? '這是表現顯性的機率，不是基因型的機率。' : '這是兩個異型合子交配時，顯性後代的機率。先看清楚親代。', 'misread']] as const) : keyOf(p.a, p.b) === '1x1' ? ([['1/3', '把 3 比 1 寫成三分之一了。比例的總份數是 4。', 'calculation']] as const) : ([['3/4', '這是兩個異型合子交配時，顯性後代的機率。先看清楚親代。', 'misread'], ['1/4', '這是兩個異型合子交配時，隱性後代的機率。先看清楚親代。', 'misread']] as const)),
      ],
      check: (p, x) => qEq(x, share(kids(p.a, p.b), isWant[p.w])),
      seconds: 40,
    }),
    // 條件：已知表現顯性；或連續兩個。
    level<One & { mode: 'given' | 'twice' }>({
      fraction: true,
      draw: (r) => {
        const t = r.pick(TRAITS);
        const mode = r.pick(['given', 'twice', 'twice'] as const);
        if (mode === 'given') return { t, a: 1, b: 1, w: r.pick(['het', 'homo'] as const), N: 0, mode };
        const c = drawOne(r);
        return c && { t, ...c, N: 0, mode };
      },
      fallback: { t: TRAITS[0]!, a: 1, b: 1, w: 'het', N: 0, mode: 'given' },
      ans: (p) => (p.mode === 'given' ? (p.w === 'het' ? '2/3' : '1/3') : `(${PROB_OF[keyOf(p.a, p.b)]![p.w]})^2`),
      stem: (p) =>
        p.mode === 'given'
          ? `${note(p.t)}兩個 $${tex(p.t, 1)}$ 的親代產生了一個表現**${p.t.dom}**的後代。這個後代是${wantText(p.t, p.w)}的機率是多少？（用分數表示）`
          : `${note(p.t)}讓 $${tex(p.t, p.a)}$ 和 $${tex(p.t, p.b)}$ 交配，產生兩個後代。**兩個都是**${wantText(p.t, p.w)}的機率是多少？（用分數表示）`,
      hints: (p) =>
        p.mode === 'given'
          ? ['題目已經告訴你一件事：它表現顯性。', `先把 $${tex(p.t, 0)}$ 那一格刪掉。`, `剩下 $${tex(p.t, 2)}$、$${tex(p.t, 1)}$、$${tex(p.t, 1)}$ 三格。`]
          : ['先算一個後代的機率。', '第一個後代的結果，不影響第二個。', `一個後代的機率是 ${fr(PROB_OF[keyOf(p.a, p.b)]![p.w])}，兩個都要發生就相乘。`],
      steps: (p) =>
        p.mode === 'given'
          ? [say(`表現${p.t.dom}，所以不可能是 $${tex(p.t, 0)}$，四格只剩三格`, '已知的條件會縮小範圍。'), { do: '在剩下的三格裡數', show: { l: `(${p.w === 'het' ? 2 : 1})/(4-1)`, op: '=', r: p.w === 'het' ? '2/3' : '1/3' }, why: `三格是一個 $${tex(p.t, 2)}$ 和兩個 $${tex(p.t, 1)}$。`, skill: PROB }]
          : [say(`一個後代的機率是 ${fr(PROB_OF[keyOf(p.a, p.b)]![p.w])}`, `${SQUARE[keyOf(p.a, p.b)]!(p.t)}。`), { do: '兩個後代互不影響，相乘', show: { l: `(${PROB_OF[keyOf(p.a, p.b)]![p.w]})*(${PROB_OF[keyOf(p.a, p.b)]![p.w]})`, op: '=', r: qText(val(`(${PROB_OF[keyOf(p.a, p.b)]![p.w]})^2`)) }, why: '每次受精都重新分配一次基因。', skill: PROB }],
      traps: (p) =>
        p.mode === 'given'
          ? [[p.w === 'het' ? '2/4' : '1/4', '還是用四格算。題目已經說它表現顯性，要先刪掉隱性那一格。', 'misread'], [p.w === 'het' ? '1/3' : '2/3', '兩種基因型的格數弄反了。', 'careless']]
          : [[PROB_OF[keyOf(p.a, p.b)]![p.w], '這是一個後代的機率，兩個都要符合還要再乘一次。', 'misread'], [`(${PROB_OF[keyOf(p.a, p.b)]![p.w]})*2`, '用加的了。兩件事都要發生是相乘。', 'concept']],
      check: (p, x) => {
        const list = kids(p.a, p.b);
        if (p.mode === 'given') return qEq(x, share(list.filter(isWant.dom), isWant[p.w]));
        const pairs = list.flatMap((u) => list.map((v) => [u, v] as const));
        return qEq(x, q(pairs.filter(([u, v]) => isWant[p.w](u) && isWant[p.w](v)).length, pairs.length));
      },
      seconds: 60,
    }),
    level<Two>({
      fraction: true,
      draw: drawTwo,
      fallback: { s: TRAITS[1]!, t: TRAITS[2]!, a: [1, 1], b: [1, 1], w: ['dom', 'rec'], N: 0 },
      ans: (p) => twoExpr(p),
      stem: (p) => `${twoNote(p)}讓 $${tex(p.s, p.a[0])}${tex(p.t, p.a[1])}$ 和 $${tex(p.s, p.b[0])}${tex(p.t, p.b[1])}$ 交配，一個後代同時是「${wantText(p.s, p.w[0])}、${wantText(p.t, p.w[1])}」的機率是多少？（用分數表示）`,
      hints: twoHints,
      steps: (p) => [...twoSteps(p), { do: '兩對基因互不影響，相乘', show: { l: twoExpr(p), op: '=', r: qText(val(twoExpr(p))) }, why: '兩對基因在不同的染色體上，獨立分配。', skill: PROB }],
      traps: (p) => [[oneExpr(p, 0), `只算了${p.s.dom}與${p.s.rec}這一對，另一對也要符合。`, 'misread'], [oneExpr(p, 1), `只算了${p.t.dom}與${p.t.rec}這一對，另一對也要符合。`, 'misread'], ...(qEq(val(`${oneExpr(p, 0)}+${oneExpr(p, 1)}`), q(1)) ? [] : ([[`${oneExpr(p, 0)}+${oneExpr(p, 1)}`, '用加的了。兩個性狀要同時符合，是相乘。', 'concept']] as const))],
      check: (p, x) => qEq(x, twoShare(p)),
      seconds: 90,
    }),
  ],
});

interface Two { s: Trait; t: Trait; a: [G, G]; b: [G, G]; w: [Want, Want]; N: number }
function drawTwo(r: Rand): Two | null {
  const s = r.pick(TRAITS);
  const mates = TRAITS.filter((x) => x.who === s.who && x.D !== s.D);
  const t = r.pick(mates);
  const [u, v] = [drawOne(r), drawOne(r)];
  if (!u || !v || (u.w !== 'dom' && u.w !== 'rec') || (v.w !== 'dom' && v.w !== 'rec')) return null;
  return { s, t, a: [u.a, v.a], b: [u.b, v.b], w: [u.w, v.w], N: 0 };
}
function twoNote(p: Two): string {
  return `${p.s.who}的${p.s.dom}（$${p.s.D}$）對${p.s.rec}（$${p.s.D.toLowerCase()}$）是顯性，${p.t.dom}（$${p.t.D}$）對${p.t.rec}（$${p.t.D.toLowerCase()}$）是顯性，兩對基因獨立分配。`;
}
const oneExpr = (p: Two, i: 0 | 1): string => PROB_OF[keyOf(p.a[i], p.b[i])]![p.w[i]];
const twoExpr = (p: Two): string => `(${oneExpr(p, 0)})*(${oneExpr(p, 1)})`;
function twoHints(p: Two): [string, string, string] {
  return ['一次只看一對基因，先不要畫十六格。', '兩對基因獨立分配，各自算完再相乘。', `先看 $${tex(p.s, p.a[0])}$ 和 $${tex(p.s, p.b[0])}$，四格裡有幾格是${wantText(p.s, p.w[0])}；另一對照做。`];
}
function twoSteps(p: Two): ReturnType<typeof say>[] {
  return [say(`第一對 $${tex(p.s, p.a[0])}\\times ${tex(p.s, p.b[0])}$：${wantText(p.s, p.w[0])}的機率是 ${fr(oneExpr(p, 0))}`, `${SQUARE[keyOf(p.a[0], p.b[0])]!(p.s)}。`), say(`第二對 $${tex(p.t, p.a[1])}\\times ${tex(p.t, p.b[1])}$：${wantText(p.t, p.w[1])}的機率是 ${fr(oneExpr(p, 1))}`, `${SQUARE[keyOf(p.a[1], p.b[1])]!(p.t)}。`)];
}
/** 十六格一格一格數。 */
function twoShare(p: Two): Q {
  const sq = gametes(p.a[0]).flatMap((x) => gametes(p.a[1]).flatMap((y) => gametes(p.b[0]).flatMap((u) => gametes(p.b[1]).map((v) => [(x + u) as G, (y + v) as G] as const))));
  return q(sq.filter(([g, h]) => isWant[p.w[0]](g) && isWant[p.w[1]](h)).length, sq.length);
}

const expected = numFamily({
  skill: SKILL,
  family: 'expected-count',
  version: 1,
  levels: [
    level<One>({
      draw: (r) => {
        const c = drawOne(r);
        return c && { t: r.pick(TRAITS), ...c, N: 4 * r.int(10, 100) };
      },
      fallback: { t: TRAITS[0]!, a: 1, b: 1, w: 'rec', N: 80 },
      ans: (p) => `${p.N}*(${PROB_OF[keyOf(p.a, p.b)]![p.w]})`,
      stem: (p) => `${note(p.t)}讓 $${tex(p.t, p.a)}$ 和 $${tex(p.t, p.b)}$ 交配，得到 $${p.N}$ 個後代。理論上大約有幾個是${wantText(p.t, p.w)}？`,
      hints: (p) => ['先求一個後代符合的機率。', '畫四格，數出符合的格數。', `符合的占四格中的 $${val(`4*${PROB_OF[keyOf(p.a, p.b)]![p.w]}`).n}$ 格，再乘總數 $${p.N}$。`],
      steps: (p) => [say(`${SQUARE[keyOf(p.a, p.b)]!(p.t)}，符合的機率是 ${fr(PROB_OF[keyOf(p.a, p.b)]![p.w])}`, '每一格的機會相同。'), calc('總數乘機率', `${p.N}*(${PROB_OF[keyOf(p.a, p.b)]![p.w]})`, '這是理論值，實際數目會有一點出入。', undefined, RATIO)],
      traps: (p) => [[`${p.N}*(1-${PROB_OF[keyOf(p.a, p.b)]![p.w]})`, '算成另外一群的數目了。', 'misread'], ...(p.w === 'het' || p.w === 'homo' ? ([[`${p.N}/4`, '符合的有兩格，不是一格。', 'concept']] as const) : p.w === 'rec' ? ([[`${p.N}/3`, '把 3 比 1 當成三分之一。總份數是 4。', 'calculation']] as const) : [])],
      check: (p, x) => qEq(x, qMul(q(p.N), share(kids(p.a, p.b), isWant[p.w]))),
      seconds: 45,
    }),
    // 給隱性後代的數目，回推總數或顯性的數目。
    level<{ t: Trait; k: number; back: boolean }>({
      draw: (r) => ({ t: r.pick(TRAITS), k: r.int(8, 90), back: r.pick([true, false]) }),
      fallback: { t: TRAITS[0]!, k: 20, back: true },
      ans: (p) => (p.back ? `${p.k}*4` : `${p.k}*3*(2/3)`),
      stem: (p) => `${note(p.t)}兩個外表都是${p.t.dom}的親代交配，後代中${p.t.rec}的有 $${p.k}$ 個，而且比例符合理論值。${p.back ? '後代一共大約有幾個？' : `後代中**異型合子**（$${tex(p.t, 1)}$）大約有幾個？`}`,
      hints: (p) => [`親代外表都是${p.t.dom}，卻生出${p.t.rec}，親代的基因型是什麼？`, `兩個親代都帶一個 $${p.t.D.toLowerCase()}$，畫出四格。`, `$${tex(p.t, 0)}$ 占一格，就是 $${p.k}$ 個；再看題目問的占幾格。`],
      steps: (p) => [say(`後代有 $${tex(p.t, 0)}$，所以兩個親代都是 $${tex(p.t, 1)}$`, `隱性後代的兩個小寫字母，各來自一個親代。`), p.back ? calc('隱性占四格中的一格，總數是它的四倍', `${p.k}*4`, '每一格代表的數目相同。', undefined, RATIO) : calc('異型合子占兩格，是隱性那一格的兩倍', `${p.k}*2`, `四格是 $${tex(p.t, 2)}$、$${tex(p.t, 1)}$、$${tex(p.t, 1)}$、$${tex(p.t, 0)}$。`, undefined, RATIO)],
      traps: (p) => [[`${p.k}*3`, `這是${p.t.dom}後代的總數。`, 'misread'], ...(p.back ? ([[`${p.k}*2`, '親代不是一個異型、一個隱性；題目說兩個外表都是顯性。', 'misread']] as const) : ([[`${p.k}`, '異型合子有兩格，不是一格。', 'concept']] as const))],
      // 用棋盤的四格反推：每一格代表 k 個，數出符合的格數。
      check: (p, x) => {
        const list = kids(1, 1);
        const unit = q(p.k, list.filter(isWant.rec).length);
        return qEq(x, qMul(unit, q(p.back ? list.length : list.filter(isWant.het).length)));
      },
      seconds: 65,
    }),
    level<Two>({
      draw: (r) => {
        const d = drawTwo(r);
        return d && { ...d, N: 16 * r.int(5, 50) };
      },
      fallback: { s: TRAITS[1]!, t: TRAITS[2]!, a: [1, 1], b: [1, 1], w: ['dom', 'rec'], N: 160 },
      ans: (p) => `${p.N}*${twoExpr(p)}`,
      stem: (p) => `${twoNote(p)}讓 $${tex(p.s, p.a[0])}${tex(p.t, p.a[1])}$ 和 $${tex(p.s, p.b[0])}${tex(p.t, p.b[1])}$ 交配，得到 $${p.N}$ 個後代。理論上「${wantText(p.s, p.w[0])}、${wantText(p.t, p.w[1])}」的大約有幾個？`,
      hints: twoHints,
      steps: (p) => [...twoSteps(p), calc('總數乘上兩個機率', `${p.N}*${twoExpr(p)}`, '兩對基因獨立分配，機率相乘。', undefined, RATIO)],
      traps: (p) => [[`${p.N}*(${oneExpr(p, 0)})`, '只考慮了第一對基因，第二對也要符合。', 'misread'], [`${p.N}*(${oneExpr(p, 1)})`, '只考慮了第二對基因，第一對也要符合。', 'misread']],
      check: (p, x) => qEq(x, qMul(q(p.N), twoShare(p))),
      seconds: 95,
    }),
  ],
});

/** 由後代數目推親代。第 1 級剛好符合比例，第 2 級有一點出入，第 3 級看兩對基因。 */
type Duo = [number, number, number, number];
interface Infer {
  t: Trait;
  /** 第 3 級的另一對；其他級是 null。 */
  s: Trait | null;
  /** 第 1、2 級：顯性、隱性；第 3 級：四種外表（兩顯、第一對顯、第二對顯、兩隱）。 */
  seen: number[];
  cross: string;
}
/** 選項比對不分大小寫，所以字母後面要加說明，才不會把 TT 和 Tt 當成同一個。 */
const CROSS_TEXT: Record<string, (t: Trait) => string> = {
  '1x1': (t) => `$${tex(t, 1)}\\times ${tex(t, 1)}$（兩個都是異型）`,
  '1x0': (t) => `$${tex(t, 1)}\\times ${tex(t, 0)}$（異型配隱性）`,
  '2x0': (t) => `$${tex(t, 2)}\\times ${tex(t, 0)}$（顯性同型配隱性）`,
  '0x0': (t) => `$${tex(t, 0)}\\times ${tex(t, 0)}$（兩個都是隱性）`,
};
const PAIRS: Record<string, [G, G]> = { '1x1': [1, 1], '1x0': [1, 0], '2x0': [2, 0], '0x0': [0, 0] };
/** 第 3 級的四組親代：[甲的兩對, 乙的兩對]。 */
const DUO: Record<string, [[G, G], [G, G]]> = { both: [[1, 1], [1, 1]], test: [[1, 1], [0, 0]], first: [[1, 1], [1, 0]], second: [[1, 1], [0, 1]] };
const DUO_TEXT: Record<string, string> = { both: '兩個親代的兩對基因都是異型', test: '一個兩對都是異型，另一個兩對都是隱性', first: '一個兩對都是異型；另一個只有第一對是異型，第二對是隱性', second: '一個兩對都是異型；另一個只有第二對是異型，第一對是隱性' };
const DUO_RATIO: Record<string, string> = { both: '9：3：3：1', test: '1：1：1：1', first: '3：3：1：1', second: '3：1：3：1' };
/** 16 格裡四種外表各幾格，一格一格數。 */
function duoCells(k: string): Duo {
  const [a, b] = DUO[k]!;
  const out: Duo = [0, 0, 0, 0];
  for (const x of gametes(a[0])) for (const y of gametes(a[1])) for (const u of gametes(b[0])) for (const v of gametes(b[1])) out[(x + u > 0 ? 0 : 2) + (y + v > 0 ? 0 : 1)]!++;
  return out;
}
const infer = defineGenerator<Infer>({
  skill: SKILL,
  family: 'infer-parents',
  version: 3,
  source: 'calc',
  draw(r, l) {
    const t = r.pick(TRAITS);
    if (l === 3) {
      const s = r.pick(TRAITS.filter((x) => x.who === t.who && x.D !== t.D));
      const cross = r.pick(['both', 'test', 'first', 'second']);
      const unit = r.int(6, 40);
      return { t, s, seen: duoCells(cross).map((n) => n * unit + r.int(-Math.floor(unit / 6), Math.floor(unit / 6))), cross };
    }
    const cross = r.pick(['1x1', '1x0']);
    const unit = l === 1 ? r.int(2, 30) * 10 : r.int(12, 90);
    const off = l === 1 ? 0 : r.nonzero(-Math.max(1, Math.floor(unit / 12)), Math.max(1, Math.floor(unit / 12)));
    return { t, s: null, cross, seen: cross === '1x1' ? [unit * 3 + off, unit - off] : [unit * 2 + off, unit * 2 - off] };
  },
  fallback: (l) => (l === 3 ? { t: TRAITS[1]!, s: TRAITS[2]!, seen: [90, 30, 30, 10], cross: 'both' } : { t: TRAITS[0]!, s: null, seen: [60, 20], cross: '1x1' }),
  build(p, l) {
    const { t, s } = p;
    const n = t.who === '果蠅' || t.who === '某種老鼠' ? '隻' : '個';
    if (s) {
      const [a, b, c, d] = p.seen as Duo;
      const one = (x: Trait, dom: number, rec: number): string => `${x.dom} $${dom}$ ${n}、${x.rec} $${rec}$ ${n}，大約是 $${dom > 2 * rec ? '3:1' : '1:1'}$`;
      return {
        kind: 'single',
        stem: `${t.who}的${t.dom}對${t.rec}是顯性（第一對），${s.dom}對${s.rec}是顯性（第二對），兩對基因獨立分配。同一組親代交配很多次，後代合計：\n\n- ${t.dom}、${s.dom}：$${a}$ ${n}\n- ${t.dom}、${s.rec}：$${b}$ ${n}\n- ${t.rec}、${s.dom}：$${c}$ ${n}\n- ${t.rec}、${s.rec}：$${d}$ ${n}\n\n親代最可能是哪一組？`,
        correct: { text: DUO_TEXT[p.cross]!, note: `理論上四種外表的比是 ${DUO_RATIO[p.cross]!}，和題目最接近。` },
        wrong: Object.keys(DUO).filter((k) => k !== p.cross).map((k) => ({ text: DUO_TEXT[k]!, note: `這一組的四種外表是 ${DUO_RATIO[k]!}，和題目的數目差很多。`, mistake: 'concept' as const })),
        hints: ['一次只看一對：先不管第二對，把第一對的顯性、隱性各加起來。', '一對基因裡，$3:1$ 表示兩個親代都是異型；$1:1$ 表示一個異型、一個隱性。', `第一對是 $${a + b}$ 比 $${c + d}$，第二對是 $${a + c}$ 比 $${b + d}$。`],
        steps: [
          say(`只看第一對：${one(t, a + b, c + d)}`, '把另一個性狀不同的加在一起。'),
          { do: `只看第二對：${one(s, a + c, b + d)}`, show: { l: `${a + c}/${b + d}`, op: '~=', r: a + c > 2 * (b + d) ? '3' : '1', tol: '0.9' }, why: '實際數目會有一點出入，看最接近哪一種。', skill: RATIO },
          say(`$3:1$ 是兩個都異型，$1:1$ 是異型配隱性，所以是：${DUO_TEXT[p.cross]!}`, '兩對各自推完，再合起來。'),
        ],
        seconds: 95,
      };
    }
    const [dom, rec] = p.seen as [number, number];
    const near = p.cross === '1x1' ? 3 : 1;
    const why: Record<string, string> = {
      '1x1': `四格中有三格表現${t.dom}，比例大約是 3：1。`,
      '1x0': `四格中有兩格表現${t.dom}，比例大約是 1：1。`,
      '2x0': `後代全部是 $${tex(t, 1)}$，不會出現${t.rec}。`,
      '0x0': `後代全部是${t.rec}，不會出現${t.dom}。`,
    };
    const label = (k: string): string => CROSS_TEXT[k]!(t);
    return {
      kind: 'single',
      stem: `${note(t)}同一組親代交配很多次，後代合計有${t.dom} $${dom}$ ${n}、${t.rec} $${rec}$ ${n}。親代最可能是哪一組？`,
      correct: { text: label(p.cross), note: why[p.cross]! },
      wrong: Object.keys(PAIRS).filter((k) => k !== p.cross).map((k) => ({ text: label(k), note: why[k]!, mistake: 'concept' as const })),
      hints: ['先看兩種後代的數目大約是幾比幾。', `${t.rec}的後代有兩個小寫字母，兩個親代各給一個。`, `把 $${dom}$ 除以 $${rec}$，看比較接近 $3$ 還是 $1$。`],
      steps: [
        say(`有${t.rec}的後代，所以兩個親代都至少帶一個 $${t.D.toLowerCase()}$`, '隱性後代的兩個基因，各來自一個親代。'),
        { do: `算兩種後代的比，${l === 1 ? '正好是' : '接近'} $${near}$ 比 $1$`, show: { l: `${dom}/${rec}`, op: '~=', r: String(near), tol: '0.6' }, why: '實際數目會有一點出入，看最接近哪一種。', skill: RATIO },
        say(`所以是：${label(p.cross)}`, why[p.cross]),
      ],
      seconds: 50,
    };
  },
  // 每一種交配都用棋盤算出理論數目，正解是和實際數目差最少的那一種。
  judge(p, candidate) {
    const total = p.seen.reduce((a, b) => a + b, 0);
    if (p.s) {
      const gap = (k: string): number => duoCells(k).reduce((sum, n, i) => sum + Math.abs((n / 16) * total - p.seen[i]!), 0);
      return candidate === DUO_TEXT[Object.keys(DUO).reduce((a, b) => (gap(b) < gap(a) ? b : a))];
    }
    const gap = (k: string): number => Math.abs((kids(...PAIRS[k]!).filter(isWant.dom).length / 4) * total - p.seen[0]!);
    return candidate === CROSS_TEXT[Object.keys(PAIRS).reduce((a, b) => (gap(b) < gap(a) ? b : a))]!(p.t);
  },
});

export const MENDEL: readonly GeneratorSpec[] = [probability, expected, infer];
