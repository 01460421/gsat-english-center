/**
 * 一題與一個題組。單選、多選在本機批改（多選依選項給部分分）；練習模式每題可以看答案，考試模式交卷後才看。
 * 題組的選文：桌機在左欄自己捲動、題目在右欄；手機排在題目上面，作答時畫面下方一直有「看選文」，打開面板對照，關掉回到原本的位置。
 */
import {
  CHINESE_ITEM_TYPE_LABELS,
  CHINESE_UNITS,
  chineseAnswerText,
  chineseCorrectRate,
  chineseOptionCells,
  findChineseRef,
  gradeChineseItem,
  type ChineseGroup,
  type ChineseItem,
} from '@gsat/shared';
import { BookOpenText } from 'lucide-react';
import { use, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { scrollIntoPane } from '../../../components/desktop/scroll';
import { btn } from '../../../components/ui/buttons';
import { OptionList, OptionRow, type OptionResult } from '../../../components/ui/OptionRow';
import { Sheet } from '../../../components/ui/Sheet';
import { useIsDesktop } from '../../../lib/media';
import { useAttemptSelector, useAttemptStore, useQuestionState } from '../../exams/AttemptContext';
import { QuestionColumns, SplitView } from '../../exams/components/SplitView';
import { ItemHint } from '../../foundation/hints';
import { FigureFrame, ZoomButton } from '../../social/components/Media';
import { writtenKey } from '../attempt';
import { PassageNavContext, type PassageNav } from '../passageNav';
import { itemName, itemOrigin, passageName, pastPlace, removedPassages } from '../sets';
import { SolutionView } from '../solutions';
import { ChineseInline, ChineseText, spokenText } from './ChineseText';
import { Notes, PassageList, PassageView, findPassageAnchor, type PassageFocus } from './PassageView';
import { WrittenAnswer } from './WrittenAnswer';

export function chineseItemAnchorId(label: string): string {
  return `zq-${label}`;
}

export const STATUS_TEXT = { correct: '答對', partial: '部分給分', wrong: '答錯', unanswered: '未作答' } as const;
export const STATUS_TONE = { correct: 'text-ok', partial: 'text-ok', wrong: 'text-bad', unanswered: 'text-muted' } as const;

export function answerList(value: string | readonly string[] | null | undefined): readonly string[] {
  if (value === null || value === undefined || value === '') return [];
  return typeof value === 'string' ? [value] : value;
}

/** 選項內容；題本排成表格的選項（「婚前｜婚後」）每一格前面寫欄名，手機上下排、寬一點左右排。 */
function OptionText({ item, letter }: { item: ChineseItem; letter: string }) {
  if (item.removed_options?.includes(letter)) return <span className="text-muted">這個選項的文字已移除，請看官方試題。</span>;
  const header = item.options_header;
  if (!header) return <ChineseInline text={item.options?.[letter] ?? ''} />;
  return (
    <span className="grid gap-x-5 gap-y-1 sm:grid-flow-col sm:auto-cols-fr">
      {chineseOptionCells(item, letter).map((cell, i) => (
        <span key={i} className="min-w-0">
          <span className="block text-meta text-muted">{header[i]}</span>
          <ChineseInline text={cell} />
        </span>
      ))}
    </span>
  );
}

function Option({ item, letter, name, locked, showFeedback }: { item: ChineseItem; letter: string; name: string; locked: boolean; showFeedback: boolean }) {
  const store = useAttemptStore();
  const answer = useAttemptSelector((s) => s.answers[item.label]);
  const [zoomed, setZoomed] = useState(false);
  const figureId = useId();
  const multi = item.type === 'multi';
  const chosen = answerList(answer);
  const checked = chosen.includes(letter);
  const isCorrect = answerList(item.answer).includes(letter);
  const figure = item.options_figures?.[letter];
  const result: OptionResult | undefined = !showFeedback ? undefined : isCorrect ? (checked ? 'correct' : 'missed') : checked ? 'wrong' : 'neutral';
  const onChange = (on: boolean) => {
    if (!multi) store.setAnswer(item.label, letter);
    else store.setAnswer(item.label, (on ? [...chosen, letter] : chosen.filter((c) => c !== letter)).sort());
  };
  return (
    <>
      <OptionRow
        type={multi ? 'checkbox' : 'radio'}
        name={name}
        value={letter}
        letter={letter}
        exam={false}
        checked={checked}
        disabled={locked}
        result={result}
        resultText={multi ? { correct: '選對', missed: '答案，漏選', wrong: '選錯', neutral: undefined }[result ?? 'neutral'] : undefined}
        onChange={onChange}
      >
        <span className="block min-w-0 text-body leading-relaxed break-words whitespace-pre-line">
          <OptionText item={item} letter={letter} />
          {figure && <FigureFrame figure={figure} zoomed={zoomed} id={figureId} />}
        </span>
      </OptionRow>
      {/* 放大按鈕在 label 外面：按它不會選到這個選項。 */}
      {figure && !figure.removed && (
        <li className="pl-11">
          <ZoomButton name={`選項 ${letter} 的圖`} zoomed={zoomed} onToggle={() => setZoomed((z) => !z)} controls={figureId} />
        </li>
      )}
    </>
  );
}

function Feedback({ item }: { item: ChineseItem }) {
  const answer = useAttemptSelector((s) => s.answers[item.label]);
  const examId = useAttemptSelector((s) => s.examId);
  const [paper, label] = pastPlace(item.label) ?? [examId, item.label];
  const outcome = gradeChineseItem(item, answer);
  const rate = chineseCorrectRate(item);
  const units = item.tags.units.map((u) => CHINESE_UNITS[u as keyof typeof CHINESE_UNITS] ?? u).join('、');
  return (
    <div role="status" className="mt-4 space-y-1">
      {outcome.kind === 'auto' && (
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className={`text-card font-bold ${STATUS_TONE[outcome.status]}`}>{STATUS_TEXT[outcome.status]}</span>
          <span className="tabular-nums">
            得分 {outcome.earned}／{outcome.max}
            {item.type === 'multi' && outcome.wrong !== null && outcome.wrong > 0 && <span className="text-muted">（錯 {outcome.wrong} 個選項）</span>}
          </span>
          <span>
            <span className="font-semibold">正確答案：</span>
            {chineseAnswerText(item)}
          </span>
        </p>
      )}
      <p className="text-meta text-muted">
        {rate !== null && <span className="tabular-nums">{item.type === 'multi' ? '全國得分率' : '全國答對率'} {Math.round(rate * 100)}%（官方統計）・</span>}
        {item.level && `${item.level}・`}主題：{units}
      </p>
      {outcome.kind === 'auto' && (outcome.status === 'wrong' || outcome.status === 'partial') && <ItemHint paper={paper} label={label} anchor={chineseItemAnchorId(item.label)} />}
    </div>
  );
}

/** 練習模式的「看答案」：看了就鎖住這一題（同英文歷屆試題）。 */
function RevealButton({ label }: { label: string }) {
  const store = useAttemptStore();
  const visible = useAttemptSelector((s) => s.mode === 'practice' && s.submittedAt === null && !s.revealed.includes(label));
  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={() => {
        store.reveal([label, writtenKey(label)]);
        // 按鈕會消失：焦點移到題目卡，鍵盤與報讀不會掉回頁首。
        document.getElementById(chineseItemAnchorId(label))?.focus({ preventScroll: true });
      }}
      className={btn('secondary', 'sm', 'mt-4')}
    >
      看答案
    </button>
  );
}

