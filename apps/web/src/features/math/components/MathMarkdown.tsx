/**
 * 本站詳解的 Markdown（solution_md）：只支援詳解用得到的子集，直接轉成 React 節點（不轉 HTML 字串，見 MathText 檔頭）。
 *
 *   段落（空行分隔；段內換行保留）、# 標題（畫成粗體的一行，不佔用頁面的標題層級）、- ／ * ／ 1. 清單、> 引言（畫成提示框）、
 *   **粗體**、`程式碼`、$…$ 行內公式、$$…$$ 獨立公式（可以跨行）。
 *
 * 不支援的語法（連結、圖片、表格、HTML）原樣當文字顯示：詳解是本站資料，不需要外部連結或內嵌 HTML，也就不必處理它們的安全問題。
 */
import { Fragment, type ReactNode } from 'react';
import { splitMathText } from '../mathText';
import { Tex } from './MathText';

export type MdBlock =
  | { kind: 'p'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'ul'; items: string[] }
  /** start：第一項在原文的號碼（中間隔了獨立公式或段落時，接著往下編）。 */
  | { kind: 'ol'; items: string[]; start: number }
  | { kind: 'quote'; text: string }
  | { kind: 'math'; tex: string };

/** 把 Markdown 切成區塊。 */
export function parseMarkdownBlocks(md: string): MdBlock[] {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const blocks: MdBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length > 0) blocks.push({ kind: 'p', text: para.join('\n') });
    para = [];
  };
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    if (trimmed === '') {
      flush();
      continue;
    }
    // $$ 開頭、而且這一行沒有收尾的 $$：一直讀到收尾為止（獨立公式可以跨行）。
    if (trimmed.startsWith('$$') && !(trimmed.length > 4 && trimmed.endsWith('$$'))) {
      flush();
      const body = [trimmed.slice(2)];
      while (i + 1 < lines.length) {
        i += 1;
        const next = (lines[i] ?? '').trim();
        if (next.endsWith('$$')) {
          body.push(next.slice(0, -2));
          break;
        }
        body.push(next);
      }
      blocks.push({ kind: 'math', tex: body.join('\n').trim() });
      continue;
    }
    if (/^\$\$[\s\S]+\$\$$/.test(trimmed)) {
      flush();
      blocks.push({ kind: 'math', tex: trimmed.slice(2, -2).trim() });
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(trimmed);
    if (heading) {
      flush();
      blocks.push({ kind: 'heading', text: heading[1] ?? '' });
      continue;
    }
    const ul = /^[-*]\s+(.*)$/.exec(trimmed);
    const ol = /^(\d+)[.)]\s+(.*)$/.exec(trimmed);
    if (ul || ol) {
      flush();
      const text = ul?.[1] ?? ol?.[2] ?? '';
      const prev = blocks.at(-1);
      if (prev?.kind === (ul ? 'ul' : 'ol')) prev.items.push(text);
      else blocks.push(ol ? { kind: 'ol', items: [text], start: Number(ol[1]) } : { kind: 'ul', items: [text] });
      continue;
    }
    const quote = /^>\s?(.*)$/.exec(trimmed);
    if (quote) {
      flush();
      const prev = blocks.at(-1);
      if (prev && prev.kind === 'quote') prev.text += `\n${quote[1] ?? ''}`;
      else blocks.push({ kind: 'quote', text: quote[1] ?? '' });
      continue;
    }
    // 清單項目的續行（縮排）併進上一項。
    const prev = blocks.at(-1);
    if (para.length === 0 && /^\s+/.test(line) && prev && (prev.kind === 'ul' || prev.kind === 'ol')) {
      prev.items[prev.items.length - 1] += ` ${trimmed}`;
      continue;
    }
    para.push(trimmed);
  }
  flush();
  return blocks;
}

type InlineToken = { kind: 'bold' } | { kind: 'text' | 'code'; text: string } | { kind: 'math'; tex: string; display: boolean };

/** 行內的記號：公式優先切出來（公式裡的 * 不是粗體），其餘文字再切 ** 與 `程式碼`。 */
function inlineTokens(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  for (const seg of splitMathText(text)) {
    if (seg.kind === 'math') {
      tokens.push({ kind: 'math', tex: seg.tex, display: seg.display });
      continue;
    }
    let last = 0;
    for (const m of seg.text.matchAll(/\*\*|`([^`]+)`/g)) {
      if (m.index > last) tokens.push({ kind: 'text', text: seg.text.slice(last, m.index) });
      tokens.push(m[1] === undefined ? { kind: 'bold' } : { kind: 'code', text: m[1] });
      last = m.index + m[0].length;
    }
    if (last < seg.text.length) tokens.push({ kind: 'text', text: seg.text.slice(last) });
  }
  // 沒有收尾的 ** 照原樣顯示。
  const marks = tokens.flatMap((t, i) => (t.kind === 'bold' ? [i] : []));
  const unpaired = marks.length % 2 === 1 ? marks.at(-1) : undefined;
  if (unpaired !== undefined) tokens[unpaired] = { kind: 'text', text: '**' };
  return tokens;
}

/** 一段行內文字；粗體裡面可以有公式（「**由 $a>0$ 知**」）。 */
function Inline({ text }: { text: string }) {
  const nodes: ReactNode[] = [];
  let bold: ReactNode[] | null = null;
  inlineTokens(text).forEach((t, i) => {
    if (t.kind === 'bold') {
      if (bold === null) bold = [];
      else {
        if (bold.length > 0) nodes.push(<strong key={i}>{bold}</strong>);
        bold = null;
      }
      return;
    }
    const node =
      t.kind === 'math' ? (
        <Tex key={i} tex={t.tex} display={t.display} />
      ) : t.kind === 'code' ? (
        <code key={i} className="rounded bg-surface-2 px-1 text-[0.9em]">
          {t.text}
        </code>
      ) : (
        <Fragment key={i}>{t.text}</Fragment>
      );
    (bold ?? nodes).push(node);
  });
  return <>{nodes}</>;
}

export function MathMarkdown({ md, className }: { md: string; className?: string }) {
  const blocks = parseMarkdownBlocks(md);
  return (
    <div className={`space-y-2 leading-relaxed break-words ${className ?? ''}`}>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case 'p':
            return (
              <p key={i} className="whitespace-pre-line">
                <Inline text={b.text} />
              </p>
            );
          case 'heading':
            return (
              <p key={i} className="pt-1 font-semibold">
                <Inline text={b.text} />
              </p>
            );
          case 'ul':
          case 'ol': {
            const List = b.kind;
            return (
              <List key={i} {...(b.kind === 'ol' && b.start !== 1 ? { start: b.start } : {})} className={`ml-5 space-y-1 ${b.kind === 'ul' ? 'list-disc' : 'list-decimal'}`}>
                {b.items.map((item, k) => (
                  <li key={k}>
                    <Inline text={item} />
                  </li>
                ))}
              </List>
            );
          }
          case 'quote':
            return (
              <p key={i} className="rounded-nav bg-bg px-3 py-2 whitespace-pre-line">
                <Inline text={b.text} />
              </p>
            );
          case 'math':
            return <Tex key={i} tex={b.tex} display />;
        }
      })}
    </div>
  );
}
