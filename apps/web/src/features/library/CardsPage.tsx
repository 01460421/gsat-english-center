/**
 * 字詞卡（/zh/cards 是新的；?k=due 是到期的，「今天的複習」連到這裡；?k=idioms 指定類別，到期的先看，再加新的）。
 * 先自己想，翻面，再按記得或忘了。
 * 忘了的這一輪最後再看一次（只是再看一次，不改日期）。每按一次就存；去看別頁再回來，這一輪從同一張接著看，重新整理就從剩下的重新組一輪。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { calloutCls } from '../../components/ui/Card';
import { SubNav } from '../../components/ui/Tabs';
import { forgetFailedLoads } from '../../data/client';
import { fromHere } from '../../lib/origin';
import { newSession, resumable } from '../review/Quiz';
import type { Picked } from '../review/pick';
import { loadSession, saveSession, today, useRecords, type SessionState } from '../review/store';
import { subscribeOwner } from '../study/owner';
import { quickFace } from './CardFaces';
import { loadCards, loadList, type LibraryCard } from './data';
import { CARD_KINDS, KIND_INFO, isCardKind, kindOfId, recordPath, type CardKind } from './kinds';
import { BackLink, LibraryNote, NotStored, pageTitle } from './parts';
import { LibraryQuiz, PracticeHeading } from './Practice';
import { recordOfRef, toPicked } from './quiz';
import { DUE_MAX, NEW_PER_DAY, dueCards, freshToday, libraryState, markCard, markCardsDone, newCards, stopCards } from './store';
import { TODAY_PATH } from '../tutor/paths';

/** null 是各類的新卡；'due' 是各類到期的。 */
type Pile = CardKind | 'due' | null;
const DUE_PATH = '/zh/cards?k=due';

export interface Deck {
  due: LibraryCard[];
  fresh: LibraryCard[];
  /** 這一類（或全部）還沒學過的一共幾張，含這一輪的新卡。 */
  left: number;
}
/** 新卡從四類輪流拿，成語佔一半；哪一類學完了就由其他類補上。 */
const MIX: readonly CardKind[] = ['idioms', 'forms', 'idioms', 'words', 'idioms', 'forms', 'idioms', 'lore', 'idioms', 'forms'];
type Pick = { id: string; kind: CardKind };
export function mixNew(open: Readonly<Record<CardKind, readonly string[]>>, count: number, start: number): Pick[] {
  const rest = Object.fromEntries(CARD_KINDS.map((k) => [k, [...open[k]]])) as Record<CardKind, string[]>;
  const out: Pick[] = [];
  for (let i = start; out.length < count; i += 1) {
    const turn = MIX[i % MIX.length]!;
    const kind = rest[turn].length > 0 ? turn : CARD_KINDS.find((k) => rest[k].length > 0);
    if (!kind) break;
    out.push({ id: rest[kind].shift()!, kind });
  }
  return out;
}
/** 清單都載到了還是找不到的，是網站已經拿掉的卡片。 */
async function loadDue(due: readonly Pick[]): Promise<LibraryCard[]> {
  const cards = await loadCards(due);
  const gone = due.filter((d) => !cards.some((c) => c.id === d.id)).map((d) => d.id);
  if (gone.length > 0) stopCards(gone);
  return cards;
}
/**
 * 組一輪。指定類別：那一類到期的，加上那一類今天還沒給完的新卡（每一類各算各的）。
 * 到期的（'due'）：各類到期的，沒有新的。沒指定：只有輪流拿的新卡，到期的多就少給（store.ts 的 newCards）。
 * extra：學生自己多要的新卡。
 */
export async function buildDeck(kind: Pile, extra: number): Promise<Deck> {
  const s = libraryState();
  const due = kind === null ? [] : dueCards(s).filter((c) => kind === 'due' || c.kind === kind).slice(0, DUE_MAX);
  if (kind === 'due') return { due: await loadDue(due), fresh: [], left: 0 };
  const lists = await Promise.all(CARD_KINDS.map(async (k) => [k, kind === null || kind === k ? (await loadList(k)).filter((r) => !s.cards[r.id]).map((r) => r.id) : []] as const));
  const open = Object.fromEntries(lists) as Record<CardKind, string[]>;
  const left = CARD_KINDS.reduce((n, k) => n + open[k].length, 0);
  const room = Math.max(extra, kind === null ? newCards(s, left) : NEW_PER_DAY - freshToday(s, kind));
  const fresh = room <= 0 ? [] : kind === null ? mixNew(open, room, freshToday(s, null)) : open[kind].slice(0, room).map((id) => ({ id, kind }));
  const [a, b] = await Promise.all([loadDue(due), loadCards(fresh)]);
  return { due: a, fresh: b, left };
}

