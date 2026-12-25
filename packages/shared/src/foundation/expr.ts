/**
 * 步驟裡的算式：一份文字同時用來「排版」與「驗算」，所以畫面上的步驟和被檢查的步驟不會是兩回事。
 *
 * 寫法：3*x-5、(x+2)/3、x^2、sqrt(8)、sin(30)（度）、log(100)（常用對數）、abs(x)、pi。乘號一定要寫 *。
 * 只有四則與整數次方時用分數精確計算；有根號、三角、對數、pi 時用浮點數比到相對誤差 1e-9（只用來檢查，不用來產生答案）。
 */
import { parseNumber, q, qAdd, qCmp, qDiv, qMul, qNeg, qNum, qPow, qSub, type Q } from './rational';

type Node =
  | { t: 'num'; raw: string }
  | { t: 'var'; name: string }
  | { t: 'neg'; a: Node }
  | { t: 'call'; fn: string; a: Node }
  | { t: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: Node; b: Node };

const FUNCTIONS = ['sqrt', 'sin', 'cos', 'tan', 'log', 'abs'] as const;
const GREEK = ['theta', 'alpha', 'beta', 'lambda', 'rho', 'mu'];

export function parseExpr(src: string): Node {
  const tokens = src.match(/\d+(?:\.\d+)?|[A-Za-z]+(?:_[A-Za-z0-9]+)?|[-+*/^()]/g) ?? [];
  if (tokens.join('') !== src.replace(/\s+/g, '') || tokens.length === 0) throw new SyntaxError(`算式看不懂：${src}`);
  let i = 0;
  const eat = (t: string): boolean => (tokens[i] === t ? (i++, true) : false);
  const need = (t: string): void => {
    if (!eat(t)) throw new SyntaxError(`算式少了 ${t}：${src}`);
  };
  const sum = (): Node => {
    let a: Node = eat('-') ? { t: 'neg', a: term() } : term();
    for (;;) {
      if (eat('+')) a = { t: 'bin', op: '+', a, b: term() };
      else if (eat('-')) a = { t: 'bin', op: '-', a, b: term() };
      else return a;
    }
  };
  const term = (): Node => {
    let a = power();
    for (;;) {
      if (eat('*')) a = { t: 'bin', op: '*', a, b: power() };
      else if (eat('/')) a = { t: 'bin', op: '/', a, b: power() };
      else return a;
    }
  };
  const power = (): Node => {
    const a = atom();
    if (!eat('^')) return a;
    return { t: 'bin', op: '^', a, b: eat('-') ? { t: 'neg', a: atom() } : atom() };
  };
  const atom = (): Node => {
    if (eat('(')) {
      const a = sum();
      need(')');
      return a;
    }
    const tok = tokens[i++];
    if (tok === undefined) throw new SyntaxError(`算式沒寫完：${src}`);
    if (/^\d/.test(tok)) return { t: 'num', raw: tok };
    if ((FUNCTIONS as readonly string[]).includes(tok)) {
      need('(');
      const a = sum();
      need(')');
      return { t: 'call', fn: tok, a };
    }
    if (!/^[A-Za-z]/.test(tok)) throw new SyntaxError(`算式這裡不對（${tok}）：${src}`);
    return { t: 'var', name: tok };
  };
  const out = sum();
  if (i !== tokens.length) throw new SyntaxError(`算式多了東西：${src}`);
  return out;
}

/** 分數＝精確；number＝浮點（有根號、三角、對數、pi）。 */
export type Value = Q | number;
const num = (v: Value): number => (typeof v === 'number' ? v : qNum(v));

export function evalExpr(src: string | Node, vars: Readonly<Record<string, Q>> = {}): Value {
  const go = (n: Node): Value => {
    switch (n.t) {
      case 'num':
        return parseNumber(n.raw)!.value;
      case 'var': {
        if (n.name === 'pi') return Math.PI;
        const v = Object.hasOwn(vars, n.name) ? vars[n.name] : undefined;
        if (v === undefined) throw new ReferenceError(`${n.name} 沒有給值`);
        return v;
      }
      case 'neg': {
        const a = go(n.a);
        return typeof a === 'number' ? -a : qNeg(a);
      }
      case 'call': {
        const a = go(n.a);
        if (n.fn === 'abs') return typeof a === 'number' ? Math.abs(a) : a.n < 0n ? qNeg(a) : a;
        const x = num(a);
        const deg = (x * Math.PI) / 180;
        const r = n.fn === 'sqrt' ? Math.sqrt(x) : n.fn === 'log' ? Math.log10(x) : n.fn === 'sin' ? Math.sin(deg) : n.fn === 'cos' ? Math.cos(deg) : Math.tan(deg);
        if (!Number.isFinite(r)) throw new RangeError(`${n.fn} 沒有意義`);
        return r;
      }
      case 'bin': {
        const a = go(n.a);
        const b = go(n.b);
        if (typeof a !== 'number' && typeof b !== 'number') {
          if (n.op === '+') return qAdd(a, b);
          if (n.op === '-') return qSub(a, b);
          if (n.op === '*') return qMul(a, b);
          if (n.op === '/') return qDiv(a, b);
          if (b.d === 1n) return qPow(a, Number(b.n));
        }
        const x = num(a);
        const y = num(b);
        const r = n.op === '+' ? x + y : n.op === '-' ? x - y : n.op === '*' ? x * y : n.op === '/' ? x / y : x ** y;
        if (!Number.isFinite(r)) throw new RangeError('算式沒有意義');
        return r;
      }
    }
  };
  return go(typeof src === 'string' ? parseExpr(src) : src);
}

