/**
 * 全站頁面清單（純資料，不含 JSX）。
 *
 * 為什麼集中在這裡：側邊欄、底部導覽、入口頁、路由表與 Playwright 煙霧測試都要「同一份」頁面清單。
 * 各自維護的話，新增模組時很容易漏掉某一處（例如路由加了但煙霧測試沒跑到）。
 * 這個檔案刻意不 import React 或圖示元件，讓在 Node 執行的 tests/smoke.spec.ts 也能直接匯入。
 */

import { foundationOpen } from './features/study/open';

/** App 名稱。不能含「大考中心」或「CEEC」（註冊商標，見 docs/research/04-data-sources-licensing.md §0 第 2 點）。 */
export const APP_NAME = '學測英文中心';

/** 圖示代號；對應的元件在 components/icons.tsx（這裡只放字串，理由見檔頭）。 */
export type IconKey =
  | 'home'
  | 'chat'
  | 'words'
  | 'practice'
  | 'vocabulary'
  | 'cloze'
  | 'word-bank'
  | 'structure'
  | 'reading'
  | 'mixed'
  | 'translation'
  | 'composition'
  | 'writing'
  | 'exams'
  | 'mock'
  | 'assistant'
  | 'zh-writing'
  | 'math'
  | 'chinese'
  | 'social'
  | 'science'
  | 'review'
  | 'today'
  | 'foundation'
  | 'zh-library'
  | 'settings'
  | 'about';

export interface PageMeta {
  /** 路由路徑。題型頁的 slug 與 @gsat/shared 的 SectionType 對應（word_bank → word-bank）。 */
  path: string;
  /** 頁面標題：同時是 <h1> 與 <title> 的主要文字。 */
  title: string;
  /** 導覽列上的短名稱（手機底部導覽空間小）。 */
  navLabel: string;
  /** 一句話說明，頁首用。 */
  summary: string;
  icon: IconKey;
  /** 'dev'：開發中，頁面只有外殼與說明；完成的模組改成 'ready'。 */
  status: 'dev' | 'ready';
  /**
   * 由功能開關決定要不要出現在導覽與入口頁（docs/design/learning-assistant.md §5.1）：開關關著時側邊欄、選單、
   * 入口頁都過濾掉這一項（畫面和沒有這一頁時完全相同），路由照樣存在（頁面自己顯示「暫停使用中」；學習助手的首頁、
   * 案例與報告對已登入的人是唯讀模式，從「我的帳號」也連得到）。
   */
  feature?: PageFeature;
  /**
   * 學習助手開放英文以外的科目時改用的說明（docs/design/assistant-subjects.md §8.2：國文開放時寫「英文、國文都能問」）；
   * 用 pageSummary(page, flags) 取，沒有開放其他科目時照原本的 summary。
   */
  subjectsSummary?: string;
}

/** 由功能開關控制的頁面：學習助手、國寫範文（學習助手國文的國寫範文開放時）。 */
export type PageFeature = 'assistant' | 'zhExemplar';

/**
 * 前端目前打開的功能開關（學習助手：features.assistant 或管理員預覽，見 features/assistant/lib/useAssistantEnabled.ts）。
 * zhExemplar：國寫範文對這位使用者開放（國文那一筆有 exemplar: true；沒給＝關）。
 * assistantSubjects：學習助手對這位使用者開放了英文以外的科目（只換說明文字，不影響要不要列出）。
 */
export type PageFeatureFlags = Readonly<{ assistant: boolean; zhExemplar?: boolean; assistantSubjects?: boolean }>;

