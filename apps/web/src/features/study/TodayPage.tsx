/**
 * 今天的複習（docs/design/one-study.md §3）：到期的錯題、單元確認與基礎能力，一輪約 10 分鐘。全站只有這一份每日清單。
 * 挑的時候三種混在一起比，做的時候分段：單元的題 → 基礎能力到期的 → 新的短課。
 * 不寫欠了幾題、還剩幾題。?unit=ma/exp_log 只確認那一個單元。
 */
import { parseTutorUnitKey, reviewUrgency, TUTOR_DAILY_MINUTES, TUTOR_SUBJECTS, tutorUnitKey, type TutorCatalog, type TutorDailyMinutes, type TutorUnitRef } from '@gsat/shared';
import { Check } from 'lucide-react';
import { Suspense, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { calloutCls, Row, Rows, Section } from '../../components/ui/Card';
import { ChoiceChip, chipRowCls } from '../../components/ui/Tabs';
import { forgetFailedLoads } from '../../data/client';
import { loadTutorCatalog } from '../../data/units';
import { useSession, useSessionWidth } from '../../lib/contentWidth';
import type { SkillId } from '@gsat/shared/foundation';
import type { PlanBlock } from '@gsat/shared/foundation/engine';
import { NewerNote } from '../foundation/components/Shell';
import type { SkillMap } from '../foundation/data';
import type { FreshSkill, SkillSource } from '../foundation/day';
import { dueNow, dueRows, nextSkillDay } from '../foundation/due';
import { saveSession, useCanSave as useCanSaveSkills, useFoundation, type FoundationState } from '../foundation/store';
import { doneTask } from '../tutor/actions';
import { useTutorAi } from '../tutor/ai';
import { entryOfRef, findEntry } from '../tutor/catalog';
import { LoadBoundary } from '../tutor/components/Boundary';
import { Shell } from '../tutor/components/Shell';
import { dayLabel, taiwanDay } from '../tutor/day';
import { FOUNDATION_PATH, REVIEW_PATH, TODAY_PATH, unitPath } from '../tutor/paths';
import { dueEntries, isDueNow, reviewEntries, type DueEntry } from '../tutor/review';
import { getOf, prefsOf, recordsNow, useRecords } from '../tutor/store';
import { fromHere, useOrigin } from '../../lib/origin';
import { useLibrary } from '../library/store';
import { useDueStudy, useWordCounts } from './dueCounts';
import { examOf, inExam } from './examDate';
import { examOrder } from './lastMinute';
import { MissList, unitLabel } from './MissList';
import { foundationOpen, lessonOpen } from './open';
import { useStudyLock } from './owner';
import { costsOf, guessCost, preloadRound, type LoadedCost } from './preload';
import { ReviewSession } from './ReviewSession';
import { settled } from './settled';
import { loadSkillParts, type SkillParts } from './loadSkillParts';
import type { SkillSummary } from './SkillRunner';
import { aboutMinutes, defaultMinutes, NO_TALLY, readToday, todayRound, writeToday, type FreshCandidate, type RoundCandidate, type Tally, type TodayState, type UnitPart } from './today';

const WORDS = '/words?tab=study';
const CARDS = '/zh/cards?k=due';

export default function TodayPage() {
  const [params] = useSearchParams();
  const unit = params.get('unit');
  const [used, saved] = [useSkillsUsed(), useCanSaveSkills()];
  const onWorking = useSessionWidth();
  const origin = useOrigin();
  return (
    <Shell title="今天的複習" back={origin ?? { to: REVIEW_PATH, label: '單元複習' }} unsaved={used && !saved}>
      {used && (
        <Suspense fallback={null}>
          <SyncSkills />
        </Suspense>
      )}
      <LoadBoundary loading="讀取複習中…" back={{ to: REVIEW_PATH, label: '回到單元複習' }}>
        {unit === null ? <Today onWorking={onWorking} /> : <OneUnit key={unit} param={unit} onWorking={onWorking} />}
      </LoadBoundary>
    </Shell>
  );
}

/** 用過基礎能力的人才下載那一包，也才出現。 */
function useSkillsUsed(): boolean {
  const { rows, prefs } = useFoundation();
  return foundationOpen() && (rows.size > 0 || prefs.subjects.length > 0);
}
function SyncSkills() {
  const parts = use(settled(loadSkillParts()));
  return parts && <parts.FoundationSync />;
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
  /** 基礎能力的段落。 */
  blocks: PlanBlock[];
  /** 沒有到期的，只有新的可以學。 */
  onlyNew: boolean;
  questions: number;
  secs: number;
}
type Candidate = RoundCandidate & { entry: DueEntry | null };
type Fresh = FreshCandidate & FreshSkill;
const asFresh = (f: FreshSkill): Fresh => ({ ...f, key: f.block.kind === 'mixed' ? '' : `${f.block.skill}${f.block.kind === 'lesson' ? f.block.part : ''}` });

interface PlanOf {
  due: readonly DueEntry[];
  /** 基礎能力的程式與能力表；沒開放、沒用過或讀不到是 null。 */
  parts: SkillParts | null;
  skills: SkillMap | null;
  /** 做到一半的單元確認：剩下的題少。 */
  part: UnitPart | null;
  state: FoundationState;
  minutes: TutorDailyMinutes;
  today: string;
  exam: 'gsat' | 'ast';
  /** 正在做、考試期間、紀錄是別人的：不排。 */
  idle: boolean;
}
/** 排好這一輪、把要用的先載下來。entries 與 blocks 都空的就是沒有要做的。 */
function usePlan(o: PlanOf): { plan: Plan | null; ready: boolean } {
  const { due, skills, state, minutes, today, exam, idle } = o;
  const wanted = JSON.stringify([idle, today, minutes, exam, due.map((e) => `${idOf(e)}@${e.stage}`), o.part?.attempts.length, skills && [[...state.rows.values()].map((r) => `${r.id}@${r.updated_at}`), state.prefs.updated_at]]);
  const latest = useRef(o);
  useEffect(() => {
    latest.current = o;
  });
  const [done, setDone] = useState<{ of: string; plan: Plan; ready: boolean } | null>(null);
  useEffect(() => {
    const now = latest.current;
    if (now.idle) return;
    const list = now.due.slice(0, LOOK_AHEAD);
    let live = true;
    const run = async () => {
      const source: SkillSource | null = now.parts && now.skills && now.parts.skillSource(now.skills, now.state, minutes, examOf(prefsOf(recordsNow()), today));
      const costs = await costsOf(list);
      if (!live) return;
      const costOf = (e: DueEntry): LoadedCost => {
        const c = costs.get(idOf(e)) ?? guessCost(e);
        const left = e.kind === 'unit' && now.part?.key === e.key ? now.part.refs.length - now.part.attempts.length : c.questions;
        return left < c.questions ? { ...c, questions: left, secs: (c.secs * left) / c.questions } : c;
      };
      const candidates: Candidate[] = [
        ...list.map((e): Candidate => {
          const { secs, passages } = costOf(e);
          return { source: e.kind, key: e.key, urgency: reviewUrgency({ stage: e.stage, due: e.due! }, today), secs, passages, later: TUTOR_SUBJECTS[e.unit.subject].exam !== exam, group: tutorUnitKey(e.unit), entry: e };
        }),
        ...(source?.due ?? []).map((d): Candidate => ({ source: 'skill', key: d.id, urgency: d.urgency, secs: d.secs, passages: 0, entry: null })),
      ];
      const skillsOfList = (taken: readonly Candidate[]) => taken.flatMap((c) => (c.source === 'skill' ? [c.key as SkillId] : []));
      const round = todayRound<Candidate, Fresh>({ minutes, due: candidates, fresh: (taken) => (source?.fresh(new Set(skillsOfList(taken))) ?? []).map(asFresh), instead: source?.instead ? asFresh(source.instead) : null });
      const entries = round.reviews.flatMap((c) => (c.entry ? [c.entry] : []));
      const plan: Plan = {
        entries,
        blocks: [...(source?.blocks(skillsOfList(round.skills)) ?? []), ...round.lesson.map((f) => f.block)],
        onlyNew: candidates.length === 0,
        questions: entries.map(costOf).reduce((n, c) => n + c.questions, 0),
        secs: [...round.reviews, ...round.skills, ...round.lesson].reduce((n, c) => n + c.secs, 0),
      };
      setDone({ of: wanted, plan, ready: false });
      const ready = await preloadRound(entries, plan.blocks);
      if (live && ready) setDone({ of: wanted, plan, ready });
    };
    void run();
    return () => {
      live = false;
    };
  }, [wanted, minutes, today, exam]);
  return done?.of === wanted ? done : { plan: null, ready: false };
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
/** 單元的題做完之後的那幾段。 */
interface Skills {
  no: number;
  blocks: PlanBlock[];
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

/** 開始畫面與結果和清單同寬，做題時才換成作答的寬度。 */
type OnWorking = (working: boolean) => void;

function Today({ onWorking }: { onWorking: OnWorking }) {
  const catalog = use(settled(loadTutorCatalog()));
  const map = useRecords();
  const misses = useLibrary().miss.length;
  const basics = useFoundation();
  const used = useSkillsUsed();
  const parts = used ? use(settled(loadSkillParts())) : null;
  const skills = parts ? use(settled(parts.loadMap('map'))) : null;
  const askAi = useTutorAi();
  const locked = useStudyLock() !== null;
  const today = useToday();
  const prefs = prefsOf(map);
  const [, setTries] = useState(0);
  const [saved, setSaved] = useState<TodayState>(() => readToday(today));
  const [running, setRunning] = useState<Running | null>(() => (catalog ? resume(saved, today) : null));
  const waitingFor = (s: TodayState): PlanBlock[] => (parts && skills ? parts.knownBlocks(s.skillBlocks, skills) : []);
  const [started, setDoing] = useState<Skills | null>(null);
  // 重新整理時剛好做完最後一題：看得到結果。基礎能力的那幾段還沒做、這次沒載到的，不算做完。
  const [result, setResult] = useState<Done | null>(() => (running === null && !(used && skills === null && saved.skillBlocks.length > 0) && waitingFor(saved).length === 0 && saved.entries.length > 0 && worked(saved.tally) ? { tally: saved.tally, skills: null } : null));
  const state = saved.day === today || running !== null || started !== null ? saved : readToday(today);
  // 單元的題做完了、基礎能力那幾段還在：接著做。能力表這次沒載到就先等著，按「再試一次」載到了從同一題接。
  const left = running === null && started === null && result === null && !locked;
  const rest = left ? waitingFor(state) : NO_BLOCKS;
  const doing = started ?? (rest.length > 0 ? { no: 0, blocks: rest } : null);
  const held = left && used && skills === null && state.skillBlocks.length > 0;
  useSession(running !== null || (doing !== null && parts !== null && skills !== null), onWorking);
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
  const examDates = examOf(prefs, today);
  const exam = inExam(examDates, today);
  const idle = running !== null || doing !== null || held || exam || locked;
  const due = idle || !catalog ? NONE : dueEntries(map, today);
  const { plan, ready } = usePlan({ due, parts, skills, part: state.part, state: basics, minutes, today, exam: examOrder(prefs)[0], idle });
  const nameOf = (e: DueEntry) => (catalog ? unitLabel(catalog, e.unit, prefs.math_track) : '');

  const begin = () => {
    if (!plan) return;
    // 剛才沒載到的，出題時再試一次。
    if (!ready) forgetFailedLoads();
    const entries = plan.entries.filter((e) => isDueNow(recordsNow(), e.kind, e.key, taiwanDay()));
    if (entries.length + plan.blocks.length === 0) return;
    setResult(null);
    saveSession(null);
    keep({ entries: entries.map((e) => ({ source: e.kind, key: e.key })), skillBlocks: plan.blocks, at: 0, tally: NO_TALLY });
    const no = Date.now();
    if (entries.length > 0) setRunning({ no, entries, from: entries.map((_, i) => i), offset: 0, focus: true });
    else setDoing({ no, blocks: plan.blocks });
  };
  const finish = (tally: Tally, summary: SkillSummary | null, stopped = false) => {
    if (worked(tally)) doneTask('review');
    if (summary && summary.answered > 0) doneTask('foundation');
    keep({ entries: [], skillBlocks: [], at: 0, tally: NO_TALLY });
    if (summary === null) saveSession(null);
    setRunning(null);
    setDoing(null);
    setResult({ tally, skills: summary, stopped });
  };

  if (running) {
    const after = waitingFor(state);
    return (
      <Round
        key={running.no}
        running={running}
        blocks={after}
        more={after.length > 0 || (used && skills === null && state.skillBlocks.length > 0)}
        start={saved.tally}
        part={state.part}
        nameOf={nameOf}
        askAi={askAi}
        onSave={keep}
        onFinish={(tally, stopped) => {
          if (stopped || (after.length === 0 && (skills !== null || state.skillBlocks.length === 0))) return finish(tally, null, stopped);
          setRunning(null);
          if (after.length > 0) setDoing({ no: running.no, blocks: after });
        }}
      />
    );
  }
  if (doing && parts && skills) return <parts.SkillRunner key={doing.no} blocks={doing.blocks} map={skills} minutes={minutes} onFinish={(s) => finish(latest.current.tally, s && parts.summarize(s), s !== null && s.at < s.blocks.length)} />;
  // 紀錄是別人的：上面已經寫看不到，不可以又說「今天沒有要複習的」。
  if (locked) return null;
  const has = due.length > 0 || (skills !== null && dueNow(dueRows(basics.rows, today, examDates), today, (id) => skills.skills.has(id)).length > 0);
  // 到期的都做完之後不再推新的；還有基礎能力可以學時只多一顆按鈕，和重新打開這一頁看到的一致。
  const fresh = used && skills !== null && (plan === null || plan.blocks.length > 0);
  const more = !held && (has || (result === null && fresh));
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        {basics.newer && used && <NewerNote />}
        {result && <Result done={result} parts={parts} map={skills} />}
        {(catalog === null || (used && skills === null)) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p>{catalog === null ? '單元的題目這次沒有載入' : '基礎能力這次沒有載入'}，你的進度都還在。{held && '這一輪還有基礎能力沒做完，載到了就從停下的地方接著做。'}</p>
            <button
              type="button"
              onClick={() => {
                forgetFailedLoads();
                setTries((n) => n + 1);
              }}
              className={btn('secondary', 'sm')}
            >
              再試一次
            </button>
            {held && (
              <button type="button" onClick={() => finish(state.tally, null, true)} className={btn('ghost', 'sm')}>
                先跳過基礎能力
              </button>
            )}
          </div>
        )}
        {held ? null : exam ? (
          <>
            <p>考試這幾天不排複習，考完再繼續。</p>
            <WordsLine />
          </>
        ) : more ? (
          <Start plan={plan} parts={parts} skills={skills} ready={ready} minutes={minutes} again={result !== null} onMinutes={(m) => keep({ minutes: m })} onBegin={begin} />
        ) : (
          <Nothing map={map} today={today} done={result !== null} learn={result !== null && plan !== null && plan.blocks.length > 0 ? { minutes: aboutMinutes(plan.secs, minutes), onBegin: begin } : null} skillDay={used ? nextSkillDay(basics.rows, today, examDates) : null} nameOf={(u) => (catalog && entryOfRef(catalog, u, prefs.math_track)?.unit.name) ?? null} />
        )}
      </div>
      <Section title="其他要複習的">
        <Rows>
          <Row to={WORDS} title="單字" note="到期的單字卡在單字頁複習" />
          {misses > 0 && <Row to="/zh/mistakes" state={fromHere(TODAY_PATH, '今天的複習')} title="國文專區答錯過的題" note="這裡不會自動排，不看提示再答對一次就會移除" end={`${misses} 題`} />}
        </Rows>
      </Section>
      {catalog && <MissList catalog={catalog} />}
    </div>
  );
}
/** 做完一輪：單元的題與基礎能力分開記，一起說。 */
interface Done {
  tally: Tally;
  skills: SkillSummary | null;
  /** 還沒做完就按「先做到這裡」。 */
  stopped?: boolean;
}
const NONE: readonly DueEntry[] = [];
const NO_BLOCKS: PlanBlock[] = [];

function Round({ running, blocks, more, start, part, nameOf, askAi, onSave, onFinish }: { running: Running; blocks: readonly PlanBlock[]; /** 後面還有基礎能力。 */ more: boolean; start: Tally; part: UnitPart | null; nameOf: (e: DueEntry) => string; askAi: boolean; onSave: (patch: Partial<TodayState>) => void; onFinish: (t: Tally, stopped: boolean) => void }) {
  const tally = useRef(start);
  const [ready, setReady] = useState(false);
  const { entries, from } = running;
  const later = useRef(blocks);
  useEffect(() => {
    let live = true;
    void preloadRound(entries, later.current).then((ok) => live && setReady(ok));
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
        lastLabel={more ? '接著做基礎能力' : undefined}
        part={part}
        onPart={(p) => onSave({ part: p })}
        onMove={(at) => onSave({ at: from[at] ?? from.at(-1)! + 1 })}
        onTally={(add) => {
          tally.current = addTally(tally.current, add);
          onSave({ tally: tally.current });
        }}
        onFinish={() => onFinish(tally.current, false)}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3">
        <button type="button" onClick={() => onFinish(tally.current, true)} className={btn('link', 'sm')}>
          先做到這裡
        </button>
        {ready && <span className="text-meta text-muted">都載好了，可以離線做完</span>}
      </div>
    </div>
  );
}

function Result({ done: { tally, skills, stopped = false }, parts = null, map = null }: { done: Done; parts?: SkillParts | null; map?: SkillMap | null }) {
  const done = tally.done + (skills?.answered ?? 0);
  const alone = tally.alone + (skills?.self ?? 0);
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div role="status">
      <h2 ref={ref} tabIndex={-1} className="text-section font-bold outline-none">
        {done + tally.recalled === 0 ? '這一輪沒有做題' : stopped ? '先做到這裡' : '這一輪做完了'}
      </h2>
      {done > 0 && (
        <p>
          做了 {done} 題，自己做對 {alone} 題。{alone < done && '其他的之後會再出現。'}
        </p>
      )}
      {tally.recalled > 0 && (
        <p>
          回想 {tally.recalled} 題，記得 {tally.remembered} 題。
        </p>
      )}
      {skills && skills.answered > 0 && parts && map && <parts.SkillResult summary={skills} map={map} />}
    </div>
  );
}

/** 和基礎能力那一頁一樣算幾個能力；幾個合成一段混合練習是做的時候的事。陪襯的不算。 */
const skillCount = (blocks: readonly PlanBlock[]): number => new Set(blocks.flatMap((b) => (b.kind === 'mixed' ? b.skills : [b.skill]))).size;
const isDue = (b: PlanBlock): boolean => b.kind === 'mixed' || (b.kind === 'review' && !b.warm);
/** 有到期的也有新的時，寫出到期幾個，和基礎能力那一頁的數字對得起來。 */
function skillLine({ blocks, onlyNew }: Plan): string | null {
  const [all, due] = [skillCount(blocks), skillCount(blocks.filter(isDue))];
  if (all === 0) return null;
  if (due === 0 && !onlyNew) return `接著學基礎能力 ${all} 個`;
  return `基礎能力 ${all} 個${due > 0 && due < all ? `（到期 ${due} 個）` : ''}`;
}
/** 這一輪有什麼才寫什麼。 */
function introOf(plan: Plan | null): string {
  if (plan?.onlyNew) return '今天沒有到期的，接著學基礎能力。';
  if (!plan || plan.entries.length > 0) return `複習上次沒做對的題，和學過的單元${plan?.blocks.some(isDue) ? '、基礎能力' : ''}。`;
  return '複習學過的基礎能力。';
}
function Start({ plan, parts, skills, ready, minutes, again, onMinutes, onBegin }: { plan: Plan | null; parts: SkillParts | null; skills: SkillMap | null; ready: boolean; minutes: TutorDailyMinutes; again: boolean; onMinutes: (m: TutorDailyMinutes) => void; onBegin: () => void }) {
  const words = useWordCounts();
  const { cards } = useDueStudy(taiwanDay());
  const line = plan && [plan.questions > 0 ? `單元 ${plan.questions} 題` : null, skillLine(plan), words.due > 0 ? `單字 ${words.due} 個` : null, cards > 0 ? `國文字詞卡 ${cards} 張` : null].filter(Boolean).join('、');
  const about = plan ? aboutMinutes(plan.secs, minutes) : minutes;
  return (
    <>
      {!again && <p>{introOf(plan)}</p>}
      <p role="status" className="font-semibold" data-testid="today-line">
        {line ?? '準備題目中…'}
      </p>
      {plan && parts && skills && <parts.SharedNote blocks={plan.blocks} map={skills} />}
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
        <CardsButton cards={cards} />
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
/** 國文專區的字詞卡也一樣：有到期的才出現，在那裡複習。考試期間是 0。 */
const CardsButton = ({ cards, first = false }: { cards: number; first?: boolean }) => cards > 0 && (
  <Link to={CARDS} className={btn(first ? 'primary' : 'secondary', 'lg')}>
    複習國文字詞卡 {cards} 張
  </Link>
);
function WordsLine() {
  const words = useWordCounts();
  return words.due + words.reviewed > 0 ? <WordsButton due={words.due} reviewed={words.reviewed} /> : null;
}

/** 沒有到期的：第一天每個人都會看到。 */
function Nothing({ map, today, done, learn, skillDay, nameOf }: { map: ReturnType<typeof useRecords>; today: string; done: boolean; /** 做完之後還有新的基礎能力可以學。 */ learn: { minutes: number; onBegin: () => void } | null; skillDay: string | null; nameOf: (u: TutorUnitRef) => string | null }) {
  const next = reviewEntries(map, today)
    .filter((e) => e.due !== null && e.due > today)
    .sort((a, b) => a.due!.localeCompare(b.due!))[0];
  const { cards } = useDueStudy(today);
  /** 只剩字詞卡：先給那一顆，不可以說今天沒有要複習的。 */
  const only = cards > 0;
  // 基礎能力的更早：寫那一天。
  const basics = skillDay !== null && (!next || skillDay < next.due!);
  const day = basics ? skillDay : (next?.due ?? null);
  const name = basics ? '基礎能力' : next && nameOf(next.unit);
  return (
    <>
      <p>
        {only ? '今天還有國文字詞卡要複習。' : done ? '到期的都做完了。' : '今天沒有要複習的。'}
        {!only && (day ? `下一次是 ${dayLabel(day)}${name ? `，${name}` : ''}。` : `${lessonOpen() ? '上完課、' : ''}做完單元練習，或在單元頁按「排進複習」，隔天就會排進來。`)}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <CardsButton cards={cards} first />
        <Link to={REVIEW_PATH} className={btn(only ? 'secondary' : 'primary', 'lg')}>
          選一個單元
        </Link>
        {learn && (
          <button type="button" onClick={learn.onBegin} className={btn('secondary', 'lg')}>
            接著學基礎能力，約 {learn.minutes} 分鐘
          </button>
        )}
        {foundationOpen() && !learn && (
          <Link to={FOUNDATION_PATH} className={btn('secondary', 'lg')}>
            從基礎補起
          </Link>
        )}
        <WordsLine />
      </div>
    </>
  );
}

// ───────────────────────── 只確認一個單元 ─────────────────────────

function OneUnit({ param, onWorking }: { param: string; onWorking: OnWorking }) {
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
  return <UnitCheck catalog={catalog} unit={hit.ref} name={hit.unit.name} to={unitPath(hit.subject, hit.unit.code)} onWorking={onWorking} />;
}

function UnitCheck({ catalog, unit, name, to, onWorking }: { catalog: TutorCatalog; unit: TutorUnitRef; name: string; to: string; onWorking: OnWorking }) {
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
  useSession(!done, onWorking);
  const label = useMemo(() => unitLabel(catalog, unit, prefsOf(recordsNow()).math_track), [catalog, unit]);
  return (
    <div className="space-y-5">
      <p>
        只確認一個單元：<strong>{name}</strong>
      </p>
      {entry.early && !done && <p className={calloutCls}>{entry.early}</p>}
      {done ? (
        <>
          <Result done={{ tally, skills: null }} />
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