export function exprVars(src: string): string[] {
  const out = new Set<string>();
  const go = (n: Node): void => {
    if (n.t === 'var' && n.name !== 'pi') out.add(n.name);
    if (n.t === 'neg' || n.t === 'call') go(n.a);
    if (n.t === 'bin') {
      go(n.a);
      go(n.b);
    }
  };
  go(parseExpr(src));
  return [...out].sort();
}

/** 排成 LaTeX（不含 $）。 */
export function exprTex(src: string | Node): string {
  // 優先序：1 加減與負號、2 乘除、3 次方、4 單一項。
  const prec = (n: Node): number => (n.t === 'neg' ? 1 : n.t !== 'bin' ? 4 : n.op === '+' || n.op === '-' ? 1 : n.op === '*' ? 2 : n.op === '/' ? 4 : 3);
  const wrap = (n: Node, min: number): string => (prec(n) < min ? `\\left(${go(n)}\\right)` : go(n));
  const go = (n: Node): string => {
    if (n.t === 'num') return n.raw;
    if (n.t === 'var') {
      const [base, sub] = n.name.split('_');
      const b = n.name === 'pi' || GREEK.includes(base!) ? `\\${base}` : base!.length > 1 ? `\\mathrm{${base}}` : base!;
      return sub === undefined ? b : `${b}_{${sub}}`;
    }
    if (n.t === 'neg') return `-${wrap(n.a, 2)}`;
    if (n.t === 'call') {
      if (n.fn === 'sqrt') return `\\sqrt{${go(n.a)}}`;
      if (n.fn === 'abs') return `\\left|${go(n.a)}\\right|`;
      return `\\${n.fn} ${n.fn === 'log' ? wrap(n.a, 4) : `${wrap(n.a, 4)}^\\circ`}`;
    }
    if (n.op === '/') return `\\dfrac{${go(n.a)}}{${go(n.b)}}`;
    if (n.op === '^') return `${n.a.t === 'bin' || n.a.t === 'neg' || n.a.t === 'call' ? `\\left(${go(n.a)}\\right)` : go(n.a)}^{${go(n.b)}}`;
    if (n.op === '*') {
      const l = wrap(n.a, 2);
      const r = wrap(n.b, 2);
      return startsWithDigit(n.b) || r.startsWith('\\dfrac') || (n.a.t !== 'num' && r.startsWith('\\left(-')) ? `${l}\\times ${r}` : `${l}${r}`;
    }
    return `${go(n.a)}${n.op}${n.op === '-' ? wrap(n.b, 2) : n.b.t === 'neg' ? `\\left(${go(n.b)}\\right)` : go(n.b)}`;
  };
  return go(typeof src === 'string' ? parseExpr(src) : src);
}
function startsWithDigit(n: Node): boolean {
  if (n.t === 'num') return true;
  return n.t === 'neg' ? startsWithDigit(n.a) : n.t === 'bin' && n.op !== '+' && n.op !== '-' && startsWithDigit(n.a);
}

export const CLAIM_OPS = ['=', '<', '>', '<=', '>=', '!=', '~='] as const;
export type ClaimOp = (typeof CLAIM_OPS)[number];
/** 一句可以由程式判斷真假的算式。 */
export interface Claim {
  l: string;
  op: ClaimOp;
  r: string;
  /** 帶進這些值要成立（字串是分數或小數）。 */
  at?: Record<string, string>;
  /** true＝對任何值都成立（恆等式，例如展開）。 */
  identity?: true;
  /** 和這一句「同時成立、同時不成立」：解方程式或不等式的每一步都要和上一步等價。 */
  iff?: { l: string; op: ClaimOp; r: string };
  /** ~=（約等於）容許的差；沒寫是 1e-9 相對誤差。 */
  tol?: string;
  /** 接在算式後面的單位，寫成 LaTeX（\mathrm{m/s}）；不參加驗算。 */
  unit?: string;
}
const OP_TEX: Record<ClaimOp, string> = { '=': '=', '<': '<', '>': '>', '<=': '\\le ', '>=': '\\ge ', '!=': '\\ne ', '~=': '\\approx ' };
export function claimTex(c: Claim): string {
  return `${exprTex(c.l)}${OP_TEX[c.op]}${exprTex(c.r)}${c.unit === undefined ? '' : `\\ ${c.unit}`}`;
}

