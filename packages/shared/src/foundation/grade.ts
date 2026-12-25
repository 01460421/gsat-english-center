/** 基礎能力的批改（docs/design/foundation.md §6.1）。純函式，網站與檢查程式共用。 */
import { parseNumber, qEq, qRound, toQ } from './rational';
import type { ItemBody, Trap } from './types';

export type FoundationAnswer =
  | { kind: 'single'; key: string }
  | { kind: 'multi'; keys: string[] }
  | { kind: 'number'; value: string; unit?: string }
  | { kind: 'text'; text: string }
  | { kind: 'order'; keys: string[] };

export type FoundationResult =
  /** note：對了但要提醒（可以再約分）。 */
  | { ok: true; note?: 'reduce' }
  /**
   * wrong 一般答錯；unit 數字對、單位不對；reduce 沒約分而這一題就在練約分；unreadable 看不懂輸入，不算作答、請學生再輸入。
   * trap：對到某個已知錯法時才有；對不到就只給正確步驟，不猜。
   */
  | { ok: false; reason: 'wrong' | 'unit' | 'reduce' | 'unreadable'; trap?: Trap };

export function normalizeText(s: string, caseSensitive = false): string {
  const t = s
    .normalize('NFKC')
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.。]$/, '')
    .trim();
  return caseSensitive ? t : t.toLowerCase();
}
const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && new Set(a).size === a.length && a.every((x) => b.includes(x));

export function gradeFoundation(item: ItemBody, answer: FoundationAnswer): FoundationResult {
  if (item.kind !== answer.kind) return { ok: false, reason: 'unreadable' };
  if (item.kind === 'single' && answer.kind === 'single') return answer.key === item.answer ? { ok: true } : { ok: false, reason: 'wrong' };
  if (item.kind === 'multi' && answer.kind === 'multi') return sameSet(answer.keys, item.answer) ? { ok: true } : { ok: false, reason: 'wrong' };
  if (item.kind === 'order' && answer.kind === 'order') return answer.keys.length === item.answer.length && answer.keys.every((k, i) => k === item.answer[i]) ? { ok: true } : { ok: false, reason: 'wrong' };
  if (item.kind === 'text' && answer.kind === 'text') {
    const norm = (s: string): string => normalizeText(s, item.case_sensitive);
    const got = norm(answer.text);
    if (got === '') return { ok: false, reason: 'unreadable' };
    if (item.accepted.some((a) => norm(a) === got)) return { ok: true };
    const trap = item.traps.find((t) => norm(t.value) === got);
    return { ok: false, reason: 'wrong', ...(trap && { trap }) };
  }
  if (item.kind === 'number' && answer.kind === 'number') {
    const got = parseNumber(answer.value);
    if (!got) return { ok: false, reason: 'unreadable' };
    const want = toQ(item.answer);
    // 題目要求四捨五入：學生寫更多位時先照題目的位數進位再比。
    const right = qEq(got.value, want) || (item.digits !== undefined && qRound(got.value, item.digits) === qRound(want, item.digits));
    if (!right) {
      const trap = item.traps.find((t) => qEq(toQ(t.value), got.value));
      return { ok: false, reason: 'wrong', ...(trap && { trap }) };
    }
    if (item.unit && answer.unit !== item.unit.answer) return { ok: false, reason: 'unit' };
    if (!got.reduced) return item.reduced ? { ok: false, reason: 'reduce' } : { ok: true, note: 'reduce' };
    return { ok: true };
  }
  return { ok: false, reason: 'unreadable' };
}
