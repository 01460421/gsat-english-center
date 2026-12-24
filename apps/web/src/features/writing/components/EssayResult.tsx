/**
 * 英文作文批改結果（EssayGradingResult）：四項（內容、組織、文法句構、字彙拼字）各 0–5、總分 20、等級；
 * 兩位評分者各自的分數與平均（第三位若有也列出）、各項說明、三個優先改進、逐段建議、原文上標出的錯誤、字數與分段扣分。
 * 順序：總分 → 先改這三個 → 各項說明 → 收合的細節 → 評分者。
 * 「三個優先改進」以外的標註預設收合（SPEC §6.9：一次給太多回饋反而學不到）。
 */
import {
  ESSAY_CRITERIA,
  ESSAY_CRITERION_LABELS,
  ESSAY_CRITERION_MAX,
  ESSAY_MAX_SCORE,
  ESSAY_SHORT_WORDS,
  RATER_ROLES,
  type EssayDeduction,
  type EssayErrorCategory,
  type EssayGradingResult,
  type SelfAssessment,
} from '@gsat/shared';
import { useState } from 'react';
import { bandLabel, formatScore } from '../lib/format';
import { ErrorRow } from './ErrorRow';
import { ERROR_CATEGORY_LABELS, HighlightedText, type MarkedError } from './HighlightedText';
import { RATER_LABELS } from './TranslationResult';
import { AiBadge, AiNotice } from './ui';
import { alertCls } from '../../../components/ui/Alert';
import { Rows, Section, calloutCls, rowsCls } from '../../../components/ui/Card';
import { Mark } from '../../../components/ui/Mark';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { chipCls } from '../../../components/ui/Tabs';
import { DisclosureChevron, disclosureSummaryCls } from '../../../components/ui/Disclosure';

const DEDUCTION_TEXT: Record<EssayDeduction['code'], string> = {
  too_short: `字數明顯不足（少於 ${ESSAY_SHORT_WORDS} 個單詞）`,
  no_paragraphs: '未依規定分段',
};

/** 身心安全旗標：先顯示關懷訊息與求助資源（ARCHITECTURE §8.5），批改照常。 */
export function SafetyCare() {
  return (
    <section role="note" aria-labelledby="care-heading" className={calloutCls}>
      <h2 id="care-heading" className="text-section font-bold">
        想找人聊聊嗎？
      </h2>
      <p className="mt-2 max-w-3xl">
        你的作文裡提到了一些可能讓你很辛苦的事。如果你正覺得難過、害怕，或有人傷害你，你不必一個人承受，可以找信任的家人、老師或輔導老師，也可以撥打免付費專線：
      </p>
      <ul className="mt-2 grid max-w-3xl gap-x-6 text-base [&>li]:flex [&>li]:min-h-11 [&>li]:items-center [&_a]:mx-1 sm:grid-cols-2">
        <li>
          衛福部安心專線 <a href="tel:1925" className="font-semibold text-primary underline">1925</a>（24 小時）
        </li>
        <li>
          生命線 <a href="tel:1995" className="font-semibold text-primary underline">1995</a>
        </li>
        <li>
          張老師專線 <a href="tel:1980" className="font-semibold text-primary underline">1980</a>
        </li>
        <li>
          保護專線 <a href="tel:113" className="font-semibold text-primary underline">113</a>
        </li>
      </ul>
      <p className="mt-2 text-meta text-muted">下面的批改結果照常提供。</p>
    </section>
  );
}

interface NumberedEssayError extends MarkedError {
  index: number;
}

