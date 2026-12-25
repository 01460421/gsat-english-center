/** f.math.factoring 乘法公式與因式分解（含分式約分）。judge 代數字比兩個式子，並檢查有沒有分解到底。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { S, W, gcd, joinTerms, m, mono, mt, poly, same, sameExpr, texExpr } from './kit-a';

const SKILL = sid('f.math.factoring');
/** 拿掉和正解一樣、或彼此其實是同一個式子的選項。 */
const distinct = (ok: string, list: DraftOption[]): DraftOption[] => list.filter((w, i) => w.text !== ok && list.findIndex((x) => sameExpr(x.text, texExpr(w.text.replace(/\$/g, '')))) === i);
const sg = (v: number): string => (v < 0 ? '負' : '正');
/** (ax+b) */
const L = (a: number, b: number): string => `(${poly([a, b])})`;
const P = (...cs: number[]): string => poly(cs);
/** 每個括號都是一次式，而且括號裡沒有公因數。 */
const complete = (tex: string): boolean => {
  if (/x\^\{2\}/.test(tex)) return false;
  return [...tex.matchAll(/\\left\((-?\d*)x([+-]\d+)\\right\)/g)].every(([, a, b]) => gcd(a === '' ? 1 : a === '-' ? -1 : Number(a), Number(b)) === 1);
};
const UNTIL = '（係數都是整數，分解到不能再分）';

