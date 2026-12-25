/**
 * 主題題組（/science/units/:subject/:unit）：把某一考科歷年考過這個主題的題目排在一起練習，直接開始、不限時間。
 * 有 101–110 學年度的題目時分段列（?years=106-110）：一次最多下載六份卷子，預設是最新的一段。
 */
import { SCIENCE_UNIT_LABELS, scienceUnitField, type ScienceSubject } from '@gsat/shared';
import { ChevronLeft } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { SubNav } from '../../components/ui/Tabs';
import { DataLoadError } from '../../data/client';
import { APP_NAME } from '../../modules';
import { compactHeaderCls, compactTitleCls } from '../exams/components/AttemptBar';
import { TopicUnits } from '../study/TopicUnits';
import { fieldGroupLabel } from './components/FilterBar';
import { loadScienceIndex, loadSciencePaper, type SciencePaper } from './data';
import { ScienceLoader, ScienceSession } from './ScienceSession';
import { setItems, unitSet } from './sets';
import { SUBJECT_CONFIG, YEAR_RANGES, inRange, parseSubject, subjectListPath, unitPath, type YearRange } from './subjects';

/** 考科 → 單元複習的科目。 */
const UNIT_SUBJECT: Record<ScienceSubject, string> = { science: 'ns', physics: 'ph', chemistry: 'ch', biology: 'bi' };

interface UnitData {
  range: YearRange;
  /** 這個主題有題目的每一段。 */
  ranges: YearRange[];
  papers: SciencePaper[];
}

function UnitSession({ subject, unit, data: { range, ranges, papers } }: { subject: ScienceSubject; unit: string; data: UnitData }) {
  const set = useMemo(() => unitSet(subject, unit, papers, range), [subject, unit, papers, range]);
  const years = [...new Set(papers.map((p) => p.year))];
  /** 工具列的「已答」只算選擇題，這裡把非選擇題寫出來，兩個數字才對得上。 */
  const written = setItems(set).filter((i) => i.type === 'constructed').length;
  const field = scienceUnitField(unit);
  return (
    <>
      <title>{`${set.name}｜${set.exam}歷屆試題｜${APP_NAME}`}</title>
      <ScienceSession
        set={set}
        sourceTitle={`${years.join('、')} 學年度${range.old ? `指定科目考試${SUBJECT_CONFIG[subject].short}` : SUBJECT_CONFIG[subject].name}`}
        header={() => (
          <header className={compactHeaderCls}>
            <h1 className={compactTitleCls}>{set.name}</h1>
            <p className="text-meta text-muted">
              {field && `${fieldGroupLabel(field)}・`}歷屆試題 {setItems(set).length} 題{written > 0 && `，其中非選擇題 ${written} 題`}（{[...new Set([Math.min(...years), Math.max(...years)])].join('–')} 學年度{range.old && '，舊課程'}）
            </p>
            <TopicUnits subjects={[UNIT_SUBJECT[subject]]} topic={unit} />
            {ranges.length > 1 && (
              <SubNav className="mt-1 w-full" label="學年度" items={ranges.map((r) => ({ to: unitPath(subject, unit, r), label: r.key.replace('-', '–'), current: r === range, replace: true }))} />
            )}
          </header>
        )}
      />
    </>
  );
}

function UnitNotFound({ subject }: { subject: ScienceSubject }) {
  return (
    <section className="py-6 lg:pt-0">
      <title>{`找不到這個主題｜${APP_NAME}`}</title>
      <h1 className="text-title">找不到這個主題的題目</h1>
      <p className="mt-2 text-muted">網址可能打錯了，或歷屆試題裡還沒有這個主題。</p>
      <Link to={subjectListPath(subject)} className={btn('primary', 'md', 'mt-5')}>
        看全部主題
      </Link>
    </section>
  );
}

export default function ScienceUnitPage() {
  const params = useParams();
  const unit = params.unit ?? '';
  const parsed = parseSubject(params.subject);
  const subject = parsed ?? 'science';
  const [search] = useSearchParams();
  const years = search.get('years');
  const load = useCallback(async (): Promise<UnitData> => {
    const known = parsed !== null && Object.hasOwn(SCIENCE_UNIT_LABELS, unit);
    const papers = known ? (await loadScienceIndex()).papers.filter((p) => p.subject === parsed && p.units[unit]) : [];
    const ranges = YEAR_RANGES.filter((r) => papers.some((p) => inRange(r, p)));
    const range = ranges.find((r) => r.key === years) ?? ranges[0];
    if (!range) throw new DataLoadError('not_found', `science/units/${encodeURIComponent(unit)}`, null);
    return { range, ranges, papers: await Promise.all(papers.filter((p) => inRange(range, p)).map((p) => loadSciencePaper(p.id))) };
  }, [parsed, unit, years]);
  return (
    <article>
      <Link to={subjectListPath(subject)} className={btn('link', 'sm', 'mb-2 lg:mb-1')}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        {SUBJECT_CONFIG[subject].title}列表
      </Link>
      <ScienceLoader
        id={`${subject}:${unit}:${years}`}
        load={load}
        title={SCIENCE_UNIT_LABELS[unit] ?? '依主題挑題'}
        renderError={(error) => (error instanceof DataLoadError && error.kind === 'not_found' ? <UnitNotFound subject={subject} /> : null)}
      >
        {(data) => <UnitSession key={`${subject}:${unit}:${data.range.key}`} subject={subject} unit={unit} data={data} />}
      </ScienceLoader>
    </article>
  );
}
