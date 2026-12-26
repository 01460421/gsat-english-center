/**
 * 模擬考頁的「其他科目」（docs/design/subject-mocks.md §5.1）：一科一列、最多兩份卷；看過的題比較少的排前面、寫「先做這份」。
 * 一份都還沒開放時整段不顯示。
 */
import { Suspense, use, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { btn } from '../../../components/ui/buttons';
import { Rows, Section } from '../../../components/ui/Card';
import { forgetFailedLoads } from '../../../data/client';
import { DataErrorBoundary } from '../../exams/components/DataErrorBoundary';
import { formatClock } from '../../exams/labels';
import { useAllNotes } from '../../review/store';
import { isExpired, remainingSec } from '../timer';
import { useNow } from '../useNow';
import type { MockAttemptRecord } from '../storage';
import { loadMockIndex, type MockIndex, type MockListEntry } from './data';
import { AI_NOTE, MOCK_SUBJECT_NAMES, MOCK_SUBJECT_ORDER, mockPaperName, OWN_NOTE, subjectMockPath, subjectReportPath } from './names';
import { seenCount } from './record';
import { pointsText, totalOf } from './score';
import { useSubjectSnapshot, type SubjectHistoryEntry } from './store';
import { PdfLinks } from './SubjectStart';

/** 一份卷的分數：總分，或還沒評完時的自動批改分數。 */
export function historyText(h: SubjectHistoryEntry): string {
  const total = totalOf({ auto: h.auto, self: h.self, selfDone: h.selfDone ? 1 : 0, selfCount: 1 });
  return total === null ? `自動批改 ${pointsText(h.auto)}／${pointsText(h.autoMax)} 分，非選擇題還沒評完` : `${pointsText(total)}／${pointsText(h.autoMax + h.selfMax)} 分`;
}

function Remaining({ record }: { record: MockAttemptRecord }) {
  const now = useNow();
  return <strong className="tabular-nums">{isExpired(record, now) ? '已超過作答時間，打開後交卷' : `作答中，剩 ${formatClock(remainingSec(record, now))}`}</strong>;
}

function Paper({ paper, seen, opened, first, active, done }: { opened: boolean; paper: MockListEntry; seen: number; first: boolean; active: MockAttemptRecord | undefined; done: readonly SubjectHistoryEntry[] }) {
  const last = done[0];
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-1 py-2">
      <div className="min-w-0 flex-1 basis-56">
        <p>
          <span className="font-semibold">{paper.title}</span>
          {first && !active && <span className="ml-2 text-meta font-semibold text-progress">先做這份</span>}
        </p>
        <p className="text-meta text-muted tabular-nums">
          {active ? <Remaining record={active} /> : `${paper.time_minutes} 分鐘・${paper.items} 題・${last ? `最近 ${historyText(last)}` : opened ? '開過，沒有交卷' : seen > 0 ? `看過 ${seen} 題` : '沒有看過的紀錄'}`}
        </p>
        <PdfLinks entry={paper} />
      </div>
      <div className="flex items-center gap-x-4">
        {last && (
          <Link to={subjectReportPath(last.id)} className={btn('link', 'sm')}>
            成績單<span className="sr-only">：{paper.title}</span>
          </Link>
        )}
        <Link to={subjectMockPath(paper.id)} className={btn('secondary', 'md')}>
          {active ? '繼續作答' : last ? '再寫一次' : '開始'}
          <span className="sr-only">：{paper.title}</span>
        </Link>
      </div>
    </li>
  );
}

function List({ index }: { index: Promise<MockIndex> }) {
  const { papers } = use(index);
  const notes = useAllNotes();
  const { active, history, opened } = useSubjectSnapshot();
  if (papers.length === 0) return null;
  return (
    <Section
      title={<span id="other-subjects">其他科目</span>}
      note={`${OWN_NOTE}目前有 ${new Set(papers.map((p) => p.subject)).size} 科、${papers.length} 份，限時作答，只給原始分數。${AI_NOTE}`}
    >
      <Rows>
        {MOCK_SUBJECT_ORDER.flatMap((subject) => {
          const rows = papers
            .filter((p) => p.subject === subject)
            .map((paper) => ({ paper, seen: seenCount(paper.refs, notes), done: history.filter((h) => h.paper === paper.id) }))
            .sort((a, b) => Number(a.done.length > 0) - Number(b.done.length > 0) || a.seen / a.paper.items - b.seen / b.paper.items || a.paper.no - b.paper.no);
          if (rows.length === 0) return [];
          return [
            <li key={subject} className="py-3 lg:grid lg:grid-cols-[9rem_minmax(0,1fr)] lg:gap-x-6">
              <h3 className="text-card font-bold lg:pt-2">{MOCK_SUBJECT_NAMES[subject]}</h3>
              <ul>
                {rows.map((r, i) => (
                  <Paper key={r.paper.id} paper={r.paper} seen={r.seen} opened={opened.has(r.paper.id)} done={r.done} active={active.get(r.paper.id)} first={i === 0 && rows.length > 1 && r.done.length === 0} />
                ))}
              </ul>
            </li>,
          ];
        })}
      </Rows>
      {history.length > 0 && (
        <details className="mt-3">
          <summary className="min-h-11 cursor-pointer py-2 text-meta font-semibold">其他科目的作答紀錄（{history.length} 筆，最多留 20 筆）</summary>
          <ol className="divide-y divide-line">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-x-4 py-1.5">
                <span className="min-w-0 text-meta">
                  <span className="font-semibold">{mockPaperName(h.paper)}</span>　{historyText(h)}
                </span>
                <Link to={subjectReportPath(h.id)} className={btn('link', 'sm')}>
                  成績單
                  <span className="sr-only">
                    ：{mockPaperName(h.paper)}，{new Date(h.submittedAt).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </details>
      )}
    </Section>
  );
}

export default function SubjectMockSection() {
  const [retry, setRetry] = useState(0);
  const index = useMemo(() => loadMockIndex(), [retry]);
  return (
    <DataErrorBoundary
      key={retry}
      onRetry={() => {
        forgetFailedLoads();
        setRetry((n) => n + 1);
      }}
    >
      <Suspense fallback={null}>
        <List index={index} />
      </Suspense>
    </DataErrorBoundary>
  );
}
