/**
 * 單元題庫的練習（/review/:subject/:unit/practice；docs/design/unit-review.md §5）：選難度與題數 → 作答 → 結果。
 *   ?tier=basic&test=1  分級小測：直接開始 4 題（題目不夠時照實際題數）、只出能自動批改的題、全部做完再對
 *   ?mistakes=1         重做這個單元答錯的題；加 &item=題目代號 只重做那一題
 *   ?write=1            寫一寫：只出要自己寫的題，寫完對照，不批改
 *   ?go=1               自己選的練習，作答中
 * 其他網址先出現設定。現在做的是哪一份只看網址，作答存在 store.ts：重新整理、按上一頁都回到同一份，做完的也看得到上次的結果。
 */
import { ChevronLeft } from 'lucide-react';
import { use, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { calloutCls } from '../../components/ui/Card';
import { ChoiceChip } from '../../components/ui/Tabs';
import { APP_NAME } from '../../modules';
import { BANK_NOTE, InlineText, solveNote } from './components';
import { TEST_SIZE, TIERS, testSize, findUnit, loadUnitBank, loadUnitIndex, loadUnitMore, loadUnitReview, refOf, type Tier, type UnitBank, type UnitEntry, type UnitSubject } from '../../data/units';
import { TIER_LABELS } from '@gsat/shared';
import { withBack } from '../foundation/back';
import { foundationOpen } from '../study/open';
import { StudyNotice } from '../study/StudyNotice';
import { practicePath, unitPath } from '../tutor/paths';
import { Loader } from './Loader';
import { allItems, byRefs, inBankOrder, pickItems, type Picked } from './pick';
import { Quiz, gradeOf, newSession, resumable, type Score } from './Quiz';
import { UnitNotFound } from './ReviewUnitPage';
import { MISTAKES_RULE } from './rules';
import { dayLabel, loadSession, missReady, notesOf, saveSession, saveTest, unitMisses, useRecords, type Miss, type SessionState } from './store';

const COUNTS = [4, 8, 12] as const;
/** 重做錯題一次最多幾題。 */
const MISTAKES_MAX = 12;
type TierChoice = Tier | 'mix';
const tierName = (t: TierChoice) => (t === 'mix' ? '混合難度' : TIER_LABELS[t]);
/** 自由練習的標題：「進階練習」本身就有練習兩個字，不再加一次。 */
const freeLabel = (t: TierChoice) => (t === 'mix' ? '混合難度練習' : TIER_LABELS[t]);

interface Run {
  key: string;
  kind: 'free' | 'test' | 'mistakes' | 'write';
  tier: TierChoice;
  picked: Picked[];
  state: SessionState;
}
/** 換頁時帶的一次性指示：focus 把焦點放到新的標題；fresh 不看上次做完的結果，直接出新的一份。 */
interface Arrival {
  focus?: boolean;
  fresh?: boolean;
}
const search = (kind: Run['kind'], tier: TierChoice) => (kind === 'test' ? `tier=${tier}&test=1` : kind === 'mistakes' ? 'mistakes=1' : kind === 'write' ? 'write=1' : 'go=1');
const isOwn = (p: Picked) => p.item.type === 'constructed';
const answeredCount = (s: SessionState) => Object.keys(s.answers).length + s.checked.length;

function Setup({ bank, onStart, misses, onMistakes, resume }: { bank: UnitBank; onStart: (tier: TierChoice, count: number, mode: SessionState['mode']) => void; misses: number; onMistakes: () => void; resume: { left: number; total: number; go: () => void } | null }) {
  const total = (t: TierChoice) => (t === 'mix' ? allItems(bank).length : bank.counts[t]);
  const [tier, setTier] = useState<TierChoice>(() => (bank.counts.basic > 0 ? 'basic' : 'mix'));
  const [count, setCount] = useState(8);
  const [mode, setMode] = useState<SessionState['mode']>('each');
  const max = total(tier);
  const counts = [...COUNTS.filter((n) => n < max), max];
  const chosen = counts.includes(count) ? count : (counts.findLast((n) => n <= count) ?? max);
  // 開始新的會蓋掉上次沒做完的：先說清楚，再按一次才開始。
  const [asking, setAsking] = useState(false);
  const ask = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (asking) ask.current?.focus();
  }, [asking]);
  const begin = () => onStart(tier, chosen, mode);
  return (
    <div className="max-w-xl lg:max-w-none space-y-6">
      {resume && (
        <div className={`${calloutCls} flex flex-wrap items-center justify-between gap-3`}>
          <p>
            上次的練習還有 {resume.left}／{resume.total} 題沒做完
          </p>
          <button type="button" onClick={resume.go} className={btn('secondary', 'md')}>
            接著做
          </button>
        </div>
      )}
      <fieldset>
        <legend className="mb-2 font-semibold">難度</legend>
        <div className="flex flex-wrap gap-2">
          {([...TIERS, 'mix'] as const).filter((t) => total(t) > 0).map((t) => (
            <ChoiceChip key={t} type="radio" name="tier" checked={tier === t} onChange={() => setTier(t)}>
              {tierName(t)}（{total(t)} 題）
            </ChoiceChip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-semibold">題數</legend>
        <div className="flex flex-wrap gap-2">
          {counts.map((n) => (
            <ChoiceChip key={n} type="radio" name="count" checked={chosen === n} onChange={() => setCount(n)}>
              {n === max ? `全部 ${n} 題` : `${n} 題`}
            </ChoiceChip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-semibold">什麼時候看答案</legend>
        <div className="flex flex-wrap gap-2">
          <ChoiceChip type="radio" name="mode" checked={mode === 'each'} onChange={() => setMode('each')}>
            做一題看一題
          </ChoiceChip>
          <ChoiceChip type="radio" name="mode" checked={mode === 'all'} onChange={() => setMode('all')}>
            全部做完再看
          </ChoiceChip>
        </div>
      </fieldset>
      {asking && resume && (
        <div className={`${calloutCls} space-y-3`}>
          <p ref={ask} tabIndex={-1} className="outline-none">
            上次的練習還有 {resume.left} 題沒做完。開始新的練習，上次的作答就會刪掉。
          </p>
          <div className={buttonRowCls}>
            <button type="button" onClick={resume.go} className={btn('primary', 'md')}>
              接著做上次的
            </button>
            <button type="button" onClick={begin} className={btn('ghost', 'md')}>
              刪掉，開始新的
            </button>
          </div>
        </div>
      )}
      <div className={buttonRowCls}>
        {!(asking && resume) && (
          <button type="button" onClick={() => (resume ? setAsking(true) : begin())} className={btn('primary', 'lg')}>
            開始練習
          </button>
        )}
        {misses > 0 && (
          <button type="button" onClick={onMistakes} className={btn('ghost', 'lg')}>
            重做答錯的 {misses} 題
          </button>
        )}
      </div>
      <p className="text-meta text-muted">
        沒做過的題先出。{BANK_NOTE}
        {solveNote(bank.solved)}
      </p>
    </div>
  );
}

/** 錯題裡最常出現的技能，對到複習內容的技能名稱。 */
function MissedSkills({ unitRef, state, picked, review }: { unitRef: string; state: SessionState; picked: readonly Picked[]; review: boolean }) {
  const names = review ? new Map(use(loadUnitReview(unitRef)).skills.map((s) => [s.id, s.name])) : new Map<string, string>();
  const missed = new Set(
    picked
      .filter((p) => !['right', 'self'].includes(gradeOf(state, p).outcome))
      .flatMap((p) => p.item.skills)
      .flatMap((s) => names.get(s) ?? []),
  );
  if (missed.size === 0) return null;
  return (
    <div>
      <p className="font-semibold">這次答錯的地方</p>
      <ul className="mt-1 space-y-1">
        {[...missed].map((name) => (
          <li key={name} className="flex gap-2">
            <span aria-hidden="true">•</span>
            <span className="min-w-0">
              <InlineText text={name} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FoundationLinks({ subject, code }: { subject: string; code: string }) {
  const { foundation } = use(loadUnitMore(subject, code));
  const { pathname, search } = useLocation();
  if (!foundationOpen() || foundation.length === 0) return null;
  return (
    <p>
      基礎題錯兩題以上，可以先補：
      {foundation.slice(0, 2).map((f) => (
        <Link key={f.to} to={withBack(f.to, pathname + search)} className={btn('link', 'sm', 'mr-3')}>
          {f.name}
        </Link>
      ))}
    </p>
  );
}

function Next({ run, score, base, unit, subject, unitRef, onStart }: { run: Run; score: Score; base: string; unit: UnitEntry; subject: string; unitRef: string; onStart: (kind: Run['kind'], tier: TierChoice, count: number, mode: SessionState['mode']) => void }) {
  const failed = run.kind === 'test' && score.right < score.total * 0.75;
  /** 上一級裡第一個有題目的。 */
  const up: Tier | null = run.tier === 'mix' ? null : (TIERS.slice(TIERS.indexOf(run.tier) + 1).find((t) => testSize(unit, t) > 0) ?? null);
  // 從「重做」一題進來的，接下來是整批錯題。
  const again = () => onStart(run.kind, run.tier, run.picked.length, run.state.mode);
  const misses = unitMisses(useRecords(), unitRef);
  const ready = misses.filter((m) => missReady(m)).length;
  return (
    <div className="space-y-3">
      <MissedSkills unitRef={unitRef} state={run.state} picked={run.picked} review={unit.state !== 'none'} />
      {run.tier === 'basic' && run.kind === 'test' && score.total - score.right >= 2 && <FoundationLinks subject={subject} code={unit.code} />}
      {run.kind === 'mistakes' && (
        <p>{misses.length === 0 ? '這個單元的錯題都清掉了。' : `還有 ${misses.length} 題留在錯題裡。${MISTAKES_RULE}`}</p>
      )}
      <div className={buttonRowCls}>
        {((run.kind !== 'mistakes' && run.kind !== 'write') || (run.kind === 'mistakes' && ready > 0)) && (
          <button type="button" onClick={again} className={btn(failed || !up ? 'primary' : 'secondary', 'md')}>
            {run.kind === 'mistakes' ? `再做還沒答對的 ${Math.min(ready, MISTAKES_MAX)} 題` : `再做一組${tierName(run.tier)}`}
          </button>
        )}
        {run.kind === 'test' && up && (
          <button type="button" onClick={() => onStart('test', up, TEST_SIZE, 'all')} className={btn(failed ? 'ghost' : 'primary', 'md')}>
            {failed ? `還是想試${TIER_LABELS[up]}` : `做${TIER_LABELS[up]}小測`}
          </button>
        )}
        <Link to={base} className={btn('ghost', 'md')}>
          回到重點
        </Link>
      </div>
    </div>
  );
}

/** 錯題都重做對過了，還沒到再考一次的日子。 */
function Waiting({ misses, onAnyway }: { misses: readonly Miss[]; onAnyway: () => void }) {
  const next = misses.flatMap((m) => m.due ?? []).sort()[0];
  return (
    <div className={`${calloutCls} mb-6 max-w-xl lg:max-w-none space-y-3`}>
      <p>
        答錯過的 {misses.length} 題，最近一次都答對了。{next && `下一次再考是 ${dayLabel(next)}。`}
        {MISTAKES_RULE}
      </p>
      <button type="button" onClick={onAnyway} className={btn('secondary', 'md')}>
        現在就再做一次
      </button>
    </div>
  );
}

function Practice({ subject, unit }: { subject: UnitSubject; unit: UnitEntry }) {
  const unitRef = refOf(subject.code, unit);
  const base = unitPath(subject.code, unit.code);
  const bank = use(loadUnitBank(unitRef));
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [arrival] = useState<Arrival>(() => (location.state as Arrival | null) ?? {});
  const known = new Set(allItems(bank).map((p) => p.ref));
  const misses = unitMisses(useRecords(), unitRef).filter((m) => known.has(m.ref)).sort((a, b) => ((a.due ?? '') < (b.due ?? '') ? -1 : 1));
  const wantedTier = TIERS.find((t) => t === params.get('tier'));
  /** 只重做這一題（單元頁「你在這個單元錯的題」）；題庫換過、已經移除的就照一般的重做錯題。 */
  const one = misses.some((m) => m.ref === params.get('item')) || loadSession(`${unitRef}:mistakes:${params.get('item')}`) ? params.get('item') : null;

  const keyOf = (kind: Run['kind'], tier: TierChoice, item: string | null = null) => `${unitRef}:${kind}${kind === 'test' ? `:${tier}` : item ? `:${item}` : ''}`;
  const build = (kind: Run['kind'], tier: TierChoice, count: number, mode: SessionState['mode'], anyMiss = false, item: string | null = null): Run | null => {
    const picked = item ? byRefs(bank, [item])
      : kind === 'write' ? allItems(bank).filter(isOwn)
      : kind === 'mistakes'
      ? inBankOrder(bank, byRefs(bank, misses.filter((m) => anyMiss || missReady(m)).slice(0, MISTAKES_MAX).map((m) => m.ref)))
      : pickItems(bank, { tier, count, autoOnly: kind === 'test', seen: notesOf(unitRef).seen });
    if (picked.length === 0) return null;
    const label = kind === 'mistakes' ? '重做錯題' : kind === 'write' ? '寫一寫' : kind === 'test' ? `${tierName(tier)}小測` : freeLabel(tier);
    return { key: keyOf(kind, tier, item), kind, tier, picked, state: newSession(picked, mode, label, unit.name) };
  };
  /** 存著的同一種練習，做完的也算（題目改過就不能用了）。 */
  const stored = (kind: Run['kind'], tier: TierChoice, item: string | null = null): Run | null => {
    const key = keyOf(kind, tier, item);
    const saved = loadSession(key);
    const picked = saved ? byRefs(bank, saved.refs) : [];
    if (!resumable(saved, picked) || picked.length === 0) return null;
    const tiers = new Set(picked.map((p) => p.group.tier));
    return { key, kind, tier: kind === 'free' && tiers.size === 1 ? picked[0]!.group.tier : tier, picked, state: saved };
  };
  const unfinished = (kind: Run['kind'], tier: TierChoice): Run | null => {
    const old = stored(kind, tier);
    return old && !old.state.finished && answeredCount(old.state) > 0 ? old : null;
  };
  const [run, setRun] = useState<Run | null>(() => {
    const kind = params.has('mistakes') ? 'mistakes' : params.has('test') && wantedTier ? 'test' : params.has('write') ? 'write' : params.has('go') ? 'free' : null;
    if (kind === null) return null;
    const tier = kind === 'test' ? wantedTier! : 'mix';
    const item = kind === 'mistakes' ? one : null;
    const old = stored(kind, tier, item);
    if (old && !(arrival.fresh && old.state.finished)) return old;
    return kind === 'free' ? null : build(kind, tier, TEST_SIZE, kind === 'test' ? 'all' : 'each', false, item);
  });
  const heading = useRef<HTMLHeadingElement>(null);
  const [focusTick, setFocusTick] = useState(arrival.focus ? 1 : 0);
  useEffect(() => {
    if (focusTick > 0) heading.current?.focus({ preventScroll: true });
  }, [focusTick]);
  // 一次性指示用過就清掉，重新整理時才不會又出新的一份。
  useEffect(() => {
    if (location.state) void navigate(location.search, { replace: true, state: null, preventScrollReset: true });
  }, [location.search, location.state, navigate]);

  /** 換到另一份：先存好再換網址，新的畫面從存檔打開；網址相同就直接換。 */
  const go = (next: Run | null, to: string) => {
    if (next) saveSession(next.key, next.state);
    if (`?${to}` === location.search || (to === '' && location.search === '')) {
      setRun(next);
      setFocusTick((n) => n + 1);
    } else void navigate(practicePath(subject.code, unit.code, to), { state: { focus: true } satisfies Arrival });
    window.scrollTo(0, 0);
  };
  const start = (kind: Run['kind'], tier: TierChoice, count: number, mode: SessionState['mode']) =>
    // 小測與錯題：做到一半的先接著做，不默默蓋掉。自由練習在設定畫面問過了。
    go((kind === 'free' ? null : unfinished(kind, tier)) ?? build(kind, tier, count, mode), search(kind, tier));
  const paused = unfinished('free', 'mix');

  if (allItems(bank).length === 0) return <Empty subject={subject.code} unit={unit} />;
  if (!run)
    return (
      <>
        <h2 ref={heading} tabIndex={-1} className="mb-4 text-section font-bold outline-none">
          選難度與題數
        </h2>
        {params.has('mistakes') && (misses.length > 0 ? <Waiting misses={misses} onAnyway={() => go(build('mistakes', 'mix', 0, 'each', true), search('mistakes', 'mix'))} /> : <p className="mb-6 text-muted">這個單元目前沒有答錯的題。做幾題新的吧。</p>)}
        {params.has('write') && <p className="mb-6 text-muted">這個單元沒有要自己寫的題，先選別的練習。</p>}
        {params.has('test') && wantedTier && <p className="mb-6 text-muted">{TIER_LABELS[wantedTier]}小測還沒有能自動批改的題目，先選別的難度。</p>}
        <Setup
          bank={bank}
          onStart={(tier, count, mode) => start('free', tier, count, mode)}
          misses={misses.filter((m) => missReady(m)).length}
          onMistakes={() => start('mistakes', 'mix', 0, 'each')}
          resume={paused ? { left: paused.picked.length - paused.state.checked.length, total: paused.picked.length, go: () => go(paused, search('free', 'mix')) } : null}
        />
      </>
    );
  const short = run.kind === 'test' && run.picked.length < TEST_SIZE;
  const own = run.kind === 'write';
  return (
    <div className="max-w-3xl lg:max-w-none">
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 ref={heading} tabIndex={-1} className="text-section font-bold outline-none">
          {run.state.label}
          <span className="ml-2 text-meta font-normal text-muted tabular-nums">{run.picked.length} 題</span>
        </h2>
        <button type="button" onClick={() => go(null, '')} className={btn('link', 'sm')}>
          換難度或題數
        </button>
      </div>
      {own && <p className="mb-4 text-meta text-muted">可以寫在紙上。寫完按「看示範答案」，照項目自己對照；這裡不批改，也不算進單元的狀態。</p>}
      {short && <p className="mb-4 text-meta text-muted">這一級目前只有 {run.picked.length} 題能自動批改。</p>}
      <Quiz
        key={`${run.key}:${run.state.refs.join()}:${run.state.at}`}
        unitRef={unitRef}
        sessionKey={run.key}
        picked={run.picked}
        initial={run.state}
        showTier={run.tier === 'mix'}
        onFinish={(score) => {
          if (run.kind === 'test' && run.tier !== 'mix') saveTest(unitRef, run.tier, score.right, score.total);
        }}
        after={(score, state) => (
          <Loader label="整理結果中…">
            <Next run={{ ...run, state }} score={score} base={base} unit={unit} subject={subject.code} unitRef={unitRef} onStart={start} />
          </Loader>
        )}
      />
      <p className="mt-8 border-t border-line pt-4 text-meta text-muted">
        {BANK_NOTE}
        {solveNote(bank.solved)}
      </p>
    </div>
  );
}

/** 沒有題庫的單元（國寫、中譯英、英文作文）：連到寫作頁，沒有寫作頁的回單元看例題。 */
function Empty({ subject, unit }: { subject: string; unit: UnitEntry }): ReactNode {
  const { writing } = use(loadUnitMore(subject, unit.code));
  return (
    <div className={`${calloutCls} max-w-xl lg:max-w-none space-y-3`}>
      <p>{writing ? '這個單元要自己寫一段文字，沒有自動批改的題庫。' : '這個單元要寫一整篇，沒有自動批改的題庫。照單元頁的例題寫一篇，再對照作法。'}</p>
      <div className={buttonRowCls}>
        {writing && (
          <Link to={writing} className={btn('primary', 'md')}>
            去寫一題
          </Link>
        )}
        <Link to={unitPath(subject, unit.code)} className={btn(writing ? 'ghost' : 'secondary', 'md')}>
          回到單元頁
        </Link>
      </div>
    </div>
  );
}

function Resolve() {
  const { subject = '', unit = '' } = useParams();
  const [params] = useSearchParams();
  const found = findUnit(use(loadUnitIndex()), subject, unit);
  if (!found) return <UnitNotFound />;
  const base = unitPath(found.subject.code, found.unit.code);
  return (
    <article>
      <title>{`練習：${found.unit.name}｜${found.subject.name}｜${APP_NAME}`}</title>
      <header className="mb-6">
        <Link to={base} className={btn('link', 'sm', 'lg:mb-1')}>
          <ChevronLeft aria-hidden="true" className="size-4" />
          回到重點
        </Link>
        <h1 className="text-title lg:text-title-lg">{found.unit.name}</h1>
        <p className="mt-1 text-muted">{found.subject.name}・本站編寫的練習題</p>
      </header>
      {found.unit.items === 0 ? (
        <Empty subject={found.subject.code} unit={found.unit} />
      ) : (
        // 網址換成另一種練習（?tier=…）就是另一份，按上一頁也一樣。
        <Practice key={`${base}?${params.toString()}`} subject={found.subject} unit={found.unit} />
      )}
    </article>
  );
}

export default function ReviewPracticePage() {
  return (
    <>
      <StudyNotice />
      <Loader label="題目載入中…" tall>
        <Resolve />
      </Loader>
    </>
  );
}
