/**
 * 路由表。
 *
 * 除了首頁，每一頁都用 React.lazy 按需載入：各題型模組之後會越長越大（拖放、圖表、作文批改結果標註），
 * 學生多半只用其中幾個，不必在第一次開啟時就下載全部。首頁直接打包進主程式，是因為它是最常見的進站頁，
 * 再多一次往返只會讓第一個畫面變慢。
 *
 * 用 Record<PagePath, …> 對照 modules.ts：在 PAGES 新增頁面卻忘了在這裡掛元件，tsc 會直接報錯。
 */
import { lazy, type ComponentType } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router';
import { Layout } from './components/Layout';
import { lessonPath, MIXED_PATH, PLAN_PATH, practicePath, REVIEW_PATH, START_PATH, TODAY_PATH, unitPath } from './features/tutor/paths';
import { foundationOpen } from './features/study/open';
import { PAGES, type PagePath } from './modules';
import HomePage from './pages/HomePage';

/** 學習聊天（docs/design/chat.md §3）：/chat（新對話）與 /chat/:id 是同一頁。 */
const ChatPage = lazy(() => import('./features/chat/ChatPage'));

/**
 * 預覽時用過的舊網址（docs/design/one-study.md §1.3）：換成新的，查詢字串、hash 與 location.state 都留著。
 * 從來沒有上線過，留一個版本週期就可以刪。
 */
function Moved({ to }: { to: string }) {
  const { search, hash, state } = useLocation();
  return <Navigate replace to={{ pathname: to, search, hash }} state={state} />;
}
/** /tutor/:subject/:unit：?view=notes 是單元頁，?view=write 是練習頁的寫一寫，其他是上課。 */
function MovedUnit() {
  const { subject = '', unit = '' } = useParams();
  const { search, hash, state } = useLocation();
  const view = new URLSearchParams(search).get('view');
  const to = view === 'notes' ? unitPath(subject, unit) : view === 'write' ? practicePath(subject, unit, 'write=1') : lessonPath(subject, unit);
  return <Navigate replace to={`${to}${hash}`} state={state} />;
}

/**
 * 基礎能力（docs/design/foundation.md §14）：找起點、從錯題來、一科、一個能力。check、fix 是保留字，靜態段的排序優先於 :subject；
 * 這裡的 :subject 是學科（math），/review 的是考科（ma）。還沒開放時（features/study/open.ts），底下的網址都是同一頁說明。
 */
const FoundationSoonPage = lazy(() => import('./features/study/FoundationSoonPage'));
const FoundationPage = lazy(() => import('./features/foundation/FoundationPage'));
const FoundationCheckPage = lazy(() => import('./features/foundation/CheckPage'));
const FoundationFixPage = lazy(() => import('./features/foundation/FixPage'));
const FoundationSubjectPage = lazy(() => import('./features/foundation/SubjectPage'));
const FoundationSkillPage = lazy(() => import('./features/foundation/SkillPage'));
const Foundation = ({ page: Page }: { page: ComponentType }) => (foundationOpen() ? <Page /> : <FoundationSoonPage />);

const PAGE_COMPONENTS: Record<PagePath, ComponentType> = {
  '/': HomePage,
  '/chat': ChatPage,
  '/words': lazy(() => import('./pages/WordsPage')),
  '/practice': lazy(() => import('./features/practice/PracticeHome')),
  '/vocabulary': lazy(() => import('./pages/VocabularyPage')),
  '/cloze': lazy(() => import('./pages/ClozePage')),
  '/word-bank': lazy(() => import('./pages/WordBankPage')),
  '/structure': lazy(() => import('./pages/StructurePage')),
  '/reading': lazy(() => import('./pages/ReadingPage')),
  '/mixed': lazy(() => import('./pages/MixedPage')),
  '/translation': lazy(() => import('./pages/TranslationPage')),
  '/composition': lazy(() => import('./pages/CompositionPage')),
  '/writing': lazy(() => import('./features/writing/WritingHomePage')),
  '/exams': lazy(() => import('./pages/ExamsPage')),
  '/mock': lazy(() => import('./pages/MockExamPage')),
  '/assistant': lazy(() => import('./features/assistant/AssistantHomePage')),
  '/zh-writing': lazy(() => import('./features/assistant/zhWriting/ZhWritingPage')),
  '/math': lazy(() => import('./features/math/MathLandingPage')),
  '/chinese': lazy(() => import('./features/chinese/ChineseLandingPage')),
  '/social': lazy(() => import('./features/social/SocialLandingPage')),
  '/science': lazy(() => import('./features/science/ScienceLandingPage')),
  '/review/today': lazy(() => import('./features/study/TodayPage')),
  '/foundation': () => <Foundation page={FoundationPage} />,
  '/review': lazy(() => import('./features/review/ReviewIndexPage')),
  '/zh': lazy(() => import('./features/library/HubPage')),
  '/settings': lazy(() => import('./pages/SettingsPage')),
  '/about': lazy(() => import('./pages/AboutPage')),
};

