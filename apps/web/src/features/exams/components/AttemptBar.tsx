/**
 * 作答工具列的共用外殼（docs/design/highlighter-redesign.md §4）：英文、數學、社會、模擬考、題庫練習都用這一條。
 *   桌機一行  模式｜計時｜題號列｜已答 n／N（按了打開全部題號）｜交卷；題數多時題號另外排，全部看得到、不用捲：
 *             題數少、但和其他東西擠不進一行時（平板橫放），先收起「作答後開始計時」，再收起模式，還是不行才讓題號另外排一行；
 *             一題接一題的頁（reading）右邊留白夠寬就排成方格放在留白裡，不夠寬或左右對照的頁（wide）折成兩三行
 *   手機兩行  計時、已答、交卷｜題號列（橫向捲動；視窗不到 700px 高時收起來，按「已答」一樣找得到每一題）
 * 題號列在桌機放整份的題號；手機一次放一個大題（題數少的整組放）。題號另外排時在 DOM 裡放最後，Tab 順序和畫面相同。
 * 全部題號依大題分段放在面板裡。
 * 高度寫進 --session-bar-h，捲到某一題時不會被蓋住。
 */
import { Check, ChevronDown, Timer } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react';
import { useStickyHeightVar } from '../../../components/desktop/scroll';
import { useIsDesktop } from '../../../lib/media';
import { useWidthMode } from '../../../lib/contentWidth';
import { btn } from '../../../components/ui/buttons';
import { QuestionStrip, type QuestionStripItem } from '../../../components/ui/QuestionStrip';
import { Sheet } from '../../../components/ui/Sheet';
import { useAttemptSelector } from '../AttemptContext';

/** 整組不到這麼多題就不分大題，題號列一次全放。 */
const WHOLE_STRIP_MAX = 12;

/** 工具列一行裡留給題號列的位置放得下幾題（一題 40px）；更多就讓題號另外排。 */
const INLINE_MAX = { reading: 7, standard: 10, wide: 12 } as const;

/** 一行裡收起了什麼：0 都在；1 收起計時的說明；2 再收起模式；3 收起了也放不下，題號另外排一行。 */
type Fit = 0 | 1 | 2 | 3;

/**
 * 題號列在一行裡放不放得下，由量到的寬度決定（題數、計時、有沒有標記數都會變，不能只看視窗寬度）。
 * 收起來的東西記得它原本多寬，所以視窗拉寬、開始計時之後會自己放回來。
 */
function useInlineFit(ref: RefObject<HTMLDivElement | null>, count: number, enabled: boolean): Fit {
  const [fit, setFit] = useState<Fit>(0);
  const hidden = useRef({ mode: 0, hint: 0 });
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row || !enabled || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const style = getComputedStyle(row);
      const gap = parseFloat(style.columnGap) || 0;
      const hintEl = row.querySelector<HTMLElement>('[data-clock-hint]');
      const hintNow = hintEl?.offsetWidth ?? 0;
      if (!hintEl) hidden.current.hint = 0;
      // 說明和時間之間的間隔（ClockFace 的 gap）一起算。
      else if (hintNow > 0) hidden.current.hint = hintNow + (parseFloat(getComputedStyle(hintEl.parentElement ?? row).columnGap) || 0);
      const modeEl = row.querySelector<HTMLElement>(':scope > [data-bar-mode]');
      if (modeEl && modeEl.offsetWidth > 0) hidden.current.mode = modeEl.offsetWidth + gap;
      // 題號、模式以外的東西；計時裡的說明另外算。
      const others = [...row.children].filter((c): c is HTMLElement => c instanceof HTMLElement && c !== modeEl && !c.matches('[data-strip-layout]') && c.offsetWidth > 0);
      const rest = others.reduce((w, c) => w + c.offsetWidth + gap, 0) - (hintNow > 0 ? hidden.current.hint : 0);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const room = row.clientWidth - rest - count * 2.5 * rem;
      const { mode, hint } = hidden.current;
      setFit(room >= mode + hint ? 0 : room >= mode ? 1 : room >= 0 ? 2 : 3);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    for (const c of row.children) if (!c.matches('[data-strip-layout]')) observer.observe(c);
    return () => observer.disconnect();
  }, [ref, count, enabled]);
  return enabled ? fit : 0;
}

/** 作答中的頁首：短名稱與題數排在一行，把畫面留給題目。 */
export const compactHeaderCls = 'mb-2 flex flex-wrap items-baseline gap-x-3';
export const compactTitleCls = 'text-section font-bold lg:text-title-ws';

export interface AttemptBarItem extends QuestionStripItem {
  /** 有名字的題目（中譯英、英文作文、紙上作答的非選擇題）：面板裡寫全名與狀態，不放進圓圈。 */
  name?: string;
  note?: string;
  /** 有名字、但有題號的題目（國文的非選擇題）：題號列也要有，不然中間會跳號。 */
  inStrip?: boolean;
}

