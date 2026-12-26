/**
 * 模擬考的作答工具列：剩餘時間（期限倒數）、題號列、已答／已標記、交卷；外殼和歷屆試題同一套（exams/components/AttemptBar.tsx）。
 * 題號面板裡點題號預設是「前往」；切到「標記」時點題號是標記／取消標記——文意選填、篇章結構的空格在選文裡，
 * 沒有題號標題可以放「標記」按鈕，要從這裡標記。
 *
 * 只有倒數計時（MockClock）與實考模式的交卷鎖每秒重繪；剩 10／5／1 分鐘用 aria-live 提醒一次，不每秒播報。
 * 時間到自動交卷（onTimeout）。實考模式開考 60 分鐘內交卷鈕停用，旁邊寫出還要等多久。
 */
import { Flag } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type Ref } from 'react';
import { useAttemptSelector } from '../../exams/AttemptContext';
import { AttemptBar, ClockFace } from '../../exams/components/AttemptBar';
import { useFocusedQuestion } from '../../exams/components/QuestionJump';
import { questionAnchorId } from '../../exams/components/Questions';
import { formatClock, formatDuration } from '../../exams/labels';
import { questionTitle } from '../../exams/richText';
import { isAnswered } from '../../exams/scoring';
import { useCurrentItem } from '../../../lib/useCurrentItem';
import { useMockMeta, useMockSession } from '../MockSessionContext';
import type { PaperIndex } from '../paperIndex';
import { crossedWarning, remainingSec, strictLockRemainingSec } from '../timer';
import { useNow } from '../useNow';
import { btn } from '../../../components/ui/buttons';
import { segmentCls, segmentedTrackCls } from '../../../components/ui/Tabs';

/** active 為 false（唯讀：別的分頁在作答）時照樣倒數，只是時間到不在這個分頁交卷。 */
function MockClock({ onTimeout, active }: { onTimeout: () => void; active: boolean }) {
  const deadlineAt = useMockMeta((m) => m.deadlineAt);
  const durationSec = useMockMeta((m) => m.durationSec);
  const now = useNow();
  const remaining = remainingSec({ deadlineAt, durationSec }, now);
  const previous = useRef(remaining);
  const [announcement, setAnnouncement] = useState('');
  const fired = useRef(false);

  useEffect(() => {
    const warn = crossedWarning(previous.current, remaining);
    previous.current = remaining;
    if (warn !== null) setAnnouncement(`剩下 ${warn / 60} 分鐘`);
    if (active && remaining <= 0 && !fired.current) {
      fired.current = true;
      onTimeout();
    }
  }, [remaining, active, onTimeout]);

  const urgent = remaining <= 300;
  return (
    <ClockFace label="剩餘" name={`剩餘時間 ${formatDuration(remaining)}`} value={formatClock(remaining)} urgent={urgent}>
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
    </ClockFace>
  );
}

/**
 * 實考模式還要等幾秒才能交卷（一般模式是 0）。只有鎖住期間每秒重繪，解鎖後不再更新。
 * 工具列的「交卷」與最後一個大題的「寫完了，準備交卷」都用這個（交卷本身另外由 MockSession.submit 把關）。
 */
export function useStrictLockLeft(): number {
  const strict = useMockMeta((m) => m.strict);
  const startedAt = useMockMeta((m) => m.startedAt);
  const [unlocked, setUnlocked] = useState(() => strictLockRemainingSec({ strict, startedAt }, Date.now()) === 0);
  const now = useNow(!unlocked);
  const lockLeft = unlocked ? 0 : strictLockRemainingSec({ strict, startedAt }, now);
  useEffect(() => {
    if (lockLeft === 0 && !unlocked) setUnlocked(true);
  }, [lockLeft, unlocked]);
  return lockLeft;
}

/** 交卷鎖的說明文字（手機寫短一點）；id 給停用的交卷鈕當 aria-describedby。 */
export function StrictLockText({ id, lockLeft }: { id: string; lockLeft: number }) {
  return (
    <span id={id} className="text-meta text-muted">
      <span className="sm:hidden">
        還要 <span className="tabular-nums">{formatClock(lockLeft)}</span> 才能交卷
      </span>
      <span className="hidden sm:inline">
        開考 60 分鐘後才能交卷（還要 <span className="tabular-nums">{formatClock(lockLeft)}</span>）
      </span>
    </span>
  );
}

