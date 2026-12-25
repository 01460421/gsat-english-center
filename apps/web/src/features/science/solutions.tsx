/**
 * 本站詳解：看答案（練習模式）或交卷後才下載。詳解檔載入失敗只影響詳解區，題目與批改照常。
 * 非選擇題的詳解列出本站的示範作答與給分點，學生對照自己寫的勾選，算出自評分數；官方的參考答案與評分原則不轉載。
 */
import type { ScienceItem, ScienceSolutionPart } from '@gsat/shared';
import { Component, createContext, Suspense, use, useMemo, type ReactNode } from 'react';
import { Alert } from '../../components/ui/Alert';
import { badgeCls } from '../../components/ui/Badge';
import { calloutCls } from '../../components/ui/Card';
import { Check } from '../../components/ui/Check';
import { btn } from '../../components/ui/buttons';
import { useAttemptSelector } from '../exams/AttemptContext';
import { ScienceInline } from './components/ScienceText';
import type { ScienceSiteSolution, ScienceSolutionMap } from './data';
import { useSelfScores } from '../exams/selfScores';
import { itemName, type ScienceSet } from './sets';

const SolutionsContext = createContext<Promise<ScienceSolutionMap> | null>(null);

/** 需要時（看過任何一題的答案，或已交卷）才開始下載詳解。 */
export function SolutionsProvider({ set, children }: { set: ScienceSet; children: ReactNode }) {
  const needed = useAttemptSelector((s) => s.submittedAt !== null || s.revealed.length > 0);
  const promise = useMemo(() => (needed ? set.loadSolutions() : null), [needed, set]);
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

/** 詳解的一段文字；資料裡的換行照原樣。 */
function Prose({ text }: { text: string }) {
  return (
    <span className="whitespace-pre-line">
      <ScienceInline text={text} bigFractions />
    </span>
  );
}

const blockTitle = 'text-meta font-bold';

/** 理由照原文：題目問「何者錯誤」時，要選的那個選項是錯的敘述，所以這裡只標哪個是答案，不另外寫對或錯。 */
function OptionReasons({ item, options, disputed }: { item: ScienceItem; options: NonNullable<ScienceSiteSolution['options']>; disputed: readonly string[] }) {
  // 官方好幾種答案都給分時，「答案」是本站解出來的那一種；另一種寫「也給分」，和上面的批改一致。
  const accepted = new Set((item.grading?.accepted ?? []).flat());
  return (
    <div>
      <h5 className={blockTitle}>每個選項</h5>
      <ul className="mt-1 space-y-2">
        {Object.entries(options)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([letter, o]) => (
            <li key={letter} className="flex gap-2">
              <span className={`shrink-0 font-bold tabular-nums ${o.select ? 'text-ok' : ''}`}>({letter})</span>
              <span className="min-w-0 break-words lg:max-w-[46rem]">
                {o.select ? <strong className="mr-2 text-ok">答案</strong> : accepted.has(letter) && <strong className="mr-2 text-ok">也給分</strong>}
                {disputed.includes(letter) && <span className={badgeCls('warn', 'xs', 'mr-2')}>有爭議</span>}
                <Prose text={o.reason} />
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

function SelfAssess({ item, parts }: { item: ScienceItem; parts: readonly ScienceSolutionPart[] }) {
  const { scores, set } = useSelfScores();
  const saved = scores[item.label];
  const flat = parts.flatMap((p) => p.scoring_points);
  const save = (picks: number[]) => set(item.label, { picks, score: picks.reduce((n, i) => n + (flat[i]?.points ?? 0), 0) });
  const toggle = (index: number, on: boolean) => {
    const picks = new Set(saved?.picks ?? []);
    if (on) picks.add(index);
    else picks.delete(index);
    save([...picks].sort((a, b) => a - b));
  };
  let index = 0;
  return (
    <div className="space-y-4">
      {parts.map((p, i) => (
        <div key={i} className="space-y-1">
          <h5 className={blockTitle}>
            {p.label ? `（${p.label}）` : ''}示範作答<span className="ml-2 font-normal text-muted">{p.points} 分</span>
          </h5>
          <p className="break-words">
            <Prose text={p.answer} />
          </p>
          <fieldset className="pt-1">
            <legend className="text-meta text-muted">你寫到了哪些？{p.label && <span className="sr-only">（第 {p.label} 小題）</span>}</legend>
            {p.scoring_points.map((s) => {
              const at = index++;
              return (
                <Check
                  key={at}
                  checked={saved?.picks.includes(at) ?? false}
                  onChange={(e) => toggle(at, e.currentTarget.checked)}
                  label={
                    <>
                      <ScienceInline text={s.text} />
                      <span className="ml-2 text-meta whitespace-nowrap text-muted tabular-nums">{s.points} 分</span>
                    </>
                  }
                />
              );
            })}
          </fieldset>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-x-4 border-t border-line pt-2">
        <p role="status" className="font-semibold tabular-nums">
          {saved ? `自評 ${saved.score}／${item.points} 分` : '還沒自評'}
        </p>
        {saved ? (
          <button type="button" onClick={() => set(item.label, null)} className={btn('link', 'sm')}>
            取消自評
          </button>
        ) : (
          <button type="button" onClick={() => save([])} className={btn('link', 'sm')}>
            都沒寫到（0 分）
          </button>
        )}
      </div>
      <p className="text-meta text-muted">示範作答與給分點是本站寫的，不是官方評分原則；自評只存在這台裝置，和選擇題分數分開算。</p>
    </div>
  );
}

function SolutionBody({ promise, item }: { promise: Promise<ScienceSolutionMap>; item: ScienceItem }) {
  const sol = use(promise)[item.label];
  if (!sol) {
    return (
      <p className="text-meta text-muted">
        <strong className="text-fg">詳解準備中</strong>，完成後會出現在這裡。
      </p>
    );
  }
  const steps = (
    <div>
      <h5 className={blockTitle}>解題步驟</h5>
      <ol className="mt-1 ml-5 list-decimal space-y-1.5 marker:text-muted">
        {sol.steps.map((s, i) => (
          <li key={i} className="pl-1 break-words">
            <Prose text={s} />
          </li>
        ))}
      </ol>
    </div>
  );
  const disputed = sol.disputed ?? [];
  return (
    <div className="space-y-4">
      {disputed.length > 0 && (
        <Alert tone="warn">
          <strong>選項 {disputed.map((l) => `(${l})`).join('')} 有爭議</strong>：{disputed.length > 1 ? '這幾個' : '這個'}選項的說法有疑義。計分照官方答案，疑義在哪裡寫在下面「每個選項」的 {disputed.map((l) => `(${l})`).join('')}。
        </Alert>
      )}
      {sol.pending && (
        <Alert tone="warn">
          <strong>這題的詳解還沒確認完</strong>
          {item.constructed?.sheet_only ? '：作答用的底圖只印在當年的答題卷，本站還沒拿到，示範作答的畫法只照題目文字推得。' : '：內容還有地方待確認。'}對答案時請留意。
        </Alert>
      )}
      <div>
        <p className="flex flex-wrap items-center gap-x-3 text-meta text-muted">
          <span className="font-semibold text-fg">本站詳解</span>
          <span>{sol.checked ? 'AI 撰寫・已獨立驗算' : 'AI 撰寫'}</span>
        </p>
        <p className="mt-1.5 text-card leading-relaxed font-semibold break-words">
          <Prose text={sol.key_idea} />
        </p>
      </div>
      {sol.parts && <SelfAssess item={item} parts={sol.parts} />}
      {steps}
      {sol.options && <OptionReasons item={item} options={sol.options} disputed={disputed} />}
      {sol.common_mistake && (
        <div>
          <h5 className={blockTitle}>常見錯誤</h5>
          <p className="mt-1 break-words">
            <Prose text={sol.common_mistake} />
          </p>
        </div>
      )}
    </div>
  );
}

/** 一題的詳解區。 */
export function SolutionView({ item }: { item: ScienceItem }) {
  const promise = use(SolutionsContext);
  if (promise === null) return null;
  return (
    <section aria-label={`${itemName(item)}詳解`} className={`mt-4 ${calloutCls} lg:p-5`}>
      <h4 className="sr-only">詳解</h4>
      <SolutionBoundary>
        <Suspense
          fallback={
            <p role="status" className="text-meta text-muted">
              詳解載入中…
            </p>
          }
        >
          <SolutionBody promise={promise} item={item} />
        </Suspense>
      </SolutionBoundary>
    </section>
  );
}
