/** f.math.trig-ratio 直角三角形的三角比。judge 用畢氏定理或正弦定理的比，不用三角比的定義重算。 */
import type { Claim } from '../../expr';
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qDiv, qEq, qMul, qSub, qTex, qText, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { TRIPLES, close, ratioClaim, rootExpr, tex, texNum, val } from './kit-b';

const SKILL = sid('f.math.trig-ratio');
const PYTH = sid('f.math.pythagoras');
const SIM = sid('f.math.similarity');

type Fn = 'sin' | 'cos' | 'tan';
type Side = 'opp' | 'adj' | 'hyp';
const FNS: readonly Fn[] = ['sin', 'cos', 'tan'];
const PART: Record<Fn, readonly [Side, Side]> = { sin: ['opp', 'hyp'], cos: ['adj', 'hyp'], tan: ['opp', 'adj'] };
const ZH: Record<Side, string> = { opp: '對邊', adj: '鄰邊', hyp: '斜邊' };
const NAMES = ['ABC', 'PQR', 'DEF'] as const;
/** 直角在第三個頂點，看第一個頂點的角。 */
const sideName = (name: string, s: Side): string => (s === 'opp' ? name[1]! + name[2]! : s === 'adj' ? name[0]! + name[2]! : name[0]! + name[1]!);
const other = (a: Side, b: Side): Side => (['opp', 'adj', 'hyp'] as const).find((s) => s !== a && s !== b)!;
const squareStep = (s: Record<Side, number>, find: Side, why: string): Step => {
  const [a, b] = find === 'hyp' ? (['opp', 'adj'] as const) : (['hyp', find === 'opp' ? 'adj' : 'opp'] as const);
  return { do: `用畢氏定理求出${ZH[find]}是 $${s[find]}$`, show: val(`sqrt(${s[a]}^2${find === 'hyp' ? '+' : '-'}${s[b]}^2)`, String(s[find])), why, skill: PYTH };
};