/**
 * 單元複習底下整站共用的幾頁（docs/design/one-study.md §1.2）：都在瀏覽器裡跑，不登入也能用。還沒開放的（features/study/open.ts）
 * 路由仍然在，頁面自己說還沒開放。固定的兩段網址不會和三段的 /review/:subject/:unit 相撞。
 */
const StudyStartPage = lazy(() => import('./features/tutor/StartPage'));
const StudyPlanPage = lazy(() => import('./features/tutor/PlanPage'));
const StudyMixedPage = lazy(() => import('./features/tutor/MixedPage'));
const LessonPage = lazy(() => import('./features/tutor/UnitPage'));

const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));
/** 歷屆試題的作答頁（/exams/:examId）。不在 modules.ts 的 PAGES 裡：它是列表頁的子頁，不出現在導覽列。 */
const ExamPaperPage = lazy(() => import('./features/exams/ExamPaperPage'));
/** 模擬考的作答頁與成績單（/mock/:paperId、/mock/report/:attemptId），同樣是子頁。實作在 features/mock/。 */
const MockSessionPage = lazy(() => import('./features/mock/MockSessionPage'));
const MockReportPage = lazy(() => import('./features/mock/MockReportPage'));
/** 各科模擬卷（/mock/subject/…）：作答、成績單、列印版。 */
const SubjectMockPage = lazy(() => import('./features/mock/subject/SubjectMockPage'));
const SubjectReportPage = lazy(() => import('./features/mock/subject/SubjectReportPage'));
const SubjectPrintPage = lazy(() => import('./features/mock/subject/SubjectPrintPage'));
/** 題庫練習的作答頁（/practice/:section/:tier）：同上，是 /practice 的子頁。 */
const PracticeSessionPage = lazy(() => import('./features/practice/PracticeSessionPage'));

/**
 * 帳號、後台、寫作的子頁（docs/design/ai-auth-mvp.md §6）：不在導覽列，各自按需載入。
 * 前端路由**不可以用 /auth 開頭**：/auth/* 由 Vercel rewrites 轉給 Worker（OAuth 回呼），SPA 收不到。
 * 帳號相關放 /account，後台放 /admin（後台 API 在 /api/admin/*）。
 */
const AccountPage = lazy(() => import('./features/account/AccountPage'));
const WelcomePage = lazy(() => import('./features/account/WelcomePage'));
const AiApplyPage = lazy(() => import('./features/account/AiApplyPage'));
// 公開的隱私權說明與服務條款（Google 登入的品牌設定要求可公開讀取的網址）。
const PrivacyPage = lazy(() => import('./features/account/PolicyPage').then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => import('./features/account/PolicyPage').then((m) => ({ default: m.TermsPage })));
const AdminPage = lazy(() => import('./features/admin/AdminPage'));
const TranslationListPage = lazy(() => import('./features/writing/TranslationListPage'));
const TranslationAttemptPage = lazy(() => import('./features/writing/TranslationAttemptPage'));
const EssayListPage = lazy(() => import('./features/writing/EssayListPage'));
const EssayAttemptPage = lazy(() => import('./features/writing/EssayAttemptPage'));
const SubmissionResultPage = lazy(() => import('./features/writing/SubmissionResultPage'));
/**
 * 本站仿真中譯英與作文（docs/design/bank-writing.md §3.1）：列表 /writing/{translation|essay}/ai、作答頁 …/ai/:code（uid 的 6 位碼）。
 * 靜態段 ai 的排序優先於歷屆題的 :examId（歷屆考卷的 id 不可能是 ai），不會撞到歷屆作答頁。
 */
const BankTranslationListPage = lazy(() => import('./features/writing/bank/BankListPage').then((m) => ({ default: m.BankTranslationListPage })));
const BankEssayListPage = lazy(() => import('./features/writing/bank/BankListPage').then((m) => ({ default: m.BankEssayListPage })));
const BankTranslationAttemptPage = lazy(() => import('./features/writing/bank/BankTranslationAttemptPage'));
const BankEssayAttemptPage = lazy(() => import('./features/writing/bank/BankEssayAttemptPage'));
/**
 * 英文作文自訂題目（docs/design/custom-essay.md §6.2）：/writing/essay/custom。靜態段 custom 同樣優先於歷屆題的 :examId
 * （歷屆考卷的 id 是 gsat-115、ast-110、ref-115 這類，不可能是 custom）。
 */
