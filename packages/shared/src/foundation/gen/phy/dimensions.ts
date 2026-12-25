/**
 * f.phy.dimensions 用單位檢查式子（因次）。
 * build 用表裡寫好的次方（kg、m、s、A）；judge 不看次方，改用每一個量的定義（def），把四個基本單位各放大不同的倍數，
 * 看兩邊放大的倍數一不一樣。表寫錯或程式寫錯都會被抓到。
 */
import { evalExpr } from '../../expr';
import { defineGenerator, type DraftOption, type GeneratorSpec, type Rand } from '../../generator';
import { q, qEq, qMul, type Q } from '../../rational';
import type { TableRow } from '../../types';
import { sid } from '../util';

const SKILL = sid('f.phy.dimensions');
export interface QuantityRow extends TableRow {
  name: string;
  /** 式子裡的字母。 */
  v: string;
  /** 專用單位的寫法；沒有是 null。 */
  unit: string | null;
  /** kg、m、s、A 的次方。 */
  dim: [number, number, number, number];
  /** 用別的量寫出的定義；基本量是 null。 */
  def: string | null;
  /** 說明用的一句話。 */
  how: string;
}
type Dim = readonly [number, number, number, number];
const same = (a: Dim, b: Dim): boolean => a.every((x, i) => x === b[i]);
const mix = (a: Dim, i: number, b: Dim, j: number): Dim => [0, 1, 2, 3].map((k) => a[k]! * i + b[k]! * j) as unknown as Dim;
const BASE = ['kg', 'm', 's', 'A'] as const;
const isBase = (d: Dim): boolean => d.filter((x) => x !== 0).length === 1 && d.some((x) => x === 1);

/** 次方 → \mathrm{kg\cdot m/s^2}。 */
function unitTex(d: Dim): string {
  const part = (sign: 1 | -1): string[] => BASE.flatMap((u, i) => (d[i]! * sign > 0 ? [Math.abs(d[i]!) === 1 ? u : `${u}^${Math.abs(d[i]!)}`] : []));
  const [up, down] = [part(1), part(-1)];
  const top = up.join('\\cdot ') || '1';
  return `\\mathrm{${top}${down.length === 0 ? '' : down.length === 1 ? `/${down[0]}` : `/(${down.join('\\cdot ')})`}}`;
}
/** 這個次方組合是表裡的哪個量。 */
const whose = (d: Dim, rows: readonly QuantityRow[]): string | null => rows.find((r) => same(r.dim, d))?.name ?? null;

/** 把 kg、m、s、A 換成 2、3、5、7 倍小的單位時，這個量的數字會變成幾倍。只用定義算。 */
const SCALE: Record<string, Q> = { mass: q(2), length: q(3), time: q(5), current: q(7) };
function scaleOf(id: string, defs: Readonly<Record<string, string | null>>): Q {
  const def = defs[id];
  if (!def) return SCALE[id]!;
  const names = [...new Set(def.match(/[a-z]+/g) ?? [])];
  const v = evalExpr(def, Object.fromEntries(names.map((x) => [x, scaleOf(x, defs)])));
  if (typeof v === 'number') throw new RangeError(`定義算不出精確值：${def}`);
  return v;
}

interface Params {
  mode: 'one' | 'two' | 'name' | 'form' | 'power';
  x: QuantityRow;
  y: QuantityRow;
  /** 正解的次方：x^i · y^j（power 模式是次方的兩倍）。 */
  i: number;
  j: number;
  z: QuantityRow | null;
  wrong: Array<{ i: number; j: number; dim: Dim; text: string; note: string }>;
  right: string;
  defs: Record<string, string | null>;
}
/** 名稱 → 代號，judge 查定義用；@ 開頭才不會和代號混在一起。 */
const idOf = (name: string, defs: Readonly<Record<string, string | null>>): string | null => defs[`@${name}`] ?? null;
const defsOf = (rows: readonly QuantityRow[]): Record<string, string | null> => Object.fromEntries(rows.flatMap((r) => [[r.id, r.def], [`@${r.name}`, r.id]]));
const powTex = (v: string, k: number): string => (k === 1 ? v : `${v}^{${k}}`);
/** x^i·y^j 的分數寫法。 */
function formTex(x: QuantityRow, i: number, y: QuantityRow, j: number): string {
  const up = [i > 0 ? powTex(x.v, i) : '', j > 0 ? powTex(y.v, j) : ''].filter(Boolean).join('\\,');
  const down = [i < 0 ? powTex(x.v, -i) : '', j < 0 ? powTex(y.v, -j) : ''].filter(Boolean).join('\\,');
  return down ? `\\dfrac{${up || '1'}}{${down}}` : up;
}
const say = (x: QuantityRow): string => `${x.name} $${x.v}$`;
const showUnit = (r: QuantityRow): string => (r.unit && !isBase(r.dim) ? `$\\mathrm{${r.unit}}$，也就是 $${unitTex(r.dim)}$` : `$${unitTex(r.dim)}$`);