/** 題目說的「第三段」：按了跳到那一段。 */
function RefButtons({ item }: { item: ChineseItem }) {
  const { passages, show } = use(PassageNavContext);
  const found = item.refs.flatMap((ref) => {
    const hit = findChineseRef(ref, passages);
    return hit && ref.passage !== null ? [{ text: ref.text, passage: ref.passage, paragraph: ref.paragraph }] : [];
  });
  if (found.length === 0) return null;
  return (
    <p className="mt-2 flex flex-wrap gap-x-4">
      {found.map((r) => (
        <button key={r.text} type="button" onClick={() => show(r.passage, r.paragraph, itemName(item))} className={btn('link', 'sm')}>
          看「{r.text}」
        </button>
      ))}
    </p>
  );
}

/** 手機的「看選文」：黏在題目區下緣，題組看完就停在原處。 */
function PassageButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <div className="pointer-events-none sticky bottom-[calc(var(--bottom-nav-h)+0.75rem)] z-[5] flex justify-end pb-1 lg:hidden">
      <button type="button" aria-haspopup="dialog" onClick={onClick} className={btn('secondary', 'md', 'pointer-events-auto shadow-(--shadow-pop)')}>
        <BookOpenText aria-hidden="true" className="size-4" />
        {label}
      </button>
    </div>
  );
}

