/**
 * 帳號列與選單（docs/design/highlighter-redesign.md §3）：桌機在側邊欄底部、手機在頂端列右上角，同一份選單。
 *   已登入  頭像鈕（側邊欄另有暱稱與 AI 點數）→ 我的帳號、AI 申請狀態、管理後台（管理員）、設定、關於、主題、鍵盤快捷鍵（桌機）、登出
 *   未登入  「登入」（整頁跳到 /auth/google/start，不是 fetch）＋「選單」鈕 → 設定、關於、主題、鍵盤快捷鍵
 *   登入功能沒開（features.auth 為 false）或還在載入：只有「選單」鈕，設定與主題照樣找得到
 * 手機的選單多一項「學習助手」（功能開關打開時；桌機在側邊欄）。
 *
 * 選單是揭露（aria-expanded＋aria-controls），不是 role="menu"：裡面是一般的連結與按鈕，用 Tab 走。Esc、點外面、焦點離開、
 * 選了一項都會關；Esc 時焦點回到按鈕。側邊欄的選單往上開，頂端列的往下開。
 * Layout 同時放了兩份（用 CSS 切換顯示），所以 id 一律用 useId。
 */
import type { MeResponseSignedIn } from '@gsat/shared';
import { Ellipsis, Info, Keyboard, LogIn, LogOut, Settings, ShieldCheck, Sparkles, UserRound } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { AI_STATUS_LABELS, ROLE_LABELS } from '../../features/account/labels';
import { displayNameOf, loginNext } from '../../features/account/LoginButton';
import { AiStatusBadge, GMAIL_HINT, SoonBadge } from '../../features/account/ui';
import { usePageFeatureFlags } from '../../features/assistant/lib/useAssistantEnabled';
import { leave } from '../../features/study/leave';
import { LeaveOptions } from '../../features/study/LeaveOptions';
import { clearLocalWritingData } from '../../features/writing/lib/drafts';
import { loginHref, signedIn, useFeatures, useMe } from '../../lib/api';
import { errorMessage } from '../../lib/apiErrors';
import { MENU_PAGES, PHONE_MENU_PAGES, enabledItems, getPage, type PagePath } from '../../modules';
import { PageIcon } from '../icons';
import { ThemeToggle } from '../ThemeToggle';
import { btn, iconBtnCls } from '../ui/buttons';
import type { AiPoints } from './navData';

const itemCls =
  'flex min-h-11 w-full items-center gap-3 rounded-nav px-3 py-1.5 text-left text-control hover:bg-surface-2 aria-[current=page]:bg-primary-soft aria-[current=page]:font-bold forced-colors:aria-[current=page]:underline disabled:cursor-not-allowed disabled:text-muted lg:min-h-10';
const iconCls = 'size-5 shrink-0 text-muted';

const MENU_ICONS: Partial<Record<PagePath, typeof Info>> = { '/settings': Settings, '/about': Info };

