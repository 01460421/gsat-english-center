/**
 * 今天的複習（docs/design/one-study.md §3）：到期的錯題與單元確認，一輪約 10 分鐘。全站只有這一份每日清單。
 * 不寫欠了幾題、還剩幾題。?unit=ma/exp_log 只確認那一個單元。
 */
import { parseTutorUnitKey, reviewUrgency, TUTOR_DAILY_MINUTES, TUTOR_SUBJECTS, tutorUnitKey, type TutorCatalog, type TutorDailyMinutes, type TutorUnitRef } from '@gsat/shared';
import { Check } from 'lucide-react';
import { use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { calloutCls, Row, Rows, Section } from '../../components/ui/Card';
import { ChoiceChip, chipRowCls } from '../../components/ui/Tabs';
import { forgetFailedLoads } from '../../data/client';
import { loadTutorCatalog } from '../../data/units';
import { doneTask } from '../tutor/actions';
import { useTutorAi } from '../tutor/ai';
import { entryOfRef, findEntry } from '../tutor/catalog';
import { LoadBoundary } from '../tutor/components/Boundary';
import { Shell } from '../tutor/components/Shell';
import { dayLabel, taiwanDay } from '../tutor/day';
import { REVIEW_PATH, TODAY_PATH, unitPath } from '../tutor/paths';
import { dueEntries, isDueNow, reviewEntries, type DueEntry } from '../tutor/review';
import { getOf, prefsOf, recordsNow, useRecords } from '../tutor/store';
import { useWordCounts } from './dueCounts';
import { examOf, inExam } from './examDate';
import { examOrder } from './lastMinute';
import { MissList, unitLabel } from './MissList';
import { lessonOpen } from './open';
import { useStudyLock } from './owner';
import { costsOf, guessCost, preloadRound, type LoadedCost } from './preload';
import { ReviewSession } from './ReviewSession';
import { aboutMinutes, defaultMinutes, NO_TALLY, readToday, todayRound, writeToday, type RoundCandidate, type Tally, type TodayState } from './today';

const WORDS = '/words?tab=study';

export default function TodayPage() {
  const [params] = useSearchParams();
  const unit = params.get('unit');
  return (
    <Shell title="今天的複習" back={{ to: REVIEW_PATH, label: '單元複習' }}>
      <LoadBoundary loading="讀取複習中…" back={{ to: REVIEW_PATH, label: '回到單元複習' }}>
        {unit === null ? <Today /> : <OneUnit key={unit} param={unit} />}
      </LoadBoundary>
    </Shell>
  );
}

/** 台灣的今天；頁面開著過夜，回來時換成新的一天。 */
function useToday(): string {
  const [day, setDay] = useState(() => taiwanDay());
  useEffect(() => {
    const read = () => setDay(taiwanDay());
    window.addEventListener('focus', read);
    document.addEventListener('visibilitychange', read);
    return () => {
      window.removeEventListener('focus', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, []);
  return day;
}

const idOf = (e: Pick<DueEntry, 'kind' | 'key'>): string => `${e.kind} ${e.key}`;
const addTally = (a: Tally, b: Tally): Tally => ({ done: a.done + b.done, alone: a.alone + b.alone, recalled: a.recalled + b.recalled, remembered: a.remembered + b.remembered });
const worked = (t: Tally): boolean => t.done + t.recalled > 0;

// ───────────────────────── 今天 ─────────────────────────

/** 先看最急的這幾筆要多久；30 分鐘都是短題也放得下。 */
const LOOK_AHEAD = 40;
interface Plan {
  entries: DueEntry[];
  questions: number;
  secs: number;
}
/** 排好這一輪、把要用的先載下來。entries 是空的就不做事。 */
function usePlan(due: readonly DueEntry[], minutes: number, today: string, exam: 'gsat' | 'ast'): { plan: Plan | null; ready: boolean } {
  const wanted = `${today} ${minutes} ${exam} ${due.map((e) => `${idOf(e)}@${e.stage}`).join('|')}`;
  const latest = useRef(due);
  useEffect(() => {
    latest.current = due;
  });
  const [state, setState] = useState<{ of: string; plan: Plan; ready: boolean } | null>(null);
  useEffect(() => {
    const list = latest.current.slice(0, LOOK_AHEAD);
    if (list.length === 0) return;
    let live = true;
    const run = async () => {
      const costs = await costsOf(list);
      if (!live) return;
      const costOf = (e: DueEntry): LoadedCost => costs.get(idOf(e)) ?? guessCost(e);
      const candidates = list.map((e): RoundCandidate & { entry: DueEntry } => {
        const { secs, passages } = costOf(e);
        return { source: e.kind, key: e.key, urgency: reviewUrgency({ stage: e.stage, due: e.due! }, today), secs, passages, later: TUTOR_SUBJECTS[e.unit.subject].exam !== exam, group: tutorUnitKey(e.unit), entry: e };
      });
      const entries = todayRound({ minutes, due: candidates }).reviews.map((c) => c.entry);
      const all = entries.map(costOf);
      const plan = { entries, questions: all.reduce((n, c) => n + c.questions, 0), secs: all.reduce((n, c) => n + c.secs, 0) };
      setState({ of: wanted, plan, ready: false });
      const ready = await preloadRound(entries);
      if (live && ready) setState({ of: wanted, plan, ready });
    };
    void run();
    return () => {
      live = false;
    };
  }, [wanted, minutes, today, exam]);
  return state?.of === wanted ? state : { plan: null, ready: false };
}

/** 正在做的一輪。 */
interface Running {
  no: number;
  /** 這個分頁一開始要做的；state.entries 的後段。 */
  entries: DueEntry[];
  /** entries[0] 是 state.entries 的第幾筆。 */
  from: readonly number[];
  offset: number;
  focus: boolean;
}
/** 重新整理回來：接著做還到期的；已經做完、移除、別的分頁做過的跳過。 */
function resume(s: TodayState, today: string): Running | null {
  const due = dueEntries(recordsNow(), today);
  const rest = s.entries.flatMap((x, i) => {
    const e = i < s.at ? undefined : due.find((d) => d.kind === x.source && d.key === x.key);
    return e ? [{ e, i }] : [];
  });
  return rest.length === 0 ? null : { no: 0, entries: rest.map((r) => r.e), from: rest.map((r) => r.i), offset: s.tally.done + s.tally.recalled, focus: false };
}

function Today() {
  const catalog = use(loadTutorCatalog());
  const map = useRecords();
  const askAi = useTutorAi();
  const locked = useStudyLock() !== null;
  const today = useToday();
  const prefs = prefsOf(map);
  const [saved, setSaved] = useState<TodayState>(() => readToday(today));
  const [running, setRunning] = useState<Running | null>(() => resume(saved, today));
  // 重新整理時剛好做完最後一題：看得到結果。
  const [result, setResult] = useState<Tally | null>(() => (running === null && saved.entries.length > 0 && worked(saved.tally) ? saved.tally : null));
  const state = saved.day === today || running !== null ? saved : readToday(today);
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });
  const keep = (patch: Partial<TodayState>) => {
    latest.current = { ...latest.current, ...patch };
    writeToday(latest.current);
    setSaved(latest.current);
  };
  const minutes = state.minutes ?? defaultMinutes(prefs.daily, getOf(map, 'plan', 'me'), today);
  const due = running ? NONE : dueEntries(map, today);
  const { plan, ready } = usePlan(due, minutes, today, examOrder(prefs)[0]);
  const nameOf = (e: DueEntry) => unitLabel(catalog, e.unit, prefs.math_track);

  const begin = () => {
    if (!plan) return;
    // 剛才沒載到的，出題時再試一次。
    if (!ready) forgetFailedLoads();
    const entries = plan.entries.filter((e) => isDueNow(recordsNow(), e.kind, e.key, taiwanDay()));
    if (entries.length === 0) return;
    setResult(null);
    keep({ entries: entries.map((e) => ({ source: e.kind, key: e.key })), at: 0, tally: NO_TALLY });
    setRunning({ no: (running?.no ?? 0) + 1, entries, from: entries.map((_, i) => i), offset: 0, focus: true });
  };
  const finish = (tally: Tally) => {
    if (worked(tally)) doneTask('review');
    keep({ entries: [], at: 0, tally: NO_TALLY });
    setRunning(null);
    setResult(tally);
  };

  if (running) return <Round key={running.no} running={running} start={saved.tally} nameOf={nameOf} askAi={askAi} onSave={keep} onFinish={finish} />;
  const exam = inExam(examOf(prefs, today), today);
  // 紀錄是別人的：上面已經寫看不到，不可以又說「今天沒有要複習的」。
  if (locked) return null;
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        {result && <Result tally={result} />}
        {exam ? (
          <>
            <p>考試這幾天不排複習，考完再繼續。</p>
            <WordsLine />
          </>
        ) : due.length > 0 ? (
          <Start plan={plan} ready={ready} minutes={minutes} again={result !== null} onMinutes={(m) => keep({ minutes: m })} onBegin={begin} />
        ) : (
          <Nothing map={map} today={today} done={result !== null} nameOf={(u) => entryOfRef(catalog, u, prefs.math_track)?.unit.name ?? null} />
        )}
      </div>
      <Section title="其他要複習的">
        <Rows>
          <Row to={WORDS} title="單字" note="到期的單字卡在單字頁複習" />
        </Rows>
      </Section>
      <MissList catalog={catalog} />
    </div>
  );
}
const NONE: readonly DueEntry[] = [];

function Round({ running, start, nameOf, askAi, onSave, onFinish }: { running: Running; start: Tally; nameOf: (e: DueEntry) => string; askAi: boolean; onSave: (patch: Partial<TodayState>) => void; onFinish: (t: Tally) => void }) {
  const tally = useRef(start);
  const [ready, setReady] = useState(false);
  const { entries, from } = running;
  useEffect(() => {
    let live = true;
    void preloadRound(entries).then((ok) => live && setReady(ok));
    return () => {
      live = false;
    };
  }, [entries]);
  return (
    <div className="space-y-6">
      <ReviewSession
        entries={entries}
        nameOf={nameOf}
        askAi={askAi}
        offset={running.offset}
        focusFirst={running.focus}
        onMove={(at) => onSave({ at: from[at] ?? from.at(-1)! + 1 })}
        onTally={(add) => {
          tally.current = addTally(tally.current, add);
          onSave({ tally: tally.current });
        }}
        onFinish={() => onFinish(tally.current)}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3">
        <button type="button" onClick={() => onFinish(tally.current)} className={btn('link', 'sm')}>
          先做到這裡
        </button>
        {ready && <span className="text-meta text-muted">都載好了，可以離線做完</span>}
      </div>
    </div>
  );
}

function Result({ tally }: { tally: Tally }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div role="status">
      <h2 ref={ref} tabIndex={-1} className="text-section font-bold outline-none">
        {worked(tally) ? '這一輪做完了' : '這一輪沒有做題'}
      </h2>
      {tally.done > 0 && (
        <p>
          做了 {tally.done} 題，自己做對 {tally.alone} 題。{tally.alone < tally.done && '其他的之後會再出現。'}
        </p>
      )}
      {tally.recalled > 0 && (
        <p>
          回想 {tally.recalled} 題，記得 {tally.remembered} 題。
        </p>
      )}
    </div>
  );
}

