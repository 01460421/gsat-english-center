/** 讀得到是內容，讀不到是 null：一份檔案載不到時，其他的照樣能用。同一個 promise 一定給同一個結果（給 React 的 use）。 */
const kept = new WeakMap<Promise<unknown>, Promise<unknown>>();
export function settled<T>(p: Promise<T>): Promise<T | null> {
  const old = kept.get(p);
  if (old) return old as Promise<T | null>;
  const next = p.catch(() => null);
  kept.set(p, next);
  return next;
}