interface Fo {
  a: number;
  b: number;
  k: number;
  /** true＝完全平方，false＝平方差。 */
  sq: boolean;
}
const foSrc = (p: Fo): string => (p.sq ? P(p.k * p.a * p.a, 2 * p.k * p.a * p.b, p.k * p.b * p.b) : P(p.k * p.a * p.a, 0, -p.k * p.b * p.b));
const foWrong = (p: Fo, level: number): { ok: string; wrong: DraftOption[] } => {
  const { a, b, k } = p;
  const K = k === 1 ? '' : `${k}*`;
  if (level === 1) {
    const ok = m(p.sq ? P(a * a, 2 * a * b, b * b) : P(a * a, 0, -b * b));
    return {
      ok,
      wrong: distinct(
        ok,
        p.sq
          ? [W(m(P(a * a, 0, b * b)), '只把兩項各自平方，漏了中間的 $2ab$。平方是自己乘自己，會乘出四塊。'), W(m(P(a * a, a * b, b * b)), '中間項只算了一次。頭乘尾、尾乘頭有兩塊，要加起來。'), W(m(P(a * a, -2 * a * b, b * b)), '中間項的正負號要跟著括號裡的符號。', 'calculation', 'integers'), W(m(P(a, 2 * a * b, b * b)), `$${a}x$ 整個要平方，係數 $${a}$ 也要平方。`, 'careless', 'exponents'), W(m(P(a * a, 2 * a * b, 2 * b)), `$${Math.abs(b)}$ 的平方是 $${b * b}$，不是乘以 $2$。`, 'calculation', 'exponents'), W(m(P(a * a, 2 * b, b * b)), `中間項是 $2\\times ${a}x\\times ${Math.abs(b)}$，$x$ 的係數漏乘了。`, 'careless'), W(m(P(a * a, 2 * a * b, -b * b)), '最後一項是平方，不會是負的。', 'calculation', 'integers')]
          : [W(m(P(a * a, 0, b * b)), '最後一項是正乘負，結果是負的。', 'calculation', 'integers'), W(m(P(a * a, -2 * a * Math.abs(b), b * b)), '這是 $(a-b)^2$。題目的兩個括號，中間符號一正一負。', 'misread'), W(m(P(a * a, 2 * a * Math.abs(b), -b * b)), '中間兩塊一正一負，會抵消掉，不會留下來。'), W(m(P(a, 0, -b * b)), `$${a}x\\times ${a}x$ 是 $${a * a}x^2$，係數也要乘。`, 'careless', 'exponents'), W(m(P(a * a, 0, -2 * Math.abs(b))), `$${Math.abs(b)}\\times ${Math.abs(b)}$ 是 $${b * b}$，不是 $${2 * Math.abs(b)}$。`, 'calculation', 'exponents')],
      ),
    };
  }
  const B = Math.abs(b);
  const ok = m(p.sq ? `${K}${L(a, b)}^2` : `${K}${L(a, B)}*${L(a, -B)}`);
  const whole = k > 1 ? [W(m(p.sq ? `${k}*(${P(a * a, 2 * a * b, b * b)})` : `${k}*(${P(a * a, 0, -b * b)})`), `公因數 $${k}$ 提出來了，但括號裡還可以用公式繼續分解。`, 'careless')] : [];
  return {
    ok,
    wrong: distinct(
      ok,
      p.sq
        ? [...whole, W(m(`${K}${L(a, -b)}^2`), '展開後中間項的正負號會相反。中間項的符號，就是括號裡的符號。', 'calculation', 'integers'), W(m(`${K}${L(a, B)}*${L(a, -B)}`), '這是平方差，展開後不會有中間的 $x$ 項。'), ...(a > 1 ? [W(m(`${K}${L(a * a, b)}^2`), `$${a * a}x^2$ 是 $${a}x$ 的平方，要取平方根。`, 'concept', 'radicals')] : []), W(m(`${K}${L(a, b * b)}^2`), `$${b * b}$ 是 $${B}$ 的平方，要取平方根。`, 'concept', 'radicals'), ...(k > 1 ? [W(m(`${L(a, b)}^2`), `公因數 $${k}$ 提出來之後不見了，展開後和原式不相等。`, 'careless')] : [])]
        : [...whole, W(m(`${K}${L(a, -B)}^2`), '展開後會多出中間的 $x$ 項，最後一項也會變成正的。平方差是一加一減。'), W(m(`${K}${L(a, B)}^2`), '展開後會多出中間的 $x$ 項，最後一項也會變成正的。平方差是一加一減。'), W(m(`${K}${L(a, B * B)}*${L(a, -B * B)}`), `$${B * B}$ 是 $${B}$ 的平方，要取平方根。`, 'concept', 'radicals'), ...(a > 1 ? [W(m(`${K}${L(a * a, B)}*${L(a * a, -B)}`), `$${a * a}x^2$ 是 $${a}x$ 的平方，要取平方根。`, 'concept', 'radicals')] : []), ...(k > 1 ? [W(m(`${L(a, B)}*${L(a, -B)}`), `公因數 $${k}$ 提出來之後不見了。`, 'careless')] : [])],
    ),
  };
};
const formula = defineGenerator<Fo>({
  skill: SKILL,
  family: 'formula',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Fo = { a: r.int(1, level === 3 ? 4 : 6), b: r.nonzero(-9, 9, level === 1 ? [] : [1, -1]), k: level === 3 ? r.int(2, 6) : 1, sq: r.next() < 0.5 };
    if (gcd(p.a, p.b) > 1 || (level === 3 && p.k * Math.max(p.a * p.a, p.b * p.b) > 300) || foWrong(p, level).wrong.length < 3) return null;
    return p;
  },
  fallback: (level) => ({ a: 2, b: 3, k: level === 3 ? 3 : 1, sq: false }),
  build(p, level) {
    const { a, b, k } = p;
    const B = Math.abs(b);
    const { ok, wrong } = foWrong(p, level);
    if (level === 1) {
      const src = p.sq ? `${L(a, b)}^2` : `${L(a, B)}*${L(a, -B)}`;
      const out = p.sq ? P(a * a, 2 * a * b, b * b) : P(a * a, 0, -b * b);
      return {
        kind: 'single',
        stem: `展開 ${m(src)}。`,
        correct: { text: ok, note: p.sq ? '首項平方、尾項平方，中間是兩項乘積的 $2$ 倍。' : '兩個括號只差中間的符號，結果是前項平方減後項平方。' },
        wrong,
        hints: [p.sq ? '平方就是同一個括號乘兩次。' : '看兩個括號哪裡一樣、哪裡不一樣。', p.sq ? '$(a\\pm b)^2=a^2\\pm 2ab+b^2$。' : '$(a+b)(a-b)=a^2-b^2$，中間兩塊會抵消。', `首項的平方是 ${m(mono(a * a, 'x^2'))}，後項的平方是 $${b * b}$。`],
        steps: [
          S('四塊都乘出來', same(src, joinTerms([mono(a * a, 'x^2'), mono(p.sq ? a * b : -a * B, 'x'), mono(p.sq ? a * b : a * B, 'x'), mono(p.sq ? b * b : -b * b, '')])), '公式就是從這四塊來的，忘了公式也可以這樣乘。', 'algebra-expr'),
          S(`${p.sq ? '中間兩塊一樣，合併起來' : '中間兩塊一正一負，抵消'}，得到 ${ok}`, same(src, out), p.sq ? '中間項是兩項乘積的 $2$ 倍。' : '所以只剩下兩個平方相減。'),
        ],
        seconds: 35,
      };
    }
    const src = foSrc(p);
    const inner = p.sq ? P(a * a, 2 * a * b, b * b) : P(a * a, 0, -b * b);
    const sqrtForm = p.sq ? `(${mono(a, 'x')})^2${b < 0 ? '-' : '+'}2*(${mono(a, 'x')})*${B}+${B}^2` : `(${mono(a, 'x')})^2-${B}^2`;
    const inside = p.sq ? `${L(a, b)}^2` : `${L(a, B)}*${L(a, -B)}`;
    return {
      kind: 'single',
      stem: `因式分解 ${m(src)}${UNTIL}。`,
      correct: { text: ok, note: p.sq ? '頭尾都是平方，中間剛好是兩項乘積的 $2$ 倍，所以是完全平方。' : '兩個平方相減，分成一加一減。' },
      wrong,
      hints: [k > 1 ? '先看每一項有沒有共同的因數。' : '一共有幾項？頭尾是不是平方數？', p.sq ? '三項、頭尾都是平方時，檢查中間是不是 $2ab$。' : '兩項、都是平方、中間是減號，就用 $a^2-b^2=(a+b)(a-b)$。', k > 1 ? `提出 $${k}$ 之後，剩下 ${m(inner)}。` : `$${a * a}x^2$ 是 ${m(mono(a, 'x'))} 的平方，$${b * b}$ 是 $${B}$ 的平方。`.replace('$1x^2$', '$x^2$')],
      steps: [
        ...(k > 1 ? [S(`先提出公因數 $${k}$`, same(src, `${k}*(${inner})`), '先提公因數，剩下的數字變小，才看得出公式。', 'algebra-expr')] : []),
        S('寫成平方的樣子', same(inner, sqrtForm), p.sq ? '中間項要剛好是兩項乘積的 $2$ 倍，才是完全平方。' : '兩個平方相減，就是平方差。', 'radicals'),
        S(`套用公式，得到 ${ok}`, same(src, k > 1 ? `${k}*${inside}` : inside), '乘開來檢查一次：要和原式一樣。'),
      ],
      seconds: level === 2 ? 45 : 65,
    };
  },
  judge(p, c, level) {
    if (level === 1) return sameExpr(c, p.sq ? `${L(p.a, p.b)}^2` : `(${p.a}*x+${Math.abs(p.b)})*(${p.a}*x-${Math.abs(p.b)})`);
    return sameExpr(c, foSrc(p)) && complete(c);
  },
});

