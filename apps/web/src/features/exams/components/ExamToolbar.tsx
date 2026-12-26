/**
 * 英文歷屆試題與題庫練習的作答工具列：外殼在 AttemptBar.tsx，題號的狀態與目前一題在 QuestionJump.tsx；計時（AttemptTimer）數學、社會也用。
 *
 * 計時器自己持有每秒更新的 state，只有它每秒重繪，整份考卷不受影響。用時每秒寫回 store（幾 KB 的 localStorage，成本很低），
 * 交卷與續作時拿到的用時才準；離開頁面期間不計時（02 文件 §6.2 的模擬考計時是給練習用的，不是監考）。
 * 時間到自動交卷；剩 10、5、1 分鐘時用 aria-live 提醒，螢幕閱讀器使用者也知道時間快到了。
 *
 * 交卷確認列（docs/design/desktop-polish.md §4.7）：打開時焦點在「繼續作答」（手機與桌機都是；連按兩次 Enter 不會交卷）。
 * 桌機另外列出還沒作答的題號（點了回去作答），考試模式寫出剩餘時間。
 */
import { useCallback, useEffect, useState } from 'react';
import { iterateQuestions, type Exam } from '../../../data/exams';
import { useIsDesktop } from '../../../lib/media';
import { paperIndex, unansweredBySection } from '../../mock/paperIndex';
import { useAttemptSelector, useAttemptStore } from '../AttemptContext';
import type { AttemptStore } from '../attempt';
import { formatClock, formatDuration } from '../labels';
import { isAnswered, scoreExam } from '../scoring';
import type { QuestionStripState } from '../../../components/ui/QuestionStrip';
import { AttemptBar, ClockFace, ConfirmSubmit, SubmitButton, SubmittedMark, useSubmitConfirm } from './AttemptBar';
import { goToQuestion, useQuestionSections } from './QuestionJump';
import { UnansweredList } from './UnansweredList';

const WARN_AT_SEC = [600, 300, 60];

/** 交卷：當下計分（列表頁顯示用）並鎖住作答。 */
export function submitAttempt(store: AttemptStore, exam: Exam, reason: 'manual' | 'timeout'): void {
  store.submit(reason, (answers) => {
    const score = scoreExam(exam, answers);
    return { earned: score.earned, autoMax: score.autoMax };
  });
}

/**
 * waitForFirstAnswer：第一次作答才開始計時（題型頁內嵌的題庫練習：打開頁面就抽好一組，只是來看說明、或分頁開著沒動，
 * 不能算進這一組的用時，也不寫出作答紀錄）。開始之後就一直計時（清掉唯一的答案也不停）。預設 false：一打開就計時。
 */
