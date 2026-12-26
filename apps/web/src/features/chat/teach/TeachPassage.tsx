/**
 * 作答卡的選文：沿用歷屆試題的 PassageView（空格、多文本分頁、圖表），只標出這一題的空格或指到的字詞。
 * 文章長時先收合成一小段，捲到這一題的空格，按「展開全文」才全部顯示。
 */
import { ChevronDown } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { btn } from '../../../components/ui/buttons';
import type { ExplanationItem, PracticeFigure } from '../../../data/bank';
import type { ChoiceQuestion, QuestionGroup } from '../../../data/exams';
import { PassageView } from '../../exams/components/Passage';
import { QuestionExtrasContext, type QuestionExtras } from '../../exams/QuestionExtras';
import { blankNumber, refersToHighlights, resolveBlankQuestion } from '../../exams/richText';
import { renderPracticeFigure } from '../../practice/components/PracticeFigure';
import { evidenceHighlights } from '../../practice/evidence';
import { figuresFor } from './teachRefs';

/** 超過這個字數、或有多文本與圖表時先收合（手機約 10 行）。 */
const LONG_CHARS = 420;

function isLong(group: QuestionGroup): boolean {
  return (group.passage?.length ?? 0) > LONG_CHARS || (group.passage_parts?.length ?? 0) > 0 || group.figures.length > 0;
}

/** 收合時把這一題的空格（或指到的字詞）捲到框裡；框沒有捲軸，只有程式會捲。 */
function useScrollToTarget(box: RefObject<HTMLDivElement | null>, collapsed: boolean): boolean {
  const [scrolled, setScrolled] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !collapsed) {
      if (el) el.scrollTop = 0;
      return;
    }
    const place = () => {
      const target = el.querySelector('[data-teach-target], mark');
      const top = target ? target.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop : 0;
      // 第一行到第三行左右就不用捲：從文章開頭看起比較自然。
      el.scrollTop = top > el.clientHeight * 0.6 ? top - el.clientHeight * 0.4 : 0;
      setScrolled(el.scrollTop > 0);
    };
    place();
    if (typeof ResizeObserver === 'undefined') return;
    // 換行會隨寬度改變，轉向或縮放視窗後重新對準。
    const observer = new ResizeObserver(place);
    observer.observe(el);
    return () => observer.disconnect();
  }, [box, collapsed]);
  return scrolled;
}

export function TeachPassage({
  group: full,
  question,
  explanation,
  answered,
  locate,
  open,
  onOpenChange,
}: {
  group: QuestionGroup;
  question: ChoiceQuestion;
  explanation: ExplanationItem | null;
  answered: boolean;
  /** 解析卡按了「在文中標出證據句」。 */
  locate: { label: string; n: number } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const boxId = useId();
  const group = useMemo<QuestionGroup>(() => ({ ...full, group_label: null, figures: figuresFor(full, question) }), [full, question]);
  const long = isLong(group);
  const collapsed = long && !open;
  const scrolled = useScrollToTarget(box, collapsed);

  const highlights = useMemo(() => {
    const own = refersToHighlights({ ...group, questions: [question] });
    const evidence = locate && explanation ? evidenceHighlights(group, { [question.label]: explanation }, locate.label) : [];
    return [...own, ...evidence].sort((a, b) => a.start - b.start || a.end - b.end);
  }, [group, question, explanation, locate]);

  // 作答後才把證據引用的資料標在圖表上（作答前標出來等於洩漏答案）。
  const extras = useMemo<QuestionExtras>(
    () => ({ renderFigure: (figure) => renderPracticeFigure(figure as PracticeFigure, answered ? (explanation?.evidence ?? []) : []), locateRequest: locate }),
    [answered, explanation, locate],
  );

  const renderBlank = (label: string) =>
    resolveBlankQuestion(label, group.questions)?.label === question.label ? (
      <mark data-teach-target className="mx-1 rounded-sm bg-badge-bg px-1 font-bold whitespace-nowrap text-badge-fg ring-2 ring-badge-fg">
        ({blankNumber(label, question)})<span aria-hidden="true">＿＿＿</span>
        <span lang="zh-Hant-TW" className="sr-only">
          （這一題的空格）
        </span>
      </mark>
    ) : undefined;

  const mask = `linear-gradient(to bottom, ${scrolled ? 'transparent, #000 2rem' : '#000'}, #000 calc(100% - 2.5rem), transparent)`;
  return (
    <div className="rounded-control bg-surface-2 p-4">
      <div
        ref={box}
        id={boxId}
        role="group"
        aria-label="選文"
        className={`wrap-anywhere text-base ${collapsed ? 'max-h-60 overflow-hidden' : ''}`}
        style={collapsed ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      >
        <QuestionExtrasContext value={extras}>
          <PassageView group={group} highlights={highlights} renderBlank={renderBlank} />
        </QuestionExtrasContext>
      </div>
      {long && (
        <button type="button" aria-expanded={open} aria-controls={boxId} onClick={() => onOpenChange(!open)} className={btn('ghost', 'sm', 'mt-1 w-full')}>
          {open ? '收合文章' : '展開全文'}
          <ChevronDown aria-hidden="true" className={`size-4 ${open ? 'rotate-180' : ''}`} />
        </button>
      )}
    </div>
  );
}
