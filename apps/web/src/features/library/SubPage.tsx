/** 國文專區的子頁（App.tsx 只掛這一個）：照網址決定是清單、一筆內容、字詞卡、單元或答錯的題，各自按需載入。 */
import { lazy, use } from 'react';
import { useParams } from 'react-router';
import { Row, Rows, Section } from '../../components/ui/Card';
import { fromHere } from '../../lib/origin';
import { Loader } from '../review/Loader';
import { loadList } from './data';
import { KIND_INFO, isCardKind, isLibraryKind, kindOfId, type LibraryKind } from './kinds';
import { BackLink, LibraryNote, NotFound, pageTitle } from './parts';
import { recordOfRef } from './quiz';
import { useLibrary } from './store';
import { StudyNotice } from '../study/StudyNotice';

const TextPage = lazy(() => import('./TextPage'));
const CardPage = lazy(() => import('./CardPage'));
const CardsPage = lazy(() => import('./CardsPage'));
const WritingPage = lazy(() => import('./WritingPage'));
const ListPage = lazy(() => import('./ListPage'));
const UnitLibraryPage = lazy(() => import('./ListPage').then((m) => ({ default: m.UnitLibraryPage })));

function MistakeRows({ kind, ids }: { kind: LibraryKind; ids: ReadonlyMap<string, number> }) {
  const rows = use(loadList(kind)).filter((r) => ids.has(r.id));
  return (
    <Rows>
      {rows.map((r) => (
        <Row key={r.id} to={`/zh/${kind}/${r.id}${isCardKind(kind) || kind === 'writing' ? '' : '?tab=quiz'}`} state={fromHere('/zh/mistakes', '答錯過的題')} title={r.title} note={KIND_INFO[kind].name} end={`${ids.get(r.id)} 題`} />
      ))}
    </Rows>
  );
}
function MistakesPage() {
  const { miss } = useLibrary();
  const kinds = new Map<LibraryKind, Map<string, number>>();
  for (const ref of miss) {
    const id = recordOfRef(ref);
    const kind = kindOfId(id);
    if (!kind) continue;
    const ids = kinds.get(kind) ?? new Map<string, number>();
    ids.set(id, (ids.get(id) ?? 0) + 1);
    kinds.set(kind, ids);
  }
  return (
    <article>
      <title>{pageTitle('答錯過的題')}</title>
      <BackLink />
      <h1 className="text-title lg:text-title-lg">答錯過的題</h1>
      <p className="max-w-3xl text-muted">{miss.length === 0 ? '目前沒有。練習時答錯或看了提示的題會列在這裡。' : '不看提示再答對一次，就會從這裡移除。'}</p>
      <div className="mt-4 ">
        <Loader label="載入中…">{[...kinds].map(([k, ids]) => <MistakeRows key={k} kind={k} ids={ids} />)}</Loader>
      </div>
      <LibraryNote />
    </article>
  );
}

/** 有頂標題的文章一篇一列，點進去就選好頂標（/zh/top）。 */
const TOP_KINDS = ['core', 'extra', 'poems', 'modern'] as const;
function TopRows({ kind }: { kind: (typeof TOP_KINDS)[number] }) {
  const done = useLibrary().quiz;
  const rows = use(loadList(kind)).filter((r) => r.top);
  if (rows.length === 0) return null;
  return (
    <Section title={KIND_INFO[kind].name}>
      <Rows>
        {rows.map((r) => (
          <Row key={r.id} to={`/zh/${kind}/${r.id}?tab=quiz&tier=top`} state={fromHere('/zh/top', '頂標題')} title={r.title} note={done[r.id] ? `${r.sub}・做過練習` : r.sub} end={`${r.top} 題`} />
        ))}
      </Rows>
    </Section>
  );
}
function TopPage() {
  return (
    <article>
      <title>{pageTitle('頂標題')}</title>
      <BackLink />
      <h1 className="text-title lg:text-title-lg">頂標題</h1>
      <p className="max-w-3xl text-muted">文章與詩詞裡比較難的題目。難度是本站估的，不是官方分級。</p>
      <div className="mt-6 space-y-8">
        {TOP_KINDS.map((k) => <Loader key={k} label="載入中…"><TopRows kind={k} /></Loader>)}
      </div>
      <LibraryNote />
    </article>
  );
}

function Page() {
  const { kind = '', id } = useParams();
  if (id === undefined) {
    if (kind === 'cards') return <CardsPage />;
    if (kind === 'mistakes') return <MistakesPage />;
    if (kind === 'top') return <TopPage />;
    return isLibraryKind(kind) ? <ListPage key={kind} kind={kind} /> : <NotFound />;
  }
  if (kind === 'unit') return <UnitLibraryPage unit={id} />;
  if (!isLibraryKind(kind) || kind === 'links') return <NotFound />;
  if (kind === 'writing') return <WritingPage key={id} id={id} />;
  return isCardKind(kind) ? <CardPage key={id} kind={kind} id={id} /> : <TextPage key={id} kind={kind} id={id} />;
}
export default function SubPage() {
  return (
    <>
      <StudyNotice />
      {/* 換人、清掉之後整塊重來：畫面上還留著的作答與卡片不可以存成下一個人的。 */}
      <Loader label="載入中…" tall>
        <Page />
      </Loader>
    </>
  );
}