/** 選文這麼長（字）以上，單題的選文在手機上也給「看選文」。 */
const LONG_PASSAGE = 150;

/** 面板裡的選文；記得上次捲到哪裡，指定段落時捲到那一段。 */
function usePassageSheet(prefix: string) {
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState<PassageFocus | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const saved = useRef(0);
  const sheetPrefix = `${prefix}s`;
  // Dialog 打開時先把內容捲回最上面（它的 effect 先跑），這裡再捲到要看的地方。
  useEffect(() => {
    const scroller = body.current?.parentElement;
    if (!open || !scroller) return;
    if (focus === null) {
      scroller.scrollTop = saved.current;
      return;
    }
    const el = findPassageAnchor(sheetPrefix, focus);
    if (!el) return;
    scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12;
    el.focus({ preventScroll: true });
  }, [open, focus, sheetPrefix]);
  return {
    open,
    focus,
    body,
    sheetPrefix,
    show: (next: PassageFocus | null) => {
      setFocus(next);
      setOpen(true);
    },
    close: () => {
      saved.current = body.current?.parentElement?.scrollTop ?? 0;
      setOpen(false);
      setFocus(null);
    },
  };
}

export function ChineseItemCard({ item, group }: { item: ChineseItem; group: ChineseGroup }) {
  const { showFeedback, locked } = useQuestionState(item.label);
  const id = useId();
  const nav = use(PassageNavContext);
  const [focus, setFocus] = useState<PassageFocus | null>(null);
  const prefix = `zi-${item.label}`;
  const sheet = usePassageSheet(prefix);
  const origin = itemOrigin(item);
  const removed = removedPassages(item, group.passages);
  const own = item.passages;
  const ownNav = useMemo<PassageNav>(
    () => ({
      passages: [...nav.passages, ...own],
      show: (passage, paragraph, from) => {
        if (own.some((p) => p.id === passage)) setFocus({ passage, paragraph, nonce: Date.now() });
        else nav.show(passage, paragraph, from);
      },
    }),
    [nav, own],
  );
  useEffect(() => {
    if (!focus) return;
    const el = findPassageAnchor(prefix, focus);
    if (!el) return;
    scrollIntoPane(el, { block: 'start' });
    el.focus({ preventScroll: true });
  }, [focus, prefix]);
  const labels = [item.label];
  const long = own.reduce((n, p) => n + p.paragraphs.reduce((m, x) => m + x.text.length, 0), 0) >= LONG_PASSAGE;
  return (
    <PassageNavContext value={ownNav}>
      <article id={chineseItemAnchorId(item.label)} aria-labelledby={`${id}-h`} tabIndex={-1} className="scroll-mt-16 border-t border-line pt-5 pb-9 max-lg:first:border-t-0 lg:scroll-mt-2">
        <QuestionColumns
          columns={group.passages.length === 0}
          stem={
            <>
              <header className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <h3 id={`${id}-h`} className="text-card font-bold">
                  {itemName(item)}
                </h3>
                <span className="text-meta text-muted">
                  {origin && `${origin}・`}
                  {CHINESE_ITEM_TYPE_LABELS[item.type]}・{item.points} 分
                </span>
              </header>
              {removed.length > 0 && (
                <p className="mb-3 rounded-nav border border-dashed border-line-strong px-3 py-2 text-meta">
                  這一題用到的{removed.map((p) => (p.label ? passageName(p) : '選文')).join('、')}已移除，請對照官方試題作答。
                </p>
              )}
              <ChineseText
                text={item.stem}
                figures={item.figures}
                tables={item.tables}
                passages={own.map((p) => (
                  <PassageView key={p.id} passage={p} prefix={prefix} focus={focus} labels={labels} />
                ))}
              />
              {item.notes.length > 0 && (
                <div className="mt-3 space-y-3">
                  <Notes notes={item.notes} boxName={/[右左下上]框/.exec(item.stem)?.[0]} />
                </div>
              )}
              <RefButtons item={item} />
            </>
          }
        >
          {item.type === 'constructed' ? (
            <WrittenAnswer item={item} locked={locked} />
          ) : (
            <OptionList type={item.type === 'multi' ? 'checkbox' : 'radio'} label={`${itemName(item)}：${spokenText(item.stem)}`} className="mt-4">
              {Object.keys(item.options ?? {})
                .sort()
                .map((letter) => (
                  <Option key={letter} item={item} letter={letter} name={`${id}-o`} locked={locked} showFeedback={showFeedback} />
                ))}
            </OptionList>
          )}
          <RevealButton label={item.label} />
          {showFeedback && (
            <>
              <Feedback item={item} />
              <SolutionView item={item} />
            </>
          )}
          {long && group.passages.length === 0 && (
            <>
              <PassageButton onClick={() => sheet.show(null)} label="看選文" />
              <Sheet open={sheet.open} onClose={sheet.close} title={`${itemName(item)}的選文`} size="lg">
                {sheet.open && (
                  <div ref={sheet.body} className="space-y-6">
                    {own.map((p) => (
                      <PassageView key={p.id} passage={p} prefix={sheet.sheetPrefix} focus={sheet.focus} labels={labels} />
                    ))}
                  </div>
                )}
              </Sheet>
            </>
          )}
        </QuestionColumns>
      </article>
    </PassageNavContext>
  );
}

