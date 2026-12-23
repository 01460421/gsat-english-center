/**
 * 公開的 /privacy（隱私權說明）與 /terms（服務條款）：不必登入就能看全文。
 * Google OAuth 同意畫面的「品牌」設定要求首頁與隱私權政策網址公開可讀；內文和歡迎頁同意的是同一份（policy.ts），
 * 改版時只改 policy.ts。隱私權頁同時附上 AI 處理說明，申請 AI 批改前就能先看資料會怎麼被處理。
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { SideSection } from '../../components/ui/SideSection';
import { APP_NAME } from '../../modules';
import { AI_PROCESSING_NOTICE, PRIVACY_POLICY, TERMS_OF_SERVICE, type PolicyDoc } from './policy';
import { PolicyFullText, PolicySummary, VersionLine } from './PolicyView';
import { pageBodyCls, pageTitleCls } from './styles';

function PolicyPage({ doc, children, related }: { doc: PolicyDoc; children?: ReactNode; related: { to: string; label: string } }) {
  return (
    // 桌機（窄版寬度，docs/design/desktop-ui.md §5.11）：段落與條列限 65 字元寬；全文各段標題有 id（s-1、s-2…），可以直接連到某一條。
    <article className="lg:[&_li]:max-w-prose lg:[&_p]:max-w-prose">
      <title>{`${doc.title}｜${APP_NAME}`}</title>
      <header>
        <h1 className={pageTitleCls}>{doc.title}</h1>
        <div className="mt-1">
          <VersionLine doc={doc} />
        </div>
      </header>
      <div className={pageBodyCls}>
        <SideSection title="重點摘要">
          <PolicySummary doc={doc} />
        </SideSection>
        <SideSection title="全文">
          <PolicyFullText doc={doc} anchors />
        </SideSection>
        {children}
      </div>
      <p className="border-t border-line pt-6 text-meta text-muted">
        另見：
        <Link to={related.to} className="text-primary underline">
          {related.label}
        </Link>
        、
        <Link to="/about" className="text-primary underline">
          關於本站
        </Link>
      </p>
    </article>
  );
}

export function PrivacyPage() {
  return (
    <PolicyPage doc={PRIVACY_POLICY} related={{ to: '/terms', label: TERMS_OF_SERVICE.title }}>
      <SideSection title={AI_PROCESSING_NOTICE.title} aside={<VersionLine doc={AI_PROCESSING_NOTICE} />}>
        <p className="mb-3">申請 AI 批改時另外同意；沒有申請就不會把你的任何內容送給 AI。</p>
        <PolicySummary doc={AI_PROCESSING_NOTICE} />
      </SideSection>
    </PolicyPage>
  );
}

export function TermsPage() {
  return <PolicyPage doc={TERMS_OF_SERVICE} related={{ to: '/privacy', label: PRIVACY_POLICY.title }} />;
}
