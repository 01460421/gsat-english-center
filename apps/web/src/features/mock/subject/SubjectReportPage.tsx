/**
 * 各科模擬卷的成績單（/mock/subject/report/:attemptId）：自動批改與自評分開列，非選擇題都評好才有總分；
 * 各大題、各單元的得分，先補哪幾個單元，以及每一題的答案與解法。自評與改判存在這台裝置（store.ts 的 meta）。
 */
import { Check as CheckIcon, ChevronLeft, X } from 'lucide-react';
import { Suspense, use, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { Alert } from '../../../components/ui/Alert';
import { btn } from '../../../components/ui/buttons';
import { calloutCls } from '../../../components/ui/Card';
import { Check } from '../../../components/ui/Check';
import { DisclosureChevron } from '../../../components/ui/Disclosure';
import { ScrollRegion, tableCls, tdCls, thCls } from '../../../components/ui/Table';
import { forgetFailedLoads } from '../../../data/client';
import { loadUnitIndex, loadUnitMore, type UnitIndex, type UnitMore } from '../../../data/units';
import { APP_NAME } from '../../../modules';
import { DataErrorBoundary } from '../../exams/components/DataErrorBoundary';
import { questionAnchorId } from '../../exams/components/Questions';
import { formatDuration } from '../../exams/labels';
import { RedoLabel } from '../../exams/redo/RedoLabel';
import { InlineText } from '../../review/components';
import { AnswerInput } from '../../review/Quiz';
import { useStudyLock } from '../../study/owner';
import { foundationOpen } from '../../study/open';
import { practicePath, unitPath } from '../../tutor/paths';
import { loadRecord, parseRecord, type MockAttemptRecord } from '../storage';
import { loadPaperPage, type LoadedPaper, type MockQuestion } from './data';
import { AI_NOTE, mockPaperName, OWN_NOTE, subjectMockPath } from './names';
import { PaperSection, Reference } from './Questions';
import { acceptInUnit, canAccept, missedUnits, recordToUnits, unacceptInUnit } from './record';
import { answerOf, pointsText, scorePaper, tally, totalOf, weakest, type PaperScore, type QuestionScore, type UnitScore } from './score';
import { Solution } from './Solution';
import { loadMeta, loadSubjectHistory, paperOf, parseMeta, saveMeta, upsertSubjectHistory, type SubjectMeta } from './store';

const dateText = (iso: string): string => new Date(iso).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

type Update = (change: Partial<Pick<SubjectMeta, 'self' | 'accepted' | 'recorded'>>) => void;

const resultId = (label: string): string => `${questionAnchorId(label)}-r`;
/** 跳到還沒評的題：評完一題接著評下一題，不必自己往下找。 */
const ToUnmarked = ({ q, children }: { q: MockQuestion; children: string }) => (
  <a href={`#${resultId(q.label)}`} className={btn('link', 'sm')}>
    {children}：第 {q.n} 題
  </a>
);

/** 非選擇題：自己的作答、本站解答、逐項勾選。next 是下一題還沒評的。 */
function SelfCheck({ q, meta, update, answer, next }: { q: MockQuestion; meta: SubjectMeta; update: Update; answer: string; next: MockQuestion | null }) {
  const doneRef = useRef<HTMLParagraphElement>(null);
  const [pressed, setPressed] = useState(false);
  // 按鈕按完就換成這一行字：焦點跟過來，鍵盤才能接著到「下一題」。
  useEffect(() => {
    if (pressed) doneRef.current?.focus({ preventScroll: true });
  }, [pressed]);
  const mark = meta.self[q.label] ?? { on: [], done: false };
  const points = mark.on.reduce((n, i) => n + (q.selfPoints?.[i] ?? 0), 0);
  const set = (next: typeof mark) => update({ self: { ...meta.self, [q.label]: next } });
  return (
    <div className="mt-4 space-y-4">
      <div>
        <h4 className="font-semibold">你的作答</h4>
        {answer.trim() === '' ? <p className="text-muted">沒有打字。寫在紙上的話，拿出來對照。</p> : <p className="max-w-3xl break-words whitespace-pre-wrap">{answer}</p>}
      </div>
      <Solution item={q.item} />
      <fieldset className="min-w-0">
        <legend className="font-semibold">做到的項目打勾</legend>
        {(q.item.self_check ?? []).map((c, i) => (
          <Check
            key={i}
            checked={mark.on.includes(i)}
            onChange={(e) => set({ ...mark, on: e.target.checked ? [...mark.on, i].sort((a, b) => a - b) : mark.on.filter((x) => x !== i) })}
            label={
              <>
                <InlineText text={c} />
                <span className="ml-2 text-meta whitespace-nowrap text-muted tabular-nums">{(q.selfPoints?.[i] ?? 0) > 0 ? `${q.selfPoints![i]} 分` : '提醒，不計分'}</span>
              </>
            }
            labelClassName="items-start! py-2"
          />
        ))}
      </fieldset>
      <p className="max-w-3xl text-meta text-muted">這是本站的解答，不是官方評分標準。寫法不同但理由正確，可以自己判斷。</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {mark.done ? (
          <p ref={doneRef} tabIndex={-1} role="status" className="font-semibold outline-none">
            已評好：{points}／{q.points} 分<span className="font-normal text-muted">（還可以改勾）</span>
          </p>
        ) : (
          <button type="button"
            onClick={() => {
              set({ ...mark, done: true });
              setPressed(true);
            }}
            className={btn('secondary', 'md')}>
            這題評好了，得 {points}／{q.points} 分<span className="sr-only">：第 {q.n} 題</span>
          </button>
        )}
        {mark.done && next && <ToUnmarked q={next}>下一題還沒評的</ToUnmarked>}
      </div>
    </div>
  );
}

function AutoResult({ s, answer, name, accepted, onAccept }: { s: QuestionScore; answer: readonly string[]; name: string; accepted: boolean; onAccept: (on: boolean) => void }) {
  const { q, grade } = s;
  const right = grade.outcome === 'right';
  const [open, setOpen] = useState(!right);
  return (
    <>
      <AnswerInput item={q.item} n={q.n} name={name} answer={answer} done right={right} onAnswer={() => undefined} />
      {(accepted || (grade.outcome === 'wrong' && canAccept(q, answer))) && (
        <p className="mt-3 text-meta text-muted">
          {accepted ? '這題是你自己改成答對的。' : '寫法不同但意思一樣？'}
          <button type="button" onClick={() => onAccept(!accepted)} className={btn('link', 'sm', 'ml-1')}>
            {accepted ? '取消' : '算我答對'}
            <span className="sr-only">：第 {q.n} 題</span>
          </button>
        </p>
      )}
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group mt-4">
        <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-1 font-semibold [&::-webkit-details-marker]:hidden">
          <DisclosureChevron inline />
          答案與解法<span className="sr-only">：第 {q.n} 題</span>
        </summary>
        {open && (
          <div className="border-l-3 border-line-strong pl-4">
            <Solution item={q.item} />
          </div>
        )}
      </details>
    </>
  );
}

const OUTCOME_TEXT = { right: '答對', partial: '部分', wrong: '答錯', blank: '沒答', self: '自評' } as const;
function Outcome({ s }: { s: QuestionScore }) {
  const { outcome } = s.grade;
  const ok = outcome === 'right';
  const Icon = ok ? CheckIcon : X;
  if (outcome === 'self') return <span className="text-meta font-semibold tabular-nums">{s.final ? `自評 ${pointsText(s.earned)}／${s.q.points} 分` : '還沒評'}</span>;
  return (
    <span className={`inline-flex items-center gap-1 text-meta font-semibold tabular-nums ${ok ? 'text-ok' : 'text-bad'}`}>
      <Icon aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
      {OUTCOME_TEXT[outcome]}，{pointsText(s.earned)}／{s.q.points} 分
    </span>
  );
}

function Jump({ scores }: { scores: readonly QuestionScore[] }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="每題的結果">
      {scores.map((s) => {
        const { outcome } = s.grade;
        const tone = outcome === 'right' ? 'bg-ok-soft text-ok' : outcome === 'self' ? 'bg-surface-2 text-fg' : 'bg-bad-soft text-bad';
        return (
          <li key={s.q.label}>
            <a href={`#${resultId(s.q.label)}`} className={`inline-flex min-h-11 items-center gap-1 rounded-nav px-3 text-meta font-semibold tabular-nums underline-offset-2 hover:underline lg:min-h-9 ${tone}`}>
              <span className="sr-only">第 </span>
              {s.q.n}
              <span className="sr-only"> 題</span> {outcome === 'self' ? (s.final ? '已評' : '未評') : OUTCOME_TEXT[outcome]}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function Summary({ score, seen, record, fullScore, unmarked }: { unmarked: MockQuestion | null; score: PaperScore; seen: ReadonlySet<string>; record: MockAttemptRecord; fullScore: number }) {
  const total = totalOf(score);
  const fresh = tally(score.scores.filter((s) => !seen.has(s.q.label)));
  const freshTotal = totalOf(fresh);
  return (
    <section aria-label="分數" className={`${calloutCls} space-y-3`}>
      <dl className="grid gap-x-10 gap-y-3 sm:grid-cols-[auto_auto_1fr]">
        <div>
          <dt className="text-meta text-muted">自動批改</dt>
          <dd className="text-2xl font-extrabold tabular-nums">
            {pointsText(score.auto)}
            <span className="text-base font-semibold">／{pointsText(score.autoMax)} 分</span>
          </dd>
        </div>
        {score.selfCount > 0 && (
          <div>
            <dt className="text-meta text-muted">非選擇題自評</dt>
            <dd className="text-2xl font-extrabold tabular-nums">
              {score.selfDone === 0 ? '—' : pointsText(score.self)}
              <span className="text-base font-semibold">／{pointsText(score.selfMax)} 分</span>
            </dd>
          </div>
        )}
        <div>
          <dt className="text-meta text-muted">總分</dt>
          <dd role="status">
            {total === null ? (
              <span className="font-semibold">
                還有 {score.selfCount - score.selfDone} 題非選擇題沒評，評好才有總分
                {unmarked && <span className="block font-normal"><ToUnmarked q={unmarked}>去評分</ToUnmarked></span>}
              </span>
            ) : (
              <span className="text-2xl font-extrabold tabular-nums">
                {pointsText(total)}
                <span className="text-base font-semibold">／{fullScore} 分</span>
              </span>
            )}
          </dd>
        </div>
      </dl>
      <p className="text-meta text-muted">
        原始分數，不換算級分。用時 {formatDuration(record.attempt.elapsedSec)}
        {record.submitReason !== 'manual' && '（時間到自動交卷）'}。
      </p>
      {seen.size > 0 && (
        <p>
          開考前看過 {seen.size} 題。
          {fresh.count === 0
            ? '這份卷的題目都看過了，分數不能代表第一次寫的程度。'
            : `不含看過的題：自動批改 ${pointsText(fresh.auto)}／${pointsText(fresh.autoMax)} 分${fresh.selfCount === 0 ? '' : freshTotal === null ? '，非選擇題還沒評完' : `，加上自評共 ${pointsText(freshTotal)}／${pointsText(fresh.autoMax + fresh.selfMax)} 分`}。`}
        </p>
      )}
    </section>
  );
}

function Sections({ score }: { score: PaperScore }) {
  return (
    <section aria-labelledby="sm-sections">
      <h2 id="sm-sections" className="mb-2 text-section font-bold">
        各大題
      </h2>
      <ScrollRegion label="各大題的得分">
        <table className={tableCls}>
          <thead>
            <tr>
              {['大題', '自動批改', '自評'].map((h, i) => (
                <th key={h} scope="col" className={`${thCls} ${i === 0 ? 'pl-0' : 'text-right whitespace-nowrap'}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {score.sections.map((s) => (
              <tr key={s.id}>
                <th scope="row" className={`${tdCls} pl-0 font-normal`}>
                  {s.title}
                </th>
                <td className={`${tdCls} text-right whitespace-nowrap tabular-nums`}>{s.autoMax > 0 ? `${pointsText(s.auto)}／${pointsText(s.autoMax)}` : '—'}</td>
                <td className={`${tdCls} text-right whitespace-nowrap tabular-nums`}>{s.selfCount === 0 ? '—' : s.selfDone === 0 ? '還沒評' : `${pointsText(s.self)}／${pointsText(s.selfMax)}${s.selfDone < s.selfCount ? '（未評完）' : ''}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </section>
  );
}

interface UnitLink {
  name: string;
  to: string;
  subject: string;
  code: string;
}
/** 單元鍵 → 名稱與連結；共用單元留在考生這一科底下。清單裡沒有就不給連結。 */
function unitLink(index: UnitIndex | null, subject: string, unit: string): UnitLink | null {
  const [home = '', code = ''] = unit.split('/');
  for (const at of [subject, home]) {
    const found = index?.subjects.find((s) => s.code === at)?.units.find((u) => u.code === code);
    if (found) return { name: found.name, to: unitPath(at, code), subject: at, code };
  }
  return null;
}

function Units({ score, links }: { score: PaperScore; links: ReadonlyMap<string, UnitLink | null> }) {
  return (
    <section aria-labelledby="sm-units">
      <h2 id="sm-units" className="mb-2 text-section font-bold">
        各單元
      </h2>
      <ul className="divide-y divide-line">
        {score.units.map((u) => {
          const link = links.get(u.unit);
          return (
            <li key={u.unit} className="flex flex-wrap items-center justify-between gap-x-4 py-1.5">
              <span className="min-w-0">
                {link ? (
                  <Link to={link.to} className="inline-flex min-h-11 items-center underline lg:min-h-8">
                    {link.name}
                  </Link>
                ) : (
                  '其他'
                )}
                <span className="ml-2 text-meta text-muted">
                  {u.count} 題{u.count <= 2 && '，題數少，只供參考'}
                </span>
              </span>
              <span className="text-meta tabular-nums">{u.rate === null ? '還沒評' : `${pointsText(u.earned)}／${pointsText(u.max)} 分${u.selfDone < u.selfCount ? '（未評完）' : ''}`}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Basics({ more }: { more: Promise<UnitMore | null> }): ReactNode {
  const items = foundationOpen() ? (use(more)?.foundation ?? []).slice(0, 2) : [];
  return items.map((f) => (
    <Link key={f.to} to={f.to} className={btn('link', 'sm')}>
      先補基礎：{f.name}
    </Link>
  ));
}
/** 先補哪裡：失分比例最高的三個單元。 */
function Next({ units, links, missed }: { units: readonly UnitScore[]; links: ReadonlyMap<string, UnitLink | null>; missed: ReadonlySet<string> }) {
  const rows = units.flatMap((u) => {
    const link = links.get(u.unit);
    return link ? [{ u, link }] : [];
  });
  const key = rows.map((r) => r.link.to).join();
  const more = useMemo(() => rows.map(({ link }) => loadUnitMore(link.subject, link.code).catch(() => null)), [key]);
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="sm-next">
      <h2 id="sm-next" className="mb-1 text-section font-bold">
        先補這幾個單元
      </h2>
      <ul className="divide-y divide-line">
        {rows.map(({ u, link }, i) => (
          <li key={u.unit} className="py-2">
            <p className="font-semibold">{link.name}</p>
            <div className="flex flex-wrap items-center gap-x-4">
              <Link to={link.to} className={btn('link', 'sm')}>
                看重點<span className="sr-only">：{link.name}</span>
              </Link>
              {missed.has(u.unit) && (
                <Link to={practicePath(link.subject, link.code, 'mistakes=1')} className={btn('link', 'sm')}>
                  重做錯題<span className="sr-only">：{link.name}</span>
                </Link>
              )}
              <Suspense fallback={null}>
                <Basics more={more[i]!} />
              </Suspense>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Body({ paper, units, record, initial }: { paper: LoadedPaper; units: UnitIndex | null; record: MockAttemptRecord; initial: SubjectMeta }) {
  const [meta, setMeta] = useState(initial);
  const [stored, setStored] = useState(true);
  const lock = useStudyLock();
  const { answers } = record.attempt;
  const score = scorePaper(paper, answers, meta);
  const seen = new Set(meta.seen);
  const byLabel = new Map(score.scores.map((s) => [s.q.label, s]));
  const links = new Map(score.units.map((u) => [u.unit, unitLink(units, paper.file.subject, u.unit)]));
  // 記進單元錯題的：自動批改沒做對的題庫題。自評的題、專為這份卷寫的題不在裡面。
  const missed = meta.recorded ? missedUnits(score.scores) : new Set<string>();
  const unmarked = score.scores.filter((s) => s.grade.outcome === 'self' && !s.final).map((s) => s.q);
  const freshCount = paper.questions.filter((q) => q.fresh).length;

  const update: Update = (change) => {
    const next = { ...meta, ...change };
    setMeta(next);
    const s = scorePaper(paper, answers, next);
    const ok = saveMeta(record.id, next);
    setStored(upsertSubjectHistory({ id: record.id, paper: paper.file.id, version: next.edition, submittedAt: record.submittedAt ?? record.startedAt, auto: s.auto, autoMax: s.autoMax, self: s.self, selfMax: s.selfMax, selfDone: s.selfDone === s.selfCount }) && ok);
  };
  return (
    <div className="space-y-8">
      <Summary score={score} seen={seen} record={record} fullScore={paper.file.full_score} unmarked={unmarked[0] ?? null} />
      {!stored && (
        <Alert tone="error" role="status">
          自評沒有存起來：這個瀏覽器不能存資料。你可以繼續評，但關掉頁面後會不見。
        </Alert>
      )}
      {!meta.recorded && (
        <Alert title="這次的對錯沒有記到單元複習">
          <p>{lock ? '這台的學習紀錄屬於另一位使用者，或還在載入。' : '可能是這個瀏覽器不能存資料。'}成績單不受影響。</p>
          {lock === null && (
            <button type="button" onClick={() => update({ recorded: recordToUnits(score.scores) })} className={btn('secondary', 'sm', 'mt-2')}>
              再記一次
            </button>
          )}
        </Alert>
      )}
      <Next units={weakest(score.units)} links={links} missed={missed} />
      <Sections score={score} />
      <Units score={score} links={links} />
      <p className="text-meta text-muted">
        {missed.size > 0 && '自動批改沒做對的題，已照單元列進「單元複習」的錯題。'}
        {freshCount > 0 && `有 ${freshCount} 題是專為這份卷寫的，不在單元練習裡，只能在這裡看。`}
      </p>
      <section aria-labelledby="sm-items" className="space-y-6">
        <h2 id="sm-items" className="text-section font-bold">
          每一題
        </h2>
        <Jump scores={score.scores} />
        <Reference reference={paper.file.reference} />
        {paper.sections.map((section) => (
          <PaperSection
            key={section.id}
            section={section}
            inert
            accessory={(q) => <Outcome s={byLabel.get(q.label)!} />}
            body={(q) => {
              const s = byLabel.get(q.label)!;
              const answer = answerOf(answers, q.label);
              return q.selfPoints ? (
                <SelfCheck q={q} meta={meta} update={update} answer={answer[0] ?? ''} next={unmarked.find((x) => x.n > q.n) ?? unmarked.find((x) => x !== q) ?? null} />
              ) : (
                <AutoResult
                  key={s.grade.outcome} s={s} answer={answer} name={`r-${q.label}`} accepted={meta.accepted.includes(q.label)}
                  onAccept={(on) => {
                    if (on) acceptInUnit(q);
                    else unacceptInUnit(q);
                    update({ accepted: on ? [...meta.accepted, q.label] : meta.accepted.filter((l) => l !== q.label) });
                  }}
                />
              );
            }}
          />
        ))}
      </section>
    </div>
  );
}

function Loaded({ page, units, record, meta }: { page: ReturnType<typeof loadPaperPage>; units: Promise<UnitIndex | null>; record: MockAttemptRecord; meta: SubjectMeta | null }) {
  const { paper } = use(page);
  const index = use(units);
  if (paper && meta && meta.paper_sha === paper.file.paper_sha) return <Body paper={paper} units={index} record={record} initial={meta} />;
  const old = loadSubjectHistory().find((h) => h.id === record.id);
  return (
    <Alert title={paper ? '這份卷子後來更新過' : '這份卷子已經收回'}>
      <p>題目或配分改過，不能再對照每一題，只留下當時的分數。</p>
      {old && (
        <p className="mt-1 font-semibold tabular-nums">
          自動批改 {pointsText(old.auto)}／{pointsText(old.autoMax)} 分{old.selfMax > 0 && `，非選擇題自評 ${pointsText(old.self)}／${pointsText(old.selfMax)} 分${old.selfDone ? '' : '（沒有評完）'}`}
        </p>
      )}
    </Alert>
  );
}

/** 先讀這台裝置；存不進去的瀏覽器用交卷時放進網址狀態的那一份。 */
function useAttempt(id: string): { record: MockAttemptRecord; meta: SubjectMeta | null; stored: boolean } | null {
  const state: unknown = useLocation().state;
  return useMemo(() => {
    const record = id.startsWith('sm-') ? loadRecord(id) : null;
    if (record) return { record, meta: loadMeta(id), stored: true };
    if (typeof state !== 'object' || state === null || !('record' in state)) return null;
    const passed = parseRecord(state.record, id);
    return passed && { record: passed, meta: 'meta' in state ? parseMeta(state.meta) : null, stored: false };
  }, [id, state]);
}

export default function SubjectReportPage() {
  const { attemptId = '' } = useParams();
  const found = useAttempt(attemptId);
  const [retry, setRetry] = useState(0);
  const submitted = found?.record.status === 'submitted';
  const paperId = found ? paperOf(found.record) : '';
  const promises = useMemo(() => (submitted ? { page: loadPaperPage(paperId), units: loadUnitIndex().catch(() => null) } : null), [submitted, paperId, retry]);
  const title = submitted ? `${mockPaperName(paperId)}成績單` : found ? '這份模擬卷還在作答中' : '找不到這份成績單';
  return (
    <article className="space-y-6">
      <div>
        <title>{`${title}｜${APP_NAME}`}</title>
        <Link to="/mock" className={btn('link', 'sm', 'mb-1 gap-1')}>
          <ChevronLeft aria-hidden="true" className="size-4" />
          模擬考列表
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <h1 className="text-title lg:text-title-lg">
            {submitted ? (
              <>
                {/* 手機放不下一行時，從「成績單」前面斷，不留一個「單」字。 */}
                {mockPaperName(paperId)}
                <span className="whitespace-nowrap">成績單</span>
              </>
            ) : (
              title
            )}
          </h1>
          {/* 成績單很長：重寫的按鈕放在標題旁，不必捲到最下面。這次的成績留在模擬考列表。 */}
          {submitted && (
            <Link to={subjectMockPath(paperId)} className={btn('primary', 'sm')}>
              <RedoLabel />
            </Link>
          )}
        </div>
        {submitted && (
          <p className="mt-1 text-meta text-muted">
            {dateText(found.record.submittedAt ?? '')} 交卷・{OWN_NOTE}
            {AI_NOTE}
          </p>
        )}
      </div>
      {found && !found.stored && (
        <Alert tone="error" role="status">
          這個瀏覽器無法儲存成績單，離開這一頁之後就找不到了。可以先截圖保存。
        </Alert>
      )}
      {promises && found ? (
        <DataErrorBoundary
          key={retry}
          onRetry={() => {
            forgetFailedLoads();
            setRetry((n) => n + 1);
          }}
        >
          <Suspense
            fallback={
              <p role="status" className="min-h-dvh text-muted">
                成績單載入中…
              </p>
            }
          >
            <Loaded key={found.record.id} {...promises} record={found.record} meta={found.meta} />
          </Suspense>
        </DataErrorBoundary>
      ) : (
        <p className="text-muted">{found ? '交卷後才會有成績單。' : '紀錄只存在作答的那台裝置與瀏覽器，最多留 20 筆。換了裝置或清除了網站資料就找不到。'}</p>
      )}
      <nav aria-label="接下來" className="flex flex-wrap gap-2">
        {found && (
          <Link to={subjectMockPath(paperId)} className={btn('secondary', 'md')}>
            {submitted ? '再寫一次' : '繼續作答'}
          </Link>
        )}
        <Link to="/mock" className={btn('ghost', 'md')}>
          回模擬考列表
        </Link>
      </nav>
    </article>
  );
}
