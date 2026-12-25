/** 產生器共用的小工具。 */
import { qEq, qText, toQ, type Q } from '../rational';
import type { MistakeKind, Trap } from '../types';
import type { SkillId } from '../ids';

export const sid = (s: string): SkillId => s as SkillId;

/** 錯法 → traps：算不出來（null）、和正解相同、互相重複的自動拿掉。 */
export function numberTraps(answer: Q, list: ReadonlyArray<{ v: Q | null; note: string; mistake: MistakeKind; skill?: SkillId }>): Trap[] {
  const out: Trap[] = [];
  for (const { v, ...rest } of list) if (v !== null && !qEq(v, answer) && !out.some((t) => qEq(toQ(t.value), v))) out.push({ value: qText(v), ...rest });
  return out;
}
/** 把幾項接成一個式子，處理正負號與 0：['3*x', '-5'] → 3*x-5。 */
export function joinTerms(terms: readonly string[]): string {
  const t = terms.filter((x) => x !== '' && x !== '0');
  return t.length === 0 ? '0' : t.map((x, i) => (i === 0 || x.startsWith('-') ? x : `+${x}`)).join('');
}
