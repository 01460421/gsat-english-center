/** 計畫的一項怎麼寫（docs/design/tutor.md §7.2）：計畫頁與單元複習首頁共用。不放在頁面檔裡，單元清單才不會把整個計畫頁一起下載。 */
import { TUTOR_SUBJECTS, type TutorCatalog, type TutorPlanTask, type TutorRecord } from '@gsat/shared';
import { entryOfRef, papersPath, statusIn } from './catalog';
import { LAST_PATH, lessonPath, MIXED_PATH, REVIEW_PATH, subjectPath, TODAY_PATH } from './paths';
import { TASK_MINUTES, unitReason } from './plan';

/** 一項的標題、說明與連結。 */
export function taskText(c: TutorCatalog, t: TutorPlanTask, map?: ReadonlyMap<string, TutorRecord>): { title: string; note: string | null; to: string } {
  const entry = t.unit ? entryOfRef(c, t.unit, t.subject) : null;
  const subject = t.subject ? TUTOR_SUBJECTS[t.subject].label : '';
  const name = entry ? `${subject}・${entry.unit.name}` : subject;
  const to = entry ? lessonPath(entry.subject, entry.unit.code) : REVIEW_PATH;
  switch (t.kind) {
    case 'review':
      return { title: '複習', note: '到期的錯題與單元確認', to: TODAY_PATH };
    case 'foundation':
      // 每天只有一份清單：基礎能力的到期與新課都在今天的複習裡。
      return { title: `基礎能力：${name}`, note: '先補這個單元要用的', to: TODAY_PATH };
    case 'learn':
      return { title: `新單元：${name}`, note: entry && map ? unitReason({ exam_count: entry.unit.exam_count, status: statusIn(map, entry.ref) }) : null, to };
    case 'practice':
      return { title: `練習：${name}`, note: '接著上次的課，自己練習', to };
    case 'mixed':
      return { title: '混合練習', note: '不寫單元名稱，自己判斷要用哪一個', to: MIXED_PATH };
    case 'words':
      return { title: '單字', note: '複習到期的單字卡', to: '/words?tab=study' };
    case 'writing':
      return { title: t.subject === 'zw' ? '國寫一篇' : '英文寫作一篇', note: null, to: t.subject === 'zw' ? subjectPath('zw') : '/writing' };
    case 'paper':
      return t.minutes < TASK_MINUTES.paper ? { title: `${subject}歷屆試題：做一段`, note: '一份分幾天做完，每次接著上次的地方', to: (t.subject && papersPath(t.subject)) || '/exams' } : { title: `${subject}歷屆試題一整份`, note: '照考試時間做完，不中斷', to: (t.subject && papersPath(t.subject)) || '/exams' };
    case 'paper_review':
      return { title: `檢討上一份${subject}歷屆`, note: '只看錯的和猜的', to: (t.subject && papersPath(t.subject)) || '/exams' };
    case 'last_minute':
      return { title: '考前重點', note: '每個單元最後要記得的幾點', to: LAST_PATH };
  }
}
