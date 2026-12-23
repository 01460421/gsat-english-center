/**
 * 首頁：提問框（帶到 /chat）→ 今天練什麼 → 學習進度 → 全部功能。
 *
 * HomePage 打包在主程式裡，不能把寫作、模擬考、練習、單字的模組拉進來：「今天練什麼」（features/home/TodaySteps.tsx）與
 * 學習進度（features/progress/ProgressStats.tsx）按需載入，只讀這台裝置瀏覽器裡的紀錄，不下載資料檔；載入失敗（例如網站剛更新、
 * 舊分頁的 chunk 不見了）只有那一區顯示提示。「全部功能」只用 PAGES，留在這個檔案。
 *
 * 桌機 main ≥ 58.5rem（ws 寬度，docs/design/desktop-ui.md §5.1）時，提問框以下換成按需載入的 features/home/DesktopDashboard.tsx
 * （右欄是學習進度與 AI 點數）。頁首與提問框在兩種寬度是同一個元素：換樹時打到一半的字還在。
 */
import { Component, Suspense, lazy, useMemo, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { BackendStatus } from '../components/BackendStatus';
import { PageIcon } from '../components/icons';
import { DevBadge } from '../components/ModulePage';
import { signedIn, useMe } from '../lib/api';
import { useMainTier } from '../lib/media';
import { usePageFeatureFlags } from '../features/assistant/lib/useAssistantEnabled';
import { AskBox } from '../features/home/AskBox';
import { featureLine } from '../features/home/featureLines';
import { APP_NAME, NAV_GROUPS, documentTitle, getPage, isDevPage, navPages, type PageMeta } from '../modules';

const home = getPage('/');

const ProgressStats = lazy(() => import('../features/progress/ProgressStats'));
const TodaySteps = lazy(() => import('../features/home/TodaySteps'));
const DesktopDashboard = lazy(() => import('../features/home/DesktopDashboard'));

/** 按需載入的一區：載入中佔好高度，失敗時只有這一區換成 fallback。 */
class SectionBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('首頁區塊載入失敗', error, info.componentStack);
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const unreadable = <p className="text-sm text-muted">暫時讀不到學習紀錄，請重新整理頁面再試一次。</p>;

function Placeholder({ className }: { className: string }) {
  return (
    <>
      <p role="status" className="sr-only">
        讀取學習紀錄中…
      </p>
      <div aria-hidden="true" className={`rounded-card bg-surface-2 ${className}`} />
    </>
  );
}

/**
 * 有群組標題、而且有學習模組的群組，以及每個群組的學習模組。
 * 在元件裡依功能開關算（docs/design/learning-assistant.md §5.1）：學習助手的開關關著時不列它，畫面和沒有這一頁時相同。
 */
function useHomeGroups(): { id: string; label: string; pages: PageMeta[] }[] {
  const flags = usePageFeatureFlags();
  return useMemo(() => {
    const modules = navPages(flags).filter((p) => p.isStudyModule);
    return NAV_GROUPS.flatMap((g) => {
      const pages = modules.filter((p) => p.group === g.id);
      return g.label && pages.length > 0 ? [{ id: g.id, label: g.label, pages }] : [];
    });
  }, [flags.assistant, flags.zhExemplar]);
}

/**
 * 「全部功能」：依群組排的圖示清單（標題＋一行短說明）。手機兩欄；ws 寬度 CSS 多欄（columns-2，群組不拆開）照 DOM 順序分成兩欄；
 * wide 寬度（main ≥ 80rem）一個群組一欄。
 */
function AllFeatures() {
  const groups = useHomeGroups();
  return (
    <section aria-labelledby="all-features-heading">
      <h2 id="all-features-heading" className="mb-2 text-lg font-semibold">
        全部功能
      </h2>
      <div className="space-y-3 @ws/main:columns-2 @ws/main:gap-x-6 @ws/main:space-y-0 @wide/main:grid @wide/main:grid-cols-4 @wide/main:gap-x-4">
        {groups.map((group) => (
          <section key={group.id} aria-labelledby={`group-${group.id}`} className="break-inside-avoid @ws/main:mb-4">
            <h3 id={`group-${group.id}`} className="mb-1 text-xs font-semibold text-muted @ws/main:px-2 @ws/main:text-sm">
              {group.label}
            </h3>
            <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 @ws/main:block">
              {group.pages.map((page) => (
                <li key={page.path} className="min-w-0 only:col-span-full">
                  <Link
                    to={page.path}
                    className="group flex h-full items-center gap-2 rounded-control border border-line bg-surface px-2 py-1.5 hover:border-primary @ws/main:gap-3 @ws/main:border-transparent @ws/main:bg-transparent @ws/main:hover:border-transparent @ws/main:hover:bg-surface-2"
                  >
                    <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                      <PageIcon icon={page.icon} className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 leading-snug">
                        <span className="font-semibold group-hover:text-primary">{page.title}</span>
                        {isDevPage(page) && <DevBadge />}
                      </span>
                      <span className="line-clamp-1 text-sm text-muted">{featureLine(page)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  );
}

function TodaySection() {
  return (
    <section aria-labelledby="today-heading">
      <h2 id="today-heading" className="mb-2 text-lg font-semibold">
        今天練什麼
      </h2>
      <SectionBoundary fallback={unreadable}>
        <Suspense fallback={<Placeholder className="h-40" />}>
          <TodaySteps />
        </Suspense>
      </SectionBoundary>
    </section>
  );
}

function DashboardPlaceholder() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_20rem] gap-8">
      <div>
        <Placeholder className="h-96" />
      </div>
      <div aria-hidden="true" className="h-72 rounded-card bg-surface-2" />
    </div>
  );
}

export default function HomePage() {
  const { ws } = useMainTier();
  const { me } = useMe();
  const name = signedIn(me)?.user.display_name;
  return (
    <div className={ws ? 'bleed space-y-6 text-pretty' : 'space-y-5'}>
      <title>{documentTitle(home)}</title>
      <header>
        <h1 className="text-2xl font-bold tracking-tight lg:text-3xl">{APP_NAME}</h1>
        {/* 一律佔一行：/api/me 回來之後只換字，不把下面往下推。 */}
        <p className="mb-3 max-w-3xl truncate text-muted">{name ? `${name}，歡迎回來` : '單字、題型練習與歷屆試題'}</p>
        <AskBox />
        <BackendStatus />
      </header>
      {ws ? (
        <SectionBoundary
          fallback={
            <div className="space-y-6">
              {unreadable}
              <AllFeatures />
            </div>
          }
        >
          <Suspense fallback={<DashboardPlaceholder />}>
            <DesktopDashboard today={<TodaySection />} allFeatures={<AllFeatures />} />
          </Suspense>
        </SectionBoundary>
      ) : (
        <>
          <TodaySection />
          <section aria-labelledby="progress-heading">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 id="progress-heading" className="text-lg font-semibold">
                學習進度
              </h2>
              <p className="text-xs text-muted">只統計這台裝置的紀錄</p>
            </div>
            <SectionBoundary fallback={unreadable}>
              <Suspense fallback={<Placeholder className="h-24" />}>
                <ProgressStats />
              </Suspense>
            </SectionBoundary>
          </section>
          <AllFeatures />
        </>
      )}
    </div>
  );
}