function Avatar({ name, className }: { name: string; className: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-full bg-primary-soft font-bold text-fg ${className}`}>
      {Array.from(name)[0] ?? '我'}
    </span>
  );
}

export interface AccountMenuProps {
  placement: 'topbar' | 'sidebar';
  collapsed?: boolean;
  /** 今天的 AI 點數（側邊欄；讀不到時顯示申請狀態）。 */
  points?: AiPoints | null;
  /** 側邊欄：打開鍵盤快捷鍵說明。 */
  onOpenHelp?: () => void;
}

export function AccountMenu({ placement, collapsed = false, points = null, onOpenHelp }: AccountMenuProps) {
  const features = useFeatures();
  const { me, loading } = useMe();
  const location = useLocation();
  const user = features.auth && !loading ? signedIn(me) : null;
  const showLogin = features.auth && !loading && !user;
  const sidebar = placement === 'sidebar';
  const loginUrl = loginHref(loginNext(location));

  if (user) return <Menu me={user} placement={placement} collapsed={collapsed} points={points} onOpenHelp={onOpenHelp} />;
  const menu = <Menu me={null} placement={placement} collapsed={collapsed} iconOnly={showLogin} onOpenHelp={onOpenHelp} />;
  if (!showLogin) return menu;
  if (sidebar && collapsed) {
    return (
      <>
        <a href={loginUrl} data-tip="使用 Google 登入" className={`${iconBtnCls} text-fg`}>
          <LogIn aria-hidden="true" className="size-5" />
          <span className="sr-only">使用 Google 登入</span>
        </a>
        {menu}
      </>
    );
  }
  if (sidebar) {
    return (
      <div>
        <div className="flex items-center gap-1">
          <a href={loginUrl} className={btn('secondary', 'md', 'min-w-0 flex-1')}>
            <LogIn aria-hidden="true" className="size-4 shrink-0" />
            使用 Google 登入
          </a>
          {menu}
        </div>
        <p className="mt-1 px-1 text-xs leading-4 text-muted">{GMAIL_HINT}</p>
      </div>
    );
  }
  return (
    // 不縮：放大文字時先縮站名（Brand），整頁才不會左右捲動。
    <div className="flex shrink-0 items-center gap-1">
      <a href={loginUrl} title={GMAIL_HINT} className={btn('secondary', 'sm', 'whitespace-nowrap')}>
        登入
      </a>
      {menu}
    </div>
  );
}

function Menu({
  me,
  placement,
  collapsed,
  iconOnly = false,
  points = null,
  onOpenHelp,
}: {
  me: MeResponseSignedIn | null;
  placement: 'topbar' | 'sidebar';
  collapsed: boolean;
  /** 未登入、旁邊已經有登入按鈕：選單只剩圖示。 */
  iconOnly?: boolean;
  points?: AiPoints | null;
  onOpenHelp?: () => void;
}) {
  const features = useFeatures();
  const { refresh, applyMe } = useMe();
  const flags = usePageFeatureFlags();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 登出時也清掉這台的學習紀錄；每次打開選單都從不勾開始。 */
  const [wipe, setWipe] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const sidebar = placement === 'sidebar';
  const name = me ? displayNameOf(me) : null;
  const isAdmin = me?.user.role === 'admin';

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !rootRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => setOpen(false);
  const onBlur = (e: FocusEvent) => {
    if (e.relatedTarget instanceof Node && !rootRef.current?.contains(e.relatedTarget)) setOpen(false);
  };

  async function logout() {
    setBusy(true);
    setError(null);
    try {
      await leave('/auth/logout', wipe);
    } catch (err) {
      setBusy(false);
      setError(`登出失敗：${errorMessage(err)}`);
      return;
    }
    // 公用電腦：下一位使用者不該看到這台裝置上的作文草稿。
    clearLocalWritingData();
    setBusy(false);
    setOpen(false);
    applyMe({ user: null });
    void refresh();
  }

  const status = me
    ? isAdmin
      ? ROLE_LABELS.admin
      : points
        ? `AI 點數剩 ${points.left}／${points.limit}`
        : `AI 批改：${AI_STATUS_LABELS[me.user.ai_status]}`
    : null;
  const wide = sidebar && !collapsed && !iconOnly;

  let face: ReactNode;
  if (name === null) {
    face = (
      <>
        <Ellipsis aria-hidden="true" className="size-5 shrink-0" />
        {wide && <span aria-hidden="true">選單</span>}
      </>
    );
  } else if (wide) {
    face = (
      <>
        <Avatar name={name} className="size-8.5 text-control" />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-control leading-5 font-bold">{name}</span>
          <span className="block truncate text-xs leading-4 text-muted tabular-nums">{status}</span>
        </span>
        <Ellipsis aria-hidden="true" className="size-5 shrink-0 text-muted" />
      </>
    );
  } else {
    face = <Avatar name={name} className="size-9 text-control" />;
  }

  return (
    <div ref={rootRef} className={sidebar && !iconOnly && !collapsed ? 'relative' : 'relative shrink-0'} onBlur={onBlur}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={name === null ? '選單' : `${name}（帳號選單）`}
        data-tip={sidebar && !wide && !open ? (name ?? '選單') : undefined}
        data-tip-side={sidebar && !collapsed ? 'top' : 'right'}
        onClick={() => {
          setWipe(false);
          setOpen((v) => !v);
        }}
        className={
          wide
            ? 'flex min-h-11 w-full items-center gap-2.5 rounded-nav px-2 py-1 text-left font-medium hover:bg-surface-2 aria-expanded:bg-surface-2'
            : `${iconBtnCls} aria-expanded:bg-surface-2`
        }
      >
        {face}
      </button>

      {open && (
        <div
          id={panelId}
          className={`absolute z-30 max-h-[calc(100dvh-5rem)] ${sidebar && !collapsed ? 'w-59' : 'w-64'} max-w-[calc(100vw-2rem)] overflow-y-auto rounded-card border border-line bg-surface p-1.5 font-normal text-fg shadow-(--shadow-pop) ${
            sidebar ? `bottom-full mb-1.5 ${iconOnly && !collapsed ? 'right-0' : 'left-0'}` : 'top-full right-0 mt-1.5'
          }`}
        >
          {name !== null && me && (
            <div className="flex items-center gap-3 px-3 pt-2 pb-3">
              <Avatar name={name} className="size-9 text-control" />
              <div className="min-w-0">
                <p className="truncate font-bold">{name}</p>
                <p className="text-xs text-muted">{ROLE_LABELS[me.user.role]}</p>
              </div>
            </div>
          )}
          <ul aria-label={name === null ? '選單' : '帳號'} className="space-y-0.5">
            {me && (
              <>
                <li>
                  <Link to="/account" onClick={close} aria-current={pathname === '/account' ? 'page' : undefined} className={itemCls}>
                    <UserRound aria-hidden="true" className={iconCls} />
                    我的帳號
                  </Link>
                </li>
                <li>
                  <Link to="/ai/apply" onClick={close} aria-current={pathname === '/ai/apply' ? 'page' : undefined} className={itemCls}>
                    <Sparkles aria-hidden="true" className={iconCls} />
                    <span className="flex-1">AI 申請狀態</span>
                    {features.ai ? <AiStatusBadge status={me.user.ai_status} /> : <SoonBadge />}
                  </Link>
                </li>
                {isAdmin && (
                  <li>
                    <Link to="/admin" onClick={close} aria-current={pathname === '/admin' ? 'page' : undefined} className={itemCls}>
                      <ShieldCheck aria-hidden="true" className={iconCls} />
                      管理後台
                    </Link>
                  </li>
                )}
              </>
            )}
            {enabledItems((sidebar ? MENU_PAGES : PHONE_MENU_PAGES).map((path) => ({ path })), flags).map(({ path }) => {
              const Icon = MENU_ICONS[path];
              const page = getPage(path);
              return (
                <li key={path}>
                  <Link to={path} onClick={close} aria-current={pathname === path ? 'page' : undefined} className={itemCls}>
                    {Icon ? <Icon aria-hidden="true" className={iconCls} /> : <PageIcon icon={page.icon} className={iconCls} />}
                    {page.navLabel}
                  </Link>
                </li>
              );
            })}
            <li>
              <ThemeToggle menuItem className={`${itemCls} [&_svg]:shrink-0 [&_svg]:text-muted`} />
            </li>
            {onOpenHelp && (
              <li>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-keyshortcuts="?"
                  onClick={() => {
                    // 先把焦點放回按鈕再開：說明關掉之後焦點回得來（選單裡的項目那時已經不在了）。
                    close();
                    buttonRef.current?.focus();
                    onOpenHelp();
                  }}
                  className={itemCls}
                >
                  <Keyboard aria-hidden="true" className={iconCls} />
                  鍵盤快捷鍵
                </button>
              </li>
            )}
            {me && (
              <li className="mt-1 border-t border-line pt-1">
                <LeaveOptions wipe={wipe} onWipe={setWipe} className="px-3 py-1" />
                <button type="button" onClick={logout} disabled={busy} className={itemCls}>
                  <LogOut aria-hidden="true" className={iconCls} />
                  {busy ? '登出中…' : '登出'}
                </button>
              </li>
            )}
          </ul>
          {error && (
            <p role="alert" className="px-3 pt-1 pb-2 text-meta text-bad">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
