/**
 * 首頁（docs/design/highlighter-redesign.md §4）：一句「今天先做這件事」與主要按鈕 → 提問框 → 接著做、寫作批改。
 *
 * HomePage 打包在主程式裡，不能把寫作、模擬考、練習、單字的模組拉進來：下一步（features/home/TodaySteps.tsx）與
 * 寫作批改（features/home/WritingReview.tsx）按需載入，下一步只讀這台裝置瀏覽器裡的紀錄，不下載資料檔；載入失敗
 * （例如網站剛更新、舊分頁的 chunk 不見了）只有那一區換成提示與固定的連結。
 *
 * 提問框：桌機在大標題下面，手機固定在底部導覽上方（AskBox 的 docked）；打到一半的字由這裡保管。
 */
import { Component, Suspense, lazy, useState, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router';
import { BackendStatus } from '../components/BackendStatus';
import { AI_NOTE_TEXT } from '../components/ui/AiNote';
import { btn } from '../components/ui/buttons';
import { signedIn, useMe } from '../lib/api';
import { useIsDesktop } from '../lib/media';
import { AskBox } from '../features/home/AskBox';
import { documentTitle, getPage } from '../modules';

const home = getPage('/');

const loadSteps = () => import('../features/home/TodaySteps');
const TodayHero = lazy(() => loadSteps().then((m) => ({ default: m.TodayHero })));
const NextList = lazy(() => loadSteps().then((m) => ({ default: m.NextList })));
const StudyEntry = lazy(() => import('../features/study/StudyEntry'));
const WritingReview = lazy(() => import('../features/home/WritingReview'));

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

/** 讀不到下一步時的標題：仍然有事可做。 */
function HeroUnavailable() {
  return (
    <div>
      <h1 className="text-hero lg:text-hero-lg">選一項開始練習</h1>
      <p className="mt-1 text-muted">暫時讀不到學習紀錄，請重新整理頁面再試一次。</p>
      <p className="mt-2 flex flex-wrap gap-x-6">
        {[
          ['/words', '單字'],
          ['/practice', '題庫練習'],
          ['/exams', '歷屆試題'],
        ].map(([to, label]) => (
          <Link key={to} to={to ?? '/'} className={btn('link', 'md')}>
            {label}
          </Link>
        ))}
      </p>
    </div>
  );
}

/** 高度和載入後相同（標題一行、說明一行、按鈕），下面的內容不會跳。 */
function HeroPlaceholder() {
  return (
    <div className="lg:flex lg:items-center lg:gap-9">
      <p role="status" className="sr-only">
        讀取學習紀錄中…
      </p>
      <div aria-hidden="true">
        <div className="flex h-11 items-center lg:h-13.75">
          <div className="h-8 w-60 rounded-nav bg-surface-2 lg:h-10 lg:w-80" />
        </div>
        <div className="mt-1 flex h-7 items-center">
          <div className="h-4 w-40 rounded-nav bg-surface-2" />
        </div>
      </div>
      <div aria-hidden="true" className="mt-4 h-13 rounded-control bg-surface-2 lg:mt-0 lg:h-14 lg:w-36" />
    </div>
  );
}

function ListPlaceholder() {
  return (
    <div aria-hidden="true" className="divide-y divide-line">
      {['w-1/2', 'w-2/5', 'w-1/3'].map((w) => (
        <div key={w} className="flex h-18.5 items-center">
          <div className={`h-5 rounded-nav bg-surface-2 ${w}`} />
        </div>
      ))}
    </div>
  );
}

const headingCls = 'text-section font-bold';

export default function HomePage() {
  const isDesktop = useIsDesktop();
  const { me } = useMe();
  const name = signedIn(me)?.user.display_name;
  // 以進首頁的時間為準；換頁回來就會更新。
  const [now] = useState(() => Date.now());
  const [text, setText] = useState('');
  const ask = <AskBox text={text} onText={setText} docked={!isDesktop} />;
  return (
    <div>
      <title>{documentTitle(home)}</title>
      {/* 手機內容不夠長時也撐到停靠列上緣，頁尾的線不會貼在停靠列上面變成兩條。 */}
      <div className="min-h-[calc(100dvh-6.5rem-var(--bottom-nav-h))] max-w-230 lg:min-h-0 lg:max-w-none lg:pt-3">
        {/* 一律佔一行：/api/me 回來之後只換字，不把下面往下推。 */}
        <p className="flex text-muted lg:text-[1.0625rem]">
          {name && <span className="truncate">{name}</span>}
          <span className="shrink-0">{name ? '，今天先做這件事' : '今天先做這件事'}</span>
        </p>
        <SectionBoundary fallback={<HeroUnavailable />}>
          <Suspense fallback={<HeroPlaceholder />}>
            <TodayHero now={now} />
          </Suspense>
        </SectionBoundary>
        <BackendStatus />

        {isDesktop ? (
          <section aria-labelledby="ask-heading" className="mt-9">
            <h2 id="ask-heading" className={`mb-3 ${headingCls}`}>
              有不懂的，直接問
            </h2>
            {ask}
          </section>
        ) : (
          ask
        )}

        <div className="mt-8 grid gap-x-16 gap-y-8 lg:mt-7 @ws/main:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <section aria-labelledby="next-heading" className="min-w-0">
            <h2 id="next-heading" className={headingCls}>
              接著做
            </h2>
            {/* 載入失敗就不顯示，單元複習在導覽裡仍然找得到。 */}
            <SectionBoundary fallback={null}>
              <Suspense fallback={<div aria-hidden="true" className="h-18.5 border-b border-line" />}>
                <StudyEntry />
              </Suspense>
            </SectionBoundary>
            <SectionBoundary fallback={<p className="mt-2 text-muted">暫時讀不到學習紀錄，請重新整理頁面再試一次。</p>}>
              <Suspense fallback={<ListPlaceholder />}>
                <NextList now={now} />
              </Suspense>
            </SectionBoundary>
            <Link to="/zh" className={btn('link', 'md', 'mt-1')}>
              國文專區
            </Link>
          </section>
          <section aria-labelledby="review-heading" className="min-w-0">
            <h2 id="review-heading" className={headingCls}>
              寫作批改
              <small className="ml-2 text-meta font-normal text-muted">{AI_NOTE_TEXT.grading}</small>
            </h2>
            <SectionBoundary fallback={<p className="mt-2 text-muted">暫時讀不到批改紀錄，請重新整理頁面再試一次。</p>}>
              <Suspense fallback={<ListPlaceholder />}>
                <WritingReview />
              </Suspense>
            </SectionBoundary>
          </section>
        </div>
      </div>
    </div>
  );
}
