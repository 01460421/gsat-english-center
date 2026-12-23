/**
 * 手機（< lg）的頂端列與底部導覽（docs/design/highlighter-redesign.md §3）。
 *   頂端列  品牌＋登入或頭像，選單裡有設定、關於、主題、學習助手；對話 /chat/:id 換成返回、對話標題與按鈕（topBarSlot.ts）
 *   底部    5 項：首頁、聊天、單字、題型練習、歷屆試題。其他頁從題型練習的入口頁、歷屆試題的分頁、頭像選單進去
 * 對話裡不顯示底部導覽，畫面留給對話；data-bottom-nav 決定 --bottom-nav-h（index.css），黏在底部的東西照它讓位。
 */
import { ChevronLeft } from 'lucide-react';
import type { Ref } from 'react';
import { Link } from 'react-router';
import { signedIn, useMe } from '../../lib/api';
import { PHONE_TABS, sidebarEntryOf } from '../../modules';
import { PageIcon } from '../icons';
import { iconBtnCls } from '../ui/buttons';
import { AccountMenu } from './AccountMenu';
import { Brand } from './Brand';

/** 對話頁（/chat/:id）：沒有底部導覽，頂端列是返回。 */
export function isChatThread(pathname: string): boolean {
  return /^\/chat\/[^/]+/.test(pathname);
}

export function TopBar({ pathname, slotRef }: { pathname: string; slotRef?: Ref<HTMLDivElement> }) {
  const thread = isChatThread(pathname);
  const { me } = useMe();
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-1 border-b border-line bg-bg pr-2 pl-4 lg:hidden">
      {thread ? (
        <Link to="/chat" aria-label="回到學習聊天" className={`${iconBtnCls} -ml-3 text-fg`}>
          <ChevronLeft aria-hidden="true" className="size-6" />
        </Link>
      ) : (
        <Brand />
      )}
      {/* 一直掛著（不是對話頁時藏起來），頁面第一次 render 就拿得到。 */}
      <div ref={slotRef} className={thread ? 'flex min-w-0 flex-1 items-center' : 'hidden'} />
      {/* 對話裡把位置留給標題：已登入的選單在上一頁；沒登入時「登入」還在。 */}
      {!(thread && signedIn(me)) && <AccountMenu placement="topbar" />}
    </header>
  );
}

export function BottomNav({ pathname, activePath }: { pathname: string; activePath: string | null }) {
  if (isChatThread(pathname)) return null;
  const entry = sidebarEntryOf(activePath)?.id ?? null;
  return (
    <nav
      aria-label="主要導覽"
      data-bottom-nav=""
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg">
        {PHONE_TABS.map((tab) => {
          const active = entry !== null && tab.owns.includes(entry);
          return (
            <li key={tab.path} className="flex min-w-0 flex-1">
              <Link
                to={tab.path}
                aria-current={activePath === tab.path ? 'page' : active ? 'true' : undefined}
                className={`flex h-[3.9375rem] min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs leading-none ${
                  active ? 'font-bold text-fg' : 'font-medium text-muted'
                }`}
              >
                <PageIcon icon={tab.icon} className="size-6" strokeWidth={active ? 2.4 : 1.75} />
                <span className="max-w-full truncate leading-4">{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
