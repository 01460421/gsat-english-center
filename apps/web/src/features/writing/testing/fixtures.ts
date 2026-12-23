/**
 * 寫作頁測試用的假資料與假 fetch。後端還沒完成，所有 API 回應都照 @gsat/shared 的契約手寫。
 */
import { customPromptTitle, normalizeCustomPromptText } from '@gsat/shared';
import type {
  AiQuotaResponse,
  CustomEssayPrompt,
  EssayGradingResult,
  FeaturesResponse,
  MeResponse,
  MeResponseSignedIn,
  SubmissionDetail,
  TranslationGradingResult,
} from '@gsat/shared';
import type { EssayIndex, EssayPrompt, TranslationIndex, TranslationSet } from '../data';
import type { BankAnswersFile, BankPromptFile, BankTierList, WritingBankIndex } from '../bank/data';
// 本站仿真題：直接用建置的範例輸出（scripts/lib/writing-bank.test.ts 確認它和建置產生的一致，
// data-contract.test.ts 確認它符合 bank/data.ts 的型別），所以這裡的轉型是安全的。
import bankIndexJson from '../../../../tests/fixtures/bank-writing-public/writing/bank/index.json';
import bankTrBasicJson from '../../../../tests/fixtures/bank-writing-public/writing/bank/list/translation-basic.json';
import bankTrAdvancedJson from '../../../../tests/fixtures/bank-writing-public/writing/bank/list/translation-advanced.json';
import bankTrTopJson from '../../../../tests/fixtures/bank-writing-public/writing/bank/list/translation-top.json';
import bankCpBasicJson from '../../../../tests/fixtures/bank-writing-public/writing/bank/list/composition-basic.json';
import bankCpAdvancedJson from '../../../../tests/fixtures/bank-writing-public/writing/bank/list/composition-advanced.json';
import bankCpTopJson from '../../../../tests/fixtures/bank-writing-public/writing/bank/list/composition-top.json';
import bankTrPromptJson from '../../../../tests/fixtures/bank-writing-public/writing/bank/prompts/ai.tr.0b1c2d@1.json';
import bankCpPromptJson from '../../../../tests/fixtures/bank-writing-public/writing/bank/prompts/ai.cp.0e1f2a@1.json';
import bankTrAnswersJson from '../../../../tests/fixtures/bank-writing-public/writing/bank/answers/ai.tr.0b1c2d@1.json';
import bankCpAnswersJson from '../../../../tests/fixtures/bank-writing-public/writing/bank/answers/ai.cp.0e1f2a@1.json';

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const apiError = (status: number, code: string) => jsonResponse({ error: { code, message: code } }, status);

export const FEATURES_ON: FeaturesResponse = { auth: true, ai: true, ocr: true, aiPaused: false, customEssay: true };
export const FEATURES_OFF: FeaturesResponse = { auth: false, ai: false, ocr: false, aiPaused: false };

export function meWith(aiStatus: 'none' | 'pending' | 'approved' = 'approved'): MeResponseSignedIn {
  return {
    user: {
      id: 'u-1',
      display_name: '小明',
      role: 'student',
      status: 'active',
      age_band: 'under18',
      ai_status: aiStatus,
      ai_tier: 'standard',
      created_at: 1_790_000_000,
    },
    pending_consents: [],
    onboarded: true,
    consent_versions: { privacy: '2026-10-01', terms: '2026-10-01', ai: '2026-10-01' },
    login_at: 1_790_000_000,
  };
}

export const QUOTA: AiQuotaResponse = {
  ai_status: 'approved',
  tier: 'standard',
  points: { day_used: 10, day_limit: 30, month_used: 40, month_limit: 300 },
  essays: { day_used: 1, day_limit: 3 },
  concurrent: { active: 0, limit: 2 },
  site: { paused: false, budget_available: true },
  approval: { cap: 49, approved: 10, full: false },
  resets_at: { day: '2026-10-08T16:00:00Z', month: '2026-10-31T16:00:00Z' },
  task_points: { translation_grade: 3, essay_grade: 7, essay_ocr: 2, assist_ocr: 2, assist_analyze: 6, assist_followup: 3, assist_report: 10, essay_exemplars: 8, assist_zh_exemplar: 10, assist_chat: 2 },
};

