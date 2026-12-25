/**
 * 寫作題目列表在桌機的頁首（只在 ≥ lg render；desktop-polish.md §9.5）：和「歷屆試題」同一個排法——返回連結一行、固定的標題、
 * 來源分頁（歷屆試題／本站仿真／自訂題目）自己一行，三頁的標題與分頁位置完全相同，換頁時不會跳；讀屏另外聽得到是哪一頁。
 * 篩選（學測／指考／參考試卷，或本站仿真題的難度）在下面的 sticky 篩選列，捲動後仍看得到；篩選元件由列表本體 render
 * （同一份，components/desktop/Slot.tsx 的 InSlot 搬進 slotRef 這一格）。
 */
import { StickyBar } from '../../../components/desktop/StickyBar';
import { SourceTabs } from './SourceTabs';
import { BackLink } from './ui';

export function WritingListHeader({ kind, current }: { kind: 'translation' | 'essay'; current: 'exam' | 'bank' | 'custom' }) {
  const name = kind === 'essay' ? '英文作文' : '中譯英';
  const suffix = current === 'exam' ? '題目' : current === 'custom' ? '：自訂題目' : '：本站仿真題';
  return (
    <header>
      <BackLink to="/writing">寫作練習</BackLink>
      <h1 aria-label={`${name}${suffix}`} className="text-title lg:text-title-lg">
        {name}
      </h1>
      <SourceTabs kind={kind} current={current} />
    </header>
  );
}

export function WritingListBar({ kind, current, slotRef }: { kind: 'translation' | 'essay'; current: 'exam' | 'bank'; slotRef: (el: HTMLElement | null) => void }) {
  return (
    <>
      <WritingListHeader kind={kind} current={current} />
      <StickyBar className="mt-2">
        <div ref={slotRef} className="min-h-8 min-w-0" />
      </StickyBar>
    </>
  );
}
