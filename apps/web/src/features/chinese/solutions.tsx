/**
 * 本站詳解：看答案（練習模式）或交卷後才下載。詳解檔載入失敗只影響詳解區，題目與批改照常。
 * 非選擇題列出本站的示範作答與給分點，學生對照自己寫的勾選，算出自評分數；官方的參考答案與評分原則不轉載。
 */
import { CHINESE_UNITS, isChineseUnit, type ChineseItem, type ChineseSolutionPart } from '@gsat/shared';
import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { btn } from '../../components/ui/buttons';
import { calloutCls } from '../../components/ui/Card';
import { Check } from '../../components/ui/Check';
import { forgetFailedLoads } from '../../data/client';
import { useAttemptSelector } from '../exams/AttemptContext';
import { writtenKey } from './attempt';
import { ChineseInline } from './components/ChineseText';
import { hasParagraphNumbers, isClassicalPassage } from './components/PassageView';
import type { ChineseSiteSolution, ChineseSolutions } from './data';
import { PassageNavContext } from './passageNav';
import { useSelfScores } from '../exams/selfScores';
import { itemName, passageName, type ChineseSet } from './sets';
import { unitLibraryPath } from '../library/kinds';
import { SolutionBoundary, SolutionsContext } from './solutionsContext';

/** 需要時（看過任何一題的答案，或已交卷）才開始下載詳解。 */
export function SolutionsProvider({ set, children }: { set: ChineseSet; children: ReactNode }) {
  const needed = useAttemptSelector((s) => s.submittedAt !== null || s.revealed.length > 0);
  const revealed = useAttemptSelector((s) => s.revealed.length);
  const [round, setRound] = useState(0);
  const promise = useMemo(() => (needed ? set.loadSolutions() : null), [needed, set, round]);
  const failed = useRef(false);
  const retry = useCallback(() => {
    failed.current = false;
    forgetFailedLoads();
    setRound((n) => n + 1);
  }, []);
  useEffect(() => {
    promise?.catch(() => {
      failed.current = true;
    });
  }, [promise]);
  // 上次沒載到：再看下一題的答案時、網路恢復時自動重試，不用學生自己按。
  useEffect(() => {
    if (failed.current) retry();
  }, [revealed, retry]);
  useEffect(() => {
    const onOnline = () => {
      if (failed.current) retry();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [retry]);
  const value = useMemo(() => ({ promise, round, retry }), [promise, round, retry]);
  return <SolutionsContext value={value}>{children}</SolutionsContext>;
}

const Prose = ({ text }: { text: string }) => (
  <span className="whitespace-pre-line">
    <ChineseInline text={text} />
  </span>
);

const blockTitle = 'text-meta font-bold';

/** 原文依據：引句與它說明了什麼；有段落的可以跳過去看。 */
function Evidence({ item, rows }: { item: ChineseItem; rows: ChineseSiteSolution['evidence'] }) {
  const { passages, show } = use(PassageNavContext);
  return (
    <div>
      <h5 className={blockTitle}>依據</h5>
      <ul className="mt-1 space-y-2.5">
        {rows.map((e, i) => {
          const passage = passages.find((p) => p.id === e.passage);
          const where = passage ? `${passageName(passage)}${e.paragraph === null || !hasParagraphNumbers(passage) ? '' : `第 ${e.paragraph} 段`}` : null;
          return (
            <li key={i} className="break-words">
              {e.quote !== null && (
                <span className={passage && isClassicalPassage(passage) ? 'zh-classical' : ''}>
                  「<ChineseInline text={e.quote} />」
                </span>
              )}
              {where !== null && !passage?.removed && (
                <button type="button" onClick={() => show(passage!.id, e.paragraph, itemName(item))} className="mx-1 inline-flex min-h-11 items-center text-meta text-primary underline lg:min-h-9">
                  看{where}
                </button>
              )}
              <span className="block">
                <Prose text={e.point} />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** 理由照原文：題目問「何者不適當」時，要選的那個選項是錯的敘述，所以這裡只標哪個是答案，不另外寫對或錯。 */
function OptionReasons({ options }: { options: NonNullable<ChineseSiteSolution['options']> }) {
  return (
    <div>
      <h5 className={blockTitle}>每個選項</h5>
      <ul className="mt-1 space-y-2">
        {Object.entries(options)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([letter, o]) => (
            <li key={letter} className="flex gap-2">
              <span className={`shrink-0 font-bold tabular-nums ${o.select ? 'text-ok' : ''}`}>({letter})</span>
              <span className="min-w-0 break-words">
                {o.select && <strong className="mr-2 text-ok">答案</strong>}
                <Prose text={o.reason} />
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

function SelfAssess({ item, parts }: { item: ChineseItem; parts: readonly ChineseSolutionPart[] }) {
  const { scores, set } = useSelfScores();
  const written = useAttemptSelector((s) => s.answers[writtenKey(item.label)]);
  const texts = Array.isArray(written) ? written : [];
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
  let slot = 0;
  return (
    <div className="space-y-5">
      {parts.map((p, i) => (
        <div key={i} className="space-y-1.5">
          <h5 className={blockTitle}>
            {p.label ? `（${p.label}）` : ''}示範作答<span className="ml-2 font-normal text-muted">{p.points} 分</span>
          </h5>
          {p.answers.map((a, k) => {
            const mine = texts[slot++] ?? '';
            return (
              <div key={k} className="break-words">
                <p>
                  {a.label && <strong className="mr-1">{a.label}</strong>}
                  <Prose text={a.text ?? (a.checked ?? []).join('、')} />
                </p>
                {mine !== '' && (
                  <p className="text-muted">
                    <span className="font-semibold">你寫的{a.label ? `（${a.label}）` : ''}：</span>
                    <span className="whitespace-pre-line">{mine}</span>
                  </p>
                )}
              </div>
            );
          })}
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
                      <ChineseInline text={s.text} />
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

function SolutionBody({ promise, item }: { promise: Promise<ChineseSolutions>; item: ChineseItem }) {
  const sol = use(promise).items[item.label];
  if (!sol) {
    return (
      <p className="text-meta text-muted">
        <strong className="text-fg">詳解準備中</strong>，完成後會出現在這裡。
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <div>
        <p className="flex flex-wrap items-center gap-x-3 text-meta text-muted">
          <span className="font-semibold text-fg">本站詳解</span>
          <span>AI 撰寫{sol.checked ? '・已由第二次獨立解題核對' : item.type === 'constructed' ? '' : '・答案與官方相同'}</span>
        </p>
        {sol.review_note && <p className="mt-1.5 text-meta break-words">{sol.review_note}</p>}
        <p className="mt-1.5 text-card leading-relaxed font-semibold break-words">
          <Prose text={sol.key_idea} />
        </p>
      </div>
      {sol.parts && <SelfAssess item={item} parts={sol.parts} />}
      {sol.evidence.length > 0 && <Evidence item={item} rows={sol.evidence} />}
      {sol.options && <OptionReasons options={sol.options} />}
      {sol.common_mistake && (
        <div>
          <h5 className={blockTitle}>常見錯誤</h5>
          <p className="mt-1 break-words">
            <Prose text={sol.common_mistake} />
          </p>
        </div>
      )}
      {item.tags.units.length > 0 && (
        <p className="text-meta">
          補這個單元的文章與字詞：
          {item.tags.units.filter(isChineseUnit).map((u) => (
            <Link key={u} to={unitLibraryPath(u)} className="mr-3 inline-flex min-h-11 items-center text-primary underline lg:min-h-9">
              {CHINESE_UNITS[u]}
            </Link>
          ))}
        </p>
      )}
    </div>
  );
}

/** 一題的詳解區。 */
export function SolutionView({ item }: { item: ChineseItem }) {
  const { promise, retry } = use(SolutionsContext);
  if (promise === null) return null;
  return (
    <section aria-label={`${itemName(item)}詳解`} tabIndex={-1} className={`mt-4 ${calloutCls} lg:p-5`}>
      <h4 className="sr-only">詳解</h4>
      <SolutionBoundary 
        fallback={
          <div className="flex flex-wrap items-center gap-x-3 text-meta">
            <p role="status">詳解暫時載入失敗，你的作答還在。</p>
            <button
              type="button"
              onClick={(e) => {
                // 按鈕會消失：焦點留在這一題的詳解區。
                e.currentTarget.closest('section')?.focus({ preventScroll: true });
                retry();
              }}
              className={btn('secondary', 'sm')}
            >
              再試一次
            </button>
          </div>
        }
      >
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
