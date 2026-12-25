/** f.math.matrix-read 看懂矩陣的列與行、列乘行。橫的是列、直的是行。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q } from '../../rational';
import { numberTraps, sid } from '../util';
import { pn, range, val } from './kit-b';

const SKILL = sid('f.math.matrix-read');
const ORDER = sid('f.math.order-ops');
type M = number[][];
const show = (m: ReadonlyArray<ReadonlyArray<number | string>>): string => `\\begin{bmatrix}${m.map((r) => r.join('&')).join('\\\\')}\\end{bmatrix}`;
const prod = (r: readonly number[], c: readonly number[]): number => r.reduce((s, x, i) => s + x * c[i]!, 0);
const expr = (r: readonly number[], c: readonly number[]): string => r.map((x, i) => `${pn(x)}*${pn(c[i]!)}`).join('+');
const col = (m: M, j: number): number[] => m.map((r) => r[j]!);

interface Entry {
  a: M;
  b?: M;
  i: number;
  j: number;
  /** 第 3 級：A 的這一格換成 k。 */
  hole?: number;
  /** 第 1 級的第二格。 */
  i2?: number;
  j2?: number;
}
const entry = defineGenerator<Entry>({
  skill: SKILL,
  family: 'entry',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const make = (m: number, n: number, lo: number, hi: number): M => range(m).map(() => range(n).map(() => r.int(lo, hi)));
    if (level === 1) {
      const a = make(r.int(2, 3), 3, -9, 9);
      const [i, j, i2, j2] = [r.int(0, 1), r.int(0, 1), r.int(0, a.length - 1), r.int(0, a.length - 1)];
      // 兩格不同，而且列行寫反時會讀到不一樣的結果。
      return (i === i2 && j === j2) || a[i]![j]! - a[i2]![j2]! === a[j]![i]! - a[j2]![i2]! ? null : { a, i, j, i2, j2 };
    }
    const n = level === 2 ? r.int(2, 3) : 2;
    const [a, b] = [make(2, n, -4, 5), make(n, 2, -4, 5)];
    const [i, j] = [r.int(0, 1), r.int(0, 1)];
    if ([...a[i]!, ...col(b, j)].filter((x) => x === 0).length > (level === 2 ? 1 : 0)) return null;
    return { a, b, i, j, ...(level === 3 ? { hole: r.int(0, 1) } : {}) };
  },
  fallback: (level) => (level === 1 ? { a: [[1, 2, 3], [4, 5, 6]], i: 0, j: 1, i2: 1, j2: 1 } : { a: [[1, 2], [3, 4]], b: [[5, 1], [2, 3]], i: 0, j: 1, ...(level === 3 ? { hole: 0 } : {}) }),
  build(p, level) {
    const [I, J] = [p.i + 1, p.j + 1];
    if (level === 1) {
      const [I2, J2] = [p.i2! + 1, p.j2! + 1];
      const [x, y] = [p.a[p.i]![p.j]!, p.a[p.i2!]![p.j2!]!];
      const ans = x - y;
      return {
        kind: 'number',
        stem: `矩陣 $A=${show(p.a)}$。把 $A$ 的第 $${I}$ 列第 $${J}$ 行，減去第 $${I2}$ 列第 $${J2}$ 行，等於多少？`,
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: q(p.a[p.j]![p.i]! - p.a[p.j2!]![p.i2!]!), note: '列和行看反了。橫的一排是列，直的一排是行。', mistake: 'word_meaning' },
          { v: q(x + y), note: '題目要相減，你用加的了。', mistake: 'misread' },
          { v: q(-ans), note: '減的先後反了。', mistake: 'careless', skill: sid('f.math.integers') },
        ]),
        hints: ['矩陣裡，橫的一排叫做「列」，直的一排叫做「行」。', '先由上往下數到那一列，再由左往右數到那一行。', `第 $${I}$ 列由左到右是 $${p.a[p.i]!.join(',\\ ')}$。`],
        steps: [
          { do: `第 $${I}$ 列第 $${J}$ 行是 $${x}$，第 $${I2}$ 列第 $${J2}$ 行是 $${y}$`, why: '先數橫的列（由上往下），再數直的行（由左往右）。' },
          { do: `相減得到 $${ans}$`, show: val(`${x}-${pn(y)}`, String(ans)), why: y < 0 ? '減負數等於加正數。' : '讀對兩格之後，再照順序相減。', skill: sid('f.math.integers') },
        ],
        seconds: 25,
      };
    }
    const b = p.b!;
    const [row, c] = [p.a[p.i]!, col(b, p.j)];
    const ans = prod(row, c);
    if (level === 2)
      return {
        kind: 'number',
        stem: `$A=${show(p.a)}$、$B=${show(b)}$。乘積 $AB$ 的第 $${I}$ 列第 $${J}$ 行是多少？`,
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: q(prod(p.a[p.j]!, col(b, p.i))), note: `列和行配反了。要用 $A$ 的第 $${I}$ 列和 $B$ 的第 $${J}$ 行。`, mistake: 'misread' },
          { v: row.length === 2 ? q(row[p.j]! * b[p.i]![p.j]!) : null, note: '把同一個位置的兩個數相乘了。矩陣乘法是「一整列」配「一整行」。', mistake: 'concept' },
          { v: row.length === 2 ? q(prod(row, b[p.j]!)) : null, note: '$B$ 要看直的一行，你用成橫的一列了。', mistake: 'concept' },
          { v: q(row.reduce((s, x) => s + x, 0) * c.reduce((s, x) => s + x, 0)), note: '先各自加起來再相乘了。要一對一對先乘，最後才加。', mistake: 'concept' },
        ]),
        hints: ['乘積裡的一格，是由 $A$ 的一整列和 $B$ 的一整行算出來的。', '對應的數一對一對相乘，再全部加起來。', `用 $A$ 的第 $${I}$ 列 $(${row.join(',\\ ')})$，配 $B$ 的第 $${J}$ 行 $(${c.join(',\\ ')})$。`],
        steps: [
          { do: `取 $A$ 的第 $${I}$ 列 $(${row.join(',\\ ')})$ 和 $B$ 的第 $${J}$ 行 $(${c.join(',\\ ')})$`, why: '左邊的矩陣看列，右邊的矩陣看行。' },
          { do: `一對一對相乘再相加，得到 $${ans}$`, show: val(expr(row, c), String(ans)), why: '第一個配第一個，第二個配第二個。', skill: ORDER },
        ],
        seconds: 45,
      };
    const h = p.hole!;
    const o = 1 - h;
    const k = row[h]!;
    const masked = p.a.map((r, i) => r.map((x, j) => (i === p.i && j === h ? 'k' : x)));
    const rest = row[o]! * c[o]!;
    const at = { k: String(k) };
    const kc = c[h] === 1 ? 'k' : c[h] === -1 ? '-k' : `${c[h]!}*k`;
    const whole = `${kc}+${pn(rest)}`;
    return {
      kind: 'number',
      stem: `$A=${show(masked)}$、$B=${show(b)}$。已知乘積 $AB$ 的第 $${I}$ 列第 $${J}$ 行是 $${ans}$，$k$ 是多少？`,
      answer: String(k),
      traps: numberTraps(q(k), [
        { v: q(ans + rest, c[h]!), note: '移項的時候正負號弄錯了。要從結果裡減掉另一項。', mistake: 'calculation', skill: sid('f.math.linear-eq') },
        { v: b[p.j]![h]! !== 0 ? q(ans - row[o]! * b[p.j]![o]!, b[p.j]![h]!) : null, note: '$B$ 要看直的一行，你用成橫的一列了。', mistake: 'concept' },
        { v: q(ans - rest), note: `這是 $${pn(c[h]!)}k$ 的值，還要除以 $${c[h]!}$。`, mistake: 'careless' },
        { v: q(ans, c[h]!), note: '漏掉了另一對相乘的數。', mistake: 'careless' },
      ]),
      hints: ['先寫出這一格是怎麼算出來的。', `用 $A$ 的第 $${I}$ 列配 $B$ 的第 $${J}$ 行，寫成含 $k$ 的式子。`, `不含 $k$ 的那一對，乘起來是 $${rest}$。`],
      steps: [
        { do: `用 $A$ 的第 $${I}$ 列配 $B$ 的第 $${J}$ 行，列出方程式`, show: val(whole, String(ans), { at }), why: '一對一對相乘，再加起來，要等於題目給的數。' },
        { do: '把不含 $k$ 的項移到右邊', show: val(kc, String(ans - rest), { at, iff: { l: whole, op: '=', r: String(ans) } }), why: `兩邊都減掉 $${rest}$。`, skill: sid('f.math.linear-eq') },
        { do: `得到 $k=${k}$`, show: val('k', String(k), { at, iff: { l: kc, op: '=', r: String(ans - rest) } }), why: `兩邊除以 $k$ 前面的數 $${c[h]!}$。`, skill: sid('f.math.linear-eq') },
      ],
      seconds: 75,
    };
  },
  // 用「乘上標準向量」取出一格：把 B 的那一行做成 A 各行的加權和。
  judge(p, candidate, level) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const x = Number(v.n) / Number(v.d);
    if (level === 1) {
      const cell = (i: number, j: number): number => p.a.map((r) => r.filter((_, t) => t === j)[0]!)[i]!;
      return x + cell(p.i2!, p.j2!) === cell(p.i, p.j);
    }
    const a = p.a.map((r) => r.slice());
    const target = prod(p.a[p.i]!, col(p.b!, p.j));
    if (level === 3) a[p.i]![p.hole!] = x;
    let sum = a.map(() => 0);
    p.b!.forEach((br, t) => (sum = sum.map((s, i) => s + br[p.j]! * a[i]![t]!)));
    return level === 2 ? x === sum[p.i] : Math.abs(sum[p.i]! - target) < 1e-9;
  },
});

