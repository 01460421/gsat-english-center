/** 交卷結果：選擇題自動批改、非選擇題自評、和全國平均比、各大題、逐題結果。 */
import {
  CHINESE_ITEM_TYPE_LABELS,
  chineseAnswerText,
  chineseCorrectRate,
  scoreChinesePaper,
  type ChineseTally,
} from '@gsat/shared';
import { useId, useMemo, type ReactNode, type RefObject } from 'react';
import { resultCardCls } from '../../../components/ui/Card';
import { Disclosure } from '../../../components/ui/Disclosure';
import { ScrollRegion, numCls, tableCls, tdCls, thCls } from '../../../components/ui/Table';
import { useAttemptSelector } from '../../exams/AttemptContext';
import { EarlierAttempts, ResultHeading, type Redo } from '../../exams/redo/RedoParts';
import { formatDuration } from '../../math/components/PaperToolbar';
import { writtenKey } from '../attempt';
import { useSelfScores } from '../../exams/selfScores';
import { PaperHints } from '../../foundation/hints';
import { itemName, setItems, type ChineseSet } from '../sets';
import { sectionName } from './PaperParts';
import { STATUS_TEXT, STATUS_TONE, answerList, chineseItemAnchorId } from './ChineseItem';

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const rateOf = (t: ChineseTally) => (t.autoMax > 0 ? t.earned / t.autoMax : 1);

function Stat({ label, value, max, note, big = false }: { label: string; value: string; max?: string; note?: ReactNode; big?: boolean }) {
  return (
    <div className={big ? 'col-span-2' : undefined}>
      <p className="text-meta text-muted">{label}</p>
      <p className={big ? 'text-hero-lg tabular-nums' : 'text-2xl font-semibold tabular-nums'}>
        {value}
        {max !== undefined && <span className={`${big ? 'text-lg' : 'text-base'} font-normal text-muted`}>／{max}</span>}
      </p>
      {note && <p className="text-meta text-muted tabular-nums">{note}</p>}
    </div>
  );
}

