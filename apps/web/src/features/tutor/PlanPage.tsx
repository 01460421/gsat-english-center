/** 讀書計畫（docs/design/tutor.md §7.2）：只選每天幾分鐘就排好；其他都有預設、都能改。規則在 plan.ts。 */
import {
  TUTOR_PLAN_MINUTES,
  TUTOR_SUBJECTS,
  TUTOR_SUBJECT_CODES,
  tutorUnitKey,
  type TutorCatalog,
  type TutorPlan,
  type TutorPlanInput,
  type TutorPlanTask,
  type TutorPrefs,
  type TutorRecord,
  type TutorSubject,
} from '@gsat/shared';
import { use, useId, useState } from 'react';
import { Link } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { calloutCls, Section } from '../../components/ui/Card';
import { checkInputCls } from '../../components/ui/Check';
import { Disclosure } from '../../components/ui/Disclosure';
import { fieldCls, labelCls } from '../../components/ui/fields';
import { ChoiceChip } from '../../components/ui/Tabs';
import { Select } from '../../components/ui/Field';
import { loadTutorCatalog } from '../../data/units';
import { allEntries, entryOfRef, statusIn } from './catalog';
import { REVIEW_PATH } from './paths';
import { ExamChoice } from '../study/ExamChoice';
import { examOf } from '../study/examDate';
import { ClosedPage } from '../study/ClosedPage';
import { planOpen } from '../study/open';
import { LoadBoundary } from './components/Boundary';
import { Shell } from './components/Shell';
import { addDays, dayLabel, daysBetween, taiwanDay, WEEKDAYS } from './day';
import { buildPlan, PAPER_SUBJECTS, planUnits, toggleTask } from './plan';
import { taskText } from './taskText';
import { getOf, prefsOf, useRecords, writePrefs, writeRecord } from './store';

/** 一天排了幾分鐘。 */
export const dayMinutes = (tasks: readonly TutorPlanTask[]): number => tasks.reduce((n, t) => n + t.minutes, 0);
/** 計畫是為哪一個考試排的；兩種科目都有時照現在選的算。 */
export function planExam(plan: TutorPlan, prefer: 'gsat' | 'ast'): 'gsat' | 'ast' {
  const exams = plan.input.subjects.map((s) => TUTOR_SUBJECTS[s].exam);
  return exams.length === 0 || exams.includes(prefer) ? prefer : exams[0]!;
}
const EXAM_LABELS = { gsat: '學測', ast: '分科測驗' } as const;

const hasReady = (c: TutorCatalog, s: TutorSubject): boolean => c.subjects.some((x) => x.subject === s && x.units.some((u) => u.ready));
/** 沒有選過時的預設：學測五科（數學看選過的分卷），分科五科。 */
export function defaultSubjects(c: TutorCatalog, prefs: TutorPrefs): TutorSubject[] {
  const want: TutorSubject[] = prefs.exam === 'ast' ? ['mj', 'ph', 'ch', 'bi'] : ['en', 'zh', prefs.math_track ?? 'ma', 'so', 'ns'];
  return want.filter((s) => hasReady(c, s));
}

export default function PlanPage() {
  if (!planOpen()) return <ClosedPage title="讀書計畫" to={REVIEW_PATH} label="看全部單元">可以先自己選單元。做過的單元和錯題，到了該複習的日子會出現在「今天的複習」。</ClosedPage>;
  return (
    <Shell title="讀書計畫" back={{ to: REVIEW_PATH, label: '單元複習' }}>
      <ExamChoice />
      <LoadBoundary loading="讀取計畫中…" back={{ to: REVIEW_PATH, label: '回到單元清單' }}>
        <Body />
      </LoadBoundary>
    </Shell>
  );
}

/** 重排之後，今天已經打勾的同一項仍然是打勾的。 */
export function rebuild(input: TutorPlanInput, old: TutorPlan | null, today: string, c: TutorCatalog, map: ReadonlyMap<string, TutorRecord>): TutorPlan {
  const plan = buildPlan(input, today, planUnits(c, input.subjects, (u) => statusIn(map, u)));
  const done = new Set((old?.days.find((d) => d.date === today)?.tasks ?? []).filter((t) => t.done).map((t) => `${t.kind} ${t.unit ? tutorUnitKey(t.unit) : t.subject}`));
  return { ...plan, days: plan.days.map((d) => (d.date !== today ? d : { ...d, tasks: d.tasks.map((t) => (done.has(`${t.kind} ${t.unit ? tutorUnitKey(t.unit) : t.subject}`) ? { ...t, done: true } : t)) })) };
}

