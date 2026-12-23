/**
 * 大題導覽（歷屆試題、模擬考共用）：大題排成底線分頁，各顯示已答／題數與標記數；目前的大題 aria-current。
 */
import { Flag } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { tabCls, tabListCls } from '../../../components/ui/Tabs';

export interface SectionTab {
  id: string;
  label: string;
  answered: number;
  total: number;
  /** 標記幾題（模擬考）。 */
  flags?: number;
}

export function SectionTabs({ tabs, activeId, onGo }: { tabs: readonly SectionTab[]; activeId: string | null; onGo: (id: string) => void }) {
  const listRef = useRef<HTMLOListElement>(null);
  // 手機一列放不下八個大題：換大題後只捲這一排（不動頁面），目前的大題才看得到。
  useEffect(() => {
    const list = listRef.current;
    const current = list?.querySelector<HTMLElement>('[aria-current]');
    if (!list || !current) return;
    const a = list.getBoundingClientRect();
    const b = current.getBoundingClientRect();
    if (b.left < a.left || b.right > a.right) list.scrollLeft += b.left - a.left - a.width / 2 + b.width / 2;
  }, [activeId]);
  return (
    <nav aria-label="大題導覽">
      <ol ref={listRef} className={tabListCls}>
        {tabs.map((s, i) => {
          const current = s.id === activeId;
          const flags = s.flags ?? 0;
          return (
            <li key={s.id} className="flex shrink-0">
              <button
                type="button"
                onClick={() => onGo(s.id)}
                aria-current={current ? 'step' : undefined}
                aria-label={`${i + 1}. ${s.label}，已答 ${s.answered}／${s.total} 題${flags > 0 ? `，標記 ${flags} 題` : ''}`}
                className={`${tabCls(current)} flex-col gap-0! py-1.5`}
              >
                <span>{s.label}</span>
                <span className="inline-flex items-center gap-1.5 text-xs font-normal text-muted tabular-nums">
                  {s.answered}／{s.total}
                  {flags > 0 && (
                    <span className="inline-flex items-center gap-0.5">
                      <Flag aria-hidden="true" className="size-3 fill-current" />
                      {flags}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
