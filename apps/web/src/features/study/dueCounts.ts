/**
 * 今天到期多少（docs/design/one-study.md §4.4）：首頁、基礎能力、今天的複習、單字頁都從這裡拿，不各自算。
 * 只讀這台裝置的紀錄，不下載單元資料。數字只用來決定要不要出現、寫「今天有要複習的」，不可以寫成欠了幾題。
 */
import type { TutorRecord } from '@gsat/shared';
import { useEffect, useState } from 'react';
import { dueEntries } from '../tutor/review';
import { NO_WORDS, readWordCounts, type WordCounts } from './wordCounts';

export interface DueCounts {
  /** 到期的錯題與單元確認一共幾筆；一筆要做幾題，載了資料才知道。 */
  units: number;
  /** 到期的基礎能力；基礎能力開放之後才有。 */
  skills: number;
}

/** 今天的複習裡有幾筆：首頁打開時就要，不等單字那一包。考試期間 dueEntries 就不排。基礎能力開放之後（工作包 17）在這裡接。 */
export function dueStudy(map: ReadonlyMap<string, TutorRecord>, today: string): DueCounts {
  return { units: dueEntries(map, today).length, skills: 0 };
}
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
