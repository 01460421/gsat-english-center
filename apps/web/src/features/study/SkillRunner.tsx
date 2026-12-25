/**
 * 今天的複習裡基礎能力的那幾段（docs/design/one-study.md §3.4）：複習、混合、短課、確認，一段接一段。
 * 每題作答當下就存，重新整理停在同一題；先載好再開始，之後斷網也做得完。
 */
import type { TutorDailyMinutes } from '@gsat/shared';
import type { SkillId } from '@gsat/shared/foundation';
import { hardShaky, statusOf, type PlanBlock } from '@gsat/shared/foundation/engine';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { btn, buttonRowCls } from '../../components/ui/buttons';
import { Row, Rows, rowsGroupCls, Section } from '../../components/ui/Card';
import { Disclosure } from '../../components/ui/Disclosure';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { dataErrorMessage, forgetFailedLoads } from '../../data/client';
import { DrillRunner } from '../foundation/components/DrillRunner';
import { Example, Faded, LessonBody } from '../foundation/components/Lesson';
import { StatusBadge } from '../foundation/components/Shell';
import { loadSkill, loadSkillsFully, skillPath, type SkillMap } from '../foundation/data';
import { blockTitle, liveSession, newSession, nextBlock, skillsOf, summarizeDay, type DaySummary } from '../foundation/day';
import { nameList } from '../foundation/next';
import { clockNow, foundationState, saveSession, useFoundation, type DaySession } from '../foundation/store';
import { recordFaded } from '../foundation/words';
import { TODAY_PATH } from '../tutor/paths';

export interface SkillRunnerProps {
  blocks: readonly PlanBlock[];
  map: SkillMap;
  minutes: TutorDailyMinutes;
  /** 做完，或學生先停在這裡。null：每一段都不用做了（別的分頁剛做完），或沒載到而跳過。 */
  onFinish: (session: DaySession | null) => void;
}
export function SkillRunner({ blocks, map, minutes, onFinish }: SkillRunnerProps) {
  // 重新整理、去補先備再回來：接著存著的那一段；其餘照這一輪排的開始。
  const [session, setSession] = useState<DaySession | null>(() => {
    const live = liveSession(foundationState().session, clockNow().today);
    return live && live.blocks.every((b) => skillsOf(b).every((id) => map.skills.has(id))) ? live : newSession(blocks, minutes);
  });
  const [ready, setReady] = useState<'no' | 'some' | 'all'>('no');
  const started = useRef(false);
  const finish = useRef(onFinish);
  useEffect(() => {
    finish.current = onFinish;
  });
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (session) saveSession(session);
    else finish.current(null);
  }, [session]);
  const change = useCallback((s: DaySession): void => {
    setSession(s);
    saveSession(s);
  }, []);
  const end = (s: DaySession | null): void => {
    saveSession(null);
    onFinish(s);
  };
  if (!session) return null;
  if (ready === 'no') return <Prepare skills={session.blocks.slice(session.at).flatMap(skillsOf)} onReady={(all) => setReady(all ? 'all' : 'some')} onSkip={() => end(session.done.length > 0 ? session : null)} />;
  return <Running session={session} map={map} offline={ready === 'all'} onChange={change} onDone={end} />;
}

/** 共同能力不是學生自己選的，排到時說一聲為什麼。 */
export function SharedNote({ blocks, map }: { blocks: readonly PlanBlock[]; map: SkillMap }) {
  const names = [...new Set(blocks.flatMap(skillsOf))].flatMap((id) => (map.skills.get(id)?.subject === 'common' ? [map.skills.get(id)!.name] : []));
  return names.length > 0 ? <p className="text-meta text-muted">{nameList(names)}每一科都會用到，所以也排進來。</p> : null;
}

/** 整輪先載好才進入。失敗時說清楚，可以再試。 */
function Prepare({ skills, onReady, onSkip }: { skills: readonly SkillId[]; onReady: (all: boolean) => void; onSkip: () => void }) {
  const [error, setError] = useState<unknown>(null);
  const [tries, setTries] = useState(0);
  const list = useRef(skills);
  const done = useRef(onReady);
  useEffect(() => {
    let stop = false;
    loadSkillsFully(list.current).then(
      (all) => !stop && done.current(all),
      (e: unknown) => !stop && setError(e),
    );
    return () => {
      stop = true;
    };
  }, [tries]);
  if (error !== null)
    return (
      <Alert tone="error" role="alert" title="基礎能力這次沒有載入">
        <p>{dataErrorMessage(error)}你的進度都還在。</p>
        <div className={`${buttonRowCls} mt-2`}>
        <button
          type="button"
          onClick={() => {
            forgetFailedLoads();
            setError(null);
            setTries((n) => n + 1);
          }}
          className={btn('secondary', 'sm')}
        >
          再試一次
        </button>
        <button type="button" onClick={onSkip} className={btn('ghost', 'sm')}>
          先跳過基礎能力
        </button>
        </div>
      </Alert>
    );
  return (
    <p role="status" className="py-8 text-muted">
      基礎能力載入中…
    </p>
  );
}