/** 還可以怎麼繼續：先把剩下到期的看完，再自己多學幾張；都沒有就照實說學完了。 */
function More({ kind, left, onMore }: { kind: Pile; left: number; onMore: (extra: number) => void }) {
  const due = dueCards(libraryState()).filter((c) => kind === null || kind === 'due' || c.kind === kind).length;
  const more = Math.min(NEW_PER_DAY, left);
  const { name, unit } = kind && kind !== 'due' ? KIND_INFO[kind] : { name: '字詞卡', unit: '張' };
  return (
    <>
      {due > 0 && (kind === null ? (
        <Link to={DUE_PATH} className={btn('secondary', 'md')}>
          複習到期的 {Math.min(DUE_MAX, due)} 張
        </Link>
      ) : (
        <button type="button" onClick={() => onMore(0)} className={btn('secondary', 'md')}>
          接著複習到期的 {Math.min(DUE_MAX, due)} 張
        </button>
      ))}
      {kind === 'due' ? (
        <Link to={TODAY_PATH} className={btn('secondary', 'md')}>回今天的複習</Link>
      ) : more > 0 ? (
        <button type="button" onClick={() => onMore(more)} className={btn('secondary', 'md')}>
          再學 {more} {unit}新的{kind ? name : ''}
        </button>
      ) : <p className="self-center">{name}全部學過了，到期的時候會再出現。</p>}
    </>
  );
}
/** 這一輪沒有卡片：說明為什麼。 */
function emptyText(kind: Pile, left: number): string {
  if (kind === 'due') return '今天沒有到期的卡片。';
  const n = freshToday(libraryState(), kind);
  const learned = left > 0 && n > 0 ? `今天學了 ${n} 張新的` : '';
  if (kind === null) return learned ? `${learned}。` : left > 0 ? '到期的比較多，先複習，再學新的。' : '新的都學過了。';
  return `「${KIND_INFO[kind].name}」今天沒有到期的卡片${learned && `，${learned.slice(2)}`}。`;
}

/** 看到一半的一輪（點了「看完整說明」或別頁）：只留在記憶體，隔天、換人就不要了。 */
interface Paused {
  day: string;
  deck: Deck;
  queue: LibraryCard[];
  at: number;
  turned: boolean;
  forgot: number;
  turns: Map<string, number>;
}
const paused = new Map<Pile, Paused>();
subscribeOwner(() => paused.clear());
const pausedRound = (kind: Pile): Paused | null => {
  const p = paused.get(kind);
  return p && p.day === today() ? p : null;
};

