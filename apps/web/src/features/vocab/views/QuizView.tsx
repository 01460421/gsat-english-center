/**
 * 測驗分頁：選題型與出題範圍，每次 10 題。
 * 題型與級別的搭配依 03 文件 §9.6：拼字限 L1–4（學測要求會拼的範圍），認讀題（英選中、例句填空）L3–6 都適用。
 */
import { useId, useState } from 'react';
import { VOCAB_LEVELS, type VocabLevel } from '../../../data/vocab';
import { QUIZ_LENGTH, QUIZ_MODES, type QuizMode } from '../lib/quiz';
import { DEFAULT_LEVELS } from '../lib/search';
import { SPELLING_MAX_LEVEL } from '../lib/spelling';
import { LevelPicker } from '../ui/LevelPicker';
import { labelCls, sectionTitleCls } from '../ui/styles';
import { LaunchStatus, QuizSession, useQuizLauncher, type QuizConfig } from './QuizSession';
import { btn } from '../../../components/ui/buttons';
import { Check, choiceListCls } from '../../../components/ui/Check';

const SPELLING_DISABLED: readonly VocabLevel[] = VOCAB_LEVELS.filter((l) => l > SPELLING_MAX_LEVEL);

export function QuizView({ active }: { active: boolean }) {
  const [mode, setMode] = useState<QuizMode>('en2zh');
  const [levels, setLevels] = useState<VocabLevel[]>([...DEFAULT_LEVELS]);
  const { state, launch, reset } = useQuizLauncher();
  const name = useId();
  const setup: QuizConfig = { mode, levels, practice: false };

  if (state.phase === 'running') {
    return (
      <QuizSession
        key={state.runId}
        config={state.config}
        questions={state.questions}
        active={active}
        onRestart={() => void launch(setup)}
        onRetryWrong={(ids) => void launch({ ...state.config, targets: ids })}
        onExit={reset}
      />
    );
  }

  return (
    <section className="max-w-3xl lg:max-w-none space-y-5 lg:space-y-6" aria-labelledby={`${name}-title`}>
      <div>
        <h2 id={`${name}-title`} className={`${sectionTitleCls} max-lg:sr-only`}>
          單字測驗
        </h2>
        <p className="mt-1 text-muted">每次 {QUIZ_LENGTH} 題，作答後馬上看到正解與例句；答錯的字會自動加入錯題本。</p>
      </div>
      <fieldset>
        <legend className={labelCls}>題型</legend>
        <div className={`${choiceListCls} max-w-xl lg:max-w-none`}>
          {QUIZ_MODES.map((m) => (
            <Check
              key={m.id}
              type="radio"
              card
              name={name}
              value={m.id}
              checked={mode === m.id}
              onChange={() => setMode(m.id)}
              label={<span className="font-bold">{m.label}</span>}
              // 手機只留選中那一種的說明，「開始測驗」不用捲就看得到。
              description={<span className={mode === m.id ? undefined : 'max-lg:hidden'}>{m.description}</span>}
            />
          ))}
        </div>
      </fieldset>
      <LevelPicker
        legend="出題範圍"
        value={levels}
        onChange={setLevels}
        disabledLevels={mode === 'spelling' ? SPELLING_DISABLED : []}
        hint={mode === 'spelling' ? '拼字題只出 Level 1–4（學測要求會拼、會用的範圍）。' : '干擾選項從同級、同詞性的字裡挑。'}
      />
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => void launch(setup)}
          disabled={state.phase === 'loading'}
          className={btn('primary', 'lg', 'w-full sm:w-auto')}
        >
          開始測驗（{QUIZ_LENGTH} 題）
        </button>
        <LaunchStatus state={state} onRetry={() => void launch(state.phase === 'error' ? state.config : setup)} />
      </div>
    </section>
  );
}
