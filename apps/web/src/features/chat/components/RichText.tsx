/**
 * AI 回覆的文字：只認 docs/design/chat.md（shared 的 ChatReplyView.reply）說的四種標記：空行分段、「- 」條列、**粗體**、$…$ 公式。
 * 其他一律當文字顯示，只產生 React 節點。公式沿用數學頁的 Tex，有公式才下載；下載好之前（或失敗時）顯示原文。
 */
import { Component, Fragment, Suspense, lazy, type ReactNode } from 'react';

/**
 * 連 KaTeX 一起等：數學頁的 Tex 只在還沒下載好時呼叫 use()，等待中剛好下載完又重畫的話 React 會丟錯（#520）。
 * 聊天等待回答時會一直重畫，所以先載好，Tex 在這裡不會再等。
 */
const Tex = lazy(async () => {
  const [mod] = await Promise.all([import('./ChatTex'), import('../../math/katex').then((m) => m.loadKatex())]);
  return mod;
});

export type RichBlock = { kind: 'p'; text: string } | { kind: 'ul'; items: string[] };
export type RichInline = { kind: 'text' | 'math'; text: string; bold: boolean };

export function parseBlocks(text: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  let open = false;
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    const last = blocks.at(-1);
    if (line === '') open = false;
    else if (line.startsWith('- ')) {
      if (last?.kind === 'ul') last.items.push(line.slice(2).trim());
      else blocks.push({ kind: 'ul', items: [line.slice(2).trim()] });
      open = false;
    } else if (open && last?.kind === 'p') last.text += `\n${line}`;
    else {
      blocks.push({ kind: 'p', text: line });
      open = true;
    }
  }
  return blocks;
}

/** 「$5 和 $10」是價錢不是公式：緊貼 $ 的地方有空白、或裡面有中文（\text{…} 除外）就當文字。 */
function isTex(body: string): boolean {
  return body.trim() === body && !/\p{Script=Han}/u.test(body.replace(/\\text\{[^}]*\}/g, ''));
}

export function parseInline(text: string): RichInline[] {
  const out: RichInline[] = [];
  const push = (s: string, bold: boolean) => {
    let last = 0;
    for (const m of s.matchAll(/\$([^$\n]+)\$/g)) {
      const body = m[1] ?? '';
      if (!isTex(body)) continue;
      if (m.index > last) out.push({ kind: 'text', text: s.slice(last, m.index), bold });
      out.push({ kind: 'math', text: body, bold });
      last = m.index + m[0].length;
    }
    if (last < s.length) out.push({ kind: 'text', text: s.slice(last), bold });
  };
  let last = 0;
  for (const m of text.matchAll(/\*\*(.+?)\*\*/g)) {
    push(text.slice(last, m.index), false);
    push(m[1] ?? '', true);
    last = m.index + m[0].length;
  }
  push(text.slice(last), false);
  return out;
}

/** 公式的程式下載失敗：顯示原文，不讓整頁換成錯誤畫面。 */
class TexBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function Inline({ text }: { text: string }) {
  return parseInline(text).map((part, i) => {
    const node =
      part.kind === 'text' ? (
        part.text
      ) : (
        <TexBoundary fallback={part.text}>
          <Suspense fallback={part.text}>
            <Tex tex={part.text} />
          </Suspense>
        </TexBoundary>
      );
    return part.bold ? <strong key={i}>{node}</strong> : <Fragment key={i}>{node}</Fragment>;
  });
}

export function RichText({ text }: { text: string }) {
  return (
    <div className="space-y-3 text-body break-words">
      {parseBlocks(text).map((b, i) =>
        b.kind === 'p' ? (
          <p key={i} className="whitespace-pre-line">
            <Inline text={b.text} />
          </p>
        ) : (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.items.map((item, j) => (
              <li key={j}>
                <Inline text={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