function Start({ plan, ready, minutes, again, onMinutes, onBegin }: { plan: Plan | null; ready: boolean; minutes: TutorDailyMinutes; again: boolean; onMinutes: (m: TutorDailyMinutes) => void; onBegin: () => void }) {
  const words = useWordCounts();
  const about = plan ? aboutMinutes(plan.secs, minutes) : minutes;
  return (
    <>
      {!again && <p>複習上次沒做對的題，和學過的單元。</p>}
      <p role="status" className="font-semibold" data-testid="today-line">
        {plan ? [`單元 ${plan.questions} 題`, ...(words.due > 0 ? [`單字 ${words.due} 個`] : [])].join('、') : '準備題目中…'}
      </p>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-meta font-semibold">今天一次做多久</legend>
        <div className={chipRowCls}>
          {TUTOR_DAILY_MINUTES.map((m) => (
            <ChoiceChip key={m} name="today-minutes" checked={m === minutes} onChange={() => onMinutes(m)}>
              {m} 分鐘
            </ChoiceChip>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-disabled={plan === null} onClick={onBegin} className={btn('primary', 'lg')}>
          {again ? `再 ${about} 分鐘` : `開始，約 ${about} 分鐘`}
        </button>
        <WordsButton due={words.due} reviewed={words.reviewed} />
        {again && (
          <Link to={REVIEW_PATH} className={btn('ghost', 'lg')}>
            今天先到這裡
          </Link>
        )}
      </div>
      {ready && <p className="text-meta text-muted">都載好了，可以離線做完。中途不要重新整理。</p>}
    </>
  );
}
/** 單字有自己的排程，不混進這一輪；做完打勾。 */
function WordsButton({ due, reviewed }: { due: number; reviewed: number }) {
  if (due > 0) {
    return (
      <Link to={WORDS} className={btn('secondary', 'lg')}>
        複習單字 {due} 個
      </Link>
    );
  }
  return reviewed > 0 ? (
    <span className="inline-flex min-h-11 items-center gap-1.5 px-2 font-semibold text-ok">
      <Check aria-hidden="true" className="size-4" strokeWidth={2.5} />
      單字複習完了
    </span>
  ) : null;
}
function WordsLine() {
  const words = useWordCounts();
  return words.due + words.reviewed > 0 ? <WordsButton due={words.due} reviewed={words.reviewed} /> : null;
}

/** 沒有到期的：第一天每個人都會看到。 */
function Nothing({ map, today, done, nameOf }: { map: ReturnType<typeof useRecords>; today: string; done: boolean; nameOf: (u: TutorUnitRef) => string | null }) {
  const next = reviewEntries(map, today)
    .filter((e) => e.due !== null && e.due > today)
    .sort((a, b) => a.due!.localeCompare(b.due!))[0];
  const name = next && nameOf(next.unit);
  return (
    <>
      <p>
        {done ? '今天的都做完了。' : '今天沒有要複習的。'}
        {next ? `下一次是 ${dayLabel(next.due!)}${name ? `，${name}` : ''}。` : `${lessonOpen() ? '上完課、' : ''}做完練習，或在單元頁按「排進複習」，隔天就會排進來。`}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Link to={REVIEW_PATH} className={btn('primary', 'lg')}>
          選一個單元
        </Link>
        <WordsLine />
      </div>
    </>
  );
}

// ───────────────────────── 只確認一個單元 ─────────────────────────

function OneUnit({ param }: { param: string }) {
  const catalog = use(loadTutorCatalog());
  const ref = parseTutorUnitKey(param);
  const hit = ref && (findEntry(catalog, ref.subject, ref.unit) ?? entryOfRef(catalog, ref));
  if (!hit) {
    return (
      <>
        <p>找不到這個單元。</p>
        <Link to={REVIEW_PATH} className={btn('primary', 'lg', 'mt-4')}>
          選一個單元
        </Link>
      </>
    );
  }
  return <UnitCheck catalog={catalog} unit={hit.ref} name={hit.unit.name} to={unitPath(hit.subject, hit.unit.code)} />;
}

function UnitCheck({ catalog, unit, name, to }: { catalog: TutorCatalog; unit: TutorUnitRef; name: string; to: string }) {
  const map = useRecords();
  const askAi = useTutorAi();
  const today = useToday();
  const key = tutorUnitKey(unit);
  const now = reviewEntries(map, today).find((e) => e.kind === 'unit' && e.key === key) ?? null;
  // 進來時就決定算不算數：做完之後日期會往後，說明不可以跟著變。
  const [entry] = useState<{ list: DueEntry[]; early: string | null }>(() => {
    const e: DueEntry = now ?? { kind: 'unit', key, unit, data: { stage: 0, due: null, seen: [] }, stage: 0, due: null };
    return { list: [e], early: isDueNow(map, 'unit', key, today) ? null : earlyNote(now, inExam(examOf(prefsOf(map), today), today)) };
  });
  const [tally, setTally] = useState(NO_TALLY);
  const [done, setDone] = useState(false);
  const label = useMemo(() => unitLabel(catalog, unit, prefsOf(recordsNow()).math_track), [catalog, unit]);
  return (
    <div className="space-y-5">
      <p>
        只確認一個單元：<strong>{name}</strong>
      </p>
      {entry.early && !done && <p className={calloutCls}>{entry.early}</p>}
      {done ? (
        <>
          <Result tally={tally} />
          {now?.due && now.due > today && <p>下次複習：{dayLabel(now.due)}。</p>}
          <Buttons>
            <Link to={to} className={btn('primary', 'lg')}>
              回到這個單元
            </Link>
            <Link to={TODAY_PATH} className={btn('secondary', 'lg')}>
              看今天的複習
            </Link>
          </Buttons>
        </>
      ) : (
        <ReviewSession entries={entry.list} early={entry.early !== null} nameOf={() => label} askAi={askAi} onTally={(add) => setTally((t) => addTally(t, add))} onFinish={() => setDone(true)} />
      )}
    </div>
  );
}
const Buttons = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap gap-2">{children}</div>;
/** 還不能升級的原因。沒做對的照樣會排進複習。 */
function earlyNote(e: DueEntry | null, exam: boolean): string {
  const rest = '想練可以先做；做對只記做過，不升級。';
  if (exam) return `考試這幾天不排複習。${rest}`;
  if (e === null) return `這個單元還沒排進複習。${rest}`;
  return e.due === null ? `這個單元現在不用再排複習。${rest}` : `還沒到複習的日子，下一次是 ${dayLabel(e.due)}。${rest}`;
}