export const PAGES = [
  {
    path: '/',
    title: APP_NAME,
    navLabel: '首頁',
    summary: '學測英文備考：單字、各題型練習、歷屆試題與模擬考。',
    icon: 'home',
    status: 'ready',
  },
  {
    // 學習聊天（docs/design/chat.md）：第一層不用 AI，所以不看開關、一律出現；說明寫 AI（§9 第 9 點：正式開放）。首頁最上面就是它的輸入框。
    // 子頁 /chat/:id 的路由在 App.tsx。
    path: '/chat',
    title: '學習聊天',
    navLabel: '學習聊天',
    summary: '直接打字查單字、找想練的題目，也可以問 AI 學測五科與讀書方法的問題。',
    icon: 'chat',
    status: 'ready',
  },
  {
    path: '/words',
    title: '單字',
    navLabel: '單字',
    summary: '大考中心參考詞彙表 Level 1–6 共 6,012 字：查詢單字卡、每日間隔重複複習、四種測驗與錯題本。',
    icon: 'words',
    status: 'ready',
  },
  {
    path: '/practice',
    title: '題庫練習',
    navLabel: '題庫練習',
    summary: 'AI 出題、通過自動驗證的題組，涵蓋六種題型（含圖表閱讀與摘要填空），分穩定基礎、進階練習、超越頂標三種難度；作答可看提示，交卷後每題都有解析。',
    icon: 'practice',
    status: 'ready',
  },
  {
    // 到期的單元題與基礎能力，做到選的分鐘數就停（docs/design/one-study.md §3.1）。寫在 /review 前面：側邊欄照這份清單的順序找目前頁。
    path: '/review/today',
    title: '今天的複習',
    navLabel: '今天的複習',
    summary: '以前寫錯的題與該確認的單元，選幾分鐘就做幾分鐘。',
    icon: 'today',
    status: 'ready',
  },
  {
    // 單元複習（docs/design/unit-review.md）：各科單元的重點與練習。子頁 /review/:subject/:unit 與 …/practice 的路由在 App.tsx。
    path: '/review',
    title: '單元複習',
    navLabel: '單元複習',
    summary: '國文、英文、數學、社會、自然與分科測驗，每個單元都有重點、例題和自測。先看 10 分鐘版，有時間再看完整版。',
    icon: 'review',
    status: 'ready',
  },
  {
    // 基礎能力（docs/design/one-study.md §4.1、§6.9）：還沒開放時是一頁短說明，/foundation 底下的網址都一樣。
    path: '/foundation',
    title: '基礎能力',
    navLabel: '基礎能力',
    summary: '單元之前的基本功：短短一課加幾題練習，從卡住的地方補起。',
    icon: 'foundation',
    status: 'ready',
  },
  {
    // 國文專區（docs/design/chinese-library.md）：課文、課外閱讀、詩詞、字詞卡、國寫。子頁 /zh/:kind、/zh/:kind/:id 的路由在 App.tsx。
    path: '/zh',
    title: '國文專區',
    navLabel: '國文專區',
    summary: '讀推薦選文與課外文章，用卡片記成語和字詞，練國寫。每一類都能搜尋，進度存在這台裝置。',
    icon: 'zh-library',
    status: 'ready',
  },
  {
    path: '/vocabulary',
    title: '詞彙題',
    navLabel: '詞彙題',
    summary: '單句一空格、四選一，練詞義、構詞與搭配詞。',
    icon: 'vocabulary',
    status: 'ready',
  },
  {
    path: '/cloze',
    title: '綜合測驗',
    navLabel: '綜合測驗',
    summary: '短文挖空、每空四選一，考上下文、轉折詞與文法。',
    icon: 'cloze',
    status: 'ready',
  },
  {
    path: '/word-bank',
    title: '文意選填',
    navLabel: '文意選填',
    summary: '一篇短文十個空格，從 A–J 十個選項中選出最適合的字詞。',
    icon: 'word-bank',
    status: 'ready',
  },
  {
    path: '/structure',
    title: '篇章結構',
    navLabel: '篇章結構',
    summary: '把句子放回文章的空格，練段落組織與上下文線索。',
    icon: 'structure',
    status: 'ready',
  },
  {
    path: '/reading',
    title: '閱讀測驗',
    navLabel: '閱讀測驗',
    summary: '長文、圖表、表格與多文本閱讀，每篇四題單選；題材多與聯合國永續發展目標（SDGs）相關。',
    icon: 'reading',
    status: 'ready',
  },
  {
    path: '/mixed',
    title: '混合題',
    navLabel: '混合題',
    summary: '兩篇或多則短文搭配填充、多選與簡答，練擷取重點與精準表達；交卷後自動計分。',
    icon: 'mixed',
    status: 'ready',
  },
  {
    path: '/translation',
    title: '中譯英',
    navLabel: '中譯英',
    summary: '歷屆學測、指考與本站仿真的翻譯題線上作答：用檢核清單或本站參考譯文自我檢核，或由 AI 依大考評分原則逐句批改、標出錯誤並附修正版。',
    icon: 'translation',
    status: 'ready',
  },
  {
    path: '/composition',
    title: '英文作文',
    navLabel: '英文作文',
    summary: '歷屆的看圖、信函與主題寫作，加上附範文的本站仿真題；可拍照上傳手寫作文，由 AI 辨識並批改，也可以貼上自己的題目練習。',
    icon: 'composition',
    status: 'ready',
  },
  {
    // 線上作答＋AI 批改的入口（docs/design/ai-auth-mvp.md）。子頁 /writing/translation、/writing/essay、
    // /writing/submissions/:id 不在這份清單裡（不出現在導覽列），路由在 App.tsx。
    // 說明刻意不含其他頁的標題字串（「中譯英」「英文作文」；modules.test.ts）。
    path: '/writing',
    title: '寫作練習',
    navLabel: '寫作',
    summary: '翻譯與作文的線上作答，含歷屆題與本站仿真題；登入並通過申請後，可由 AI 依大考評分原則批改。',
    icon: 'writing',
    status: 'ready',
  },
  {
    // 國寫範文的獨立頁（docs/design/assistant-subjects.md「國寫範文」的「獨立頁」）：國文的國寫範文開放時才出現在導覽與入口頁
    // （feature）。結果頁 /zh-writing/:id 不在這份清單裡，路由在 App.tsx。資料存在學習助手（國文的國寫案例）。
    // 說明不能含其他學習模組的標題（modules.test.ts；例如「學習助手」「寫作練習」「單字」）。
    path: '/zh-writing',
    title: '國寫範文',
    navLabel: '國寫範文',
    summary: '選一題 111–115 學測國寫，或貼上自己的國寫題目，看一篇 AI 寫的完整示範：逐段標出段落作用與方法卡，不打分數。',
    icon: 'zh-writing',
    status: 'ready',
    feature: 'zhExemplar',
  },
  {
    path: '/exams',
    title: '歷屆試題',
    navLabel: '歷屆試題',
    summary: '學測 83–115 學年度、指考 91–110 學年度英文考科，整份作答、計時交卷，對照全國答對率。',
    icon: 'exams',
    status: 'ready',
  },
  {
    path: '/mock',
    title: '模擬考',
    navLabel: '模擬考',
    summary: '111–115 學測與 115 參考試卷整份模考（100 分鐘倒數、級分換算與五標對照，非官方），也能從本站題庫依難度自組新卷，或下載考試格式 PDF。國文、數學、社會、自然與分科測驗另有本站自製的模擬卷。',
    icon: 'mock',
    status: 'ready',
  },
  {
    // 學習助手（docs/design/learning-assistant.md §5.1）：開關關著時導覽不出現（feature）。子頁 /assistant/ask、
    // /assistant/case/:id 等不在這份清單裡，路由在 App.tsx。說明不能含其他學習模組的標題（modules.test.ts）。
    path: '/assistant',
    title: '學習助手',
    navLabel: '學習助手',
    // 加強卷（docs/design/weak-paper.md §9.3）開放時加最後一句；不能含其他學習模組的標題（例如「模擬考」）。
    summary: '拍照或從錯題送出一題，AI 說明你錯在哪、正確解法與相關觀念，可以追問，並整理成個人學習報告與讀書計畫；也能依弱點組一份加強卷。',
    subjectsSummary: '講義、段考的英文、國文題目都能問：拍照、貼上或從錯題送出一題，AI 說明你錯在哪、正確解法與相關觀念，可以追問；也能依弱點組一份加強卷。',
    icon: 'assistant',
    status: 'ready',
    feature: 'assistant',
  },
  {
    // 數學（docs/design/math.md P2）：學測（數A／數B、舊課綱）與分科測驗（數學甲／數學乙）的歷屆卷子；切到分科測驗時頁首換成分科測驗數學。
    // 子頁 /math/units（依主題挑歷屆題）、/math/:paperId（作答）與 /math/:paperId/results（成績與詳解）
    // 不在這份清單裡，路由在 App.tsx。說明不能含其他學習模組的標題（modules.test.ts；例如「歷屆試題」「混合題」「模擬考」）。
    path: '/math',
    title: '學測數學',
    navLabel: '數學',
    summary: '學測數學A、數學B 與舊課綱 100–115 學年度，加上分科測驗數學甲、數學乙：整份作答或依主題挑歷屆題，選擇題與選填題依官方計分方式自動批改，附全國答對率，每題都有本站詳解。',
    icon: 'math',
    status: 'ready',
  },
  {
    // 國綜歷屆試題：子頁 /chinese/:paperId、/chinese/units/:unit 的路由在 App.tsx。國寫範文是另一頁（/zh-writing，功能開關控制）。
    path: '/chinese',
    title: '國文歷屆試題',
    navLabel: '國文',
    summary: '學測國綜 111–115 學年度：整份作答或依主題挑歷屆題，選文就在題目旁邊，多選有部分給分，每題都有本站詳解與文言語譯。',
    icon: 'chinese',
    status: 'ready',
  },
  {
    // 社會歷屆試題：子頁 /social/units（依主題挑歷屆題）、/social/:paperId 的路由在 App.tsx。
    // navLabel 不寫「歷屆試題」：和英文的那一項分得開。
    path: '/social',
    title: '社會歷屆試題',
    navLabel: '社會',
    summary: '社會考科 111–115 學年度學測：逐題練習或整份作答，可依主題、分科與難度挑題；單選自動批改，附本站詳解，非選擇題附示範答案與自我檢查。',
    icon: 'social',
    status: 'ready',
  },
  {
    // 自然歷屆試題：子頁 /science/:paperId、/science/units/:subject/:unit 的路由在 App.tsx。
    // 分科測驗物理、化學、生物也在這一頁（?subject=physics，features/science/subjects.ts）。
    path: '/science',
    title: '自然歷屆試題',
    navLabel: '自然',
    summary: '學測自然，以及分科物理、化學、生物，111–115 學年度，另有 101–110 學年度的指考物理、化學、生物：整份作答或依主題挑歷屆題，選擇題自動批改（多選有部分給分），每題都有本站詳解。',
    icon: 'science',
    status: 'ready',
  },
  {
    path: '/settings',
    title: '設定',
    navLabel: '設定',
    summary: '外觀主題、學習偏好與帳號。',
    icon: 'settings',
    status: 'ready',
  },
  {
    path: '/about',
    title: '關於',
    navLabel: '關於',
    summary: '本站簡介、資料來源與授權致謝。',
    icon: 'about',
    status: 'ready',
  },
] as const satisfies readonly PageMeta[];