const REF = {
  exam: 'gsat' as const,
  session: 'regular' as const,
  target: null,
  paper_url: 'https://www.ceec.edu.tw/paper.pdf',
  scoring_url: 'https://www.ceec.edu.tw/scoring.pdf',
  section_id: 's7',
  points_total: 8,
  passage: null,
  topic: null,
};

export const SET_115: TranslationSet = {
  ...REF,
  exam_id: 'gsat-115',
  year: 115,
  title: '115學年度學科能力測驗英文考科',
  group_id: 's7g1',
  section_title: '一、中譯英（占8分）',
  instructions: '說明：依題號將以下中文句子譯成正確、通順、達意的英文。',
  items: [
    { no: 1, label: '中譯英1', stem: '現在越來越多高中英文老師已經增加在課堂上使用英文的百分比。', points: 4, patterns: ['現在完成式'] },
    { no: 2, label: '中譯英2', stem: '他們將學生依英語能力分成不同組別，進行多樣的聽、說活動。', points: 4, patterns: [] },
  ],
};

export const SET_AST_110: TranslationSet = {
  ...REF,
  exam: 'ast',
  exam_id: 'ast-110',
  year: 110,
  title: '110學年度指定科目考試英文考科',
  group_id: 's6g1',
  section_title: '一、中譯英',
  instructions: '說明：…',
  items: [
    { no: 1, label: '中譯英1', stem: '指考第一句。', points: 4, patterns: [] },
    { no: 2, label: '中譯英2', stem: '指考第二句。', points: 4, patterns: [] },
  ],
};

export const SET_84: TranslationSet = {
  ...REF,
  exam_id: 'gsat-84',
  year: 84,
  title: '84學年度學科能力測驗英文考科',
  group_id: 's5g1',
  section_title: '一、中譯英',
  instructions: '說明：試將以下五個中文句子譯成英文。',
  points_total: 20,
  items: [1, 2, 3, 4, 5].map((n) => ({ no: n, label: `中譯英${n}`, stem: `第${n}句中文。`, points: 4, patterns: [] })),
};

export const TRANSLATION_INDEX: TranslationIndex = { version: 'test', count: 3, sets: [SET_115, SET_84, SET_AST_110] };

export const PROMPT_115: EssayPrompt = {
  ...REF,
  exam_id: 'gsat-115',
  year: 115,
  title: '115學年度學科能力測驗英文考科',
  section_id: 's8',
  group_id: 's8g1',
  section_title: '二、英文作文（占20分）',
  instructions: '說明︰依提示寫一篇英文作文，文長至少120個單詞（words）。',
  points_total: 20,
  label: '英文作文',
  stem: '提示︰近年來養寵物的風氣在臺灣日漸普遍。請寫一篇英文作文，文分兩段。',
  figures: [{ kind: 'photo', label: null, caption: '圖片1：公園步道', description: '公園步道上幾組人帶著狗散步。', rows: null }],
  essay_type: 'picture',
  paragraphs: 2,
  word_count: { min: 120, max: null, approx: null },
  answer_sheet_url: 'https://www.ceec.edu.tw/sheet.pdf',
};

export const ESSAY_INDEX: EssayIndex = { version: 'test', count: 1, prompts: [PROMPT_115] };

const BASE: Omit<SubmissionDetail, 'id' | 'kind' | 'group_id' | 'status' | 'body'> = {
  input_mode: 'typed',
  final_score: null,
  final_band: null,
  created_at: 1_791_400_000,
  updated_at: 1_791_400_100,
  graded_at: null,
  self_assess: null,
  word_count: null,
  paragraphs: null,
  op_id: 'op-1',
  ocr: null,
  photos: [],
  grading: null,
  failure: null,
};