export function ResultSummary({ set, headingRef, redo, onJump, actions }: {
  set: ChineseSet;
  headingRef: RefObject<HTMLHeadingElement | null>;
  redo: Redo;
  /** 跳到一題；被篩掉的題目也要到得了。 */
  onJump: (label: string) => void;
  actions: ReactNode;
}) {
  const answers = useAttemptSelector((s) => s.answers);
  const elapsed = useAttemptSelector((s) => s.elapsedSec);
  const limit = useAttemptSelector((s) => s.timeLimitSec);
  const reason = useAttemptSelector((s) => s.submitReason);
  const { scores } = useSelfScores();
  const score = useMemo(() => scoreChinesePaper(set, answers), [set, answers]);
  const items = useMemo(() => setItems(set), [set]);
  const titleId = useId();

  const constructed = items.filter((i) => i.type === 'constructed');
  const selfDone = constructed.filter((i) => scores[i.label] !== undefined);
  const selfTotal = selfDone.reduce((n, i) => n + (scores[i.label]?.score ?? 0), 0);
  const choice = items.filter((i) => i.type !== 'constructed');
  // 官方公布的是每題的答對率（多選是得分率）：乘上配分加起來就是全國平均得分。每題都有才算，不拿一部分的題目來比。
  const rates = choice.map(chineseCorrectRate);
  const national = rates.length > 0 && rates.every((r) => r !== null) ? choice.reduce((n, item, i) => n + item.points * (rates[i] ?? 0), 0) : null;
  const bySection = useMemo(() => set.sections.map((section) => ({ section, tally: scoreChinesePaper({ sections: [section] }, answers) })).filter((s) => s.tally.autoCount > 0), [set, answers]);

  return (
    <section aria-labelledby={titleId} className="border-t border-line pt-6 lg:border-t-0 lg:pt-0">
      <div className={resultCardCls}>
      <ResultHeading id={titleId} headingRef={headingRef} redo={redo} />
      {reason === 'timeout' && <p className="mt-1 font-medium text-bad">時間到，已自動交卷。</p>}
      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-5 sm:flex sm:flex-wrap sm:gap-x-12">
        {score.autoCount > 0 && (
          <Stat
            big
            label="選擇題（自動批改）"
            value={fmt(score.earned)}
            max={fmt(score.autoMax)}
            note={
              <>
                全對 {score.correctCount}／{score.autoCount} 題，未答 {score.autoCount - score.answeredCount} 題
                {national !== null && <span className="block">全國平均約 {fmt(Math.round(national))} 分（由官方答對率換算）</span>}
              </>
            }
          />
        )}
        {score.manualMax > 0 && (
          <Stat label="非選擇題（自評）" value={selfDone.length > 0 ? fmt(selfTotal) : '—'} max={fmt(score.manualMax)} note={`已評 ${selfDone.length}／${constructed.length} 題`} />
        )}
        <Stat label="用時" value={formatDuration(elapsed)} note={limit === null ? '練習模式' : `限時 ${Math.round(limit / 60)} 分鐘`} />
      </div>
      </div>
      <EarlierAttempts redo={redo} />
      {score.manualMax > 0 && selfDone.length < constructed.length && (
        <p className="mt-4 text-meta">
          還有非選擇題沒自評：
          {constructed
            .filter((i) => scores[i.label] === undefined)
            .map((i) => (
              <a
                key={i.label}
                href={`#${chineseItemAnchorId(i.label)}`}
                onClick={(e) => {
                  e.preventDefault();
                  onJump(i.label);
                }}
                className="mr-3 inline-flex min-h-11 items-center text-primary underline lg:min-h-9"
              >
                {itemName(i)}
              </a>
            ))}
        </p>
      )}

      <div className="mt-6 grid gap-x-12 gap-y-6 lg:grid-cols-2">
        {bySection.length > 1 && (
          <div>
            <h3 className="text-card font-bold">{set.kind === 'paper' ? '各大題' : '各年度'}</h3>
            <table className={`mt-2 ${tableCls}`}>
              <caption className="sr-only">{set.kind === 'paper' ? '各大題' : '各年度'}選擇題成績</caption>
              <thead>
                <tr>
                  <th scope="col" className={thCls}>{set.kind === 'paper' ? '大題' : '年度'}</th>
                  <th scope="col" className={`${thCls} ${numCls}`}>全對</th>
                  <th scope="col" className={`${thCls} ${numCls}`}>得分</th>
                  {/* 很窄的手機：大題名稱放得下比較重要，得分率可以從得分看出來。 */}
                  <th scope="col" className={`${thCls} ${numCls} max-[23rem]:hidden`}>得分率</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {bySection.map(({ section, tally }) => (
                  <tr key={section.id}>
                    <th scope="row" className={`${tdCls} min-w-[6.5em] font-normal`}>{sectionName(section)}</th>
                    <td className={`${tdCls} ${numCls}`}>{tally.correctCount}／{tally.autoCount}</td>
                    <td className={`${tdCls} ${numCls}`}>{fmt(tally.earned)}／{fmt(tally.autoMax)}</td>
                    <td className={`${tdCls} ${numCls} max-[23rem]:hidden`}>{pct(rateOf(tally))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {set.kind === 'paper' && (
        <PaperHints
          paper={set.id}
          wrong={choice
            .filter((i) => {
              const o = score.items[i.label];
              return o?.kind === 'auto' && (o.status === 'wrong' || o.status === 'partial');
            })
            .map((i) => i.label)}
        />
      )}

      <Disclosure summary={`逐題結果（${items.length} 題）`} className="mt-6 border-t border-line pt-2">
        <ScrollRegion label="逐題結果" className="mt-1">
          <table className={`${tableCls} [&_tbody_td]:py-1 [&_tbody_td]:align-middle [&_tbody_th]:align-middle`}>
            <caption className="sr-only">逐題結果</caption>
            <thead>
              <tr>
                {['題號', '題型', '結果', '你的答案', '正確答案'].map((h) => (
                  <th key={h} scope="col" className={`${thCls} whitespace-nowrap`}>{h}</th>
                ))}
                <th scope="col" className={`${thCls} ${numCls} whitespace-nowrap`}>得分</th>
                <th scope="col" className={`${thCls} ${numCls} whitespace-nowrap`}>全國</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {items.map((item) => {
                const o = score.items[item.label];
                const self = scores[item.label];
                const rate = chineseCorrectRate(item);
                return (
                  <tr key={item.label}>
                    <th scope="row" className={`${tdCls} py-0 font-normal`}>
                      <a
                        href={`#${chineseItemAnchorId(item.label)}`}
                        onClick={(e) => {
                          e.preventDefault();
                          onJump(item.label);
                        }}
                        className="inline-flex min-h-11 min-w-11 items-center text-primary underline lg:min-h-9"
                      >
                        {item.no}
                      </a>
                    </th>
                    <td className={`${tdCls} whitespace-nowrap`}>{CHINESE_ITEM_TYPE_LABELS[item.type].replace('題', '')}</td>
                    <td className={`${tdCls} font-semibold whitespace-nowrap ${o?.kind === 'auto' ? STATUS_TONE[o.status] : 'text-muted'}`}>
                      {o?.kind === 'auto' ? STATUS_TEXT[o.status] : self ? '已自評' : '待自評'}
                    </td>
                    <td className={`${tdCls} whitespace-nowrap`}>{item.type === 'constructed' ? (answerList(answers[writtenKey(item.label)]).some((t) => t.trim() !== '') ? '已寫' : '沒打字') : answerList(answers[item.label]).join('') || '—'}</td>
                    <td className={`${tdCls} whitespace-nowrap`}>{item.type === 'constructed' ? '見詳解' : chineseAnswerText(item)}</td>
                    <td className={`${tdCls} ${numCls} whitespace-nowrap`}>
                      {o?.kind === 'auto' ? fmt(o.earned) : self ? fmt(self.score) : '—'}／{fmt(item.points)}
                    </td>
                    <td className={`${tdCls} ${numCls}`}>{rate === null ? '—' : pct(rate)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollRegion>
        <p className="mt-3 text-meta text-muted">多選題每題 4 分：錯一個選項得 2.4 分，錯兩個得 0.8 分，錯三個以上或沒作答 0 分。「全國」是官方公布的答對率，多選題是得分率；非選擇題官方沒有公布。</p>
      </Disclosure>
      <div className="mt-3">{actions}</div>
    </section>
  );
}