export type PagePath = (typeof PAGES)[number]['path'];

/**
 * 還沒完成、要掛「開發中」標記的頁面。參數刻意用寬的 PageMeta 型別：PAGES 是 as const，
 * 全部頁面都是 'ready' 時直接寫 page.status === 'dev' 會被 tsc 判定為永遠不成立（TS2367）。
 */
export function isDevPage(page: Pick<PageMeta, 'status'>): boolean {
  return page.status === 'dev';
}

/** 這一頁在目前的功能開關下要不要出現在導覽與入口頁（沒有 feature 的頁面一律出現；沒給的開關＝關）。 */
export function isPageEnabled(page: Pick<PageMeta, 'path' | 'feature'>, flags: PageFeatureFlags): boolean {
  return page.feature === undefined || flags[page.feature] === true;
}

/** 頁面的一句話說明：學習助手開放英文以外的科目時用 subjectsSummary（其他頁面一律是 summary）。 */
export function pageSummary(page: Pick<PageMeta, 'summary' | 'subjectsSummary'>, flags: PageFeatureFlags): string {
  return flags.assistantSubjects === true && page.subjectsSummary !== undefined ? page.subjectsSummary : page.summary;
}

/** 依路徑取頁面資料。路徑寫錯時 tsc 會報錯（PagePath 是字面值聯集）。 */
export function getPage(path: PagePath): PageMeta {
  const page = PAGES.find((p) => p.path === path);
  if (!page) throw new Error(`未知的頁面路徑：${path}`);
  return page;
}