/** 讀書計畫排到哪一天：明天以後才開始的考試，沒選就不猜。 */
const examFirst = (prefs: TutorPrefs, today: string): string | null => {
  const first = examOf(prefs, today)?.first ?? null;
  return first !== null && first > today ? first : null;
};

function Body() {
  const catalog = use(loadTutorCatalog());
  const map = useRecords();
  const today = taiwanDay();
  const prefs = prefsOf(map);
  const plan = getOf(map, 'plan', 'me');
  const exam = prefs.exam ?? 'gsat';
  const [askDate, setAskDate] = useState('');
  const dateId = useId();

  const examDate = plan && plan.input.exam_date > today ? plan.input.exam_date : examFirst(prefs, today);
  const save = (input: TutorPlanInput) => writeRecord('plan', 'me', rebuild(input, plan, today, catalog, map));
  const base: TutorPlanInput = plan ? { ...plan.input, exam_date: examDate ?? plan.input.exam_date } : { minutes: 45, exam_date: examDate ?? '', rest_days: [], paper_day: 6, subjects: defaultSubjects(catalog, prefs), units: [], focus: [] };

  if (!examDate) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (askDate > today) writePrefs({ exam_date: askDate });
        }}
        className="max-w-sm space-y-4"
      >
        <p>先填考試的第一天，計畫會排到前一天。</p>
        <div>
          <label htmlFor={dateId} className={labelCls}>
            考試日
          </label>
          <input id={dateId} type="date" min={addDays(today, 1)} required value={askDate} onChange={(e) => setAskDate(e.target.value)} className={fieldCls} />
        </div>
        <button type="submit" className={btn('primary', 'lg')}>
          下一步
        </button>
      </form>
    );
  }
  const now = plan?.days.find((d) => d.date === today);
  return (
    <div className="space-y-8">
      <fieldset>
        <legend className="mb-2 font-bold">每天讀幾分鐘？</legend>
        <div className="flex flex-wrap gap-2">
          {TUTOR_PLAN_MINUTES.map((m) => (
            <ChoiceChip key={m} name="plan-minutes" checked={plan?.input.minutes === m} onChange={() => save({ ...base, minutes: m })}>
              {m} 分鐘
            </ChoiceChip>
          ))}
        </div>
        <p className="mt-2 text-meta text-muted">
          考試第一天 {dayLabel(examDate)}，還有 {daysBetween(today, examDate)} 天。
        </p>
      </fieldset>
      {plan && exam !== planExam(plan, exam) && <ExamChanged plan={plan} exam={exam} today={today} known={examFirst(prefs, today)} onRebuild={(date) => save({ ...plan.input, exam_date: date, subjects: defaultSubjects(catalog, prefs), units: [] })} />}
      {plan && (
        <>
          {now ? (
            <Section title={`今天，${dayLabel(today)}`}>
              {now.tasks.length > 0 && <p className="text-meta text-muted tabular-nums">共 {dayMinutes(now.tasks)} 分鐘</p>}
              <Tasks catalog={catalog} plan={plan} tasks={now.tasks} map={map} />
            </Section>
          ) : (
            <p>這份計畫沒有排到今天，按「重新安排」從今天重排。</p>
          )}
          <Upcoming catalog={catalog} plan={plan} today={today} map={map} />
          <Section title="調整計畫">
            <button type="button" onClick={() => save(base)} className={btn('secondary', 'lg')}>
              重新安排
            </button>
            <p className="mt-1 text-meta text-muted">從今天重排。前幾天沒做完的不會累積。</p>
            <Disclosure summary="改考試日、科目、休息日" className="mt-3">
              <Options catalog={catalog} input={base} today={today} onChange={save} />
            </Disclosure>
            {plan.left_out.length > 0 && (
              <Disclosure summary={`時間不夠，沒有排進去的 ${plan.left_out.length} 個單元`}>
                <p className="text-meta text-muted">先做上面的。想先讀其中一個，在「想先排的單元」選它。</p>
                <ul className="mt-2 list-disc pb-3 pl-5 lg:columns-2">
                  {plan.left_out.map((u) => {
                    const e = entryOfRef(catalog, u);
                    return e && <li key={tutorUnitKey(u)}>{`${TUTOR_SUBJECTS[e.subject].label}・${e.unit.name}`}</li>;
                  })}
                </ul>
              </Disclosure>
            )}
          </Section>
        </>
      )}
    </div>
  );
}