interface Read {
  name: string;
  opp: number;
  adj: number;
  hyp: number;
  fn: Fn;
  /** 第 2 級：哪一邊沒給。第 3 級：給的是哪一個三角比。 */
  hide?: Side;
  given?: Fn;
}
const readRatio = defineGenerator<Read>({
  skill: SKILL,
  family: 'read-ratio',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const [a, b, c] = r.pick(TRIPLES);
    const flip = r.next() < 0.5;
    const k = level === 3 ? 1 : r.int(1, c > 30 ? 2 : 4);
    const base = { name: r.pick(NAMES), opp: (flip ? b : a) * k, adj: (flip ? a : b) * k, hyp: c * k, fn: r.pick(FNS) };
    if (level === 1) return base;
    // 沒給的那一邊一定要用到，不然和第 1 級一樣。
    if (level === 2) return { ...base, hide: r.pick(PART[base.fn]) };
    const given = r.pick(FNS.filter((f) => f !== base.fn));
    return { ...base, given };
  },
  fallback: (level) => ({ name: 'ABC', opp: 5, adj: 12, hyp: 13, fn: 'sin', ...(level === 2 ? { hide: 'hyp' as const } : level === 3 ? { given: 'tan' as const } : {}) }),
  build(p, level) {
    const angle = p.name[0]!;
    const [top, bottom] = PART[p.fn];
    const ans = q(p[top], p[bottom]);
    const say = (s: Side): string => `$${sideName(p.name, s)}=${p[s]}$`;
    const shown = (['opp', 'adj', 'hyp'] as const).filter((s) => s !== p.hide);
    const right = `直角三角形 $${p.name}$ 中，$\\angle ${p.name[2]}=90^\\circ$`;
    const [gTop, gBottom] = p.given ? PART[p.given] : [top, bottom];
    const stem = p.given
      ? `${right}，$\\${p.given} ${angle}=\\dfrac{${p[gTop]}}{${p[gBottom]}}$。$\\${p.fn} ${angle}$ 等於多少？（可以填分數）`
      : `${right}，${shown.map(say).join('、')}。$\\${p.fn} ${angle}$ 等於多少？（可以填分數）`;
    const missing = p.given ? other(gTop, gBottom) : p.hide;
    const steps: Step[] = [];
    if (p.given) steps.push({ do: `把 $\\${p.given} ${angle}$ 畫成邊長：${ZH[gTop]}取 $${p[gTop]}$、${ZH[gBottom]}取 $${p[gBottom]}$`, why: '三角比只看邊長的比，所以可以選最好算的那一個三角形。', skill: SIM });
    else steps.push({ do: `從角 $${angle}$ 看：對邊是 $${sideName(p.name, 'opp')}$，鄰邊是 $${sideName(p.name, 'adj')}$，斜邊是 $${sideName(p.name, 'hyp')}$`, why: '對邊不碰到這個角；斜邊在直角的對面。' });
    if (missing) steps.push(squareStep(p, missing, '有一邊還不知道，先用另外兩邊算出來。'));
    steps.push({ do: `$\\${p.fn} ${angle}$ 是${ZH[top]}除以${ZH[bottom]}，等於 $${qTex(ans)}$`, show: ratioClaim(p[top], p[bottom]), why: `代入${ZH[top]} $${p[top]}$、${ZH[bottom]} $${p[bottom]}$。` });
    const swap: Record<Side, Side> = { opp: 'adj', adj: 'opp', hyp: 'hyp' };
    return {
      kind: 'number',
      stem,
      answer: qText(ans),
      traps: numberTraps(ans, [
        { v: q(p[swap[top]], p[swap[bottom]]), note: `把對邊和鄰邊看反了。從角 $${angle}$ 看，碰得到這個角、又不是斜邊的那一邊才是鄰邊。`, mistake: 'concept' },
        { v: q(p[bottom], p[top]), note: `分子和分母放反了：$\\${p.fn}$ 是${ZH[top]}除以${ZH[bottom]}。`, mistake: 'concept' },
        ...(p.fn === 'tan' ? [{ v: q(p.opp, p.hyp), note: '這是對邊除以斜邊，是 $\\sin$。$\\tan$ 的分母是鄰邊。', mistake: 'concept' as const }] : [{ v: q(p.opp, p.adj), note: '這是對邊除以鄰邊，是 $\\tan$。$\\sin$、$\\cos$ 的分母都是斜邊。', mistake: 'concept' as const }]),
        ...(p.given ? [{ v: q(p[gTop], p[gBottom]), note: `這是題目給的 $\\${p.given} ${angle}$，還沒換成 $\\${p.fn} ${angle}$。`, mistake: 'misread' as const }] : []),
      ]),
      hints: [
        p.given ? `先看題目給的 $\\${p.given}$ 說的是哪兩邊的比。` : `先找到角 $${angle}$，再看哪一邊在它的對面。`,
        `$\\${p.fn}$ 是${ZH[top]}除以${ZH[bottom]}。`,
        missing ? `${ZH[missing]}可以用畢氏定理算出來，是 $${p[missing]}$，接著只差寫成分數。` : `${ZH[top]}是 $${p[top]}$，接著找出${ZH[bottom]}放到分母。`,
      ],
      steps,
      seconds: level === 1 ? 30 : level === 2 ? 50 : 70,
    };
  },
  // 三角比之間一定滿足的關係：sin²＋cos²＝1、tan²＋1＝(1/cos)²。候選值要滿足它，而不是再除一次。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v || v.n <= 0n) return false;
    const sq = qMul(v, v);
    const of = (a: number, b: number): Q => qMul(q(a, b), q(a, b));
    if (p.fn === 'tan') return qEq(qAdd(sq, q(1)), of(p.hyp, p.adj));
    return qEq(qSub(q(1), sq), p.fn === 'sin' ? of(p.adj, p.hyp) : of(p.opp, p.hyp));
  },
});