function pair(r: Rand, rows: readonly QuantityRow[], powers: ReadonlyArray<readonly [number, number]>, double: boolean): Pick<Params, 'x' | 'y' | 'i' | 'j' | 'z'> | null {
  for (let k = 0; k < 400; k++) {
    const x = r.pick(rows);
    const y = r.pick(rows);
    const [i, j] = r.pick(powers);
    // 大寫 V 與小寫 v 只差大小寫，放在同一個式子裡看不清楚。
    if (x.v.toLowerCase() === y.v.toLowerCase() || same(x.dim, y.dim)) continue;
    const d = mix(x.dim, i, y.dim, j);
    const z = rows.find((w) => same(double ? mix(w.dim, 2, w.dim, 0) : w.dim, d) && w.id !== x.id && w.id !== y.id && w.v !== x.v && w.v !== y.v);
    if (z) return { x, y, i, j, z };
  }
  return null;
}
const SIMPLE = [[1, 1], [1, -1], [-1, 1]] as const;
const SQUARE = [[2, 1], [2, -1], [1, 2], [-1, 2], [1, -2], [-2, 1]] as const;
/** 次方的兩倍：一半的次方寫成奇數。 */
const HALVES = [[1, -1], [-1, 1], [1, 1], [2, 1], [1, 2], [2, -1], [-1, 2], [2, -2], [-2, 2], [4, -2], [-2, 4], [2, 2], [4, 2], [2, 4]] as const;
const half = (k: number): string => (k % 2 === 0 ? String(k / 2) : `${k < 0 ? '-' : ''}\\frac{${Math.abs(k)}}{2}`);
const powerText = (i: number, j: number): string => `$x=${half(i)},\\ y=${half(j)}$`;