/** 換了考試，計畫還是舊的：說清楚，日期還不知道就在這裡填。 */
function ExamChanged({ plan, exam, today, known, onRebuild }: { plan: TutorPlan; exam: 'gsat' | 'ast'; today: string; known: string | null; onRebuild: (date: string) => void }) {
  const id = useId();
  const [date, setDate] = useState(known ?? '');
  return (
    <section aria-labelledby={`${id}-t`} className={calloutCls}>
      <h2 id={`${id}-t`} className="text-card font-bold">
        你的計畫還是{EXAM_LABELS[planExam(plan, exam)]}的
      </h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (date <= today) return;
          writePrefs({ exam_date: date });
          onRebuild(date);
        }}
        className="mt-2 space-y-3"
      >
        <p>現在準備的是{EXAM_LABELS[exam]}。重排會換成{EXAM_LABELS[exam]}的科目，進度都會留著。</p>
        <div className="max-w-xs">
          <label htmlFor={`${id}-d`} className={labelCls}>
            {EXAM_LABELS[exam]}第一天
          </label>
          <input id={`${id}-d`} type="date" min={addDays(today, 1)} required value={date} onChange={(e) => setDate(e.target.value)} className={fieldCls} />
        </div>
        <button type="submit" className={btn('primary', 'lg')}>
          重排成{EXAM_LABELS[exam]}的計畫
        </button>
      </form>
    </section>
  );
}

function Tasks({ catalog, plan, tasks, map }: { catalog: TutorCatalog; plan: TutorPlan; tasks: readonly TutorPlanTask[]; map: ReadonlyMap<string, TutorRecord> }) {
  if (tasks.length === 0) return <p className="text-muted">今天休息。</p>;
  return (
    <ul className="divide-y divide-line">
      {tasks.map((t) => {
        const text = taskText(catalog, t, map);
        return (
          <li key={t.id} className="flex items-start gap-3 py-3">
            <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center">
              <input type="checkbox" checked={t.done} aria-label={`做完了：${text.title}`} onChange={() => writeRecord('plan', 'me', toggleTask(plan, t.id))} className={checkInputCls} />
            </label>
            <span className="min-w-0 flex-1 pt-1.5">
              <Link to={text.to} className={`font-bold underline decoration-line-strong underline-offset-4 hover:decoration-fg ${t.done ? 'text-muted line-through' : ''}`}>
                {text.title}
              </Link>
              {text.note && <span className="block text-meta text-muted">{text.note}</span>}
            </span>
            <span className="shrink-0 pt-2 text-meta text-muted tabular-nums">{t.minutes} 分鐘</span>
          </li>
        );
      })}
    </ul>
  );
}

