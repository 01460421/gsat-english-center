/**
 * 舊版單元複習的紀錄（gsat-unit-review:v1）→ note（docs/design/one-study.md §2.4）。純函式；讀寫與刪掉舊鍵在 store.ts。
 *
 * 舊格式 `{ v: 1, units: { 'ma/exp_log': { quick?, tests: { basic?: { right, total, at: 日期 } }, seen: { 題目代號: 0|1 } } } }`。
 * 舊的作答不知道是哪一刻做的，時間記 0：不會蓋過任何已經有時間的紀錄。
 */
import { emptyNote, isTutorRef, mergeNotes, parseTutorUnitKey, sameNote, taiwanDayOf, TIERS, TUTOR_NOTE_LIMITS, type TutorRecord, type TutorUnitNote } from '@gsat/shared';

type Obj = Record<string, unknown>;
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(v) && !Number.isNaN(Date.parse(v));
/** 那一天台灣時間零點的毫秒。 */
const midnight = (day: string): number => Date.parse(`${day}T00:00:00+08:00`);

export interface OldNotes {
  notes: { key: string; data: TutorUnitNote }[];
  /** 搬不了的那幾部分的原文（JSON）；沒有是 null。整份都讀不懂時是整份原文。 */
  rest: string | null;
}

/** resetAt：這台有「全部刪除」的紀錄時，不晚於它的都會被丟掉；舊資料不知道時間，算在它之後，不靜靜丟掉。 */
export function readOldNotes(text: string, resetAt = 0): OldNotes {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { notes: [], rest: text };
  }
  if (!isObject(body) || !isObject(body['units'])) return { notes: [], rest: text };
  const from = resetAt === 0 ? 0 : resetAt + 1;
  const notes: OldNotes['notes'] = [];
  const rest: Obj = {};
  for (const [key, v] of Object.entries(body['units'])) {
    if (parseTutorUnitKey(key) === null || !isObject(v)) {
      rest[key] = v;
      continue;
    }
    const note = emptyNote();
    const bad: Obj = {};
    // 日期不晚於那次刪除的，合併時一定會被丟掉：當成搬不了，原文留著。
    if (isDay(v['quick']) && (resetAt === 0 || v['quick'] > taiwanDayOf(resetAt))) note.quick = v['quick'];
    else if (v['quick'] !== undefined) bad['quick'] = v['quick'];

    const tests = isObject(v['tests']) ? v['tests'] : {};
    if (v['tests'] !== undefined && !isObject(v['tests'])) bad['tests'] = v['tests'];
    const badTests: Obj = {};
    for (const [tier, t] of Object.entries(tests)) {
      const known = TIERS.find((x) => x === tier);
      if (known && isObject(t) && isCount(t['right']) && isCount(t['total']) && t['right'] <= t['total'] && t['total'] <= TUTOR_NOTE_LIMITS.testItems && isDay(t['at'])) {
        note.tests[known] = { right: t['right'], total: t['total'], at: Math.max(midnight(t['at']), from) };
      } else badTests[tier] = t;
    }
    if (Object.keys(badTests).length > 0) bad['tests'] = badTests;

    const seen = isObject(v['seen']) ? v['seen'] : {};
    if (v['seen'] !== undefined && !isObject(v['seen'])) bad['seen'] = v['seen'];
    const badSeen: Obj = {};
    let count = 0;
    for (const [ref, mark] of Object.entries(seen)) {
      if (isTutorRef(ref) && (mark === 0 || mark === 1) && count < TUTOR_NOTE_LIMITS.seen) {
        note.seen[ref] = [mark, from];
        count += 1;
      } else badSeen[ref] = mark;
    }
    if (Object.keys(badSeen).length > 0) bad['seen'] = badSeen;

    // 不認得的欄位也留著（tests、seen 裡的已經各自處理）。
    for (const [k, x] of Object.entries(v)) if (!['quick', 'tests', 'seen'].includes(k)) bad[k] = x;
    if (Object.keys(bad).length > 0) rest[key] = bad;
    if (!sameNote(note, emptyNote())) notes.push({ key, data: note });
  }
  return { notes, rest: Object.keys(rest).length > 0 ? JSON.stringify({ units: rest }) : null };
}

/** 「存著的 ∪ 要搬的 = 存著的」：每一欄都已經在 stored 裡（或 stored 的更新）。 */
export function hasNotes(stored: readonly TutorRecord[], notes: OldNotes['notes']): boolean {
  const map = new Map(stored.flatMap((r) => (r.kind === 'note' && r.data ? [[r.key, r.data] as const] : [])));
  return notes.every(({ key, data }) => {
    const mine = map.get(key);
    return mine !== undefined && sameNote(mergeNotes(mine, data), mine);
  });
}