export const T1 = 'More and more high school English teacher have increase the percentage of using English in class.';
export const T2 = 'they divide students into different groups.';

export const TRANSLATION_GRADING: TranslationGradingResult = {
  kind: 'translation',
  final_score: 5.75,
  max_score: 8,
  sentence_scores: [3, 2.75],
  third_rater_used: true,
  raters: [
    { role: 'second', score: 6, sentences: [{ sentence_index: 0, score: 3, part_scores: null, mechanics_deduction: 0 }, { sentence_index: 1, score: 3, part_scores: null, mechanics_deduction: 0 }] },
    { role: 'primary', score: 5.5, sentences: [{ sentence_index: 0, score: 3, part_scores: [1, 0.5, 0.5, 1], mechanics_deduction: 0 }, { sentence_index: 1, score: 2.5, part_scores: [1, 1, 0.5, 0.5], mechanics_deduction: 0.5 }] },
    { role: 'third', score: 2, sentences: [] },
  ],
  errors: [
    { sentence_index: 0, start: 34, end: 41, excerpt: 'teacher', part: 1, category: 'grammar', explanation_zh: 'more and more 後面接複數名詞。', suggestion: 'teachers', repeat_of: null, deducted: 0.5 },
    { sentence_index: 0, start: 47, end: 55, excerpt: 'increase', part: 2, category: 'grammar', explanation_zh: '完成式要用過去分詞。', suggestion: 'increased', repeat_of: null, deducted: 0.5 },
    // 位移故意錯開：前端要能依 excerpt 找回正確位置。
    { sentence_index: 1, start: 3, end: 7, excerpt: 'they', part: null, category: 'capitalization', explanation_zh: '句首要大寫。', suggestion: 'They', repeat_of: null, deducted: 0.5 },
    { sentence_index: 1, start: 0, end: 4, excerpt: 'they', part: null, category: 'capitalization', explanation_zh: '重複的錯誤。', suggestion: 'They', repeat_of: 2, deducted: 0 },
  ],
  corrected: ['More and more high school English teachers have increased the percentage of English used in class.', 'They divide students into different groups.'],
  explanation_zh: ['注意單複數與完成式。', '句首要大寫。'],
};

export function translationSubmission(patch: Partial<SubmissionDetail> = {}): SubmissionDetail {
  return {
    ...BASE,
    id: 'sub-t',
    kind: 'translation',
    group_id: 'gsat-115.s7g1@1',
    status: 'graded',
    final_score: 5.75,
    body: { items: [{ item_id: 'gsat-115.s7g1@1#中譯英1', text: T1 }, { item_id: 'gsat-115.s7g1@1#中譯英2', text: T2 }] },
    grading: TRANSLATION_GRADING,
    ...patch,
  };
}

export const ESSAY_TEXT =
  'In recent years, more and more people treat pets like children. In the pictures, we can see a man carry his dog.\n\nI think there are two reason for this.';

