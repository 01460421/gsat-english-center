/** 單元題組（/science/units/:subject/:unit）：把某一考科歷年考過這個單元的題目排在一起練習，直接開始、不限時間。 */
import { SCIENCE_UNIT_LABELS, scienceUnitField, type ScienceSubject } from '@gsat/shared';
import { ChevronLeft } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { DataLoadError } from '../../data/client';
import { APP_NAME } from '../../modules';
import { compactHeaderCls, compactTitleCls } from '../exams/components/AttemptBar';
import { fieldGroupLabel } from './components/FilterBar';
import { loadScienceIndex, loadSciencePaper, type SciencePaper } from './data';
import { ScienceLoader, ScienceSession } from './ScienceSession';
import { setItems, unitSet } from './sets';
import { SUBJECT_CONFIG, parseSubject, subjectListPath } from './subjects';

function UnitSession({ subject, unit, papers }: { subject: ScienceSubject; unit: string; papers: SciencePaper[] }) {
  const set = useMemo(() => unitSet(subject, unit, papers), [subject, unit, papers]);
  const years = papers.map((p) => p.year);
  const field = scienceUnitField(unit);
  return (
    <>
      <title>{`${set.name}｜${SUBJECT_CONFIG[subject].name}歷屆試題｜${APP_NAME}`}</title>
      <ScienceSession
        set={set}
        sourceTitle={`${years.join('、')} 學年度${SUBJECT_CONFIG[subject].name}`}
        header={() => (
          <header className={compactHeaderCls}>
            <h1 className={compactTitleCls}>{set.name}</h1>
            <p className="text-meta text-muted">
              {field && `${fieldGroupLabel(field)}・`}歷屆試題 {setItems(set).length} 題（{[...new Set([Math.min(...years), Math.max(...years)])].join('–')} 學年度）
            </p>
          </header>
        )}
      />
    </>
  );
}

function UnitNotFound({ subject }: { subject: ScienceSubject }) {
  return (
    <section className="py-6 lg:pt-0">
      <title>{`找不到這個單元｜${APP_NAME}`}</title>
      <h1 className="text-title">找不到這個單元的題目</h1>
      <p className="mt-2 text-muted">網址可能打錯了，或歷屆試題裡還沒有這個單元。</p>
      <Link to={subjectListPath(subject)} className={btn('primary', 'md', 'mt-5')}>
        看全部單元
      </Link>
    </section>
  );
}

export default function ScienceUnitPage() {
  const params = useParams();
  const unit = params.unit ?? '';
  const parsed = parseSubject(params.subject);
  const subject = parsed ?? 'science';
  const load = useCallback(async () => {
    const known = parsed !== null && Object.hasOwn(SCIENCE_UNIT_LABELS, unit);
    const papers = known ? (await loadScienceIndex()).papers.filter((p) => p.subject === parsed && p.units[unit]) : [];
    if (papers.length === 0) throw new DataLoadError('not_found', `science/units/${encodeURIComponent(unit)}`, null);
    return Promise.all(papers.map((p) => loadSciencePaper(p.id)));
  }, [parsed, unit]);
  return (
    <article>
      <Link to={subjectListPath(subject)} className={btn('link', 'sm', 'mb-2 lg:mb-1')}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        {SUBJECT_CONFIG[subject].short}歷屆試題列表
      </Link>
      <ScienceLoader
        id={`${subject}:${unit}`}
        load={load}
        title={SCIENCE_UNIT_LABELS[unit] ?? '單元練習'}
        renderError={(error) => (error instanceof DataLoadError && error.kind === 'not_found' ? <UnitNotFound subject={subject} /> : null)}
      >
        {(papers) => <UnitSession key={`${subject}:${unit}`} subject={subject} unit={unit} papers={papers} />}
      </ScienceLoader>
    </article>
  );
}
