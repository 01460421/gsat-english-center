/**
 * 考試年與數學分卷的主人是學習紀錄（features/tutor/store.ts，gsat-tutor:v1）：基礎能力只透過這一支讀寫，不另存一份，也不自己寫那個鍵。
 * 單元的下次複習與錯題由單元頁與今天的複習處理，這裡沒有。
 */
import { taiwanDay } from '../tutor/day';
import { prefsOf, recordsNow } from '../tutor/store';
import { examOf } from '../study/examDate';

export interface StudyPrefs {
  /** 還沒考完的那一場第一天；117、118 還沒公布，不猜。 */
  exam_date: string | null;
  track: 'a' | 'b' | null;
}
const from = (map: Parameters<typeof prefsOf>[0]): StudyPrefs => {
  const p = prefsOf(map);
  return { exam_date: examOf(p, taiwanDay())?.first ?? null, track: p.math_track === 'ma' ? 'a' : p.math_track === 'mb' ? 'b' : null };
};
export const studyPrefs = (): StudyPrefs => from(recordsNow());
