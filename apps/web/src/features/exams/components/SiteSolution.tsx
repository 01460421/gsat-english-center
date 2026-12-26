/**
 * 一題的本站詳解：接在選擇題的回饋下面（QuestionExtras 的 renderAfterFeedback），看答案或交卷後才畫，那時才下載。
 * 順序：考什麼 → 看哪裡（原文句子）→ 為什麼 → 其他選項錯在哪（先列學生選的那個）。
 * 答對的先收起來；還沒有詳解的題目什麼都不顯示。下載失敗只影響詳解區，可以原地再試。
 */
import { Suspense, use, useState, type ReactNode } from 'react';
import { calloutCls } from '../../../components/ui/Card';
import { Disclosure } from '../../../components/ui/Disclosure';
import { forgetFailedLoads } from '../../../data/client';
import type { Exam, Question } from '../../../data/exams';
import { scoreQuestion, type AnswerValue } from '../scoring';
import { loadExamSolutions, type QuestionSolution } from '../solutions';
import { DataErrorBoundary } from './DataErrorBoundary';
import { RichText } from './RichText';

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h5 className="font-bold">{title}</h5>
      {children}
    </div>
  );
}

/** 證據句在哪裡：「選文」「題目」「圖表」「(A) 篇」「第 1 篇」「選項 (B)」。編號和選文區的分頁相同。 */
export function evidencePlace(where: string): string {
  const [kind, id] = where.split(':');
  if (kind === 'part') return /^\d+$/.test(id ?? '') ? `第 ${id} 篇` : `(${id}) 篇`;
  if (kind === 'option') return `選項 (${id})`;
  return { stem: '題目', passage: '選文', figure: '圖表' }[where] ?? '原文';
}

const letters = (list: readonly string[]) => list.map((l) => `(${l})`).join('、');

function Details({ sol, chosen }: { sol: QuestionSolution; chosen: readonly string[] }) {
  const picked = (options: readonly string[]) => options.filter((o) => chosen.includes(o));
  const wrong = [...sol.wrong_options].sort((a, b) => Number(picked(b.options).length > 0) - Number(picked(a.options).length > 0));
  return (
    <div className="mt-2 space-y-5 pb-2 lg:max-w-[46rem]">
      <Block title="這題考什麼">
        <p>{sol.tested}</p>
      </Block>
      <Block title="看哪裡">
        <ul className="space-y-3">
          {sol.evidence.map((e, i) => (
            <li key={i} className="break-words">
              <p className="text-meta text-muted">
                {evidencePlace(e.where)}
                {e.option !== null && !e.where.endsWith(`:${e.option}`) && `・用來判斷 (${e.option})`}
              </p>
              <blockquote className="border-l-2 border-line-strong pl-3">
                <RichText text={e.quote} variant="inline" lang="en" />
              </blockquote>
              <p>{e.note}</p>
            </li>
          ))}
        </ul>
      </Block>
      <Block title="為什麼">
        <p className="break-words">{sol.reason}</p>
      </Block>
      {wrong.length > 0 && (
        <Block title="其他選項錯在哪">
          <ul className="space-y-1.5">
            {wrong.map((w) => {
              const mine = picked(w.options);
              return (
                <li key={w.options.join('')} className="break-words">
                  <span className="font-semibold">
                    {letters(w.options)}
                    {mine.length > 0 && <span className="text-bad"> 你選的{w.options.length > 1 ? ` ${letters(mine)}` : ''}</span>}
                  </span>{' '}
                  {w.why}
                </li>
              );
            })}
          </ul>
        </Block>
      )}
      <p className="text-meta text-muted">
        這份詳解由 AI 撰寫，沒有經過老師審查，仍然可能有錯。覺得哪裡不對，請先以官方公布的答案為準，把題號和疑問記下來問老師。
      </p>
    </div>
  );
}

function Loaded({ examId, q, answer }: { examId: string; q: Question; answer: AnswerValue | undefined }) {
  const sol = use(loadExamSolutions(examId)).items[q.label];
  if (!sol) return null;
  const outcome = scoreQuestion(q, answer);
  const right = outcome.kind === 'auto' && (outcome.status === 'correct' || outcome.status === 'all_credit');
  const chosen = answer === undefined ? [] : typeof answer === 'string' ? [answer] : answer;
  return (
    <section aria-label={`第 ${q.label} 題詳解`} className={`mt-4 ${calloutCls} py-2! lg:px-5`}>
      <Disclosure
        open={!right}
        summary={
          <span>
            本站詳解
            <span className="ml-2 text-meta font-normal text-muted">AI 撰寫・已獨立解題核對</span>
          </span>
        }
      >
        <Details sol={sol} chosen={chosen} />
      </Disclosure>
    </section>
  );
}

/** 這份考卷沒有任何詳解時不下載、不顯示。 */
export function SiteSolution({ exam, q, answer }: { exam: Pick<Exam, 'id' | 'site_solutions'>; q: Question; answer: AnswerValue | undefined }) {
  const [retry, setRetry] = useState(0);
  if (!exam.site_solutions) return null;
  return (
    <DataErrorBoundary
      key={retry}
      onRetry={() => {
        forgetFailedLoads();
        setRetry((n) => n + 1);
      }}
    >
      <Suspense
        fallback={
          <p role="status" className="text-meta text-muted">
            詳解載入中…
          </p>
        }
      >
        <Loaded examId={exam.id} q={q} answer={answer} />
      </Suspense>
    </DataErrorBoundary>
  );
}
