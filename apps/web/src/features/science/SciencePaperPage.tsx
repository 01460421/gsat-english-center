/** 自然科卷子頁（/science/:paperId）：開始畫面 → 作答 → 交卷後同一頁顯示成績與每題詳解（ScienceSession）。 */
import { SCIENCE_FIELDS, SCIENCE_FIELD_LABELS, scienceItems } from '@gsat/shared';
import { ChevronLeft } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { Rows, Section } from '../../components/ui/Card';
import { DataLoadError } from '../../data/client';
import { APP_NAME } from '../../modules';
import { compactHeaderCls, compactTitleCls } from '../exams/components/AttemptBar';
import { SetupPanel } from '../math/components/SetupPanel';
import { loadSciencePaper, type SciencePaper } from './data';
import { ScienceLoader, ScienceSession } from './ScienceSession';
import { paperSet } from './sets';
import { SUBJECT_CONFIG, subjectListPath } from './subjects';

function PaperHeader({ paper, compact }: { paper: SciencePaper; compact: boolean }) {
  const facts = `${paper.time_minutes} 分鐘・滿分 ${paper.full_score} 分・${scienceItems(paper).length} 題`;
  return compact ? (
    <header className={compactHeaderCls}>
      <h1 className={compactTitleCls}>
        {paper.year} {SUBJECT_CONFIG[paper.subject].short}
      </h1>
      <p className="text-meta text-muted">{facts}</p>
    </header>
  ) : (
    <header className="mb-5">
      <h1 className="text-title lg:text-title-lg">{paper.title}</h1>
      <p className="mt-1 text-meta text-muted">{facts}</p>
    </header>
  );
}

function Structure({ paper }: { paper: SciencePaper }) {
  const items = scienceItems(paper);
  const fields = SCIENCE_FIELDS.map((f) => ({ f, n: items.filter((i) => i.field === f).length })).filter((x) => x.n > 0);
  const manual = items.filter((i) => i.type === 'constructed');
  return (
    <Section title="卷子結構">
      <Rows className="max-w-xl lg:max-w-none">
        {paper.sections.map((s) => (
          <li key={s.id} className="flex justify-between gap-3 py-2">
            <span>{s.title}</span>
            <span className="shrink-0 text-muted tabular-nums">
              {s.groups.reduce((n, g) => n + g.items.length, 0)} 題・{s.points_total} 分
            </span>
          </li>
        ))}
      </Rows>
      <ul className="mt-4 ml-5 list-disc space-y-1.5">
        {fields.length > 1 && <li>領域：{fields.map((x) => `${SCIENCE_FIELD_LABELS[x.f]} ${x.n} 題`).join('、')}（本站依題目內容標示）。</li>}
        <li>單選題答錯不倒扣。多選題每個選項分開算，五個選項錯一個得五分之三的分數，錯兩個得五分之一，錯三個以上零分。</li>
        {manual.length > 0 && (
          <li>
            非選擇題 {manual.length} 題（{manual.reduce((n, i) => n + i.points, 0)} 分）在紙上寫，看答案後對照本站的示範作答自評。
          </li>
        )}
      </ul>
    </Section>
  );
}

function PaperSession({ paper }: { paper: SciencePaper }) {
  const set = useMemo(() => paperSet(paper), [paper]);
  const config = SUBJECT_CONFIG[paper.subject];
  return (
    <>
      <title>{`${set.name}｜${config.name}歷屆試題｜${APP_NAME}`}</title>
      <ScienceSession
        set={set}
        sourceTitle={paper.title}
        header={(compact) => <PaperHeader paper={paper} compact={compact} />}
        setup={(start) => (
          <>
            <SetupPanel
              timeMinutes={paper.time_minutes}
              hints={{
                practice: '不限時間；可以依領域、單元、難度挑題，每題寫完就看答案與詳解（看了就不能改），也可以整份交卷看成績。',
                exam: `整份倒數計時（預設 ${paper.time_minutes} 分鐘，與當年考試相同），交卷後才顯示答案、詳解與分數；時間到自動交卷。`,
              }}
              onStart={start}
            />
            <Structure paper={paper} />
          </>
        )}
      />
    </>
  );
}

function PaperNotFound() {
  return (
    <section className="py-6 lg:pt-0">
      <title>{`找不到這份卷子｜${APP_NAME}`}</title>
      <h1 className="text-title">找不到這份卷子</h1>
      <p className="mt-2 text-muted">網址裡的卷子代號可能打錯了，或這份卷子還沒整理好。</p>
      <Link to="/science" className={btn('primary', 'md', 'mt-5')}>
        看全部卷子
      </Link>
    </section>
  );
}

export default function SciencePaperPage() {
  const { paperId = '' } = useParams();
  const load = useCallback(() => loadSciencePaper(paperId), [paperId]);
  const subject = paperId.startsWith('ast-phy') ? 'physics' : paperId.startsWith('ast-chem') ? 'chemistry' : paperId.startsWith('ast-bio') ? 'biology' : 'science';
  return (
    <article>
      <Link to={subjectListPath(subject)} className={btn('link', 'sm', 'mb-2 lg:mb-1')}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        {SUBJECT_CONFIG[subject].short}歷屆試題列表
      </Link>
      <ScienceLoader
        id={paperId}
        load={load}
        title={`${SUBJECT_CONFIG[subject].short}歷屆試題`}
        renderError={(error) => (error instanceof DataLoadError && error.kind === 'not_found' ? <PaperNotFound /> : null)}
      >
        {(paper) => <PaperSession key={paper.id} paper={paper} />}
      </ScienceLoader>
    </article>
  );
}

