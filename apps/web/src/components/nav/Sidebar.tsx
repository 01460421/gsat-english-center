/**
 * 桌機側邊欄（≥ lg；docs/design/highlighter-redesign.md §3）：品牌列（＋收合鈕）｜7 項導覽（可捲動）｜帳號列與選單。
 *   - 有子項的三組（題型練習、寫作、歷屆試題）按一下展開，一次只開一組；目前頁所在的那組換頁時自動展開。
 *     收起來時 1366×640 不用捲；展開較長的一組會在清單裡捲，目前頁一定捲進畫面。
 *   - 收合成圖示欄時每一項是連結（組別連到它的第一頁；學習助手、今天的複習、單元複習另有圖示），名稱由提示泡泡與 sr-only 文字提供。
 *   - 目前頁＝淡底＋粗體；高對比模式會拿掉底色，另外在左緣畫 Highlight 色條。
 * 結構在 modules.ts 的 SIDEBAR_NAV；目前頁由 sidebarActivePath 決定（/writing/translation/… 亮「中譯英」）。
 */
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { Link, useLocation } from 'react-router';
import { usePageFeatureFlags } from '../../features/assistant/lib/useAssistantEnabled';
import { useIsDesktop, type SidebarState } from '../../lib/media';
import { SIDEBAR_NAV, enabledItems, getPage, sidebarEntryOf, type IconKey, type NavLinkItem, type PagePath, type SidebarEntry } from '../../modules';
import { Tooltip, useTooltipTarget } from '../desktop/Tooltip';
import { PageIcon } from '../icons';
import { iconBtnCls } from '../ui/buttons';
import { AccountMenu } from './AccountMenu';
import { Brand } from './Brand';
import { useAiPoints, useDueWords } from './navData';

/** 高對比模式的目前頁色條：其他項指定成 Canvas（看不見），不然透明的框線會被換成系統色。 */
const EDGE = 'border-l-[3px] border-transparent';
const EDGE_ON = 'forced-colors:border-[color:Highlight]';
const EDGE_OFF = 'forced-colors:border-[color:Canvas]';

const ITEM = `flex h-10 w-full items-center gap-3 rounded-nav text-left text-base tall:h-11 pointer-coarse:h-11 ${EDGE}`;
const CHILD = `flex min-h-7 items-center rounded-nav pr-3 pl-9.5 text-control tall:min-h-10 pointer-coarse:min-h-11 ${EDGE}`;

const tone = (active: boolean) => (active ? `bg-primary-soft font-bold text-fg ${EDGE_ON}` : `font-medium text-fg hover:bg-surface-2 ${EDGE_OFF}`);
const childTone = (active: boolean) => (active ? `bg-primary-soft font-bold text-fg ${EDGE_ON}` : `text-muted hover:bg-surface-2 hover:text-fg ${EDGE_OFF}`);

function DueCount({ due }: { due: number }) {
  return (
    <span className="ml-auto text-meta font-medium text-muted tabular-nums">
      {due > 999 ? '999+' : due}
      <span className="sr-only"> 個字到期</span>
    </span>
  );
}

