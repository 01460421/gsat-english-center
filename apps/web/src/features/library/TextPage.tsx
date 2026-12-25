/** 一篇文章或一首詩（/zh/core/:id、/zh/extra/:id、/zh/poems/:id、/zh/modern/:id）：原文、整理、字詞、練習四個分頁。 */
import { use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { Section } from '../../components/ui/Card';
import { SubNav } from '../../components/ui/Tabs';
import { MediaScope, UnitText, RestMedia } from '../review/components';
import { TIERS } from '../../data/units';
import { mediaKey } from '../review/text';
import { Loader } from '../review/Loader';
import { loadQuiz, loadText, type CoreText, type ExtraText, type LibraryText, type ModernText, type Poem } from './data';
import { KIND_INFO, recordPath, type TextKind } from './kinds';
import { BackLink, CheckNote, Mistakes, NotFound, NotStored, QuoteText, Related, pageTitle } from './parts';
import { Practice } from './Practice';
import { Reader, type ReadLine } from './Reader';
import { spotsOf } from './spots';
import { clearRead, dayOf, markRead, useLibrary } from './store';

const P = ({ children }: { children: ReactNode }) => <p className="max-w-3xl leading-relaxed whitespace-pre-line">{children}</p>;

/** 「第 3 句」：點了跳回原文那一句。 */
function At({ id }: { id: string }) {
  return (
    <Link to={`?s=${id}`} className="inline-flex min-h-11 items-center text-meta text-primary underline lg:min-h-9">
      第 {Number(id.slice(1))} 句
    </Link>
  );
}
const Range = ({ from, to }: { from: string; to: string }) => (
  <span className="text-meta text-muted">
    <At id={from} />
    {from !== to && <> 到 <At id={to} /></>}
  </span>
);

/** 一段的字數（只算漢字，和 scripts/lib/chinese-library-data.mjs 的 paraChars 相同）。 */
function charsOf(lines: readonly ReadLine[]): number[] {
  const out: number[] = [];
  for (const l of lines) out[l.para - 1] = (out[l.para - 1] ?? 0) + (l.text.match(/\p{Script=Han}/gu)?.length ?? 0);
  return Array.from(out, (n) => n ?? 0);
}

/** 按了會換分頁的連結：打開之後焦點接到練習那一段。 */
const TO_QUIZ = { focusQuiz: true };
/**
 * 段落後面的「讀完第 2／5 段」，每個還沒讀的段落都有：按後面的就一起標到那裡。按下之後按鈕換成一行字，
 * 焦點放在那行字上（讀屏會念出來，Tab 從這裡接著走）。這一次的份讀完了，就給下一步的連結。
 * chars 只有一個數：不分段的詩、現代文。
 */
function ReadMark({ r, para, chars }: { r: LibraryText; para: number; chars: readonly number[] }) {
  const library = useLibrary();
  const read = library.read[r.id];
  const day = dayOf(library).read;
  const total = chars.length;
  const upTo = read?.para ?? 0;
  const [pressed, setPressed] = useState(false);
  const [stored, setStored] = useState(true);
  const said = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (pressed) said.current?.focus({ preventScroll: true });
  }, [pressed]);
  const mark = () => {
    setStored(markRead(r, para, chars));
    setPressed(true);
  };
  const toQuiz = <Link to="?tab=quiz&n=3" state={TO_QUIZ} className={btn('secondary', 'sm')}>做練習</Link>;
  const toHub = <Link to="/zh" className={btn('link', 'sm')}>回國文專區</Link>;
  if (para === total && read?.done)
    return (
      <div className="mt-3 rounded-control bg-surface-2 p-4 font-sans">
        <p ref={said} tabIndex={-1} className="font-semibold outline-none">
          全文讀完了。
        </p>
        <div className={`${buttonRowCls} mt-2`}>
          {r.n > 0 && toQuiz}
          {toHub}
          <button
            type="button"
            onClick={() => {
              setPressed(false);
              setStored(clearRead(r.id));
              const first = document.querySelector<HTMLElement>('[data-line="0"], main h1');
              first?.focus({ preventScroll: true });
              first?.scrollIntoView({ block: 'center' });
            }}
            className={btn('link', 'sm')}
          >
            從頭再讀
          </button>
        </div>
        <NotStored show={!stored} />
      </div>
    );
  // 今天的那一份讀到這裡為止。
  if (read && para === upTo && day?.id === r.id && para >= day.end)
    return (
      <div className="mt-3 rounded-control bg-surface-2 p-4 font-sans">
        <p ref={said} tabIndex={-1} className="font-semibold outline-none">
          第 {para}／{total} 段讀完了，這一次的份也讀完了。
        </p>
        <div className={`${buttonRowCls} mt-2`}>
          {r.n > 0 && toQuiz}
          {toHub}
          <Link to={`?p=${para + 1}`} className={btn('link', 'sm')}>接著讀第 {para + 1} 段</Link>
        </div>
        <NotStored show={!stored} />
      </div>
    );
  if (pressed && upTo >= para)
    return (
      <>
        <p ref={said} tabIndex={-1} className="mt-3 text-meta text-muted outline-none">
          第 {para}／{total} 段讀完了{stored ? '，已經記下來' : ''}。
        </p>
        <NotStored show={!stored} />
      </>
    );
  if (para <= upTo || read?.done) return null;
  const next = para === upTo + 1;
  return (
    <button type="button" onClick={mark} className={btn(next || para === total ? 'secondary' : 'link', 'sm', 'mt-3')}>
      {total === 1 ? '讀完了' : para === total ? '全文讀完了' : `${next ? '讀完' : '讀到'}第 ${para}／${total} 段`}
    </button>
  );
}