interface Cr {
  a: number;
  b: number;
  c: number;
  d: number;
}
const crWrong = (p: Cr): { ok: string; wrong: DraftOption[] } => {
  const { a, b, c, d } = p;
  const ok = m(`${L(a, b)}*${L(c, d)}`);
  const f = (x: number, y: number, z: number, w: number): string => m(`${L(x, y)}*${L(z, w)}`);
  const mid = a * d + b * c;
  const list = [
    W(f(a, -b, c, -d), `兩個數字的正負號都反了，展開後 $x$ 項會變成 ${mt(-mid, 'x')}。`, 'calculation', 'integers'),
    ...(b * d < 0 ? [W(f(a, Math.abs(b), c, Math.abs(d)), '展開後常數項會是正的。原式的常數項是負的，兩個數字要一正一負。', 'calculation', 'integers')] : [W(f(a, b, c, -d), '展開後常數項會是負的。原式的常數項是正的，兩個數字要同號。', 'calculation', 'integers')]),
    ...(a !== c ? [W(f(a, d, c, b), `交叉的位置放反了，展開後 $x$ 項是 ${mt(a * b + c * d, 'x')}，不是 ${mt(mid, 'x')}。`)] : []),
    W(f(a, b * d, c, 1), `乘起來是 $${b * d}$，但交叉相加不是 ${mt(mid, 'x')}。兩個條件都要符合。`),
    W(f(a, 1, c, b * d), `乘起來是 $${b * d}$，但交叉相加不是 ${mt(mid, 'x')}。兩個條件都要符合。`),
    W(f(a, -b, c, d), '其中一個正負號反了，展開檢查 $x$ 項和常數項。', 'calculation', 'integers'),
  ].filter((w) => !sameExpr(w.text, `${L(a, b)}*${L(c, d)}`));
  return { ok, wrong: distinct(ok, list) };
};
const cross = defineGenerator<Cr>({
  skill: SKILL,
  family: 'cross',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Cr = { a: level === 1 ? 1 : r.int(2, level === 2 ? 7 : 4), b: r.nonzero(-9, 9), c: level === 3 ? r.int(2, 5) : 1, d: r.nonzero(-9, 9) };
    if (level === 3 && p.a > p.c) return null;
    if (gcd(p.a, p.b) > 1 || gcd(p.c, p.d) > 1 || p.a * p.d + p.b * p.c === 0 || (p.a === p.c && p.b === p.d) || crWrong(p).wrong.length < 3) return null;
    return p;
  },
  fallback: (level) => (level === 1 ? { a: 1, b: 3, c: 1, d: -5 } : level === 2 ? { a: 2, b: 1, c: 1, d: -3 } : { a: 2, b: 3, c: 3, d: -4 }),
  build(p, level) {
    const { a, b, c, d } = p;
    const src = P(a * c, a * d + b * c, b * d);
    const { ok, wrong } = crWrong(p);
    const mid = a * d + b * c;
    return {
      kind: 'single',
      stem: `因式分解 ${m(src)}。`,
      correct: { text: ok, note: `$${b}\\times ${d < 0 ? `(${d})` : d}=${b * d}$，交叉相加是 ${mt(mid, 'x')}，兩個條件都對。` },
      wrong,
      hints: [`先看常數項 $${b * d}$ 是${sg(b * d)}的，兩個數字是同號還是異號？`, level === 1 ? '找兩個數：相乘等於常數項，相加等於 $x$ 的係數。' : '把首項和常數項各拆成兩個數相乘，交叉相乘再相加，要等於 $x$ 的係數。', level === 1 ? `相乘是 $${b * d}$，相加要是 $${mid}$。一組一組列出來試。` : `首項拆成 ${m(mono(a, 'x'))} 和 ${m(mono(c, 'x'))}，再試常數項的拆法。`],
      steps: [
        S(level === 1 ? `找兩個數，相乘是 $${b * d}$、相加是 $${mid}$：是 $${b}$ 和 $${d}$` : `首項拆成 ${m(mono(a, 'x'))}、${m(mono(c, 'x'))}，常數項拆成 $${b}$、$${d}$，交叉相乘再相加`, same(joinTerms([mono(a * d, 'x'), mono(b * c, 'x')]), mono(mid, 'x')), b * d < 0 ? '常數項是負的，所以一正一負。' : `常數項是正的，所以同號；$x$ 的係數是${sg(mid)}的，所以都是${sg(mid)}的。`, 'integers'),
        S(`橫著讀，寫成 ${ok}`, same(src, `${L(a, b)}*${L(c, d)}`), '寫完一定乘開檢查中間項，十字交叉最常錯在這裡。', 'algebra-expr'),
      ],
      seconds: 35 + 15 * level,
    };
  },
  judge: (p, c) => sameExpr(c, P(p.a * p.c, p.a * p.d + p.b * p.c, p.b * p.d)) && complete(c),
});

