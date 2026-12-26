/** 一類內容的清單（/zh/:kind）：分類、單元與一個字詞篩選，放在網址（?f=、?unit=、?w=）。長的清單一次列 60 筆，列到第幾筆是 ?n=。 */
import { use, useEffect, useId, useMemo } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { Row, Rows, Section } from '../../components/ui/Card';
import { fieldCls, labelCls } from '../../components/ui/fields';
import { ChoiceChip, chipRowCls } from '../../components/ui/Tabs';
import { Loader } from '../review/Loader';
import { fromHere, useOrigin } from '../../lib/origin';
import { foundationOpen } from '../study/open';
import { FOUNDATION_PATH } from '../tutor/paths';
import { loadLibraryIndex, loadLinks, loadList, type LibraryRow, type ResourceLink } from './data';
import { KIND_INFO, isCardKind, type LibraryKind } from './kinds';
import { BackLink, LibraryNote, Related, WRITING_NOTE, pageTitle } from './parts';
import { fold } from './search';
import { draftChars, draftList, missesOf, useLibrary } from './store';
import { UnitRows } from './UnitRows';

const PAGE = 60;

function LinkItem({ r }: { r: ResourceLink }) {
  return (
    <li id={r.id} className="scroll-mt-20 py-5">
      <h2 className="text-card font-bold">
        <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-primary underline">
          {r.title}<span className="sr-only">（另開新分頁）</span>
        </a>
      </h2>
      <p className="text-meta text-muted">{r.org}・{r.type}・{r.cost}・{r.login ? '要登入' : '不用登入'}</p>
      <h3 className="mt-2 font-semibold">什麼時候用</h3>
      <ul className="list-disc pl-5">{r.use_for.map((u) => <li key={u}>{u}</li>)}</ul>
      <h3 className="mt-2 font-semibold">怎麼用</h3>
      <ul className="list-disc pl-5">{r.how_to.map((u) => <li key={u}>{u}</li>)}</ul>
      <p className="mt-2"><span className="font-semibold">試試看：</span>{r.try_it.task}<span className="block text-meta text-muted">做到這樣就可以：{r.try_it.done_when}</span></p>
      <p className="mt-2 text-meta text-muted">
        授權：{r.licence.url ? <a href={r.licence.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline lg:min-h-9">{r.licence.name}</a> : r.licence.name}。{r.licence.summary}
        {r.checked.http_status === 200 ? `${r.checked.date.replaceAll('-', '/')} 確認過連得到。` : `${r.checked.date.replaceAll('-', '/')} 查過${r.checked.note ? `：${r.checked.note}` : ''}。`}
      </p>
      <Related record={r} />
    </li>
  );
}

function Status({ kind, row }: { kind: LibraryKind; row: LibraryRow }) {
  const s = useLibrary();
  const card = s.cards[row.id];
  const read = s.read[row.id];
  const quiz = s.quiz[row.id];
  const miss = missesOf(s, row.id).length;
  const draft = s.drafts[row.id];
  const text = draft && draftChars(draft) > 0 ? `草稿 ${draftChars(draft)} 字` : miss > 0 ? `錯過 ${miss} 題` : isCardKind(kind) ? (card ? (card.due ? '複習中' : '記熟了') : null) : quiz ? `練習 ${quiz.right}／${quiz.total}` : read ? (read.done ? '讀完了' : `讀到第 ${read.para} 段`) : null;
  return text ? <span className="text-fg">{text}</span> : null;
}

function Content({ kind }: { kind: LibraryKind }) {
  const rows = use(kind === 'links' ? (loadLinks() as Promise<LibraryRow[]>) : loadList(kind));
  const index = use(loadLibraryIndex());
  const [params, setParams] = useSearchParams();
  const { hash, pathname, search } = useLocation();
  const origin = useOrigin();
  const drafts = useLibrary();
  const id = useId();
  const tag = params.get('f');
  const unit = params.get('unit');
  const word = params.get('w') ?? '';
  // 列到第幾筆也放在網址：點進一筆再按上一頁，清單一樣長，捲動位置才對得上。
  const shown = Math.max(PAGE, Math.min(rows.length, Number(params.get('n')) || 0));
  const set = (key: string, value: string | null) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key !== 'n') next.delete('n');
      return next;
    }, { replace: true });
  };
  const inUnit = useMemo(() => rows.filter((r) => !unit || r.units.includes(unit)), [rows, unit]);
  const tags = useMemo(() => [...new Set(inUnit.map((r) => r.tag))], [inUnit]);
  const f = fold(word);
  // 國寫：有草稿的排前面，最近寫的在最上面。
  const written = kind === 'writing' ? draftList(drafts).map((d) => d.id) : [];
  const place = (r: LibraryRow) => (written.includes(r.id) ? written.indexOf(r.id) : written.length);
  const list = [...inUnit].sort((a, b) => place(a) - place(b)).filter((r) => (!tag || r.tag === tag) && (f === '' || fold(r.title + r.sub).includes(f)));
  const unitName = index.units.find((u) => u.code === unit)?.name;
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);
  return (
    <>
      {rows.length > 30 && (
        <div className="mt-4 max-w-md">
          <label htmlFor={id} className={labelCls}>在{KIND_INFO[kind].name}裡找</label>
          <input id={id} type="search" value={word} onChange={(e) => set('w', e.target.value)} autoComplete="off" className={fieldCls} />
        </div>
      )}
      {tags.length > 1 && (
        <div role="radiogroup" aria-label="分類" className={`mt-4 ${chipRowCls}`}>
          <ChoiceChip name="tag" checked={!tag} onChange={() => set('f', null)}>全部</ChoiceChip>
          {tags.map((t) => <ChoiceChip key={t} name="tag" checked={tag === t} onChange={() => set('f', t)}>{t.length === 1 ? `${t}義` : t}</ChoiceChip>)}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-4">
        <p role="status" className="text-meta text-muted tabular-nums">
          {list.length === 0 ? '沒有符合的內容，換一個分類或字詞。' : `${unitName ? `「${unitName}」的內容，` : ''}${list.length} ${KIND_INFO[kind].unit}`}
        </p>
        {(unit || tag || word) && (
          <button type="button" onClick={() => setParams({}, { replace: true })} className={btn('link', 'sm')}>看全部</button>
        )}
      </div>
      {kind === 'links' ? (
        <ul className="divide-y divide-line">{(list as ResourceLink[]).map((r) => <LinkItem key={r.id} r={r} />)}</ul>
      ) : (
        <Rows className="">
          {list.slice(0, shown).map((r) => (
            <Row key={r.id} to={`/zh/${kind}/${r.id}`} state={fromHere(pathname + search, KIND_INFO[kind].name, origin)} title={r.title} note={<span className="line-clamp-2">{r.sub}</span>} end={<Status kind={kind} row={r} />} />
          ))}
        </Rows>
      )}
      {kind !== 'links' && list.length > shown && (
        <button type="button" onClick={() => set('n', String(shown + PAGE))} className={btn('secondary', 'md', 'mt-4')}>
          再列 {Math.min(PAGE, list.length - shown)} {KIND_INFO[kind].unit}（共 {list.length}）
        </button>
      )}
    </>
  );
}

export default function ListPage({ kind }: { kind: LibraryKind }) {
  const info = KIND_INFO[kind];
  return (
    <article>
      <title>{pageTitle(info.name)}</title>
      <BackLink />
      <h1 className="text-title lg:text-title-lg">{info.name}</h1>
      <p className="max-w-3xl text-muted">{info.note}</p>
      {isCardKind(kind) && (
        <div className={`${buttonRowCls} mt-3`}>
          <Link to={`/zh/cards?k=${kind}`} className={btn('primary', 'md')}>用卡片練</Link>
        </div>
      )}
      {kind === 'writing' && <p className="mt-1 text-meta text-muted">{WRITING_NOTE}</p>}
      <Loader label={`${info.name}載入中…`} tall><Content kind={kind} /></Loader>
      <LibraryNote />
    </article>
  );
}

/** 一個單元在專區裡有什麼（/zh/unit/:unit）。 */
export function UnitLibraryPage({ unit }: { unit: string }) {
  return (
    <article>
      <BackLink />
      <Loader label="單元內容載入中…" tall><UnitContent unit={unit} /></Loader>
    </article>
  );
}
function UnitContent({ unit }: { unit: string }) {
  const origin = useOrigin();
  const index = use(loadLibraryIndex());
  const u = index.units.find((x) => x.code === unit);
  if (!u) return <UnitMissing />;
  return (
    <>
      <title>{pageTitle(u.name)}</title>
      <h1 className="text-title lg:text-title-lg">{u.name}</h1>
      <p className="max-w-3xl text-muted">這個單元會用到的文章、字詞與資源。</p>
      <div className="mt-6 space-y-8">
        <Rows><UnitRows unit={u.code} kinds={u.kinds} state={fromHere(`/zh/unit/${u.code}`, u.name, origin)} /></Rows>
        <Section title="配合著練">
          <Rows>
            <Row to={`/review/zh/${u.code}`} title="單元複習" note="重點、例題與分級小測" />
            <Row to={`/chinese/units/${u.code}`} title="歷屆試題" note="歷年考過這個單元的題目" />
            {foundationOpen() && <Row to={`${FOUNDATION_PATH}/zh`} title="國文的基礎能力" note="讀到一半卡住，先補這裡" />}
          </Rows>
        </Section>
      </div>
      <LibraryNote />
    </>
  );
}
function UnitMissing() {
  return (
    <section className="pb-6">
      <h1 className="text-title">找不到這個單元</h1>
      <Link to="/zh" className={btn('primary', 'md', 'mt-5')}>回國文專區</Link>
    </section>
  );
}
