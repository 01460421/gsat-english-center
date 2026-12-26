/** 交卷結果：選擇題自動批改、非選擇題自評、和全國平均比、各領域、逐題結果。 */
import {
  SCIENCE_DIFFICULTY_LEVELS,
  SCIENCE_FIELDS,
  SCIENCE_FIELD_LABELS,
  SCIENCE_ITEM_TYPE_LABELS,
  scienceAnswerText,
  scienceCorrectRate,
  scoreSciencePaper,
  type ScienceTally,
} from '@gsat/shared';
import { useId, useMemo, type ReactNode, type RefObject } from 'react';
import { resultCardCls } from '../../../components/ui/Card';
import { Disclosure } from '../../../components/ui/Disclosure';
import { ScrollRegion, numCls, tableCls, tdCls, thCls } from '../../../components/ui/Table';
import { useAttemptSelector } from '../../exams/AttemptContext';
import { EarlierAttempts, ResultHeading, type Redo } from '../../exams/redo/RedoParts';
import { formatDuration } from '../../math/components/PaperToolbar';
import { useSelfScores } from '../../exams/selfScores';
import { PaperHints } from '../../foundation/hints';
import { itemName, itemNumber, setItems, type ScienceSet } from '../sets';
import { STATUS_TEXT, STATUS_TONE, answerList, scienceItemAnchorId } from './ScienceItem';

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const rateOf = (t: ScienceTally) => (t.autoMax > 0 ? t.earned / t.autoMax : 1);

/** 四欄的小表格在 320 px 也放得下：很窄的畫面欄距縮小。 */
const narrowCls = 'max-[23.4rem]:[&_td]:px-1.5 max-[23.4rem]:[&_th]:px-1.5';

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