const WHO = [
  ['小光', '小雨'],
  ['一年級', '二年級'],
  ['甲隊', '乙隊'],
] as const;
const GOODS = [
  ['原子筆', '筆記本', '枝', '本'],
  ['蘋果', '橘子', '個', '個'],
  ['茶', '果汁', '杯', '杯'],
  ['麵包', '牛奶', '個', '瓶'],
] as const;
interface Cost {
  who: number;
  goods: number;
  n: M;
  price: M;
  i: number;
  j: number;
}
const tableCost = defineGenerator<Cost>({
  skill: SKILL,
  family: 'table-cost',
  version: 1,
  source: 'calc',
  draw(r) {
    const n = range(2).map(() => range(2).map(() => r.int(1, 9)));
    const price = range(2).map(() => range(2).map(() => r.int(3, 12) * 5));
    const [i, j] = [r.int(0, 1), r.int(0, 1)];
    if (n[0]!.join() === n[1]!.join() || n[i]![0] === n[i]![1]) return null;
    const costs = [0, 1].map((s) => prod(n[i]!, col(price, s)));
    return costs[0] === costs[1] || price.some((x) => x[0] === x[1]) ? null : { who: r.int(0, WHO.length - 1), goods: r.int(0, GOODS.length - 1), n, price, i, j };
  },
  fallback: () => ({ who: 0, goods: 0, n: [[3, 2], [1, 5]], price: [[15, 20], [25, 10]], i: 0, j: 1 }),
  build(p, level) {
    const who = WHO[p.who]!;
    const [g1, g2, u1, u2] = GOODS[p.goods]!;
    const shops = ['甲店', '乙店'];
    const [i, j] = [p.i, p.j];
    const row = p.n[i]!;
    const cost = (w: number, s: number): number => prod(p.n[w]!, col(p.price, s));
    const setup = `$N=${show(p.n)}$ 的第 $1$ 列是${who[0]}、第 $2$ 列是${who[1]}要買的數量，第 $1$ 行是${g1}（${u1}）、第 $2$ 行是${g2}（${u2}）。`;
    const setup2 = `$P=${show(p.price)}$ 的第 $1$ 列是${g1}、第 $2$ 列是${g2}的單價（元），第 $1$ 行是${shops[0]!}、第 $2$ 行是${shops[1]!}。`;
    const ans = cost(i, j);
    const wrongRow = cost(1 - i, j);
    const wrongShop = cost(i, 1 - j);
    if (level === 1) {
      const c = col(p.price, 0);
      const total = prod(row, c);
      return {
        kind: 'number',
        stem: `$${show(p.n)}$ 記錄要買的數量：第 $1$ 列是${who[0]}、第 $2$ 列是${who[1]}；第 $1$ 行是${g1}、第 $2$ 行是${g2}。${g1}每${u1} $${c[0]!}$ 元，${g2}每${u2} $${c[1]!}$ 元。${who[i]!}一共要付多少元？`,
        answer: String(total),
        traps: numberTraps(q(total), [
          { v: q(prod(p.n[1 - i]!, c)), note: `看成${who[1 - i]!}那一列了。`, mistake: 'misread' },
          { v: q(prod(col(p.n, i), c)), note: `你讀了直的一行。一個人（或一隊）要買的東西寫在橫的一列。`, mistake: 'concept' },
          { v: q(prod(row, [c[1]!, c[0]!])), note: '數量和單價配錯了。', mistake: 'careless' },
          { v: q((row[0]! + row[1]!) * (c[0]! + c[1]!)), note: '把數量和單價各自加起來再相乘了。要各算各的，再加起來。', mistake: 'concept' },
        ]),
        hints: [`先找出${who[i]!}在哪一列。`, '同一列裡，每個數量乘上自己的單價，再加起來。', `${who[i]!}要買 $${row[0]!}$ ${u1}${g1}、$${row[1]!}$ ${u2}${g2}。`],
        steps: [
          { do: `讀出${who[i]!}那一列：${g1} $${row[0]!}$ ${u1}、${g2} $${row[1]!}$ ${u2}`, why: '一列是一個對象，橫著讀。' },
          { do: `數量乘單價再相加，共 $${total}$ 元`, show: val(expr(row, c), String(total)), why: '這就是「一列乘一行」：對應的數相乘再相加。', skill: ORDER },
        ],
        seconds: 40,
      };
    }
    if (level === 2)
      return {
        kind: 'number',
        stem: `${setup}${setup2}乘積 $NP$ 裡，代表「${who[i]!}在${shops[j]!}買要付的總價」的那一格是多少？`,
        answer: String(ans),
        traps: numberTraps(q(ans), [
          { v: q(wrongShop), note: `這是在${shops[1 - j]!}買的總價。店家看的是 $P$ 的行。`, mistake: 'misread' },
          { v: q(wrongRow), note: `這是${who[1 - i]!}要付的錢。對象看的是 $N$ 的列。`, mistake: 'misread' },
          { v: q(prod(row, p.price[j]!)), note: '$P$ 要看直的一行（同一家店的兩種單價），你用成橫的一列了。', mistake: 'concept' },
        ]),
        hints: [`${who[i]!}是 $N$ 的第幾列？${shops[j]!}是 $P$ 的第幾行？`, '一列配一行：數量乘以同一種東西的單價，再加起來。', `用 $N$ 的第 $${i + 1}$ 列 $(${row.join(',\\ ')})$，配 $P$ 的第 $${j + 1}$ 行 $(${col(p.price, j).join(',\\ ')})$。`],
        steps: [
          { do: `${who[i]!}是 $N$ 的第 $${i + 1}$ 列，${shops[j]!}是 $P$ 的第 $${j + 1}$ 行，所以找 $NP$ 的第 $${i + 1}$ 列第 $${j + 1}$ 行`, why: '乘積的列跟著左邊，行跟著右邊。' },
          { do: `一對一對相乘再相加，總價是 $${ans}$ 元`, show: val(expr(row, col(p.price, j)), String(ans)), why: '數量乘單價，兩種東西加起來。', skill: ORDER },
        ],
        seconds: 60,
      };
    const [c0, c1] = [cost(i, 0), cost(i, 1)];
    const diff = Math.abs(c0 - c1);
    const cheap = c0 < c1 ? 0 : 1;
    return {
      kind: 'number',
      stem: `${setup}${setup2}${who[i]!}要在同一家店買齊。選比較便宜的那一家，會比另一家省多少元？`,
      answer: String(diff),
      traps: numberTraps(q(diff), [
        { v: q(Math.abs(cost(1 - i, 0) - cost(1 - i, 1))), note: `這是${who[1 - i]!}能省的錢，看錯列了。`, mistake: 'misread' },
        { v: q(Math.min(c0, c1)), note: '這是便宜的那家要付的總價，題目問的是省多少。', mistake: 'misread' },
        { v: q(Math.abs(prod(row, p.price[0]!) - prod(row, p.price[1]!))), note: '$P$ 要看直的一行（同一家店），你用成橫的一列了。', mistake: 'concept' },
        { v: q(Math.abs(p.price[0]![0]! + p.price[1]![0]! - p.price[0]![1]! - p.price[1]![1]!)), note: '只比了單價，沒有乘上要買的數量。', mistake: 'concept' },
      ]),
      hints: [`先只看${who[i]!}那一列。`, '在兩家店各要付多少？各算一次「一列乘一行」，再相減。', `在${shops[0]!}要付 $${c0}$ 元。用同一列，再配 $P$ 的第 $2$ 行。`],
      steps: [
        { do: `在${shops[0]!}要付的錢`, show: val(expr(row, col(p.price, 0)), String(c0)), why: `$N$ 的第 $${i + 1}$ 列配 $P$ 的第 $1$ 行。`, skill: ORDER },
        { do: `在${shops[1]!}要付的錢`, show: val(expr(row, col(p.price, 1)), String(c1)), why: `同一列，改配 $P$ 的第 $2$ 行。`, skill: ORDER },
        { do: `${shops[cheap]!}比較便宜，省 $${diff}$ 元`, show: val(`${Math.max(c0, c1)}-${Math.min(c0, c1)}`, String(diff)), why: '兩個總價相減。' },
      ],
      seconds: 90,
    };
  },
  // 一件一件付錢，加起來比較。
  judge(p, candidate, level) {
    const v = parseNumber(candidate)?.value;
    if (!v) return false;
    const pay = (shop: number): number => {
      let sum = 0;
      for (const g of [0, 1]) for (let t = 0; t < p.n[p.i]![g]!; t++) sum += p.price[g]![shop]!;
      return sum;
    };
    const x = Number(v.n) / Number(v.d);
    return x === (level === 1 ? pay(0) : level === 2 ? pay(p.j) : Math.max(pay(0), pay(1)) - Math.min(pay(0), pay(1)));
  },
});

export const MATRIX_READ: readonly GeneratorSpec[] = [entry, tableCost];