function Session({ deck, kind, resume, onMore }: { deck: Deck; kind: Pile; resume: Paused | null; onMore: (extra: number) => void }) {
  const records = useRecords();
  const first = useMemo(() => [...deck.due, ...deck.fresh], [deck]);
  const [queue, setQueue] = useState(resume?.queue ?? first);
  const [at, setAt] = useState(resume?.at ?? 0);
  const [turned, setTurned] = useState(resume?.turned ?? false);
  const [forgot, setForgot] = useState(resume?.forgot ?? 0);
  const [stored, setStored] = useState(true);
  const [quiz, setQuiz] = useState<{ picked: Picked[]; state: SessionState } | null>(null);
  const face = useRef<HTMLDivElement>(null);
  const answer = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const isNew = useMemo(() => new Set(deck.fresh.map((c) => c.id)), [deck]);
  /** 進來時是第幾次看：決定這次考哪一題，翻面時不會換。 */
  const [turns] = useState(() => resume?.turns ?? new Map(first.map((c) => [c.id, (libraryState().cards[c.id]?.stage ?? -1) + 1])));
  const card = queue[at];
  const again = at >= first.length;
  const done = first.length > 0 && !card;
  const fresh = deck.fresh.length > 0;
  useEffect(() => {
    if (card) paused.set(kind, { day: today(), deck, queue, at, turned, forgot, turns });
    else paused.delete(kind);
  }, [kind, deck, queue, at, turned, forgot, turns, card]);
  useEffect(() => {
    if (done && fresh) markCardsDone();
  }, [done, fresh]);
  useEffect(() => {
    if (!turned) return;
    answer.current?.focus({ preventScroll: true });
    // 小手機：題目捲到上面，答案整段看得到；放不下時從答案的開頭看起。按鈕固定在下面，不用再捲。
    if (answer.current && answer.current.getBoundingClientRect().bottom > window.innerHeight - 150) {
      face.current?.scrollIntoView({ block: 'start' });
      answer.current.scrollIntoView({ block: 'nearest' });
    }
  }, [turned]);
  useEffect(() => {
    if (at === 0) return;
    const next = face.current ?? title.current;
    next?.focus({ preventScroll: true });
    next?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  if (quiz)
    return (
      <div>
        <PracticeHeading>這一輪的題目</PracticeHeading>
        <LibraryQuiz id={null} picked={quiz.picked} initial={quiz.state} onAgain={() => setQuiz(null)} />
      </div>
    );
  if (first.length === 0)
    return (
      <div className={`${calloutCls} space-y-3`}>
        <p className="font-semibold">{emptyText(kind, deck.left)}</p>
        <div className={buttonRowCls}><More kind={kind} left={deck.left} onMore={onMore} /></div>
      </div>
    );
  if (!card) {
    const picked = first.flatMap((c) => toPicked(c.id, c.questions)).slice(0, 10);
    return (
      <div className={`${calloutCls} space-y-3`}>
        <h2 ref={title} tabIndex={-1} className="scroll-mt-20 text-section font-bold outline-none">
          這一輪看完了：{first.length} 張，忘了 {forgot} 張
        </h2>
        <p>新的卡和忘了的明天再看；複習時記得的，隔更久才會再出現。</p>
        <NotStored show={!stored} />
        <div className={buttonRowCls}>
          <button type="button" onClick={() => setQuiz({ picked, state: newSession(picked, 'each', '這一輪的題目', '字詞卡') })} className={btn('primary', 'md')}>
            用 {picked.length} 題確認真的會了
          </button>
          <More kind={kind} left={deck.left - deck.fresh.length} onMore={onMore} />
          <Link to="/zh" className={btn('link', 'md')}>
            回國文專區
          </Link>
        </div>
      </div>
    );
  }
  const q = quickFace(card, turns.get(card.id) ?? 0);
  const mark = (ok: boolean) => {
    if (!again) {
      setStored(markCard(card.id, card.kind, ok, records));
      if (!ok) {
        setForgot(forgot + 1);
        setQueue([...queue, card]);
      }
    }
    setTurned(false);
    setAt(at + 1);
  };
  return (
    <div>
      <NotStored show={!stored} />
      <p role="status" className="text-meta text-muted tabular-nums">
        第 {at + 1}／{queue.length} 張・{KIND_INFO[card.kind].name}・{again ? '剛才忘了，再看一次' : isNew.has(card.id) ? '新的' : '複習'}
      </p>
      <div ref={face} tabIndex={-1} role="group" aria-label={`第 ${at + 1} 張卡片`} className="mt-3 min-h-28 scroll-mt-18 outline-none">
        <p className="text-muted">{q.ask}</p>
        <div className="mt-3 break-words">{q.front}</div>
      </div>
      {turned && (
        <div ref={answer} tabIndex={-1} role="group" aria-label="答案" className={`${calloutCls} mt-6 scroll-mt-18 scroll-mb-40 space-y-2 break-words outline-none`}>
          {q.back}
          <Link to={recordPath(card.id)} state={fromHere(`/zh/cards${kind === null ? '' : `?k=${kind}`}`, '字詞卡')} className={btn('link', 'sm')}>
            看完整說明<span className="sr-only">：{card.title}</span>
          </Link>
        </div>
      )}
      {/* 手機：按鈕固定在底部導覽列上面，每一張都在同一個位置，不用捲下去找。 */}
      <div className="sticky bottom-(--bottom-nav-h) z-10 -mx-4 mt-4 border-t border-line bg-bg px-4 py-3 lg:static lg:mx-0 lg:border-t-0 lg:px-0">
        {!turned ? (
          <button type="button" onClick={() => setTurned(true)} className={btn('primary', 'lg', 'w-full sm:w-auto')}>
            想好了，看答案
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:flex">
            <button type="button" onClick={() => mark(false)} className={btn('secondary', 'lg')}>
              忘了
            </button>
            <button type="button" onClick={() => mark(true)} className={btn('primary', 'lg')}>
              記得
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Round({ kind }: { kind: Pile }) {
  /** 每一輪重新組卡；extra 是額外要的新卡。 */
  const [round, setRound] = useState({ n: 0, extra: 0 });
  const [resume] = useState(() => pausedRound(kind));
  const [result, setResult] = useState<{ n: number; deck: Deck | null } | null>(() => resume && { n: 0, deck: resume.deck });
  useEffect(() => {
    if (resume && round.n === 0) return;
    let live = true;
    buildDeck(kind, round.extra).then(
      (deck) => live && setResult({ n: round.n, deck }),
      () => live && setResult({ n: round.n, deck: null }),
    );
    return () => {
      live = false;
    };
  }, [kind, round, resume]);
  if (result?.n !== round.n) return <p role="status" className="py-10 text-center text-muted">卡片載入中…</p>;
  if (!result.deck)
    return (
      <div role="alert" className={`${calloutCls} space-y-3`}>
        <p>卡片暫時讀不到，請確認網路後再試一次。你的紀錄還在。</p>
        <button
          type="button"
          onClick={() => {
            forgetFailedLoads();
            setRound({ ...round, n: round.n + 1 });
          }}
          className={btn('secondary', 'md')}
        >
          再試一次
        </button>
      </div>
    );
  return <Session key={round.n} deck={result.deck} kind={kind} resume={round.n === 0 ? resume : null} onMore={(extra) => setRound({ n: round.n + 1, extra })} />;
}

const CHECK_KEY = 'zhlib/cards';
/** 「用 N 題確認」做到一半就離開（手機常常自己重新整理）：今天的可以接著做。 */
function halfCheck(): SessionState | null {
  const s = loadSession(CHECK_KEY);
  return s && !s.finished && s.checked.length + Object.keys(s.answers).length > 0 && today(s.at) === today() ? s : null;
}
/** 題目在卡片的包裡：照題目代號把那幾張卡載回來。改過、拿掉的就接不起來。 */
async function loadCheck(state: SessionState): Promise<Picked[]> {
  const ids = [...new Set(state.refs.map(recordOfRef))];
  const cards = await loadCards(ids.flatMap((id) => {
    const kind = kindOfId(id);
    return isCardKind(kind) ? [{ id, kind }] : [];
  }));
  const all = cards.flatMap((c) => toPicked(c.id, c.questions));
  return state.refs.flatMap((r) => all.find((p) => p.ref === r) ?? []);
}
function HalfCheck({ state, onStart, onGone }: { state: SessionState; onStart: (picked: Picked[]) => void; onGone: () => void }) {
  const [failed, setFailed] = useState(false);
  const start = () => {
    setFailed(false);
    loadCheck(state).then((picked) => (resumable(state, picked) ? onStart(picked) : onGone()), () => setFailed(true));
  };
  return (
    <div className={`${calloutCls} mb-6`}>
      <p className="font-semibold">確認題做到一半，對過 {state.checked.length}／{state.refs.length} 題</p>
      <button type="button" onClick={start} className={btn('secondary', 'md', 'mt-2')}>接著做<span className="sr-only">：確認題</span></button>
      {failed && <p role="alert" className="mt-2 text-meta">題目暫時讀不到，請確認網路後再按一次。</p>}
    </div>
  );
}

export default function CardsPage() {
  const [half, setHalf] = useState(halfCheck);
  const [check, setCheck] = useState<{ state: SessionState; picked: Picked[] } | null>(null);
  const forget = () => {
    saveSession(CHECK_KEY, null);
    setHalf(null);
    setCheck(null);
  };
  const [params] = useSearchParams();
  const k = params.get('k');
  const kind: Pile = k === 'due' || isCardKind(k) ? k : null;
  const items = [
    { to: '/zh/cards', label: '新的', current: kind === null, replace: true },
    { to: DUE_PATH, label: '到期的', current: kind === 'due', replace: true },
    ...CARD_KINDS.map((c) => ({ to: `/zh/cards?k=${c}`, label: KIND_INFO[c].name, current: kind === c, replace: true })),
  ];
  return (
    <article>
      <title>{pageTitle('字詞卡')}</title>
      <BackLink />
      <h1 className="text-title lg:text-title-lg">字詞卡</h1>
      <p className="max-w-3xl text-meta text-muted">第一次看的明天再出現，之後記得就隔 3、7、14 天。紀錄只存在這台裝置。</p>
      <SubNav label="卡片類別" className="my-4" items={items} />
      {check ? (
        <div>
          <PracticeHeading>確認題</PracticeHeading>
          <LibraryQuiz id={null} picked={check.picked} initial={check.state} onAgain={forget} />
        </div>
      ) : (
        <>
          {half && <HalfCheck state={half} onStart={(picked) => setCheck({ state: half, picked })} onGone={forget} />}
          <Round key={kind ?? 'all'} kind={kind} />
        </>
      )}
      <LibraryNote />
    </article>
  );
}
