/**
 * AI 標示（docs/design/highlighter-redesign.md §1 第 5 點）：每一則 AI 內容旁邊一行灰色小字，同一塊內容不重複。
 *   <AiNote />               AI 產生，僅供參考
 *   <AiNote kind="grading" /> AI 批改，僅供參考
 * children 接在後面（例如出題來源、「詳見說明」連結）。一定要直接看得到：不能只放在 Disclosure 裡面。
 */
import type { ReactNode } from 'react';

export const AI_NOTE_TEXT = { content: 'AI 產生，僅供參考', grading: 'AI 批改，僅供參考' } as const;

export function AiNote({ kind = 'content', className, children }: { kind?: keyof typeof AI_NOTE_TEXT; className?: string; children?: ReactNode }) {
  return (
    <p className={`text-meta text-muted${className ? ` ${className}` : ''}`}>
      {AI_NOTE_TEXT[kind]}
      {children && <>。{children}</>}
    </p>
  );
}
