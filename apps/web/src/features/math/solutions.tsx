/**
 * 本站詳解（docs/design/math.md §6）：看答案（練習模式）或交卷後才下載 /data/math/solutions/{id}.json。依主題挑歷屆題只下載看過答案的那幾卷。
 * 還沒有詳解的題目顯示「詳解準備中」；詳解檔載入失敗只影響詳解區，題目與批改照常。
 */
import { mathUnitItemKey, mathUnitLabel, type MathItem, type MathSolution } from '@gsat/shared';
import { Component, createContext, Suspense, use, useMemo, type ReactNode } from 'react';
import { loadMathSolutions, type MathSolutions } from '../../data/math';
import { calloutCls } from '../../components/ui/Card';
import { useAttemptSelector } from '../exams/AttemptContext';
import { MathMarkdown } from './components/MathMarkdown';
import { MathText } from './components/MathText';
import { useMathItemScope } from './itemScope';

const SolutionsContext = createContext<Promise<MathSolutions> | null>(null);

/** 需要時（看過任何一題的答案，或已交卷）才開始下載詳解。 */
export function SolutionsProvider({ paperId, children }: { paperId: string; children: ReactNode }) {
  const mixed = useMathItemScope() !== null;
  const needed = useAttemptSelector((s) => s.submittedAt !== null || (mixed ? s.revealed.some((k) => k.startsWith(mathUnitItemKey(paperId, ''))) : s.revealed.length > 0));
  const promise = useMemo(() => (needed ? loadMathSolutions(paperId) : null), [needed, paperId]);
  return <SolutionsContext value={promise}>{children}</SolutionsContext>;
}

class SolutionBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return <p className="text-meta text-muted">詳解暫時載入失敗，請重新整理頁面再試一次。</p>;
  }
}

/** 「已獨立驗算」只給第二位解題者沒看過答案就解出相同結果的題目。 */
function reviewLabel(sol: MathSolution): string {
  if (!sol.checked) return 'AI 撰寫';
  return sol.independent ? 'AI 撰寫・已獨立驗算' : 'AI 撰寫・已重新驗算';
}

/** 舊課綱的題目超出現行考試範圍時，先說明再看詳解。exam：學測，或分科測驗（指定科目考試的題目）。 */
function ScopeNote({ scope, exam }: { scope: NonNullable<MathSolution['scope']>; exam: string }) {
  return (
    <p className="text-meta">
      <strong className="font-semibold">{scope.level === 'out' ? `現行${exam}不考這個主題` : `部分內容超出現行${exam}範圍`}</strong>：<MathText text={scope.topic} />。
    </p>
  );
}

function SolutionBody({ promise, item }: { promise: Promise<MathSolutions>; item: MathItem }) {
  const solutions = use(promise);
  const sol = solutions.items[String(item.no)];
  if (!sol) {
    return (
      <p className="text-meta text-muted">
        <strong className="text-fg">詳解準備中</strong>：本站詳解正在撰寫與驗算，完成後會出現在這裡。
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-meta text-muted">
        <span className="font-semibold text-fg">本站詳解</span>
        <span>{reviewLabel(sol)}</span>
        {sol.unit && <span>主題：<MathText text={mathUnitLabel(sol.unit)} /></span>}
        {sol.difficulty && <span>{sol.difficulty}</span>}
      </p>
      {sol.scope && <ScopeNote scope={sol.scope} exam={item.syllabus ? '分科測驗' : '學測'} />}
      <MathMarkdown md={sol.solution_md} />
      {/* 詳解本文已經有「答案」段落時不再重複。 */}
      {sol.answer_display && !sol.solution_md.includes('**答案**') && (
        <p>
          <span className="font-semibold">答案：</span>
          <MathText text={sol.answer_display} />
        </p>
      )}
    </div>
  );
}

/** 一題的詳解區。 */
export function SolutionView({ item }: { item: MathItem }) {
  const promise = use(SolutionsContext);
  const scope = useMathItemScope();
  const Heading = scope ? 'h3' : 'h4';
  return (
    <section aria-label={`${scope ? `${scope.paperName} ` : ''}第 ${item.label} 題詳解`} className={`mt-4 ${calloutCls} lg:p-5`}>
      <Heading className="sr-only">詳解</Heading>
      {promise === null ? (
        <p className="text-meta text-muted">看答案或交卷後顯示。</p>
      ) : (
        <SolutionBoundary>
          <Suspense fallback={<p className="text-meta text-muted" role="status">詳解載入中…</p>}>
            <SolutionBody promise={promise} item={item} />
          </Suspense>
        </SolutionBoundary>
      )}
    </section>
  );
}