function Upcoming({ catalog, plan, today, map }: { catalog: TutorCatalog; plan: TutorPlan; today: string; map: ReadonlyMap<string, TutorRecord> }) {
  const [all, setAll] = useState(false);
  const rest = plan.days.filter((d) => d.date > today);
  if (rest.length === 0) return null;
  const shown = all ? rest : rest.slice(0, 6);
  return (
    <Section title="接下來">
      <ol className="divide-y divide-line">
        {shown.map((d) => (
          <li key={d.date} className="py-3 sm:flex sm:gap-4">
            <p className="font-semibold sm:w-40 sm:shrink-0">
              {dayLabel(d.date)}
              {d.tasks.length > 0 && <span className="ml-2 text-meta font-normal text-muted tabular-nums sm:ml-0 sm:block">共 {dayMinutes(d.tasks)} 分鐘</span>}
            </p>
            {d.tasks.length === 0 ? (
              <p className="text-muted">休息</p>
            ) : (
              <ul className="min-w-0 flex-1">
                {d.tasks.map((t) => (
                  <li key={t.id} className="flex justify-between gap-3">
                    <span className="min-w-0">{taskText(catalog, t, map).title}</span>
                    <span className="shrink-0 text-meta text-muted tabular-nums">{t.minutes} 分</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      {!all && rest.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className={btn('link', 'md')}>
          看到考前（還有 {rest.length - shown.length} 天）
        </button>
      )}
    </Section>
  );
}

function Options({ catalog, input, today, onChange }: { catalog: TutorCatalog; input: TutorPlanInput; today: string; onChange: (i: TutorPlanInput) => void }) {
  const id = useId();
  const toggle = <T,>(list: readonly T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const units = allEntries(catalog).filter((e) => e.unit.ready && input.subjects.includes(e.subject));
  const chosen = new Set(input.units.map(tutorUnitKey));
  return (
    <div className="space-y-5 py-2">
      <div className="max-w-xs">
        <label htmlFor={`${id}-d`} className={labelCls}>
          考試第一天
        </label>
        <input
          id={`${id}-d`}
          type="date"
          min={addDays(today, 1)}
          value={input.exam_date}
          onChange={(e) => {
            if (e.target.value <= today) return;
            writePrefs({ exam_date: e.target.value });
            onChange({ ...input, exam_date: e.target.value });
          }}
          className={fieldCls}
        />
      </div>
      <fieldset>
        <legend className={labelCls}>要讀的科目</legend>
        <div className="flex flex-wrap gap-2">
          {TUTOR_SUBJECT_CODES.filter((s) => hasReady(catalog, s)).map((s) => (
            <ChoiceChip
              key={s}
              type="checkbox"
              checked={input.subjects.includes(s)}
              // 至少留一科。
              disabled={input.subjects.length === 1 && input.subjects[0] === s}
              onChange={() => onChange({ ...input, subjects: toggle(input.subjects, s) })}
            >
              {TUTOR_SUBJECTS[s].label}
            </ChoiceChip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className={labelCls}>休息日</legend>
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map((w, i) => (
            <ChoiceChip key={w} type="checkbox" checked={input.rest_days.includes(i)} disabled={!input.rest_days.includes(i) && input.rest_days.length === 6} onChange={() => onChange({ ...input, rest_days: toggle(input.rest_days, i) })}>
              週{w}
            </ChoiceChip>
          ))}
        </div>
      </fieldset>
      {input.subjects.some((s) => PAPER_SUBJECTS.includes(s)) && (
        <div className="max-w-xs">
          <label htmlFor={`${id}-p`} className={labelCls}>
            做整份歷屆試題
          </label>
          <Select id={`${id}-p`} value={input.paper_day ?? ''} onChange={(e) => onChange({ ...input, paper_day: e.target.value === '' ? null : Number(e.target.value) })}>
            <option value="">不排</option>
            {WEEKDAYS.map((w, i) => (
              <option key={w} value={i}>
                每週{w}
              </option>
            ))}
          </Select>
        </div>
      )}
      <div className="max-w-md">
        <label htmlFor={`${id}-u`} className={labelCls}>
          想先排的單元
        </label>
        <Select
          id={`${id}-u`}
          value=""
          onChange={(e) => {
            const hit = units.find((u) => tutorUnitKey(u.ref) === e.target.value);
            if (hit && input.units.length < 30) onChange({ ...input, units: [...input.units, hit.ref] });
          }}
        >
          <option value="">加一個單元</option>
          {units
            .filter((u) => !chosen.has(tutorUnitKey(u.ref)))
            .map((u) => (
              <option key={`${u.subject}/${u.unit.code}`} value={tutorUnitKey(u.ref)}>
                {TUTOR_SUBJECTS[u.subject].label}・{u.unit.name}
              </option>
            ))}
        </Select>
        {input.units.length > 0 && (
          <ul className="mt-2 divide-y divide-line">
            {input.units.map((u) => {
              const name = entryOfRef(catalog, u)?.unit.name ?? u.unit;
              return (
                <li key={tutorUnitKey(u)} className="flex items-center justify-between gap-2 py-1">
                  {name}
                  <button type="button" aria-label={`不先排 ${name}`} onClick={() => onChange({ ...input, units: input.units.filter((x) => tutorUnitKey(x) !== tutorUnitKey(u)) })} className={btn('ghost', 'sm')}>
                    移除
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
