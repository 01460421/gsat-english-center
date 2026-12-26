/** 單元內容共用的小元件：文字（公式、粗體、圖表標記）、圖、表、按了才看得到的答案。 */
import { createContext, Fragment, use, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { btn } from '../../components/ui/buttons';
import { DATA_BASE_URL } from '../../data/client';
import { Tex } from '../math/components/MathText';
import { joinMath, LONG_INLINE_TEX, MATH_CLOSERS as CLOSERS, MATH_OPENERS as OPENERS } from '../math/mathText';
import { ZoomButton } from '../social/components/Media';
import type { UnitFigure, UnitTable } from '../../data/units';
import { isEnglish, mediaKey, parseBlocks, parseInline, type Inline } from './text';
import '../math/math.css';

const isShortMath = (n: Inline | undefined): n is Inline & { kind: 'math' } => n?.kind === 'math' && !n.display;
/** 填空的底線（＿＿＿）連同後面的標點不拆成兩行。 */
const BLANK = /(＿{2,}[、。，；：！？）」』]*)/;

function PlainText({ text }: { text: string }): ReactNode {
  if (!BLANK.test(text)) return text;
  return text.split(BLANK).map((part, i) => (i % 2 === 1 ? <span key={i} className="whitespace-nowrap">{part}</span> : part));
}

type RefName = (media: 'fig' | 'table', index: number) => string;

function Nodes({ nodes, refName }: { nodes: readonly Inline[]; refName: RefName }): ReactNode {
  return nodes.map((n, i) => {
    const [prev, next] = [nodes[i - 1], nodes[i + 1]];
    switch (n.kind) {
      case 'text': {
        let text = n.text;
        if (isShortMath(prev)) text = text.replace(CLOSERS, '');
        if (isShortMath(next)) text = text.replace(OPENERS, '');
        return <PlainText key={i} text={text} />;
      }
      case 'math': {
        const before = !n.display && prev?.kind === 'text' ? (OPENERS.exec(isShortMath(nodes[i - 2]) ? prev.text.replace(CLOSERS, '') : prev.text)?.[0] ?? '') : '';
        const after = !n.display && next?.kind === 'text' ? (CLOSERS.exec(next.text)?.[0] ?? '') : '';
        return <Tex key={i} tex={joinMath(before, n.tex, after)} display={n.display} long={n.tex.length >= LONG_INLINE_TEX} />;
      }
      case 'ref':
        return <Fragment key={i}>{refName(n.media, n.index)}</Fragment>;
      case 'blank':
        return (
          <span key={i} className="mx-0.5 inline-block min-w-14 border-b border-line-strong px-1 text-center font-sans text-meta font-semibold tabular-nums">
            <span className="sr-only">空格</span>({n.label})
          </span>
        );
      case 'b':
        return (
          <strong key={i} className="font-bold">
            <Nodes nodes={n.children} refName={refName} />
          </strong>
        );
      case 'u':
        return (
          <u key={i}>
            <Nodes nodes={n.children} refName={refName} />
          </u>
        );
    }
  });
}

interface MediaSet { figures: readonly UnitFigure[]; tables: readonly UnitTable[] }
/** 題目裡 [[FIG:1]]、[[TABLE:1]] 指的圖與表。 */
const MediaContext = createContext<MediaSet>({ figures: [], tables: [] });
export function MediaScope({ figures, tables, children }: MediaSet & { children: ReactNode }) {
  return <MediaContext value={{ figures, tables }}>{children}</MediaContext>;
}
/** 有兩個以上才編號：「圖 1」。只有一個就叫「圖」。 */
const mediaName = (media: MediaSet, kind: 'fig' | 'table', index: number): string => {
  const word = kind === 'fig' ? '圖' : '表';
  return (kind === 'fig' ? media.figures : media.tables).length > 1 ? `${word} ${index + 1}` : word;
};

/** 一行字（選項、表格的格子、條列的一點）。 */
export function InlineText({ text }: { text: string }) {
  const media = use(MediaContext);
  return <Nodes nodes={parseInline(text)} refName={(kind, i) => mediaName(media, kind, i)} />;
}

/** 一張圖或表。同一組有兩個以上時上面寫「圖 1」「表 1」，題目裡提到時才對得起來。 */
function Media({ kind, index }: { kind: 'fig' | 'table'; index: number }) {
  const media = use(MediaContext);
  const name = mediaName(media, kind, index);
  const body = kind === 'fig' ? media.figures[index] && <Figure figure={media.figures[index]} name={name} /> : media.tables[index] && <DataTable table={media.tables[index]} />;
  if (!body) return null;
  return name.length > 1 ? (
    <div className="space-y-1">
      <p className="font-sans text-meta font-semibold">{name}</p>
      {body}
    </div>
  ) : body;
}

/** 一段文字：分行、條列，標記的位置放圖與表。drawn 是上面已經畫過的圖表：不再畫一次，句子裡改說「上圖」。 */
export function UnitText({ text, className = '', drawn }: { text: string; className?: string; drawn?: ReadonlySet<string> }) {
  const media = use(MediaContext);
  const english = isEnglish(text);
  const refName: RefName = (kind, i) => {
    const name = mediaName(media, kind, i);
    return name.length > 1 ? name : `${drawn?.has(mediaKey(kind, i)) ? '上' : '下'}${name}`;
  };
  return (
    <div lang={english ? 'en' : undefined} className={`space-y-2 break-words ${english ? 'font-exam text-lg leading-relaxed' : ''} ${className}`}>
      {parseBlocks(text).map((b, i) => {
        if (b.kind !== 'line') return drawn?.has(mediaKey(b.kind, b.index)) ? null : <Media key={i} kind={b.kind} index={b.index} />;
        return (
          <p key={i} data-gap={b.gap ? '' : undefined} className={b.bullet ? 'flex gap-2' : undefined}>
            {b.bullet ? (
              <>
                <span aria-hidden="true">•</span>
                <span className="min-w-0">
                  <Nodes nodes={b.children} refName={refName} />
                </span>
              </>
            ) : (
              <Nodes nodes={b.children} refName={refName} />
            )}
          </p>
        );
      })}
    </div>
  );
}

/** 不在 except 裡的圖與表，接在共用題文後面。 */
export function RestMedia({ except }: { except: ReadonlySet<string> }) {
  const media = use(MediaContext);
  const rest = [...media.figures.map((_, i) => ['fig', i] as const), ...media.tables.map((_, i) => ['table', i] as const)];
  return rest.map(([kind, i]) => (except.has(mediaKey(kind, i)) ? null : <Media key={mediaKey(kind, i)} kind={kind} index={i} />));
}

/**
 * 圖：底色固定白色，深色模式也看得清楚線條。先用寬高佔好位置，捲到附近才下載。
 * 「放大」在原地換成大圖，超出的部分在圖框裡捲動，頁面不會水平捲動。
 */
export function Figure({ figure, name = '圖' }: { figure: UnitFigure; name?: string }) {
  const [zoomed, setZoomed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tiny, setTiny] = useState(false);
  const id = useId();
  const img = useRef<HTMLImageElement>(null);
  // 手機上圖縮到原本的六成以下，圖裡的字會看不清楚：在按鈕旁邊說可以放大。
  useResize(img, (el) => setTiny(el.clientWidth > 0 && el.clientWidth < figure.width * 0.6));
  if (failed) return <p className="rounded-nav border border-dashed border-line-strong p-3 text-meta text-muted">圖片暫時讀不到。圖的說明：{figure.alt}</p>;
  return (
    <figure className="report-avoid-break max-w-full">
      <div
        id={id}
        {...(zoomed ? { tabIndex: 0, role: 'group', 'aria-label': `${name}（放大，可以捲動）` } : {})}
        className={`w-fit max-w-full rounded-nav bg-paper p-1.5 ring-1 ring-line ${zoomed ? 'max-h-[85dvh] overflow-auto' : ''}`}
      >
        <img
          ref={img}
          src={`${DATA_BASE_URL}${figure.file}`}
          alt={figure.alt}
          width={figure.width}
          height={figure.height}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          style={{ ['--fig-w' as string]: `${Math.min(figure.width, 600)}px`, ['--fig-ratio' as string]: figure.width / figure.height, width: `${zoomed ? Math.max(Math.round(figure.width * 1.4), 900) : Math.min(figure.width, 600)}px` }}
          className={`block h-auto ${zoomed ? 'max-w-none' : 'max-w-full'}`}
        />
      </div>
      <span className="report-screen-only">
        <ZoomButton name={name} zoomed={zoomed} onToggle={() => setZoomed((z) => !z)} controls={id} />
        {(tiny || zoomed) && <span className="ml-2 text-meta text-muted">{zoomed ? '可以左右滑動' : '圖縮小了，字太小就放大看'}</span>}
      </span>
    </figure>
  );
}

/** 元素大小變了就量一次。 */
function useResize<T extends HTMLElement>(ref: { readonly current: T | null }, measure: (el: T) => void) {
  const latest = useRef(measure);
  useEffect(() => {
    latest.current = measure;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => latest.current(el));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
}

/**
 * 表格。比畫面寬時在自己的框裡左右捲：上面寫出來、右邊蓋一條淡出的邊，第一欄固定（第一欄本身太寬就不固定，不然看不到別欄）。
 */
export function DataTable({ table, label }: { table: UnitTable; label?: string }) {
  const name = table.caption ?? label ?? '表格';
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ wide: false, end: false, pin: false });
  const measure = (el: HTMLDivElement) => {
    const wide = el.scrollWidth > el.clientWidth + 1;
    const first = el.querySelector<HTMLElement>('tr > *')?.offsetWidth ?? 0;
    const next = { wide, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1, pin: wide && first <= el.clientWidth * 0.45 };
    setView((old) => (old.wide === next.wide && old.end === next.end && old.pin === next.pin ? old : next));
  };
  useResize(box, measure);
  const cell = 'border border-line px-2.5 py-1.5 text-left align-top min-w-16';
  const pinned = (i: number, bg: string) => (i === 0 && view.pin ? `sticky left-0 z-[1] ${bg} shadow-[inset_-2px_0_var(--line-strong)] print:static` : '');
  return (
    <div className="report-avoid-break space-y-1">
      {table.caption && (
        <p className="text-meta font-semibold">
          <InlineText text={table.caption} />
        </p>
      )}
      {view.wide && <p className="report-screen-only text-meta text-muted">表格比畫面寬，可以左右滑動</p>}
      <div className="relative">
        {/* tabIndex：鍵盤也要能聚焦後用方向鍵捲（同 components/ui/Table.tsx 的 ScrollRegion）。 */}
        <div ref={box} role="region" aria-label={name} tabIndex={0} onScroll={(e) => measure(e.currentTarget)} className="overflow-x-auto overscroll-x-contain">
          <table className="border-collapse bg-bg text-meta">
            {table.head.length > 0 && (
              <thead className="bg-surface-2">
                <tr>
                  {table.head.map((h, i) => (
                    <th key={i} scope="col" className={`${cell} font-semibold ${pinned(i, 'bg-surface-2')}`}>
                      <InlineText text={h} />
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {table.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((c, i) => (
                    <td key={i} className={`${cell} ${pinned(i, 'bg-bg')}`}>
                      <InlineText text={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {view.wide && !view.end && <div aria-hidden="true" data-more="" className="report-screen-only pointer-events-none absolute inset-y-0 right-0 w-8 bg-linear-to-l from-fg/25 to-transparent" />}
      </div>
      {table.source && <p className="text-meta text-muted">資料來源：{table.source}</p>}
    </div>
  );
}

/** 先想再看：按了才顯示，列印時一律印出來。open 由外面控制時（「全部顯示」）給 open 與 onToggle。 */
export function Reveal({ label, name, open: given, onToggle, children }: { label: string; name: string; open?: boolean; onToggle?: () => void; children: ReactNode }) {
  const [own, setOwn] = useState(false);
  const id = useId();
  const open = given ?? own;
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle ?? (() => setOwn((v) => !v))} className={btn('link', 'sm', 'report-screen-only')}>
        {open ? '收起' : label}
        <span className="sr-only">：{name}</span>
      </button>
      <div id={id} className={open ? '' : 'hidden print:block'}>
        {children}
      </div>
    </div>
  );
}

/** 逐步顯示的解法：一次多看一步。列印時全部印出來。figure 是題目沒提到的對照圖：會洩漏作法，開始看解法才出現。 */
export function Steps({ steps, name, figure, children }: { steps: readonly string[]; name: string; figure?: ReactNode; children: ReactNode }) {
  const [shown, setShown] = useState(0);
  const done = shown >= steps.length;
  const answer = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  // 按下去的按鈕會消失：焦點接到答案，或收起之後的「看第 1 步」，讀屏與鍵盤才不會掉到頁面最上面。
  const [moveTo, setMoveTo] = useState<'answer' | 'first' | null>(null);
  useEffect(() => {
    if (moveTo === null) return;
    (moveTo === 'answer' ? answer : first).current?.focus({ preventScroll: true });
    setMoveTo(null);
  }, [moveTo]);
  const show = (n: number) => {
    setShown(n);
    if (n >= steps.length) setMoveTo('answer');
    else if (n === 0) setMoveTo('first');
  };
  return (
    <div className="space-y-3">
      {figure && <div className={shown > 0 ? '' : 'hidden print:block'}>{figure}</div>}
      <ol className="max-w-3xl space-y-2" aria-live="polite">
        {steps.map((s, i) => (
          <li key={i} className={`flex gap-3 ${i < shown ? '' : 'hidden print:flex'}`}>
            <span className="mt-0.5 shrink-0 text-meta font-semibold text-muted tabular-nums">
              <span className="sr-only">第 </span>
              {i + 1}
              <span className="sr-only"> 步</span>
            </span>
            <UnitText text={s} className="min-w-0 flex-1" />
          </li>
        ))}
      </ol>
      <div ref={answer} tabIndex={-1} role="group" aria-label={`${name}的答案`} className={`outline-none ${done ? '' : 'hidden print:block'}`}>
        {children}
      </div>
      <div className="report-screen-only flex flex-wrap gap-2">
        {!done && (
          <button ref={first} type="button" onClick={() => show(shown + 1)} className={btn('secondary', 'sm')}>
            {shown === 0 ? '看第 1 步' : `看下一步（${shown}／${steps.length}）`}
            <span className="sr-only">：{name}</span>
          </button>
        )}
        {!done && (
          <button type="button" onClick={() => show(steps.length)} className={btn('link', 'sm')}>
            全部顯示
            <span className="sr-only">：{name}</span>
          </button>
        )}
        {done && (
          <button type="button" onClick={() => show(0)} className={btn('link', 'sm')}>
            收起解法，自己再做一次
            <span className="sr-only">：{name}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** 內容來源的一行說明：每頁一處。 */
export const CONTENT_NOTE = '重點與例題由本站用 AI 編寫，沒有經過老師審查，請和課本對照。';
export const BANK_NOTE = '題目由本站用 AI 編寫，不是歷屆試題，也沒有經過老師審查。';
export function solveNote(solved: { groups: readonly string[]; total: number }): string {
  if (solved.groups.length === 0) return '目前沒有「另一次獨立作答」的核對紀錄，答案有疑問時以課本與老師為準。';
  const all = solved.groups.length === solved.total;
  return `${all ? `${solved.total} 個題組都` : `${solved.total} 個題組中，${solved.groups.length} 組`}有另一次獨立作答、答案一致的紀錄（由 AI 作答，不是老師核對）${all ? '' : '，其他還沒有'}。`;
}
