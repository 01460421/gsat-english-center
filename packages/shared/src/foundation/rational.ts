/** 分數的精確運算（BigInt）。產生器、批改與檢查都用這一份，不用浮點數算答案。題目 JSON 裡一律存成字串（qText）。 */
export interface Q {
  readonly n: bigint;
  /** 一定大於 0，而且和 n 互質。 */
  readonly d: bigint;
}

const gcd = (a: bigint, b: bigint): bigint => {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y) [x, y] = [y, x % y];
  return x;
};

export function q(n: number | bigint, d: number | bigint = 1): Q {
  let a = BigInt(n);
  let b = BigInt(d);
  if (b === 0n) throw new RangeError('分母是 0');
  if (b < 0n) {
    a = -a;
    b = -b;
  }
  const g = gcd(a, b) || 1n;
  return { n: a / g, d: b / g };
}
export const qAdd = (a: Q, b: Q): Q => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const qSub = (a: Q, b: Q): Q => q(a.n * b.d - b.n * a.d, a.d * b.d);
export const qMul = (a: Q, b: Q): Q => q(a.n * b.n, a.d * b.d);
export const qDiv = (a: Q, b: Q): Q => q(a.n * b.d, a.d * b.n);
export const qNeg = (a: Q): Q => ({ n: -a.n, d: a.d });
export const qEq = (a: Q, b: Q): boolean => a.n === b.n && a.d === b.d;
export const qCmp = (a: Q, b: Q): number => {
  const x = a.n * b.d - b.n * a.d;
  return x < 0n ? -1 : x > 0n ? 1 : 0;
};
export const qNum = (a: Q): number => Number(a.n) / Number(a.d);
/** 整數次方；0 的負次方丟 RangeError。 */
export function qPow(a: Q, k: number): Q {
  if (!Number.isInteger(k) || Math.abs(k) > 400) throw new RangeError('次方要是 400 以內的整數');
  return k >= 0 ? q(a.n ** BigInt(k), a.d ** BigInt(k)) : q(a.d ** BigInt(-k), a.n ** BigInt(-k));
}

/** 標準寫法：整數或最簡分數（"12"、"-3/4"）。 */
export const qText = (a: Q): string => (a.d === 1n ? String(a.n) : `${a.n}/${a.d}`);
export const qTex = (a: Q): string => (a.d === 1n ? String(a.n) : `${a.n < 0n ? '-' : ''}\\dfrac{${a.n < 0n ? -a.n : a.n}}{${a.d}}`);

/** 有限小數才有；不能寫成 digits 位以內的有限小數就回 null。 */
export function qDecimal(a: Q, digits = 6): string | null {
  const scale = 10n ** BigInt(digits);
  if ((a.n * scale) % a.d !== 0n) return null;
  return qRound(a, digits).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}
/** 四捨五入到小數第 digits 位（5 往遠離 0 的方向進）。 */
export function qRound(a: Q, digits: number): string {
  const neg = a.n < 0n;
  const scaled = (neg ? -a.n : a.n) * 10n ** BigInt(digits);
  const r = (scaled * 2n + a.d) / (a.d * 2n);
  const s = String(r).padStart(digits + 1, '0');
  const body = digits === 0 ? s : `${s.slice(0, -digits)}.${s.slice(-digits)}`;
  return neg && r !== 0n ? `-${body}` : body;
}

/**
 * 學生輸入 → 分數。收：全形數字、−、千分位逗號、小數、a/b、a×10^b（或 a*10^b、aE b）。看不懂回 null。
 * reduced：寫成 a/b 時是不是最簡（其他寫法一律 true）。
 */
export function parseNumber(input: string): { value: Q; reduced: boolean } | null {
  const s = input.normalize('NFKC').replace(/[−–—]/g, '-').replace(/\s+/g, '').replace(/^\+/, '');
  if (s.length === 0 || s.length > 40) return null;
  const sci = /^(-?\d+(?:\.\d+)?)(?:[×x*]10\^?\(?(-?\d{1,3})\)?|[eE](-?\d{1,3}))$/.exec(s);
  if (sci) {
    const m = decimal(sci[1]!);
    return m && { value: qMul(m, qPow(q(10), Number(sci[2] ?? sci[3]))), reduced: true };
  }
  const frac = /^(-?\d+)\/(-?\d+)$/.exec(s);
  if (frac) {
    if (BigInt(frac[2]!) === 0n) return null;
    const value = q(BigInt(frac[1]!), BigInt(frac[2]!));
    const abs = (v: string): string => String(BigInt(v)).replace('-', '');
    return { value, reduced: abs(frac[2]!) === String(value.d) && value.d !== 1n };
  }
  const plain = /^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(s) ? s.replace(/,/g, '') : s;
  const v = decimal(plain);
  return v && { value: v, reduced: true };
}
function decimal(s: string): Q | null {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const digits = m[3] ?? '';
  return q(BigInt(`${m[1]}${m[2]}${digits}`), 10n ** BigInt(digits.length));
}
/** 程式與資料裡的數字（一定要看得懂）。 */
export function toQ(s: string | number): Q {
  const v = parseNumber(String(s));
  if (!v) throw new RangeError(`不是數字：${s}`);
  return v.value;
}