const CustomEssayAttemptPage = lazy(() => import('./features/writing/custom/CustomEssayAttemptPage'));
/**
 * 作文範文（docs/design/model-essays.md §8.1）：/writing/essay/exemplars（說明、輸入或選題目、確認、我的範文）與
 * /writing/essay/exemplars/:id（輪詢與結果）。靜態段 exemplars 同樣優先於歷屆題的 :examId（歷屆考卷的 id 不可能是 exemplars）。
 * 開關關著時：已登入的人是唯讀模式（看與刪除之前的範文），沒登入只顯示暫停（ExemplarsGate，不打作文範文的 API）。
 */
const ExemplarsHomePage = lazy(() => import('./features/writing/exemplars/ExemplarsHomePage'));
const ExemplarSetPage = lazy(() => import('./features/writing/exemplars/ExemplarSetPage'));
/**
 * 學習助手的子頁（docs/design/learning-assistant.md §5.1）：錯題與疑點、確認頁、貼上題目、案例（解析與追問）。
 * 學習報告（/assistant/report、/assistant/report/:version；WP-C）。開關關著時：首頁、案例、學習報告對已登入的人是唯讀模式
 * （看與刪除之前的紀錄），其他頁與沒登入只顯示「學習助手暫停使用中」，不打學習助手的 API（AssistGate）。
 */
const AssistantMistakesPage = lazy(() => import('./features/assistant/MistakesPage'));
const AssistantAskPage = lazy(() => import('./features/assistant/AskPage'));
const AssistantNewQuestionPage = lazy(() => import('./features/assistant/NewQuestionPage'));
const AssistantCasePage = lazy(() => import('./features/assistant/CasePage'));
const AssistantReportPage = lazy(() => import('./features/assistant/ReportPage'));
/** 加強卷（docs/design/weak-paper.md §3.2、§9.3）：依弱點選題組卷；不用 AI，學習助手暫停時照常能用（頁面自己判斷開關）。 */
const AssistantPapersPage = lazy(() => import('./features/assistant/papers/PapersPage'));
/**
 * 國寫範文的獨立頁（docs/design/assistant-subjects.md「國寫範文」的「獨立頁」）：/zh-writing（選歷屆題目或貼上題目、確認、
 * 我的國寫範文）與 /zh-writing/:id（輪詢與結果；id 是學習助手的案例 id）。開關關著時：已登入的人是唯讀模式（看與刪除之前的範文），
 * 沒登入只顯示暫停（ZhWritingGate，不打學習助手的 API）。
 */
const ZhWritingResultPage = lazy(() => import('./features/assistant/zhWriting/ZhWritingResultPage'));
/**
 * 數學（docs/design/math.md P2、§15）的子頁：作答頁 /math/:paperId、成績頁 /math/:paperId/results、依主題挑歷屆題 /math/units。
 * KaTeX 只在有題目的頁載入（features/math/katex.ts 的動態匯入），英文頁面與主程式不受影響。
 */
const MathPaperPage = lazy(() => import('./features/math/MathPaperPage'));
const MathResultsPage = lazy(() => import('./features/math/MathResultsPage'));
const MathUnitsPage = lazy(() => import('./features/math/MathUnitsPage'));
/** 國綜歷屆試題的卷子頁（/chinese/:paperId）與主題題組（/chinese/units/:unit）：作答與成績同一頁。 */
const ChinesePaperPage = lazy(() => import('./features/chinese/ChinesePaperPage'));
const ChineseUnitPage = lazy(() => import('./features/chinese/ChineseUnitPage'));
/** 社會歷屆試題的卷子頁（/social/:paperId）：作答與成績同一頁。 */
const SocialPaperPage = lazy(() => import('./features/social/SocialPaperPage'));
/** 社會依主題挑歷屆題（/social/units）：跨年度，同一個主題的題目放在一起。 */
const SocialUnitsPage = lazy(() => import('./features/social/SocialUnitsPage'));
/** 自然科歷屆試題的卷子頁（/science/:paperId）與主題題組（/science/units/:subject/:unit）：作答與成績同一頁。 */
const SciencePaperPage = lazy(() => import('./features/science/SciencePaperPage'));
const ScienceUnitPage = lazy(() => import('./features/science/ScienceUnitPage'));
/** 單元複習的子頁：一個單元的重點（/review/:subject/:unit）與題庫練習（…/practice）。 */
const LastPage = lazy(() => import('./features/review/LastPage'));
const ReviewUnitPage = lazy(() => import('./features/review/ReviewUnitPage'));
const ReviewPracticePage = lazy(() => import('./features/review/ReviewPracticePage'));