const baseUnit = defineGenerator<Params, QuantityRow>({
  skill: SKILL,
  family: 'base-unit',
  version: 1,
  source: 'table',
  table: 'quantities',
  draw(r, level, rows) {
    const defs = defsOf(rows);
    if (level === 1) {
      const x = r.pick(rows.filter((w) => !isBase(w.dim)));
      const near: Dim[] = r.shuffle([[0, 0, 1, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, -1, 0, 0], [x.dim[0] ? -1 : 1, 0, 0, 0]] as Dim[]).map((d) => mix(x.dim, 1, d, 1));
      const ok = near.filter((d) => d.some((v) => v !== 0) && d.every((v) => Math.abs(v) <= 4));
      return { mode: 'one', x, y: x, i: 1, j: 0, z: null, right: `$${unitTex(x.dim)}$`, defs, wrong: ok.map((d) => ({ i: 0, j: 0, dim: d, text: `$${unitTex(d)}$`, note: whose(d, rows) ? `這是${whose(d, rows)!}的單位。` : '次方對不起來，照定義一步一步換一次。' })) };
    }
    const p = pair(r, rows, level === 2 ? SIMPLE : [...SIMPLE, ...SQUARE], false);
    if (!p?.z) return null;
    const z = p.z;
    if (level === 2) {
      const alt = r.shuffle(SIMPLE.filter(([i, j]) => i !== p.i || j !== p.j)).map(([i, j]) => mix(p.x.dim, i, p.y.dim, j));
      const list = [...alt, mix(z.dim, 1, [0, 0, 1, 0], 1), mix(z.dim, 1, [0, 1, 0, 0], 1), mix(z.dim, 1, [0, 0, 1, 0], -1)].filter((d) => !same(d, z.dim) && d.some((v) => v !== 0) && d.every((v) => Math.abs(v) <= 5));
      return { mode: 'two', ...p, right: `$${unitTex(z.dim)}$`, defs, wrong: list.map((d) => ({ i: 0, j: 0, dim: d, text: `$${unitTex(d)}$`, note: whose(d, rows) ? `這是${whose(d, rows)!}的單位。照式子再約分一次。` : '相乘時次方相加，相除時次方相減，再算一次。' })) };
    }
    const others = r.shuffle(rows.filter((w) => !same(w.dim, z.dim))).slice(0, 3);
    return { mode: 'name', ...p, right: z.name, defs, wrong: others.map((w) => ({ i: 0, j: 0, dim: w.dim, text: w.name, note: `${w.name}的單位是 $${unitTex(w.dim)}$，對不起來。` })) };
  },
  fallback(_level, rows) {
    const x = rows.find((w) => w.id === 'force')!;
    return { mode: 'one', x, y: x, i: 1, j: 0, z: null, right: `$${unitTex(x.dim)}$`, defs: defsOf(rows), wrong: rows.filter((w) => ['speed', 'accel', 'work', 'momentum'].includes(w.id)).map((w) => ({ i: 0, j: 0, dim: w.dim, text: `$${unitTex(w.dim)}$`, note: `這是${w.name}的單位。` })) };
  },
  build(p) {
    const wrong: DraftOption[] = p.wrong.map(({ text, note }) => ({ text, note, mistake: 'concept' }));
    const { x, y } = p;
    if (p.mode === 'one')
      return {
        kind: 'single',
        stem: `**${x.name}**的單位${x.unit ? `（$\\mathrm{${x.unit}}$）` : ''}，用公斤、公尺、秒${x.dim[3] ? '、安培' : ''}寫出來是哪一個？`,
        correct: { text: p.right, note: x.how },
        wrong,
        hints: ['先想這個量是用哪些量算出來的。', '把定義裡的每一個量都換成單位，照樣相乘、相除。', x.how.split('，所以')[0]!.replace(/。$/, '') + '。接著把單位代進去。'],
        steps: [{ do: '寫出它的定義，把每個量換成單位', why: x.how }, { do: `整理相同的單位，得到 ${p.right}`, why: '單位可以像數字一樣相乘、約分。' }],
        seconds: 40,
      };
    const form = formTex(x, p.i, y, p.j);
    const steps = [
      { do: `先寫出兩個量的單位：${x.name}是 ${showUnit(x)}；${y.name}是 ${showUnit(y)}`, why: '有專用名稱的單位，先拆成公斤、公尺、秒、安培。' },
      { do: `照 $${form}$ 相乘、相除並約分，得到 $${unitTex(p.z!.dim)}$${p.mode === 'name' ? `，和**${p.right}**的單位相同` : ''}`, why: '相乘時次方相加，相除時次方相減。' },
    ];
    return {
      kind: 'single',
      stem: p.mode === 'two' ? `${say(x)} 和${say(y)} 合成 $${form}$。它的單位用基本單位寫出來是哪一個？` : `${say(x)} 和${say(y)} 合成 $${form}$。它的單位和下面哪一個量相同？`,
      correct: { text: p.right, note: `約分之後是 $${unitTex(p.z!.dim)}$，${p.z!.how.replace(/。$/, '')}。` },
      wrong,
      hints: ['先不管數字，只看每個字母代表的單位。', '有專用名稱的單位，先拆成公斤、公尺、秒、安培。', `${x.name}是 $${unitTex(x.dim)}$，${y.name}是 $${unitTex(y.dim)}$，照式子約分。`],
      steps,
      seconds: p.mode === 'two' ? 60 : 75,
    };
  },
  judge(p, candidate) {
    const right = qMul(power(scaleOf(p.x.id, p.defs), p.i), power(scaleOf(p.y.id, p.defs), p.j));
    if (p.mode === 'name') {
      const id = idOf(candidate, p.defs);
      return id !== null && qEq(scaleOf(id, p.defs), right);
    }
    const v = scaleTex(candidate);
    return v !== null && qEq(v, right);
  },
});
const power = (v: Q, k: number): Q => (k >= 0 ? q(v.n ** BigInt(k), v.d ** BigInt(k)) : q(v.d ** BigInt(-k), v.n ** BigInt(-k)));
/** 從選項的單位文字算出放大的倍數（不看表裡的次方）。 */
function scaleTex(text: string): Q | null {
  const m = /^\$\\mathrm\{(.+)\}\$$/.exec(text);
  if (!m) return null;
  const [up = '', down = ''] = m[1]!.split('/');
  const k: Record<string, Q> = { kg: SCALE['mass']!, m: SCALE['length']!, s: SCALE['time']!, A: SCALE['current']! };
  const side = (s: string): Q => s.replace(/[()]/g, '').split('\\cdot ').filter((x) => x && x !== '1').reduce((acc, u) => { const [b, e = '1'] = u.split('^'); return qMul(acc, power(k[b!]!, Number(e))); }, q(1));
  return qMul(side(up), power(side(down), -1));
}

