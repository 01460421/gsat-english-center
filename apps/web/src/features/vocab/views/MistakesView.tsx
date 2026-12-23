/**
 * 錯題本：測驗答錯的字。可以選題型把錯題再練一次（錯最多次的先練，一次最多 10 題），
 * 在這裡練習時答對的字會移出錯題本；也可以手動移除或清空。
 */
import { FileText, Trash2 } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { VocabIndexEntry } from '../../../data/vocab';
import { pdfDownloadVisible } from '../../pdf/index';
import { clearMistakes, mistakesByRecency, mistakesForPractice, removeMistake } from '../lib/mistakes';
import { QUIZ_LENGTH, QUIZ_MODES, quizModeLabel, type QuizMode } from '../lib/quiz';
import { fetchIndex, peekIndex } from '../lib/vocabData';
import { handoutLink } from '../navigation';
import { getMistakeStore, useMistakes } from '../state';
import { EmptyState, LevelBadge, StorageNotice, WordLink } from '../ui/common';
import { btnPrimary, btnSecondary, iconBtn, labelCls, sectionTitleCls, wordCls } from '../ui/styles';
import { useLoad } from '../ui/useLoad';
import { LaunchStatus, QuizSession, useQuizLauncher } from './QuizSession';
import { AskAssistantButton } from '../../assistant/components/AskAssistantButton';
import { AskVocabBatch } from '../../assistant/components/AskVocabBatch';
import { btn } from '../../../components/ui/buttons';
import { Select } from '../../../components/ui/Field';

const dateFormat = new Intl.DateTimeFormat('zh-TW', { month: 'numeric', day: 'numeric' });

export function MistakesView({ active }: { active: boolean }) {
  const book = useMistakes();
  const items = mistakesByRecency(book.value);
  // 列表上的中文與級別從索引查；索引沒載到也能顯示（只少了釋義）。
  const index = useLoad('vocab-index', peekIndex, fetchIndex);
  const indexEntries = index.status === 'ready' ? index.value.entries : null;
  const byId = useMemo(() => new Map<string, VocabIndexEntry>((indexEntries ?? []).map((e) => [e.id, e])), [indexEntries]);
  const [mode, setMode] = useState<QuizMode>('en2zh');
  const [confirmClear, setConfirmClear] = useState(false);
  const { state, launch, reset } = useQuizLauncher();
  const modeId = useId();
  const [pdfVisible] = useState(pdfDownloadVisible);
  const handout = handoutLink('mistakes', { kind: 'mistakes', order: 'recent' });

  const practice = (m: QuizMode = mode) => {
    const targets = mistakesForPractice(getMistakeStore().getSnapshot().value).map((i) => i.entry_id);
    void launch({ mode: m, levels: [], targets, practice: true });
  };

  if (state.phase === 'running') {
    return (
      <QuizSession
        key={state.runId}
        config={state.config}
        questions={state.questions}
        active={active}
        onRestart={() => practice(state.config.mode)}
        onRetryWrong={(ids) => void launch({ ...state.config, targets: ids })}
        onExit={reset}
        exitLabel="回到錯題本"
      />
    );
  }

  if (items.length === 0) {
    return (
      <div className="space-y-4">
        <EmptyState title="錯題本是空的">
          <p>測驗答錯的字會自動收進這裡；在這裡練習時答對，就會移出錯題本。</p>
        </EmptyState>
        <StorageNotice mode={book.mode} saveFailed={book.saveFailed} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="space-y-4 pb-2" aria-labelledby={`${modeId}-title`}>
        <div>
          <h2 id={`${modeId}-title`} className={sectionTitleCls}>
            錯題練習
          </h2>
          <p className="mt-1 text-muted">
            共 {items.length} 個字。錯最多次的先練，一次最多 {QUIZ_LENGTH} 題；在這裡答對的字會移出錯題本。
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-40 flex-1 sm:max-w-xs">
            <label htmlFor={modeId} className={labelCls}>
              題型
            </label>
            <Select
              id={modeId}
              value={mode}
              onChange={(e) => {
                const next = QUIZ_MODES.find((m) => m.id === e.target.value);
                if (next) setMode(next.id);
              }}
              wrapperClassName="w-full"
            >
              {QUIZ_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </Select>
          </div>
          <button type="button" onClick={() => practice()} disabled={state.phase === 'loading'} className={btnPrimary}>
            開始練習
          </button>
          {pdfVisible && (
            <Link to={handout.to} state={handout.state} className={btnSecondary}>
              <FileText aria-hidden="true" className="size-4" />
              錯題做成講義
            </Link>
          )}
        </div>
        <LaunchStatus state={state} onRetry={() => practice()} />
      </section>

      <StorageNotice mode={book.mode} saveFailed={book.saveFailed} />

      {/* 學習助手（開關關著時 render null）：一次解析最多 8 個字（docs/design/learning-assistant.md §2.8）。 */}
      <AskVocabBatch items={mistakesForPractice(book.value)} />

      <section aria-label="錯題清單" className="border-t border-line pt-3">
        <ul className="divide-y divide-line">
          {items.map((item) => {
            const entry = byId.get(item.entry_id);
            return (
              <li key={item.entry_id} className="flex items-start gap-2 py-3">
                <div className="min-w-0 flex-1 sm:flex sm:items-start sm:justify-between sm:gap-4">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-x-2">
                      <WordLink id={item.entry_id} className="min-w-0 text-xl leading-snug break-words underline decoration-1 hover:decoration-2">
                        <span lang="en" className={wordCls}>{item.word}</span>
                      </WordLink>
                      {entry && <LevelBadge level={entry.level} />}
                    </p>
                    {entry && <p className="break-words">{entry.zh}</p>}
                    <p className="text-meta text-muted">
                      錯 {item.wrong_count} 次 · 最近一次 {dateFormat.format(item.last_wrong_at)}（{item.last_source === 'bank_practice' ? '題庫練習' : quizModeLabel(item.last_mode)}）
                    </p>
                  </div>
                  {/* 學習助手（開關關著時 render null）：手機放在文字下面一行，320px 時長的字（telecommunications）也不會把整列撐寬。 */}
                  <AskAssistantButton ask={{ src: 'vocab', entries: [item.entry_id] }} variant="secondary" label="問學習助手" target={item.word} className="mt-1 sm:mt-0" />
                </div>
                <button
                  type="button"
                  onClick={() => getMistakeStore().update((b) => removeMistake(b, item.entry_id, Date.now()))}
                  aria-label={`從錯題本移除 ${item.word}`}
                  title="從錯題本移除"
                  className={iconBtn}
                >
                  <Trash2 aria-hidden="true" className="size-5" />
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
          {confirmClear ? (
            <>
              <span className="mr-1">確定要清空 {items.length} 個字？</span>
              <button
                type="button"
                onClick={() => {
                  getMistakeStore().update((b) => clearMistakes(b, Date.now()));
                  setConfirmClear(false);
                }}
                className={btn('danger', 'md')}
              >
                確定清空
              </button>
              <button type="button" onClick={() => setConfirmClear(false)} className={btnSecondary}>
                取消
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmClear(true)} className={btn('danger-ghost', 'sm', '-ml-4 lg:-ml-3.5')}>
              <Trash2 aria-hidden="true" className="size-4" />
              清空錯題本
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