/** 交卷鈕；實考模式前 60 分鐘停用（只有停用期間每秒重繪）。 */
function SubmitControl({ onSubmit, disabled, buttonRef }: { onSubmit: () => void; disabled: boolean; buttonRef: Ref<HTMLButtonElement> }) {
  const lockLeft = useStrictLockLeft();
  const locked = lockLeft > 0;
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
      {locked && <StrictLockText id="mock-submit-lock" lockLeft={lockLeft} />}
      <button
        ref={buttonRef}
        type="button"
        onClick={onSubmit}
        disabled={disabled || locked}
        aria-describedby={locked ? 'mock-submit-lock' : undefined}
        className={btn('primary', 'sm')}
      >
        交卷
      </button>
    </span>
  );
}

export function MockToolbar({
  index,
  onSubmit,
  onTimeout,
  onGoQuestion,
  readOnly,
  submitRef,
  sheetNote = '實心＝已作答、空心＝未作答、旗號＝已標記；文意選填與篇章結構的空格請從這裡標記。',
}: {
  index: PaperIndex;
  onSubmit: () => void;
  onTimeout: () => void;
  onGoQuestion: (label: string) => void;
  readOnly: boolean;
  submitRef: Ref<HTMLButtonElement>;
  /** 題號面板下面的說明。 */
  sheetNote?: string;
}) {
  const session = useMockSession();
  const strict = useMockMeta((m) => m.strict);
  const marked = useMockMeta((m) => m.marked);
  const active = useMockMeta((m) => m.activeSectionId);
  const submitted = useMockMeta((m) => m.status === 'submitted');
  const answers = useAttemptSelector((s) => s.answers);
  const focused = useFocusedQuestion();
  const [marking, setMarking] = useState(false);
  const modeName = useId();
  const labels = useMemo(() => index.sections.find((s) => s.id === active)?.labels ?? [], [index, active]);
  const scrolled = useCurrentItem(labels, questionAnchorId);
  const answered = index.labels.filter((l) => isAnswered(answers[l])).length;
  const sections = index.sections.map((s) => ({
    id: s.id,
    label: s.id === active ? `${s.label}（目前大題）` : s.label,
    items: s.labels.map((label) => ({
      id: label,
      number: label,
      state: isAnswered(answers[label]) ? ('answered' as const) : ('empty' as const),
      flag: marked.includes(label),
      ...(label.length > 3 ? { name: questionTitle(label) } : {}),
    })),
  }));
  const current = focused !== null && labels.includes(focused) ? focused : (scrolled ?? labels.find((l) => !isAnswered(answers[l])) ?? null);
  const canMark = !readOnly && !submitted;

  return (
    <AttemptBar
      mock
      mode={strict ? '實考模式' : '考試模式'}
      clock={<MockClock onTimeout={onTimeout} active={!readOnly} />}
      answered={answered}
      total={index.labels.length}
      sections={sections}
      currentId={current}
      currentSectionId={active}
      onJump={onGoQuestion}
      extra={
        // 一般的 span 不能用 aria-label 命名（螢幕報讀器不唸），所以畫面上的數字藏起來，另外放一段只給報讀器的文字。
        <span className="inline-flex items-center gap-1 text-meta text-muted tabular-nums">
          <Flag aria-hidden="true" className="size-4" />
          <span aria-hidden="true">{marked.length}</span>
          <span className="sr-only">已標記 {marked.length} 題</span>
        </span>
      }
      action={<SubmitControl onSubmit={onSubmit} disabled={readOnly} buttonRef={submitRef} />}
      sheetTop={
        canMark && (
          <fieldset className="min-w-0">
            <legend className="mb-1.5 text-meta font-semibold">點題號時</legend>
            <div className={segmentedTrackCls}>
              {(
                [
                  [false, '前往那一題'],
                  [true, '標記／取消標記'],
                ] as const
              ).map(([value, text]) => (
                <label key={text} className={segmentCls(marking === value)}>
                  <input type="radio" name={modeName} checked={marking === value} onChange={() => setMarking(value)} className="sr-only" />
                  {text}
                </label>
              ))}
            </div>
          </fieldset>
        )
      }
      sheetSelect={(label) => {
        if (!marking || !canMark) return false;
        session.toggleMarks([label]);
        return true;
      }}
      sheetNote={sheetNote}
    />
  );
}
