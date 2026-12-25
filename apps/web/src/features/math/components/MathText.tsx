/**
 * 含 $…$ 公式的文字（docs/design/math.md §3.1）。
 *
 * 公式用 katex.render 直接排進一個 <span>（KaTeX 自己建 DOM 節點，不經 innerHTML；全站不准把字串當 HTML 插進畫面，
 * scripts/source-scan.test.ts）。輸出 HTML＋MathML：畫面看 HTML，螢幕報讀唸 MathML。
 *
 * KaTeX 用 use(loadKatex()) 取得：第一次進數學頁時 Suspense 顯示「載入中」，下載完才畫，公式不會先閃一下原始 LaTeX。
 * 長的行內公式放進可以橫向捲動的容器（手機 320 px 不讓整頁水平捲動）；$$…$$ 是置中的獨立一行。
 */
import { Fragment, use, useLayoutEffect, useMemo, useRef } from 'react';
import { fitWidth } from '../fitWidth';
import { KATEX_OPTIONS, katexIfLoaded, loadKatex, type KatexApi } from '../katex';
import { LONG_INLINE_TEX, splitMathText } from '../mathText';

/**
 * fit：長的行內公式在窄螢幕折不開時縮小（fitWidth.ts），不必左右捲。
 * long：要不要當成長公式；沒給就看長度（單元複習會把標點接在公式後面，長度以公式本身為準）。
 */
export function Tex({
  tex,
  display = false,
  long = tex.length >= LONG_INLINE_TEX,
  katex: given,
  fit = false,
}: {
  tex: string;
  display?: boolean;
  long?: boolean;
  katex?: KatexApi;
  fit?: boolean;
}) {
  const katex = given ?? katexIfLoaded() ?? use(loadKatex());
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    try {
      katex.render(tex, el, { ...KATEX_OPTIONS, displayMode: display });
    } catch (err) {
      // throwOnError: false 時語法錯誤不會丟例外；會丟的是環境問題（例如文件在 quirks 模式）。退回顯示原始 LaTeX，題目仍然看得懂。
      el.textContent = tex;
      console.warn('公式排版失敗，改顯示原文', err);
    }
  }, [katex, tex, display]);
  // 獨立一行的公式真的超出寬度時才能聚焦捲動（鍵盤使用者也捲得到）。
  useLayoutEffect(() => {
    const el = ref.current;
    if (!display || !el || typeof ResizeObserver === 'undefined') return;
    const sync = () => {
      const wide = el.scrollWidth > el.clientWidth + 1;
      if (wide) {
        el.tabIndex = 0;
        el.setAttribute('role', 'region');
        el.setAttribute('aria-label', '算式（可左右捲動）');
      } else {
        el.removeAttribute('tabindex');
        el.removeAttribute('role');
        el.removeAttribute('aria-label');
      }
    };
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    sync();
    return () => observer.disconnect();
  }, [display, katex, tex]);
  useLayoutEffect(() => (fit && long && !display && ref.current ? fitWidth(ref.current) : undefined), [fit, long, display, tex]);
  if (display) return <span ref={ref} className="math-display block max-w-full overflow-x-auto overflow-y-hidden py-1" />;
  if (long) {
    // 大多數公式在桌機一行放得下，只在窄螢幕才需要捲動；不另外加 tabIndex（每個長公式都多一個 Tab 停留點太吵），
    // 現行 Chromium 會讓實際可捲動的容器自動可以聚焦。
    return <span ref={ref} className="math-long inline-block max-w-full overflow-x-auto overflow-y-hidden px-0.5 align-middle" />;
  }
  return <span ref={ref} className="math-inline" />;
}

/** 一段含公式的文字。 */
export function MathText({ text, className }: { text: string; className?: string }) {
  const katex = katexIfLoaded() ?? use(loadKatex());
  const segments = useMemo(() => splitMathText(text), [text]);
  return (
    <span className={className}>
      {segments.map((s, i) =>
        s.kind === 'text' ? <Fragment key={i}>{s.text}</Fragment> : <Tex key={i} tex={s.tex} display={s.display} katex={katex} />,
      )}
    </span>
  );
}
