/**
 * 國文歷屆試題入口（/chinese）：各年度的國綜、全文搜尋、依主題挑歷屆題。只下載摘要（/data/chinese/index.json）；
 * 搜尋用的全文在開始搜尋時才下載。國寫有自己的頁（功能開關控制），這裡只說明不含國寫，不放連結。
 */
import { Search } from 'lucide-react';
import { Suspense, use, useDeferredValue, useId, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PageHeader } from '../../components/ModulePage';
import { Rows, Section, rowLinkCls, rowsGroupCls } from '../../components/ui/Card';
import { fieldCls, labelCls } from '../../components/ui/fields';
import { Mark } from '../../components/ui/Mark';
import { forgetFailedLoads } from '../../data/client';
import { getPage } from '../../modules';
import { DataErrorBoundary } from '../exams/components/DataErrorBoundary';
import { PaperRow, ResumePaper } from '../math/components/PaperList';
import { RowStatus } from '../exams/redo/RedoParts';
import { chineseProgress, loadChineseAttempt } from './attempt';
import { loadChineseIndex, loadChineseSearch, type ChineseIndex, type ChinesePaperSummary, type ChineseSearchRow } from './data';
import { listUnits } from './filter';
import { SEARCH_MAX, searchRows, searchTerms, type SearchHit } from './search';
import { unitPath, unitSetId } from './sets';

const choiceCount = (p: ChinesePaperSummary) => p.single_count + p.multi_count;

function Progress({ paper }: { paper: ChinesePaperSummary }) {
  const progress = chineseProgress(paper.id);
  if (!progress) return null;
  if (progress.status === 'submitted') {
    return <span>已交卷{progress.earned !== null && progress.autoMax !== null ? `・選擇題 ${progress.earned}／${progress.autoMax}` : ''}</span>;
  }
  return (
    <span className="font-semibold text-fg">
      作答中・{progress.answered}／{choiceCount(paper)} 題
    </span>
  );
}

/** 作答中的卷子裡最近寫過的那一份。 */
function latestInProgress(papers: readonly ChinesePaperSummary[]) {
  let best: { paper: ChinesePaperSummary; updatedAt: string; answered: number } | null = null;
  for (const paper of papers) {
    const progress = chineseProgress(paper.id);
    if (progress?.status !== 'in_progress') continue;
    const updatedAt = loadChineseAttempt(paper.id)?.updatedAt ?? '';
    if (!best || updatedAt > best.updatedAt) best = { paper, updatedAt, answered: progress.answered };
  }
  return best;
}

function unitStatus(id: string): string | null {
  const progress = chineseProgress(id);
  if (progress?.status === 'submitted') return progress.earned === null || progress.autoMax === null ? '已交卷' : `得 ${progress.earned}／${progress.autoMax} 分`;
  return progress && progress.answered > 0 ? `已答 ${progress.answered} 題` : null;
}

