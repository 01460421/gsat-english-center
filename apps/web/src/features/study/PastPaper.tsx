/**
 * 歷屆試題各科的作答頁放一行 <PastPaper>：交卷、看答案時把對錯記到單元（pastPaper.ts），沒記成時寫明並給「再試一次」。
 * 只有在這個分頁做的才記；別的分頁交卷同步過來的，那邊已經記過了。
 */
import { tutorUnitKey } from '@gsat/shared';
import { useEffect, useId, useLayoutEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert';
import { btn } from '../../components/ui/buttons';
import { loadPaperUnits, loadUnitIndex, unitOfRef, type PaperUnits, type UnitIndex } from '../../data/units';
import { useAttemptSelector, useAttemptStore } from '../exams/AttemptContext';
import { isEmptyAnswer, type AttemptState } from '../exams/attempt';
import { dayLabel, taiwanDay } from '../tutor/day';
import { unitPath } from '../tutor/paths';
import { reviewEntries } from '../tutor/review';
import { prefsOf, useRecords } from '../tutor/store';
import { useStudyLock } from './owner';
import { autoAnswers, autoWrong, isNoted, missesIn, missesOf, notePastPaper, savePast, topicOfUnit, topicPath, unitsOfPaper, usePastState, type PastAnswer } from './pastPaper';

type Outcomes = Parameters<typeof autoAnswers>[0];
/** 作答紀錄的鍵 → 哪一份卷子的哪一題（依主題挑題的頁面，一次有好幾份卷子）。 */
export type PastPlace = (key: string) => readonly [paper: string, label: string] | null;

/**
 * paper：整份卷子，作答紀錄的鍵就是題號；依主題挑題的頁面改給 place。
 * score 收到作答與這次要看的鍵，回傳計分結果；要下載卷子才算得出來的可以回 Promise。
 */
export function PastPaper({ paper, place, score }: { paper?: string; place?: PastPlace; score: (answers: AttemptState['answers'], keys: readonly string[]) => Outcomes | Promise<Outcomes> }) {
  const store = useAttemptStore();
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  // 在別的效果之前掛上：時間早就到了的考卷，計時器一啟動就會交卷。
  useLayoutEffect(() => {
    store.onGraded = (seen) => {
      const s = store.getState();
      const at = s.submittedAt === null ? Date.now() : Date.parse(s.submittedAt);
      // 練習模式交卷：看過答案的已經記過，沒寫也沒看的不算錯。
      const keys = seen ?? (s.mode === 'exam' ? null : Object.keys(s.answers).filter((k) => !isEmptyAnswer(s.answers[k]!) && !s.revealed.includes(k)));
      const save = (outcomes: Outcomes): void => {
        const papers = new Map<string, PastAnswer[]>();
        for (const { key, ok } of autoAnswers(outcomes)) {
          if (keys !== null && !keys.includes(key)) continue;
          const [id, label] = (paper !== undefined ? ([paper, key] as const) : place?.(key)) ?? [];
          if (id !== undefined && label !== undefined) papers.set(id, [...(papers.get(id) ?? []), { label, ok }]);
        }
        for (const [id, answers] of papers) void notePastPaper(id, answers, at);
      };
      const outcomes = score(s.answers, keys ?? []);
      // 卷子讀不到就算不出對錯；要看得到題目才按得到「看答案」，所以幾乎不會發生。
      if (outcomes instanceof Promise) void outcomes.then(save, () => undefined);
      else save(outcomes);
    };
    return () => {
      store.onGraded = null;
    };
  });
  // 對照先載好，交卷時才不用等；失敗了交卷時會再載一次。
  useEffect(() => {
    if (paper !== undefined && !submitted) loadPaperUnits(paper).catch(() => undefined);
  }, [paper, submitted]);
  const wrong = (): string[] => {
    const s = store.getState();
    const outcomes = score(s.answers, []);
    return outcomes instanceof Promise ? [] : autoWrong(outcomes, s);
  };
  return <PastPaperNote paper={paper} done={submitted} wrong={wrong} />;
}

/** 整份沒寫時會有二十幾個單元，先列錯最多的這幾個。 */
const SHOWN = 5;
/**
 * 還沒記到，或「可以加強的單元」（done：交卷之後才列）。paper 不給是全部還沒記到的。
 * wrong：寫錯的題號；沒有記錄可以看時（這個功能之前交的卷、學習紀錄是別人的）從這裡算。
 */
export function PastPaperNote({ paper, done = true, wrong }: { paper?: string; done?: boolean; wrong?: () => string[] }) {
  const { failed, busy, skipped, waiting } = usePastState();
  const lock = useStudyLock();
  const records = useRecords();
  const [all, setAll] = useState(false);
  const [data, setData] = useState<{ paper: string; index: UnitIndex; file: PaperUnits | null; units: PaperUnits['units'] } | null>(null);
  const titleId = useId();
  const listed = done && paper !== undefined;
  const official = listed && !paper.includes('@');
  const saved = useMemo(() => (listed && lock === null ? missesIn(records, paper) : null), [listed, lock, paper, records]);
  /** 從記錄看，還是從這次的作答算。正在記的時候先不算，免得閃一下。 */
  const noted = useMemo(() => paper !== undefined && lock === null && isNoted(records, paper), [lock, paper, records]);
  const direct = official && !noted && !(paper in waiting && lock === null);
  const needed = direct || (saved?.units.length ?? 0) > 0;
  useEffect(() => {
    if (!needed || paper === undefined) return;
    let alive = true;
    Promise.all([loadUnitIndex(), official ? loadPaperUnits(paper) : null, official ? unitsOfPaper(paper) : {}]).then(
      ([index, file, units]) => alive && setData({ paper, index, file, units }),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [needed, official, paper]);

  const mine = lock !== null ? [] : [...failed].filter((id) => (paper === undefined ? !id.includes('@') : id === paper));
  const working = mine.some((id) => busy.has(id));
  const ready = data !== null && data.paper === paper ? data : null;
  const misses = ready === null ? null : direct ? missesOf(wrong?.() ?? [], ready.units) : saved;
  const track = prefsOf(records).math_track ?? undefined;
  /** 這個單元排在哪一天複習；沒有排、或算不出來的不寫，不說每一個都會出現。 */
  const day = taiwanDay();
  // 單元題庫的題（題型練習）排的是那幾題，歷屆題排的是單元。
  const plans = direct ? [] : reviewEntries(records, day).filter((e) => e.kind === 'unit' || (paper !== undefined && e.key.startsWith(`bank:${paper}#`)));
  const dueOf = (unit: string): string | null => {
    const due = plans.flatMap((e) => (tutorUnitKey(e.unit) === unit && e.due !== null ? [e.due] : [])).sort()[0];
    return due ? dayLabel(due <= day ? day : due) : null;
  };
  // 還不知道這台的紀錄是誰的：先不寫，免得閃一下又換掉。
  if (lock === 'loading') return null;
  return (
    <>
      {lock !== null && (paper === undefined ? skipped.size > 0 : skipped.has(paper)) && (
        <Alert tone="info" role="status">
          <p>這台的學習紀錄是另一位使用者的，所以寫錯的題沒有記到單元複習。這次的作答與成績照常看得到。</p>
        </Alert>
      )}
      {mine.length > 0 && (
        <Alert tone="error" role="status" title="還沒記到單元複習">
          <p>作答與成績都在，只是寫錯的題還沒記到單元。連上網路後再試一次。</p>
          <button type="button" disabled={working} onClick={() => mine.forEach((id) => void savePast(id))} className={btn('secondary', 'sm')}>
            {working ? '記錄中…' : '再試一次'}
          </button>
        </Alert>
      )}
      {mine.length === 0 && paper !== undefined && ready && misses && misses.units.length > 0 && (
        <section aria-labelledby={titleId}>
          <h2 id={titleId} className="text-card font-bold">
            可以加強的單元
          </h2>
          <p role="status" className="text-meta text-muted">
            沒做對的 {misses.count} 題{direct ? '屬於這些單元：' : `記到這些單元，在單元頁看得到${misses.units.some(({ unit }) => dueOf(unit)) ? '；寫了日期的，那天會排進今天的複習' : ''}：`}
          </p>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {(all ? misses.units : misses.units.slice(0, SHOWN)).map(({ unit, n }) => {
              const hit = unitOfRef(ready.index, unit, track);
              const topic = ready.file && topicOfUnit(ready.file, misses.refs, unit);
              const past = topic ? topicPath(paper, topic) : null;
              return (
                hit && (
                  <li key={unit} className="flex flex-wrap items-center justify-between gap-x-6 py-0.5">
                    <Link to={unitPath(hit.subject.code, hit.unit.code)} className="inline-flex min-h-11 items-center text-primary underline">
                      {hit.unit.name}（{n} 題）
                    </Link>
                    {dueOf(unit) && <span className="text-meta text-muted">{dueOf(unit)}複習</span>}
                    {past && (
                      <Link to={past} aria-label={`${hit.unit.name}：這個主題的歷屆題`} className="inline-flex min-h-11 items-center text-meta text-primary underline">
                        這個主題的歷屆題
                      </Link>
                    )}
                  </li>
                )
              );
            })}
          </ul>
          {misses.units.length > SHOWN && !all && (
            <button type="button" onClick={() => setAll(true)} className={btn('link', 'sm')}>
              看全部 {misses.units.length} 個單元
            </button>
          )}
        </section>
      )}
    </>
  );
}