export const ESSAY_GRADING: EssayGradingResult = {
  kind: 'essay',
  final_score: 12.5,
  max_score: 20,
  band: 'fair',
  third_rater_used: false,
  off_topic: false,
  criteria: {
    content: { score: 3.5, explanation_zh: '內容切題但細節不足。' },
    organization: { score: 3.5, explanation_zh: '分兩段、有轉折。' },
    grammar: { score: 3, explanation_zh: '感官動詞後的動詞形式錯誤。' },
    vocabulary: { score: 2.5, explanation_zh: '用字重複。' },
  },
  raters: [
    { role: 'primary', scores: { content: 4, organization: 4, grammar: 3, vocabulary: 3 }, off_topic: false, total: 13, comment_zh: '第一位的評語。' },
    { role: 'second', scores: { content: 3, organization: 3, grammar: 3, vocabulary: 2 }, off_topic: false, total: 12, comment_zh: '第二位的評語。' },
  ],
  deductions: [{ code: 'too_short', points: 1 }],
  word_count: 30,
  paragraphs: 2,
  top_improvements: ['加一個具體經驗。', '注意感官動詞。', '寫到 120 個單詞。'],
  paragraph_advice: [{ paragraph_index: 1, advice_zh: '第二段要說明影響。' }],
  errors: [
    { paragraph_index: 0, start: 98, end: 103, excerpt: 'carry', category: 'grammar', explanation_zh: 'see + 受詞 + V-ing。', suggestion: 'carrying' },
    { paragraph_index: 1, start: 136, end: 142, excerpt: 'reason', category: 'spelling', explanation_zh: 'two 後面接複數。', suggestion: 'reasons' },
  ],
  rewrite: 'In recent years, more and more people have started treating their pets like children.',
  safety_flag: null,
};

export function essaySubmission(patch: Partial<SubmissionDetail> = {}): SubmissionDetail {
  return {
    ...BASE,
    id: 'sub-e',
    kind: 'essay',
    group_id: 'gsat-115.s8g1@1',
    status: 'graded',
    final_score: 12.5,
    final_band: 'fair',
    body: { text: ESSAY_TEXT, plan: null },
    self_assess: { kind: 'essay', scores: { content: 4, organization: 4, grammar: 4, vocabulary: 4 } },
    grading: ESSAY_GRADING,
    ...patch,
  };
}

// ───────────────────────── 自訂作文題目（docs/design/custom-essay.md） ─────────────────────────

/** 伺服器存下的自訂題目（正規化後）。 */
export const CUSTOM_PROMPT: CustomEssayPrompt = {
  // 伺服器存的是正規化後的文字（NFKC：全形冒號、逗號變成半形）。
  text: normalizeCustomPromptText('提示：你的學校即將舉辦「無手機日」。請寫一篇英文作文，第一段說明你對這個活動的看法，第二段描述你那天會怎麼安排時間。').text,
  figure_text: null,
  paragraphs: 2,
  min_words: 120,
  max_words: null,
  updated_at: 1_791_400_000,
};

/** 自訂題目的作文（打字作答，130 個單詞以上、兩段）。 */
export const CUSTOM_ESSAY_TEXT = [
  'No-Phone Day is a good idea for our school. Many students check their phones during every break, and some of them even use their phones in class. ' +
    'If we put our phones away for one day, we can talk to our friends face to face and pay more attention to our teachers. I believe this activity will help us notice how much time we usually waste on social media.',
  'On that day, I will arrive at school early and read a novel in the library. During lunch, I will play basketball with my classmates instead of watching videos. ' +
    'After school, I will write a short diary about how I felt without my phone. I think it will be a challenging but meaningful experience.',
].join('\n\n');

/** 自訂題目的提交（預設已批改）；custom_prompt 可以用 patch 換掉或拿掉（舊版 Worker）。 */
export function customEssaySubmission(patch: Partial<SubmissionDetail> = {}): SubmissionDetail {
  return {
    ...BASE,
    id: 'sub-c',
    kind: 'essay',
    group_id: 'custom:essay@1',
    status: 'graded',
    final_score: 12.5,
    final_band: 'fair',
    custom_title: customPromptTitle(CUSTOM_PROMPT.text),
    body: { text: CUSTOM_ESSAY_TEXT, plan: null },
    grading: { ...ESSAY_GRADING, errors: [], rewrite: null },
    custom_prompt: CUSTOM_PROMPT,
    ...patch,
  };
}

// ───────────────────────── 本站仿真題（tests/fixtures/bank-writing-public） ─────────────────────────