/** 先剖析一次，再代很多個點：iff 要代一百多個點。 */
interface Parsed {
  l: Node;
  op: ClaimOp;
  r: Node;
  tol?: string;
}
const parsed = (c: Pick<Claim, 'l' | 'op' | 'r' | 'tol'>): Parsed => ({ l: parseExpr(c.l), op: c.op, r: parseExpr(c.r), ...(c.tol !== undefined && { tol: c.tol }) });
function holds(c: Parsed, vars: Record<string, Q>): boolean {
  const a = evalExpr(c.l, vars);
  const b = evalExpr(c.r, vars);
  if (typeof a !== 'number' && typeof b !== 'number' && c.op !== '~=') {
    const k = qCmp(a, b);
    return c.op === '=' ? k === 0 : c.op === '!=' ? k !== 0 : c.op === '<' ? k < 0 : c.op === '>' ? k > 0 : c.op === '<=' ? k <= 0 : k >= 0;
  }
  const x = num(a);
  const y = num(b);
  const eps = 1e-9 * Math.max(1, Math.abs(x), Math.abs(y));
  const near = Math.abs(x - y) <= (c.op === '~=' && c.tol !== undefined ? qNum(parseNumber(c.tol)!.value) + eps : eps);
  return c.op === '=' || c.op === '~=' ? near : c.op === '!=' ? !near : c.op === '<' ? x < y && !near : c.op === '>' ? x > y && !near : c.op === '<=' ? x < y || near : x > y || near;
}

/** 固定的取樣點：結果可以重現。含 0、負數與分數。 */
const SAMPLES: readonly Q[] = [q(0), q(1), q(-1), q(2), q(-3), q(5), q(-7), q(11), q(1, 2), q(-3, 4), q(13, 5), q(-29, 6)];

/** null＝成立；否則回一句哪裡不對。 */
export function checkClaim(c: Claim): string | null {
  try {
    const self = parsed(c);
    const vars = [...new Set([...exprVars(c.l), ...exprVars(c.r)])];
    const at = Object.fromEntries(Object.entries(c.at ?? {}).map(([k, v]) => [k, parseNumber(v)!.value]));
    const missing = vars.filter((v) => !Object.hasOwn(at, v));
    if (c.identity) {
      for (let k = 0; k < SAMPLES.length; k++) {
        const vals = Object.fromEntries(vars.map((v, j) => [v, SAMPLES[(k * (j + 1) + 3 * j) % SAMPLES.length]!]));
        let ok: boolean;
        try {
          ok = holds(self, vals);
        } catch {
          continue; // 這一點分母是 0，換下一點。
        }
        if (!ok) return `不是恆等式：${c.l} ${c.op} ${c.r}`;
      }
    } else {
      if (missing.length > 0) return `${missing.join('、')} 沒有寫在 at，也沒有標 identity`;
      if (!holds(self, at)) return `不成立：${c.l} ${c.op} ${c.r}`;
    }
    if (c.iff) {
      const all = [...new Set([...vars, ...exprVars(c.iff.l), ...exprVars(c.iff.r)])];
      if (all.length !== 1) return 'iff 只能有一個未知數';
      const name = all[0]!;
      const before = parsed(c.iff);
      const points = Array.from({ length: 161 }, (_, k) => q(k - 80, 2));
      if (at[name]) for (const d of [q(0), q(1, 7), q(-1, 7)]) points.push(qAdd(at[name], d));
      for (const p of points) {
        const truth = (x: Parsed): boolean | null => {
          try {
            return holds(x, { [name]: p });
          } catch {
            return null;
          }
        };
        if (truth(self) !== truth(before)) return `和上一步不等價：${c.iff.l} ${c.iff.op} ${c.iff.r} → ${c.l} ${c.op} ${c.r}`;
      }
    }
    return null;
  } catch (e) {
    return `算式無法檢查：${e instanceof Error ? e.message : String(e)}`;
  }
}

/** 一次式 a·x+b 的寫法：係數 1、−1、0 與正負號都寫成平常的樣子。 */
export function linear(a: Q, b: Q, x = 'x'): string {
  const part = (v: Q): string => (v.d === 1n ? String(v.n) : `${v.n}/${v.d}`);
  const mag = (v: Q): Q => (v.n < 0n ? qNeg(v) : v);
  const ax = a.n === 0n ? '' : `${a.n < 0n ? '-' : ''}${qCmp(mag(a), q(1)) === 0 ? x : a.d === 1n ? `${part(mag(a))}*${x}` : mag(a).n === 1n ? `${x}/${a.d}` : `${mag(a).n}*${x}/${a.d}`}`;
  if (b.n === 0n) return ax || '0';
  if (ax === '') return part(b);
  return `${ax}${b.n < 0n ? '-' : '+'}${part(mag(b))}`;
}
