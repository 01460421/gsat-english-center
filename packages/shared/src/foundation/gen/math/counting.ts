/** f.math.counting 加法原理與乘法原理。judge 一律把所有情形列出來數。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qEq } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { fallExpr, perm, range, val } from './kit-b';

const SKILL = sid('f.math.counting');

/** 第 1 級的情境：and＝每一步都要做（乘），or＝只選一個（加）。 */
const SCENES: ReadonlyArray<{ mode: 'and' | 'or'; say: (a: number, b: number) => string; why: string }> = [
  { mode: 'and', say: (a, b) => `衣櫃裡有 $${a}$ 件上衣、$${b}$ 件褲子，都不相同。選一件上衣**和**一件褲子搭配，有幾種搭法？`, why: '要先選上衣，再選褲子，兩步都完成才算一種搭法。' },
  { mode: 'or', say: (a, b) => `飲料店有 $${a}$ 種茶、$${b}$ 種果汁，都不相同。只買**一杯**，有幾種選法？`, why: '選了茶就不會再選果汁，一次就完成。' },
  { mode: 'and', say: (a, b) => `密碼由一個字母接一個數字組成，字母有 $${a}$ 個可以用，數字有 $${b}$ 個可以用。可以做出幾組密碼？`, why: '字母和數字都要填，兩格都填完才算一組。' },
  { mode: 'or', say: (a, b) => `從甲地到乙地，一天有 $${a}$ 班火車、$${b}$ 班客運。搭**一班**車過去，有幾種選擇？`, why: '火車和客運只會搭其中一班，選好就到了。' },
  { mode: 'and', say: (a, b) => `社團有高一 $${a}$ 人、高二 $${b}$ 人。要選一位高一**和**一位高二同學去開會，有幾種選法？`, why: '兩個年級各要選一位，兩步都要做。' },
  { mode: 'or', say: (a, b) => `社團有高一 $${a}$ 人、高二 $${b}$ 人。要選**一位**同學當代表，有幾種選法？`, why: '只選一個人，不是高一就是高二。' },
  { mode: 'or', say: (a, b) => `書架上有 $${a}$ 本小說、$${b}$ 本漫畫，都不相同。要借**一本**，有幾種選法？`, why: '只借一本，不是小說就是漫畫。' },
  { mode: 'and', say: (a, b) => `書架上有 $${a}$ 本小說、$${b}$ 本漫畫，都不相同。小說和漫畫**各借一本**，有幾種選法？`, why: '兩種都要借，先選一本小說，再選一本漫畫。' },
];
interface Route {
  scene: number;
  a: number;
  b: number;
  c: number;
}
const route = defineGenerator<Route>({
  skill: SKILL,
  family: 'add-or-multiply',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const [a, b] = [r.int(2, level === 1 ? 12 : 8), r.int(2, level === 1 ? 12 : 8)];
    // 2×2＝2+2：兩種做法答案相同，看不出會不會。
    if (level === 1) return a === 2 && b === 2 ? null : { scene: r.int(0, SCENES.length - 1), a, b, c: 0 };
    return { scene: r.int(0, 1), a, b, c: r.int(1, 6) };
  },
  fallback: (level) => ({ scene: 0, a: 4, b: 3, c: level === 1 ? 0 : 2 }),
  build(p, level) {
    const { a, b, c } = p;
    if (level === 1) {
      const s = SCENES[p.scene]!;
      const and = s.mode === 'and';
      const ans = and ? a * b : a + b;
      return {
        kind: 'number',
        stem: s.say(a, b),
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: q(and ? a + b : a * b), note: and ? `用加的了。${s.why}每一種第一步的選擇，都可以配上第二步的每一種。` : `用乘的了。${s.why}乘法是兩步都要做的時候用的。`, mistake: 'concept' },
          { v: q(and ? a * b * 2 : (a + b) * 2), note: '多乘了 $2$。這兩類東西本來就不同，不會因為先後再多一倍。', mistake: 'concept' },
        ]),
        hints: ['先想：做完這件事，要選一次還是選兩次？', '兩步都要做完，用乘的；只要做其中一件就完成，用加的。', and ? `第一步每選一個，第二步都有 $${b}$ 種可以配。一共有 $${a}$ 組這樣的情形。` : `把 $${a}$ 種和 $${b}$ 種放在一起，從裡面挑一個。`],
        steps: [{ do: `${and ? '兩步都要做，用乘的' : '選一個就完成，用加的'}，共 $${ans}$ 種`, show: val(and ? `${a}*${b}` : `${a}+${b}`, String(ans)), why: s.why }],
        seconds: 25,
      };
    }
    const place = p.scene === 0 ? ['甲地', '乙地', '丙地', '條路'] : ['一樓', '二樓', '三樓', '座樓梯'];
    const [A, B, C, w] = place as [string, string, string, string];
    if (level === 2) {
      const ans = a * b + c;
      return {
        kind: 'number',
        stem: `從${A}到${B}有 $${a}$ ${w}，從${B}到${C}有 $${b}$ ${w}，另外有 $${c}$ ${w}從${A}直達${C}（不經過${B}）。從${A}到${C}，不走回頭路，有幾種走法？`,
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: q(a + b + c), note: `全部相加了。經過${B}的走法要兩段都走，那兩段之間要用乘的。`, mistake: 'concept' },
          { v: q(a * b * c), note: `全部相乘了。直達的路不會和前面兩段一起走，要用加的。`, mistake: 'concept' },
          { v: q(a * b), note: '漏掉直達的走法。', mistake: 'careless' },
          { v: q(a * (b + c)), note: `把直達的路當成從${B}出發了。它是從${A}直接到${C}。`, mistake: 'misread' },
        ]),
        hints: [`先分成兩類：經過${B}，和不經過${B}。`, '同一類裡要連著走的兩段，用乘的；兩類之間，用加的。', `經過${B}的走法是 $${a}\\times${b}$ 種，再把直達的加進來。`],
        steps: [
          { do: `經過${B}：兩段都要走，用乘的`, show: val(`${a}*${b}`, String(a * b)), why: `第一段的每一種，都可以接第二段的 $${b}$ 種。` },
          { do: `加上直達的 $${c}$ 種，共 $${ans}$ 種`, show: val(`${a * b}+${c}`, String(ans)), why: '一趟只會是其中一類，兩類沒有重複，用加的。' },
        ],
        seconds: 50,
      };
    }
    // 來回，不走走過的路。
    const ans = a * b * (b - 1) * (a - 1);
    const steps: Step[] = [
      { do: '去程：兩段都要走', show: val(`${a}*${b}`, String(a * b)), why: '每一段各選一個，用乘的。' },
      { do: '回程：每一段都少一個可以選', show: val(`(${b}-1)*(${a}-1)`, String((b - 1) * (a - 1))), why: '去程走過的不能再走，所以各少 1。' },
      { do: `去程和回程都要完成，共 $${ans}$ 種`, show: val(`${a * b}*${(b - 1) * (a - 1)}`, String(ans)), why: '還是兩步都要做，用乘的。' },
    ];
    return {
      kind: 'number',
      stem: `從${A}到${B}有 $${a}$ ${w}，從${B}到${C}有 $${b}$ ${w}，${A}和${C}之間沒有別的路。從${A}出發，經過${B}到${C}，再經過${B}回到${A}，而且去程走過的回程不能再走。有幾種走法？`,
      answer: String(ans),
      traps: numberTraps(q(ans), [
        { v: q(a * b * a * b), note: '回程沒有扣掉走過的。', mistake: 'misread' },
        { v: q(a * b + (a - 1) * (b - 1)), note: '去程和回程都要完成，要用乘的，不是加的。', mistake: 'concept' },
        { v: q(a * b * (a * b - 1)), note: `只排除了「整趟走一模一樣」的情形。回程的每一段都不能重複，所以兩段各少 1。`, mistake: 'logic' },
        { v: q(a * b), note: '只算了去程。', mistake: 'careless' },
      ]),
      hints: ['先把整趟拆成四段：去、去、回、回。', '四段都要走，所以用乘的；再想每一段剩下幾個可以選。', `去程是 $${a}\\times${b}$。回程走到同一段時，少掉一個可以選。`],
      steps,
      seconds: 70,
    };
  },
  judge(p, candidate, level) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    let n = 0;
    if (level === 1) {
      const and = SCENES[p.scene]!.mode === 'and';
      const items = new Set<string>();
      for (const i of range(p.a)) for (const j of range(p.b)) if (and) items.add(`${i}-${j}`); else items.add(`a${i}`).add(`b${j}`);
      n = items.size;
    } else if (level === 2) {
      for (const _ of range(p.a)) for (const __ of range(p.b)) n++;
      for (const _ of range(p.c)) n++;
    } else for (const i of range(p.a)) for (const j of range(p.b)) for (const k of range(p.b)) for (const l of range(p.a)) if (k !== j && l !== i) n++;
    return qEq(v, q(n));
  },
});