const checkFormula = defineGenerator<Params, QuantityRow>({
  skill: SKILL,
  family: 'check-formula',
  version: 1,
  source: 'table',
  table: 'quantities',
  draw(r, level, rows) {
    const list = level === 1 ? SIMPLE : level === 2 ? SQUARE : HALVES;
    const p = pair(r, rows, list, level === 3);
    if (!p?.z) return null;
    const z = p.z;
    const target = level === 3 ? mix(z.dim, 2, z.dim, 0) : z.dim;
    const pool = level === 1 ? [...SIMPLE, [2, 1], [1, 2], [2, -1]] as const : level === 2 ? [...SQUARE, ...SIMPLE] : HALVES;
    // 正解以外的式子單位都不可以剛好也對。
    const others = r.shuffle(pool.filter(([i, j]) => !(i === p.i && j === p.j))).filter(([i, j]) => !same(mix(p.x.dim, i, p.y.dim, j), target));
    if (others.length < 3) return null;
    const text = (i: number, j: number): string => (level === 3 ? powerText(i, j) : `$${formTex(p.x, i, p.y, j)}$`);
    return {
      mode: level === 3 ? 'power' : 'form',
      ...p,
      right: text(p.i, p.j),
      defs: defsOf(rows),
      wrong: others.slice(0, 3).map(([i, j]) => {
        const d = mix(p.x.dim, i, p.y.dim, j);
        const name = level === 3 ? null : whose(d, rows);
        return { i, j, dim: d, text: text(i, j), note: level === 3 ? `代進去，單位和${z.name}對不起來。分別檢查公斤、公尺、秒的次方。` : d.every((v) => v === 0) ? '單位全部約掉了，只剩純數字。' : `這樣的單位是 $${unitTex(d)}$${name ? `，是${name}的單位` : `，不是${z.name}的單位`}。` };
      }),
    };
  },
  fallback(_level, rows) {
    const [x, y, z] = ['speed', 'time', 'length'].map((id) => rows.find((w) => w.id === id)!) as [QuantityRow, QuantityRow, QuantityRow];
    return { mode: 'form', x, y, i: 1, j: 1, z, right: `$${formTex(x, 1, y, 1)}$`, defs: defsOf(rows), wrong: ([[1, -1], [-1, 1], [2, 1]] as const).map(([i, j]) => ({ i, j, dim: mix(x.dim, i, y.dim, j), text: `$${formTex(x, i, y, j)}$`, note: '單位不是公尺。' })) };
  },
  build(p) {
    const { x, y } = p;
    const z = p.z!;
    const wrong: DraftOption[] = p.wrong.map(({ text, note }) => ({ text, note, mistake: 'concept' }));
    const units = { do: `先寫出單位：${x.name}是 ${showUnit(x)}；${y.name}是 ${showUnit(y)}；要的${z.name}是 ${showUnit(z)}`, why: '全部拆成公斤、公尺、秒、安培，才比得出來。' };
    if (p.mode === 'power')
      return {
        kind: 'single',
        stem: `假設${say(z)} 只和${say(x)}、${say(y)} 有關，關係是 $${z.v}=k\\,${x.v}^x\\,${y.v}^y$，其中 $k$ 沒有單位。要讓兩邊的單位相同，$x$、$y$ 應該是多少？`,
        correct: { text: p.right, note: `代進去之後，每一種基本單位的次方都和${z.name}相同。` },
        wrong,
        hints: ['等號兩邊的單位要完全一樣。', '把三個量都拆成基本單位，一種單位一種單位分開比。', '先看有沒有哪一種單位只出現在其中一個量裡，它會直接告訴你那個量的次方；沒有的話，每一種單位各列一個式子，一起解。'],
        steps: [units, { do: `逐一比較每種基本單位的次方，得到 ${p.right}`, why: '左右兩邊同一種單位的次方要相等。' }],
        seconds: 110,
      };
    return {
      kind: 'single',
      stem: `${say(x)} 和${say(y)}，哪一個式子算出來的單位會和**${z.name}**相同？`,
      correct: { text: p.right, note: `單位約分之後是 $${unitTex(z.dim)}$，和${z.name}相同。` },
      wrong,
      hints: ['先寫出三個量的單位。', '相乘時單位相乘，相除時單位約分。', `要湊出 $${unitTex(z.dim)}$，看哪些單位要約掉、哪些要留下。`],
      steps: [units, { do: `一個一個約分，單位對得起來的是 ${p.right}`, why: '單位不同，式子一定不對；單位相同，還要再看數字係數。' }],
      seconds: p.wrong.some((w) => Math.abs(w.i) === 2) ? 65 : 50,
    };
  },
  judge(p, candidate) {
    const all = [{ text: p.right, i: p.i, j: p.j }, ...p.wrong];
    const c = all.find((o) => o.text === candidate);
    if (!c) return false;
    const got = qMul(power(scaleOf(p.x.id, p.defs), c.i), power(scaleOf(p.y.id, p.defs), c.j));
    return qEq(got, power(scaleOf(p.z!.id, p.defs), p.mode === 'power' ? 2 : 1));
  },
});

export const DIMENSIONS: readonly GeneratorSpec[] = [baseUnit, checkFormula];