function Units({ papers }: { papers: readonly ChinesePaperSummary[] }) {
  const counts: Record<string, number> = {};
  for (const p of papers) for (const [unit, n] of Object.entries(p.units)) counts[unit] = (counts[unit] ?? 0) + n;
  return (
    <Section title="依主題挑歷屆題" note="把歷年同一個主題的題目排在一起，每題都有詳解。一題可能屬於兩個主題，會在兩邊都出現。" className="mt-8">
      <ul className="grid gap-x-8 sm:grid-cols-2">
        {listUnits(counts).map((u) => {
          const status = unitStatus(unitSetId(u.unit));
          return (
            <li key={u.unit} className="border-b border-line">
              <Link to={unitPath(u.unit)} className="-mx-3 flex min-h-12 items-center justify-between gap-3 rounded-nav px-3 py-2 transition-colors duration-150 hover:bg-surface-2 motion-reduce:transition-none">
                <span className="min-w-0 font-semibold">{u.name}</span>
                <span className="shrink-0 text-meta text-muted tabular-nums">
                  {status && <span className="text-fg">{status}・</span>}
                  {u.count} 題
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function Hit({ hit }: { hit: SearchHit }) {
  const { row } = hit;
  const nos = row.nos.length > 1 ? `第 ${row.nos[0]}–${row.nos.at(-1)} 題` : `第 ${row.nos[0]} 題`;
  return (
    <li>
      <Link to={`/chinese/${row.paper}?item=${row.nos[0]}`} className={rowLinkCls}>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">
            {row.year} 國綜 {nos}
            <span className="ml-2 text-meta font-normal text-muted">
              {row.kind === 'passage' ? '選文' : '題目'}
              {row.name && !row.hidden && `・${row.name}`}
            </span>
          </span>
          <span className="block text-meta break-words">
            {hit.before}
            {row.hidden && !hit.match && <span className="mr-1 text-muted">符合本站補註的作者或作品（看過答案後顯示）。</span>}
            {hit.match && <Mark>{hit.match}</Mark>}
            {hit.after}
          </span>
        </span>
      </Link>
    </li>
  );
}

function SearchResults({ promise, query }: { promise: Promise<readonly ChineseSearchRow[]>; query: string }) {
  const rows = use(promise);
  const { hits, total } = useMemo(() => searchRows(rows, query), [rows, query]);
  return (
    <div className="mt-3">
      <p role="status" className="text-meta text-muted">
        {total === 0 ? `找不到「${query.trim()}」。可以換短一點的詞，或只打作者、作品名。` : `找到 ${total} 筆${total > hits.length ? `，列出前 ${SEARCH_MAX} 筆` : ''}`}
      </p>
      {hits.length > 0 && (
        <Rows className="mt-2">
          {hits.map((h) => (
            <Hit key={`${h.row.paper}-${h.row.kind}-${h.row.nos.join()}-${h.row.text.slice(0, 24)}`} hit={h} />
          ))}
        </Rows>
      )}
    </div>
  );
}

/** 搜尋字放在網址（?q=），從結果點進去再按上一頁還在。 */
function SearchBox() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(() => params.get('q') ?? '');
  const query = useDeferredValue(text);
  const active = searchTerms(query).length > 0;
  const [retry, setRetry] = useState(0);
  const promise = useMemo(() => (active ? loadChineseSearch() : null), [active, retry]);
  const id = useId();
  const change = (value: string) => {
    setText(value);
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value.trim() === '') next.delete('q');
        else next.set('q', value);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  return (
    <section role="search" aria-label="搜尋國綜試題" className="mt-8">
      <label htmlFor={id} className={labelCls}>
        搜尋題目與選文
      </label>
      <div className="relative max-w-xl lg:max-w-none">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <input id={id} type="search" value={text} onChange={(e) => change(e.currentTarget.value)} placeholder="作者、作品、字詞，例如：蘇軾" autoComplete="off" className={`${fieldCls} pl-9`} />
      </div>
      {promise && (
        <DataErrorBoundary
          key={retry}
          onRetry={() => {
            forgetFailedLoads();
            setRetry((n) => n + 1);
          }}
        >
          <Suspense
            fallback={
              <p role="status" className="mt-3 text-meta text-muted">
                搜尋中…
              </p>
            }
          >
            <SearchResults promise={promise} query={query} />
          </Suspense>
        </DataErrorBoundary>
      )}
    </section>
  );
}

function PaperList({ indexPromise }: { indexPromise: Promise<ChineseIndex> }) {
  const { papers } = use(indexPromise);
  const resume = latestInProgress(papers);
  return (
    <>
      <div className="space-y-5">
        {resume && <ResumePaper name={`${resume.paper.year} 國綜`} to={`/chinese/${resume.paper.id}`} answered={resume.answered} total={choiceCount(resume.paper)} />}
        <div>
          <p className={rowsGroupCls}>
            共 {papers.length} 份卷子・{[...new Set(papers.map((p) => p.time_minutes))].join('／')} 分鐘
          </p>
          <Rows>
            {papers.map((p) => (
              <PaperRow
                key={p.id}
                to={`/chinese/${p.id}`}
                year={p.year}
                label="國綜"
                note={
                  <>
                    選擇題 {choiceCount(p)} 題<span className="hidden sm:inline">（{p.auto_max} 分，其中多選 {p.multi_count} 題）</span>・非選擇題 {p.constructed_count} 題
                    <span className="hidden sm:inline">（{p.manual_max} 分）</span>
                    {p.removed_passages > 0 && `・${p.removed_passages} 篇選文已移除`}
                  </>
                }
                end={<RowStatus paper={p.id} submitted={chineseProgress(p.id)?.status === 'submitted'}><Progress paper={p} /></RowStatus>}
              />
            ))}
          </Rows>
        </div>
      </div>
      <SearchBox />
      <Units papers={papers} />
    </>
  );
}

export default function ChineseLandingPage() {
  const [retry, setRetry] = useState(0);
  const indexPromise = useMemo(() => loadChineseIndex(), [retry]);
  return (
    <article>
      <PageHeader page={getPage('/chinese')} />
      <DataErrorBoundary
        key={retry}
        onRetry={() => {
          forgetFailedLoads();
          setRetry((n) => n + 1);
        }}
      >
        <Suspense
          fallback={
            <p role="status" className="min-h-dvh py-10 text-center text-muted">
              卷子清單載入中…
            </p>
          }
        >
          <PaperList indexPromise={indexPromise} />
        </Suspense>
      </DataErrorBoundary>
      <Section title="怎麼作答" className="mt-8">
        <ul className="ml-5 list-disc space-y-1.5">
          <li>
            <strong>練習模式</strong>：可以依題型、主題、難度挑題，每題寫完就看答案、全國答對率與詳解；文言選文另有語譯。
          </li>
          <li>
            <strong>考試模式</strong>：整份倒數計時，交卷後看成績與可以加強的主題。
          </li>
          <li>選擇題自動批改，多選題有部分給分；非選擇題可以打字或寫在紙上，對照示範作答自評。</li>
          <li>這裡是國綜，不含國寫的作文。進度自動存在這台裝置。</li>
        </ul>
        <p className="mt-3">
          做錯的地方想補課文、字詞或練國寫，到
          <Link to="/zh" className="mx-1 inline-flex min-h-11 items-center font-semibold text-primary underline lg:min-h-9">
            國文專區
          </Link>
        </p>
      </Section>
    </article>
  );
}
