/**
 * 首頁「接著做」最上面的「單元複習」（docs/design/one-study.md §4.4）：一直都在，不因為有到期的就換掉。考試前 14 天多一列「考前重點」。
 * 到期的「今天的複習」由上面的下一步排（features/home/nextSteps.ts）。只讀這台裝置的紀錄，不下載資料檔。
 */
import { Row, Rows } from '../../components/ui/Card';
import { FOUNDATION_SUBJECT_LABELS, isFoundationSubject, type FoundationSubject, type ProgressRow } from '@gsat/shared/foundation';
import { isHeld } from '../foundation/ready';
import { useFoundation } from '../foundation/store';
import { taiwanDay } from '../tutor/day';
import { FOUNDATION_PATH, LAST_PATH, REVIEW_PATH } from '../tutor/paths';
import { prefsOf, useRecords } from '../tutor/store';
import { nearExam } from './lastMinute';
import { foundationOpen, lessonOpen } from './open';

/** 學到一半的那一課直接打開；沒有就到基礎能力看各科的下一課。這裡不下載能力表，所以寫科目、不寫課名。 */
function nextBasics(rows: ReadonlyMap<string, ProgressRow>, subjects: readonly FoundationSubject[]): { to: string; note: string } | null {
  const half = [...rows.values()].filter((r) => r.core.phase === 'learning' && !isHeld(r.id)).sort((a, b) => b.updated_at - a.updated_at)[0];
  const [, subject, slug] = half?.id.split('.') ?? [];
  if (isFoundationSubject(subject)) return { to: `${FOUNDATION_PATH}/${subject}/${slug}`, note: `${FOUNDATION_SUBJECT_LABELS[subject]}，上次的短課學到一半` };
  if (rows.size === 0 && subjects.length === 0) return null;
  return { to: FOUNDATION_PATH, note: subjects.some((s) => s !== 'common') ? '你選的科目，各有下一課' : '選一科，找適合開始的地方' };
}

export default function StudyEntry() {
  const map = useRecords();
  const { rows, prefs } = useFoundation();
  // 還沒用過基礎能力的人都看得到入口，做過單元的也一樣：手機沒有側邊欄，首頁沒有這一列就找不到。
  const basics = foundationOpen() ? (nextBasics(rows, prefs.subjects) ?? 'new') : null;
  return (
    <Rows className="border-b border-line">
      {nearExam(prefsOf(map), taiwanDay()) && <Row to={LAST_PATH} title="考前重點" note="每個單元五點，先看有錯題的" />}
      <Row to={REVIEW_PATH} title="單元複習" note={`每一科、每一個單元的重點、${lessonOpen() ? '上課' : '例題'}與練習`} />
      {basics === 'new' && <Row to={FOUNDATION_PATH} title="從基礎補起" note="先找適合開始的地方" />}
      {basics !== null && basics !== 'new' && <Row to={basics.to} title="接著補基礎" note={basics.note} />}
    </Rows>
  );
}