/** 瀏覽器分頁標題：「頁面｜App 名稱」；首頁只顯示 App 名稱與一句定位。 */
export function documentTitle(page: Pick<PageMeta, 'path' | 'title'>): string {
  return page.path === '/' ? `${APP_NAME}｜學測英文備考` : `${page.title}｜${APP_NAME}`;
}

// ───────────────────────── 導覽的結構（docs/design/highlighter-redesign.md §3） ─────────────────────────
// 每一頁都要到得了：modules.test.ts 逐一驗證 PAGES 都在側邊欄（含選單）與手機導覽（底部、入口頁、分頁、選單）裡。

export interface NavLinkItem {
  path: PagePath;
  label: string;
}

export interface SidebarEntry {
  id: 'home' | 'chat' | 'words' | 'practice' | 'writing' | 'foundation' | 'exams';
  label: string;
  icon: IconKey;
  /** 收合成圖示時，點圖示去的頁；沒有子項的就是這一頁。 */
  path: PagePath;
  /** group：按一下展開子項；link：本身就是連結，子項（功能開關打開時）直接列在下面。 */
  kind: 'link' | 'group';
  children: readonly NavLinkItem[];
}

/** 歷屆試題六頁共用的分頁，也是桌機側邊欄「歷屆試題」底下的順序（components/ui/ExamTabs.tsx）。 */
export const EXAM_TABS: readonly NavLinkItem[] = [
  { path: '/exams', label: '英文' },
  { path: '/math', label: '數學' },
  { path: '/chinese', label: '國文' },
  { path: '/social', label: '社會' },
  { path: '/science', label: '自然' },
  { path: '/mock', label: '模擬考' },
];