export function AttemptTimer({ onTimeout, waitForFirstAnswer = false }: { onTimeout: () => void; waitForFirstAnswer?: boolean }) {
  const store = useAttemptStore();
  const limit = useAttemptSelector((s) => s.timeLimitSec);
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const storedElapsed = useAttemptSelector((s) => s.elapsedSec);
  const hasAnswers = useAttemptSelector((s) => Object.keys(s.answers).length > 0 || s.revealed.length > 0);
  const [answeredOnce, setAnsweredOnce] = useState(hasAnswers);
  if (hasAnswers && !answeredOnce) setAnsweredOnce(true);
  const waiting = waitForFirstAnswer && !answeredOnce && !submitted;
  const [elapsed, setElapsed] = useState(storedElapsed);
  const [announcement, setAnnouncement] = useState('');
  // 另一個分頁清除後重新開始時，這裡會換成新的一次作答：計時跟著重來。
  const attempt = useAttemptSelector((s) => s.startedAt);

  useEffect(() => {
    if (submitted || waiting) return;
    let base = store.getState().elapsedSec;
    const openedAt = Date.now();
    const clock = () => base + Math.floor((Date.now() - openedAt) / 1000);
    const now = () => {
      // 另一個分頁也在計時、而且走得比較前面：從那裡接著算。
      if (store.getState().startedAt === attempt) base += Math.max(0, store.getState().elapsedSec - clock());
      return limit === null ? clock() : Math.min(clock(), limit);
    };
    const flush = () => store.setElapsed(now(), attempt);
    let before = limit === null ? 0 : limit - base;
    const tick = () => {
      store.setElapsed(now(), attempt);
      const state = store.getState();
      if (state.startedAt !== attempt || state.submittedAt !== null) return;
      const sec = now();
      setElapsed(sec);
      if (limit === null) return;
      const remaining = limit - sec;
      // 瀏覽器忙或分頁在背景時會跳過幾秒：看有沒有跨過那個時間，不要求剛好等於。
      const warn = WARN_AT_SEC.findLast((w) => before > w && remaining <= w && remaining > 0);
      before = remaining;
      if (warn !== undefined) setAnnouncement(`剩下 ${warn / 60} 分鐘`);
      if (remaining <= 0) onTimeout();
    };
    const id = window.setInterval(tick, 1000);
    window.addEventListener('pagehide', flush);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [store, attempt, limit, submitted, waiting, onTimeout]);

  const shown = submitted || waiting ? storedElapsed : elapsed;
  const remaining = limit === null ? null : Math.max(0, limit - shown);
  const urgent = remaining !== null && remaining <= 300 && !submitted;
  const countdown = remaining !== null && !submitted;
  return (
    <ClockFace
      label={countdown ? '剩餘' : '用時'}
      name={`${countdown ? `剩餘時間 ${formatDuration(remaining)}` : `已用時間 ${formatDuration(shown)}`}${waiting ? '，作答後開始計時' : ''}`}
      value={formatClock(countdown ? remaining : shown)}
      urgent={urgent}
    >
      {/* 放不下這一句時只靠計時器的無障礙名稱說明。 */}
      {waiting && (
        <span aria-hidden="true" data-clock-hint="" className="hidden text-meta font-normal text-muted sm:inline lg:group-data-[fit=1]/bar:hidden lg:group-data-[fit=2]/bar:hidden">
          作答後開始計時
        </span>
      )}
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
    </ClockFace>
  );
}

/** 桌機的確認文字：未作答題數，考試模式另寫剩餘時間（確認列開著時才訂閱每秒更新的用時）。 */
function DesktopConfirmText({ unanswered }: { unanswered: number }) {
  const limit = useAttemptSelector((s) => s.timeLimitSec);
  const elapsed = useAttemptSelector((s) => s.elapsedSec);
  const remaining = limit === null ? null : Math.max(0, limit - elapsed);
  return (
    <>
      {unanswered > 0 ? `還有 ${unanswered} 題沒有作答` : '每一題都作答了'}
      {remaining !== null && (
        <>
          ；剩餘時間 <span className="font-semibold tabular-nums">{formatClock(remaining)}</span>
        </>
      )}
      。交卷後就不能再修改答案。
    </>
  );
}

/**
 * modeLabel：模式標籤的文字（預設「考試模式／練習模式」；題庫練習頁傳「題庫練習」）。
 * waitForFirstAnswer：第一次作答才開始計時（見 AttemptTimer；題型頁內嵌的題庫練習用）。
 * results：交卷後每題的對錯（題庫練習自動判分的填充、簡答；見 QuestionJump）。
 */
/** 確認列分兩欄：題號小一點，一個大題的十題排得進一行。 */
const compactChipCls = 'inline-flex min-h-8 min-w-8 items-center justify-center rounded-nav border border-line-strong bg-surface px-1 text-meta tabular-nums hover:border-primary hover:bg-surface-2';

export function ExamToolbar({
  exam,
  modeLabel,
  waitForFirstAnswer = false,
  results,
}: {
  exam: Exam;
  modeLabel?: string;
  waitForFirstAnswer?: boolean;
  results?: Readonly<Record<string, QuestionStripState>> | undefined;
}) {
  const store = useAttemptStore();
  const mode = useAttemptSelector((s) => s.mode);
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const answers = useAttemptSelector((s) => s.answers);
  const isDesktop = useIsDesktop();
  const { confirming, setConfirming, continueRef, submitRef, cancel } = useSubmitConfirm();
  const [jumpTo, setJumpTo] = useState<string | null>(null);
  const { sections, currentId, currentSectionId } = useQuestionSections(exam, results);

  let total = 0;
  let answered = 0;
  for (const { question } of iterateQuestions(exam)) {
    total += 1;
    if (isAnswered(answers[question.label])) answered += 1;
  }
  const unanswered = total - answered;

  // useCallback：計時器的 effect 依賴這個函式，每次重繪都換新的會讓計時器一直重設。
  const onTimeout = useCallback(() => submitAttempt(store, exam, 'timeout'), [store, exam]);

  // 點了未作答的題號：確認列收起（工具列變矮）之後再捲過去，位置才對。
  useEffect(() => {
    if (confirming || jumpTo === null) return;
    goToQuestion(jumpTo);
    setJumpTo(null);
  }, [confirming, jumpTo]);

  return (
    <AttemptBar
      mode={modeLabel ?? (mode === 'exam' ? '考試模式' : '練習模式')}
      clock={<AttemptTimer onTimeout={onTimeout} waitForFirstAnswer={waitForFirstAnswer} />}
      answered={answered}
      total={total}
      sections={sections}
      currentId={currentId}
      currentSectionId={currentSectionId}
      onJump={goToQuestion}
      action={submitted ? <SubmittedMark /> : <SubmitButton ref={submitRef} confirming={confirming} onClick={() => setConfirming(true)} />}
    >
      {confirming && !submitted && (
        <ConfirmSubmit
          continueRef={continueRef}
          onCancel={cancel}
          onConfirm={() => {
            setConfirming(false);
            submitAttempt(store, exam, 'manual');
          }}
          text={
            isDesktop ? (
              <DesktopConfirmText unanswered={unanswered} />
            ) : (
              <>{unanswered > 0 ? `還有 ${unanswered} 題沒有作答。` : '每一題都作答了。'}交卷後就不能再修改答案。</>
            )
          }
        >
          {isDesktop && unanswered > 0 && (
            <div className="w-full border-t border-line pt-2">
              <UnansweredList
                twoColumns
                chipClassName={compactChipCls}
                groups={unansweredBySection(paperIndex(exam), answers)}
                onJump={(label) => {
                  setConfirming(false);
                  setJumpTo(label);
                }}
              />
            </div>
          )}
        </ConfirmSubmit>
      )}
    </AttemptBar>
  );
}