export interface AttemptBarSection {
  id: string;
  label: string;
  items: readonly AttemptBarItem[];
}

/** 時間到自動交卷時，開著的面板要關掉，不然會蓋住成績與「時間到」。和成績同一次繪製，焦點才會停在成績標題。 */
export function useCloseOnSubmit(setOpen: (open: boolean) => void): void {
  const submitted = useAttemptSelector((s) => s.submittedAt !== null);
  const [seen, setSeen] = useState(submitted);
  if (submitted === seen) return;
  setSeen(submitted);
  if (submitted) setOpen(false);
}

/** 面板裡照題本順序：連著的圓圈題號排成一列，有名字的題目夾在原本的位置，不會看起來像漏了題。 */
function runs(items: readonly AttemptBarItem[]): AttemptBarItem[][] {
  const out: AttemptBarItem[][] = [];
  for (const item of items) {
    const last = out.at(-1);
    if (last && (last[0]?.name === undefined) === (item.name === undefined)) last.push(item);
    else out.push([item]);
  }
  return out;
}

export function AttemptBar({
  mode,
  clock,
  answered,
  total,
  sections,
  currentId,
  currentSectionId,
  onJump,
  extra,
  action,
  sheetTop,
  sheetNote,
  sheetSelect,
  children,
  mock = false,
}: {
  /** 模式（桌機顯示在最前面）。 */
  mode: string;
  clock: ReactNode;
  answered: number;
  total: number;
  sections: readonly AttemptBarSection[];
  currentId: string | null;
  /** 目前的大題；不給時由 currentId 找。 */
  currentSectionId?: string | null;
  onJump: (id: string) => void;
  /** 「已答」後面的東西（模擬考的標記數）。 */
  extra?: ReactNode;
  /** 交卷鈕，或「已交卷」。 */
  action: ReactNode;
  /** 面板最上面的控制項與最下面的說明。 */
  sheetTop?: ReactNode;
  sheetNote?: ReactNode;
  /** 面板裡點題號不是跳題時（模擬考的標記）：處理完回傳 true，面板不關。 */
  sheetSelect?: (id: string) => boolean;
  /** 確認交卷那一列。 */
  children?: ReactNode;
  mock?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useStickyHeightVar(ref, '--session-bar-h', { enabled: true });
  const [open, setOpen] = useState(false);
  useCloseOnSubmit(setOpen);
  const [target, setTarget] = useState<string | null>(null);
  // 面板關掉、焦點還給按鈕之後才跳題。
  useEffect(() => {
    if (open || target === null) return;
    onJump(target);
    setTarget(null);
  }, [open, target, onJump]);

  const inStrip = (i: AttemptBarItem) => i.name === undefined || i.inStrip === true;
  const all = sections.flatMap((s) => s.items.filter(inStrip));
  const section =
    sections.find((s) => (currentSectionId ? s.id === currentSectionId : s.items.some((i) => i.id === currentId))) ?? sections[0];
  const isDesktop = useIsDesktop();
  const strip = isDesktop || all.length <= WHOLE_STRIP_MAX ? all : (section?.items.filter(inStrip) ?? []);
  const width = useWidthMode();
  const many = strip.length > INLINE_MAX[width];
  const rowRef = useRef<HTMLDivElement>(null);
  const fit = useInlineFit(rowRef, strip.length, isDesktop && !many && strip.length > 0);
  const apart = many || fit === 3;
  const numbers = strip.length > 0 && (
    <QuestionStrip
      items={strip}
      currentId={currentId}
      onSelect={onJump}
      layout={!many ? 'line' : width === 'reading' ? 'rail' : 'rows'}
      className={`w-full max-lg:[@media(max-height:43.7rem)]:hidden ${apart ? '' : 'order-last lg:order-none lg:w-auto lg:flex-1'}`}
    />
  );
  const pick = (id: string) => {
    if (sheetSelect?.(id)) return;
    setTarget(id);
    setOpen(false);
  };
  return (
    <div
      ref={ref}
      data-attempt-bar=""
      data-mock-toolbar={mock ? '' : undefined}
      className="sticky top-14 z-10 -mx-4 border-b border-line bg-bg px-4 py-1.5 lg:top-0 lg:page-bar lg:border-b-0 lg:py-2"
    >
      <div ref={rowRef} data-fit={fit} className={`group/bar flex flex-wrap items-center gap-x-4 ${apart ? '' : 'lg:flex-nowrap'} lg:gap-x-5`}>
        <span data-bar-mode="" className="hidden text-meta whitespace-nowrap text-muted lg:inline lg:group-data-[fit=2]/bar:hidden">
          {mode}
        </span>
        {clock}
        {!apart && numbers}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className="inline-flex min-h-11 items-center gap-1 text-meta whitespace-nowrap tabular-nums underline decoration-1 hover:decoration-2 lg:ml-auto"
        >
          <span>
            已答 <span className="font-bold">{answered}／{total}</span>
          </span>
          <span className="sr-only">，打開題號</span>
          <ChevronDown aria-hidden="true" className="size-4 text-muted" />
        </button>
        {extra}
        <div className="ml-auto flex min-w-0 items-center lg:ml-0">{action}</div>
        {apart && numbers}
      </div>
      {children}
      <Sheet open={open} onClose={() => setOpen(false)} title="題號">
        <div className="space-y-5">
          {sheetTop}
          {sections.map((s) => (
            <div key={s.id} className="space-y-1">
              {sections.length > 1 && <p className="text-meta font-semibold text-muted">{s.label}</p>}
              {runs(s.items).map((run, r) =>
                run[0]?.name === undefined ? (
                  <QuestionStrip key={r} wrap label={`${s.label}的題號${r > 0 ? `（第 ${run[0]?.number} 題起）` : ''}`} items={run} currentId={currentId} onSelect={pick} />
                ) : (
                  <ul key={r} className="flex flex-wrap gap-2">
                    {run.map((i) => (
                      <li key={i.id}>
                        <button type="button" onClick={() => pick(i.id)} aria-current={i.id === currentId ? 'step' : undefined} className={btn('secondary', 'sm')}>
                          {i.name}
                          <span className="font-normal text-muted">
                            {i.note ?? (i.state === 'empty' ? '還沒答' : '已答')}
                            {i.flag ? '，已標記' : ''}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ),
              )}
            </div>
          ))}
          {sheetNote && <p className="text-meta text-muted">{sheetNote}</p>}
        </div>
      </Sheet>
    </div>
  );
}

/** 計時：灰字標籤＋粗體數字；剩 5 分鐘以內變紅。 */
export function ClockFace({ label, name, value, urgent = false, children }: { label: string; name: string; value: string; urgent?: boolean; children?: ReactNode }) {
  return (
    <span className={`inline-flex items-baseline gap-1.5 text-lg font-bold whitespace-nowrap tabular-nums ${urgent ? 'text-bad' : ''}`}>
      {/* 有小時的時間（1:20:00）在 320px 會把「交卷」擠到下一行：很窄時「剩餘」換成計時圖示，報讀的名稱照樣有。 */}
      {value.length > 5 && <Timer aria-hidden="true" className="-mr-0.5 size-4 self-center text-muted min-[23.4rem]:hidden" />}
      <span className={`text-meta font-normal text-muted ${value.length > 5 ? 'max-[23.4rem]:hidden' : ''}`}>{label}</span>
      <span role="timer" aria-label={name}>
        {value}
      </span>
      {children}
    </span>
  );
}

export function SubmittedMark() {
  return (
    <span className="inline-flex min-h-11 items-center gap-1 text-meta font-semibold text-ok lg:min-h-9">
      <Check aria-hidden="true" className="size-4" strokeWidth={2.5} />
      已交卷
    </span>
  );
}

/** 交卷確認的開關：打開時焦點在「繼續作答」（連按兩次 Enter 不會交卷），收起時回到「交卷」。 */
export function useSubmitConfirm() {
  const [confirming, setConfirming] = useState(false);
  const continueRef = useRef<HTMLButtonElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirming) continueRef.current?.focus();
  }, [confirming]);
  const cancel = () => {
    setConfirming(false);
    submitRef.current?.focus();
  };
  return { confirming, setConfirming, continueRef, submitRef, cancel };
}

export function SubmitButton({ confirming, onClick, ref }: { confirming: boolean; onClick: () => void; ref: Ref<HTMLButtonElement> }) {
  return (
    <button ref={ref} type="button" onClick={onClick} aria-expanded={confirming} className={btn(confirming ? 'secondary' : 'primary', 'sm')}>
      交卷
    </button>
  );
}

export function ConfirmSubmit({
  text,
  onConfirm,
  onCancel,
  continueRef,
  children,
}: {
  text: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  continueRef: Ref<HTMLButtonElement>;
  children?: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label="確認交卷"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel();
      }}
      className="mt-2 mb-1.5 flex flex-wrap items-center gap-2 rounded-control bg-surface-2 p-3 text-meta"
    >
      <p className="w-full sm:w-auto sm:flex-1">{text}</p>
      <button type="button" onClick={onConfirm} className={btn('primary', 'sm')}>
        確定交卷
      </button>
      <button ref={continueRef} type="button" onClick={onCancel} className={btn('secondary', 'sm')}>
        繼續作答
      </button>
      {children}
    </div>
  );
}