function ReadTab({ r, initial }: { r: CoreText | ExtraText | Poem; initial: string | null }) {
  const spots = useMemo(() => spotsOf(r), [r]);
  const lines: ReadLine[] = useMemo(() => (r.kind === 'poems' ? r.lines.map((l) => ({ ...l, para: 1, translation: l.paraphrase })) : r.sentences), [r]);
  const chars = useMemo(() => charsOf(lines), [lines]);
  return (
    <Reader
      lines={lines} verse={r.kind === 'poems'} initial={initial} spots={(id) => spots.get(id) ?? []}
      afterPara={(p) => <ReadMark r={r} para={p} chars={chars} />}
    />
  );
}

/** 新詩一行一行排；文章的段首不縮排，段落之間留白。 */
function ModernTab({ r }: { r: ModernText }) {
  const read = useLibrary().read[r.id];
  const marked = new Set(r.paragraphs.flatMap((p) => [...p.text.matchAll(/\[\[(FIG|TABLE):(\d+)\]\]/g)].map((m) => mediaKey(m[1] === 'FIG' ? 'fig' : 'table', Number(m[2]) - 1))));
  return (
    <div className="max-w-3xl">
      <MediaScope figures={r.figures} tables={r.tables}>
        {/* 新詩一節一塊，節與節之間空一行。 */}
        <div className={`${r.genre === '新詩' ? 'space-y-9' : 'space-y-4'} text-lg leading-loose`}>
          {r.paragraphs.map((p) => (
            <div key={p.id} id={p.id} className="scroll-mt-20">
              <UnitText text={p.text} className={r.genre === '新詩' ? 'space-y-0!' : ''} />
            </div>
          ))}
          <RestMedia except={marked} />
        </div>
      </MediaScope>
      {r.fiction_note && <p className="mt-4 text-meta text-muted">{r.fiction_note}</p>}
      <ReadMark r={r} para={1} chars={[0]} />
      {!read?.done && (
        <Link to="?tab=quiz" state={TO_QUIZ} className={btn('link', 'sm', 'mt-3 ml-4')}>
          直接做練習
        </Link>
      )}
    </div>
  );
}

const Technique = ({ list }: { list: Poem['technique'] }) => (
  <ul className="divide-y divide-line">
    {list.map((t, i) => (
      <li key={i} className="py-3">
        <p className="font-semibold">{t.name}</p>
        <QuoteText q={t} />
        <p>{t.effect}</p>
      </li>
    ))}
  </ul>
);

function Outline({ list }: { list: readonly { title?: string; from: string; to: string; gist: string }[] }) {
  return (
    <ol className="divide-y divide-line">
      {list.map((s, i) => (
        <li key={i} className="py-3">
          <p>
            <span className="mr-2 font-semibold">{s.title ?? `${i + 1}.`}</span>
            <Range from={s.from} to={s.to} />
          </p>
          <p>{s.gist}</p>
        </li>
      ))}
    </ol>
  );
}