interface Ca {
  /** 第 1 級：(x²−a²)/(x∓a) 或 (kx²+kax)/(kx)；第 2 級：(x+c)(x+p)/((x+c)(x+q))；第 3 級：a/(x+p)＋b/(x+q)。 */
  c: number;
  p: number;
  q: number;
  a: number;
  b: number;
}
const caText = (p: Ca, level: number): string => (level === 1 ? `(${P(1, p.c + p.p, p.c * p.p)})/${L(1, p.c)}` : level === 2 ? `(${P(1, p.c + p.p, p.c * p.p)})/(${P(1, p.c + p.q, p.c * p.q)})` : `${p.a}/${L(1, p.p)}${p.b < 0 ? '-' : '+'}${Math.abs(p.b)}/${L(1, p.q)}`);
const frac = (t: string, b: string): string => m(`(${t})/(${b})`);
const caWrong = (p: Ca, level: number): { ok: string; wrong: DraftOption[] } => {
  if (level === 1) {
    const ok = m(P(1, p.p));
    return { ok, wrong: distinct(ok, [W(m(P(1, p.c)), '約掉的是分母那一個因式，留下的是**另一個**。', 'careless'), W(m(P(1, -p.p)), '正負號反了。把答案乘回分母，要等於原來的分子。', 'calculation', 'integers'), W(m(P(1, p.c + p.p)), `把 $x^2$ 和 $x$、常數和常數分開約了。沒有分解成「相乘」之前，不能約。`), W(m(P(1, p.c * p.p)), '只約了 $x$，常數項沒有處理。整個因式才能約。'), W(m(P(1, p.p + 1)), '分解時數字找錯了，乘開檢查一次。', 'calculation')]) };
  }
  if (level === 2) {
    const ok = frac(P(1, p.p), P(1, p.q));
    const list = [W(frac(P(p.c + p.p, p.c * p.p), P(p.c + p.q, p.c * p.q)), '把 $x^2$ 直接約掉了。$x^2$ 是相加的一項，不是相乘的因式，不能約。'), W(frac(P(1, p.q), P(1, p.p)), '分子和分母放反了。', 'careless'), W(frac(P(1, p.p), P(1, p.c)), '分母約掉的應該是和分子相同的那一個因式。', 'careless'), W(frac(P(1, -p.p), P(1, -p.q)), '分解時正負號反了。乘開來檢查一次。', 'calculation', 'integers')];
    return { ok, wrong: distinct(ok, list) };
  }
  const den = `${L(1, p.p)}*${L(1, p.q)}`;
  const N = [p.a + p.b, p.a * p.q + p.b * p.p] as const;
  const ok = frac(P(...N), den);
  const list = [
    W(frac(`${p.a + p.b}`, P(2, p.p + p.q)), '分子加分子、分母加分母了。要先通分。', 'concept', 'fractions'),
    W(frac(`${p.a + p.b}`, den), '分母通分了，分子卻沒有跟著乘。', 'careless', 'fractions'),
    W(frac(P(p.a + p.b, p.a * p.p + p.b * p.q), den), '通分時分子要乘「對方的」分母，不是乘自己的。', 'concept', 'fractions'),
    W(frac(P(p.a - p.b, p.a * p.q - p.b * p.p), den), '第二個分式前面的正負號看反了。', 'misread'),
    W(frac(P(p.a + p.b, p.p + p.q), den), '通分後分子的係數沒有乘進括號。', 'calculation', 'algebra-expr'),
  ].filter((w) => !/^\$\\dfrac\{0\}/.test(w.text));
  return { ok, wrong: distinct(ok, list) };
};
const cancel = defineGenerator<Ca>({
  skill: SKILL,
  family: 'cancel',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const p: Ca = { c: r.nonzero(-9, 9), p: r.nonzero(-9, 9), q: r.nonzero(-9, 9), a: r.int(1, 6), b: r.nonzero(-6, 6) };
    if (level === 1 && (p.c === p.p || p.c + p.p === 1 || p.c * p.p === 1)) return null;
    if (level === 2 && (new Set([p.c, p.p, p.q]).size < 3 || p.c + p.p === 0 || p.c + p.q === 0)) return null;
    if (level === 3) {
      if (p.p === p.q || p.p < p.q) return null;
      const [A, B] = [p.a + p.b, p.a * p.q + p.b * p.p];
      if (A === 0 || B === 0 || gcd(p.a, p.b) > 1 || B * 1 === A * p.p || B === A * p.q) return null;
    }
    return caWrong(p, level).wrong.length < 3 ? null : p;
  },
  fallback: () => ({ c: 3, p: -5, q: 2, a: 3, b: 1 }),
  build(p, level) {
    const src = caText(p, level);
    const { ok, wrong } = caWrong(p, level);
    if (level === 3) {
      const den = `${L(1, p.p)}*${L(1, p.q)}`;
      const num = `${p.a}*${L(1, p.q)}${p.b < 0 ? '-' : '+'}${Math.abs(p.b)}*${L(1, p.p)}`.replace(/(^|[+-])1\*/g, '$1');
      return {
        kind: 'single',
        stem: `把 ${m(src)} 合併成一個分式。`,
        correct: { text: ok, note: '通分後，分子各乘對方的分母，再合併。' },
        wrong,
        hints: ['分母不一樣，和分數加減一樣要先通分。', '共同的分母是兩個分母相乘。分子要乘上「自己少了的那一個」。', `通分後的分子是 ${m(num)}，接著展開合併。`],
        steps: [S('通分：分母變成兩個因式相乘', same(src, `(${num})/(${den})`), '上下同乘一個不是 $0$ 的式子，大小不變。', 'fractions'), S(`分子展開合併，得到 ${ok}`, same(num, P(p.a + p.b, p.a * p.q + p.b * p.p)), '分母留著相乘的樣子就好，方便看能不能約。', 'algebra-expr')],
        seconds: 90,
      };
    }
    const top = P(1, p.c + p.p, p.c * p.p);
    const bot = P(1, p.c + p.q, p.c * p.q);
    return {
      kind: 'single',
      stem: `化簡分式 ${m(src)}（分母不為 $0$）。`,
      correct: { text: ok, note: `分子分母都有因式 ${m(L(1, p.c))}，可以整個約掉。` },
      wrong,
      hints: ['分子和分母都是「相加」的樣子，現在還不能約。', '先因式分解，變成「相乘」，才能約掉相同的因式。', `分母${level === 1 ? '' : '分解後'}有因式 ${m(P(1, p.c))}，看分子分解後有沒有它。`],
      steps: [
        S('分子因式分解', same(top, `${L(1, p.c)}*${L(1, p.p)}`), '要先變成相乘，才看得到可以約的東西。'),
        ...(level === 2 ? [S('分母因式分解', same(bot, `${L(1, p.c)}*${L(1, p.q)}`), '看哪一個因式和分子一樣。')] : []),
        S(`約掉相同的因式，得到 ${ok}`, same(src, level === 1 ? P(1, p.p) : `(${P(1, p.p)})/(${P(1, p.q)})`), '上下同除以一個不是 $0$ 的式子，大小不變。', 'fractions'),
      ],
      seconds: level === 1 ? 50 : 75,
    };
  },
  judge(p, c, level) {
    if (!sameExpr(c, caText(p, level))) return false;
    // 第 1、2 級要約到最簡，不能留下 x²。
    return level === 3 || !/x\^/.test(c);
  },
});
export const FACTORING: readonly GeneratorSpec[] = [formula, cross, cancel];
