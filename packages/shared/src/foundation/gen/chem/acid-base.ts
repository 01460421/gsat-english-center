/** f.chem.acid-base pH 與中和。只用 10 的整數次方，不需要對數；25°C 時 [H+][OH-]=10^-14。judge 用乘積或電荷平衡檢查。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qAdd, qDecimal, qDiv, qEq, qMul, qNeg, qPow, qSub, toQ, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { dec, tex, val } from './util';

const SKILL = sid('f.chem.acid-base');
const qAbs = (v: Q): Q => (v.n < 0n ? qNeg(v) : v);
const EXP = sid('f.math.exponents');
const MOLAR = sid('f.chem.molarity');
const BAL = sid('f.chem.balance');
const CM = '\\mathrm{M}';
const H = '$[\\mathrm{H^+}]$';
const OH = '$[\\mathrm{OH^-}]$';
const ten = (n: number): string => `10^{${n}}`;
const STRONG = ['HCl', 'HNO3', 'HBr'] as const;
const BASES = ['NaOH', 'KOH'] as const;

interface Ph {
  mode: 'h' | 'back' | 'acid' | 'oh' | 'base' | 'dilute-acid' | 'dilute-base' | 'water' | 'times' | 'target';
  /** 主要的次方或 pH；k 是稀釋的次方或第二個 pH。 */
  n: number;
  k: number;
  f: string;
  v: number;
}
const ph = defineGenerator<Ph>({
  skill: SKILL,
  family: 'ph',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const base = { k: 0, f: '', v: 0 };
    if (level === 1) {
      const mode = r.pick(['h', 'back', 'acid'] as const);
      return mode === 'acid' ? { ...base, mode, n: r.int(1, 5), f: r.pick(STRONG) } : { ...base, mode, n: r.int(1, 13) };
    }
    const v = r.pick([10, 20, 25, 50, 100]);
    if (level === 2) {
      const mode = r.pick(['oh', 'base', 'dilute-acid', 'dilute-base'] as const);
      if (mode === 'oh') return { ...base, mode, n: r.int(1, 13) };
      if (mode === 'base') return { ...base, mode, n: r.int(1, 5), f: r.pick(BASES) };
      const k = r.int(1, 3);
      const n = r.int(1, 5);
      return n + k <= 5 ? { mode, n, k, f: mode === 'dilute-acid' ? r.pick(STRONG) : r.pick(BASES), v } : null;
    }
    const mode = r.pick(['water', 'times', 'target'] as const);
    if (mode === 'times') {
      const n = r.int(1, 12);
      const k = n + r.int(1, 5);
      return k <= 13 ? { ...base, mode, n, k } : null;
    }
    const k = r.int(1, 3);
    const n = r.int(1, 4);
    return n + k <= 5 ? { mode, n, k, f: mode === 'water' ? r.pick(STRONG) : r.pick(BASES), v } : null;
  },
  fallback: (level) => ({ mode: level === 1 ? 'h' : level === 2 ? 'oh' : 'times', n: 3, k: level === 3 ? 5 : 0, f: '', v: 0 }),
  build(p, level) {
    const common = { kind: 'number' as const, seconds: level === 1 ? 25 : level === 2 ? 45 : 70 };
    const at25 = '（$25^\\circ\\mathrm{C}$）';
    if (p.mode === 'h' || p.mode === 'acid' || p.mode === 'back') {
      const back = p.mode === 'back';
      const ans = back ? -p.n : p.n;
      return {
        ...common,
        stem: back ? `某水溶液的 $\\mathrm{pH}=${p.n}$。它的 ${H} 是 $10^{\\square}\\ ${CM}$，$\\square$ 是多少？` : p.mode === 'h' ? `某水溶液的 ${H} 是 $${ten(-p.n)}\\ ${CM}$，$\\mathrm{pH}$ 是多少？` : `$${ten(-p.n)}\\ ${CM}$ 的 ${tex(p.f)} 水溶液，$\\mathrm{pH}$ 是多少？（${tex(p.f)} 是強酸，會完全解離）`,
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: q(-ans), note: back ? '少了負號。$\\mathrm{pH}$ 是正的，次方是負的。' : '$\\mathrm{pH}$ 把次方的負號拿掉了，不是照抄次方。', mistake: 'concept' },
          { v: q(back ? p.n - 14 : 14 - p.n), note: '這是用 ' + OH + ' 算的。題目問的是 ' + H + '。', mistake: 'misread' },
        ]),
        hints: ['先看題目給的是濃度還是 $\\mathrm{pH}$。', `$\\mathrm{pH}$ 就是 ${H} 寫成 $10$ 的次方時，次方去掉負號。`, back ? '把 $\\mathrm{pH}$ 的數字前面加上負號，就是次方。' : `${H} 是 $${ten(-p.n)}$，只看它的次方。`],
        steps: [
          ...(p.mode === 'acid' ? [{ do: `強酸完全解離，每個 ${tex(p.f)} 給一個 $\\mathrm{H^+}$，所以 ${H} 也是 $${ten(-p.n)}\\ ${CM}$`, why: '強酸在水裡全部變成離子。' }] : []),
          { do: back ? `次方是 $${-p.n}$` : `次方是 $${-p.n}$，去掉負號得到 $\\mathrm{pH}=${p.n}$`, show: val(back ? `0-${p.n}` : `-(${-p.n})`, String(ans)), why: `$\\mathrm{pH}$ 每差 $1$，${H} 就差 $10$ 倍。`, skill: EXP },
        ],
      };
    }
    if (p.mode === 'oh' || p.mode === 'base')
      return {
        ...common,
        stem: p.mode === 'oh' ? `$25^\\circ\\mathrm{C}$ 時，某水溶液的 ${OH} 是 $${ten(-p.n)}\\ ${CM}$，$\\mathrm{pH}$ 是多少？` : `$25^\\circ\\mathrm{C}$ 時，$${ten(-p.n)}\\ ${CM}$ 的 ${tex(p.f)} 水溶液，$\\mathrm{pH}$ 是多少？（${tex(p.f)} 是強鹼，會完全解離）`,
        answer: String(14 - p.n),
        traps: numberTraps(q(14 - p.n), [
          { v: q(p.n), note: `這是把 ${OH} 當成 ${H} 了。先換成 ${H} 再看次方。`, mistake: 'misread' },
          { v: q(p.n - 14), note: '$\\mathrm{pH}$ 要去掉次方的負號。', mistake: 'careless' },
          { v: q(7 + p.n), note: `$25^\\circ\\mathrm{C}$ 時 ${H} 和 ${OH} 相乘是 $${ten(-14)}$，不是從 $7$ 加上去。`, mistake: 'concept' },
        ]),
        hints: [`題目給的是 ${OH}，不是 ${H}。`, `$25^\\circ\\mathrm{C}$ 時，${H} 乘 ${OH} 等於 $${ten(-14)}$，所以兩個次方相加是 $-14$。`, `$${ten(-14)}$ 除以 $${ten(-p.n)}$，次方相減。`],
        steps: [
          ...(p.mode === 'base' ? [{ do: `強鹼完全解離，所以 ${OH} 是 $${ten(-p.n)}\\ ${CM}$`, why: `每個 ${tex(p.f)} 給一個 $\\mathrm{OH^-}$。` }] : []),
          { do: `求 ${H} 的次方`, show: val(`-14-(${-p.n})`, String(p.n - 14)), why: `兩個濃度相乘是 $${ten(-14)}$，相除時次方相減。`, skill: EXP },
          { do: '去掉負號，得到 $\\mathrm{pH}$', show: val(`-(${p.n - 14})`, String(14 - p.n)), why: '大於 $7$ 是鹼性，和題目給的情況要對得上。' },
        ],
      };
    if (p.mode === 'times') {
      const ans = qPow(q(10), p.k - p.n);
      return {
        ...common,
        stem: `甲溶液的 $\\mathrm{pH}=${p.n}$，乙溶液的 $\\mathrm{pH}=${p.k}$。甲的 ${H} 是乙的幾倍？`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: q(p.k - p.n), note: '這是 $\\mathrm{pH}$ 的差。$\\mathrm{pH}$ 每差 $1$，濃度差 $10$ 倍，要連乘。', mistake: 'concept' },
          { v: qDiv(q(1), ans), note: '倒過來了。$\\mathrm{pH}$ 比較小的，' + H + ' 比較大。', mistake: 'concept' },
          { v: q(10 * (p.k - p.n)), note: '每差 $1$ 是再乘 $10$，不是再加 $10$。', mistake: 'concept', skill: EXP },
        ]),
        hints: ['先寫出兩杯各自的氫離子濃度。', '$\\mathrm{pH}$ 越小越酸；每差 $1$ 就是 $10$ 倍。', `甲是 $${ten(-p.n)}$，乙是 $${ten(-p.k)}$，兩個相除。`],
        steps: [
          { do: `甲的 ${H} 是 $${ten(-p.n)}$，乙的是 $${ten(-p.k)}$（單位都是 $${CM}$）`, why: '$\\mathrm{pH}$ 前面加負號，就是次方。' },
          { do: '甲除以乙，次方相減', show: val(`10^(${-p.n}-(${-p.k}))`, dec(ans)), why: `次方是 $${-p.n}-(${-p.k})=${p.k - p.n}$。`, skill: EXP },
        ],
      };
    }
    const acid = p.f === 'HCl' || p.f === 'HNO3' || p.f === 'HBr';
    const now = acid ? p.n : 14 - p.n;
    const then = acid ? p.n + p.k : 14 - p.n - p.k;
    const big = p.v * 10 ** p.k;
    if (p.mode === 'dilute-acid' || p.mode === 'dilute-base')
      return {
        ...common,
        stem: `${acid ? '' : at25}$${p.v}$ 毫升、$\\mathrm{pH}=${now}$ 的 ${tex(p.f)} 水溶液，加水到 $${big}$ 毫升。稀釋後的 $\\mathrm{pH}$ 是多少？`,
        answer: String(then),
        traps: numberTraps(q(then), [
          { v: q(acid ? now - p.k : now + p.k), note: `方向反了。加水之後${acid ? '酸性變弱，$\\mathrm{pH}$ 變大' : '鹼性變弱，$\\mathrm{pH}$ 變小'}，往 $7$ 靠近。`, mistake: 'concept' },
          { v: q(now), note: '加水會讓離子的濃度變小，$\\mathrm{pH}$ 會改變。', mistake: 'concept' },
          { v: q(now * 10 ** p.k), note: '濃度才會變成幾分之一，$\\mathrm{pH}$ 是次方，不能直接乘。', mistake: 'concept', skill: EXP },
        ]),
        hints: ['先算體積變成幾倍。', `體積變 $10$ 倍，${acid ? H : OH} 變成十分之一，$\\mathrm{pH}$ 只差 $1$。`, `體積從 $${p.v}$ 變成 $${big}$ 毫升，看是幾個 $10$ 連乘；再想 $\\mathrm{pH}$ 要往 $7$ 靠近還是遠離。`],
        steps: [
          { do: '體積變成幾倍', show: val(`${big}/${p.v}`, `10^${p.k}`), why: '加水時，溶質的量不變。', skill: MOLAR },
          { do: `${acid ? H : OH} 變成原來的 $${ten(-p.k)}$ 倍，$\\mathrm{pH}$ ${acid ? '加' : '減'} $${p.k}$`, show: val(acid ? `${now}+${p.k}` : `${now}-${p.k}`, String(then)), why: `稀釋後${acid ? '比較不酸，$\\mathrm{pH}$ 變大' : '比較不鹼，$\\mathrm{pH}$ 變小'}。`, skill: EXP },
        ],
      };
    const add = big - p.v;
    const water = p.mode === 'water';
    return {
      ...common,
      stem: `${acid ? '' : at25}有 $${p.v}$ 毫升、$\\mathrm{pH}=${now}$ 的 ${tex(p.f)} 水溶液。要讓 $\\mathrm{pH}$ 變成 $${then}$，${water ? '需要再加入幾毫升的水？（體積可以相加）' : '要加水到總體積幾毫升？'}`,
      answer: String(water ? add : big),
      traps: numberTraps(q(water ? add : big), [
        { v: q(water ? big : add), note: water ? '這是加水後的總體積，還要減掉原來的。' : '這是加進去的水，題目問總體積。', mistake: 'misread' },
        { v: q(p.v * p.k * 10), note: '$\\mathrm{pH}$ 每差 $1$ 是再乘 $10$，不是再加 $10$ 倍。', mistake: 'concept', skill: EXP },
        { v: q(p.v * p.k), note: '$\\mathrm{pH}$ 差多少，體積不是就變幾倍。每差 $1$ 要乘 $10$。', mistake: 'concept' },
      ]),
      hints: ['先看 $\\mathrm{pH}$ 差多少。', `$\\mathrm{pH}$ 每差 $1$，${acid ? H : OH} 差 $10$ 倍，體積也要差 $10$ 倍。`, `$\\mathrm{pH}$ 差 $${p.k}$，體積要變成 $${ten(p.k)}$ 倍${water ? '；題目問的是「再加入」多少' : ''}。`],
      steps: [
        { do: '$\\mathrm{pH}$ 差多少', show: val(acid ? `${then}-${now}` : `${now}-${then}`, String(p.k)), why: `代表 ${acid ? H : OH} 要變成原來的 $${ten(-p.k)}$ 倍。`, skill: EXP },
        { do: '總體積要變成幾毫升', show: val(`${p.v}*10^${p.k}`, String(big), '\\mathrm{mL}'), why: '溶質不變，體積變幾倍，濃度就變成幾分之一。', skill: MOLAR },
        ...(water ? [{ do: '減掉原來的體積，就是要加的水', show: val(`${big}-${p.v}`, String(add), '\\mathrm{mL}'), why: '題目問的是加進去的水。' }] : []),
      ],
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const int = v.d === 1n ? Number(v.n) : null;
    const h = (x: number): Q => qPow(q(10), -x);
    const kw = h(14);
    // 用濃度檢查：把候選的 pH 換回濃度，再看乘積或稀釋前後的量對不對。
    if (p.mode === 'times') return qEq(qMul(v, h(p.k)), h(p.n));
    if (int === null || qAbs(v).n > 100_000_000n) return false;
    if (p.mode === 'back') return int > -40 && int < 40 && qEq(qPow(q(10), int), h(p.n));
    if (p.mode === 'water' || p.mode === 'target') {
      const total = p.mode === 'water' ? p.v + int : int;
      return qEq(qMul(h(p.n), q(p.v)), qMul(h(p.n + p.k), q(total)));
    }
    if (Math.abs(int) > 300) return false;
    const conc = h(int);
    if (p.mode === 'h' || p.mode === 'acid') return qEq(conc, h(p.n));
    if (p.mode === 'oh' || p.mode === 'base') return qEq(qMul(conc, h(p.n)), kw);
    const ion = p.mode === 'dilute-acid' ? conc : qDiv(kw, conc);
    return qEq(qMul(ion, q(p.v * 10 ** p.k)), qMul(h(p.n), q(p.v)));
  },
});