/** 國文專區的子頁：一類的清單、一筆內容、字詞卡、單元（features/library/SubPage.tsx 再依網址分開載入）。 */
const LibrarySubPage = lazy(() => import('./features/library/SubPage'));

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        {PAGES.map(({ path }) => {
          const Page = PAGE_COMPONENTS[path];
          return path === '/' ? (
            <Route key={path} index element={<Page />} />
          ) : (
            <Route key={path} path={path.slice(1)} element={<Page />} />
          );
        })}
        <Route path="chat/:id" element={<ChatPage />} />
        <Route path="tutor" element={<Moved to={REVIEW_PATH} />} />
        <Route path="tutor/start" element={<Moved to={START_PATH} />} />
        <Route path="tutor/review" element={<Moved to={TODAY_PATH} />} />
        <Route path="tutor/plan" element={<Moved to={PLAN_PATH} />} />
        <Route path="tutor/mixed" element={<Moved to={MIXED_PATH} />} />
        <Route path="tutor/:subject/:unit" element={<MovedUnit />} />
        <Route path="foundation/today" element={<Moved to={TODAY_PATH} />} />
        <Route path="foundation/check/:subject" element={<Foundation page={FoundationCheckPage} />} />
        <Route path="foundation/fix" element={<Foundation page={FoundationFixPage} />} />
        <Route path="foundation/:subject" element={<Foundation page={FoundationSubjectPage} />} />
        <Route path="foundation/:subject/:slug" element={<Foundation page={FoundationSkillPage} />} />
        <Route path="foundation/*" element={<Foundation page={NotFoundPage} />} />
        <Route path="exams/:examId" element={<ExamPaperPage />} />
        <Route path="mock/report/:attemptId" element={<MockReportPage />} />
        <Route path="mock/:paperId" element={<MockSessionPage />} />
        <Route path="mock/subject/:paperId" element={<SubjectMockPage />} />
        <Route path="mock/subject/report/:attemptId" element={<SubjectReportPage />} />
        <Route path="mock/subject/:paperId/print" element={<SubjectPrintPage />} />
        <Route path="account" element={<AccountPage />} />
        <Route path="account/welcome" element={<WelcomePage />} />
        <Route path="ai/apply" element={<AiApplyPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="terms" element={<TermsPage />} />
        <Route path="admin" element={<AdminPage />} />
        <Route path="writing/translation" element={<TranslationListPage />} />
        <Route path="writing/translation/ai" element={<BankTranslationListPage />} />
        <Route path="writing/translation/ai/:code" element={<BankTranslationAttemptPage />} />
        <Route path="writing/translation/:examId" element={<TranslationAttemptPage />} />
        <Route path="writing/essay" element={<EssayListPage />} />
        <Route path="writing/essay/ai" element={<BankEssayListPage />} />
        <Route path="writing/essay/ai/:code" element={<BankEssayAttemptPage />} />
        <Route path="writing/essay/custom" element={<CustomEssayAttemptPage />} />
        <Route path="writing/essay/exemplars" element={<ExemplarsHomePage />} />
        <Route path="writing/essay/exemplars/:id" element={<ExemplarSetPage />} />
        <Route path="writing/essay/:examId" element={<EssayAttemptPage />} />
        <Route path="writing/submissions/:id" element={<SubmissionResultPage />} />
        <Route path="practice/:section/:tier" element={<PracticeSessionPage />} />
        <Route path="assistant/mistakes" element={<AssistantMistakesPage />} />
        <Route path="assistant/ask" element={<AssistantAskPage />} />
        <Route path="assistant/new" element={<AssistantNewQuestionPage />} />
        <Route path="assistant/case/:id" element={<AssistantCasePage />} />
        <Route path="assistant/papers" element={<AssistantPapersPage />} />
        <Route path="assistant/report" element={<AssistantReportPage />} />
        <Route path="assistant/report/:version" element={<AssistantReportPage />} />
        <Route path="zh-writing/:id" element={<ZhWritingResultPage />} />
        <Route path="math/units" element={<MathUnitsPage />} />
        <Route path="math/:paperId" element={<MathPaperPage />} />
        <Route path="math/:paperId/results" element={<MathResultsPage />} />
        <Route path="social/units" element={<SocialUnitsPage />} />
        <Route path="chinese/:paperId" element={<ChinesePaperPage />} />
        <Route path="chinese/units/:unit" element={<ChineseUnitPage />} />
        <Route path="social/:paperId" element={<SocialPaperPage />} />
        <Route path="science/:paperId" element={<SciencePaperPage />} />
        <Route path="science/units/:subject/:unit" element={<ScienceUnitPage />} />
        <Route path="review/last" element={<LastPage />} />
        <Route path="review/plan" element={<StudyPlanPage />} />
        <Route path="review/start" element={<StudyStartPage />} />
        <Route path="review/mixed" element={<StudyMixedPage />} />
        <Route path="review/:subject/:unit" element={<ReviewUnitPage />} />
        <Route path="review/:subject/:unit/lesson" element={<LessonPage />} />
        <Route path="review/:subject/:unit/practice" element={<ReviewPracticePage />} />
        <Route path="zh/:kind" element={<LibrarySubPage />} />
        <Route path="zh/:kind/:id" element={<LibrarySubPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