export function EssayResult({
  grading,
  text,
  selfAssess,
  generic = false,
}: {
  grading: EssayGradingResult;
  text: string;
  selfAssess: SelfAssessment | null;
  /** AI 聲明不提考試機構名稱（自訂題目）。 */
  generic?: boolean;
}) {
  const [filter, setFilter] = useState<EssayErrorCategory | 'all'>('all');
  const raters = [...grading.raters].sort((a, b) => RATER_ROLES.indexOf(a.role) - RATER_ROLES.indexOf(b.role));
  const selfScores = selfAssess?.kind === 'essay' ? selfAssess.scores : null;
  const selfTotal = selfScores ? ESSAY_CRITERIA.reduce((n, c) => n + selfScores[c], 0) : null;
  const errors: NumberedEssayError[] = grading.errors.map((e, index) => ({
    index,
    n: index + 1,
    start: e.start,
    end: e.end,
    excerpt: e.excerpt,
    category: e.category,
  }));
  const categories = [...new Set(grading.errors.map((e) => e.category))];
  const shown = errors.filter((e) => filter === 'all' || e.category === filter);
  const showSafety = grading.safety_flag !== null && grading.safety_flag !== 'none';
  const idPrefix = 'e-err';

  return (
    <div className="space-y-8">
      {showSafety && <SafetyCare />}

      <section aria-labelledby="e-total">
        <h2 id="e-total" className="text-meta font-semibold text-muted">
          總分
        </h2>
        <div className="mt-1 grid gap-x-12 gap-y-4 lg:grid-cols-[auto_minmax(0,26rem)] lg:items-center lg:justify-start">
          <div>
            <p className="flex flex-wrap items-baseline gap-x-4 tabular-nums">
              <span className="text-hero">
                {formatScore(grading.final_score)}
                <span className="text-section font-medium text-muted"> ／ {grading.max_score || ESSAY_MAX_SCORE}</span>
              </span>
              <span className="text-section font-bold">等級：{bandLabel(grading.band)}</span>
            </p>
            {selfTotal !== null && <p className="mt-1 text-muted">你的自評：{selfTotal} 分</p>}
          </div>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-3">
            {ESSAY_CRITERIA.map((c) => (
              <div key={c}>
                <dt className="float-left text-meta text-muted">{ESSAY_CRITERION_LABELS[c]}</dt>
                <dd className="text-right text-meta font-bold tabular-nums">
                  {formatScore(grading.criteria[c].score)}
                  <span className="font-normal text-muted">／{ESSAY_CRITERION_MAX[c]}</span>
                  <ProgressBar value={grading.criteria[c].score} max={ESSAY_CRITERION_MAX[c]} className="mt-1 w-full" />
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {grading.off_topic && (
          <p className={alertCls('error', 'mt-3')}>AI 判斷這篇作文離題（沒有回應題目的要求），依計分規則其他各項以 0 分計。</p>
        )}
        <p className="mt-3 max-w-3xl text-muted">
          字數 {grading.word_count} 個單詞・{grading.paragraphs} 段。
          {grading.deductions.length === 0
            ? '沒有字數或分段的扣分。'
            : `扣分：${grading.deductions.map((d) => `${DEDUCTION_TEXT[d.code]} 扣 ${formatScore(d.points)} 分`).join('；')}（兩者同時發生只扣 1 分）。`}
        </p>
        <div className="mt-1">
          <AiNotice generic={generic} />
        </div>
      </section>

      {grading.top_improvements.length > 0 && (
        <Section
          title={
            <>
              先改這<Mark>三個</Mark>就好
            </>
          }
          aside={<AiBadge />}
        >
          <Rows as="ol">
            {grading.top_improvements.map((t, i) => (
              <li key={i} className="flex max-w-3xl lg:max-w-none items-baseline gap-4 py-3 text-lg">
                <span aria-hidden="true" className="font-bold tabular-nums">
                  {i + 1}
                </span>
                <span className="min-w-0">{t}</span>
              </li>
            ))}
          </Rows>
        </Section>
      )}

      <Section title="各項說明" aside={<AiBadge />}>
        {grading.explanations_from_excluded_rater ? (
          <p className="mb-3 max-w-3xl text-muted">
            給詳細說明的那位評分者，分數和另外兩位差距較大、沒有被採用，所以各項說明與改進建議已省略；請看下方各評分者的評語。
          </p>
        ) : null}
        <dl className={rowsCls}>
          {ESSAY_CRITERIA.map((c) => (
            <div key={c} className="py-3 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-6">
              <dt className="font-bold">
                {ESSAY_CRITERION_LABELS[c]}{' '}
                <span className="font-normal tabular-nums text-muted">
                  {formatScore(grading.criteria[c].score)}／{ESSAY_CRITERION_MAX[c]}
                  {selfScores ? `（自評 ${selfScores[c]}）` : ''}
                </span>
              </dt>
              <dd className="mt-0.5 max-w-3xl lg:max-w-none lg:mt-0">{grading.criteria[c].explanation_zh}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {grading.paragraph_advice.length > 0 && (
        <details className="group border-t border-line pt-3">
          <summary className={`${disclosureSummaryCls} text-section font-bold`}>
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4"><span>逐段建議（{grading.paragraph_advice.length}）</span> <AiBadge /></span>
            <DisclosureChevron />
          </summary>
          <ol className={rowsCls}>
            {[...grading.paragraph_advice]
              .sort((a, b) => a.paragraph_index - b.paragraph_index)
              .map((p) => (
                <li key={p.paragraph_index} className="max-w-3xl lg:max-w-none py-3">
                  <span className="font-semibold">第 {p.paragraph_index + 1} 段：</span>
                  {p.advice_zh}
                </li>
              ))}
          </ol>
        </details>
      )}

      <details className="group border-t border-line pt-3">
        <summary className={`${disclosureSummaryCls} text-section font-bold`}>
          <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4"><span>標出的錯誤（{grading.errors.length}）</span> <AiBadge /></span>
          <DisclosureChevron />
        </summary>
        {categories.length > 1 && (
          <div role="group" aria-label="依類型篩選" className="mt-3 flex flex-wrap gap-2">
            {(['all', ...categories] as const).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={filter === c}
                onClick={() => setFilter(c)}
                className={chipCls(filter === c)}
              >
                {c === 'all' ? '全部' : ERROR_CATEGORY_LABELS[c]}
              </button>
            ))}
          </div>
        )}
        <h3 className="mt-4 text-meta font-semibold text-muted">你的作文</h3>
        {text ? <HighlightedText text={text} errors={shown} idPrefix={idPrefix} className="mt-1" /> : <p className="mt-1 text-muted">（沒有內容）</p>}
        {shown.length > 0 && (
          <Rows as="ol" className="mt-2">
            {shown.map((e) => {
              const err = grading.errors[e.index];
              if (!err) return null;
              return (
                <ErrorRow
                  key={e.index}
                  id={`${idPrefix}-${e.n}`}
                  n={e.n}
                  category={err.category}
                  where={`第 ${err.paragraph_index + 1} 段`}
                  excerpt={err.excerpt}
                  suggestion={err.suggestion}
                >
                  {err.explanation_zh}
                </ErrorRow>
              );
            })}
          </Rows>
        )}
      </details>

      {grading.rewrite && (
        <details className="group border-t border-line pt-3">
          <summary className={`${disclosureSummaryCls} text-section font-bold`}>
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-4">保留原意的參考改寫 <AiBadge /></span>
            <DisclosureChevron />
          </summary>
          <p lang="en" className="mt-2 max-w-3xl pb-3 font-exam text-lg leading-8 whitespace-pre-wrap break-words">
            {grading.rewrite}
          </p>
        </details>
      )}

      <Section title="評分者" aside={<AiBadge />}>
        <p className="max-w-3xl text-muted">
          兩位 AI 評分者各自評分，最後分數取平均{grading.third_rater_used ? '；兩位差距過大，加了第三位，取最接近的兩個平均' : ''}。
        </p>
        <div className="mt-3 max-w-3xl lg:max-w-none overflow-x-auto" role="region" aria-label="各評分者分數" tabIndex={0}>
          <table className="w-full min-w-[22rem] border-collapse text-meta">
            <thead>
              <tr className="text-left text-muted">
                <th scope="col" className="py-2 pr-3 font-medium">
                  評分者
                </th>
                {ESSAY_CRITERIA.map((c) => (
                  <th key={c} scope="col" className="py-2 pr-3 text-right font-medium">
                    {ESSAY_CRITERION_LABELS[c]}
                  </th>
                ))}
                <th scope="col" className="py-2 text-right font-medium">
                  總分
                </th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {raters.map((r) => (
                <tr key={r.role} className="border-t border-line">
                  <th scope="row" className="py-2 pr-3 text-left font-normal">
                    {RATER_LABELS[r.role]}
                    {r.off_topic ? '（判離題）' : ''}
                  </th>
                  {ESSAY_CRITERIA.map((c) => (
                    <td key={c} className="py-2 pr-3 text-right">
                      {r.scores[c]}
                    </td>
                  ))}
                  <td className="py-2 text-right">{formatScore(r.total)}</td>
                </tr>
              ))}
              <tr className="border-t border-line font-bold">
                <th scope="row" className="py-2 pr-3 text-left">
                  平均
                </th>
                {ESSAY_CRITERIA.map((c) => (
                  <td key={c} className="py-2 pr-3 text-right">
                    {formatScore(grading.criteria[c].score)}
                  </td>
                ))}
                <td className="py-2 text-right">{formatScore(grading.final_score)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ul className="mt-3 space-y-2">
          {raters
            .filter((r) => r.comment_zh)
            .map((r) => (
              <li key={r.role} className="max-w-3xl lg:max-w-none">
                <span className="font-semibold">{RATER_LABELS[r.role]}：</span>
                {r.comment_zh}
              </li>
            ))}
        </ul>
      </Section>
    </div>
  );
}