function Children({ id, label, items, activePath }: { id?: string; label: string; items: readonly NavLinkItem[]; activePath: string | null }) {
  return (
    <ul id={id} aria-label={label} className="mt-0.5 mb-1">
      {items.map((c) => (
        <li key={c.path}>
          <Link to={c.path} aria-current={activePath === c.path ? 'page' : undefined} className={`${CHILD} ${childTone(activePath === c.path)}`}>
            <span className="truncate">{c.label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** 收合時的一個圖示連結。 */
function RailLink({ path, label, icon, on, current }: { path: PagePath; label: string; icon: IconKey; on: boolean; current: 'page' | 'true' | undefined }) {
  return (
    <li>
      <Link to={path} aria-current={current} data-tip={label} className={`mx-auto flex size-11 items-center justify-center rounded-nav ${EDGE} pr-[3px] ${tone(on)}`}>
        <PageIcon icon={icon} className="size-5.5 shrink-0" strokeWidth={on ? 2.25 : 1.75} />
        <span className="sr-only">{label}</span>
      </Link>
    </li>
  );
}

function Entry({
  entry,
  items,
  activePath,
  collapsed,
  open,
  onToggle,
  due,
}: {
  entry: SidebarEntry;
  items: readonly NavLinkItem[];
  activePath: string | null;
  collapsed: boolean;
  open: boolean;
  onToggle: () => void;
  due: number;
}) {
  const childrenId = useId();
  const here = sidebarEntryOf(activePath)?.id === entry.id;
  const icon = <PageIcon icon={entry.icon} className="size-5.5 shrink-0" strokeWidth={here ? 2.25 : 1.75} />;
  if (collapsed) {
    // 組別的子頁從它的第一頁進得去；連結項的子頁沒有別的入口，自己一個圖示（和它同一個網址的不重複）。
    const own = entry.kind === 'link' ? items.filter((c) => c.path !== entry.path) : [];
    const parentOn = here && !own.some((c) => c.path === activePath);
    return (
      <>
        <RailLink path={entry.path} label={entry.label} icon={entry.icon} on={parentOn} current={activePath === entry.path ? 'page' : parentOn ? 'true' : undefined} />
        {own.map((c) => (
          <RailLink key={c.path} path={c.path} label={c.label} icon={getPage(c.path).icon} on={activePath === c.path} current={activePath === c.path ? 'page' : undefined} />
        ))}
      </>
    );
  }
  if (entry.kind === 'link') {
    // 子項裡有同一個網址時標在子項，全站只有一個目前頁。
    const current = activePath === entry.path && !items.some((c) => c.path === entry.path);
    return (
      <li>
        <Link to={entry.path} aria-current={current ? 'page' : undefined} className={`${ITEM} pr-3 pl-1.5 ${tone(current)}`}>
          {icon}
          <span className="truncate">{entry.label}</span>
          {due > 0 && <DueCount due={due} />}
        </Link>
        {items.length > 0 && <Children label={entry.label} items={items} activePath={activePath} />}
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={childrenId}
        onClick={onToggle}
        // 目前頁在收起來的組裡：組別自己亮起來，才看得出在哪一區。
        className={`${ITEM} cursor-pointer pr-2 pl-1.5 ${here && !open ? tone(true) : `${here || open ? 'font-bold' : 'font-medium'} text-fg hover:bg-surface-2 ${EDGE_OFF}`}`}
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{entry.label}</span>
        <ChevronDown aria-hidden="true" className={`size-4.5 shrink-0 text-muted motion-safe:transition-transform motion-safe:duration-150 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <Children id={childrenId} label={entry.label} items={items} activePath={activePath} />}
    </li>
  );
}

/** 清單底部淡出遮罩的高度（mask-image 的 2rem）。 */
const LIST_FADE_PX = 32;

/**
 * 導覽清單。放不下時底部加淡出遮罩當捲動提示：清單最後放一個 1px 的哨兵，IntersectionObserver（root 是清單本身）看不到它時設
 * data-overflow。換頁、展開、收合時，目前頁在可見範圍外或壓在遮罩底下，就把清單捲到它完整出現。
 */
function SidebarList({ collapsed, activePath, due, onScroll }: { collapsed: boolean; activePath: string | null; due: number; onScroll: () => void }) {
  const listRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  const isDesktop = useIsDesktop();
  const flags = usePageFeatureFlags();
  const current = sidebarEntryOf(activePath);
  const [openId, setOpenId] = useState<string | null>(current?.kind === 'group' ? current.id : null);
  // 換到另一頁：那一頁所在的組展開（在 render 時調整，不會先閃一下收起來的樣子）。
  const [seenPath, setSeenPath] = useState(activePath);
  if (seenPath !== activePath) {
    setSeenPath(activePath);
    if (current?.kind === 'group') setOpenId(current.id);
  }

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!isDesktop || !list) return;
    const reveal = () => {
      const item = list.querySelector<HTMLElement>('[aria-current]');
      if (!item) return;
      const view = list.getBoundingClientRect();
      const box = item.getBoundingClientRect();
      if (box.bottom > view.bottom - LIST_FADE_PX && list.scrollHeight > list.clientHeight) list.scrollTop += box.bottom - (view.bottom - LIST_FADE_PX);
      else if (box.top < view.top) list.scrollTop -= view.top - box.top;
    };
    reveal();
    // 清單的高度之後還會變：未登入的登入按鈕在 /api/me 回來之後才出現，底部變高、清單變矮。
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    return () => observer.disconnect();
  }, [isDesktop, activePath, collapsed]);

  useEffect(() => {
    const list = listRef.current;
    const end = endRef.current;
    if (!isDesktop || !list || !end || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setOverflow(!entry.isIntersecting);
      },
      { root: list },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [isDesktop]);

  return (
    <div
      ref={listRef}
      data-sidebar-list=""
      data-overflow={overflow ? '' : undefined}
      onScroll={onScroll}
      className="min-h-0 flex-1 overflow-y-auto px-2.5 lg:data-overflow:[mask-image:linear-gradient(to_bottom,black_calc(100%-2rem),transparent)]"
    >
      <ul aria-label="全站" className={collapsed ? 'space-y-1' : 'tall:space-y-0.5'}>
        {SIDEBAR_NAV.map((entry) => (
          <Entry
            key={entry.id}
            entry={entry}
            items={enabledItems(entry.children, flags)}
            activePath={activePath}
            collapsed={collapsed}
            open={openId === entry.id}
            onToggle={() => setOpenId((id) => (id === entry.id ? null : entry.id))}
            due={entry.id === 'words' ? due : 0}
          />
        ))}
      </ul>
      <div ref={endRef} aria-hidden="true" className="h-px" />
    </div>
  );
}

export function Sidebar({
  sidebar,
  canCollapse,
  onToggle,
  focusWasInside,
  activePath,
  onOpenHelp,
  onLinkClickCapture,
}: {
  sidebar: SidebarState;
  canCollapse: boolean;
  onToggle: () => void;
  /** 切換前焦點在不在側邊欄裡（Layout 記的）。 */
  focusWasInside: RefObject<boolean>;
  activePath: string | null;
  onOpenHelp: () => void;
  /** 計時中離開確認（≥ lg）：側邊欄與帳號選單裡的站內連結先經過這裡。 */
  onLinkClickCapture: (e: MouseEvent) => void;
}) {
  const isDesktop = useIsDesktop();
  const { pathname } = useLocation();
  const collapsed = sidebar === 'collapsed';
  const toggleRef = useRef<HTMLButtonElement>(null);
  const due = useDueWords(isDesktop, pathname);
  const points = useAiPoints(isDesktop, pathname);
  // 提示泡泡：收合時的每一項、以及只有圖示的按鈕。整個側邊欄共用一個泡泡元素。
  const tip = useTooltipTarget(isDesktop);
  // 收合或展開之後，正在顯示的提示要重讀文字與位置：焦點還在同一顆按鈕上，它已經改名、移到左邊。
  const { refresh: refreshTip } = tip;
  useLayoutEffect(() => {
    refreshTip();
    // 收合時子項的連結不見了：焦點原本在上面的話交給收合鈕，不掉到 body。
    if (focusWasInside.current && (document.activeElement === null || document.activeElement === document.body)) toggleRef.current?.focus({ preventScroll: true });
    focusWasInside.current = false;
  }, [sidebar, refreshTip, focusWasInside]);
  return (
    <aside
      data-sidebar={sidebar}
      className={`fixed inset-y-0 left-0 z-20 hidden ${collapsed ? 'w-16' : 'w-64'} flex-col border-r border-line bg-bg lg:flex`}
      onClickCapture={onLinkClickCapture}
      {...tip.handlers}
    >
      <div className={`flex h-12 shrink-0 items-center tall:h-16 ${collapsed ? 'justify-center' : 'justify-between gap-2 pr-2.5 pl-4.5'}`}>
        {/* 收合時品牌只剩收合鈕的位置；首頁仍是清單的第一項。 */}
        {!collapsed && <Brand />}
        {canCollapse && (
          <button
            ref={toggleRef}
            type="button"
            onClick={onToggle}
            aria-label={collapsed ? '展開側邊欄' : '收合側邊欄'}
            aria-expanded={!collapsed}
            aria-keyshortcuts="["
            data-tip={collapsed ? '展開側邊欄（[）' : '收合側邊欄（[）'}
            className={iconBtnCls}
          >
            {collapsed ? <PanelLeftOpen aria-hidden="true" className="size-5" /> : <PanelLeftClose aria-hidden="true" className="size-5" />}
          </button>
        )}
      </div>
      <nav aria-label="主要導覽" className="flex min-h-0 flex-1 flex-col">
        <SidebarList collapsed={collapsed} activePath={activePath} due={due} onScroll={tip.hide} />
        {/* 打開選單時收起按鈕的提示泡泡，不蓋在選單上。 */}
        <div onClickCapture={tip.hide} className={`shrink-0 border-t border-line py-1.5 tall:py-2.5 ${collapsed ? 'flex flex-col items-center gap-1' : 'px-2.5'}`}>
          <AccountMenu placement="sidebar" collapsed={collapsed} points={points} onOpenHelp={onOpenHelp} />
        </div>
      </nav>
      {isDesktop && <Tooltip target={tip.target} />}
    </aside>
  );
}