function AuthorBlock({ r }: { r: CoreText | ExtraText | Poem }) {
  return (
    <Section title="作者與背景">
      <p className="text-meta text-muted">
        {r.author.name}（{r.author.dates}）・{r.book}
      </p>
      <div className="mt-1 space-y-3">
        <P>{r.author.background}</P>
        <P>{r.kind === 'core' ? r.context : r.background}</P>
      </div>
    </Section>
  );
}

function StructureTab({ r }: { r: LibraryText }) {
  if (r.kind === 'modern')
    return (
      <div className="space-y-8">
        <Section title="讀這篇時想一想" divided={false}>
          <ul className="max-w-3xl list-disc space-y-2 pl-5">
            {r.reading_guide.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </Section>
      </div>
    );
  return (
    <div className="space-y-8">
      {r.kind === 'core' && (
        <>
          <Section title="主旨" divided={false}><P>{r.theme}</P></Section>
          <Section title="段落結構"><Outline list={r.structure} /></Section>
        </>
      )}
      {r.kind === 'extra' && (
        <>
          <Section title="大意" divided={false}><P>{r.gist}</P></Section>
          <Section title="段落結構"><Outline list={r.outline} /></Section>
        </>
      )}
      {r.kind === 'poems' && (
        <>
          <Section title="怎麼讀這一首" divided={false}><P>{r.reading}</P></Section>
          <Section title="格律">
            <P>{r.category}・{r.form}</P>
            {r.rhyme && <P>{`韻腳：${r.rhyme.feet.join('、')}（${r.rhyme.group}）${r.rhyme.note ? `\n${r.rhyme.note}` : ''}`}</P>}
            {r.pattern_note && <P>{r.pattern_note}</P>}
          </Section>
        </>
      )}
      {r.kind !== 'extra' && r.technique.length > 0 && <Section title="寫作手法"><Technique list={r.technique} /></Section>}
      <Section title="容易讀錯的地方"><Mistakes list={r.mistakes} /></Section>
      <AuthorBlock r={r} />
      {r.kind === 'core' && (r.allusions.length > 0 || r.allusions_note) && (
        <Section title="典故">
          <ul className="divide-y divide-line">
            {r.allusions.map((a, i) => (
              <li key={i} className="py-3">
                <QuoteText q={{ quote: a.phrase, go: a.go }} />
                <p>{a.origin}</p>
                <p className="text-muted">{a.effect}</p>
              </li>
            ))}
          </ul>
          {r.allusions_note && <P>{r.allusions_note}</P>}
        </Section>
      )}
      {(r.kind === 'core' ? r.linked_texts.length : r.kind === 'poems' ? r.compare.length : 0) > 0 && (
        <Section title="對照著讀">
          <ul className="divide-y divide-line">
            {(r.kind === 'core' ? r.linked_texts : r.kind === 'poems' ? r.compare.map((c) => ({ title: `${c.title}（${c.author}）`, record: null, point: c.point })) : []).map((t) => (
              <li key={t.title} className="py-3">
                <p className="font-semibold">
                  {t.record ? <Link to={recordPath(t.record)} className="inline-flex min-h-11 items-center text-primary underline lg:min-h-9">{t.title}</Link> : t.title}
                </p>
                <p>{t.point}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function WordsTab({ r }: { r: CoreText | ExtraText | ModernText }) {
  if (r.kind === 'modern')
    return (
      <dl className="divide-y divide-line">
        {r.vocab.map((v) => (
          <div key={v.term} className="py-3">
            <dt className="font-semibold">{v.term}</dt>
            <dd>{v.meaning}</dd>
          </div>
        ))}
      </dl>
    );
  if (r.kind === 'extra')
    return (
      <ul className="divide-y divide-line">
        {r.key_words.map((k, i) => (
          <li key={i} className="py-3">
            <p>
              <span className="mr-2 text-card font-bold">{k.word}</span>
              {k.meaning}
              {k.go && !k.go.includes('-') && <span className="ml-2"><At id={k.go} /></span>}
            </p>
            {k.elsewhere && <div className="text-meta">別處也這樣用：<QuoteText q={k.elsewhere} /></div>}
          </li>
        ))}
      </ul>
    );
  return (
    <div className="space-y-8">
      <Section title="一字多義" divided={false}>
        <ul className="divide-y divide-line">
          {r.words.map((w, i) => (
            <li key={i} className="py-3">
              <p>
                <span className="mr-2 text-card font-bold">{w.word}</span>
                這篇裡：{w.here}
              </p>
              <ol className="mt-1 list-decimal space-y-1.5 pl-6">
                {w.senses.map((s, k) => (
                  <li key={k}>
                    {s.meaning}
                    <span className="ml-2 text-meta text-muted">{[s.pos, s.reading].filter(Boolean).join('　')}</span>
                    {s.examples.map((e, n) => <div key={n} className="text-meta"><QuoteText q={e} /></div>)}
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="虛詞">
        <ul className="divide-y divide-line">
          {r.function_words.map((f) => (
            <li key={f.word} className="py-3">
              <p className="text-card font-bold">{f.word}</p>
              <ul className="space-y-1.5">
                {f.uses.map((u, i) => (
                  <li key={i}>
                    {u.use}
                    <div className="text-meta"><QuoteText q={u} /></div>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

type Tab = 'text' | 'structure' | 'words' | 'quiz';

function Content({ promise, kind }: { promise: Promise<LibraryText | null>; kind: TextKind }) {
  const r = use(promise);
  const [params] = useSearchParams();
  const { key, state } = useLocation();
  const s = params.get('s');
  const asked = params.get('tab');
  const tab: Tab = s === null && (asked === 'structure' || asked === 'words' || asked === 'quiz') ? asked : 'text';
  const para = params.get('p');
  const quiz = useMemo(() => (r && tab === 'quiz' && r.n > 0 ? loadQuiz(r.id) : null), [r, tab]);
  useEffect(() => {
    if (tab !== 'text') return;
    if (kind === 'modern' && s === null && para !== null) window.scrollTo(0, 0);
    const target = kind === 'modern' ? s : para && /^\d+$/.test(para) ? `para-${para}` : null;
    if (target) document.getElementById(target)?.scrollIntoView({ block: 'start' });
    // key：同一段的連結再按一次也要捲過去。
  }, [tab, s, para, kind, key]);
  if (!r) return <NotFound what="這一篇" kind={kind} />;
  const n = Number(params.get('n'));
  const by = r.kind === 'modern' ? `${r.genre}・${r.topic}` : `${r.author.name}・${r.era}・${r.kind === 'poems' ? r.form : r.genre}`;
  const tabs: [Tab, string][] = [['text', r.kind === 'modern' ? '文章' : '原文'], ['structure', r.kind === 'modern' ? '讀法' : r.kind === 'poems' ? '賞析' : '結構'], ...(r.kind === 'poems' || (r.kind === 'modern' && r.vocab.length === 0) ? [] : [['words', '字詞'] as [Tab, string]]), ['quiz', `練習 ${r.n} 題`]];
  return (
    <>
      <title>{pageTitle(r.title)}</title>
      <header>
        <h1 className="text-title lg:text-title-lg">{r.title}</h1>
        <p className="text-muted">{by}</p>
      </header>
      <SubNav label={`${r.title}的內容`} className="my-4" items={tabs.map(([t, label]) => ({ to: t === 'text' ? '?' : `?tab=${t}`, label, current: tab === t, replace: true }))} />
      {tab === 'text' && (r.kind === 'modern' ? <ModernTab r={r} /> : <ReadTab key={s ?? ''} r={r} initial={s} />)}
      {tab === 'structure' && <StructureTab r={r} />}
      {tab === 'words' && r.kind !== 'poems' && <WordsTab r={r} />}
      {quiz && (
        <Loader label="題目載入中…">
          <Practice id={r.id} title={r.title} load={quiz} few={Number.isInteger(n) && n > 0 && n <= 10 ? n : null} start={TIERS.find((t) => t === params.get('tier')) ?? 'all'} focus={(state as { focusQuiz?: boolean } | null)?.focusQuiz === true} />
        </Loader>
      )}
      {tab !== 'quiz' && <Related record={r} />}
      <CheckNote record={r} questions={r.n} />
    </>
  );
}

export default function TextPage({ kind, id }: { kind: TextKind; id: string }) {
  return (
    <article>
      <BackLink kind={kind} />
      <Loader label={`${KIND_INFO[kind].name}載入中…`} tall>
        <TextContent kind={kind} id={id} />
      </Loader>
    </article>
  );
}
const TextContent = ({ kind, id }: { kind: TextKind; id: string }) => <Content promise={loadText(kind, id)} kind={kind} />;
