/**
 * 基礎能力內容的文字（packages/shared/src/foundation/types.ts 的 Md）：段落、`- ` 清單、**粗體**、$公式$、__底線__、\$（錢的符號）。
 * 三個以上的底線是題目裡的空格。直接轉成 React 節點，沒有 HTML。
 */
import { claimTex, type Claim } from '@gsat/shared/foundation';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Tex } from '../../math/components/MathText';
import { joinMath, MATH_CLOSERS, MATH_OPENERS } from '../../math/mathText';

const TOKEN = /\\\$|\$\$([\s\S]+?)\$\$|\$((?:\\\$|[^$])+?)\$|\*\*|_{2,}/g;

/** 一段行內文字。粗體與底線裡面可以有公式。 */
export function Inline({ text }: { text: string }): ReactNode {
  const out: ReactNode[] = [];
  const stack: Array<{ tag: 'b' | 'u'; from: number }> = [];
  let last = 0;
  let n = 0;
  const push = (node: ReactNode): void => {
    out.push(<Fragment key={n++}>{node}</Fragment>);
  };
  const toggle = (tag: 'b' | 'u'): void => {
    const top = stack[stack.length - 1];
    if (top?.tag !== tag) {
      stack.push({ tag, from: out.length });
      return;
    }
    stack.pop();
    const inner = out.splice(top.from);
    push(tag === 'b' ? <strong>{inner}</strong> : <span className="underline decoration-2 underline-offset-4">{inner}</span>);
  };
  for (const m of text.matchAll(TOKEN)) {
    let before = text.slice(last, m.index);
    last = m.index + m[0].length;
    // 標點跟著行內公式走，不會自己掉到下一行開頭。
    const inline = m[2] ?? null;
    const [open, close] = inline === null ? ['', ''] : [MATH_OPENERS.exec(before)?.[0] ?? '', MATH_CLOSERS.exec(text.slice(last))?.[0] ?? ''];
    before = before.slice(0, before.length - open.length);
    last += close.length;
    if (before !== '') push(before);
    if (m[0] === '\\$') push('$');
    else if (m[1] !== undefined) push(<Tex tex={m[1].trim()} display />);
    else if (inline !== null) push(<Tex tex={joinMath(open, inline, close)} />);
    else if (m[0] === '**') toggle('b');
    else if (m[0].length === 2) toggle('u');
    else
      push(
        <span className="mx-0.5 inline-block w-14 border-b-2 border-fg align-baseline">
          <span lang="zh-Hant" className="sr-only">
            （空格）
          </span>
        </span>,
      );
  }
  if (last < text.length) push(text.slice(last));
  return out;
}

export function Md({ text, lang, className = '' }: { text: string; lang?: 'en' | undefined; className?: string }) {
  const blocks = text.trim().split(/\n{2,}/).flatMap((part): Array<{ list: boolean; lines: string[] }> => {
    const res: Array<{ list: boolean; lines: string[] }> = [];
    for (const line of part.split('\n')) {
      const item = /^\s*-\s+(.*)$/.exec(line);
      const prev = res[res.length - 1];
      if (prev && prev.list === Boolean(item)) prev.lines.push(item?.[1] ?? line);
      else res.push({ list: Boolean(item), lines: [item?.[1] ?? line] });
    }
    return res;
  });
  return (
    <div lang={lang} className={`min-w-0 space-y-2.5 leading-relaxed break-words ${lang === 'en' ? 'font-exam' : ''} ${className}`}>
      {blocks.map((b, i) =>
        b.list ? (
          <ul key={i} className="ml-5 list-disc space-y-1.5">
            {b.lines.map((l, k) => (
              <li key={k}>
                <Inline text={l} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i} className="whitespace-pre-line">
            <Inline text={b.lines.join('\n')} />
          </p>
        ),
      )}
    </div>
  );
}

/** 可以驗算的算式：畫面看到的就是檢查程式算過的那一句。 */
export const ClaimLine = ({ claim }: { claim: Claim }) => (
  <WideHint what="算式">
    <Tex tex={claimTex(claim)} display />
  </WideHint>
);

/** 比畫面寬、要左右滑的表格或算式：寫出來，不然會以為後面沒有了。children 只有一個會捲的元素。 */
export function WideHint({ what, children }: { what: '表格' | '算式'; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = box.current?.firstElementChild;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWide(el.scrollWidth > el.clientWidth + 1));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="min-w-0">
      {wide && <p className="text-meta text-muted print:hidden">{what}比畫面寬，可以左右滑動</p>}
      <div ref={box} className="min-w-0">
        {children}
      </div>
    </div>
  );
}