/** 桌機側邊欄的 7 項，順序就是畫面上的順序。 */
export const SIDEBAR_NAV: readonly SidebarEntry[] = [
  { id: 'home', label: '首頁', icon: 'home', path: '/', kind: 'link', children: [] },
  { id: 'chat', label: '學習聊天', icon: 'chat', path: '/chat', kind: 'link', children: [{ path: '/assistant', label: '學習助手' }] },
  { id: 'words', label: '單字', icon: 'words', path: '/words', kind: 'link', children: [] },
  {
    id: 'practice',
    label: '題型練習',
    icon: 'practice',
    path: '/practice',
    kind: 'group',
    children: [
      { path: '/zh', label: '國文專區' },
      { path: '/practice', label: '題庫練習' },
      { path: '/vocabulary', label: '詞彙題' },
      { path: '/cloze', label: '綜合測驗' },
      { path: '/word-bank', label: '文意選填' },
      { path: '/structure', label: '篇章結構' },
      { path: '/reading', label: '閱讀測驗' },
      { path: '/mixed', label: '混合題' },
    ],
  },
  {
    id: 'writing',
    label: '寫作',
    icon: 'writing',
    path: '/writing',
    kind: 'group',
    children: [
      { path: '/writing', label: '寫作練習' },
      { path: '/translation', label: '中譯英' },
      { path: '/composition', label: '英文作文' },
      { path: '/zh-writing', label: '國寫範文' },
    ],
  },
  {
    id: 'foundation',
    label: '基礎能力',
    icon: 'foundation',
    path: '/foundation',
    kind: 'link',
    children: [
      { path: '/review/today', label: '今天的複習' },
      { path: '/review', label: '單元複習' },
      // 還沒開放或沒有發布的短課時由 enabledItems 拿掉。
      { path: '/foundation', label: '基礎短課' },
    ],
  },
  {
    id: 'exams',
    label: '歷屆試題',
    icon: 'exams',
    path: '/exams',
    kind: 'group',
    // 和頁首的分頁同一份、同一個順序。
    children: EXAM_TABS,
  },
];