interface Find {
  name: string;
  /** 三角比的最簡分數與它的函數。 */
  fn: Fn;
  num: number;
  den: number;
  known: Side;
  ask: Side;
  s: Record<Side, number>;
}
const findSide = defineGenerator<Find>({
  skill: SKILL,
  family: 'find-side',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const [a, b, c] = r.pick(TRIPLES);
    const flip = r.next() < 0.5;
    const k = r.int(2, c > 30 ? 3 : 9);
    const m = { opp: flip ? b : a, adj: flip ? a : b, hyp: c };
    const s = { opp: m.opp * k, adj: m.adj * k, hyp: m.hyp * k };
    const fn = r.pick(FNS);
    const [top, bottom] = PART[fn];
    // 1：知道分母求分子；2：知道分子求分母；3：求的是比值裡沒有的那一邊。
    const third = other(top, bottom);
    const known = level === 1 ? bottom : level === 2 ? top : r.pick([top, bottom]);
    return { name: r.pick(NAMES), fn, num: m[top], den: m[bottom], known, ask: level === 1 ? top : level === 2 ? bottom : third, s };
  },
  fallback: (level) => ({ name: 'ABC', fn: 'sin', num: 3, den: 5, known: level === 1 ? 'hyp' : 'opp', ask: level === 1 ? 'opp' : level === 2 ? 'hyp' : 'adj', s: { opp: 12, adj: 16, hyp: 20 } }),
  build(p, level) {
    const angle = p.name[0]!;
    const [top, bottom] = PART[p.fn];
    const ratio = `\\dfrac{${p.num}}{${p.den}}`;
    const ans = q(p.s[p.ask]);
    const nm = (s: Side): string => sideName(p.name, s);
    const mid = p.known === top ? bottom : top;
    // 比例式：分子邊／分母邊＝num/den；x 是還不知道的那一邊。
    const x = String(p.s[mid]);
    const eq: Claim = p.known === bottom ? val(`x/${p.s[bottom]}`, `${p.num}/${p.den}`, { at: { x } }) : val(`${p.s[top]}/x`, `${p.num}/${p.den}`, { at: { x } });
    const solved: Claim = val('x', p.known === bottom ? `${p.s[bottom]}*${p.num}/${p.den}` : `${p.s[top]}*${p.den}/${p.num}`, { at: { x }, ...(p.known === bottom && { iff: { l: eq.l, op: '=' as const, r: eq.r } }) });
    const steps: Step[] = [
      { do: `$\\${p.fn} ${angle}$ 是${ZH[top]}除以${ZH[bottom]}。設 $${nm(mid)}=x$，寫成比例`, show: eq, why: `$${nm(p.known)}=${p.s[p.known]}$ 是角 $${angle}$ 的${ZH[p.known]}。` },
      { do: `解出 $x=${x}$，也就是 $${nm(mid)}=${x}$`, show: solved, why: p.known === bottom ? '兩邊都乘分母。' : '未知數在分母，先交叉相乘再除。', skill: sid('f.math.ratio') },
    ];
    if (level === 3) steps.push(squareStep(p.s, p.ask, `要的是 $${nm(p.ask)}$，它不在 $\\${p.fn}$ 裡，所以再用一次畢氏定理。`));
    const k = q(p.s[p.known]);
    const rat = q(p.num, p.den);
    return {
      kind: 'number',
      stem: `直角三角形 $${p.name}$ 中，$\\angle ${p.name[2]}=90^\\circ$，$\\${p.fn} ${angle}=${ratio}$，$${nm(p.known)}=${p.s[p.known]}$。$${nm(p.ask)}$ 等於多少？`,
      answer: qText(ans),
      traps: numberTraps(ans, [
        { v: p.known === bottom ? qDiv(k, rat) : qMul(k, rat), note: `乘除弄反了。先寫成比例式 $\\dfrac{\\text{${ZH[top]}}}{\\text{${ZH[bottom]}}}=${ratio}$，再看 $${nm(p.known)}$ 在上面還是下面。`, mistake: 'concept', skill: sid('f.math.ratio') },
        ...(level === 3 ? [{ v: q(p.s[mid]), note: `這是 $${nm(mid)}$。題目問的是 $${nm(p.ask)}$，還要再用一次畢氏定理。`, mistake: 'misread' as const }] : [{ v: q(p.s[other(top, bottom)]), note: `這是${ZH[other(top, bottom)]}的長度，題目問的是${ZH[p.ask]}。`, mistake: 'misread' as const }]),
        { v: q(p.ask === top ? p.num : p.ask === bottom ? p.den : 0), note: '分數裡的數字只是比，不是真正的邊長。真正的三角形是它放大之後的樣子。', mistake: 'concept', skill: SIM },
      ]).filter((t) => t.value !== '0'),
      hints: [
        `先看 $${nm(p.known)}$ 是角 $${angle}$ 的對邊、鄰邊還是斜邊。`,
        `$\\${p.fn} ${angle}$ 是${ZH[top]}除以${ZH[bottom]}，把知道的邊放進去寫成比例。`,
        level === 3 ? `先由比例得到 $${nm(mid)}$ 是 $${x}$，再用畢氏定理求另一邊。` : p.known === bottom ? `比例式兩邊都乘 $${p.s[bottom]}$，就剩下要求的那一邊。` : `交叉相乘之後，兩邊都除以 $${p.num}$。`,
      ],
      steps,
      seconds: level === 1 ? 40 : level === 2 ? 50 : 80,
    };
  },
  // 兩邊確定之後，第三邊由畢氏定理決定；再看題目的三角比成不成立。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v || v.n <= 0n) return false;
    const sq: Partial<Record<Side, Q>> = { [p.known]: q(p.s[p.known] ** 2), [p.ask]: qMul(v, v) };
    const miss = other(p.known, p.ask);
    sq[miss] = miss === 'hyp' ? qAdd(sq.opp!, sq.adj!) : qSub(sq.hyp!, sq[miss === 'opp' ? 'adj' : 'opp']!);
    if (sq[miss].n <= 0n) return false;
    const [top, bottom] = PART[p.fn];
    return qEq(qMul(sq[top]!, q(p.den ** 2)), qMul(sq[bottom]!, q(p.num ** 2)));
  },
});

