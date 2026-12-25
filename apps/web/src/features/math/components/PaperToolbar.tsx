/**
 * 數學、社會卷子的作答工具列：外殼、計時、交卷確認和英文歷屆試題同一套（exams/components/AttemptBar.tsx）。
 * 考試模式時間到自動交卷；交卷確認列打開時焦點在「繼續作答」。
 */
import { useCallback, type ReactNode } from 'react';
import { useTimedSession } from '../../../lib/timedSession';
import { useAttemptSelector, useAttemptStore } from '../../exams/AttemptContext';
import { AttemptBar, ConfirmSubmit, SubmitButton, SubmittedMark, useSubmitConfirm, type AttemptBarSection } from '../../exams/components/AttemptBar';
import { AttemptTimer } from '../../exams/components/ExamToolbar';

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  if (h > 0) return `${h} 小時 ${m} 分`;
  if (m > 0) return `${m} 分 ${rest} 秒`;
  return `${rest} 秒`;
}

export function PaperToolbar({
  answered,
  total,
  itemsLabel,
  sections,
  currentId,
  onJump,
  onSubmit,
  extra,
  sheetTop,
  waitForFirstAnswer = false,
}: {
  /** 自動批改的題目：已答幾題、共幾題。 */
  answered: number;
  total: number;
  /** 交卷確認時怎麼稱呼這些題目（「選擇題」「選擇（填）題」）。 */
  itemsLabel: string;
  /** 各大題的題號與狀態。 */
  sections: readonly AttemptBarSection[];
  currentId: string | null;
  onJump: (label: string) => void;
  /** 計分、鎖住作答、換到成績；要用 useCallback 包起來（計時器的 effect 依賴它）。 */
  onSubmit: (reason: 'manual' | 'timeout') => void;
  /** 「已答」後面的按鈕（化學的參考資料）。 */
  extra?: ReactNode;
  /** 題號面板最上面的東西。 */
  sheetTop?: ReactNode;
  /** 第一次作答才開始計時、才存紀錄（從搜尋結果進來看一題）；見 AttemptTimer。 */
  waitForFirstAnswer?: boolean;
}) {
  const store = useAttemptStore();
  const mode = useAttemptSelector((s) => s.mode);
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const timed = useAttemptSelector((s) => s.mode === 'exam' && s.submittedAt === null && s.timeLimitSec !== null);
  const { confirming, setConfirming, continueRef, submitRef, cancel } = useSubmitConfirm();

  // 桌機計時中離開確認（Layout 只在 ≥ lg 攔；同英文歷屆試題）。
  useTimedSession(
    timed,
    () => {
      const s = store.getState();
      return s.timeLimitSec === null || s.submittedAt !== null ? null : Math.max(0, s.timeLimitSec - s.elapsedSec);
    },
    '離開這一頁計時會暫停，回來可以接著寫。',
  );

  const unanswered = total - answered;
  const onTimeout = useCallback(() => onSubmit('timeout'), [onSubmit]);
  return (
    <AttemptBar
      mode={mode === 'exam' ? '考試模式' : '練習模式'}
      clock={<AttemptTimer onTimeout={onTimeout} waitForFirstAnswer={waitForFirstAnswer} />}
      answered={answered}
      total={total}
      sections={sections}
      currentId={currentId}
      onJump={onJump}
      extra={extra}
      sheetTop={sheetTop}
      action={submitted ? <SubmittedMark /> : <SubmitButton ref={submitRef} confirming={confirming} onClick={() => setConfirming(true)} />}
    >
      {confirming && !submitted && (
        <ConfirmSubmit
          continueRef={continueRef}
          onCancel={cancel}
          onConfirm={() => {
            setConfirming(false);
            onSubmit('manual');
          }}
          text={
            <>
              {unanswered > 0 ? `還有 ${unanswered} 題${itemsLabel}沒有作答。` : `${itemsLabel}都作答了。`}交卷後就不能再修改答案。
            </>
          }
        />
      )}
    </AttemptBar>
  );
}
