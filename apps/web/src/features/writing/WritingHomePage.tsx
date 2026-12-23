/**
 * /writing：寫作練習首頁。負責：前端寫作 W2。
 *
 *   - 兩個入口：中譯英（/writing/translation）、英文作文（/writing/essay）；下面另有「本站仿真題（AI 出題）」兩個入口
 *     （/writing/translation/ai、/writing/essay/ai），再下面是「自己的題目」：自訂作文題目的入口（/writing/essay/custom；
 *     docs/design/custom-essay.md §6.1，不匯入 custom-essay 的規則）。說明文字寫死在這裡：不載入題庫資料、不匯入 practice 模組，
 *     首頁的程式不會變大。自訂題目的卡片只在 features.customEssay 是 true 時說「送 AI 批改」（評分對照達標之前是關的）；
 *   - 說明兩種模式：AI 批改（登入＋核准，扣點數）與自我檢核（任何人、不用 AI）；
 *   - 未登入或未核准時告訴學生怎麼開通（登入 → /ai/apply）；後端沒部署時只顯示「即將開放」；
 *   - 已登入：剩餘點數與我的寫作紀錄（GET /api/submissions?kind=）。
 *   - 作文範文（docs/design/model-essays.md §1.4）：開關對這位使用者開放時，「自己的題目」多一列「作文範文」
 *     （ExemplarsEntryCard；關著時 render null，畫面和沒有作文範文時完全相同）。
 * 後端沒部署（features 全關）時這一頁不打任何 API。
 *
 * 桌機（≥ lg，docs/design/desktop-ui.md §5.5）：整頁放寬（bleed），main ≥ ws（58.5rem）時兩欄（container query，一棵樹）：
 * 左欄是入口、「我的寫作紀錄」（表格），右欄（不 sticky）是 AI 點數或開通說明，和收起來的「兩種批改方式」。
 */
import { AI_TASK_POINTS } from '@gsat/shared';
import { PageHeader } from '../../components/ModulePage';
import { useFeatures } from '../../lib/api';
import { getPage } from '../../modules';
import { useIsDesktop } from '../../lib/media';
import { AiAccessNotice, QuotaMeters, QuotaSummary } from './components/AiAccessPanel';
import { SubmissionHistory } from './components/SubmissionHistory';
import { useAiAccess, useSignedIn } from './lib/access';
import { useQuota } from './lib/hooks';
import { ExemplarsEntryCard } from './exemplars/components/ExemplarsButton';
import { Row, Rows, Section } from '../../components/ui/Card';
import { Disclosure } from '../../components/ui/Disclosure';

/** 「兩種批改方式」的內容（收在 <details> 裡）。 */
function ModesList() {
  return (
    <dl className="grid max-w-3xl gap-5">
      <div>
        <dt className="font-bold">AI 批改</dt>
        <dd className="mt-1 space-y-1.5">
          <p>由兩位 AI 評分者依大考的評分方式獨立評分、程式計分，差距太大再加第三位；標出錯誤位置、類型、說明與建議改法。</p>
          <p className="text-meta text-muted">
            需要登入並通過申請。每次扣點數：中譯英 {AI_TASK_POINTS.translation_grade} 點、打字作文 {AI_TASK_POINTS.essay_grade} 點、手寫作文辨識另加{' '}
            {AI_TASK_POINTS.essay_ocr} 點；失敗全額退還。AI 分數僅供參考，不是大考中心的正式評分。
          </p>
        </dd>
      </div>
      <div>
        <dt className="font-bold">自我檢核</dt>
        <dd className="mt-1 space-y-1.5">
          <p>不用登入、不花點數：依本站整理的檢核清單（時態、主詞動詞一致、冠詞與單複數、詞性、拼字與大小寫、標點、漏譯）逐項檢查，再替自己打分數。</p>
          <p className="text-meta text-muted">
            本站不提供大考中心的官方參考譯文與範文；需要時請看各題附的官方檔案連結。本站仿真題附本站撰寫的參考譯文、評分規準與範文，寫完才顯示。
          </p>
        </dd>
      </div>
    </dl>
  );
}

/** 入口（三段，一列一個）；手機與桌機共用。 */
function Entries({ customEssay }: { customEssay: boolean }) {
  return (
    <>
      <Section title="歷屆試題" divided={false}>
        <Rows>
          <Row to="/writing/translation" title="中譯英" note="兩句一組、每句 4 分；學測、指考與參考試卷" />
          <Row to="/writing/essay" title="英文作文" note="看圖、圖表、信函與主題寫作；可以打字或拍照上傳手寫稿" />
        </Rows>
      </Section>

      <Section title="本站仿真題（AI 出題）" note="分三種難度；已通過本站自動驗證、人工審核中，不是大考中心的試題。">
        <Rows>
          <Row to="/writing/translation/ai" title="本站仿真中譯英" note="寫完對照參考譯文與 4 部分評分規準" />
          <Row to="/writing/essay/ai" title="本站仿真作文" note="附構思圖、大綱或檢核表；寫完對照評分重點與兩篇範文" />
        </Rows>
      </Section>

      <Section title="自己的題目">
        <Rows>
          <Row
            to="/writing/essay/custom"
            title="自訂題目"
            note={customEssay ? '貼上老師或補習班的作文題目，寫完可以自我檢核或送 AI 批改。' : '貼上老師或補習班的作文題目，寫完可以用檢核清單自我檢核。'}
          />
          {/* 作文範文只在開關打開時出現（關著時 render null）。 */}
          <ExemplarsEntryCard />
        </Rows>
      </Section>
    </>
  );
}

export default function WritingHomePage() {
  const page = getPage('/writing');
  const features = useFeatures();
  const access = useAiAccess();
  const signedIn = useSignedIn();
  const { quota } = useQuota(access.state === 'ready');
  const isDesktop = useIsDesktop();
  const modes = (
    <Disclosure
      summary={
        <h2 id="modes-heading" className="text-section font-bold">
          兩種批改方式
        </h2>
      }
    >
      <div className="pt-2 pb-2">
        <ModesList />
      </div>
    </Disclosure>
  );
  if (isDesktop) {
    return (
      // text-pretty：右欄窄，段落最後一行不要只剩一兩個字（「批／改。」）。
      <article className="bleed text-pretty">
        <PageHeader page={page} />
        <div className="grid grid-cols-1 gap-8 @ws/main:grid-cols-[minmax(0,1fr)_20rem] @ws/main:items-start @ws/main:gap-12">
          <div className="grid min-w-0 grid-cols-1 gap-6">
            <Entries customEssay={features.customEssay === true} />
            {signedIn && <SubmissionHistory />}
          </div>
          <aside aria-label="AI 批改" className="grid grid-cols-1 gap-4">
            <AiAccessNotice access={access} />
            {access.state === 'ready' && quota && (
              <section aria-labelledby="quota-heading">
                <h2 id="quota-heading" className="mb-3 text-section font-bold">
                  AI 點數
                </h2>
                <QuotaMeters quota={quota} />
              </section>
            )}
            <section aria-labelledby="modes-heading" className="border-t border-line pt-3">
              {modes}
            </section>
          </aside>
        </div>
      </article>
    );
  }
  return (
    <article>
      <PageHeader page={page} />
      <div className="grid grid-cols-1 gap-6">
        <Entries customEssay={features.customEssay === true} />
        {signedIn && <SubmissionHistory />}
        <AiAccessNotice access={access} />
        {access.state === 'ready' && quota && <QuotaSummary quota={quota} />}
        <section aria-labelledby="modes-heading" className="border-t border-line pt-4">
          {modes}
        </section>
      </div>
    </article>
  );
}