/** 強酸、強鹼：每個化學式放出幾個 H+ 或 OH-。 */
const ACIDS = { HCl: 1, HNO3: 1, H2SO4: 2 } as const;
const ALKALIS = { NaOH: 1, KOH: 1, 'Ba(OH)2': 2, 'Ca(OH)2': 2 } as const;
interface Neut {
  a: keyof typeof ACIDS;
  b: keyof typeof ALKALIS;
  ca: string;
  va: number;
  cb: string;
  vb: number;
  /** volume 求鹼的體積；conc 求酸的濃度；left 混合後剩下的離子濃度。 */
  mode: 'volume' | 'conc' | 'left';
}
const neutralize = defineGenerator<Neut>({
  skill: SKILL,
  family: 'neutralize',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const cs = ['0.1', '0.2', '0.25', '0.3', '0.4', '0.5', '0.6', '0.8', '1', '1.5', '2'];
    const vs = [10, 15, 20, 25, 30, 40, 50, 60, 75, 80, 100, 150, 200];
    const a = level === 1 ? r.pick(['HCl', 'HNO3'] as const) : r.pick(['HCl', 'HNO3', 'H2SO4'] as const);
    // 氫氧化鈣、氫氧化鋇溶解度小，只配低濃度；硫酸和它們會沉澱，不放在同一題。
    const b = level === 1 || a === 'H2SO4' ? r.pick(['NaOH', 'KOH'] as const) : r.pick(['NaOH', 'KOH', 'Ba(OH)2'] as const);
    if (level > 1 && ACIDS[a] === ALKALIS[b] && r.next() < 0.8) return null;
    const ca = r.pick(cs);
    const cb = b === 'Ba(OH)2' ? r.pick(['0.05', '0.1', '0.15']) : r.pick(cs);
    const va = r.pick(vs);
    const h = qMul(qMul(toQ(ca), q(va)), q(ACIDS[a]));
    if (level < 3) {
      const vb = qDiv(h, qMul(toQ(cb), q(ALKALIS[b])));
      if (vb.d !== 1n || Number(vb.n) < 5 || Number(vb.n) > 300 || Number(vb.n) === va) return null;
      return { a, b, ca, va, cb, vb: Number(vb.n), mode: r.pick(['volume', 'conc'] as const) };
    }
    const vb = r.pick(vs);
    const oh = qMul(qMul(toQ(cb), q(vb)), q(ALKALIS[b]));
    const rest = qSub(h, oh);
    return rest.n === 0n || qDecimal(qDiv(rest, q(va + vb)), 3) === null ? null : { a, b, ca, va, cb, vb, mode: 'left' };
  },
  fallback: (level) => (level === 1 ? { a: 'HCl', b: 'NaOH', ca: '0.1', va: 50, cb: '0.2', vb: 25, mode: 'volume' } : level === 2 ? { a: 'H2SO4', b: 'NaOH', ca: '0.1', va: 50, cb: '0.2', vb: 50, mode: 'volume' } : { a: 'HCl', b: 'NaOH', ca: '0.3', va: 50, cb: '0.1', vb: 50, mode: 'left' }),
  build(p, level) {
    const [x, y] = [ACIDS[p.a], ALKALIS[p.b]];
    const ma = qMul(toQ(p.ca), q(p.va));
    const mb = qMul(toQ(p.cb), q(p.vb));
    const [h, oh] = [qMul(ma, q(x)), qMul(mb, q(y))];
    const mmol = '\\mathrm{mmol}';
    const hStep = { do: '酸給出的 $\\mathrm{H^+}$', show: val(`${p.ca}*${p.va}${x > 1 ? `*${x}` : ''}`, dec(h), mmol), why: `$1$ 個 ${tex(p.a)} 給 $${x}$ 個 $\\mathrm{H^+}$。濃度乘毫升得到毫莫耳。`, skill: MOLAR };
    const ohStep = { do: '鹼給出的 $\\mathrm{OH^-}$', show: val(`${p.cb}*${p.vb}${y > 1 ? `*${y}` : ''}`, dec(oh), mmol), why: `$1$ 個 ${tex(p.b)} 給 $${y}$ 個 $\\mathrm{OH^-}$。`, skill: MOLAR };
    const seconds = level === 1 ? 60 : level === 2 ? 75 : 110;
    if (p.mode === 'left') {
      const acid = qSub(h, oh).n > 0n;
      const rest = acid ? qSub(h, oh) : qSub(oh, h);
      const ans = qDiv(rest, q(p.va + p.vb));
      return {
        kind: 'number',
        stem: `把 $${p.va}$ 毫升、$${p.ca}\\ ${CM}$ 的 ${tex(p.a)} 和 $${p.vb}$ 毫升、$${p.cb}\\ ${CM}$ 的 ${tex(p.b)} 混合。假設體積可以相加、酸和鹼都完全解離，混合後 ${acid ? H : OH} 是多少 $${CM}$？`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: x === 1 && y === 1 ? null : qDiv(qSub(acid ? ma : mb, acid ? mb : ma), q(p.va + p.vb)), note: `沒有看每個化學式給幾個離子。${x > 1 ? `${tex(p.a)} 一個給 $${x}$ 個 $\\mathrm{H^+}$` : `${tex(p.b)} 一個給 $${y}$ 個 $\\mathrm{OH^-}$`}。`, mistake: 'concept', skill: sid('f.chem.formula') },
          { v: qDiv(rest, q(acid ? p.va : p.vb)), note: `除以原來的體積了。混合後的體積是 $${p.va}+${p.vb}$ 毫升。`, mistake: 'careless' },
          { v: rest, note: '這是剩下的毫莫耳數，還沒除以總體積。', mistake: 'careless' },
        ]),
        hints: ['先判斷混合後剩下的是酸還是鹼。', '各自算出 $\\mathrm{H^+}$ 和 $\\mathrm{OH^-}$ 的毫莫耳數，一個對一個抵消。', `$\\mathrm{H^+}$ 有 $${dec(h)}$ 毫莫耳，$\\mathrm{OH^-}$ 有 $${dec(oh)}$ 毫莫耳；抵消後再除以總體積。`],
        steps: [hStep, ohStep, { do: '抵消後剩下的，除以總體積', show: val(`(${acid ? `${dec(h)}-${dec(oh)}` : `${dec(oh)}-${dec(h)}`})/(${p.va}+${p.vb})`, dec(ans), CM), why: '$\\mathrm{H^+}$ 和 $\\mathrm{OH^-}$ 一對一變成水，剩下的分散在全部的溶液裡。' }],
        seconds,
      };
    }
    const vol = p.mode === 'volume';
    const ans = vol ? q(p.vb) : toQ(p.ca);
    return {
      kind: 'number',
      stem: vol ? `$${p.va}$ 毫升、$${p.ca}\\ ${CM}$ 的 ${tex(p.a)}，要用幾毫升、$${p.cb}\\ ${CM}$ 的 ${tex(p.b)} 才會剛好完全中和？` : `$${p.va}$ 毫升、濃度未知的 ${tex(p.a)}，用 $${p.vb}$ 毫升、$${p.cb}\\ ${CM}$ 的 ${tex(p.b)} 剛好完全中和。${tex(p.a)} 的濃度是多少 $${CM}$？`,
      answer: dec(ans),
      traps: numberTraps(ans, [
        { v: x === y ? null : vol ? qDiv(ma, toQ(p.cb)) : qDiv(mb, q(p.va)), note: `把酸和鹼當成一個對一個了。${x > 1 ? `${tex(p.a)} 一個給 $${x}$ 個 $\\mathrm{H^+}$` : `${tex(p.b)} 一個給 $${y}$ 個 $\\mathrm{OH^-}$`}。`, mistake: 'concept', skill: BAL },
        { v: vol ? q(p.va) : toQ(p.cb), note: vol ? '體積不一定要一樣，要相等的是 $\\mathrm{H^+}$ 和 $\\mathrm{OH^-}$ 的數量。' : '濃度不一定一樣，要相等的是 $\\mathrm{H^+}$ 和 $\\mathrm{OH^-}$ 的數量。', mistake: 'concept' },
        { v: vol ? qDiv(qMul(toQ(p.cb), q(p.va)), toQ(p.ca)) : qDiv(qMul(toQ(p.cb), q(p.va)), q(p.vb)), note: '比例放反了。', mistake: 'concept', skill: sid('f.math.ratio') },
      ]),
      hints: ['先看每個酸給幾個 $\\mathrm{H^+}$、每個鹼給幾個 $\\mathrm{OH^-}$。', '剛好中和時，$\\mathrm{H^+}$ 的莫耳數等於 $\\mathrm{OH^-}$ 的莫耳數。', vol ? `酸一共給出 $${dec(h)}$ 毫莫耳的 $\\mathrm{H^+}$，鹼要給出一樣多的 $\\mathrm{OH^-}$。` : `鹼一共給出 $${dec(oh)}$ 毫莫耳的 $\\mathrm{OH^-}$，酸也給出一樣多的 $\\mathrm{H^+}$。`],
      steps: vol
        ? [hStep, { do: '鹼的 $\\mathrm{OH^-}$ 要一樣多，反推體積', show: val(`${dec(h)}/${y > 1 ? `(${p.cb}*${y})` : p.cb}`, String(p.vb), '\\mathrm{mL}'), why: `每毫升的鹼給 $${dec(qMul(toQ(p.cb), q(y)))}$ 毫莫耳的 $\\mathrm{OH^-}$。`, skill: MOLAR }]
        : [ohStep, { do: '酸的 $\\mathrm{H^+}$ 一樣多，反推濃度', show: val(`${dec(oh)}/${x > 1 ? `(${p.va}*${x})` : p.va}`, p.ca, CM), why: x > 1 ? `每個 ${tex(p.a)} 給 $${x}$ 個 $\\mathrm{H^+}$，所以還要除以 $${x}$。` : '毫莫耳除以毫升，就是 $\\mathrm{M}$。', skill: MOLAR }],
      seconds,
    };
  },
  // 電荷平衡：候選值放回去，H+ 與 OH- 的差要剛好是 0（或等於剩下的量）。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const h = (c: Q): Q => qMul(qMul(c, q(p.va)), q(ACIDS[p.a]));
    const oh = (vol: Q): Q => qMul(qMul(toQ(p.cb), vol), q(ALKALIS[p.b]));
    if (p.mode === 'volume') return qSub(h(toQ(p.ca)), oh(v)).n === 0n;
    if (p.mode === 'conc') return qSub(h(v), oh(q(p.vb))).n === 0n;
    const net = qSub(h(toQ(p.ca)), oh(q(p.vb)));
    return v.n > 0n && qAdd(qMul(v, q(p.va + p.vb)), qMul(qAbs(net), q(-1))).n === 0n;
  },
});
export const ACID_BASE: readonly GeneratorSpec[] = [ph, neutralize];