interface Digits {
  set: number[];
  k: number;
  repeat: boolean;
  /** 第 3 級的條件。 */
  need?: 'even' | 'five' | 'odd';
}
const NEED = { even: { say: '偶數', test: (d: number) => d % 2 === 0, why: '個位是偶數，整個數就是偶數。' }, odd: { say: '奇數', test: (d: number) => d % 2 === 1, why: '個位是奇數，整個數就是奇數。' }, five: { say: ' $5$ 的倍數', test: (d: number) => d % 5 === 0, why: '個位是 0 或 5，整個數就是 $5$ 的倍數。' } } as const;
const ZH = ['零', '一', '二', '三', '四'];
const digitNumbers = defineGenerator<Digits>({
  skill: SKILL,
  family: 'digit-numbers',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const size = r.int(4, level === 1 ? 7 : 6);
    const pool = r.shuffle(range(9, 1)).slice(0, level === 1 ? size : size - 1);
    const set = (level === 1 ? pool : [0, ...pool]).sort((x, y) => x - y);
    if (level < 3) return { set, k: r.int(2, 3), repeat: level === 1 && r.next() < 0.4 };
    const need = r.pick(['even', 'odd', 'five'] as const);
    const last = set.filter(NEED[need].test);
    // 個位至少兩種、但不是全部，分類才有意義。
    return last.length < 2 || last.length === set.length ? null : { set, k: 3, repeat: false, need };
  },
  fallback: (level) => (level === 1 ? { set: [1, 2, 3, 4, 5], k: 3, repeat: false } : level === 2 ? { set: [0, 1, 2, 3, 4], k: 3, repeat: false } : { set: [0, 1, 2, 3, 4], k: 3, repeat: false, need: 'even' }),
  build(p, level) {
    const n = p.set.length;
    const base = `用 $${p.set.map(String).join('$、$')}$ 這 $${n}$ 個數字組成${ZH[p.k]}位數，${p.repeat ? '每個數字可以重複使用' : '每個數字最多用一次'}`;
    if (level === 1) {
      const expr = p.repeat ? range(p.k).map(() => n).join('*') : fallExpr(n, p.k);
      const ans = p.repeat ? n ** p.k : perm(n, p.k);
      return {
        kind: 'number',
        stem: `${base}。可以組成幾個？`,
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: q(p.repeat ? perm(n, p.k) : n ** p.k), note: p.repeat ? '數字可以重複，所以每一格都有同樣多種選擇，不用一直少 1。' : '數字不能重複，用過的就少一個，後面的格子選擇會變少。', mistake: 'misread' },
          { v: q(n * p.k), note: '把個數和位數相乘了。每一格都要填，要把**每一格的選擇數**乘起來。', mistake: 'concept' },
          { v: q(p.repeat ? n * p.k : range(p.k).reduce((s, i) => s + n - i, 0)), note: '用加的了。每一格都要填完，是一步接一步，用乘的。', mistake: 'concept' },
        ]),
        hints: ['先畫出格子，一位一格。', p.repeat ? '每一格都要填，用乘的；數字可以重複，所以每格的選擇一樣多。' : '每一格都要填，用乘的；填過的數字不能再用。', `第一格有 $${n}$ 種可以選，第二格有 $${p.repeat ? n : n - 1}$ 種。`],
        steps: [
          { do: `一格一格填：${range(p.k).map((i) => `第${ZH[i + 1]}格 $${p.repeat ? n : n - i}$ 種`).join('、')}`, why: p.repeat ? '數字可以重複，每一格都從全部的數字裡選。' : '每用掉一個數字，下一格就少一種。' },
          { do: `全部乘起來，共 $${ans}$ 個`, show: val(expr, String(ans)), why: '每一格都要填，用乘的。' },
        ],
        seconds: 35,
      };
    }
    if (level === 2) {
      const rest = perm(n - 1, p.k - 1);
      const ans = (n - 1) * rest;
      return {
        kind: 'number',
        stem: `${base}。可以組成幾個？`,
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: q(perm(n, p.k)), note: '把 0 放在最前面的也算進去了。最高位是 0，就不是這個位數了。', mistake: 'concept' },
          { v: q(perm(n - 1, p.k)), note: '把 0 整個丟掉了。0 不能放最高位，但可以放在其他位置。', mistake: 'logic' },
          { v: q((n - 1) * n ** (p.k - 1)), note: '用過的數字又重複用了。', mistake: 'misread' },
        ]),
        hints: ['先看哪一格有特別的限制。', '最高位不能放 0。有限制的格子先填。', `最高位有 $${n - 1}$ 種可以選。填完之後，0 又可以用了，所以下一格還有 $${n - 1}$ 種。`],
        steps: [
          { do: `最高位不能是 0，有 $${n - 1}$ 種`, show: val(`${n}-1`, String(n - 1)), why: '最高位是 0，位數就會少一位。' },
          { do: `其他格子從剩下的 $${n - 1}$ 個數字（包含 0）裡選，共 $${ans}$ 個`, show: val(`${n - 1}*${fallExpr(n - 1, p.k - 1)}`, String(ans)), why: '最高位用掉一個，但 0 還在，所以第二格也是同樣多種。' },
        ],
        seconds: 50,
      };
    }
    const need = NEED[p.need!];
    const last = p.set.filter(need.test);
    const hasZero = last.includes(0);
    const others = last.filter((x) => x !== 0).length;
    const zeroCase = hasZero ? (n - 1) * (n - 2) : 0;
    const otherCase = others * (n - 2) * (n - 2);
    const ans = zeroCase + otherCase;
    const steps: Step[] = [{ do: `先看個位：能用的是 $${last.join('$、$')}$`, why: need.why }];
    if (hasZero) steps.push({ do: '個位是 0：最高位和中間那一位都從其他數字選', show: val(`${n - 1}*${n - 2}`, String(zeroCase)), why: '0 已經用在個位，最高位不會再碰到它。' });
    steps.push({ do: `個位不是 0：個位有 $${others}$ 種，最高位要避開個位和 0`, show: val(`${others}*${n - 2}*${n - 2}`, String(otherCase)), why: `最高位剩 $${n - 2}$ 種；中間那一位又可以用 0，也是 $${n - 2}$ 種。` });
    if (hasZero) steps.push({ do: `兩類相加，共 $${ans}$ 個`, show: val(`${zeroCase}+${otherCase}`, String(ans)), why: '個位不會同時是 0 又不是 0，兩類沒有重複，用加的。' });
    else steps.push({ do: `所以共有 $${ans}$ 個`, show: val(`${others}*${(n - 2) ** 2}`, String(ans)), why: '每一格都要填，用乘的。' });
    return {
      kind: 'number',
      stem: `${base}。其中${need.say}有幾個？`,
      answer: String(ans),
      traps: numberTraps(q(ans), [
        { v: q(last.length * (n - 1) * (n - 2)), note: '把最高位是 0 的也算進去了。', mistake: 'concept' },
        { v: hasZero ? q(last.length * (n - 2) * (n - 2)) : null, note: '個位是 0 的時候，最高位的選擇比較多，要另外算。', mistake: 'logic' },
        { v: q((n - 1) * (n - 1) * (n - 2)), note: `這是全部的三位數，還沒有挑出${need.say}。`, mistake: 'misread' },
        { v: hasZero ? q(otherCase) : null, note: '漏掉個位是 0 的那一類。', mistake: 'careless' },
      ]),
      hints: [`先想：是不是${need.say}，要看哪一位？`, hasZero ? '個位和最高位都有限制。把個位是不是 0 分成兩類來算。' : '個位和最高位都有限制，先填個位，再填最高位，最後填中間。', hasZero ? `個位是 0 的有 $${n - 1}\\times${n - 2}$ 個；再算個位不是 0 的。` : `個位有 $${others}$ 種；最高位不能是 0，也不能和個位相同。`],
      steps,
      seconds: 100,
    };
  },
  // 把這個範圍的每一個數都看過一次。
  judge(p, candidate) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    let count = 0;
    for (let x = 10 ** (p.k - 1); x < 10 ** p.k; x++) {
      const ds = [...String(x)].map(Number);
      if (!ds.every((d) => p.set.includes(d)) || (!p.repeat && new Set(ds).size !== ds.length)) continue;
      if (p.need === 'even' ? x % 2 === 0 : p.need === 'odd' ? x % 2 === 1 : p.need === 'five' ? x % 5 === 0 : true) count++;
    }
    return qEq(v, q(count));
  },
});

export const COUNTING: readonly GeneratorSpec[] = [route, digitNumbers];
