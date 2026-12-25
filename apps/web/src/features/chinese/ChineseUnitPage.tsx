/** 主題題組（/chinese/units/:unit）：把歷年考過這個主題的題目排在一起練習，直接開始、不限時間。 */
import { CHINESE_UNITS, isChineseUnit, type ChineseUnit } from '@gsat/shared';
import { useCallback, useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { DataLoadError } from '../../data/client';
import { APP_NAME } from '../../modules';
import { compactHeaderCls, compactTitleCls } from '../exams/components/AttemptBar';
import { TopicUnits } from '../study/TopicUnits';
import { unitLibraryPath } from '../library/kinds';
import { BackLink } from './ChinesePaperPage';
import { ChineseLoader, ChineseSession } from './ChineseSession';
import { loadChineseIndex, loadChinesePaper, type ChinesePaper } from './data';
import { setItems, unitSet } from './sets';

function UnitSession({ unit, papers }: { unit: ChineseUnit; papers: ChinesePaper[] }) {
  const set = useMemo(() => unitSet(unit, papers), [unit, papers]);
  const years = papers.map((p) => p.year);
  /** 工具列的「已答」只算選擇題，這裡把非選擇題寫出來，兩個數字才對得上。 */
  const written = setItems(set).filter((i) => i.type === 'constructed').length;
  return (
    <>
      <title>{`${set.name}｜國文歷屆試題｜${APP_NAME}`}</title>
      <ChineseSession
        set={set}
        sourceTitle={`${years.join('、')} 學年度學測國文（國綜）`}
        header={() => (
          <header className={compactHeaderCls}>
            <h1 className={compactTitleCls}>{set.name}</h1>
            <p className="text-meta text-muted">
              歷屆試題 {setItems(set).length} 題{written > 0 && `，其中非選擇題 ${written} 題`}（{[...new Set([Math.min(...years), Math.max(...years)])].join('–')} 學年度）
            </p>
            <TopicUnits subjects={['zh']} topic={unit} />
            <Link to={unitLibraryPath(unit)} className={btn('link', 'sm')}>
              先看這個單元的文章與字詞
            </Link>
          </header>
        )}
      />
    </>
  );
}

function UnitNotFound() {
  return (
    <section className="py-6 lg:pt-0">
      <title>{`找不到這個主題｜${APP_NAME}`}</title>
      <h1 className="text-title">找不到這個主題的題目</h1>
      <p className="mt-2 text-muted">網址可能打錯了，或歷屆試題裡還沒有這個主題。</p>
      <Link to="/chinese" className={btn('primary', 'md', 'mt-5')}>
        看全部主題
      </Link>
    </section>
  );
}

export default function ChineseUnitPage() {
  const { unit = '' } = useParams();
  const load = useCallback(async () => {
    const papers = isChineseUnit(unit) ? (await loadChineseIndex()).papers.filter((p) => p.units[unit]) : [];
    if (!isChineseUnit(unit) || papers.length === 0) throw new DataLoadError('not_found', `chinese/units/${encodeURIComponent(unit)}`, null);
    return { unit, papers: await Promise.all(papers.map((p) => loadChinesePaper(p.id))) };
  }, [unit]);
  return (
    <article>
      <BackLink />
      <ChineseLoader
        id={unit}
        load={load}
        title={isChineseUnit(unit) ? CHINESE_UNITS[unit] : '依主題挑題'}
        renderError={(error) => (error instanceof DataLoadError && error.kind === 'not_found' ? <UnitNotFound /> : null)}
      >
        {(data) => <UnitSession key={data.unit} unit={data.unit} papers={data.papers} />}
      </ChineseLoader>
    </article>
  );
}
