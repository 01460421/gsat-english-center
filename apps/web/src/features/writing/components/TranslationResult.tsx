/**
 * 中譯英批改結果（TranslationGradingResult）：每句 0–4 分（0.5 為單位）、一組滿分 8；
 * 順序：總分 → 先改這幾個（扣分最多的三個）→ 逐句細節 → 分數怎麼來。
 * 學生原文上加亮錯誤，下方列出類別、說明（explanation_zh）、建議改法與實際扣分；兩位（必要時三位）評分者的分數。
 * 分數由 Worker 依官方規則計算（writing.ts 檔頭）；這裡只負責呈現。不顯示任何官方參考譯文（D8）。
 */
import {
  RATER_ROLES,
  TRANSLATION_GROUP_MAX,
  TRANSLATION_SENTENCE_MAX,
  type RaterRole,
  type SelfAssessment,
  type TranslationBody,
  type TranslationError,
  type TranslationGradingResult,
} from '@gsat/shared';
import { formatScore } from '../lib/format';
import { Rows, Section, rowLinkCls } from '../../../components/ui/Card';
import { Mark } from '../../../components/ui/Mark';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { Correction, ErrorRow } from './ErrorRow';
import { ERROR_CATEGORY_LABELS, HighlightedText, type MarkedError } from './HighlightedText';
import { AiBadge, AiNotice } from './ui';

export const RATER_LABELS: Record<RaterRole, string> = {
  primary: '第一位評分者',
  second: '第二位評分者',
  third: '第三位評分者',
};

function sortRaters<T extends { role: RaterRole }>(raters: readonly T[]): T[] {
  return [...raters].sort((a, b) => RATER_ROLES.indexOf(a.role) - RATER_ROLES.indexOf(b.role));
}

interface NumberedError extends MarkedError {
  error: TranslationError;
  index: number;
}

function ErrorItem({ e, idPrefix }: { e: NumberedError; idPrefix: string }) {
  const { error } = e;
  return (
    <ErrorRow
      id={`${idPrefix}-${e.n}`}
      n={e.n}
      category={error.category}
      where={error.part !== null ? `第 ${error.part} 部分` : undefined}
      end={error.deducted > 0 ? `扣 ${formatScore(error.deducted)} 分` : error.repeat_of !== null ? '同樣的錯誤只扣一次' : '不另扣分'}
      excerpt={error.excerpt}
      suggestion={error.suggestion}
    >
      {error.explanation_zh}
    </ErrorRow>
  );
}

/** 「先改這幾個」最多列幾個。 */
const TOP_FIXES = 3;

