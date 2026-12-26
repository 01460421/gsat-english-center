/**
 * 國文專區入口（/zh；docs/design/chinese-library.md）：搜尋 → 接著讀 → 讀文章 → 練字詞 → 寫作、考題與基礎。
 * 只下載 zhlib/index.json；清單、文章、題目、搜尋用的全文都等用到才下載。
 */
import { use, useDeferredValue, useId, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PageHeader } from '../../components/ModulePage';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { Row, Rows, Section } from '../../components/ui/Card';
import { fieldCls, labelCls } from '../../components/ui/fields';
import { Mark } from '../../components/ui/Mark';
import { getPage } from '../../modules';
import { Loader } from '../review/Loader';
import { loadLibraryIndex, loadSearch, type LibraryIndex } from './data';
import { KIND_INFO, type LibraryKind } from './kinds';
import { LibraryNote, NotStored } from './parts';
import { StudyNotice } from '../study/StudyNotice';
import { useDueStudy } from '../study/dueCounts';
import { foundationOpen } from '../study/open';
import { FOUNDATION_PATH, TODAY_PATH } from '../tutor/paths';
import { openSession, today } from '../review/store';
import { fromHere } from '../../lib/origin';
import { readingPlan, type HalfRun } from './plan';
import { SearchPanel } from './SearchPanel';
import { onlyZhuyin, searchTerms } from './search';
import { draftChars, draftList, setReadStyle, useLibrary } from './store';

/** 做到一半的「做幾題」：從文章或這裡開始、還沒做完的。 */
function halfRun(): HalfRun | null {
  const hit = openSession((key) => /^zhlib\/[^/]+\/few$/.test(key));
  return hit && { id: hit.key.split('/')[1]!, title: hit.state.name ?? '', left: hit.state.refs.length - hit.state.checked.length };
}
/** 點進去的那一頁，返回就回到這裡。 */
const HERE = fromHere('/zh', '國文專區');

/** 接著讀：不是每天的清單，沒有打勾，也不寫今天還差什麼。到期的卡只說在哪裡複習。 */
function KeepReading({ index }: { index: LibraryIndex }) {
  const library = useLibrary();
  const [stored, setStored] = useState(true);
  const [half] = useState(halfRun);
  const { read, half: unfinished, quiz, cards } = readingPlan(library, index, half);
  const draft = draftList(library).find((d) => d.title);
  const misses = library.miss.length;
  const modern = library.style === 'modern';
  const due = useDueStudy(today()).cards > 0;
  return (
    <section aria-labelledby="keep-reading" className="mt-6">
      <h2 id="keep-reading" className="text-section font-bold">
        <Mark>接著讀</Mark>
      </h2>
      {read && (
        <>
          <p className="mt-3">
            <span className="text-card font-bold">{read.title}</span>
            <span className="ml-3 text-meta text-muted">約 {read.minutes} 分鐘</span>
          </p>
          <div className={`${buttonRowCls} mt-2`}>
            <Link to={read.to} state={HERE} className={btn('primary', 'lg')}>
              {read.started ? '接著讀' : '開始讀'}<span className="sr-only">：{read.title}</span>
            </Link>
            <button type="button" onClick={() => setStored(setReadStyle(modern ? 'core' : 'modern'))} className={btn('link', 'md')}>{modern ? '改讀文言文' : '改讀現代文'}</button>
          </div>
        </>
      )}
      <NotStored show={!stored} />
      <Rows className="mt-3">
        {[unfinished, quiz, cards].map((s) => s && <Row key={s.to} to={s.to} state={HERE} title={s.title} note={s.note} end={`約 ${s.minutes} 分鐘`} />)}
        {draft && <Row to={`/zh/writing/${draft.id}`} state={HERE} title={`接著寫：${draft.title}`} note="國寫練習的草稿" end={`${draftChars(draft)} 字`} />}
        {misses > 0 && <Row to="/zh/mistakes" title="答錯過的題" note="不看提示再答對一次就會移除" end={`${misses} 題`} />}
      </Rows>
      {due && (
        <p className="text-meta">
          有到期的字詞卡，在
          <Link to={TODAY_PATH} state={HERE} className="mx-1 inline-flex min-h-11 items-center font-semibold text-primary underline lg:min-h-9">今天的複習</Link>
        </p>
      )}
    </section>
  );
}

function Groups({ index }: { index: LibraryIndex }) {
  const count = new Map(index.kinds.map((k) => [k.kind, k.records]));
  const row = (k: LibraryKind) => <Row key={k} to={`/zh/${k}`} title={KIND_INFO[k].name} note={KIND_INFO[k].note} end={`${count.get(k) ?? 0} ${KIND_INFO[k].unit}`} />;
  return (
    <div className="mt-10 space-y-8">
      <Section title="讀文章"><Rows>{(['core', 'extra', 'poems', 'modern'] as const).map(row)}</Rows></Section>
      <Section title="練字詞"><Rows>{(['idioms', 'forms', 'words', 'lore'] as const).map(row)}</Rows></Section>
      <Section title="寫作、考題與基礎">
        <Rows>
          {row('writing')}
          <Row to="/chinese" title="歷屆試題" note="學測國綜，每題有詳解" />
          <Row to="/review?s=zh" title="單元複習" note="重點、例題與分級小測" end={`${index.units.length} 個單元`} />
          {foundationOpen() && <Row to={`${FOUNDATION_PATH}/zh`} title="國文的基礎能力" note="讀音、虛詞、斷句、找主旨，從會的地方往上補" />}
          {index.top > 0 && <Row to="/zh/top" title="頂標題" note="比較難的題目，一篇一篇列出來（難度是本站估的）" end={`${index.top} 題`} />}
          {row('links')}
        </Rows>
      </Section>
    </div>
  );
}

/** 搜尋字放在網址（?q=），從結果點進去再按上一頁還在。 */
export default function HubPage() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(() => params.get('q') ?? '');
  const query = useDeferredValue(text);
  const active = searchTerms(query).length > 0;
  const id = useId();
  const change = (value: string) => {
    setText(value);
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value.trim() === '') next.delete('q');
      else next.set('q', value);
      return next;
    }, { replace: true });
  };
  return (
    <article>
      <PageHeader page={getPage('/zh')} />
      <StudyNotice />
      <div role="search">
        <label htmlFor={id} className={labelCls}>搜尋篇名、作者、原文、成語、字詞</label>
        <input id={id} type="search" value={text} onChange={(e) => change(e.target.value)} placeholder="例如：蘇軾、破釜沉舟" autoComplete="off" className={fieldCls} />
      </div>
      {active ? (
        <Loader label="搜尋資料載入中…"><Search query={query} /></Loader>
      ) : (
        <>
          {onlyZhuyin(query) && <p role="status" className="mt-3 text-meta text-muted">選好字就會開始找。這裡不能只用注音找。</p>}
          <Loader label="國文專區載入中…" tall><Home /></Loader>
        </>
      )}
      <LibraryNote>每一筆的最下面有查證紀錄，寫著對照過什麼、還有什麼沒確定。</LibraryNote>
    </article>
  );
}
function Search({ query }: { query: string }) {
  const promise = useMemo(() => loadSearch(), []);
  return <SearchPanel promise={promise} query={query} />;
}
function Home() {
  const index = use(loadLibraryIndex());
  return (
    <>
      <KeepReading index={index} />
      <Groups index={index} />
    </>
  );
}
