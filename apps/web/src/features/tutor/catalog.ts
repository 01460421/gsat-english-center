/** 目錄的查詢與分組（docs/design/tutor.md §4.1）。純函式。 */
import { noteStarted, parseTutorUnitKey, TUTOR_SUBJECTS, TUTOR_UNIT_STATUS_LABELS, tutorUnitKey, tutorUnitStatus, type TutorCatalog, type TutorCatalogUnit, type TutorRecord, type TutorSubject, type TutorUnitRef, type TutorUnitStatus } from '@gsat/shared';
import type { TutorTerms } from '../../data/units';
import { getOf } from './store';

export interface UnitEntry {
  /** 學生看到的科目（數B 的共用單元是 mb）。 */
  subject: TutorSubject;
  /** 內容與紀錄用的（共用單元是 ma）。 */
  ref: TutorUnitRef;
  unit: TutorCatalogUnit;
}
export const entriesOf = (c: TutorCatalog, subject: TutorSubject): UnitEntry[] =>
  (c.subjects.find((s) => s.subject === subject)?.units ?? []).map((unit) => ({ subject, ref: { subject: unit.home ?? subject, unit: unit.code }, unit }));
export const allEntries = (c: TutorCatalog): UnitEntry[] => c.subjects.flatMap((s) => entriesOf(c, s.subject));
export const findEntry = (c: TutorCatalog, subject: TutorSubject, code: string): UnitEntry | null => entriesOf(c, subject).find((e) => e.unit.code === code) ?? null;
/** 紀錄的單元 → 目錄；數學優先用學生選的分卷顯示。 */
export function entryOfRef(c: TutorCatalog, ref: TutorUnitRef, prefer: TutorSubject | null = null): UnitEntry | null {
  const hits = allEntries(c).filter((e) => tutorUnitKey(e.ref) === tutorUnitKey(ref));
  return hits.find((e) => e.subject === prefer) ?? hits.find((e) => e.subject === ref.subject) ?? hits[0] ?? null;
}
/** 「先要會」提到、而且寫好了的單元。 */
export const beforeUnits = (c: TutorCatalog, e: UnitEntry): UnitEntry[] =>
  (e.unit.before ?? []).flatMap((key) => {
    const ref = parseTutorUnitKey(key);
    const hit = ref && entryOfRef(c, ref, e.subject);
    return hit && hit.unit.ready ? [hit] : [];
  });
/** 小測通過：進階或頂標小測全對，而且至少 4 題。只換主要按鈕與說明，不算「熟了」。 */
export const testPassed = (map: ReadonlyMap<string, TutorRecord>, ref: TutorUnitRef): boolean => {
  const tests = getOf(map, 'note', tutorUnitKey(ref))?.tests ?? {};
  return [tests.advanced, tests.top].some((t) => t !== undefined && t.total >= 4 && t.right === t.total);
};
export const statusIn = (map: ReadonlyMap<string, TutorRecord>, ref: TutorUnitRef): TutorUnitStatus => tutorUnitStatus(getOf(map, 'lesson', tutorUnitKey(ref)), getOf(map, 'unit', tutorUnitKey(ref)), getOf(map, 'note', tutorUnitKey(ref)));

/**
 * 畫面上的狀態。只在考卷上寫錯過的單元不寫「還沒學」：旁邊就列著錯幾題。
 * 「熟了」是單元確認做對兩題沒做過的題，之前寫錯的題要另外重做才會拿掉，兩件事可以同時成立：寫出來，不讓「熟了」和「錯 2 題」看起來互相打架。
 */
export function statusLabel(map: ReadonlyMap<string, TutorRecord>, ref: TutorUnitRef, misses: number): string {
  const status = statusIn(map, ref);
  if (misses > 0 && (status === 'solid' || status === 'kept')) return `${TUTOR_UNIT_STATUS_LABELS[status]}，還有錯題`;
  return status === 'new' && misses > 0 ? '有錯題' : TUTOR_UNIT_STATUS_LABELS[status];
}
/** 真的學過：上過課、做過練習，或確認過。只因為考卷寫錯或自己排了日期的不算。 */
export function studiedIn(map: ReadonlyMap<string, TutorRecord>, ref: TutorUnitRef): boolean {
  const key = tutorUnitKey(ref);
  return getOf(map, 'lesson', key) !== null || noteStarted(getOf(map, 'note', key)) || (getOf(map, 'unit', key)?.stage ?? 0) >= 1;
}

/** 近五年考最多的幾個寫好的單元；同樣多時照單元順序。 */
export const topUnits = (entries: readonly UnitEntry[], n: number): UnitEntry[] =>
  entries.filter((e) => e.unit.ready && e.unit.bank[0] + e.unit.bank[1] + e.unit.bank[2] > 0).sort((a, b) => b.unit.exam_count - a.unit.exam_count).slice(0, n);

/** 站上這一科的歷屆試題在哪裡；沒有的是 null。 */
const PAPER_PATHS: Partial<Record<TutorSubject, string>> = { en: '/exams', ma: '/math', mb: '/math', so: '/social' };
export const papersPath = (s: TutorSubject): string | null => PAPER_PATHS[s] ?? null;

const fold = (s: string): string => s.normalize('NFKC').toLowerCase().replace(/臺/g, '台');
/** 單元名稱搜尋：空白分開的字都要出現在科目名、單元名、技能或名詞裡（terms 還沒載好時只看名稱）。台、臺一樣。名稱對到的排前面。 */
export function searchEntries(c: TutorCatalog, query: string, terms: TutorTerms | null = null): UnitEntry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const named: UnitEntry[] = [];
  const inside: UnitEntry[] = [];
  for (const e of allEntries(c)) {
    const name = fold(`${TUTOR_SUBJECTS[e.subject].label} ${e.unit.name}`);
    const [, skills = [], essentials = []] = terms?.units[tutorUnitKey(e.ref)] ?? [];
    if (words.every((w) => name.includes(w))) named.push(e);
    else if (terms && words.every((w) => name.includes(w) || [...skills, ...essentials].some((t) => fold(t).includes(w)))) inside.push(e);
  }
  return [...named, ...inside];
}