export function ResultSummary({
  set,
  headingRef,
  redo,
  onJump,
  actions,
}: {
  set: ScienceSet;
  headingRef: RefObject<HTMLHeadingElement | null>;
  redo: Redo;
  /** 跳到某一題（被篩選藏起來的也要到得了）。 */
  onJump: (label: string) => void;
  actions: ReactNode;
}) {
  const answers = useAttemptSelector((s) => s.answers);
  const elapsed = useAttemptSelector((s) => s.elapsedSec);
  const limit = useAttemptSelector((s) => s.timeLimitSec);
  const reason = useAttemptSelector((s) => s.submitReason);
  const { scores } = useSelfScores();
  const score = useMemo(() => scoreSciencePaper(set, answers), [set, answers]);
  const items = useMemo(() => setItems(set), [set]);
  const titleId = useId();

  const constructed = items.filter((i) => i.type === 'constructed');
  const selfDone = constructed.filter((i) => scores[i.label] !== undefined);
  const selfTotal = selfDone.reduce((n, i) => n + (scores[i.label]?.score ?? 0), 0);
  const choice = items.filter((i) => i.type !== 'constructed');
  // 官方公布的是每題的答對率（多選是得分率）：乘上配分加起來就是全國平均得分。每題都有才算，不拿一部分的題目來比。
  const rates = choice.map(scienceCorrectRate);
  const national = rates.length > 0 && rates.every((r) => r !== null) ? choice.reduce((n, item, i) => n + item.points * (rates[i] ?? 0), 0) : null;
  const fields = SCIENCE_FIELDS.flatMap((f) => (score.fields[f] ? [{ field: f, tally: score.fields[f] }] : []));
  const rated = rates.some((r) => r !== null);
  // 沒有全國答對率的卷子：改看各難度的得分，難度是本站估計的。
  const levels = rated
    ? []
    : SCIENCE_DIFFICULTY_LEVELS.flatMap((level) => {
        const list = choice.filter((i) => i.level === level);
        const outcomes = list.map((i) => score.items[i.label]);
        const earned = outcomes.reduce((n, o) => n + (o?.kind === 'auto' ? o.earned : 0), 0);
        const correct = outcomes.filter((o) => o?.kind === 'auto' && o.status === 'correct').length;
        return list.length > 0 ? [{ level, count: list.length, correct, earned, max: list.reduce((n, i) => n + i.points, 0) }] : [];
      });
  /** 有丟分的難度裡最基本的一級；都拿滿分就不寫建議。 */
  const firstLost = levels.find((l) => l.earned < l.max);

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
                href={`#${scienceItemAnchorId(i.label)}`}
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
        {fields.length > 1 && (
          <div>
            <h3 className="text-card font-bold">各領域</h3>
            <table className={`mt-2 ${tableCls} ${narrowCls}`}>
              <caption className="sr-only">各領域選擇題成績</caption>
              <thead>
                <tr>
                  <th scope="col" className={thCls}>領域</th>
                  <th scope="col" className={`${thCls} ${numCls}`}>全對</th>
                  <th scope="col" className={`${thCls} ${numCls}`}>得分</th>
                  <th scope="col" className={`${thCls} ${numCls}`}>得分率</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {fields.map(({ field, tally }) => (
                  <tr key={field}>
                    <th scope="row" className={`${tdCls} font-normal whitespace-nowrap`}>{SCIENCE_FIELD_LABELS[field]}</th>
                    <td className={`${tdCls} ${numCls}`}>{tally.correctCount}／{tally.autoCount}</td>
                    <td className={`${tdCls} ${numCls}`}>{fmt(tally.earned)}／{fmt(tally.autoMax)}</td>
                    <td className={`${tdCls} ${numCls}`}>{pct(rateOf(tally))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {levels.length > 0 && (
          <div>
            <h3 className="text-card font-bold">各難度</h3>
            <table className={`mt-2 ${tableCls} ${narrowCls}`}>
              <caption className="sr-only">各難度選擇題成績</caption>
              <thead>
                <tr>
                  <th scope="col" className={thCls}>難度</th>
                  <th scope="col" className={`${thCls} ${numCls}`}>全對</th>
                  <th scope="col" className={`${thCls} ${numCls}`}>得分</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {levels.map((l) => (
                  <tr key={l.level}>
                    <th scope="row" className={`${tdCls} font-normal whitespace-nowrap`}>{l.level}</th>
                    <td className={`${tdCls} ${numCls}`}>{l.correct}／{l.count}</td>
                    <td className={`${tdCls} ${numCls}`}>{fmt(l.earned)}／{fmt(l.max)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-meta text-muted">難度是本站估計的，沒有全國答對率可以對照。{firstLost && `先把「${firstLost.level}」丟掉的分數補回來。`}</p>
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
                <th scope="col" className={`${thCls} ${rated ? numCls : ''} whitespace-nowrap`}>{rated ? '全國' : '難度（估計）'}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {items.map((item) => {
                const o = score.items[item.label];
                const self = scores[item.label];
                const rate = scienceCorrectRate(item);
                return (
                  <tr key={item.label}>
                    <th scope="row" className={`${tdCls} py-0 font-normal`}>
                      <a
                        href={`#${scienceItemAnchorId(item.label)}`}
                        onClick={(e) => {
                          e.preventDefault();
                          onJump(item.label);
                        }}
                        className="inline-flex min-h-11 min-w-11 items-center text-primary underline lg:min-h-9"
                      >
                        {itemNumber(item)}
                      </a>
                    </th>
                    <td className={`${tdCls} whitespace-nowrap`}>{SCIENCE_ITEM_TYPE_LABELS[item.type].replace('題', '')}</td>
                    <td className={`${tdCls} font-semibold whitespace-nowrap ${o?.kind === 'auto' ? STATUS_TONE[o.status] : 'text-muted'}`}>
                      {o?.kind === 'auto' ? STATUS_TEXT[o.status] : self ? '已自評' : '待自評'}
                    </td>
                    <td className={`${tdCls} whitespace-nowrap`}>{answerList(answers[item.label]).join('') || '—'}</td>
                    <td className={`${tdCls} whitespace-nowrap`}>{item.type === 'constructed' ? '見詳解' : scienceAnswerText(item)}</td>
                    <td className={`${tdCls} ${numCls} whitespace-nowrap`}>
                      {o?.kind === 'auto' ? fmt(o.earned) : self ? fmt(self.score) : '—'}／{fmt(item.points)}
                    </td>
                    <td className={rated ? `${tdCls} ${numCls}` : `${tdCls} whitespace-nowrap`}>{rated ? (rate === null ? '—' : pct(rate)) : (item.level ?? '—')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollRegion>
        <p className="mt-3 text-meta text-muted">多選題每答錯一個選項扣五分之二的題分（五個選項時），扣到零分為止，所以會有部分給分。{rated ? '「全國」是官方公布的答對率，多選題是得分率；非選擇題官方沒有公布。' : '難度是本站估計的，不是官方資料。'}</p>
      </Disclosure>
      <div className="mt-3">{actions}</div>
    </section>
  );
}