type Root = readonly [Q, number];
interface Special {
  deg: 30 | 45 | 60;
  known: Side;
  ask: Side;
  v: number;
  /** 第 3 級的情境。 */
  scene: number;
}
/** 特殊角的三角比：係數與根號裡的數。 */
const TABLE: Record<Fn, Record<30 | 45 | 60, Root>> = {
  sin: { 30: [q(1, 2), 1], 45: [q(1, 2), 2], 60: [q(1, 2), 3] },
  cos: { 30: [q(1, 2), 3], 45: [q(1, 2), 2], 60: [q(1, 2), 1] },
  tan: { 30: [q(1, 3), 3], 45: [q(1), 1], 60: [q(1), 3] },
};
const inv = ([k, r]: Root): Root => [qDiv(q(1), qMul(k, q(r))), r];
const rx = ([k, r]: Root): string => rootExpr(k, r);
const SCENES: ReadonlyArray<(deg: number, v: number) => string> = [
  (d, v) => `從地面上一點看樹頂，仰角是 $${d}^\\circ$；這一點到樹底的水平距離是 $${v}$ 公尺，樹和地面垂直。樹高是多少公尺？`,
  (d, v) => `一支旗桿和地面垂直。太陽光線和地面的夾角是 $${d}^\\circ$ 時，旗桿的影子長 $${v}$ 公尺。旗桿高是多少公尺？`,
  (d, v) => `船到岸邊燈塔底部的水平距離是 $${v}$ 公尺，從船上（視為海平面上的一點）看燈塔頂端的仰角是 $${d}^\\circ$。燈塔高出海平面多少公尺？`,
];
const specialSide = defineGenerator<Special>({
  skill: SKILL,
  family: 'special-side',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const scene = r.int(0, SCENES.length - 1);
    if (level === 1) {
      const deg = r.pick([30, 45, 60] as const);
      const v = 2 * r.int(1, 20);
      return deg === 45 ? { deg, known: r.pick(['opp', 'adj'] as const), ask: 'hyp', v: v / 2, scene } : { deg, known: 'hyp', ask: r.pick(['opp', 'adj'] as const), v, scene };
    }
    if (level === 2) {
      const deg = r.pick([30, 45, 60] as const);
      const short = deg === 30 ? 'opp' : 'adj';
      if (deg === 45) return { deg, known: 'hyp', ask: r.pick(['opp', 'adj'] as const), v: 2 * r.int(1, 20), scene };
      return { deg, known: short, ask: r.pick(['hyp', deg === 30 ? 'adj' : 'opp'] as const), v: r.int(1, 20), scene };
    }
    return { deg: r.pick([30, 60] as const), known: 'adj', ask: 'opp', v: 3 * r.int(1, 30), scene };
  },
  fallback: (level) => (level === 1 ? { deg: 30, known: 'hyp', ask: 'adj', v: 10, scene: 0 } : level === 2 ? { deg: 45, known: 'hyp', ask: 'opp', v: 10, scene: 0 } : { deg: 30, known: 'adj', ask: 'opp', v: 12, scene: 0 }),
  build(p, level) {
    const fn = FNS.find((f) => PART[f].includes(p.known) && PART[f].includes(p.ask))!;
    const [top] = PART[fn];
    const times = p.ask === top;
    const m = TABLE[fn][p.deg];
    const mul = (x: Root): Root => [qMul(q(p.v), x[0]), x[1]];
    const ansR = mul(times ? m : inv(m));
    const ans = tex(rx(ansR));
    const co = (90 - p.deg) as 30 | 45 | 60;
    const wrongFn = FNS.find((f) => f !== fn && f !== 'tan') ?? 'sin';
    const nm = (s: Side): string => sideName('ABC', s);
    const say = `$\\${fn} ${p.deg}^\\circ=\\dfrac{\\text{${ZH[PART[fn][0]]}}}{\\text{${ZH[PART[fn][1]]}}}$`;
    const stem =
      level === 3
        ? SCENES[p.scene]!(p.deg, p.v)
        : `直角三角形 $ABC$ 中，$\\angle C=90^\\circ$，$\\angle A=${p.deg}^\\circ$，$${nm(p.known)}=${p.v}$。$${nm(p.ask)}$ 等於多少？`;
    const op = times ? '*' : '/';
    return {
      kind: 'single',
      stem,
      correct: { text: ans, note: `用 ${say}，${times ? '兩邊都乘分母' : '未知的邊在分母，所以用除的'}，得到這個長度。` },
      wrong: [
        ...(p.deg !== 45 ? [{ text: tex(rx(mul(times ? TABLE[fn][co] : inv(TABLE[fn][co])))), note: `把 $${p.deg}^\\circ$ 的值記成 $${co}^\\circ$ 的值了。角比較大，對邊就比較長，可以用這一點檢查。`, mistake: 'concept' as const }] : []),
        { text: tex(rx(mul(times ? inv(m) : m))), note: times ? '應該乘的地方用除的。先寫出比例式再移項。' : '應該除的地方用乘的。未知的那一邊在分母，要除過去。', mistake: 'concept' },
        { text: tex(rx(mul(TABLE[wrongFn][p.deg]))), note: `用成 $\\${wrongFn}$ 了。先確認知道的邊和要求的邊各是哪一種，再選三角比。`, mistake: 'concept' },
        { text: tex(rx(mul([q(1), 3]))), note: '直接乘了 $\\sqrt3$。要看清楚這兩邊的比是不是 $1:\\sqrt3$。', mistake: 'guess' },
        { text: tex(rx(mul([q(1, 2), 1]))), note: '只記得「一半」。一半的關係只出現在 $30^\\circ$ 的對邊和斜邊之間。', mistake: 'guess' },
        { text: tex(rx(mul([q(1), 2]))), note: '直接乘了 $\\sqrt2$。那是 $45^\\circ$ 直角三角形裡，斜邊和一股的關係。', mistake: 'guess' },
        { text: tex(String(2 * p.v)), note: '直接乘了 $2$。兩倍的關係只出現在 $30^\\circ$ 的對邊和斜邊之間。', mistake: 'guess' },
      ],
      hints: [
        level === 3 ? '先畫一個直角三角形，把仰角、水平距離和高度標上去。' : `先看 $${nm(p.known)}$ 和 $${nm(p.ask)}$ 各是角 $A$ 的哪一邊。`,
        `一邊是${ZH[p.known]}、一邊是${ZH[p.ask]}，用得到這兩邊的是 $\\${fn}$。`,
        times ? `寫成${ZH[p.ask]}等於 $${p.v}$ 乘以 $\\${fn} ${p.deg}^\\circ$，再把 $\\${fn} ${p.deg}^\\circ$ 的值代進去。` : `寫成${ZH[p.ask]}等於 $${p.v}$ 除以 $\\${fn} ${p.deg}^\\circ$，${m[1] === 1 ? '代入它的值算出來' : '再把分母的根號化掉'}。`,
      ],
      steps: [
        { do: `知道${ZH[p.known]}、要求${ZH[p.ask]}，所以用 $\\${fn}$`, show: val(`${fn}(${p.deg})`, rx(m)), why: `${say}，剛好用到這兩邊。` },
        { do: `代入 $${p.v}$，得到 ${ans}`, show: val(`${p.v}${op}${fn}(${p.deg})`, rx(ansR)), why: times ? '把分母乘到另一邊。' : '未知的邊在分母，交叉相乘後用除的；有根號的分母要有理化。', skill: sid('f.math.radicals') },
      ],
      seconds: level === 1 ? 40 : level === 2 ? 50 : 70,
    };
  },
  // 正弦定理：邊長和它對角的正弦成正比。斜邊對 90 度，鄰邊對 90−A 度。
  judge(p, candidate) {
    const facing: Record<Side, number> = { opp: p.deg, adj: 90 - p.deg, hyp: 90 };
    const s = (d: number): number => Math.sin((d * Math.PI) / 180);
    return close(texNum(candidate), (p.v * s(facing[p.ask])) / s(facing[p.known]));
  },
});

export const TRIG_RATIO: readonly GeneratorSpec[] = [readRatio, findSide, specialSide];
