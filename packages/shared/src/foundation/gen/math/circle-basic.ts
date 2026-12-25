/** f.math.circle-basic 圓心角、圓周角與切線。judge 把點擺在單位圓上，用坐標算角度和長度。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { S, T, cand, eq, hints } from './kit-a';

const SKILL = sid('f.math.circle-basic');
type P2 = readonly [number, number];
const at = (deg: number): P2 => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
/** ∠PQR（度）。 */
const ang = (P: P2, Q0: P2, R: P2): number => {
  const [u, v] = [[P[0] - Q0[0], P[1] - Q0[1]], [R[0] - Q0[0], R[1] - Q0[1]]] as const;
  return (Math.acos((u[0]! * v[0]! + u[1]! * v[1]!) / (Math.hypot(u[0]!, u[1]!) * Math.hypot(v[0]!, v[1]!))) * 180) / Math.PI;
};
const num = (v: Q): number => Number(v.n) / Number(v.d);
const O: P2 = [0, 0];
const seg = (s: string): string => `$\\overline{${s}}$`;

interface An {
  a: number;
  kind: number;
}
const angle = defineGenerator<An>({
  skill: SKILL,
  family: 'angle',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const kind = r.int(0, 2);
    if (level === 1) return kind === 0 ? { a: 2 * r.int(10, 85), kind } : kind === 1 ? { a: r.int(12, 85), kind } : { a: r.int(10, 80), kind };
    if (level === 2) return kind === 0 ? { a: r.int(40, 140), kind } : { a: r.int(12, 78), kind };
    if (level === 3 && kind === 2) return { a: r.int(10, 40), kind };
    return kind === 0 ? { a: 2 * r.int(12, 80), kind } : { a: 2 * r.int(25, 85), kind };
  },
  fallback: (level) => (level === 1 ? { a: 80, kind: 0 } : level === 2 ? { a: 70, kind: 0 } : { a: 50, kind: 0 }),
  build(p, level) {
    const a = p.a;
    const D = (n: number): string => `${n}^\\circ`;
    if (level === 1) {
      if (p.kind === 2)
        return {
          kind: 'number',
          stem: `${seg('AB')} 是圓的直徑，$C$ 是圓上另一點，$\\angle A=${D(a)}$，$\\angle B$ 是幾度？`,
          answer: `${90 - a}`,
          traps: numberTraps(q(90 - a), [T(180 - a, '忘了 $\\angle C$ 是直角。直徑對的圓周角是 $90$ 度。'), T(a, '只有 $C$ 剛好在正中間時，兩個角才會一樣大。', 'guess'), T(180 - 2 * a, '把它當成等腰三角形了。題目沒有說兩條邊一樣長。', 'overreach'), T(90, '這是 $\\angle C$，題目問的是 $\\angle B$。', 'misread')]),
          hints: hints(`${90 - a}`, '直徑對的弧是半個圓。', '半圓對的圓周角是 $180$ 度的一半，所以 $\\angle C$ 是直角。', `三角形裡已經有 $90$ 度和 $${a}$ 度了。`, '再用三角形的內角和。'),
          steps: [S('直徑對的圓周角', eq('180/2', '90'), '半圓的弧是 $180$ 度，圓周角是弧的一半。', 'fractions'), S(`三角形的內角和是 $180$ 度，$\\angle B$ 是 $${90 - a}$ 度`, eq(`180-90-${a}`, `${90 - a}`), '看到直徑，就先想到直角。', 'plane-angles')],
          seconds: 40,
        };
      const ans = p.kind === 0 ? a / 2 : 2 * a;
      return {
        kind: 'number',
        stem: p.kind === 0 ? `圓 $O$ 上有 $A$、$B$、$C$ 三點，圓心角 $\\angle AOB=${D(a)}$，圓周角 $\\angle ACB$ 和它對同一段弧，$\\angle ACB$ 是幾度？` : `圓 $O$ 上有 $A$、$B$、$C$ 三點，圓周角 $\\angle ACB=${D(a)}$，圓心角 $\\angle AOB$ 和它對同一段弧，$\\angle AOB$ 是幾度？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [T(p.kind === 0 ? 2 * a : q(a, 2), '方向反了。圓心角比較大，圓周角是它的一半。', 'logic'), T(a, '對同一段弧，圓心角和圓周角不一樣大。只有「圓周角和圓周角」才相等。'), T(180 - a, '加起來 $180$ 度的是圓內接四邊形的對角，不是這兩個角。', 'concept')]),
        hints: hints(`${ans}`, '頂點在圓心的叫圓心角，頂點在圓上的叫圓周角。', '對同一段弧，圓周角是圓心角的一半。', p.kind === 0 ? `把 $${a}$ 度平分。` : `圓心角是 $${a}$ 度的兩倍。`, '想一想要乘以 $2$ 還是除以 $2$。'),
        steps: [S(p.kind === 0 ? `圓周角是圓心角的一半，是 $${ans}$ 度` : `圓心角是圓周角的 $2$ 倍，是 $${ans}$ 度`, eq(p.kind === 0 ? `${a}/2` : `2*${a}`, `${ans}`), '連接 $\\overline{CO}$，會切出兩個等腰三角形，外角正好是底角的 $2$ 倍。', 'plane-angles')],
        seconds: 30,
      };
    }
    if (level === 2) {
      if (p.kind === 0)
        return {
          kind: 'number',
          stem: `四邊形 $ABCD$ 的四個頂點都在同一個圓上，$\\angle A=${D(a)}$，$\\angle C$ 是幾度？`,
          answer: `${180 - a}`,
          traps: numberTraps(q(180 - a), [T(a, '平行四邊形的對角才一定相等。圓內接四邊形的對角是加起來 $180$ 度。'), T(360 - a, '兩段弧加起來是 $360$ 度，圓周角只有一半，所以加起來是 $180$ 度。', 'careless'), T(90 - a > 0 ? 90 - a : null, '加起來是 $180$ 度，不是 $90$ 度。', 'careless')]),
          hints: hints(`${180 - a}`, '$\\angle A$ 和 $\\angle C$ 對的兩段弧，合起來是什麼？', '兩段弧合起來是一整個圓，$360$ 度。', '兩個圓周角各是弧的一半，所以合起來是 $360$ 度的一半。', '想想兩個角合起來是幾度。'),
          steps: [S('兩個對角合起來', eq('360/2', '180'), '它們對的弧合起來是一整圈，圓周角是弧的一半。', 'fractions'), S(`$\\angle C$ 是 $${180 - a}$ 度`, eq(`180-${a}`, `${180 - a}`), '圓內接四邊形的對角互補。', 'plane-angles')],
          seconds: 40,
        };
      if (p.kind === 1)
        return {
          kind: 'number',
          stem: `$A$、$B$、$C$ 在圓 $O$ 上，$C$ 和圓心 $O$ 在 ${seg('AB')} 的同一側。$\\angle OAB=${D(a)}$，$\\angle ACB$ 是幾度？`,
          answer: `${90 - a}`,
          traps: numberTraps(q(90 - a), [T(180 - 2 * a, '這是圓心角 $\\angle AOB$，圓周角還要再取一半。', 'misread'), T(a, '$\\angle OAB$ 是等腰三角形的底角，不是圓周角。', 'misread'), T(q(180 - a, 2), '先算圓心角時，兩個底角都要扣掉。', 'careless', 'plane-angles')]),
          hints: hints(`${90 - a}`, `${seg('OA')} 和 ${seg('OB')} 都是半徑，三角形 $OAB$ 有什麼特別？`, '兩個底角一樣大，可以先求圓心角 $\\angle AOB$。', `圓心角是 $${180 - 2 * a}$ 度，圓周角是它的一半。`, '先求圓心角，再取一半。'),
          steps: [S('三角形 $OAB$ 是等腰，圓心角 $\\angle AOB$', eq(`180-2*${a}`, `${180 - 2 * a}`), '兩條邊都是半徑，所以兩個底角相等。', 'plane-angles'), S(`圓周角是圓心角的一半，$\\angle ACB$ 是 $${90 - a}$ 度`, eq(`${180 - 2 * a}/2`, `${90 - a}`), '它們對同一段弧。', 'fractions')],
          seconds: 60,
        };
      return {
        kind: 'number',
        stem: `${seg('PA')} 是圓 $O$ 的切線，$A$ 是切點，$\\angle APO=${D(a)}$，$\\angle AOP$ 是幾度？`,
        answer: `${90 - a}`,
        traps: numberTraps(q(90 - a), [T(180 - a, '忘了切線和半徑垂直，三角形裡還有一個直角。'), T(a, '只有直角三角形的兩股一樣長時，兩個銳角才相等。', 'guess'), T(180 - 2 * a, '把它當成等腰三角形了。這裡知道的是「直角」。', 'overreach')]),
        hints: hints(`${90 - a}`, `連接圓心和切點，${seg('OA')} 和切線有什麼關係？`, '半徑和切線在切點垂直，所以 $\\angle OAP$ 是直角。', `三角形 $OAP$ 裡已經有 $90$ 度和 $${a}$ 度。`, '再用三角形的內角和。'),
        steps: [S('$\\angle OAP$ 是 $90$ 度', undefined, '切線只碰到圓一點，圓心到它的最短距離就是半徑，所以垂直。'), S(`內角和是 $180$ 度，$\\angle AOP$ 是 $${90 - a}$ 度`, eq(`180-90-${a}`, `${90 - a}`), '看到切線，就先連圓心和切點。', 'plane-angles')],
        seconds: 45,
      };
    }
    if (p.kind === 0) {
      const ans = 90 - a / 2;
      return {
        kind: 'number',
        stem: `${seg('PA')}、${seg('PB')} 是圓 $O$ 的切線，$A$、$B$ 是切點，$\\angle APB=${D(a)}$。$C$ 在圓上，而且和 $P$ 在直線 $AB$ 的不同側，$\\angle ACB$ 是幾度？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [T(180 - a, '這是圓心角 $\\angle AOB$，圓周角還要再取一半。', 'misread'), T(a / 2, '圓周角要用圓心角取一半，不是用 $\\angle APB$ 取一半。'), T(90 + a / 2, '這是 $C$ 和 $P$ 在同一側時的角度。', 'misread'), T(a, '$\\angle APB$ 的頂點在圓外，不是圓周角。')]),
        hints: hints(`${ans}`, '連接圓心和兩個切點，會出現兩個直角。', '四邊形 $OAPB$ 的內角和是 $360$ 度，可以求圓心角 $\\angle AOB$。', `圓心角是 $${180 - a}$ 度，再取一半。`, '先求圓心角，再取一半。'),
        steps: [S('四邊形 $OAPB$ 有兩個直角，求圓心角 $\\angle AOB$', eq(`360-90-90-${a}`, `${180 - a}`), '半徑和切線在切點垂直。', 'plane-angles'), S(`$\\angle ACB$ 是圓心角的一半，也就是 $${ans}$ 度`, eq(`${180 - a}/2`, `${ans}`), '$C$ 在離 $P$ 比較遠的那一側，對的正好是這段弧。', 'fractions')],
        seconds: 90,
      };
    }
    if (p.kind === 1) {
      const ans = 180 - a / 2;
      return {
        kind: 'number',
        stem: `四邊形 $ABCD$ 的頂點都在圓 $O$ 上，圓心角 $\\angle BOD=${D(a)}$，$A$ 和圓心 $O$ 在 ${seg('BD')} 的同一側，$\\angle BCD$ 是幾度？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [T(a / 2, '這是 $\\angle A$。$C$ 在另一側，對的是比較大的那段弧。', 'misread'), T(180 - a, '互補的是兩個「圓周角」$\\angle A$ 和 $\\angle C$，不是圓心角和圓周角。'), T(a, '$C$ 在圓上，$\\angle BCD$ 是圓周角，不是圓心角。', 'misread')]),
        hints: hints(`${ans}`, '先求 $\\angle A$，它和 $\\angle BOD$ 對同一段弧。', '$ABCD$ 是圓內接四邊形，對角有什麼關係？', `$\\angle A$ 是 $${a / 2}$ 度，和 $\\angle C$ 加起來是 $180$ 度。`, '先取一半，再用 $180$ 去減。'),
        steps: [S('$\\angle A$ 是圓心角的一半', eq(`${a}/2`, `${a / 2}`), '對同一段弧。', 'fractions'), S(`對角互補，$\\angle BCD$ 是 $${ans}$ 度`, eq(`180-${a / 2}`, `${ans}`), '圓內接四邊形的對角加起來是 $180$ 度。', 'plane-angles')],
        seconds: 80,
      };
    }
    const ans = 90 - 2 * a;
    return {
      kind: 'number',
      stem: `${seg('AB')} 是圓 $O$ 的直徑，$C$ 在圓上，過 $C$ 的切線和 ${seg('AB')} 的延長線交於 $P$，$P$ 在靠近 $B$ 的一側。$\\angle CAB=${D(a)}$，$\\angle CPA$ 是幾度？`,
      answer: `${ans}`,
      traps: numberTraps(q(ans), [T(90 - a, '圓心角 $\\angle COB$ 是 $\\angle CAB$ 的 $2$ 倍，這裡只用了 $1$ 倍。'), T(2 * a, '這是圓心角 $\\angle COB$，還要用直角三角形求 $\\angle P$。', 'misread'), T(180 - 2 * a, '忘了 $\\angle OCP$ 是直角。', 'careless')]),
      hints: hints(`${ans}`, '看到切線，先連接圓心和切點 $C$。', '$\\angle COB$ 和 $\\angle CAB$ 對同一段弧，一個是圓心角、一個是圓周角。', `$\\angle COB$ 是 $${2 * a}$ 度，三角形 $OCP$ 在 $C$ 是直角。`, '先求圓心角，再看直角三角形 $OCP$。'),
      steps: [S('圓心角 $\\angle COB$ 是圓周角 $\\angle CAB$ 的 $2$ 倍', eq(`2*${a}`, `${2 * a}`), '對同一段弧 $BC$。', 'integers'), S(`三角形 $OCP$ 在 $C$ 是直角，$\\angle P$ 是 $${ans}$ 度`, eq(`180-90-${2 * a}`, `${ans}`), '半徑和切線在切點垂直。', 'plane-angles')],
      seconds: 100,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v) return false;
    const a = p.a;
    const is = (x: number): boolean => Math.abs(x - num(v)) < 1e-6;
    // 圓周上取 A、B 夾 arc 度，另一點放在對面。
    if (level === 1) {
      if (p.kind === 2) return is(ang(at(180), at(0), at(2 * a)));
      const arc = p.kind === 0 ? a : num(v);
      if (arc <= 0 || arc >= 180) return false;
      const ins = ang(at(0), at(200 + arc / 2 - 20), at(arc));
      return p.kind === 0 ? is(ins) : Math.abs(ins - a) < 1e-6;
    }
    if (level === 2) {
      if (p.kind === 0) return is(ang(at(0), at(a), at(2 * a))); // 弧 BCD（不含 A）是 2a，C 在上面
      if (p.kind === 1) return is(ang(at(0), at(270 - a), at(180 - 2 * a)));
      return is(ang([1, 0], O, [1, 1 / Math.tan((a * Math.PI) / 180)]));
    }
    if (p.kind === 0) {
      const h = (a / 2) * (Math.PI / 180);
      const P: P2 = [1 / Math.sin(h), 0];
      const [A, B] = [at(90 - a / 2), at(a / 2 - 90)];
      return Math.abs(ang(A, P, B) - a) < 1e-6 && is(ang(A, at(170), B));
    }
    if (p.kind === 1) return is(ang(at(0), at(a / 3), at(a)));
    const C = at(2 * a);
    return is(ang(C, [1 / C[0], 0], [-1, 0]));
  },
});

const BASE: ReadonlyArray<readonly [number, number, number]> = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [20, 21, 29]];
interface Le {
  a: number;
  b: number;
  c: number;
  kind: number;
}
/** 第 3 級兩圓題的小圓半徑。 */
const small = (a: number): number => Math.max(1, Math.floor(a / 3));
const length = defineGenerator<Le>({
  skill: SKILL,
  family: 'length',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const t = r.pick(BASE);
    const k = r.int(1, t[2] > 20 ? 3 : 6);
    const sw = r.pick([true, false] as const);
    const p: Le = { a: k * t[sw ? 1 : 0], b: k * t[sw ? 0 : 1], c: k * t[2], kind: r.int(0, 2) };
    if (level === 2 && p.kind === 2) {
      // 內切圓：三段切線長 a、b、c
      const [x, y, z] = [r.int(2, 14), r.int(2, 14), r.int(2, 14)];
      return x === y || y === z || x === z ? null : { a: x, b: y, c: z, kind: 2 };
    }
    if (level === 3 && p.kind === 2) {
      // 兩圓外離：半徑差 a、連心線 c、外公切線 b；小圓半徑另選，整體放進 k
      return small(p.a) * 2 + p.a >= p.c ? null : p;
    }
    return p;
  },
  fallback: (level) => (level === 2 ? { a: 6, b: 8, c: 10, kind: 0 } : { a: 5, b: 12, c: 13, kind: 0 }),
  build(p, level) {
    const { a, b, c } = p;
    if (level === 1) {
      if (p.kind === 2)
        return {
          kind: 'number',
          stem: `圓的半徑是 $${c}$，圓心到一條弦的距離是 $${a}$，這條弦長是多少？`,
          answer: `${2 * b}`,
          traps: numberTraps(q(2 * b), [T(b, '這只是弦的一半。圓心到弦的垂線會把弦平分。', 'careless'), T(c - a, '不是直接相減，要用平方相減再開根號。', 'concept', 'pythagoras'), T(2 * c, '這是直徑。只有通過圓心的弦才等於直徑。', 'misread')]),
          hints: hints(`${2 * b}`, '從圓心往弦畫垂線，再連接圓心和弦的一端。', '這樣會得到直角三角形：斜邊是半徑，一股是圓心到弦的距離。', `弦的一半是 $\\sqrt{${c}^2-${a}^2}$。`, '求出一半之後，記得乘以 $2$。'),
          steps: [S('用畢氏定理求弦的一半', eq(`sqrt(${c}^2-${a}^2)`, `${b}`), '半徑是斜邊，圓心到弦的距離是一股。', 'pythagoras'), S(`垂線平分弦，整條弦長是 $${2 * b}$`, eq(`2*${b}`, `${2 * b}`), '圓心到弦兩端一樣遠，所以垂足在正中間。', 'integers')],
          seconds: 50,
        };
      const ans = p.kind === 0 ? b : c;
      return {
        kind: 'number',
        stem: p.kind === 0 ? `圓 $O$ 的半徑是 $${a}$，圓外一點 $P$ 到圓心的距離是 $${c}$，從 $P$ 畫切線，$P$ 到切點的長是多少？` : `圓 $O$ 的半徑是 $${a}$，從圓外一點 $P$ 畫切線，$P$ 到切點的長是 $${b}$，$P$ 到圓心的距離是多少？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [T(p.kind === 0 ? c - a : a + b, p.kind === 0 ? '這是 $P$ 到圓的最短距離，不是切線長。' : '不是直接相加。要用平方相加再開根號。', 'concept', 'pythagoras'), T(p.kind === 0 ? b * b : c * c, '這是長度的平方，還要開根號。', 'careless', 'radicals'), T(p.kind === 0 ? c + a : Math.abs(a - b), '半徑、切線和連心線圍成直角三角形，要用畢氏定理。', 'concept', 'pythagoras')]),
        hints: hints(`${ans}`, '連接圓心和切點，半徑和切線垂直。', '圓心、切點、$P$ 圍成一個直角三角形，直角在切點。', p.kind === 0 ? `斜邊是 $${c}$，一股是 $${a}$。` : `兩股是 $${a}$ 和 $${b}$，要求斜邊。`, '用畢氏定理求缺少的一邊。'),
        steps: [S(`直角在切點，用畢氏定理，得到 $${ans}$`, eq(p.kind === 0 ? `sqrt(${c}^2-${a}^2)` : `sqrt(${a}^2+${b}^2)`, `${ans}`), `${p.kind === 0 ? '圓心到 $P$ 是斜邊，半徑和切線是兩股。' : '半徑和切線是兩股，圓心到 $P$ 是斜邊。'}`, 'pythagoras')],
        seconds: 45,
      };
    }
    if (level === 2) {
      if (p.kind === 2) {
        const [AB, BC, CA] = [a + b, b + c, c + a];
        return {
          kind: 'number',
          stem: `三角形 $ABC$ 的內切圓和 ${seg('AB')} 切在 $D$，${seg('AB')} 長 $${AB}$，${seg('BC')} 長 $${BC}$，${seg('CA')} 長 $${CA}$，${seg('AD')} 長是多少？`,
          answer: `${a}`,
          traps: numberTraps(q(a), [T(b, `這是 ${seg('BD')}。看清楚是從哪個頂點出發。`, 'misread'), T(q(AB, 2), '切點不一定在正中間。', 'guess'), T(2 * a, '這是兩段相等的切線長的和，還要除以 $2$。', 'careless'), T(a + b + c, '這是周長的一半，還要減去對面那一邊。', 'careless')]),
          hints: hints(`${a}`, '從同一點到圓的兩條切線，長度一樣。', '從 $A$、$B$、$C$ 出發的切線各有一對，三邊就是這三種長度兩兩相加。', `${seg('AB')} 加 ${seg('CA')} 再減去 ${seg('BC')}，剩下兩段 ${seg('AD')} 的長。`, '用三邊的和差，把另外兩種長度消掉。'),
          steps: [S(`兩段 ${seg('AD')} 的長`, eq(`${AB}+${CA}-${BC}`, `${2 * a}`), '從 $B$ 和從 $C$ 出發的切線長，相減時剛好消掉。', 'linear-system'), S(`一段是 $${a}$`, eq(`${2 * a}/2`, `${a}`), '從 $A$ 出發的兩條切線一樣長。', 'integers')],
          seconds: 85,
        };
      }
      const ans = p.kind === 0 ? c : a;
      return {
        kind: 'number',
        stem: p.kind === 0 ? `圓的一條弦長 $${2 * b}$，圓心到這條弦的距離是 $${a}$，圓的半徑是多少？` : `圓的半徑是 $${c}$，一條弦長 $${2 * b}$，圓心到這條弦的距離是多少？`,
        answer: `${ans}`,
        traps: numberTraps(q(ans), [T(p.kind === 0 ? a + b : c - b, '不是直接加減，要用畢氏定理。', 'concept', 'pythagoras'), T(p.kind === 0 ? a + 2 * b : null, '直角三角形的一股是弦的「一半」。', 'careless'), T(b, '這是弦的一半，題目問的不是它。', 'misread'), T(ans * ans, '這是長度的平方，還要開根號。', 'careless', 'radicals')]),
        hints: hints(`${ans}`, '從圓心往弦畫垂線，再連接圓心和弦的一端。', '垂線會把弦平分，直角三角形的一股是弦的一半。', p.kind === 0 ? `兩股是 $${a}$ 和 $${b}$，斜邊就是半徑。` : `斜邊是 $${c}$，一股是 $${b}$。`, '用畢氏定理求缺少的一邊。'),
        steps: [S('弦的一半', eq(`${2 * b}/2`, `${b}`), '圓心到弦兩端一樣遠，垂足在正中間。', 'integers'), S(`畢氏定理，得到 $${ans}$`, eq(p.kind === 0 ? `sqrt(${a}^2+${b}^2)` : `sqrt(${c}^2-${b}^2)`, `${ans}`), '半徑是斜邊。', 'pythagoras')],
        seconds: 60,
      };
    }
    if (p.kind === 0) {
      const r = (a + b - c) / 2;
      return {
        kind: 'number',
        stem: `直角三角形的兩股長是 $${a}$ 和 $${b}$，它的內切圓半徑是多少？`,
        answer: `${r}`,
        traps: numberTraps(q(r), [T(2 * r, '這是直徑，還要除以 $2$。', 'careless'), T(q(c, 2), '斜邊的一半是「外接圓」的半徑。', 'misread'), T(q(a * b, 2 * (a + b + c)), '面積是周長乘半徑的一半，這裡多除了一次 $2$。', 'careless')]),
        hints: hints(`${r}`, '先求斜邊。', '直角那個頂點到切點的長，正好等於半徑。', `斜邊是 $${c}$，兩股的和比斜邊多出兩個半徑。`, '用切線長相等，把斜邊寫成兩段的和。'),
        steps: [S('用畢氏定理求斜邊', eq(`sqrt(${a}^2+${b}^2)`, `${c}`), '兩股已知，斜邊是平方和開根號。', 'pythagoras'), S('兩股的和比斜邊多出兩個半徑', eq(`${a}+${b}-${c}`, `${2 * r}`), '從銳角頂點出發的切線長，兩兩相等，剛好拼成斜邊；剩下的兩段都等於半徑。', 'integers'), S(`內切圓半徑是 $${r}$`, eq(`${2 * r}/2`, `${r}`), '直角頂點、兩個切點和圓心圍成正方形。', 'integers')],
        seconds: 90,
      };
    }
    if (p.kind === 1) {
      const s = c - a;
      return {
        kind: 'number',
        stem: `一塊圓形盤子的碎片，只剩下一段弧。弧的兩端距離 $${2 * b}$ 公分，弧的中點到兩端連線的距離是 $${s}$ 公分，原來圓盤的半徑是幾公分？`,
        answer: `${c}`,
        traps: numberTraps(q(c), [T(2 * c, '這是直徑。', 'careless'), T(a, '這是圓心到弦的距離，還要加上弧高。', 'misread'), T(q(4 * b * b + s * s, 2 * s), '直角三角形的一股是兩端距離的「一半」。', 'careless'), T(b, '只有剛好剩下半個圓時，半徑才是兩端距離的一半。', 'overreach')]),
        hints: hints(`${c}`, '設半徑是 $r$，圓心到弦的距離用 $r$ 寫出來。', `圓心到弦的距離是 $r-${s}$，弦的一半是 $${b}$。`, `列成 $r^2=(r-${s})^2+${b}^2$，展開後 $r^2$ 會消掉。`, '用畢氏定理列式，再解方程式。'),
        steps: [S('設半徑是 $r$，用畢氏定理列式', eq('r^2', `(r-${s})^2+${b}^2`, { r: c }), '圓心到弦的垂線把弦平分，直角三角形的斜邊是半徑。', 'pythagoras'), S('展開，$r^2$ 消掉', eq(`${2 * s}*r`, `${s * s + b * b}`, { r: c }), `$(r-${s})^2=r^2-${2 * s}r+${s * s}$。`, 'factoring'), S(`解出半徑是 $${c}$`, eq(`${s * s + b * b}/${2 * s}`, `${c}`), '代回去，圓心到弦的距離也會對。', 'linear-eq')],
        seconds: 110,
      };
    }
    const r = small(a);
    const big = r + a;
    return {
      kind: 'number',
      stem: `兩個圓的半徑是 $${big}$ 和 $${r}$，圓心相距 $${c}$。一條直線和兩個圓都相切，而且兩個圓在直線的同一側，兩個切點之間的距離是多少？`,
      answer: `${b}`,
      traps: numberTraps(q(b), [T(c, '切線段和連心線不平行，不會一樣長。', 'guess'), T(c - a, '不是直接相減，要用平方相減再開根號。', 'concept', 'pythagoras'), T(a, '這是兩個半徑的差，是直角三角形的一股。', 'misread'), T(b * b, '這是長度的平方，還要開根號。', 'careless', 'radicals')]),
      hints: hints(`${b}`, '連接圓心和切點，兩條半徑都和切線垂直。', '從小圓的圓心畫一條和切線平行的線，會切出一個直角三角形。', `直角三角形的斜邊是 $${c}$，一股是半徑的差 $${a}$。`, '用畢氏定理求另一股。'),
      steps: [S('兩個半徑的差', eq(`${big}-${r}`, `${a}`), '從小圓圓心畫平行線，大圓的半徑會多出這一段。', 'integers'), S(`畢氏定理，切點之間的距離是 $${b}$`, eq(`sqrt(${c}^2-${a}^2)`, `${b}`), '平行線圍出長方形，所以另一股和切線段一樣長。', 'pythagoras')],
      seconds: 100,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v || v.n <= 0n) return false;
    const x = num(v);
    const z = (d: number): boolean => Math.abs(d) < 1e-6;
    if (level === 1) return p.kind === 2 ? z((x / 2) ** 2 + p.a ** 2 - p.c ** 2) : p.kind === 0 ? z(x * x + p.a ** 2 - p.c ** 2) : z(p.a ** 2 + p.b ** 2 - x * x);
    if (level === 2) {
      if (p.kind === 2) {
        // 由 AD＝x 推 BD、CE、CF，最後要接得起來。
        const [AB, BC, CA] = [p.a + p.b, p.b + p.c, p.c + p.a];
        return z(CA - (BC - (AB - x)) - x);
      }
      return p.kind === 0 ? z(x * x - p.a ** 2 - p.b ** 2) : z(x * x + p.b ** 2 - p.c ** 2);
    }
    // 內切圓：圓心 (r,r) 到斜邊 bx+ay＝ab 的距離等於 r。
    if (p.kind === 0) return z(Math.abs(p.b * x + p.a * x - p.a * p.b) / Math.hypot(p.a, p.b) - x) && x < p.a;
    if (p.kind === 1) return z(Math.hypot(p.b, x - (p.c - p.a)) - x);
    return z(Math.hypot(x, p.a) - p.c);
  },
});
export const CIRCLE_BASIC: readonly GeneratorSpec[] = [angle, length];
