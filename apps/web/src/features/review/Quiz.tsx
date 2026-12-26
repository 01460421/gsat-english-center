/**
 * 題庫作答（docs/design/unit-review.md §5）：10 分鐘版的 4 題、分級小測、自由練習、重做錯題共用。
 *   mode="each"  做完一題就對答案，結果接在最後；mode="all"  全部做完一起對，結果在最上面。
 * 每一次改動都存進這台裝置（store.ts 的 saveSession），重新整理接著做。對過答案的題立刻寫進錯題與「做過的題」。
 */
import { Check as CheckIcon, Lightbulb, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { btn } from '../../components/ui/buttons';
import { calloutCls } from '../../components/ui/Card';
import { Check } from '../../components/ui/Check';
import { fieldCls, labelCls, textareaCls } from '../../components/ui/fields';
import { OptionList, OptionRow, type OptionResult } from '../../components/ui/OptionRow';
import { FillInput } from '../math/components/FillInput';
import { Tex } from '../math/components/MathText';
import { DisclosureChevron } from '../../components/ui/Disclosure';
import { InlineText, MediaScope, RestMedia, UnitText } from './components';
import type { ItemType, UnitGroup, UnitItem } from '../../data/units';
import { TIER_LABELS } from '@gsat/shared';
import { useStudyLock } from '../study/owner';
import { fillWith, gradeItem, isAnswered, numberedTemplate, type Answer, type Grade } from './grade';
import { earlierItems, groupPicked, type Picked } from './pick';
import { forgetMiss, recordResults, saveSession, type ItemResult, type SessionState } from './store';
import { isEnglish, markersIn } from './text';

export const TYPE_LABELS: Record<ItemType, string> = { single: '單選', multi: '多選', fill: '選填', short: '短答', constructed: '非選擇' };

export function newSession(picked: readonly Picked[], mode: SessionState['mode'], label: string, name: string): SessionState {
  return { name, refs: picked.map((p) => p.ref), revs: picked.map((p) => p.item.rev), mode, label, answers: {}, hints: {}, checked: [], accepted: [], self: {}, saved: [], finished: false, at: Date.now() };
}

/** 一題現在的批改（短答改判成對的算對）。 */
export function gradeOf(state: SessionState, p: Picked): Grade {
  const g = gradeItem(p.item, state.answers[p.ref]);
  return state.accepted.includes(p.ref) ? { outcome: 'right', score: 1, off: 0 } : g;
}
export interface Score {
  /** 自動批改的題數、全對的題數、部分給分後的總分。 */
  total: number;
  right: number;
  points: number;
  self: number;
}
export function scoreOf(state: SessionState, picked: readonly Picked[]): Score {
  const auto = picked.filter((p) => p.item.type !== 'constructed');
  const grades = auto.map((p) => gradeOf(state, p));
  return { total: auto.length, right: grades.filter((g) => g.outcome === 'right').length, points: grades.reduce((n, g) => n + g.score, 0), self: picked.length - auto.length };
}
const pointsText = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

const feedbackId = (n: number) => `fb-${n}`;
const itemDomId = (ref: string) => `it-${ref.replace(/[^a-zA-Z0-9]/g, '-')}`;

function resultOf(state: SessionState, p: Picked): ItemResult | null {
  const { outcome } = gradeOf(state, p);
  if (outcome === 'self') return null;
  const result = outcome === 'right' ? ((state.hints[p.ref] ?? 0) > 0 ? 'helped' : 'right') : outcome === 'partial' ? 'partial' : 'wrong';
  return { ref: p.ref, result, skill: p.item.skills[0] ?? null };
}

function Hints({ item, shown, onMore, n }: { item: UnitItem; shown: number; onMore: () => void; n: number }) {
  const list = useRef<HTMLDivElement>(null);
  if (item.hints.length === 0) return null;
  return (
    <div ref={list} tabIndex={-1} role="group" aria-label={`第 ${n} 題的提示`} className="space-y-2 outline-none">
      <ol className="max-w-3xl space-y-2" aria-live="polite">
        {item.hints.slice(0, shown).map((h, i) => (
          <li key={i} className="rounded-control bg-surface-2 px-3 py-2 text-meta">
            <span className="font-semibold">提示 {i + 1}</span>
            <UnitText text={h} />
          </li>
        ))}
      </ol>
      {shown < item.hints.length && (
        <button
          type="button"
          onClick={() => {
            onMore();
            // 最後一層提示打開後按鈕就不見了，焦點留在提示上。
            if (shown + 1 >= item.hints.length) list.current?.focus({ preventScroll: true });
          }}
          className={btn('link', 'sm')}
        >
          <Lightbulb aria-hidden="true" className="size-4" />
          {shown === 0 ? '看提示' : '再看一層提示'}（{shown + 1}／{item.hints.length}）<span className="sr-only">：第 {n} 題</span>
        </button>
      )}
    </div>
  );
}

function OutcomeLine({ grade, item, helped, accepted }: { grade: Grade; item: UnitItem; helped: boolean; accepted: boolean }) {
  if (grade.outcome === 'self') return <p className="font-semibold">對照示範答案，自己勾做到的項目</p>;
  const ok = grade.outcome === 'right';
  const n = item.options?.length ?? 0;
  const text = ok
    ? accepted ? '你判定為答對' : helped ? '答對了（看過提示）' : '答對了'
    : grade.outcome === 'partial' ? `部分答對：${n} 個選項錯 ${grade.off} 個，得 ${pointsText(grade.score * n)}／${n} 分`
    : grade.outcome === 'blank' ? '沒有作答'
    : item.type === 'multi' ? `答錯：${n} 個選項錯 ${grade.off} 個，不給分` : '答錯了';
  const Icon = ok ? CheckIcon : X;
  return (
    <p className={`flex items-center gap-1.5 font-semibold ${ok ? 'text-ok' : 'text-bad'}`}>
      <Icon aria-hidden="true" className="size-4 shrink-0" strokeWidth={2.5} />
      {text}
    </p>
  );
}

/** 標準答案（非選擇題另外寫示範答案）。 */
export function AnswerText({ item }: { item: UnitItem }): ReactNode {
  if (item.type === 'fill' && item.fill) return <Tex tex={`\\displaystyle ${fillWith(item.fill.template, item.fill.cells)}`} />;
  if (item.type === 'short') return <InlineText text={item.accepted?.[0] ?? ''} />;
  return item.answer?.map((k) => `(${k})`).join('') ?? null;
}

/** 對過答案之後：標準答案、解法、每個選項的理由、常見錯誤。 */
export function Feedback({ item, n, grade, helped, accepted, onAccept, self, onSelf }: { item: UnitItem; n: number; grade: Grade; helped: boolean; accepted: boolean; onAccept: () => void; self: readonly number[]; onSelf: (next: number[]) => void }) {
  const reasons = (item.options ?? []).filter((o) => o.why);
  return (
    <div id={feedbackId(n)} tabIndex={-1} className="mt-5 scroll-mt-20 space-y-4 border-l-3 border-line-strong pl-4 outline-none" role="group" aria-label={`第 ${n} 題的解析`}>
      <OutcomeLine grade={grade} item={item} helped={helped} accepted={accepted} />
      {item.type !== 'constructed' && (
        <p>
          <span className="font-semibold">答案：</span>
          <AnswerText item={item} />
        </p>
      )}
      {item.type === 'short' && grade.outcome === 'wrong' && (
        <p className="text-meta text-muted">
          寫法不同但意思一樣？
          <button type="button" onClick={onAccept} className={btn('link', 'sm', 'ml-1')}>
            算我答對
          </button>
        </p>
      )}
      {item.model_answer && (
        <div>
          <h4 className="font-semibold">示範答案</h4>
          <UnitText text={item.model_answer} className="mt-1" />
        </div>
      )}
      {([['也可以這樣寫', item.accept], ['這樣寫還不夠', item.reject]] as const).map(([title, list]) => (list?.length ?? 0) > 0 && (
        <div key={title}>
          <h4 className="font-semibold">{title}</h4>
          <ul className="mt-1 space-y-1">
            {list!.map((t, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden="true">•</span>
                <span className="min-w-0">
                  <InlineText text={t} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {(item.self_check?.length ?? 0) > 0 && (
        <fieldset className="min-w-0">
          <legend className="font-semibold">
            自我檢查（做到 {self.length}／{item.self_check!.length} 項）
          </legend>
          {item.self_check!.map((c, i) => (
            <Check key={i} checked={self.includes(i)} onChange={(e) => onSelf(e.target.checked ? [...self, i] : self.filter((x) => x !== i))} label={<InlineText text={c} />} labelClassName="items-start! py-2" />
          ))}
        </fieldset>
      )}
      {item.steps.length > 0 && (
        <div>
          <h4 className="font-semibold">解法</h4>
          <ol className="mt-1 max-w-3xl space-y-2">
            {item.steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span aria-hidden="true" className="mt-0.5 shrink-0 text-meta font-semibold text-muted tabular-nums">
                  {i + 1}
                </span>
                <UnitText text={s} className="min-w-0 flex-1" />
              </li>
            ))}
          </ol>
        </div>
      )}
      {reasons.length > 0 && (
        <div>
          <h4 className="font-semibold">每個選項為什麼對或錯</h4>
          <dl className="mt-1 space-y-2">
            {reasons.map((o) => (
              <div key={o.key} className="flex gap-3">
                <dt className="shrink-0 font-semibold">({o.key})</dt>
                <dd className="min-w-0 flex-1">
                  <InlineText text={o.why ?? ''} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {item.mistake && (
        <p>
          <span className="font-semibold">常見錯誤：</span>
          <InlineText text={item.mistake} />
        </p>
      )}
    </div>
  );
}

function optionResult(item: UnitItem, key: string, picked: boolean): OptionResult {
  const right = item.answer?.includes(key) ?? false;
  return right ? (picked ? 'correct' : 'missed') : picked ? 'wrong' : 'neutral';
}

export function AnswerInput({ item, n, name, answer, done, right, onAnswer }: { item: UnitItem; n: number; name: string; answer: Answer; done: boolean; right: boolean; onAnswer: (a: string[]) => void }): ReactNode {
  const id = useId();
  if (item.options) {
    const type = item.type === 'multi' ? 'checkbox' : 'radio';
    return (
      <OptionList type={type} label={`第 ${n} 題的選項`} className="mt-4">
        {item.options.map((o) => {
          const on = answer.includes(o.key);
          const english = isEnglish(o.text);
          return (
            <OptionRow
              key={o.key} type={type} name={name} value={o.key} letter={o.key} checked={on} exam={english} {...(done ? { result: optionResult(item, o.key, on) } : {})}
              onChange={(c) => onAnswer(item.type === 'multi' ? (c ? [...answer, o.key].sort() : answer.filter((k) => k !== o.key)) : [o.key])}
            >
              <InlineText text={o.text} />
            </OptionRow>
          );
        })}
      </OptionList>
    );
  }
  if (item.type === 'fill' && item.fill) {
    const cells = item.fill.cells.map((_, i) => `${n}-${i + 1}`);
    const fill = { cells, template: numberedTemplate(item.fill.template, n), answer_cells: Object.fromEntries(cells.map((c, i) => [c, item.fill!.cells[i]!])), answer_latex: '' };
    return <FillInput label={String(n)} fill={fill} values={answer} onChange={onAnswer} disabled={done} showFeedback={done} />;
  }
  if (item.type === 'short')
    return (
      <div className="mt-4 max-w-md">
        <label htmlFor={id} className={labelCls}>
          第 {n} 題的答案
        </label>
        <input
          id={id} type="text" value={answer[0] ?? ''} disabled={done} autoComplete="off" autoCapitalize="off" spellCheck={false}
          onChange={(e) => onAnswer([e.target.value])}
          className={`${fieldCls} ${done ? (right ? 'border-ok' : 'border-bad') : ''}`}
        />
      </div>
    );
  return (
    <div className="mt-4">
      <label htmlFor={id} className={labelCls}>
        第 {n} 題的作答（也可以寫在紙上，這裡留空）
      </label>
      <textarea id={id} rows={4} value={answer[0] ?? ''} disabled={done} onChange={(e) => onAnswer([e.target.value])} className={textareaCls} />
    </div>
  );
}

/**
 * 題組裡沒有出在這一頁的前面幾小題（只給對照，不作答）：後面的題目常常「承上題」。
 * 直接接著的一定打開並附答案；其他收著，要看再打開。
 */
function Earlier({ group, items, needed, drawn }: { group: UnitGroup; items: readonly UnitItem[]; needed: boolean; drawn: ReadonlySet<string> }) {
  return (
    <details open={needed} className="report-expand group rounded-control bg-surface-2 px-4 py-1">
      <summary className="flex min-h-11 cursor-pointer items-center gap-1 text-meta font-semibold [&::-webkit-details-marker]:hidden">
        <DisclosureChevron inline />
        {needed ? '先看同一組前面的題目（下面的題目接著它問）' : '看同一組前面的題目'}
      </summary>
      <ol className="max-w-3xl space-y-4 pb-3">
        {items.map((i) => (
          <li key={i.no} className="space-y-2">
            <p className="text-meta font-semibold text-muted">題組第 {group.items.indexOf(i) + 1} 小題</p>
            <UnitText text={i.stem} drawn={drawn} />
            {i.options && (
              <ul className="space-y-1">
                {i.options.map((o) => (
                  <li key={o.key} className="flex gap-2">
                    <span className="shrink-0">({o.key})</span>
                    <span className="min-w-0">
                      <InlineText text={o.text} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex gap-2">
              <span className="shrink-0 font-semibold">答案</span>
              <div className="min-w-0 flex-1">{i.model_answer ? <UnitText text={i.model_answer} /> : <AnswerText item={i} />}</div>
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}

const hasMedia = (m: { figures: readonly unknown[]; tables: readonly unknown[] }): boolean => m.figures.length + m.tables.length > 0;

/** 一組題目裡，哪些圖表先畫在共用的地方、每一題自己還要畫哪些：每張只畫一次，而且一定看得到。 */
export function mediaPlan(group: UnitGroup, picked: readonly Picked[], earlier: readonly UnitItem[]) {
  const inStem = markersIn([group.stem]);
  const own = picked.map((p) => (p.lead && hasMedia(p.lead) ? new Set<string>() : markersIn([p.lead?.stem, p.item.stem])));
  // 放在沒出的「後面」小題裡的圖不畫：原本就排在這幾題之後。沒標位置的圖表一律畫。
  const later = markersIn(group.items.filter((i) => !earlier.includes(i) && !picked.some((p) => p.item === i)).map((i) => i.stem));
  const before = markersIn(earlier.map((i) => i.stem));
  const skipShared = new Set([...inStem, ...own.flatMap((k) => [...k].filter((x) => !before.has(x))), ...[...later].filter((x) => !before.has(x))]);
  const all = [...group.figures.map((_, i) => `fig${i}`), ...group.tables.map((_, i) => `table${i}`)];
  const shared = all.filter((k) => !skipShared.has(k));
  const drawn = new Set([...inStem, ...shared]);
  const perItem = own.map((k) => {
    const above = new Set(drawn);
    for (const x of k) drawn.add(x);
    return above;
  });
  return { skipShared, hasShared: shared.length > 0, afterShared: new Set([...inStem, ...shared]), perItem };
}

/**
 * 題目自己另有的題文與圖表怎麼畫：接連幾題共用時只畫在第一題。圖表標了位置的畫在標的地方，沒標的接在題文後面。
 * above：這一題上面已經畫過的共用圖表。
 */
function leadOf(items: readonly Picked[], at: number, above: ReadonlySet<string>) {
  const lead = items[at]!.lead!;
  const shared = items.filter((p) => p.lead === lead);
  const show = shared[0] === items[at];
  if (!hasMedia(lead)) return { shared, show: show && lead.stem !== null, before: above, placed: above, drawn: new Set([...above, ...markersIn([lead.stem])]) };
  const all = [...lead.figures.map((_, i) => `fig${i}`), ...lead.tables.map((_, i) => `table${i}`)];
  /** 在題文裡、或只在這一題的題目裡標了位置的。 */
  const inStem = markersIn([lead.stem]);
  const inItem = shared.length === 1 ? new Set([...markersIn([items[at]!.item.stem])].filter((k) => !inStem.has(k))) : new Set<string>();
  const drawn = new Set(all.filter((k) => !inItem.has(k)));
  return { shared, show: show && (lead.stem !== null || drawn.size > 0), before: new Set<string>(), placed: new Set([...inStem, ...inItem]), drawn };
}

export interface QuizProps {
  /** 進度的單元鍵（`科目/單元`）。 */
  unitRef: string;
  /** 做到一半的紀錄存在哪個鍵。 */
  sessionKey: string;
  picked: readonly Picked[];
  initial: SessionState;
  /** 第一次全部對完時呼叫一次。 */
  onFinish?: (score: Score, state: SessionState) => void;
  /** 全部對完之後，成績下面接什麼（再做一組、回單元）。 */
  after?: (score: Score, state: SessionState) => ReactNode;
  /** 每題顯示難度（混合難度時）。 */
  showTier?: boolean;
  /** 按了「開始」才出現的：一打開就把焦點放到第一題，讀屏與鍵盤從這裡接著走。 */
  focusFirst?: boolean;
  /** 共用題文要不要和題目左右對照、怎麼排（國文專區）；不給就排在題目上面。 */
  beside?: { when: (group: UnitGroup, count: number) => boolean; View: ComponentType<{ label: string; passage: ReactNode; children: ReactNode }> };
  /** 對錯記到別的地方（國文專區有自己的紀錄）；不給就記進單元複習的錯題。 */
  results?: { record: (results: readonly ItemResult[]) => boolean; forget: (ref: string) => void };
}

export function Quiz({ unitRef, sessionKey, picked, initial, onFinish, after, showTier = false, focusFirst = false, results, beside }: QuizProps) {
  const [state, setState] = useState(initial);
  const [stored, setStored] = useState(true);
  const lock = useStudyLock();
  const [warned, setWarned] = useState(false);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const groupName = useId();
  const finished = state.finished;
  const justFinished = useRef(false);
  /** 做一題看一題時，最後一題的解析還沒看：結果接在最後面，不把畫面拉走。重新打開時結果在最上面。 */
  const [resultLast] = useState(state.mode === 'each' && !state.finished);
  const root = useRef<HTMLDivElement>(null);
  /** 對答案之後要接焦點的那一題（按鈕已經不在了）。 */
  const [focusOn, setFocusOn] = useState<number | null>(null);
  useEffect(() => {
    if (focusOn === null) return;
    root.current?.querySelector<HTMLElement>(`#${feedbackId(focusOn)}`)?.focus({ preventScroll: true });
    setFocusOn(null);
  }, [focusOn]);
  useEffect(() => {
    if (focusFirst) root.current?.querySelector<HTMLElement>('article h3')?.focus({ preventScroll: true });
  }, [focusFirst]);

  /** 所有改動都走這裡：對過答案的題寫進紀錄，全部對完就算做完。 */
  const update = (change: Partial<SessionState>) => {
    let next: SessionState = { ...state, ...change, at: Date.now() };
    const fresh = picked.filter((p) => next.checked.includes(p.ref) && !next.saved.includes(p.ref));
    let ok = true;
    if (fresh.length > 0) {
      const list = fresh.flatMap((p) => resultOf(next, p) ?? []);
      ok = results ? results.record(list) : recordResults(unitRef, list);
      next = { ...next, saved: [...next.saved, ...fresh.map((p) => p.ref)] };
    }
    if (!next.finished && picked.every((p) => next.checked.includes(p.ref))) {
      next = { ...next, finished: true };
      justFinished.current = true;
    }
    setState(next);
    setStored(saveSession(sessionKey, next) && ok);
    if (next.finished && (justFinished.current || change.accepted)) onFinish?.(scoreOf(next, picked), next);
  };

  useEffect(() => {
    if (!finished || !justFinished.current) return;
    justFinished.current = false;
    if (resultLast) return;
    resultRef.current?.focus({ preventScroll: true });
    resultRef.current?.scrollIntoView({ block: 'start' });
  }, [finished, resultLast]);

  const score = scoreOf(state, picked);
  const answered = picked.filter((p) => isAnswered(p.item, state.answers[p.ref])).length;
  const left = picked.length - answered;
  const number = new Map(picked.map((p, i) => [p.ref, i + 1]));
  const submit = () => {
    if (left > 0 && !warned) setWarned(true);
    else update({ checked: picked.map((p) => p.ref) });
  };

  const result = finished && (
    <section aria-label="結果" className={`${calloutCls} space-y-3`}>
      <h3 ref={resultRef} tabIndex={-1} className="scroll-mt-20 text-section font-bold outline-none">
        {score.total > 0 ? `${state.label}：答對 ${score.right}／${score.total} 題` : `${state.label}：做完了`}
      </h3>
      {score.total > 0 && score.points !== score.right && (
        <p className="text-meta text-muted">
          多選依部分給分計算，得 {pointsText(score.points)}／{score.total} 分。
        </p>
      )}
      {score.self > 0 && <p className="text-meta text-muted">另外 {score.self} 題非選擇題由你自己對照，不算在分數裡。</p>}
      <ul className="flex flex-wrap gap-2" aria-label="每題的結果">
        {picked.map((p) => {
          const { outcome } = gradeOf(state, p);
          const text = outcome === 'right' ? '對' : outcome === 'partial' ? '部分' : outcome === 'self' ? '自評' : '錯';
          return (
            <li key={p.ref}>
              <a href={`#${itemDomId(p.ref)}`} className={`inline-flex min-h-11 items-center gap-1 rounded-nav px-3 text-meta font-semibold tabular-nums underline-offset-2 hover:underline ${outcome === 'right' ? 'bg-ok-soft text-ok' : outcome === 'self' ? 'bg-surface text-fg' : 'bg-bad-soft text-bad'}`}>
                <span className="sr-only">第 </span>
                {number.get(p.ref)}
                <span className="sr-only"> 題</span> {text}
              </a>
            </li>
          );
        })}
      </ul>
      {after?.(score, state)}
    </section>
  );

  return (
    <div ref={root} className={`space-y-6 ${beside ? '[&_[data-gap]]:pt-4' : ''}`}>
      {!stored && (
        <p role="status" className="rounded-control bg-badge-bg px-4 py-3 text-meta text-badge-fg">
          {lock ? '這台的學習紀錄屬於另一位使用者，這次的作答沒有存起來。你可以繼續做，但關掉頁面後會不見。' : '沒有存起來：這個瀏覽器不能存資料（可能是無痕模式，或空間滿了）。你可以繼續做，但關掉頁面後作答與紀錄會不見。'}
        </p>
      )}
      {!resultLast && result}
      {groupPicked(picked).map(({ group, items }) => {
        const earlier = earlierItems(group, items);
        const media = mediaPlan(group, items, earlier.items);
        const alone = !group.stem && items.length === 1 && earlier.items.length === 0;
        const hasPassage = Boolean(group.stem) || (media.hasShared && !alone);
        const range = (list: readonly Picked[]) => `第 ${number.get(list[0]!.ref)}–${number.get(list.at(-1)!.ref)} 題共用`;
        const label = items.length > 1 ? range(items) : `第 ${number.get(items[0]!.ref)} 題的題文`;
        const passage = (
          <div className="space-y-3">
            {group.stem && <UnitText text={group.stem} />}
            <RestMedia except={media.skipShared} />
          </div>
        );
        const Beside = hasPassage && beside?.when(group, items.length) ? beside.View : null;
        const questions = (
          <>
            {earlier.items.length > 0 && <Earlier group={group} items={earlier.items} needed={earlier.needed} drawn={media.afterShared} />}
            {items.map((p, at) => {
              const n = number.get(p.ref) ?? 0;
              const answer = state.answers[p.ref] ?? [];
              const done = state.checked.includes(p.ref);
              const grade = gradeOf(state, p);
              const hints = state.hints[p.ref] ?? 0;
              const has = isAnswered(p.item, answer);
              const headingId = `${itemDomId(p.ref)}-h`;
              const lead = p.lead ? leadOf(items, at, media.perItem[at]!) : null;
              const article = (
                <article key={p.ref} id={itemDomId(p.ref)} aria-labelledby={headingId} className={`break-words scroll-mt-20 border-t border-line pt-5 ${Beside ? 'first:border-t-0 first:pt-0' : ''}`}>
                  <h3 id={headingId} tabIndex={-1} className="scroll-mt-20 outline-none flex flex-wrap items-baseline gap-x-3 text-card font-bold">
                    第 {n} 題
                    <span className="text-meta font-normal text-muted">
                      {TYPE_LABELS[p.item.type]}
                      {showTier && `・${TIER_LABELS[p.tier ?? p.group.tier]}`}
                      {p.note && `・${p.note}`}
                      {p.item.type === 'multi' && '・每個選項分開判斷，選錯會扣分'}
                      {/* 解析裡的「第 1 題」指的是題組裡的第 1 小題，和這一頁的題號不同時寫出來。 */}
                      {!group.origin && group.items.length > 1 && group.items.indexOf(p.item) + 1 !== n && `・題組第 ${group.items.indexOf(p.item) + 1} 小題`}
                    </span>
                  </h3>
                  <div className="mt-2 space-y-3 text-lg leading-relaxed">
                    {lead?.show && (
                      <div className="space-y-3 rounded-control bg-surface-2 p-4 text-base">
                        {lead.shared.length > 1 && <p className="text-meta font-semibold text-muted">{range(lead.shared)}</p>}
                        {p.lead?.stem && <UnitText text={p.lead.stem} drawn={lead.before} />}
                        {hasMedia(p.lead!) && <RestMedia except={lead.placed} />}
                      </div>
                    )}
                    <UnitText text={p.item.stem} drawn={lead?.drawn ?? media.perItem[at]!} />
                    {alone && <RestMedia except={media.skipShared} />}
                  </div>
                  <AnswerInput item={p.item} n={n} name={`${groupName}-${n}`} answer={answer} done={done} right={grade.outcome === 'right'} onAnswer={(a) => update({ answers: { ...state.answers, [p.ref]: a } })} />
                  {!done && (
                    <div className="mt-4 space-y-3">
                      <Hints item={p.item} shown={hints} n={n} onMore={() => update({ hints: { ...state.hints, [p.ref]: hints + 1 } })} />
                      {state.mode === 'each' && (
                        <button type="button" onClick={() => {
                          update({ checked: [...state.checked, p.ref] });
                          setFocusOn(n);
                        }} className={has || p.item.type === 'constructed' ? btn('secondary', 'md') : btn('link', 'sm')}>
                          {p.item.type === 'constructed' ? '看示範答案' : has ? '對答案' : '不會做，直接看答案'}
                          <span className="sr-only">：第 {n} 題</span>
                        </button>
                      )}
                    </div>
                  )}
                  {done && (
                    <Feedback
                      item={p.item} n={n} grade={grade} helped={hints > 0} accepted={state.accepted.includes(p.ref)} self={state.self[p.ref] ?? []}
                      onAccept={() => {
                        if (results) results.forget(p.ref);
                        else forgetMiss(unitRef, p.ref);
                        update({ accepted: [...state.accepted, p.ref] });
                        setFocusOn(n);
                      }}
                      onSelf={(next) => update({ self: { ...state.self, [p.ref]: next } })}
                    />
                  )}
                </article>
              );
              return p.lead && hasMedia(p.lead) ? <MediaScope key={p.ref} figures={p.lead.figures} tables={p.lead.tables}>{article}</MediaScope> : article;
            })}
          </>
        );
        return (
          <MediaScope key={`${group.key}-${items[0]?.ref}`} figures={group.figures} tables={group.tables}>
            {Beside ? <Beside label={label} passage={passage}>{questions}</Beside> : (
              <>
                {hasPassage && (
                  <div className="rounded-control bg-surface-2 p-4">
                    <p className="mb-2 text-meta font-semibold text-muted">{label}</p>
                    {passage}
                  </div>
                )}
                {questions}
              </>
            )}
          </MediaScope>
        );
      })}
      {state.mode === 'all' && !finished && (
        <div className="space-y-2 border-t border-line pt-5">
          <button type="button" onClick={submit} className={btn('primary', 'lg')}>
            {left > 0 && warned ? '還是要對答案' : '全部對答案'}
          </button>
          <p role="status" className="text-meta text-muted">
            {left > 0 ? (warned ? `還有 ${left} 題沒答完，沒答的會算錯。` : `答了 ${answered}／${picked.length} 題`) : `${picked.length} 題都答了`}
          </p>
        </div>
      )}
      {state.mode === 'each' && !finished && (
        <p role="status" className="text-meta text-muted">
          對過答案 {state.checked.length}／{picked.length} 題
        </p>
      )}
      {resultLast && result}
    </div>
  );
}

/** 舊的作答還能不能接著做：題目都還在、內容沒有改過。 */
export function resumable(state: SessionState | null, picked: readonly Picked[]): state is SessionState {
  return state !== null && picked.length === state.refs.length && picked.every((p, i) => p.item.rev === state.revs[i]);
}