function Running({ session, map, offline, onChange, onDone }: { session: DaySession; map: SkillMap; offline: boolean; onChange: (s: DaySession) => void; onDone: (s: DaySession) => void }) {
  const navigate = useNavigate();
  const block = session.blocks[session.at]!;
  const latest = useRef(session);
  latest.current = session;
  const save = useCallback(
    (patch: Partial<DaySession>): void => {
      latest.current = { ...latest.current, ...patch };
      onChange(latest.current);
    },
    [onChange],
  );
  const advance = (): void => {
    const next = nextBlock(latest.current);
    if (next.at >= next.blocks.length) onDone(next);
    else save(next);
  };
  const answered = session.done.length;
  /** 複習兩題都錯時會多一題：總數跟著長，不會出現「第 9 題，共 8 題」。 */
  const count = (n: number) => `第 ${n} 題，共 ${Math.max(session.total, n)} 題`;
  /** 補一步對完答案後進度已經存成 done，說明還留在畫面上。 */
  const [kept, setKept] = useState(-1);
  const view = session.stage === 'done' && kept === session.at ? 'faded' : session.stage;
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // 一段接一段，前面那顆按鈕已經不在畫面上：焦點移到標題。
    top.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [session.at, view]);
  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <span className="shrink-0 text-meta text-muted tabular-nums">
          基礎能力 第 {session.at + 1}／{session.blocks.length} 段
        </span>
        <ProgressBar value={answered} max={Math.max(session.total, answered)} label="基礎能力的進度" className="max-w-48 flex-1" />
      </div>
      <h2 ref={top} tabIndex={-1} className="mb-5 text-section font-bold text-balance outline-none">
        {blockTitle(block, map)}
      </h2>
      {session.stage === 'lesson' && block.kind === 'lesson' && <LessonPart id={block.skill} onNext={() => save({ stage: 'faded' })} />}
      {view === 'faded' && block.kind === 'lesson' && (
        <FadedPart
          id={block.skill}
          note={count(answered + (session.stage === 'faded' ? 1 : 0))}
          onAnswer={(o) => {
            setKept(session.at);
            recordFaded(block.skill, o, true);
            save({ done: [...latest.current.done, { id: block.skill, correct: o.correct, hints: o.hints }], stage: 'done' });
          }}
          onNext={advance}
        />
      )}
      {view === 'done' && <Resumed onNext={advance} />}
      {session.stage === 'drill' && session.drill && (
        <DrillRunner
          key={`${session.at}-${session.drill.seed}`}
          drill={session.drill}
          map={map}
          prefer={session.minutes === 5 ? 'tap' : undefined}
          hideName={block.kind === 'mixed'}
          onChange={(drill) => save({ drill })}
          onTurn={(id, o) => save({ done: [...latest.current.done, { id, correct: o.correct, hints: o.hints }] })}
          onDone={advance}
          onPrereq={(need) => navigate(`${skillPath(need)}?back=${encodeURIComponent(TODAY_PATH)}`)}
          progress={(at) => count(answered + (at < session.drill!.turns.length ? 0 : 1))}
        />
      )}
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3">
        <button type="button" onClick={() => onDone(session)} className={btn('link', 'sm')}>
          先做到這裡
        </button>
        {offline && <span className="text-meta text-muted">都載好了，可以離線做完</span>}
      </div>
    </div>
  );
}
function LessonPart({ id, onNext }: { id: SkillId; onNext: () => void }) {
  const { file } = use(loadSkill(id));
  return (
    <div className="space-y-6">
      <LessonBody file={file} />
      <Section title="例題" level={3}>
        <Example file={file} />
      </Section>
      <button type="button" onClick={onNext} className={btn('primary', 'lg', 'max-sm:w-full')}>
        看完了，換我補一步
      </button>
    </div>
  );
}
function FadedPart({ id, note, onAnswer, onNext }: { id: SkillId; note: string; onAnswer: Parameters<typeof Faded>[0]['onAnswer']; onNext: () => void }) {
  const { file } = use(loadSkill(id));
  return (
    <>
      <p className="mb-3 text-meta text-muted">{note}</p>
      <Disclosure summary="回頭看短課和例題" variant="inline" className="mb-4 max-w-3xl">
        <div className="space-y-6 border-b border-line pt-2 pb-6">
          <LessonBody file={file} />
          <Example file={file} />
        </div>
      </Disclosure>
      <Faded file={file} onAnswer={onAnswer} onNext={onNext} nextLabel="下一步" />
    </>
  );
}
/** 對完答案後關掉再打開：這一塊已經算完，直接往下。 */
function Resumed({ onNext }: { onNext: () => void }) {
  return (
    <button type="button" onClick={onNext} className={btn('primary', 'lg')}>
      接著做
    </button>
  );
}

/** 做了什麼、哪些往前了。只在有做題時出現。 */
export interface SkillSummary extends DaySummary {
  touched: SkillId[];
}
export const summarize = (s: DaySession): SkillSummary => ({ ...summarizeDay(s, foundationState().rows), touched: [...new Set(s.done.map((t) => t.id))] });

function upLine(name: string, status: DaySummary['up'][number]['status']): string {
  if (status === 'today') return `「${name}」今天學起來了，之後換幾題再確認。`;
  if (status === 'solid' || status === 'precram') return `「${name}」熟了。`;
  if (status === 'kept') return `「${name}」記牢了。`;
  return `「${name}」往前了一步。`;
}
export function SkillResult({ summary, map }: { summary: SkillSummary; map: SkillMap }) {
  const { rows } = useFoundation();
  const name = (id: SkillId): string => map.skills.get(id)?.name ?? '';
  const shaky = summary.touched.filter((id) => hardShaky(rows.get(id)));
  return (
    <div className="mt-3">
      {summary.up.map((u) => (
        <p key={u.id}>{upLine(name(u.id), u.status)}</p>
      ))}
      {shaky.length > 0 && <p>{nameList(shaky.map(name))}基本的題穩了，比較難的還沒，之後的複習會先出那一種。</p>}
      <p className={`${rowsGroupCls} mt-3`}>做到的基礎能力</p>
      <Rows>
        {summary.touched.flatMap((id) => (map.skills.has(id) ? [<Row key={id} to={`${skillPath(id)}?back=${encodeURIComponent(TODAY_PATH)}`} title={name(id)} end={<StatusBadge status={statusOf(rows.get(id))} />} />] : []))}
      </Rows>
    </div>
  );
}
