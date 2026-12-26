/**
 * 作答前後的畫面：開始畫面（選模式與時間）、交卷結果、出處標示。
 */
import { ExternalLink } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { SECTION_TYPE_LABELS, iterateQuestions, type Exam } from '../../../data/exams';
import { PaperHints } from '../../foundation/hints';
import { useAttemptSelector } from '../AttemptContext';
import type { AttemptMode } from '../attempt';
import { formatDuration } from '../labels';
import { useAiGradingOpen } from './AiGrading';
import { formatPercent, formatPoints, isMissed, scoreExam } from '../scoring';
import { sectionAnchorId } from './Paper';
import { EarlierAttempts, ResultHeading, useClearWarning, type Redo } from '../redo/RedoParts';
import { btn } from '../../../components/ui/buttons';
import { numberFieldCls } from '../../../components/ui/fields';
import { choiceDotCls, choiceListCls, optionCardTopCls } from '../../../components/ui/Check';
import { calloutCls } from '../../../components/ui/Card';

/** 考卷的大題結構（開始畫面與列表卡片用）。 */
export function SectionStructure({ exam }: { exam: Pick<Exam, 'sections'> }) {
  return (
    <ul className="grid grid-cols-1 gap-x-10 sm:grid-cols-2 lg:grid-cols-1">
      {exam.sections.map((s) => {
        const count = s.groups.reduce((acc, g) => acc + g.questions.length, 0);
        return (
          <li key={s.id} className="flex min-h-11 items-center justify-between gap-3 border-b border-line">
            <span>{SECTION_TYPE_LABELS[s.type]}</span>
            <span className="text-meta text-muted tabular-nums">
              {count} 題{s.points_total !== null ? `・${s.points_total} 分` : ''}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function SetupPanel({ exam, onStart }: { exam: Exam; onStart: (mode: AttemptMode, timeLimitSec: number | null) => void }) {
  const name = useId();
  const minutesId = useId();
  const defaultMinutes = exam.time_minutes ?? 100;
  const [mode, setMode] = useState<AttemptMode>('practice');
  const [minutes, setMinutes] = useState(String(defaultMinutes));
  const parsed = Number(minutes);
  const validMinutes = Number.isInteger(parsed) && parsed >= 1 && parsed <= 300;

  const options: { value: AttemptMode; label: string; hint: string }[] = [
    { value: 'practice', label: '練習模式', hint: '每題作答後可以立刻看答案、全國答對率與選項分布。不限時間。' },
    {
      value: 'exam',
      label: '考試模式',
      hint: `倒數計時（預設 ${defaultMinutes} 分鐘，與${exam.time_minutes === null ? '現行學測' : '當年考試'}相同），交卷後才顯示答案與分數；時間到自動交卷。`,
    },
  ];

  return (
    <section aria-labelledby={`${name}-title`} className="pb-2">
      <h2 id={`${name}-title`} className="text-section font-bold">
        選擇作答方式
      </h2>
      <form
        className="mt-3 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === 'exam' && !validMinutes) return;
          onStart(mode, mode === 'exam' ? parsed * 60 : null);
        }}
      >
        <fieldset>
          <legend className="sr-only">作答方式</legend>
          <div className={`${choiceListCls} max-w-xl lg:max-w-none`}>
            {options.map((opt) => (
              <label
                key={opt.value}
                className={optionCardTopCls}
              >
                <input
                  type="radio"
                  name={name}
                  value={opt.value}
                  checked={mode === opt.value}
                  onChange={() => setMode(opt.value)}
                  className={`${choiceDotCls} mt-0.5`}
                />
                <span>
                  <span className="block font-bold">{opt.label}</span>
                  <span className="mt-0.5 block text-meta text-muted">{opt.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {mode === 'exam' && (
          <div>
            <label htmlFor={minutesId} className="block text-meta font-semibold">
              作答時間（分鐘）
            </label>
            <input
              id={minutesId}
              type="number"
              inputMode="numeric"
              min={1}
              max={300}
              value={minutes}
              onChange={(e) => setMinutes(e.currentTarget.value)}
              aria-invalid={!validMinutes}
              aria-describedby={`${minutesId}-hint`}
              className={`${numberFieldCls} mt-1`}
            />
            <p id={`${minutesId}-hint`} className={`mt-1 text-xs ${validMinutes ? 'text-muted' : 'text-bad'}`}>
              {validMinutes ? `題本規定 ${exam.time_minutes ?? '—'} 分鐘。` : '請輸入 1 到 300 之間的整數。'}
            </p>
          </div>
        )}
        <button type="submit" className={btn('primary', 'lg', 'w-full sm:w-auto')}>
          開始作答
        </button>
        <p className="max-w-3xl text-meta text-muted">
          作答進度自動存在這台裝置的瀏覽器：關掉頁面再回來可以接著寫（計時在離開頁面時暫停），也可以隨時清除重來。
        </p>
      </form>
    </section>
  );
}

export function ResultSummary({
  exam,
  headingRef,
  redo,
  onRestart,
}: {
  exam: Exam;
  headingRef: RefObject<HTMLHeadingElement | null>;
  redo: Redo;
  onRestart: () => void;
}) {
  const answers = useAttemptSelector((s) => s.answers);
  const elapsed = useAttemptSelector((s) => s.elapsedSec);
  const limit = useAttemptSelector((s) => s.timeLimitSec);
  const reason = useAttemptSelector((s) => s.submitReason);
  const score = useMemo(() => scoreExam(exam, answers), [exam, answers]);
  const wrong = useMemo(
    () => [...iterateQuestions(exam)].filter(({ question }) => isMissed(question, answers[question.label])).map(({ question }) => question.label),
    [exam, answers],
  );
  const titleId = useId();
  const oldAstPenalty = exam.exam === 'ast' && exam.year <= 99;
  const aiOpen = useAiGradingOpen();

  return (
    <section aria-labelledby={titleId} className="pb-2">
      <div className="lg:grid lg:grid-cols-2 lg:gap-16">
      <div className="rounded-card bg-surface-2 px-4 py-5 lg:self-start lg:px-6">
        <ResultHeading id={titleId} headingRef={headingRef} redo={redo} />
        {reason === 'timeout' && <p className="mt-1 font-medium text-bad">時間到，已自動交卷。</p>}
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4">
          <div className="col-span-2">
            <dt className="text-meta text-muted">選擇題得分</dt>
            <dd>
              <span className="text-hero-lg leading-tight font-bold tabular-nums">
                {formatPoints(score.earned)}
                <span className="text-lg font-normal text-muted">／{formatPoints(score.autoMax)}</span>
              </span>
              {score.autoMax > 0 && <span className="block text-meta text-muted">得分率 {formatPercent(score.earned / score.autoMax)}</span>}
            </dd>
          </div>
          <div>
            <dt className="text-meta text-muted">用時</dt>
            <dd className="text-section font-bold">
              {formatDuration(elapsed)}
              {limit !== null && <span className="block text-meta font-normal text-muted">限時 {Math.round(limit / 60)} 分鐘</span>}
            </dd>
          </div>
          <div>
            <dt className="text-meta text-muted">已作答</dt>
            <dd className="text-section font-bold tabular-nums">
              {score.answeredCount}／{score.questionCount}
            </dd>
          </div>
          {score.manualMax > 0 && (
            <div className="col-span-2">
              <dt className="text-meta text-muted">非選擇題（不自動計分）</dt>
              <dd className="text-section font-bold tabular-nums">
                {formatPoints(score.manualMax)} 分
                <span className="block text-meta font-normal text-muted">
                  對照參考答案或官方評分原則自行評估；{aiOpen ? '中譯英與作文可以到「寫作練習」請 AI 批改' : 'AI 批改即將推出'}
                </span>
              </dd>
            </div>
          )}
        </dl>
      </div>

      <div className="mt-4 overflow-x-auto lg:mt-0" tabIndex={0} role="region" aria-label="各大題得分">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">各大題得分</caption>
          <thead>
            <tr className="border-b border-line text-left text-muted">
              <th scope="col" className="py-2 pr-3 font-medium">大題</th>
              <th scope="col" className="py-2 pr-3 font-medium">答對</th>
              <th scope="col" className="py-2 font-medium">得分</th>
            </tr>
          </thead>
          <tbody>
            {score.sections.map((s) => (
              <tr key={s.sectionId} className="border-b border-line last:border-0">
                <th scope="row" className="py-2 pr-3 text-left font-normal">
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById(sectionAnchorId(s.sectionId));
                      el?.scrollIntoView({ block: 'start' });
                      el?.focus({ preventScroll: true });
                    }}
                    className="min-h-11 text-left font-semibold underline decoration-1 hover:decoration-2 lg:min-h-0"
                  >
                    {SECTION_TYPE_LABELS[s.type]}
                  </button>
                </th>
                <td className="py-2 pr-3 tabular-nums">{s.autoCount > 0 ? `${s.correctCount}／${s.autoCount}` : '—'}</td>
                <td className="py-2 tabular-nums">
                  {s.autoCount > 0 ? `${formatPoints(s.earned)}／${formatPoints(s.autoMax)}` : '不自動計分'}
                  {s.autoCount > 0 && s.manualMax > 0 && <span className="text-muted">（另 {formatPoints(s.manualMax)} 分非選擇題未計）</span>}
                  {s.autoCount === 0 && <span className="text-muted">（{formatPoints(s.manualMax)} 分）</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </div>

      <EarlierAttempts redo={redo} />
      <PaperHints paper={exam.id} wrong={wrong} />

      <ul className="mt-4 ml-5 max-w-3xl list-disc space-y-1 text-meta text-muted">
        <li>單選、文意選填、篇章結構答對得全部分數；多選題答錯 k 個選項得 (n − 2k)/n 題分；送分題一律給分。</li>
        {oldAstPenalty && <li>91–99 學年度指考的選擇題原本答錯倒扣，這裡一律以現制（不倒扣）計分。</li>}
        <li>每題下方有你的答案、正確答案、全國答對率與各選項選答比例；往下捲動即可檢討。</li>
      </ul>
      <RestartControl redo={redo} onRestart={onRestart} />
    </section>
  );
}

/**
 * 交卷後的「清除作答，重新開始」：會清掉交卷結果、逐題檢討和列表上的「已交卷」紀錄，所以先就地確認一次，
 * 焦點在「取消」（連按 Enter 不會清掉）；Esc 或「取消」收起、焦點回到按鈕（docs/design/desktop-polish.md §3.6、§4.7）。
 * 手機與桌機都要確認（站主決定，§7 第 1 點 (a)）；按鈕在手機維持原本的樣子，桌機是結果底部、對齊左緣的紅字按鈕（danger-ghost）。
 */
function RestartControl({ redo, onRestart }: { redo: Redo; onRestart: () => void }) {
  const warning = useClearWarning(redo);
  const [confirming, setConfirming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const questionId = useId();
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (restoreFocus.current) triggerRef.current?.focus();
    restoreFocus.current = false;
  }, [confirming]);
  const cancel = () => {
    restoreFocus.current = true;
    setConfirming(false);
  };
  if (!confirming) {
    return (
      <div className="mt-4 flex flex-wrap gap-2 lg:-ml-[0.9375rem]">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setConfirming(true)}
          className={btn('secondary', 'sm', 'lg:border-transparent lg:bg-transparent lg:text-bad lg:hover:border-transparent lg:hover:bg-bad-soft lg:hover:text-bad')}
        >
          清除作答，重新開始
        </button>
      </div>
    );
  }
  return (
    <div
      role="group"
      aria-labelledby={questionId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancel();
      }}
      className="mt-4 flex flex-wrap items-center gap-2 rounded-control bg-bad-soft p-3 text-meta"
    >
      <p id={questionId} className="w-full font-medium lg:mr-auto lg:w-auto">
        確定要清除這份考卷的作答與成績嗎？{warning}清除後無法復原。
      </p>
      <button ref={cancelRef} type="button" onClick={cancel} className={btn('secondary', 'sm')}>
        取消
      </button>
      <button type="button" onClick={onRestart} className={btn('danger', 'sm')}>
        確定清除
      </button>
    </div>
  );
}

/** 頁尾出處（04 文件 §4.3、§7.1：慣例上標示「試題來源：大學入學考試中心 OOO 學年度…」並連到官方 PDF）。 */
export function ExamSourceNote({ exam }: { exam: Exam }) {
  return (
    <footer className={`${calloutCls} space-y-2 text-meta text-muted`}>
      <p className="font-medium text-fg">
        試題來源：大學入學考試中心 {exam.title}（{exam.year} 學年度）
      </p>
      <p>
        本站依官方題本整理成文字，圖片改以文字描述；選擇題答案、答對率與鑑別度取自大學入學考試中心公布的答案與統計資料，混合題的參考答案並註明出處。中譯英的官方參考譯文不轉載，請見下方官方檔案。內容如有出入，以官方檔案為準。
      </p>
      {exam.official_files.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {exam.official_files.map((f) => (
            <li key={f.url}>
              <a href={f.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-fg underline decoration-1 hover:decoration-2 lg:min-h-8">
                {f.label}
                <span className="text-xs text-muted uppercase">（{f.format}）</span>
                <ExternalLink aria-hidden="true" className="size-3" />
                <span className="sr-only">（另開新分頁）</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </footer>
  );
}