/** 某一頁屬於側邊欄的哪一項（設定、關於不在清單裡，回傳 null）。 */
export function sidebarEntryOf(path: string | null): SidebarEntry | null {
  if (path === null) return null;
  return SIDEBAR_NAV.find((e) => e.path === path || e.children.some((c) => c.path === path)) ?? null;
}

/** 帳號選單裡的頁：設定、關於（桌機與手機都有）；學習助手只在手機的選單（桌機在側邊欄）。 */
export const MENU_PAGES: readonly PagePath[] = ['/settings', '/about'];
export const PHONE_MENU_PAGES: readonly PagePath[] = ['/assistant', ...MENU_PAGES];

/** 手機底部導覽的 5 項。owns：目前頁屬於側邊欄的哪幾項時，這一項要亮。 */
export const PHONE_TABS: readonly (NavLinkItem & { icon: IconKey; owns: readonly SidebarEntry['id'][] })[] = [
  { path: '/', label: '首頁', icon: 'home', owns: ['home'] },
  { path: '/chat', label: '聊天', icon: 'chat', owns: ['chat'] },
  { path: '/words', label: '單字', icon: 'words', owns: ['words'] },
  { path: '/practice', label: '題型練習', icon: 'practice', owns: ['practice', 'writing', 'foundation'] },
  { path: '/exams', label: '歷屆試題', icon: 'exams', owns: ['exams'] },
];

/**
 * 題型練習的入口頁（/practice）要列出的頁：單元與基礎、六種題型、寫作。手機到這些頁只有這一條路，
 * 入口頁照這份清單 render（practiceHubGroups），不要另外寫一份。
 */
export const PRACTICE_HUB: readonly { id: 'review' | 'types' | 'writing'; label: string; items: readonly NavLinkItem[] }[] = [
  { id: 'review', label: '單元與基礎', items: [...(SIDEBAR_NAV.find((e) => e.id === 'foundation')?.children ?? []), { path: '/zh', label: '國文專區' }] },
  { id: 'types', label: '題型', items: (SIDEBAR_NAV.find((e) => e.id === 'practice')?.children ?? []).filter((c) => c.path !== '/practice' && c.path !== '/zh') },
  {
    id: 'writing',
    label: '寫作',
    items: [
      { path: '/translation', label: '中譯英' },
      { path: '/composition', label: '英文作文' },
      { path: '/writing', label: '寫作紀錄與批改' },
      { path: '/zh-writing', label: '國寫範文' },
    ],
  },
];

/** 過濾掉功能開關關著的頁，與還沒開放的基礎短課（那一頁還在，只是不放入口）。 */
export function enabledItems<T extends { path: PagePath }>(items: readonly T[], flags: PageFeatureFlags): T[] {
  return items.filter((item) => isPageEnabled(getPage(item.path), flags) && (item.path !== '/foundation' || foundationOpen()));
}

/** 入口頁要 render 的分組（已過濾功能開關）。 */
export function practiceHubGroups(flags: PageFeatureFlags) {
  return PRACTICE_HUB.map((g) => ({ ...g, items: enabledItems(g.items, flags) })).filter((g) => g.items.length > 0);
}
