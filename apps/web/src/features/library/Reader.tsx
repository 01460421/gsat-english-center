/**
 * 逐句閱讀（docs/design/chinese-library.md §4）：點一句，那一句畫上螢光筆，旁邊（桌機右欄、手機緊接在句子下面）打開註解；
 * 翻譯要再按一次才出現，換一句就收起來。鍵盤：Tab 進到原文，左右鍵換句，Enter 打開或收起，Esc 收起。
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { btn } from '../../components/ui/buttons';
import { calloutCls } from '../../components/ui/Card';
import { Mark } from '../../components/ui/Mark';
import { useIsDesktop } from '../../lib/media';
import type { Note } from './data';
import type { Spot } from './spots';

export interface ReadLine {
  id: string;
  para: number;
  text: string;
  translation: string;
  notes: readonly Note[];
  subject?: string | null;
  pattern?: string | null;
}
export interface ReaderProps {
  lines: readonly ReadLine[];
  spots: (id: string) => readonly Spot[];
  /** 詩詞曲：一行一句。 */
  verse?: boolean;
  /** 打開頁面時就選好的句子（?s=）。 */
  initial?: string | null;
  /** 段落後面接什麼（「讀完第 2 段」）。 */
  afterPara?: (para: number) => ReactNode;
}

function NoteBox({ line, at, total, spots, shown, onShow, onMove, onClose, id }: { line: ReadLine; at: number; total: number; spots: readonly Spot[]; shown: boolean; onShow: (on: boolean) => void; onMove: (to: number) => void; onClose: () => void; id: string }) {
  const translation = useId();
  return (
    <section id={id} aria-label={`第 ${at + 1} 句的註解`} className={`${calloutCls} font-sans text-base leading-relaxed tracking-normal`}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        onClose();
      }}
    >
      <p className="text-meta font-semibold text-muted tabular-nums">
        第 {at + 1}／{total} 句
      </p>
      {line.notes.length > 0 ? (
        <dl className="mt-1 space-y-1.5">
          {line.notes.map((n, i) => (
            <div key={i}>
              <dt className="inline font-bold">
                {n.term}
                {n.reading && <span className="zh-bopomofo ml-1.5 text-meta font-normal text-muted">{n.reading}</span>}
              </dt>
              <dd className="ml-2 inline">{n.note}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-1">這一句沒有需要另外解釋的字詞。</p>
      )}
      {line.subject && (
        <p className="mt-2">
          <span className="font-semibold">主詞：</span>
          {line.subject}
        </p>
      )}
      {line.pattern && (
        <p className="mt-2">
          <span className="font-semibold">句式：</span>
          {line.pattern}
        </p>
      )}
      <button type="button" aria-expanded={shown} aria-controls={translation} onClick={() => onShow(!shown)} className={btn('link', 'sm', 'mt-2')}>
        {shown ? '收起翻譯' : '看翻譯'}
      </button>
      <div id={translation} role="status">
        {shown && <p>{line.translation}</p>}
      </div>
      {spots.length > 0 && (
        <div className="mt-3 border-t border-line pt-2">
          <p className="font-semibold">容易考的地方</p>
          <ul className="mt-1 space-y-1">
            {spots.map((s, i) => (
              <li key={i}>
                <span className="font-semibold">{s.label}：</span>
                {s.text}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 border-t border-line pt-1">
        <button type="button" aria-disabled={at === 0} onClick={() => at > 0 && onMove(at - 1)} className={btn('link', 'sm')}>
          上一句
        </button>
        <button type="button" aria-disabled={at === total - 1} onClick={() => at < total - 1 && onMove(at + 1)} className={btn('link', 'sm')}>
          下一句
        </button>
        <button type="button" onClick={onClose} className={btn('link', 'sm', 'ml-auto')}>
          收起
          <span className="sr-only">註解</span>
        </button>
      </div>
    </section>
  );
}

export function Reader({ lines, spots, verse = false, initial = null, afterPara }: ReaderProps) {
  const start = lines.findIndex((l) => l.id === initial);
  /** open：打開註解的那一句；at：鍵盤停在哪一句。 */
  const [open, setOpen] = useState<number | null>(start >= 0 ? start : null);
  const [at, setAt] = useState(Math.max(0, start));
  const [openAll, setOpenAll] = useState(false);
  /** 打開翻譯的那一句；換一句就收起來（null：還沒按過，照「顯示全文翻譯」）。放在這裡，手機轉向、版面換欄時不會收掉。 */
  const [translated, setTranslated] = useState<number | null>(null);
  /**
   * 註解開關之後要讓哪一句留在畫面裡。手機的註解夾在句子中間，舊的收起來頁面會變短，所以要等畫面換好才捲（下面的 useLayoutEffect）。
   * top：打開註解的句子放到上面，註解才看得到；false：只在句子跑到畫面外時才捲。
   */
  const follow = useRef<{ i: number; top: boolean } | null>(null);
  const [, settle] = useState(0);
  const keep = (i: number, top: boolean) => {
    follow.current = { i, top };
    settle((n) => n + 1);
  };
  const show = (i: number | null) => {
    setOpen(i);
    setTranslated(null);
  };
  const wide = useIsDesktop();
  const root = useRef<HTMLDivElement>(null);
  const boxId = useId();
  const hint = useId();
  const sentence = (i: number) => root.current?.querySelector<HTMLElement>(`[data-line="${i}"]`);

  useEffect(() => {
    if (start < 0) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-line="${start}"]`);
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  }, [start]);

  useLayoutEffect(() => {
    const f = follow.current;
    follow.current = null;
    if (!f) return;
    // 點的句子在畫面最下面：註解會整個在畫面外，也把句子往上移。
    const box = !wide && open === f.i ? document.getElementById(boxId) : null;
    const hidden = box !== null && box.getBoundingClientRect().top > window.innerHeight - 220;
    root.current?.querySelector<HTMLElement>(`[data-line="${f.i}"]`)?.scrollIntoView({ block: f.top || hidden ? 'start' : 'nearest' });
  });

  const move = (to: number, opened: boolean) => {
    const i = Math.max(0, Math.min(lines.length - 1, to));
    setAt(i);
    if (opened) show(i);
    sentence(i)?.focus({ preventScroll: true });
    keep(i, opened && !wide);
  };
  const toggle = (i: number) => {
    setAt(i);
    show(open === i ? null : i);
    keep(i, false);
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (e.key === 'Enter' || e.key === ' ') toggle(i);
    else if (e.key === 'Escape') {
      show(null);
      keep(i, false);
    }
    else if (step !== undefined) move(i + step, open !== null);
    else if (e.key === 'Home') move(0, open !== null);
    else if (e.key === 'End') move(lines.length - 1, open !== null);
    else return;
    e.preventDefault();
  };

  const box = (i: number) => (
    <NoteBox
      key={lines[i]!.id} id={boxId} line={lines[i]!} at={i} total={lines.length} spots={spots(lines[i]!.id)}
      shown={translated === null ? openAll : translated === i} onShow={(on) => setTranslated(on ? i : -1)}
      onMove={(to) => move(to, true)}
      onClose={() => {
        show(null);
        sentence(i)?.focus({ preventScroll: true });
        keep(i, false);
      }}
    />
  );
  const paras = [...new Set(lines.map((l) => l.para))];
  return (
    <div ref={root}>
      <div className="flex flex-wrap items-center justify-between gap-x-6">
        <p id={hint} className="text-muted">
          點一句，看註解和翻譯
          <span className="sr-only">。用左右鍵換句，Enter 打開註解，Esc 收起。</span>
        </p>
        <button type="button" aria-pressed={openAll} onClick={() => setOpenAll(!openAll)} className={btn('link', 'sm')}>
          {openAll ? '收起全文翻譯' : '顯示全文翻譯'}
        </button>
      </div>
      <div className="mt-2 gap-x-10 lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div role="group" aria-label="原文" aria-describedby={hint} className="min-w-0 space-y-5">
          {paras.map((p) => {
            const mine = lines.map((l, i) => ({ l, i })).filter((x) => x.l.para === p);
            return (
              <div key={p} id={`para-${p}`} className="scroll-mt-20">
                <div className="zh-classical text-xl break-words">
                  {mine.map(({ l, i }) => (
                    <span key={l.id} className={verse ? 'block' : undefined}>
                      <span
                        role="button" data-line={i} tabIndex={i === at ? 0 : -1} aria-expanded={open === i} aria-controls={open === i ? boxId : undefined}
                        onFocus={() => setAt(i)}
                        onKeyDown={(e) => onKey(e, i)}
                        onClick={() => {
                          // 正在選字（要複製）時不打開。
                          if (window.getSelection()?.isCollapsed === false) return;
                          toggle(i);
                        }}
                        className={`cursor-pointer scroll-my-24 rounded-sm decoration-line-strong underline-offset-[0.35em] hover:underline ${verse ? 'inline-block min-h-11 py-1' : 'py-1'}`}
                      >
                        {open === i ? <Mark run>{l.text}</Mark> : l.text}
                      </span>
                      {!wide && open === i && <span className="my-3 block">{box(i)}</span>}
                    </span>
                  ))}
                </div>
                {openAll && (
                  <p className="mt-1.5 border-l-3 border-line pl-3 text-muted">
                    {mine.map((x) => x.l.translation).join('')}
                  </p>
                )}
                {afterPara?.(p)}
              </div>
            );
          })}
        </div>
        {wide && (
          <div aria-live="polite" className="min-w-0">
            <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto">
              {open !== null ? box(open) : <p className="rounded-control border border-dashed border-line-strong p-4 text-meta text-muted">點左邊的句子，註解會出現在這裡。</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