export function TranslationResult({
  grading,
  body,
  set,
  selfAssess = null,
  generic = false,
}: {
  grading: TranslationGradingResult;
  body: TranslationBody | null;
  /** 中文題目（歷屆題傳 TranslationSet，本站仿真題傳 prompts 檔的 items；載不到是 null）。 */
  set: { items: ReadonlyArray<{ stem: string }> } | null;
  /** 送出前的自評（看分數前），結果頁對照用。 */
  selfAssess?: SelfAssessment | null;
  /** AI 聲明不提考試機構名稱（自訂題目）。 */
  generic?: boolean;
}) {
  const raters = sortRaters(grading.raters);
  const selfScores = selfAssess?.kind === 'translation' ? selfAssess.sentence_scores : null;
  const selfTotal = selfScores ? selfScores.reduce((n, x) => n + x, 0) : null;
  const numbered: NumberedError[] = grading.errors.map((error, index) => ({
    error,
    index,
    n: index + 1,
    start: error.start,
    end: error.end,
    excerpt: error.excerpt,
    category: error.category,
  }));
  const sentenceCount = Math.max(grading.sentence_scores.length, body?.items.length ?? 0);
  // 扣分最多的前三個；同分照原本的順序。
  const top = numbered
    .filter((e) => e.error.deducted > 0)
    .sort((a, b) => b.error.deducted - a.error.deducted)
    .slice(0, TOP_FIXES);
  return (
    <div className="space-y-8">
      <section aria-labelledby="t-total">
        <h2 id="t-total" className="text-meta font-semibold text-muted">
          總分
        </h2>
        <div className="mt-1 flex flex-wrap items-end gap-x-10 gap-y-4">
          <p className="text-hero tabular-nums">
            {formatScore(grading.final_score)}
            <span className="text-section font-medium text-muted"> ／ {grading.max_score || TRANSLATION_GROUP_MAX}</span>
          </p>
          <ul className="flex flex-wrap gap-x-8 gap-y-2 pb-1.5">
            {grading.sentence_scores.map((s, i) => (
              <li key={i} className="w-32">
                <span className="flex items-baseline justify-between text-meta">
                  <span className="text-muted">第 {i + 1} 句</span>
                  <span className="font-bold tabular-nums">
                    {formatScore(s)}
                    <span className="font-normal text-muted">／{TRANSLATION_SENTENCE_MAX}</span>
                  </span>
                </span>
                <ProgressBar value={s} max={TRANSLATION_SENTENCE_MAX} className="mt-1 w-full" />
              </li>
            ))}
          </ul>
        </div>
        {selfTotal !== null && <p className="mt-2 text-muted">你的自評：{formatScore(selfTotal)} 分</p>}
        <p className="mt-2 text-muted">
          兩位 AI 評分者的平均{grading.third_rater_used ? '（兩位差距過大，加了第三位，取最接近的兩個平均）' : ''}。
        </p>
        <div className="mt-1">
          <AiNotice generic={generic} />
        </div>
      </section>

      {top.length > 0 && (
        <Section
          title={
            <>
              先改這<Mark>{top.length} 個</Mark>
            </>
          }
          aside={<AiBadge />}
        >
          <Rows as="ol">
            {top.map((e) => (
              <li key={e.index}>
                <a href={`#t-err-${e.error.sentence_index}-${e.n}`} className={`${rowLinkCls} justify-between no-underline`}>
                  <span className="min-w-0 text-lg">
                    <Correction excerpt={e.error.excerpt} suggestion={e.error.suggestion} />
                  </span>
                  <span className="shrink-0 text-right text-meta text-muted">
                    第 {e.error.sentence_index + 1} 句<span className="max-sm:hidden">・{ERROR_CATEGORY_LABELS[e.error.category]}</span>
                    <span className="block tabular-nums">扣 {formatScore(e.error.deducted)} 分</span>
                  </span>
                </a>
              </li>
            ))}
          </Rows>
        </Section>
      )}

      {Array.from({ length: sentenceCount }, (_, i) => {
        const text = body?.items[i]?.text ?? '';
        const errors = numbered.filter((e) => e.error.sentence_index === i);
        const prompt = set?.items[i];
        const score = grading.sentence_scores[i];
        const idPrefix = `t-err-${i}`;
        return (
          <section key={i} aria-labelledby={`t-s-${i}`} className="border-t border-line pt-6">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h2 id={`t-s-${i}`} className="text-section font-bold">
                第 {i + 1} 句
              </h2>
              {score !== undefined && (
                <span className="tabular-nums text-muted">
                  {formatScore(score)}／{TRANSLATION_SENTENCE_MAX} 分
                  {selfScores?.[i] !== undefined ? `（自評 ${formatScore(selfScores[i])}）` : ''}
                </span>
              )}
              {/* 這一段的分數、說明、修正版與錯誤清單都是 AI 寫的，一行標示。 */}
              <span className="ml-auto">
                <AiBadge />
              </span>
            </div>
            {prompt && <p className="mt-2 max-w-3xl">{prompt.stem}</p>}
            <h3 className="mt-4 text-meta font-semibold text-muted">你的譯文</h3>
            {text ? <HighlightedText text={text} errors={errors} idPrefix={idPrefix} className="mt-1" /> : <p className="mt-1 text-muted">（沒有內容）</p>}
            {grading.corrected[i] && (
              <>
                <h3 className="mt-4 text-meta font-semibold text-muted">保留你原意的修正版</h3>
                <p lang="en" className="mt-1 max-w-3xl lg:max-w-none rounded-control bg-ok-soft px-4 py-3 font-exam text-lg break-words">
                  {grading.corrected[i]}
                </p>
              </>
            )}
            {grading.explanation_zh[i] && <p className="mt-4 max-w-3xl">{grading.explanation_zh[i]}</p>}
            {errors.length > 0 ? (
              <>
                <h3 className="mt-5 font-bold">錯誤（{errors.length}）</h3>
                <Rows as="ol">
                  {errors.map((e) => (
                    <ErrorItem key={e.index} e={e} idPrefix={idPrefix} />
                  ))}
                </Rows>
              </>
            ) : (
              <p className="mt-4 text-ok">這句沒有標出錯誤。</p>
            )}
          </section>
        );
      })}

      {raters.length > 0 && (
        <Section title="分數怎麼來" aside={<AiBadge />}>
          <p className="max-w-3xl text-muted">
            每句 {TRANSLATION_SENTENCE_MAX} 分、切成 4 個語意單位，每個錯誤扣 0.5 分、同樣的錯誤只扣一次；句首大寫與標點由程式判定、整句只扣一次。
          </p>
          <div className="mt-3 max-w-3xl lg:max-w-none overflow-x-auto" role="region" aria-label="各評分者分數" tabIndex={0}>
            <table className="w-full min-w-[18rem] border-collapse text-meta">
              <thead>
                <tr className="text-left text-muted">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    評分者
                  </th>
                  {Array.from({ length: sentenceCount }, (_, i) => (
                    <th key={i} scope="col" className="py-2 pr-3 text-right font-medium">
                      第 {i + 1} 句
                    </th>
                  ))}
                  <th scope="col" className="py-2 text-right font-medium">
                    合計
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {raters.map((r) => (
                  <tr key={r.role} className="border-t border-line">
                    <th scope="row" className="py-2 pr-3 text-left font-normal">
                      {RATER_LABELS[r.role]}
                    </th>
                    {Array.from({ length: sentenceCount }, (_, i) => {
                      const s = r.sentences.find((x) => x.sentence_index === i);
                      return (
                        <td key={i} className="py-2 pr-3 text-right">
                          {s ? formatScore(s.score) : '—'}
                        </td>
                      );
                    })}
                    <td className="py-2 text-right">{formatScore(r.score)}</td>
                  </tr>
                ))}
                <tr className="border-t border-line font-bold">
                  <th scope="row" className="py-2 pr-3 text-left">
                    平均（最後分數）
                  </th>
                  {Array.from({ length: sentenceCount }, (_, i) => (
                    <td key={i} className="py-2 pr-3 text-right">
                      {grading.sentence_scores[i] !== undefined ? formatScore(grading.sentence_scores[i]) : '—'}
                    </td>
                  ))}
                  <td className="py-2 text-right">{formatScore(grading.final_score)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </div>
  );
}