export const BANK_INDEX = bankIndexJson as unknown as WritingBankIndex;
export const BANK_TR_UID = 'ai.tr.0b1c2d';
export const BANK_CP_UID = 'ai.cp.0e1f2a';
export const BANK_TR_GROUP = 'ai.tr.0b1c2d@1';
export const BANK_CP_GROUP = 'ai.cp.0e1f2a@1';
export const BANK_TR_PROMPT = bankTrPromptJson as unknown as BankPromptFile & { section_type: 'translation' };
export const BANK_CP_PROMPT = bankCpPromptJson as unknown as BankPromptFile & { section_type: 'composition' };
export const BANK_TR_ANSWERS = bankTrAnswersJson as unknown as BankAnswersFile & { section_type: 'translation' };
export const BANK_CP_ANSWERS = bankCpAnswersJson as unknown as BankAnswersFile & { section_type: 'composition' };
const BANK_LISTS: Record<string, BankTierList> = {
  'translation-basic': bankTrBasicJson as unknown as BankTierList,
  'translation-advanced': bankTrAdvancedJson as unknown as BankTierList,
  'translation-top': bankTrTopJson as unknown as BankTierList,
  'composition-basic': bankCpBasicJson as unknown as BankTierList,
  'composition-advanced': bankCpAdvancedJson as unknown as BankTierList,
  'composition-top': bankCpTopJson as unknown as BankTierList,
};

/** 本站仿真題的靜態資料（/data/writing/bank/*）；index 可以換成別的（測試新版上架、下架）。 */
export function bankRoutes(index: WritingBankIndex = BANK_INDEX): Record<string, Handler> {
  return {
    'GET /data/writing/bank/index.json': () => jsonResponse(index),
    ...Object.fromEntries(Object.entries(BANK_LISTS).map(([k, v]) => [`GET /data/writing/bank/list/${k}.json`, () => jsonResponse(v)])),
    [`GET /data/writing/bank/prompts/${BANK_TR_GROUP}.json`]: () => jsonResponse(BANK_TR_PROMPT),
    [`GET /data/writing/bank/prompts/${BANK_CP_GROUP}.json`]: () => jsonResponse(BANK_CP_PROMPT),
    [`GET /data/writing/bank/answers/${BANK_TR_GROUP}.json`]: () => jsonResponse(BANK_TR_ANSWERS),
    [`GET /data/writing/bank/answers/${BANK_CP_GROUP}.json`]: () => jsonResponse(BANK_CP_ANSWERS),
  };
}

/** 依「方法＋路徑」回應的假 fetch；沒有對應的一律 404（統一錯誤格式）。呼叫紀錄在 calls。 */
export type Handler = (init: RequestInit | undefined, url: URL) => Response | Promise<Response>;

export interface FetchMock {
  calls: Array<{ method: string; path: string; body: unknown }>;
  fn: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

export function createFetchMock(routes: Record<string, Handler>): FetchMock {
  const calls: FetchMock['calls'] = [];
  const fn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    let body: unknown = init?.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        // 原樣保留
      }
    }
    calls.push({ method, path: url.pathname + url.search, body });
    const handler = routes[`${method} ${url.pathname}${url.search}`] ?? routes[`${method} ${url.pathname}`];
    if (handler) return handler(init, url);
    return apiError(404, 'not_found');
  };
  return { calls, fn };
}

/** 靜態資料（/data/writing/*.json）與功能開關、登入狀態的基本路由。 */
export function baseRoutes(features: FeaturesResponse, me: MeResponse = { user: null }): Record<string, Handler> {
  return {
    'GET /data/writing/translation.json': () => jsonResponse(TRANSLATION_INDEX),
    'GET /data/writing/essay.json': () => jsonResponse(ESSAY_INDEX),
    ...bankRoutes(),
    'GET /api/features': () => jsonResponse(features),
    'GET /api/me': () => jsonResponse(me),
    'GET /api/ai/quota': () => jsonResponse(QUOTA),
  };
}
