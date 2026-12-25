/**
 * 首頁「接著做」最上面的「單元複習」（docs/design/one-study.md §4.4）：一直都在，不因為有到期的就換掉。考試前 14 天多一列「考前重點」。
 * 到期的「今天的複習」由上面的下一步排（features/home/nextSteps.ts）。只讀這台裝置的紀錄，不下載資料檔。
 */
import { Row, Rows } from '../../components/ui/Card';
import { taiwanDay } from '../tutor/day';
import { FOUNDATION_PATH, LAST_PATH, REVIEW_PATH } from '../tutor/paths';
import { listOf, prefsOf, useRecords } from '../tutor/store';
import { nearExam } from './lastMinute';
import { foundationOpen, lessonOpen } from './open';

export default function StudyEntry() {
  const map = useRecords();
  const fresh = (['unit', 'item', 'note', 'lesson'] as const).every((kind) => listOf(map, kind).length === 0);
  return (
    <Rows className="border-b border-line">
      {nearExam(prefsOf(map), taiwanDay()) && <Row to={LAST_PATH} title="考前重點" note="每個單元五點，先看有錯題的" />}
      <Row to={REVIEW_PATH} title="單元複習" note={`每一科、每一個單元的重點、${lessonOpen() ? '上課' : '例題'}與練習`} />
      {fresh && foundationOpen() && <Row to={FOUNDATION_PATH} title="從基礎補起" note="先找適合開始的地方" />}
    </Rows>
  );
}