interface GroupProps {
  group: ChineseGroup;
  total: number;
  /** 篩選前這一組的每一題。 */
  labels: readonly string[];
  renumbered: boolean;
}

/** 有共用選文的題組。 */
function PassageGroup({ group, total, labels, renumbered }: GroupProps) {
  const isDesktop = useIsDesktop();
  const [focus, setFocus] = useState<PassageFocus | null>(null);
  const prefix = `zp-${group.id}`;
  const sheet = usePassageSheet(prefix);
  const { show: openSheet } = sheet;
  const openRef = useRef(openSheet);
  useEffect(() => {
    openRef.current = openSheet;
  });
  const reveal = useCallback(
    (passage: string, paragraph: number | null, from?: string) => {
      const next = { passage, paragraph, nonce: Date.now() };
      if (!isDesktop) return openRef.current(next);
      const opener = document.activeElement;
      setFocus(from !== undefined && opener instanceof HTMLElement ? { ...next, back: { name: from, go: () => opener.focus() } } : next);
    },
    [isDesktop],
  );
  const nav = useMemo<PassageNav>(() => ({ passages: group.passages, show: reveal }), [group.passages, reveal]);
  useEffect(() => {
    if (!focus) return;
    const el = findPassageAnchor(prefix, focus);
    if (!el) return;
    scrollIntoPane(el, { block: 'start' });
    el.focus({ preventScroll: true });
  }, [focus, prefix]);
  const nos = group.items.map((i) => i.no);
  const firstNo = renumbered ? null : (group.items[0]?.no ?? null);
  // 頁面裡的「跳到乙文」一律在原地捲；面板裡的捲面板。
  const list = (where: 'page' | 'sheet') => (
    <PassageList
      passages={group.passages}
      prefix={where === 'page' ? prefix : sheet.sheetPrefix}
      focus={where === 'page' ? focus : sheet.focus}
      labels={labels}
      firstNo={firstNo}
      onJump={(passage) => (where === 'page' ? setFocus : sheet.show)({ passage, paragraph: null, nonce: Date.now() })}
    />
  );
  const count = group.items.length < total ? `這裡列出 ${total} 題中的 ${group.items.length} 題` : null;
  return (
    <div className="border-t border-line pt-5 pb-4">
      {(group.heading || group.group_label || count) && (
        <p className="mb-3 text-meta">
          {group.heading && <strong className="mr-2">{group.heading}</strong>}
          {!renumbered && group.group_label && <strong>{group.group_label}</strong>}
          {count && <span className="ml-2 text-muted">{count}</span>}
        </p>
      )}
      <PassageNavContext value={nav}>
        <SplitView scrollPane={isDesktop} passage={list('page')}>
          {group.items.map((item) => (
            <ChineseItemCard key={item.label} item={item} group={group} />
          ))}
          {group.passages.some((p) => !p.removed) && <PassageButton onClick={() => sheet.show(null)} label="看選文" />}
        </SplitView>
      </PassageNavContext>
      <Sheet open={sheet.open && !isDesktop} onClose={sheet.close} title={`第 ${nos.length > 1 ? `${nos[0]}–${nos.at(-1)}` : nos[0]} 題的選文`} size="lg">
        {sheet.open && !isDesktop && <div ref={sheet.body}>{list('sheet')}</div>}
      </Sheet>
    </div>
  );
}

export function ChineseGroupView({ group, total, labels, renumbered }: GroupProps) {
  if (group.passages.length > 0) return <PassageGroup group={group} total={total} labels={labels} renumbered={renumbered} />;
  return (
    <div>
      {group.items.map((item) => (
        <ChineseItemCard key={item.label} item={item} group={group} />
      ))}
    </div>
  );
}
