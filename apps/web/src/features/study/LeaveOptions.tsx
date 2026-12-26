/** 登出按鈕旁邊：要不要也清掉這台的學習紀錄；做到一半的練習會被清掉時先寫明（docs/design/one-study.md §2.8）。 */
import { Check } from '../../components/ui/Check';
import { hasSubjectMocks } from '../mock/subject/erase';
import { hasHalfDone, studySynced } from './leave';
import { hasLibraryData, hasStudyData, studyLock } from './owner';

export function LeaveOptions({ wipe, onWipe, className = '' }: { wipe: boolean; onWipe: (v: boolean) => void; className?: string }) {
  // 沒有紀錄，或紀錄是別人的：沒有東西可以選。
  if ((!hasStudyData() && !hasSubjectMocks()) || studyLock() !== null) return null;
  const synced = studySynced();
  // 只有這台有的，有才寫。
  const more = [hasLibraryData() ? '國文專區的紀錄與草稿' : '', hasSubjectMocks() ? '各科模擬卷的作答與成績' : ''].filter(Boolean).join('、');
  const half = (synced || wipe) && hasHalfDone();
  if (synced && !half) return null;
  return (
    <div className={className}>
      {!synced && <Check checked={wipe} onChange={(e) => onWipe(e.target.checked)} label="也清掉這台的學習紀錄（共用電腦）" description={wipe ? `這台的單元進度、錯題${more ? `、歷屆試題較早的成績，以及${more}` : '與歷屆試題較早的成績'}會刪掉，不能復原。` : undefined} />}
      {half && <p className="text-meta text-muted">有做到一半的練習，登出後會一起清掉。</p>}
    </div>
  );
}
