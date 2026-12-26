/**
 * 今天到期多少（docs/design/one-study.md §4.4）：首頁、基礎能力、今天的複習、單字頁都從這裡拿，不各自算。
 * 只讀這台裝置的紀錄，不下載單元資料。數字只用來決定要不要出現、寫「今天有要複習的」，不可以寫成欠了幾題。
 */
import type { TutorRecord } from '@gsat/shared';
import type { ProgressRow, SkillId } from '@gsat/shared/foundation';
import { useEffect, useState } from 'react';
import { dueNow, dueRows } from '../foundation/due';
import { isHeld } from '../foundation/ready';
import { useFoundation } from '../foundation/store';
import { dueEntries } from '../tutor/review';
import { prefsOf, useRecords } from '../tutor/store';
import { DUE_MAX, dueCards, useLibrary, type LibraryState } from '../library/store';
import { examOf, inExam } from './examDate';
import { foundationOpen } from './open';
import { NO_WORDS, readWordCounts, type WordCounts } from './wordCounts';

export interface DueCounts {
  /** 到期的錯題與單元確認一共幾筆；一筆要做幾題，載了資料才知道。 */
  units: number;
  /** 到期的基礎能力幾個；還沒開放時是 0。 */
  skills: number;
  /** 國文專區到期的字詞卡，這一輪看幾張（最多一輪的份，不寫總共積了幾張）。 */
  cards: number;
}

/** 今天的複習裡有幾筆：首頁打開時就要，不等單字那一包。考試期間兩邊都不排。rows 是基礎能力的進度，library 是國文專區的。 */
export function dueStudy(map: ReadonlyMap<string, TutorRecord>, today: string, rows: ReadonlyMap<SkillId, ProgressRow> = NO_ROWS, library: LibraryState | null = null): DueCounts {
  const exam = examOf(prefsOf(map), today);
  return {
    units: dueEntries(map, today).length,
    skills: rows.size > 0 && foundationOpen() ? dueNow(dueRows(rows, today, exam), today, (id) => !isHeld(id)).length : 0,
    cards: library && !inExam(exam, today) ? Math.min(DUE_MAX, dueCards(library, today).length) : 0,
  };
}
const NO_ROWS: ReadonlyMap<SkillId, ProgressRow> = new Map();
export const useDueStudy = (today: string): DueCounts => dueStudy(useRecords(), today, useFoundation().rows, useLibrary());
/** 打開時算一次；從單字頁或別的分頁回來再算。 */
export function useWordCounts(): WordCounts {
  const [words, setWords] = useState(NO_WORDS);
  useEffect(() => {
    let live = true;
    const read = () => void readWordCounts().then((w) => live && setWords((old) => (old.due === w.due && old.reviewed === w.reviewed ? old : w)));
    read();
    window.addEventListener('focus', read);
    window.addEventListener('storage', read);
    return () => {
      live = false;
      window.removeEventListener('focus', read);
      window.removeEventListener('storage', read);
    };
  }, []);
  return words;
}
