#!/usr/bin/env node
/**
 * 本機端對端測試：wrangler dev（本機 D1＋Queue）＋假 Google＋假 Anthropic＋假網站題目檔，跑完「登入 → 同意 → AI 批改 →
 * 學習助手（建立案例 → 解析 → 追問；拍照 → 轉錄 → 確認；學習報告）→ 作文範文（網站題目 → 共用快取；自訂題；網站題目比對）→
 * 後台核准 → 額度用完 → 登出所有裝置」的完整流程。
 * 負責：整合者（docs/design/ai-auth-mvp.md §10「整合」）；學習助手的部分：WP-A2、拍照的部分 WP-A3、學習報告 WP-C
 * （docs/design/learning-assistant.md §6.2）。
 *
 * 用法：npm run test:local-e2e -w @gsat/api（或在 apps/api 下 node scripts/local-e2e.mjs；E2E_VERBOSE=1 會同步印出 wrangler 的輸出）。
 *
 * 不需要任何真金鑰、不連外網：
 *   - 假 Google（本機 HTTP）：/auth 直接帶授權碼跳回回呼網址（模擬使用者選了帳號）、/token 回 id_token
 *     （不簽章：Worker 是用 client secret 直連 token 端點換來的，只驗 claims，見 src/auth/oauth.ts）。
 *   - 假 Anthropic（本機 HTTP）：/v1/messages 依請求內容回 SSE 串流的結構化輸出（系統提示判斷任務與評分框架、
 *     <student_text> 取學生文字）；可以排一次 429（SDK 自動重試）與一次拒答；同時檢查 ARCHITECTURE §6.2 的呼叫規則
 *     與「送出的內容不含 email、暱稱、帳號 id」。
 *   - 假網站題目檔（本機 HTTP，SITE_DATA_ORIGIN 指過來）：只提供 /data/bank/groups/ 的一個本站文意選填題組，
 *     學習助手的 Worker 從這裡讀題目、答案與本站解析（APP_ORIGIN 照舊是 Worker 自己）；學習報告另外讀題庫、
 *     寫作題庫與歷屆試題的三份索引（重建推薦候選的標題）。學習助手照 wrangler.toml 的 AI_ASSISTANT、AI_ASSISTANT_PHOTO
 *     （2026-10-23 上線後都是 on；緊急時可能是 admin）：由管理員帳號走這段流程（on、admin 兩種模式管理員都能用；off 時這段會失敗），
 *     /api/features 與核准後學生的 /api/ai/quota 照開關檢查。
 *   - 學習助手國文（docs/design/assistant-subjects.md §11.1）：照 wrangler.toml 的 AI_ASSISTANT_SUBJECTS（2026-10-30 上線後是 on；
 *     緊急關閉時是 off，這時用 --var 改成 admin），由管理員帳號跑「貼上 → 解析 → 追問 → 用同一份題目問另一部分」。
 *     假 Anthropic 依系統提示開頭（You are a Chinese (國文) tutor）辨識國文的解析與追問，回會通過國文後處理的固定 JSON，
 *     並檢查題目包在 <student_provided_question>、追問的三個 content block 都不加快取標記、同一份題目的請求帶前一題的摘要。
 *   - 國寫範文（docs/design/assistant-subjects.md「國寫範文」§7）：照 wrangler.toml 的 AI_ZH_EXEMPLAR（上線後是 on；緊急關閉時是 off，
 *     這時用 --var 改成 admin），由管理員帳號跑「國寫題 → 國寫指導 → AI 示範（8 點）」。假 Anthropic 依系統提示裡的「Model answer (國寫範文):」辨識範文任務，
 *     回一篇會通過後處理的本站自寫示範，並檢查 max_tokens 14,000、<task>／<student_provided_question>／<analysis_digest> 三段、
 *     沒有學生的文字；詳情的 turn 是 zh_exemplar、案例的追問次數不變、/api/ai/quota 的 assist.zh_exemplars 記一篇。
 *   - 作文範文（docs/design/model-essays.md §9.5）：照 wrangler.toml 的 AI_ESSAY_EXEMPLARS（2026-10-30 上線後是 on；緊急關閉時是 off，
 *     這時用 --var 改成 admin：只有管理員能用、/api/features 照樣沒有 essayExemplars），由管理員帳號跑完整段流程。假 Anthropic 依系統提示開頭
 *     （You write model essays）辨識範文任務，回一份會通過後處理的固定 JSON，並檢查 effort、max_tokens、1 小時快取、送出的 schema
 *     沒有 $ref、自訂題的題目在 <student_text role="task">、送出的內容沒有 email 與暱稱。
 *   - 學習聊天（docs/design/chat.md、chat-teaching.md）：照 wrangler.toml 的 AI_CHAT（off 時用 --var 改成 admin），由管理員帳號跑
 *     「要一題 → AI 從候選選一題 → 帶著作答再問 → 刪除」：0 點、候選沒有答案、學生附的那一題才有、別的代號不收。開關是 on 時再由
 *     點數已經用完的學生跑「一般提問 → 拒答退還 → 接著問」；最後用假的 usage 把今天的實際花費推到全站預算的 60%：
 *     聊天（學生與管理員）回 503 chat_budget_day，同一時間作文批改照樣預扣、批改完成。
 *   - 機密用暫存的 env 檔（--env-file，權限 600，結束時刪除）、端點與允許來源用 --var 傳給 wrangler dev。
 *     有 --env-file 時 wrangler 不讀 apps/api/.dev.vars，站主本機的真金鑰不會被用到。
 *   - D1 與 Queue 的本機狀態放在暫存目錄（--persist-to）：每次都是全新的資料庫，結束時刪除；不動 .wrangler/state。
 * 結束時（成功、失敗、Ctrl-C）一律關掉 wrangler／workerd（整個行程群組）與兩個假伺服器，並刪掉暫存目錄。
 *
 * 文字內容（學生作答、作文、手寫轉錄）都是本站自己寫的練習句，不是官方參考譯文或範文（D8）。
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assistantMode,
  assistantVarsFrom,
  chatMode,
  chatVarFrom,
  tutorVarsFrom,
  customEssayExpected,
  customEssayVarFrom,
  exemplarsMode,
  exemplarsVarFrom,
  subjectsMode,
  subjectsVarsFrom,
  zhExemplarMode,
  zhExemplarVarFrom,
} from '../../../.github/scripts/deploy-summary.mjs';

const API_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
/** wrangler 的 CLI 入口（bin/wrangler.js 不在 exports 裡，從 package.json 的位置與 bin 欄位推）。 */
const WRANGLER = (() => {
  const pkgPath = require.resolve('wrangler/package.json', { paths: [API_DIR] });
  return join(dirname(pkgPath), require(pkgPath).bin.wrangler);
})();
const VERBOSE = process.env.E2E_VERBOSE === '1';

/** 題目庫裡的題組（scripts/build-writing-prompts.mjs 產生；115 學測，中譯英 2 句各 4 分、作文要求 2 段）。 */
const TRANSLATION_GROUP = 'gsat-115.s7g1@1';
const ESSAY_GROUP = 'gsat-115.s8g1@1';
const MODEL = 'claude-opus-5-5';
const SERVER_FALLBACK_BETA = 'server-side-fallback-2026-07-01';
/** 管理員與一般學生的 Google 帳號（假的；暱稱用不會出現在提示詞裡的字串，方便檢查有沒有送給 Claude）。 */
const ADMIN = { email: 'e2e-owner@example.com', name: '整合測試站主甲' };
const STUDENT = { email: 'e2e-student@example.com', name: '整合測試學生乙', nickname: '整合測試小乙' };

// ───────────────────────── 測試資料（本站自己寫的句子） ─────────────────────────

/**
 * 中譯英作答（故意有錯）：第 1 句主詞單複數；第 2 句句首小寫、句尾沒有句號、english 小寫、activity 單複數。
 * 程式計分（scoring.ts）的預期：
 *   第一位（analytic，報 3 個錯）：第 1 句 4−0.5＝3.5；第 2 句 4−0.5−0.5＝3，再扣大小寫 0.5、標點 0.5 → 2；合計 5.5
 *   第二位（holistic，只報 2 個文法錯）：第 1 句 3.5；第 2 句 3.5−1＝2.5；合計 6
 *   平均 5.75，各句 [3.5, 2.25]
 */
const TRANSLATION_ANSWER = [
  'Nowadays more high school English teacher has raised how often they speak English in class.',
  'they put students in groups by their english level and do many listening and speaking activity',
];
const EXPECTED_TRANSLATION = { analytic: 5.5, holistic: 6, final: 5.75, sentences: [3.5, 2.25] };

/** 假評分者會「找到」的錯誤（依請求裡的學生文字比對；analytic 全報、holistic 只報文法）。 */
const TRANSLATION_MISTAKES = [
  { pattern: /\bteacher has\b/, category: 'grammar', suggestion: 'teachers have', explanation_zh: '主詞是複數 teachers，動詞要用 have。', holistic: true },
  { pattern: /\benglish\b/, category: 'other', suggestion: 'English', explanation_zh: '語言名稱的第一個字母要大寫。', holistic: false },
  { pattern: /\bactivity\b/, category: 'grammar', suggestion: 'activities', explanation_zh: 'many 後面要接複數名詞。', holistic: true },
];

/** 打字作文（兩段、126 個字）。 */
const TYPED_ESSAY = [
  'In the three pictures, we can see how the role of pets has changed. In the first picture, a man carries a small dog on his shoulder while a woman pushes two dogs in a stroller, just like parents taking children for a walk. The last picture shows a couple feeding a puppy with a spoon at home, as if the dog were their baby.',
  'I think this happens for two reasons. First, many young people in Taiwan live alone and feel lonely after work, so a pet gives them comfort. Second, raising a child is expensive, so some couples choose to keep a dog instead. This trend can make people happier, but it may also lead owners to spend too much money on their pets.',
].join('\n\n');

/** 手寫作文的轉錄（假 OCR 回這份；一處看不清楚 [[?]]，候選字 children／child）。 */
const HANDWRITTEN_LINES = [
  [
    'The pictures show that many people in Taiwan now treat',
    'their pets as family members. Some owners push dogs in',
    'strollers, and a young couple even feeds a puppy with a spoon,',
    'just as other parents feed their baby at the dinner table.',
    'Pets are not just animals that guard the house anymore.',
  ],
  [
    'In my opinion, this trend has two main causes. First,',
    'many young adults live alone in big cities, so a pet keeps',
    'them company after a long day of work. Second, raising [[?]]',
    'costs a lot, so some couples decide to raise a dog instead.',
    'This change can make people happier, but owners should also',
    'remember that pets need time, money, and patience every day.',
  ],
];
const OCR_TEXT = HANDWRITTEN_LINES.map((lines) => lines.join('\n')).join('\n\n');
const CONFIRMED_TEXT = OCR_TEXT.replace('[[?]]', 'children');

/**
 * 作文的假分數：第一位四項 4／3／3／4（14）、第二位 3／3／3／3（12），第二位的 holistic_total 故意寫 20
 * （程式不採用 AI 給的總分）。兩篇都 ≥100 字、2 段，不扣分 → 平均 13、等級 fair。
 */
const ESSAY_ANALYTIC_SCORES = { content: 4, organization: 3, grammar: 3, vocabulary: 4 };
const ESSAY_HOLISTIC_SCORES = { content: 3, organization: 3, grammar: 3, vocabulary: 3 };
const EXPECTED_ESSAY = { analytic: 14, holistic: 12, final: 13, band: 'fair', criteria: { content: 3.5, organization: 3, grammar: 3, vocabulary: 3.5 } };
/** 作文裡假評分者會引用的片段（第一個找得到的；程式要在原文裡找出位置）。 */
const ESSAY_EXCERPTS = ['feel lonely after work', 'raise a dog instead'];

/** 點數（AI_TASK_POINTS）與預設額度（wrangler.toml）。 */
const POINTS = { translation_grade: 3, essay_grade: 7, essay_ocr: 2 };
const STUDENT_DAY_LIMIT = 30;

// ───────────────────────── 學習助手：假網站題目檔（本站自己寫的練習題） ─────────────────────────

/** 本站題庫的文意選填題組（格式同 public/data/bank/groups/*.json；4 格 6 個選項，答案 A、B、C、D）。 */
const ASSIST_WB_REF = 'ai.wb.e2e001@1';
const ASSIST_WB_SENTENCES = [
  'Mina wanted to [[1]] her old bicycle before buying a new one.',
  'She posted a short ad, and a neighbor [[2]] to take a look that evening.',
  'He was so [[3]] with the smooth brakes that he paid her right away.',
  'With the money, Mina could finally [[4]] the camping trip she had planned for months.',
];
const ASSIST_WB_GROUP = {
  schema: 'gsat-bank-practice/v1',
  uid: 'ai.wb.e2e001',
  version: 1,
  section_type: 'word_bank',
  format_version: 'word_bank-4x6',
  tier: 'advanced',
  auto_verified: true,
  group: {
    id: 'g1',
    passage: ASSIST_WB_SENTENCES.join(' '),
    passage_parts: null,
    figures: [],
    options_bank: { A: 'sell', B: 'offered', C: 'pleased', D: 'afford', E: 'pleasant', F: 'refused' },
    questions: [1, 2, 3, 4].map((no) => ({
      no,
      label: String(no),
      mode: 'bank_choice',
      stem: null,
      options: null,
      answer: ['A', 'B', 'C', 'D'][no - 1],
      accepted_answers: null,
      points: 1,
      stats: null,
      tags: { test_point: no === 3 ? 'word_meaning' : 'collocation', answer_pos: 'verb' },
    })),
    tags: null,
  },
  annotations: {
    explanations: {
      items: Object.fromEntries(
        [1, 2, 3, 4].map((no) => [
          String(no),
          {
            explanation_zh: `第 ${no} 格要看前後文的線索。`,
            evidence: [ASSIST_WB_SENTENCES[no - 1]],
            blank_pos: no === 3 ? 'adjective' : 'verb',
            clue_type: no === 3 ? 'cause_effect' : 'collocation',
            sense: 'core',
            option_notes_zh: { E: 'pleasant 是「令人愉快的」，修飾事物，不修飾人的感受。', F: 'refused 和後面 to take a look 的意思相反。' },
            strategy_zh: '先判斷詞性，再看語意。',
            hints: ['先看空格前後的詞性。', '再看這句的因果關係。'],
          },
        ]),
      ),
    },
    translation_zh: { text: '整合測試用的中譯。' },
    elimination: { feasible: { 1: ['A'], 2: ['B', 'F'], 3: ['C', 'E'], 4: ['D'] }, perfect_matchings: 1 },
  },
  curriculum: [],
  provenance: { license: 'original-ai', derivation: 'original', attribution_text: '本文由 AI 撰寫', sources: [], references: [] },
};
/** 學習助手的案例：第 2、3 格答錯（2 題 → 解析 8 點）；追問 3 點。 */
const ASSIST_LABELS = ['2', '3'];
const ASSIST_ANSWERS = { 1: 'A', 2: 'F', 3: 'E', 4: 'D' };
const ASSIST_POINTS = { analyze: 8, followup: 3, ocr: 2 };
const ASSIST_FOLLOWUP_TEXT = '整合測試：那 offer 後面為什麼接不定詞？';
/** 學習報告（WP-C）：10 點；學生的回饋（不能出現在日誌裡）。 */
const ASSIST_REPORT_POINTS = 10;
const ASSIST_REPORT_FEEDBACK = '整合測試：最近閱讀比較穩，作文常寫不完。';
/** 假網站的三份索引（報告的推薦候選由伺服器依 ref 從這裡重建標題）。 */
const ASSIST_INDEX_FILES = {
  'bank/index.json': {
    version: 'e2e',
    count: 1,
    groups: [{ uid: 'ai.wb.e2e001', version: 1, section_type: 'word_bank', tier: 'advanced', topic: '二手腳踏車', skills: ['tp:collocation'] }],
  },
  'writing/bank/index.json': {
    version: 'e2e',
    count: 1,
    groups: [{ uid: 'ai.tr.e2e002', version: 1, section_type: 'translation', tier: 'advanced', topic: '校園生活', skills: ['ts:PERF'] }],
  },
  'exams/index.json': { version: 'e2e', count: 1, exams: [{ id: 'gsat-115', exam: 'gsat', year: 115, session: 'regular', title: '115 學測英文' }] },
};

/** 假的解析輸出（站內題：答案由程式從題目檔決定；證據句要在選文裡找得到）。 */
function assistItemOutput(labels) {
  return {
    section: 'word_bank',
    skill_codes: ['tp:collocation', 'ct:cause_effect'],
    tested_zh: '這組在考詞性判斷與搭配詞。',
    structure_zh: '全篇依時間順序：想賣車 → 鄰居來看 → 滿意付錢 → 有錢去露營。',
    items: labels.map((label) => ({
      label,
      answer: { text: '', certainty: 'sure' },
      diagnosis: { error_codes: ['word_form'], summary_zh: `第 ${label} 格的詞性判斷錯了。`, detail_zh: '空格前是主詞，後面是不定詞，需要動詞。' },
      option_contrast_zh: '',
      hints_zh: ['先看空格前後。', '這裡需要什麼詞性？'],
      solution_steps: [{ text_zh: '先找出主詞與後面的不定詞。', quote: 'a neighbor [[2]] to take a look' }],
      traps: [],
    })),
    knowledge: [{ kind: 'collocation', title_zh: 'offer to V', explain_zh: 'offer 後面接不定詞，表示主動提出要做某事。', examples: [{ en: 'He offered to help me.', zh: '他主動說要幫我。' }] }],
    method: { title_zh: '文意選填四步驟', steps_zh: ['先分詞性。', '看前後文。', '刪去已用的選項。'] },
    score_tips_zh: ['每週練一組文意選填。', '交卷前檢查有沒有重複用同一個選項。'],
    doubt_replies: [],
    practice_focus: { section: 'word_bank', skill_codes: ['tp:collocation'] },
    followup_chips_zh: ['offer 和 suggest 差在哪？'],
    key_concern_zh: '',
    off_topic: false,
    safety_flag: 'none',
  };
}

/**
 * 學習助手的拍照轉錄（WP-A3）：假的轉錄輸出（本站為測試自己寫的句子）。第 7 題是要問的題；文章裡一處看不清（[[?]]），
 * 說明區塊有「姓名：」欄位（存檔前要遮掉）。
 */
const ASSIST_OCR_PASSAGE = 'Mina folded a paper boat for the [[?]] race on Sunday.';
const ASSIST_OCR_BLOCKS = [
  { kind: 'instructions', label: '', text: '整合測試講義 姓名：測試生', unclear: [] },
  { kind: 'passage', label: '', text: ASSIST_OCR_PASSAGE, unclear: [{ candidates: ['spring', 'string'] }] },
  { kind: 'question', label: '7', text: 'What did Mina make for the race on Sunday?', unclear: [] },
  { kind: 'options', label: '7', text: '(A) A paper boat\n(B) A kite\n(C) A cake\n(D) A poster', unclear: [] },
];

function assistOcrOutput() {
  return { status: 'ok', blocks: ASSIST_OCR_BLOCKS, student_answer_seen: '7: B', omitted: ['answer_key'] };
}

/** 學習聊天的一題詞彙題與候選索引（本站為測試自己寫的句子）。 */
const CHAT_VO_REF = 'ai.vo.e2e002@1';
const CHAT_ITEM = `bank:${CHAT_VO_REF}#1`;
const CHAT_STEM = 'The sofa was too ______ to go through the narrow door.';
const CHAT_TEXT = '整合測試：出一題詞彙題考我';
const CHAT_STUDENT_TEXT = '整合測試：我每天只有一小時，要怎麼安排複習？';
/** 聊天可以用到的全站今日預算（微美元）：AI_BUDGET_SITE_USD_DAY 的 60%（src/ai/guard.ts 的 CHAT_BUDGET_PERCENT）。 */
const CHAT_BUDGET_SHARE = 0.6;
/** 假 Anthropic 的模型輸出單價（微美元／token，src/ai/pricing.ts）：用來算要回報多少輸出 token。 */
const OUTPUT_MICROS_PER_TOKEN = 20;
const CHAT_SITE_FILES = {
  'teach/english.json': { version: 'e2e', count: 1, entries: [{ r: CHAT_ITEM, s: 'vocabulary', t: 'basic', k: ['tp:word_meaning'], w: ['wide'], p: null, y: null }] },
  [`bank/groups/${CHAT_VO_REF}.json`]: {
    ...ASSIST_WB_GROUP,
    uid: 'ai.vo.e2e002',
    section_type: 'vocabulary',
    format_version: 'vocabulary-10',
    tier: 'basic',
    group: {
      id: 'g1',
      passage: null,
      passage_parts: null,
      figures: [],
      options_bank: null,
      questions: [
        { no: 1, label: '1', mode: 'single_choice', stem: CHAT_STEM, options: { A: 'brief', B: 'wide', C: 'calm', D: 'eager' }, answer: 'B', accepted_answers: null, points: 1, stats: null, tags: { test_point: 'word_meaning' } },
      ],
      tags: null,
    },
    annotations: { explanations: { items: { 1: { explanation_zh: '看後面的窄門。', evidence: [] } } }, translation_zh: null, elimination: null },
  },
};

/** 家教的單元題庫檔（本站為測試自己寫的題目；docs/design/tutor.md §3.4、§9）。 */
const TUTOR_REF = 'unit:ma.exp_log.a01#1';
const TUTOR_STEM = '整合測試：設 $a>1$，下列哪些敘述正確？';
const TUTOR_SITE_FILES = {
  'units/ma/exp_log/bank.json': {
    subject: 'ma',
    unit: 'exp_log',
    items: [
      {
        ref: TUTOR_REF, rev: '0a1b2c3d', unit: { subject: 'ma', unit: 'exp_log' }, mode: 'multi', tier: 'advanced', skills: ['log_rule'], group: null, passage: null,
        stem: TUTOR_STEM, figures: [], tables: [],
        options: [{ key: '1', text: '$a^0=1$' }, { key: '2', text: '$a^{-1}>1$' }, { key: '3', text: '$\\log_a a=1$' }],
        answer: ['1', '3'], hints: ['先代 $a=2$ 試試看。'], steps: ['$a^0=1$，$a^{-1}=\\frac1a<1$。', '$\\log_a a=1$。'],
        option_notes: { 1: '任何正數的 0 次方是 1。', 2: '底數大於 1 時倒數小於 1。', 3: '由定義。' }, mistake: null,
      },
    ],
  },
};
/** 家教進度同步的紀錄（packages/shared/src/tutor.ts 的 TutorRecord）。 */
const tutorUnitRecord = (at, stage) => ({ kind: 'unit', key: 'ma/exp_log', at, data: { stage, due: '2027-01-02', seen: [TUTOR_REF] } });
const TUTOR_LESSON = {
  mode: 'full', step: 'practice', level: 'middle', current: null, forgot: [], outcome: null,
  attempts: [{ ref: TUTOR_REF, rev: '0a1b2c3d', step: 'check', answer: ['1', '2'], result: 'wrong', tries: 1, hints: 0, guess: false, secs: 40, mistake: null }],
};

/** 聊天的回覆：有候選就選第一個，沒有就空字串。 */
function chatOutputE2E(userText) {
  return {
    reply_zh: userText.includes('<student_answer>') ? '先看句尾的 narrow door：門很窄，所以沙發太寬。' : '先看空格後面的線索，再選形容詞。',
    chips_zh: ['下次怎麼找線索？'],
    link_codes: ['vocabulary'],
    item_ref: /^id: (\S+)$/m.exec(userText)?.[1] ?? '',
    off_topic: false,
    safety_flag: 'none',
  };
}

function assistFollowupOutput() {
  return {
    reply_zh: '想一想：offer 表示「主動提出要做」，後面要接哪一種動詞形式？',
    points: [{ text_zh: 'offer to V', example_en: 'She offered to drive.' }],
    mode_used: 'explain',
    new_error_codes: ['collocation'],
    understood_check_zh: '那 suggest 後面可以接 to V 嗎？',
    followup_chips_zh: [],
    off_topic: false,
    safety_flag: 'none',
  };
}

/**
 * 學習報告（WP-C）：假的報告輸出。phases 照 <task> 列的階段（id 從請求裡取），其他欄位是本站為測試寫的句子；
 * overview_zh 故意帶一句預測級分，程式要拿掉並記在 notices。
 */
function assistReportOutput(userText) {
  const phaseIds = [...userText.matchAll(/\{"id":"(\w+)","weeks"/g)].map((m) => m[1]);
  return {
    overview_zh: '文意選填的詞性判斷是目前最需要補的地方。你有望達到 13 級分。',
    strengths: [],
    weaknesses: [{ area: 'word_bank', error_codes: ['word_form'], evidence_zh: '文意選填錯在詞性。', explain_zh: '空格前後的結構沒有先看。', priority: 1 }],
    error_patterns: [{ code: 'word_form', explain_zh: '詞性判斷錯。', case_refs: ['c1'], fix_zh: '先分詞性再選。' }],
    doubts: [],
    section_notes: [{ section: 'word_bank', note_zh: '先把選項分成名詞、動詞、形容詞。' }],
    score_plan: [
      { priority: 1, section: 'word_bank', action_zh: '每週兩組文意選填，先分詞性。', why_zh: '錯因集中在詞性。', gain_level: 'high' },
      { priority: 2, section: 'reading', action_zh: '每週三篇閱讀，找證據句。', why_zh: '閱讀配分最高。', gain_level: 'medium' },
      { priority: 3, section: 'translation', action_zh: '每週一題中譯英送 AI 批改。', why_zh: '還沒有批改紀錄。', gain_level: 'low' },
    ],
    phases: phaseIds.map((id) => ({ phase_id: id, focus_zh: '依本站的方法練習。', routine: [{ kind: 'bank_practice', section: 'word_bank', weight: 3, detail_zh: '先分詞性' }] })),
    milestones: [],
    recommendations: [{ ref: ASSIST_WB_REF, why_zh: '練詞性判斷。' }],
    changes_zh: [],
    questions_zh: ['你每週哪幾天比較有時間？'],
    data_notes_zh: '資料只來自這台裝置。',
    safety_flag: 'none',
  };
}

// ───────────────────────── 學習助手國文（本站自己寫的題目） ─────────────────────────

/** 字形單選（4 個選項、沒有題號；設計文件 §1.8 範例 A 的自寫題）。學生選 (A)。 */
const ZH_FORM_QUESTION =
  '下列各句「」內的詞語，何者用字完全正確？\n(A)這家店的價格卻不「斐」，讓人望之卻步\n(B)做事要按「步」就班，不能急躁\n(C)我們素「昧」平生，卻一見如故\n(D)大家迫不「急」待地衝進會場';
/** 同一份題目的另一部分：本站自寫的白話短文＋字義題（related_case_id 接著問）。 */
const ZH_RELATED_QUESTION =
  '下列各組「」內的詞語，何者意義前後相同？請依照上下文判斷每一個詞語的意思。\n(A)素「昧」平生／拾金不「昧」\n(B)「按」部就班／「按」兵不動\n(C)迫不「及」待／望塵莫「及」\n(D)價格不「菲」／芳「菲」滿園';
const ZH_POINTS = { analyze: 6, followup: 3 };
const ZH_FOLLOWUP_TEXT = '整合測試：「昧」還有哪些常考的詞？';

/** 國文選擇題的假解析（會通過國文的後處理：題號空字串、四個選項都判、引文出自題目）。 */
function zhChoiceOutput(userText) {
  const related = userText.includes('意義前後相同');
  const answer = 'C';
  return {
    section: related ? 'zh_word' : 'zh_form',
    detected_subject: 'chinese',
    skill_codes: ['zs:A1'],
    tested_zh: related ? '考同一個字在不同詞語裡的意思。' : '考同音字與形近字的辨別。',
    passage_zh: '',
    cards: related
      ? []
      : [
          {
            for_label: '',
            kind: 'form',
            title_zh: '錯字對照',
            rows: [
              { head: '這家店的價格卻不「斐」', a: '不菲', b: '菲：微薄；不菲＝不便宜', note: '斐：有文采' },
              { head: '做事要按「步」就班', a: '按部就班', b: '部：門類、次序', note: '' },
              { head: '大家迫不「急」待', a: '迫不及待', b: '及：趕上', note: '' },
            ],
          },
        ],
    items: [
      {
        label: '',
        item_type: related ? 'zh_word' : 'zh_form',
        answer: { text: answer, certainty: 'sure' },
        diagnosis: { error_codes: related ? ['zh_polysemy'] : ['zh_form_homophone'], summary_zh: '你把「不斐」當成正確的寫法。', detail_zh: '「斐」是有文采的意思，價格不便宜要寫「不菲」。' },
        hints_zh: ['先把每句的關鍵詞圈出來。', '用字義檢查每個字說不說得通。'],
        solution_steps: [{ text_zh: '先找出要判斷的詞。', quote: related ? '迫不「及」待' : '素「昧」平生' }],
        options: ['A', 'B', 'C', 'D'].map((o) => ({
          option: o,
          verdict: o === answer ? 'yes' : 'no',
          key_zh: o === answer ? '用字正確' : '有錯字',
          reason_zh: '依字義判斷。',
          quote: '',
          flaw: '',
        })),
      },
    ],
    method: { title_zh: '字形：先義後形', steps_zh: ['圈出詞語', '逐字檢查字義'] },
    score_tips_zh: ['錯字和正字成對記。'],
    doubt_replies: [],
    followup_chips_zh: ['「昧」還有哪些常考的詞？'],
    key_concern_zh: '',
    off_topic: false,
    safety_flag: 'none',
  };
}

/** 國文追問的假回覆（解說模式）。 */
function zhFollowupOutput() {
  return {
    reply_zh: '「昧」是不明白、不清楚的意思；「素昧平生」就是向來不認識。',
    points: [{ text_zh: '昧：不明白', example: '拾金不昧' }],
    mode_used: 'explain',
    new_error_codes: ['zh_literal'],
    understood_check_zh: '「拾金不昧」的昧是什麼意思？',
    followup_chips_zh: [],
    off_topic: false,
    safety_flag: 'none',
  };
}

// ───────────────────────── 國寫指導與國寫範文（本站自己寫的題目與文章） ─────────────────────────

/** 國寫情意題（本站自寫的題目）。 */
const ZH_WRITING_QUESTION = '以「那一扇窗」為題，寫一篇文章，描述與這扇窗有關的經驗，並抒發你的感受與體會。（文長不限）';
const ZH_EXEMPLAR_POINTS = 10;

/** 國寫指導的假輸出（會通過國文的後處理：要件的引文出自題目、不給等第）。 */
function zhWritingOutputE2E() {
  return {
    section: 'zh_writing_emotion',
    detected_subject: 'chinese',
    skill_codes: ['zs:W2'],
    tested_zh: '寫一扇具體的窗與相關的經驗、感受。',
    material_zh: '',
    requirements: [{ point_zh: '寫一扇具體的窗', quote: '那一扇窗', how_zh: '先決定是哪一扇窗。' }],
    q1: { points_zh: [], quotes: [], frame_zh: '', demo_zh: '' },
    stances_zh: ['窗讓我看見外面'],
    angles_zh: ['補習班教室的窗'],
    outline: [{ part_zh: '場景', hint_zh: '寫窗外看見什麼。' }],
    examples: [{ use_zh: '開頭', text: '補習班的窗戶永遠關著，我只能從榜單的縫隙裡看天色。' }],
    pitfalls_zh: ['只寫窗的樣子沒有經驗。'],
    draft_checks: [],
    typos: [],
    checklist_zh: ['有沒有回扣題目？'],
    doubt_replies: [],
    followup_chips_zh: [],
    off_topic: false,
    safety_flag: 'none',
  };
}

/** 國寫範文的假輸出：本站自寫的四段（不是任何人的作品）。 */
const ZH_EXEMPLAR_PARAGRAPHS_E2E = [
  '補習班的教室在大樓的七樓，靠走廊那一側有一扇窗，玻璃上貼滿了榜單，只留下一條細細的縫。每天傍晚，我都從那條縫裡看天色慢慢變暗。',
  '高二那年冬天，數學考卷發回來，我盯著紅色的分數，不敢抬頭。坐在旁邊的同學忽然撕下一角榜單，窗外的路燈一下子亮進來，照在我的桌上。',
  '那道光不大，卻讓我看見自己握筆的手還在發抖。我想起國中時在操場上跑步的樣子，那時候我不怕輸，只怕自己沒有跑完。',
  '後來我常常望向那個缺口。窗沒有變大，榜單也沒有變少，但我知道，只要願意把一角撕開，光就會找到路進來。',
];
function zhExemplarOutputE2E() {
  const cards = ['material', 'task', 'structure', 'thesis'];
  const roles = ['場景', '事件', '轉折', '體會'];
  return {
    title_zh: '那一扇窗',
    q1: { answer_zh: '', material_quotes: [] },
    paragraphs: ZH_EXEMPLAR_PARAGRAPHS_E2E.map((text, i) => ({ text, role_zh: roles[i], card: cards[i], technique_zh: '用「細細的縫」寫出看不見外面的感覺。' })),
    notes: [
      { card: 'material', text_zh: '用補習班的一扇窗當作貼身的材料，讀者看得見場景。' },
      { card: 'structure', text_zh: '從場景、事件到體會，一段只做一件事。' },
    ],
    coverage: [{ point_zh: '寫一扇具體的窗', paragraph: 1, quote: '有一扇窗' }],
    self_check_zh: ['我寫的是哪一扇窗？', '有沒有一件具體的事？', '最後一段有沒有回扣題目？'],
    off_topic: false,
    safety_flag: 'none',
  };
}

// ───────────────────────── 作文範文（本站自己寫的句子） ─────────────────────────

const EXEMPLAR_POINTS = 8;
/** 自訂題（含一個 email：存檔前遮掉，送給模型的請求裡不能有原值）。 */
const EXEMPLAR_CUSTOM_EMAIL = 'e2e-teacher@example.com';
const EXEMPLAR_CUSTOM_TEXT = `提示：每個人都有一段難忘的旅行經驗。請寫一篇英文作文，文分兩段，第一段描述你最難忘的一次旅行，第二段說明這次旅行讓你學到什麼。有問題寄 ${EXEMPLAR_CUSTOM_EMAIL}。`;
/** 假模型寫範文用的句子（本站自己寫的；依序取用湊出 <task> 目標範圍中間的字數）。 */
const EXEMPLAR_SENTENCES = [
  'Last winter my family took a slow train along the east coast of Taiwan.',
  'However, the trip did not start well because heavy rain closed the road.',
  'We waited at a small station and shared hot soup with a friendly old couple.',
  'In addition, my younger brother learned to read the train map by himself.',
  'As a result, the delay turned into one of the warmest memories of my life.',
  'I learned that a plan can change, but a calm attitude keeps everyone happy.',
  'For example, my mother told funny stories while we waited for the next train.',
  'Therefore, I now try to see problems on a trip as chances to learn something new.',
];

/** 湊出 words 個英文單詞、paragraphs 段的範文（段落之間一個換行）。 */
function exemplarEssay(words, paragraphs, offset) {
  const out = [];
  let count = 0;
  let i = offset;
  while (count < words) {
    const ws = EXEMPLAR_SENTENCES[i % EXEMPLAR_SENTENCES.length].split(' ');
    const need = words - count;
    out.push(ws.length <= need ? ws.join(' ') : `${ws.slice(0, need).join(' ').replace(/[.,]$/, '')}.`);
    count += Math.min(ws.length, need);
    i += 1;
  }
  const per = Math.ceil(out.length / paragraphs);
  return Array.from({ length: paragraphs }, (_, p) => out.slice(p * per, (p + 1) * per).join(' ')).filter(Boolean).join('\n');
}

/** 假模型的範文輸出：字數取 <task> 目標範圍的中間、段數照 Required paragraphs（沒有規定時 2 段）。 */
function exemplarOutput(userText) {
  const words = {};
  for (const level of ['basic', 'steady', 'top']) {
    const m = new RegExp(`- ${level}: (\\d+)-(\\d+) words`).exec(userText);
    words[level] = m ? Math.round((Number(m[1]) + Number(m[2])) / 2) : 150;
  }
  const pm = /Required paragraphs: (\d+)/.exec(userText);
  const paragraphs = pm ? Number(pm[1]) : 2;
  const notes = {};
  for (const level of ['basic', 'steady', 'top']) for (const c of ['content', 'organization', 'grammar', 'vocabulary']) notes[`${level}_${c}_zh`] = `${c}：照這一級的規格寫。`;
  return {
    is_writing_task: true,
    task_reading_zh: '題目要你寫兩段：描述經驗，再說明學到什麼。',
    plan_zh: '第一段寫火車旅行遇到大雨；第二段寫學到保持冷靜。',
    basic_text: exemplarEssay(words.basic, paragraphs, 0),
    steady_text: exemplarEssay(words.steady, paragraphs, 1),
    top_text: exemplarEssay(words.top, paragraphs, 2),
    ...notes,
    basic_next_zh: '第二段加一個具體的例子。',
    steady_next_zh: '結尾加上自己的反思。',
    top_next_zh: '時間不夠時先保住兩段的主題句。',
    highlights: [
      { level: 'basic', kind: 'detail', text: EXEMPLAR_SENTENCES[0], zh: '開頭交代時間與地點。' },
      { level: 'steady', kind: 'connective', text: 'However', zh: '轉折。' },
    ],
    typical_errors: [{ wrong: 'I am very enjoy the trip.', right: 'I really enjoyed the trip.', zh: 'enjoy 是動詞，前面不加 be 動詞。' }],
    safety_flag: 'none',
  };
}

/** 最小的合法 JPEG（含 APP1／EXIF 區段，伺服器存檔前要剝掉；長邊 1600 px）。 */
function tinyJpeg(width, height, fill) {
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const exif = [...Buffer.from('Exif\0\0GPS-E2E')];
  const app1 = [0xff, 0xe1, 0x00, exif.length + 2, ...exif];
  const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01];
  const sos = [0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00];
  return Uint8Array.from([0xff, 0xd8, ...app0, ...app1, ...sof0, ...sos, ...new Array(64).fill(fill), 0xff, 0xd9]);
}

// ───────────────────────── 小工具 ─────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function check(cond, message) {
  if (!cond) throw new Error(message);
}

function same(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label}：預期 ${e}，實際 ${a}`);
}

function b64url(input) {
  return Buffer.from(input).toString('base64url');
}

/** 找一個沒被占用的埠（給 wrangler dev 與 inspector；假伺服器直接 listen(0)）。 */
function freePort() {
  return new Promise((ok, fail) => {
    const srv = createNetServer();
    srv.unref();
    srv.on('error', fail);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => ok(port));
    });
  });
}

function readBody(req) {
  return new Promise((ok, fail) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => ok(Buffer.concat(chunks)));
    req.on('error', fail);
  });
}

/** 關掉假伺服器（workerd 的 keep-alive 連線也一起切斷，否則 close() 會一直等）。 */
function closeServer(server) {
  return new Promise((ok) => {
    server.close(() => ok());
    server.closeAllConnections?.();
    setTimeout(ok, 2_000).unref();
  });
}

function listen(server) {
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => ok(server.address().port));
  });
}

/** 只保留最後 N 行的輸出緩衝（失敗時印出 wrangler 的尾巴）。 */
class RingLog {
  constructor(max = 600) {
    this.max = max;
    this.lines = [];
    this.all = '';
    this.partial = '';
  }
  push(chunk) {
    const text = chunk.toString();
    this.all += text;
    if (this.all.length > 4_000_000) this.all = this.all.slice(-2_000_000);
    const parts = (this.partial + text).split('\n');
    this.partial = parts.pop() ?? '';
    for (const line of parts) {
      if (line.trim() === '') continue;
      this.lines.push(line);
      if (this.lines.length > this.max) this.lines.shift();
      if (VERBOSE) process.stdout.write(`    │ ${line}\n`);
    }
  }
  tail(n = 80) {
    return this.lines.slice(-n).join('\n');
  }
}

// ───────────────────────── cookie 與 HTTP ─────────────────────────

/** 最小的 cookie jar：只有一個主機（Worker），不管 Domain／Path；Max-Age≤0、過期或空值就刪掉。 */
class CookieJar {
  constructor(entries = []) {
    this.cookies = new Map(entries);
  }
  clone() {
    return new CookieJar(this.cookies);
  }
  store(res) {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';');
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const attr = {};
      for (const a of attrs) {
        const [k, ...v] = a.trim().split('=');
        attr[k.toLowerCase()] = v.join('=');
      }
      const expired = attr['max-age'] !== undefined ? Number(attr['max-age']) <= 0 : attr.expires ? Date.parse(attr.expires) <= Date.now() : false;
      if (expired || value === '') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
  get(name) {
    return this.cookies.get(name);
  }
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
}

/** 呼叫 Worker：json 送 JSON、raw 原樣送（FormData、位元組）；非 GET 和瀏覽器一樣帶 Origin；不自動跟隨轉址。 */
async function http(base, method, path, { jar, json, raw, headers = {} } = {}) {
  const h = { ...headers };
  const cookie = jar?.header();
  if (cookie) h.Cookie = cookie;
  let body;
  if (json !== undefined) {
    h['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (raw !== undefined) {
    body = raw;
  }
  if (method !== 'GET' && method !== 'HEAD' && !h.Origin) h.Origin = base;
  const res = await fetch(base + path, { method, headers: h, body, redirect: 'manual' });
  jar?.store(res);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { status: res.status, headers: res.headers, text, json: data };
}

function expectStatus(res, status, label) {
  if (res.status !== status) throw new Error(`${label}：預期 HTTP ${status}，實際 ${res.status} ${res.text.slice(0, 400)}`);
}

function expectError(res, status, code, label) {
  expectStatus(res, status, label);
  if (res.json?.error?.code !== code) throw new Error(`${label}：預期錯誤碼 ${code}，實際 ${res.text.slice(0, 300)}`);
}

// ───────────────────────── 假 Google ─────────────────────────

/**
 * 假 Google OAuth：
 *   GET  /auth   檢查授權參數，記下 nonce 與 redirect_uri，302 回 redirect_uri?code=&state=
 *                （測試腳本另外帶 e2e_email、e2e_name 指定「使用者選了哪個帳號」）
 *   POST /token  檢查 client_id／secret、授權碼（只能用一次）、redirect_uri 一致，回 { id_token, … }
 */
async function startFakeGoogle({ clientId, clientSecret }) {
  const state = { problems: [], authorizations: 0, tokens: 0, base: '' };
  const codes = new Map();
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (req.method === 'GET' && url.pathname === '/auth') {
        const p = url.searchParams;
        const problems = [];
        if (p.get('client_id') !== clientId) problems.push('client_id 不符');
        if (p.get('response_type') !== 'code') problems.push('response_type 不是 code');
        if (p.get('scope') !== 'openid email profile') problems.push(`scope=${p.get('scope')}`);
        if (p.get('prompt') !== 'select_account') problems.push('沒有 prompt=select_account');
        if (!p.get('state') || !p.get('nonce') || !p.get('redirect_uri')) problems.push('缺少 state／nonce／redirect_uri');
        if (problems.length > 0) {
          state.problems.push(...problems.map((x) => `授權請求：${x}`));
          res.writeHead(400, { 'content-type': 'text/plain' }).end('bad request');
          return;
        }
        const email = p.get('e2e_email') ?? 'nobody@example.com';
        const code = `e2e-code-${randomUUID()}`;
        codes.set(code, {
          email,
          name: p.get('e2e_name'),
          nonce: p.get('nonce'),
          redirectUri: p.get('redirect_uri'),
          verified: p.get('e2e_unverified') !== '1',
        });
        state.authorizations++;
        const back = new URL(p.get('redirect_uri'));
        back.searchParams.set('code', code);
        back.searchParams.set('state', p.get('state'));
        res.writeHead(302, { location: back.toString() }).end();
        return;
      }
      if (req.method === 'POST' && url.pathname === '/token') {
        const form = new URLSearchParams((await readBody(req)).toString());
        const grant = codes.get(form.get('code') ?? '');
        const problems = [];
        if (form.get('grant_type') !== 'authorization_code') problems.push('grant_type 不是 authorization_code');
        if (form.get('client_id') !== clientId || form.get('client_secret') !== clientSecret) problems.push('client_id／client_secret 不符');
        if (!grant) problems.push('授權碼不存在或已用過');
        else if (form.get('redirect_uri') !== grant.redirectUri) problems.push('redirect_uri 和授權時不同');
        if (problems.length > 0) {
          state.problems.push(...problems.map((x) => `token 請求：${x}`));
          res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'invalid_grant' }));
          return;
        }
        codes.delete(form.get('code'));
        state.tokens++;
        const now = Math.floor(Date.now() / 1000);
        const claims = {
          iss: 'https://accounts.google.com',
          azp: clientId,
          aud: clientId,
          sub: `e2e-${createHash('sha256').update(grant.email).digest('hex').slice(0, 21)}`,
          email: grant.email,
          email_verified: grant.verified,
          name: grant.name,
          nonce: grant.nonce,
          iat: now,
          exp: now + 3600,
        };
        const idToken = `${b64url(JSON.stringify({ alg: 'RS256', kid: 'e2e', typ: 'JWT' }))}.${b64url(JSON.stringify(claims))}.${b64url('e2e-signature')}`;
        res
          .writeHead(200, { 'content-type': 'application/json' })
          .end(JSON.stringify({ access_token: 'e2e-access-token', expires_in: 3599, token_type: 'Bearer', scope: 'openid email profile', id_token: idToken }));
        return;
      }
      res.writeHead(404).end();
    } catch (err) {
      state.problems.push(`假 Google 處理失敗：${err.message}`);
      res.writeHead(500).end();
    }
  });
  const port = await listen(server);
  state.base = `http://127.0.0.1:${port}`;
  return { server, state };
}

// ───────────────────────── 假 Anthropic ─────────────────────────

function sseEvent(type, data) {
  return `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
}

/** 回一個完整的 SSE 串流（message_start → 文字 → message_delta → message_stop），格式同 test/helpers/anthropic.ts。 */
function writeSse(res, text, { stopReason = 'end_turn', refusalCategory = null, inputTokens = 1500, outputTokens = 600 } = {}) {
  const message = {
    id: `msg_e2e_${randomUUID().slice(0, 8)}`,
    type: 'message',
    role: 'assistant',
    model: MODEL,
    content: [],
    stop_reason: null,
    stop_sequence: null,
    stop_details: null,
    usage: {
      input_tokens: inputTokens,
      output_tokens: 1,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
      cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 },
      iterations: null,
    },
  };
  const chunks = [sseEvent('message_start', { type: 'message_start', message })];
  chunks.push(sseEvent('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }));
  const mid = Math.floor(text.length / 2);
  for (const part of [text.slice(0, mid), text.slice(mid)]) {
    if (part) chunks.push(sseEvent('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: part } }));
  }
  chunks.push(sseEvent('content_block_stop', { type: 'content_block_stop', index: 0 }));
  chunks.push(
    sseEvent('message_delta', {
      type: 'message_delta',
      delta: {
        stop_reason: stopReason,
        stop_sequence: null,
        stop_details: stopReason === 'refusal' ? { type: 'refusal', category: refusalCategory ?? 'cyber', explanation: null } : null,
      },
      usage: { output_tokens: outputTokens },
    }),
  );
  chunks.push(sseEvent('message_stop', { type: 'message_stop' }));
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'request-id': `req_e2e_${randomUUID().slice(0, 8)}` });
  res.end(chunks.join(''));
}

/** <student_text …> 標籤裡的文字（studentTextBlock 的格式：開標籤、換行、內容、換行、關標籤）。 */
function studentTexts(userText) {
  return [...userText.matchAll(/<student_text[^>]*>\n([\s\S]*?)\n<\/student_text>/g)].map((m) => m[1]);
}

/** 把一句英文依字數切成 4 個連續的部分（假評分者的語意單位）。 */
function fourParts(sentence) {
  const words = sentence.split(/\s+/).filter(Boolean);
  const size = Math.ceil(words.length / 4);
  return [0, 1, 2, 3].map((i) => ({ text: words.slice(i * size, (i + 1) * size).join(' ') }));
}

function partOf(sentence, index) {
  const wordIndex = sentence.slice(0, index).split(/\s+/).filter(Boolean).length;
  const size = Math.ceil(sentence.split(/\s+/).filter(Boolean).length / 4);
  return Math.min(4, Math.floor(wordIndex / size) + 1);
}

function translationOutput(framework, sentences, allMissing) {
  const errors = [];
  const out = sentences.map((s, i) => {
    let corrected = s;
    if (!allMissing) {
      for (const m of TRANSLATION_MISTAKES) {
        if (framework === 'holistic' && !m.holistic) continue;
        const hit = m.pattern.exec(s);
        if (!hit) continue;
        errors.push({
          sentence_index: i,
          part: partOf(s, hit.index),
          category: m.category,
          excerpt: hit[0],
          explanation_zh: m.explanation_zh,
          suggestion: m.suggestion,
          repeat_of: null,
        });
        corrected = corrected.replace(m.pattern, m.suggestion);
      }
    }
    corrected = corrected.charAt(0).toUpperCase() + corrected.slice(1);
    if (!/[.!?]$/.test(corrected)) corrected += '.';
    const parts = fourParts(s).map((p, k) => ({ part: k + 1, source_zh: `第 ${k + 1} 個語意單位`, student_excerpt: allMissing ? '' : p.text, missing: allMissing }));
    const explanation = allMissing ? '這句沒有表達出中文的意思。' : '大致達意，注意單複數與大小寫。';
    return framework === 'holistic'
      ? { sentence_index: i, explanation_zh: explanation, parts, corrected }
      : { sentence_index: i, parts, corrected, explanation_zh: explanation };
  });
  return { sentences: out, errors };
}

function essayOutput(framework, essay) {
  const paragraphs = essay.split(/\n[ \t]*\n+/).filter((p) => p.trim() !== '');
  if (framework === 'holistic') {
    // holistic_total 故意和四項加總不同：程式只用四項加總（AI 給的總分不採用）。
    return { holistic_total: 20, off_topic: false, scores: { ...ESSAY_HOLISTIC_SCORES }, comment_zh: '內容完整，句型可以再多變化。', safety_flag: 'none' };
  }
  const excerpt = ESSAY_EXCERPTS.find((e) => essay.includes(e)) ?? paragraphs.at(-1).split(/\s+/).slice(0, 3).join(' ');
  return {
    off_topic: false,
    criteria: {
      content: { score: ESSAY_ANALYTIC_SCORES.content, explanation_zh: '有描述圖片，也說明了原因與影響。' },
      organization: { score: ESSAY_ANALYTIC_SCORES.organization, explanation_zh: '分成兩段，段落重點清楚，轉承可以再自然一點。' },
      grammar: { score: ESSAY_ANALYTIC_SCORES.grammar, explanation_zh: '大致正確，偶有小錯。' },
      vocabulary: { score: ESSAY_ANALYTIC_SCORES.vocabulary, explanation_zh: '用字恰當。' },
    },
    comment_zh: '整體表現不錯，第二段的例子可以更具體。',
    top_improvements: ['第二段加一個具體的例子', '多用轉承詞連接句子', '結尾句呼應主題'],
    paragraph_advice: paragraphs.map((_, i) => ({ paragraph_index: i, advice_zh: `第 ${i + 1} 段可以再加一個細節。` })),
    errors: [{ paragraph_index: paragraphs.length - 1, category: 'word_choice', excerpt, explanation_zh: '可以寫得更具體。', suggestion: `${excerpt} (more specific)` }],
    rewrite: null,
    safety_flag: 'none',
  };
}

function ocrOutput() {
  return {
    readable: true,
    paragraphs: HANDWRITTEN_LINES.map((lines) => ({
      lines: lines.map((text) => ({ text, unclear: text.includes('[[?]]') ? [{ candidates: ['children', 'child'] }] : [] })),
    })),
  };
}

/**
 * 假 Anthropic Messages API（只有 POST /v1/messages）。state.faults 依序排「下一個符合條件的請求」要怎麼失敗；
 * state.gapNext 讓下一個中譯英的第二位評分者把每個部分都判成漏譯（兩位差距 >2，觸發第三位）。
 */
async function startFakeAnthropic({ apiKey }) {
  const state = { requests: [], problems: [], faults: [], served: { ok: 0, rate_limited: 0, refusal: 0 }, gapNext: false, forbidden: new Set(), base: '', chats: [], chatOutputTokens: null, zhAnalyze: [], zhExemplar: [] };
  const server = createServer(async (req, res) => {
    try {
      const raw = (await readBody(req)).toString();
      const url = new URL(req.url, 'http://127.0.0.1');
      if (req.method !== 'POST' || url.pathname !== '/v1/messages') {
        state.problems.push(`未預期的請求 ${req.method} ${url.pathname}`);
        res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'not_found_error', message: 'not found' } }));
        return;
      }
      const body = JSON.parse(raw);
      const system = Array.isArray(body.system) ? String(body.system[0]?.text ?? '') : String(body.system ?? '');
      const content = body.messages?.[0]?.content;
      const userText = typeof content === 'string' ? content : Array.isArray(content) ? content.filter((b) => b.type === 'text').map((b) => b.text).join('\n') : '';
      const images = Array.isArray(content) ? content.filter((b) => b.type === 'image') : [];
      const task = system.startsWith('You write model essays')
        ? 'exemplar'
        : system.includes('careful transcriber')
        ? system.includes('exam-style English questions')
          ? 'assist_ocr'
          : 'ocr'
        : system.startsWith('You are an English tutor')
          ? system.includes('Follow-up questions:')
            ? 'assist_followup'
            : 'assist_analyze'
          : system.startsWith('You are a Chinese (國文) tutor')
          ? system.includes('Follow-up questions:')
            ? 'assist_zh_followup'
            : system.includes('Model answer (國寫範文):')
              ? 'assist_zh_exemplar'
              : 'assist_zh_analyze'
          : system.startsWith('You are a tutor on a free practice website')
            ? 'assist_chat'
          : system.startsWith('You are a study advisor')
            ? 'assist_report'
            : system.includes('Chinese-to-English translation')
            ? 'translation'
            : system.includes('English essay')
              ? 'essay'
              : 'unknown';
      const assist = task.startsWith('assist_');
      const framework = task === 'ocr' || task === 'assist_ocr' ? 'ocr' : assist ? 'tutor' : system.includes('independent second grader') ? 'holistic' : 'analytic';
      const info = { task, framework, images: images.length, maxTokens: body.max_tokens, effort: body.output_config?.effort };
      state.requests.push(info);

      // ── ARCHITECTURE §6.2 呼叫規則（單元測試掃請求建構函式；這裡再看一次真的送出來的請求）──
      const p = (msg) => state.problems.push(`[${task}/${framework}] ${msg}`);
      if (req.headers['x-api-key'] !== apiKey) p('x-api-key 不是設定的金鑰');
      if (!req.headers['anthropic-version']) p('缺少 anthropic-version');
      if (!String(req.headers['anthropic-beta'] ?? '').includes(SERVER_FALLBACK_BETA)) p(`anthropic-beta 沒有 ${SERVER_FALLBACK_BETA}`);
      if (url.searchParams.get('beta') !== 'true') p('不是走 beta messages');
      if (body.model !== MODEL) p(`model=${body.model}`);
      if (body.stream !== true) p('不是串流請求');
      for (const k of ['temperature', 'top_p', 'top_k', 'thinking', 'tool_choice', 'tools', 'metadata']) if (k in body) p(`不該送 ${k}`);
      if (!Number.isInteger(body.max_tokens) || body.max_tokens <= 0) p('max_tokens 不合法');
      // effort：批改與解析 medium、轉錄與追問 low、國寫範文 high（wrangler.toml 的 AI_EFFORT_*；國寫範文是 AI_EFFORT_ZH_EXEMPLAR）。
      const wantEffort = task === 'ocr' || task === 'assist_ocr' || task === 'assist_followup' || task === 'assist_zh_followup' || task === 'assist_chat' ? 'low' : task === 'assist_zh_exemplar' ? 'high' : 'medium';
      if (body.output_config?.effort !== wantEffort) p(`effort=${body.output_config?.effort}`);
      if (body.output_config?.format?.type !== 'json_schema' || typeof body.output_config?.format?.schema !== 'object') p('沒有 json_schema 結構化輸出');
      if (body.fallbacks !== 'default') p('沒有 fallbacks: default');
      if (!Array.isArray(body.messages) || body.messages.length !== 1 || body.messages[0].role !== 'user') p('messages 必須只有一則 user');
      if (body.system?.[0]?.cache_control?.type !== 'ephemeral') p('系統提示沒有 cache_control');
      // 學習助手的系統提示所有學生共用：1 小時快取；批改照舊 5 分鐘（沒有 ttl）。
      if ((body.system?.[0]?.cache_control?.ttl ?? '5m') !== (assist || task === 'exemplar' ? '1h' : '5m')) p(`系統提示的快取時間 ${body.system?.[0]?.cache_control?.ttl ?? '5m'}`);
      const marks = [...(Array.isArray(body.system) ? body.system : []), ...(Array.isArray(content) ? content : [])].filter((b) => b.cache_control);
      if (marks.length > 4) p(`cache_control 斷點 ${marks.length} 個（上限 4）`);
      if (marks.some((b) => b.type !== 'text')) p('cache_control 只能放在 system 與 text block');
      const ttls = marks.map((b) => b.cache_control.ttl ?? '5m');
      if (ttls.indexOf('5m') >= 0 && ttls.slice(ttls.indexOf('5m')).includes('1h')) p('1 小時的快取斷點要在 5 分鐘的前面');
      if (task === 'unknown') p('認不出是哪個任務');
      if (task === 'exemplar') {
        // 作文範文（docs/design/model-essays.md §3.1–§3.4）：max_tokens 16,000、送出的 schema 沒有 $ref／$defs；網站題目沒有學生的文字、
        // 自訂題的題目整段在 <student_text role="task">；歷屆題不帶考卷年度與名稱。
        if (body.max_tokens !== 16_000) p(`max_tokens=${body.max_tokens}`);
        const schema = JSON.stringify(body.output_config?.format?.schema ?? {});
        if (schema.includes('$ref') || schema.includes('$defs')) p('送出的 schema 帶 $ref／$defs');
        if (!userText.startsWith('<task>\n') || !userText.includes('Targets set by the website:')) p('範文請求沒有 <task> 或字數目標');
        const custom = userText.includes('Source: a writing task supplied by the student');
        if (custom !== userText.includes('<student_text role="task">')) p('自訂題的題目沒有包在 <student_text role="task">（或網站題目多了學生的文字）');
        if (!custom && /Exam:|學年度/.test(userText)) p('歷屆題的範文請求帶了考卷名稱');
      } else if (task === 'assist_analyze') {
        // 站內題、沒有自由輸入的疑問：可以共用快取，請求裡不能有學生的文字與錯因歷史。
        if (userText.includes('<student_text') || userText.includes('<student_patterns>')) p('可以進快取的解析請求含有學生的文字');
        if (!userText.includes('<question>') || !userText.includes('<site_explanation>')) p('解析請求沒有 <question> 或 <site_explanation>');
      } else if (task === 'assist_followup') {
        if (!Array.isArray(content) || content.length !== 3 || content[0].cache_control?.type !== 'ephemeral') p('追問的 content 應該是 3 個 block、第一個帶 cache_control');
        if (!userText.includes('<student_text role="question">')) p('追問的問題沒有包在 <student_text role="question">');
        if (!userText.includes('<analysis_digest>') || !userText.includes('<conversation>')) p('追問沒有帶解析摘要或對話');
      } else if (task === 'assist_zh_analyze') {
        // 國文解析（docs/design/assistant-subjects.md §3.8）：題目一律是學生提供的，包在 <student_provided_question>；不進共用快取。
        if (!userText.startsWith('<task>\n') || !userText.includes('<student_provided_question>')) p('國文解析請求沒有 <task> 或 <student_provided_question>');
        if (userText.includes('<site_explanation>')) p('國文解析請求不該有 <site_explanation>');
        if (!userText.includes('composition guidance (國寫)')) state.zhAnalyze.push({ related: userText.includes('Related case:') });
      } else if (task === 'assist_zh_exemplar') {
        // 國寫範文（國寫範文設計 §2）：max_tokens 20,000（2026-10-31 由 14,000 改）；<task>、題目全部區塊、國寫指導的摘要；沒有學生的文字（段落、疑問）。
        if (body.max_tokens !== 20_000) p(`max_tokens=${body.max_tokens}`);
        if (!userText.startsWith('<task>\n') || !userText.includes('<student_provided_question>') || !userText.includes('<analysis_digest>')) p('範文請求沒有 <task>、題目或摘要');
        if (userText.includes('<student_text')) p('範文請求不該有學生的文字');
        state.zhExemplar.push({ title: userText.includes('Title given: 「那一扇窗」') });
      } else if (task === 'assist_zh_followup') {
        // 國文追問（§3.5）：三個 content block（上下文、對話、這一輪），都不加快取標記；問題包在 <student_text role="question">。
        if (!Array.isArray(content) || content.length !== 3 || content.some((b) => b.cache_control)) p('國文追問的 content 應該是 3 個 block、都不加 cache_control');
        if (!userText.includes('<student_text role="question">')) p('國文追問的問題沒有包在 <student_text role="question">');
        if (!userText.includes('<analysis_digest>') || !userText.includes('<conversation>')) p('國文追問沒有帶解析摘要或對話');
      } else if (task === 'assist_chat') {
        // 學習聊天：候選題沒有答案；答案只在學生附的那一題（<student_answer>）。
        if (body.max_tokens !== 4_000) p(`max_tokens=${body.max_tokens}`);
        if (!/<\/conversation>\n<student_text role="question">\n[\s\S]+\n<\/student_text>$/.test(userText)) p('聊天的提問沒有放在最後的 <student_text role="question">');
        if (userText.includes('Answer key:') !== userText.includes('<student_answer>')) p('答案出現在學生附的題目以外');
        state.chats.push({
          about: userText.includes('<student_answer>'),
          candidates: userText.includes('<practice_candidates>'),
          weak: userText.includes('<student_patterns>'),
        });
      } else if (task === 'assist_ocr') {
        // 拍照轉錄：照片＋固定的 <task>，這時還沒有任何學生文字。
        if (userText.includes('<student_text')) p('轉錄請求不該有學生文字');
      } else if (task === 'assist_report') {
        // 學習報告：程式算的數字在 <history_facts>、代表案例用短代號、回饋在 <student_text role="feedback">。
        for (const tag of ['<history_facts>', '<case_digests>', '<practice_candidates>', '<student_text role="feedback">']) if (!userText.includes(tag)) p(`報告請求沒有 ${tag}`);
        if (!/\nc1 \| /.test(userText)) p('報告請求的代表案例沒有用短代號');
        if (!userText.includes(`${ASSIST_WB_REF} | word_bank`)) p('報告請求的候選沒有由伺服器重建');
      } else if (task !== 'ocr' && task !== 'assist_zh_analyze' && task !== 'assist_zh_exemplar' && !userText.includes('<student_text')) p('學生文字沒有包在 <student_text>');
      for (const s of state.forbidden) if (raw.includes(s)) p(`請求含有身分資訊（${s.slice(0, 3)}…）`);
      if (task === 'ocr' || task === 'assist_ocr') {
        if (images.length === 0) p('OCR 沒有附照片');
        for (const img of images) {
          if (img.source?.type !== 'base64' || img.source?.media_type !== 'image/jpeg') p('照片格式不對');
          if (Buffer.from(img.source?.data ?? '', 'base64').includes(Buffer.from('Exif'))) p('照片的 EXIF 沒有被剝除');
        }
      }

      // ── 排定的失敗 ──
      const fi = state.faults.findIndex((f) => f.task === task);
      const fault = fi >= 0 ? state.faults.splice(fi, 1)[0].kind : null;
      if (fault === '429') {
        state.served.rate_limited++;
        res
          .writeHead(429, { 'content-type': 'application/json', 'retry-after-ms': '300', 'request-id': 'req_e2e_429' })
          .end(JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: 'e2e: rate limited, please retry' } }));
        return;
      }
      if (fault === 'refusal') {
        state.served.refusal++;
        writeSse(res, '', { stopReason: 'refusal', refusalCategory: 'cyber', outputTokens: 5 });
        return;
      }

      // ── 依請求內容產生結構化輸出 ──
      let output;
      if (task === 'translation') {
        const allMissing = framework === 'holistic' && state.gapNext;
        if (allMissing) state.gapNext = false;
        output = translationOutput(framework, studentTexts(userText), allMissing);
      } else if (task === 'essay') {
        output = essayOutput(framework, studentTexts(userText)[0] ?? '');
      } else if (task === 'ocr') {
        output = ocrOutput();
      } else if (task === 'assist_ocr') {
        output = assistOcrOutput();
      } else if (task === 'assist_analyze') {
        output = assistItemOutput(ASSIST_LABELS);
      } else if (task === 'assist_followup') {
        output = assistFollowupOutput();
      } else if (task === 'assist_chat') {
        output = chatOutputE2E(userText);
      } else if (task === 'assist_zh_analyze') {
        output = userText.includes('composition guidance (國寫)') ? zhWritingOutputE2E() : zhChoiceOutput(userText);
      } else if (task === 'assist_zh_exemplar') {
        output = zhExemplarOutputE2E();
      } else if (task === 'assist_zh_followup') {
        output = zhFollowupOutput();
      } else if (task === 'assist_report') {
        output = assistReportOutput(userText);
      } else if (task === 'exemplar') {
        output = exemplarOutput(userText);
      } else {
        output = {};
      }
      state.served.ok++;
      const usage = task === 'assist_chat' && state.chatOutputTokens !== null ? { outputTokens: state.chatOutputTokens } : {};
      if (task === 'assist_chat') state.chatOutputTokens = null;
      writeSse(res, JSON.stringify(output), usage);
    } catch (err) {
      state.problems.push(`假 Anthropic 處理失敗：${err.message}`);
      res.writeHead(500, { 'content-type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'e2e fake failed' } }));
    }
  });
  const port = await listen(server);
  state.base = `http://127.0.0.1:${port}`;
  return { server, state };
}

// ───────────────────────── 假網站題目檔 ─────────────────────────

/** 假的網站題目檔（SITE_DATA_ORIGIN）：GET /data/<path>；其他路徑 404。記下每個請求的路徑。 */
async function startFakeSite(files) {
  const state = { requests: [], base: '' };
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    state.requests.push(`${req.method} ${url.pathname}`);
    const path = url.pathname.startsWith('/data/') ? url.pathname.slice('/data/'.length) : null;
    const body = req.method === 'GET' && path !== null ? files[decodeURIComponent(path)] : undefined;
    if (body === undefined) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  });
  const port = await listen(server);
  state.base = `http://127.0.0.1:${port}`;
  return { server, state };
}

// ───────────────────────── 子行程與清理 ─────────────────────────

const cleanupTasks = [];
/** 清理只跑一次；之後的呼叫拿到同一個 promise，等它真的做完（否則 Ctrl-C 時主流程可能先 exit，暫存目錄沒刪）。 */
let cleanupPromise = null;
/** 收到 Ctrl-C／SIGTERM。 */
let interrupted = false;
/** 還活著的子行程群組（exit 事件裡同步補刀用）。 */
const liveGroups = new Set();

function cleanup() {
  cleanupPromise ??= (async () => {
    for (const task of cleanupTasks.reverse()) {
      try {
        await task();
      } catch (err) {
        console.error(`清理時發生錯誤：${err.message}`);
      }
    }
  })();
  return cleanupPromise;
}

function killGroup(pid, signal) {
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F']);
    else process.kill(-pid, signal);
  } catch {
    // 已經結束（ESRCH）。
  }
}

function groupAlive(pid) {
  if (process.platform === 'win32') return false;
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    return false;
  }
}

process.on('exit', () => {
  for (const pid of liveGroups) killGroup(pid, 'SIGKILL');
});
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (interrupted) return;
    interrupted = true;
    console.error(`\n收到 ${sig}，正在關閉子行程…`);
    cleanup().finally(() => process.exit(130));
  });
}

/** wrangler 用的環境：不送統計、不讀 process.env 當機密、不帶 Cloudflare 帳號（本機模式用不到，也避免誤連正式帳號）。 */
function wranglerEnv() {
  const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'true', NO_COLOR: '1', FORCE_COLOR: '0' };
  for (const k of ['CLOUDFLARE_INCLUDE_PROCESS_ENV', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_KEY', 'CLOUDFLARE_EMAIL']) delete env[k];
  return env;
}

/** 跑一次 wrangler 指令（遷移、查詢），等它結束；失敗丟錯並附上輸出。 */
function runWrangler(args, label) {
  return new Promise((ok, fail) => {
    const child = spawn(process.execPath, [WRANGLER, ...args], { cwd: API_DIR, env: wranglerEnv(), stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    liveGroups.add(child.pid);
    const log = new RingLog(200);
    let stdout = '';
    child.stdout.on('data', (c) => {
      stdout += c.toString();
      log.push(c);
    });
    child.stderr.on('data', (c) => log.push(c));
    const timer = setTimeout(() => killGroup(child.pid, 'SIGKILL'), 120_000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      liveGroups.delete(child.pid);
      if (code === 0) ok({ stdout, all: log.all });
      else fail(new Error(`${label} 失敗（exit ${code}）：\n${log.tail(40)}`));
    });
  });
}

/** 啟動 wrangler dev（獨立的行程群組，結束時整組關掉，workerd 一起收）。 */
function startWranglerDev({ port, inspectorPort, persistDir, envFile, vars }) {
  const args = [
    WRANGLER,
    'dev',
    '--local',
    '--ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--inspector-port',
    String(inspectorPort),
    '--persist-to',
    persistDir,
    '--env-file',
    envFile,
    '--show-interactive-dev-session=false',
    '--log-level',
    'log',
    ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`]),
  ];
  const child = spawn(process.execPath, args, { cwd: API_DIR, env: wranglerEnv(), stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
  liveGroups.add(child.pid);
  const log = new RingLog();
  child.stdout.on('data', (c) => log.push(c));
  child.stderr.on('data', (c) => log.push(c));
  const exited = new Promise((r) => child.once('exit', (code, signal) => r({ code, signal })));
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      killGroup(child.pid, 'SIGTERM');
      const result = await Promise.race([exited, sleep(10_000).then(() => null)]);
      if (result === null) {
        killGroup(child.pid, 'SIGKILL');
        await Promise.race([exited, sleep(5_000)]);
      }
    }
    // wrangler 結束後，群組裡若還有 workerd 之類的殘留也一起收掉。
    for (let i = 0; i < 20 && groupAlive(child.pid); i++) {
      killGroup(child.pid, i < 10 ? 'SIGTERM' : 'SIGKILL');
      await sleep(200);
    }
    liveGroups.delete(child.pid);
    return !groupAlive(child.pid);
  };
  return { child, log, exited, stop };
}

async function waitForHealth(base, dev, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (dev.child.exitCode !== null) throw new Error(`wrangler dev 提早結束（exit ${dev.child.exitCode}）：\n${dev.log.tail(60)}`);
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return (await res.json()).version;
    } catch {
      // 還沒起來
    }
    await sleep(300);
  }
  throw new Error(`等待 wrangler dev 啟動逾時：\n${dev.log.tail(60)}`);
}

// ───────────────────────── 步驟紀錄 ─────────────────────────

const results = [];

async function step(name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    const ms = Date.now() - t0;
    results.push({ name, ok: true, detail: detail ?? '', ms });
    console.log(`[通過] ${name}${detail ? `：${detail}` : ''}（${ms} ms）`);
  } catch (err) {
    results.push({ name, ok: false, detail: err.message, ms: Date.now() - t0 });
    console.log(`[失敗] ${name}：${err.message}`);
    throw err;
  }
}

// ───────────────────────── 主流程 ─────────────────────────

async function main() {
  const t0 = Date.now();
  console.log('== 本機端對端測試（wrangler dev＋假 Google＋假 Anthropic＋假網站題目檔）==');

  // 題目庫（Worker 打包用；和 npm 的 predev 一樣）。
  const prompts = spawnSync(process.execPath, ['scripts/build-writing-prompts.mjs'], { cwd: API_DIR, encoding: 'utf8' });
  if (prompts.status !== 0) throw new Error(`產生題目庫失敗：${prompts.stderr || prompts.stdout}`);
  // 學習報告的目標資料（和 npm 的 predev 一樣）。
  const targets = spawnSync(process.execPath, ['scripts/build-assist-data.mjs'], { cwd: API_DIR, encoding: 'utf8' });
  if (targets.status !== 0) throw new Error(`產生報告的目標資料失敗：${targets.stderr || targets.stdout}`);

  // 每次執行都用新的隨機機密（假的；只寫進權限 600 的暫存 env 檔，不出現在指令列與輸出）。
  const secrets = {
    GOOGLE_CLIENT_ID: `e2e-${randomBytes(6).toString('hex')}.apps.googleusercontent.com`,
    GOOGLE_CLIENT_SECRET: `e2e-google-${randomBytes(18).toString('base64url')}`,
    SESSION_SECRET: randomBytes(48).toString('base64url'),
    LEDGER_SALT: randomBytes(32).toString('base64url'),
    ANTHROPIC_API_KEY: `sk-ant-e2e-${randomBytes(24).toString('base64url')}`,
    ADMIN_EMAIL: ADMIN.email,
  };

  const tmp = mkdtempSync(join(tmpdir(), 'gsat-local-e2e-'));
  cleanupTasks.push(async () => rmSync(tmp, { recursive: true, force: true }));
  const persistDir = join(tmp, 'state');
  const envFile = join(tmp, 'e2e.env');

  const google = await startFakeGoogle({ clientId: secrets.GOOGLE_CLIENT_ID, clientSecret: secrets.GOOGLE_CLIENT_SECRET });
  cleanupTasks.push(() => closeServer(google.server));
  const anthropic = await startFakeAnthropic({ apiKey: secrets.ANTHROPIC_API_KEY });
  cleanupTasks.push(() => closeServer(anthropic.server));
  const site = await startFakeSite({ [`bank/groups/${ASSIST_WB_REF}.json`]: ASSIST_WB_GROUP, ...ASSIST_INDEX_FILES, ...CHAT_SITE_FILES, ...TUTOR_SITE_FILES });
  cleanupTasks.push(() => closeServer(site.server));
  for (const s of [ADMIN.email, ADMIN.name, STUDENT.email, STUDENT.name, STUDENT.nickname]) anthropic.state.forbidden.add(s);

  const port = await freePort();
  const inspectorPort = await freePort();
  const BASE = `http://127.0.0.1:${port}`;

  writeFileSync(envFile, Object.entries(secrets).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 });
  chmodSync(envFile, 0o600);
  // env 檔只在 wrangler 啟動時讀；起來之後就刪（清理時也會連同暫存目錄再刪一次）。
  const removeEnvFile = () => rmSync(envFile, { force: true });
  cleanupTasks.push(async () => removeEnvFile());

  // 自訂作文題目、學習助手與作文範文跟著 wrangler.toml 的開關（wrangler dev 讀同一份 [vars]）。作文範文是 off（緊急關閉）時
  // 用 --var 改成 admin，由管理員帳號跑完整段流程；/api/features 照樣沒有 essayExemplars（admin 模式不公開）。
  const wranglerToml = readFileSync(join(API_DIR, 'wrangler.toml'), 'utf8');
  const exemplarsToml = exemplarsMode(exemplarsVarFrom(wranglerToml));
  const exemplarsOn = exemplarsToml === 'on';
  const exemplarsVar = exemplarsToml === 'off' ? { AI_ESSAY_EXEMPLARS: 'admin' } : {};
  anthropic.state.forbidden.add(EXEMPLAR_CUSTOM_EMAIL);
  // 學習助手國文：AI_ASSISTANT_SUBJECTS 是 off（緊急關閉）時用 --var 改成 admin，由管理員帳號跑國文的流程；
  // /api/features 只在 on 時有 assistantSubjects（同 /api/features 的其他預覽）。
  const subjectsToml = subjectsVarsFrom(wranglerToml);
  const zhToml = subjectsMode(subjectsToml.subjects);
  const subjectsVar = zhToml === 'off' ? { AI_ASSISTANT_SUBJECTS: 'admin' } : {};
  // 國寫範文：AI_ZH_EXEMPLAR 是 off（程式預設、緊急關閉）時用 --var 改成 admin，由管理員帳號跑；/api/features 只在 on 時有 exemplar。
  const zhExemplarToml = zhExemplarMode(zhExemplarVarFrom(wranglerToml));
  const zhExemplarVar = zhExemplarToml === 'off' ? { AI_ZH_EXEMPLAR: 'admin' } : {};
  // 學習聊天：AI_CHAT 是 off（緊急關閉）時用 --var 改成 admin，由管理員帳號跑。
  const chatVar = chatMode(chatVarFrom(wranglerToml)) === 'off' ? { AI_CHAT: 'admin' } : {};

  // 聊天讀單元題：AI_TUTOR 是 off 時同樣改成 admin。進度同步：正式站在站主同意隱私文字之前是 off，這裡一律改成 on，讓學生帳號跑完整段
  // （寫入、隔離、匯出、刪帳號）；所以 /api/features 一定有 tutorSync。
  const tutorToml = chatMode(tutorVarsFrom(wranglerToml).tutor);
  const tutorVar = { TUTOR_SYNC: 'on', ...(tutorToml === 'off' ? { AI_TUTOR: 'admin' } : {}) };

  const chatOn = chatMode(chatVarFrom(wranglerToml)) === 'on';
  /** 對學生開放聊天時多跑的部分：任務數、點數（作文批改 1 篇）、退還、學生自己的任務、留下的管理員對話、多一份作文。 */
  const CHAT_OPEN = chatOn ? { ops: 5, points: POINTS.essay_grade, refunds: 1, studentOps: 3, turns: 1, submissions: 1 } : { ops: 0, points: 0, refunds: 0, studentOps: 0, turns: 0, submissions: 0 };

  let dev = null;
  try {
    await step('套用本機遷移（全新的暫存 D1）', async () => {
      const { all: out } = await runWrangler(['d1', 'migrations', 'apply', 'gsat-english', '--local', '--persist-to', persistDir], 'wrangler d1 migrations apply');
      check(out.includes('0001_init.sql') && out.includes('0002_ai_photo_temp.sql') && out.includes('0006_tutor.sql'), '遷移輸出沒有 0001、0002、0006');
      return '0001_init.sql … 0006_tutor.sql';
    });

    await step('啟動 wrangler dev（本機 D1＋Queue，機密走暫存 env 檔）', async () => {
      dev = startWranglerDev({
        port,
        inspectorPort,
        persistDir,
        envFile,
        vars: {
          APP_ORIGIN: BASE,
          ALLOWED_ORIGINS: BASE,
          GOOGLE_OAUTH_AUTH_URL: `${google.state.base}/auth`,
          GOOGLE_TOKEN_URL: `${google.state.base}/token`,
          GOOGLE_USERINFO_URL: `${google.state.base}/userinfo`,
          ANTHROPIC_BASE_URL: anthropic.state.base,
          SITE_DATA_ORIGIN: site.state.base,
          ...exemplarsVar,
          ...subjectsVar,
          ...zhExemplarVar,
          ...chatVar,
          ...tutorVar,
        },
      });
      cleanupTasks.push(async () => {
        const gone = await dev.stop();
        if (!gone) console.error('警告：wrangler dev 的行程群組沒有完全結束');
      });
      const version = await waitForHealth(BASE, dev);
      removeEnvFile();
      check(!dev.log.all.includes('.dev.vars'), 'wrangler dev 讀了 .dev.vars');
      return `${BASE}（API ${version}）`;
    });

    const S = {};
    const admin = new CookieJar();
    const student = new CookieJar();

    // 自訂作文題目與學習助手跟著 wrangler.toml 的 AI_CUSTOM_ESSAY、AI_ASSISTANT、AI_ASSISTANT_PHOTO（wrangler dev 讀同一份 [vars]）。
    const customEssay = customEssayExpected(customEssayVarFrom(wranglerToml));
    const assistantVars = assistantVarsFrom(wranglerToml);
    const assistantOn = assistantMode(assistantVars.assistant) === 'on';
    const assistantPhotoOn = assistantOn && assistantMode(assistantVars.photo) === 'on';
    const zhOn = assistantOn && zhToml === 'on';
    const zhPhotoOn = zhOn && assistantPhotoOn && subjectsMode(subjectsToml.photo) === 'on';
    await step(
      `GET /api/features：登入、AI、OCR 都已啟用，自訂作文題目${customEssay ? '已啟用' : '未啟用'}、學習助手${assistantOn ? `已開放（拍照${assistantPhotoOn ? '也開放' : '未開放'}）` : '不公開'}、作文範文${exemplarsOn ? '已開放' : '不公開'}、國文${zhOn ? '已開放' : '不公開'}（照 wrangler.toml）`,
      async () => {
        const r = await http(BASE, 'GET', '/api/features');
        expectStatus(r, 200, 'features');
        const expected = {
          auth: true,
          ai: true,
          ocr: true,
          aiPaused: false,
          customEssay,
          ...(assistantOn ? { assistant: true } : {}),
          ...(assistantPhotoOn ? { assistantPhoto: true } : {}),
          ...(exemplarsOn ? { essayExemplars: true } : {}),
          ...(chatOn ? { chat: true } : {}),
          ...(chatOn && tutorToml === 'on' ? { tutor: true } : {}),
          tutorSync: true,
          ...(zhOn ? { assistantSubjects: [{ subject: 'chinese', photo: zhPhotoOn, ...(zhExemplarToml === 'on' ? { exemplar: true } : {}) }] } : {}),
        };
        same(r.json, expected, 'features');
      },
    );

    await step('GET／POST /auth/probe：多個 Set-Cookie 原樣轉送、1.25 MB 本體、延遲回應（ARCHITECTURE §4.3）', async () => {
      const jar = new CookieJar();
      const set = await http(BASE, 'GET', '/auth/probe?set=1', { jar });
      expectStatus(set, 200, '/auth/probe?set=1');
      same(set.headers.getSetCookie().length, 2, 'Set-Cookie 標頭數');
      const read = await http(BASE, 'GET', '/auth/probe', { jar });
      same(read.json, { probe: true, cookies: { a: true, b: true } }, '讀回兩個測試 cookie');
      const body = new Uint8Array(1_250_000).fill(0x2a);
      const post = await http(BASE, 'POST', '/auth/probe', { headers: { 'Content-Type': 'application/octet-stream' }, raw: body });
      same(post.json, { probe: true, bytes: body.length }, 'POST 本體位元組數');
      const t = Date.now();
      const delayed = await http(BASE, 'GET', '/auth/probe?delay=1');
      same(delayed.json, { probe: true, delayed_seconds: 1 }, 'delay=1');
      check(Date.now() - t >= 950, '延遲回應太早回來');
      const clear = await http(BASE, 'GET', '/auth/probe?clear=1', { jar });
      expectStatus(clear, 200, '/auth/probe?clear=1');
      check(!jar.get('__Host-gsat_probe_a') && !jar.get('__Host-gsat_probe_b'), '清除測試 cookie');
      return '兩個 __Host- cookie 都讀回、1,250,000 bytes、delay 1 秒';
    });

    /** 完整的 Google 登入：start → 假 Google 授權頁 → callback。 */
    async function googleLogin(jar, who, next) {
      const start = await http(BASE, 'GET', `/auth/google/start?next=${encodeURIComponent(next)}`, { jar });
      expectStatus(start, 302, '/auth/google/start');
      const auth = new URL(start.headers.get('location'));
      check(`${auth.origin}${auth.pathname}` === `${google.state.base}/auth`, `start 沒有轉到 GOOGLE_OAUTH_AUTH_URL（${auth.origin}${auth.pathname}）`);
      check(auth.searchParams.get('redirect_uri') === `${BASE}/auth/google/callback`, `redirect_uri=${auth.searchParams.get('redirect_uri')}`);
      check(jar.get('__Host-gsat_oauth'), '沒有種 __Host-gsat_oauth nonce cookie');
      auth.searchParams.set('e2e_email', who.email);
      auth.searchParams.set('e2e_name', who.name);
      const consent = await fetch(auth, { redirect: 'manual' });
      check(consent.status === 302, `假 Google 授權頁回 ${consent.status}：${google.state.problems.join('；')}`);
      const cb = new URL(consent.headers.get('location'));
      check(`${cb.origin}${cb.pathname}` === `${BASE}/auth/google/callback`, '假 Google 沒有跳回 Worker 的回呼網址');
      const callback = await http(BASE, 'GET', `${cb.pathname}${cb.search}`, { jar });
      expectStatus(callback, 200, '/auth/google/callback');
      check((callback.headers.get('content-security-policy') ?? '').includes("default-src 'none'"), '回呼頁沒有嚴格 CSP');
      check(callback.text.includes(`url=${BASE}${next}`), `回呼頁沒有跳回 APP_ORIGIN＋next：${callback.text.slice(0, 300)}`);
      check(jar.get('__Host-gsat_sid'), '沒有種 __Host-gsat_sid session cookie');
      check(!jar.get('__Host-gsat_oauth'), 'nonce cookie 用過沒有清掉');
      // 同一個授權碼／state 再用一次要失敗（nonce 已用掉）。
      const replay = await http(BASE, 'GET', `${cb.pathname}${cb.search}`, { jar: jar.clone() });
      expectStatus(replay, 302, '重送回呼');
      check(replay.headers.get('location') === `${BASE}/account?auth_error=state`, `重送回呼應該是 auth_error=state，實際 ${replay.headers.get('location')}`);
    }

    // ── 管理員（ADMIN_EMAIL）──
    await step('管理員 Google 登入：/auth/google/start → 假 Google → /auth/google/callback', async () => {
      await googleLogin(admin, ADMIN, '/writing');
      return 'session cookie 已種、nonce 用一次就失效、重送回呼回 auth_error=state';
    });

    await step('GET /api/me：首次登入要先同意條款；需要登入的 API 回 403 consent_required', async () => {
      const me = await http(BASE, 'GET', '/api/me', { jar: admin });
      expectStatus(me, 200, '/api/me');
      check(me.json.user, '/api/me 沒有 user');
      same(me.json.pending_consents, ['privacy', 'terms'], 'pending_consents');
      same(me.json.onboarded, false, 'onboarded');
      same(me.json.user.display_name, ADMIN.name, 'Google 名稱（UTF-8）當預設暱稱');
      check(!('email' in me.json.user), '/api/me 不該回 email');
      S.versions = me.json.consent_versions;
      S.adminPublicId = me.json.user.id;
      anthropic.state.forbidden.add(S.adminPublicId);
      const quota = await http(BASE, 'GET', '/api/ai/quota', { jar: admin });
      expectError(quota, 403, 'consent_required', '同意前 /api/ai/quota');
      return `consent_versions=${JSON.stringify(S.versions)}`;
    });

    await step('POST /api/me/consents：同意隱私權說明與服務條款、填年齡區間', async () => {
      const r = await http(BASE, 'POST', '/api/me/consents', {
        jar: admin,
        json: {
          items: [
            { kind: 'privacy', version: S.versions.privacy, granted: true },
            { kind: 'terms', version: S.versions.terms, granted: true },
          ],
          age_band: '18plus',
        },
      });
      expectStatus(r, 200, 'consents');
      same(r.json.pending_consents, [], 'pending_consents');
      same(r.json.onboarded, true, 'onboarded');
    });

    await step('ADMIN_EMAIL 帳號自動成為管理員並核准 AI', async () => {
      const me = await http(BASE, 'GET', '/api/me', { jar: admin });
      same([me.json.user.role, me.json.user.ai_status, me.json.user.ai_tier], ['admin', 'approved', 'unlimited'], 'role／ai_status／ai_tier');
      same(me.json.pending_ai_consents, [], 'pending_ai_consents（管理員免）');
      const health = await http(BASE, 'GET', '/api/admin/health', { jar: admin });
      expectStatus(health, 200, '/api/admin/health');
      check(Object.values(health.json.config).every((v) => v === true), `設定不齊：${JSON.stringify(health.json.config)}`);
      check(health.json.migrations.ok, `遷移狀態：${JSON.stringify(health.json.migrations)}`);
      check(health.json.approvals_allowed, '§6.3 啟動檢查沒過');
      check(!JSON.stringify(health.json).includes(secrets.ANTHROPIC_API_KEY.slice(0, 12)), 'health 回了機密');
      return `health：設定全為 true、遷移 ${health.json.migrations.applied.join('＋')}、名額 ${health.json.ai.approval_cap}`;
    });

    // ── 中譯英（排一次 429：SDK 自動重試）──
    await step('建立中譯英提交（POST /api/submissions）', async () => {
      const r = await http(BASE, 'POST', '/api/submissions', {
        jar: admin,
        json: {
          kind: 'translation',
          group_id: TRANSLATION_GROUP,
          body: { items: TRANSLATION_ANSWER.map((text, i) => ({ item_id: `${TRANSLATION_GROUP}#中譯英${i + 1}`, text })) },
        },
      });
      expectStatus(r, 201, 'POST /api/submissions');
      same(r.json.status, 'draft', 'status');
      S.translationId = r.json.id;
      return `id=${S.translationId}`;
    });

    async function waitFor(jar, id, statuses, timeoutMs = 90_000) {
      const deadline = Date.now() + timeoutMs;
      let last = null;
      while (Date.now() < deadline) {
        const r = await http(BASE, 'GET', `/api/submissions/${id}`, { jar });
        expectStatus(r, 200, '輪詢提交');
        last = r.json;
        if (statuses.includes(last.status)) return last;
        if (last.status === 'failed') throw new Error(`提交變成 failed（failure=${last.failure}）`);
        await sleep(300);
      }
      throw new Error(`等待提交變成 ${statuses.join('／')} 逾時（最後 ${last?.status}）\n${dev.log.tail(40)}`);
    }

    await step('POST /api/ai/translation-grade → 202（假 Anthropic 先回一次 429）', async () => {
      anthropic.state.faults.push({ task: 'translation', kind: '429' });
      const r = await http(BASE, 'POST', '/api/ai/translation-grade', { jar: admin, json: { submission_id: S.translationId } });
      expectStatus(r, 202, 'translation-grade');
      same([r.json.submission_id, r.json.status], [S.translationId, 'queued'], 'AiTaskAccepted');
      S.translationOp = r.json.op_id;
      return `op_id=${S.translationOp}`;
    });

    await step('輪詢到 graded；分數由程式依規則計算（不是模型給的）', async () => {
      const sub = await waitFor(admin, S.translationId, ['graded']);
      const g = sub.grading;
      check(g && g.kind === 'translation', '沒有中譯英批改結果');
      same(anthropic.state.served.rate_limited, 1, '假 Anthropic 回過的 429 次數');
      same(g.raters.map((r) => [r.role, r.score]), [['primary', EXPECTED_TRANSLATION.analytic], ['second', EXPECTED_TRANSLATION.holistic]], '兩位評分者的程式分數');
      same([g.final_score, g.max_score, sub.final_score], [EXPECTED_TRANSLATION.final, 8, EXPECTED_TRANSLATION.final], '最後分數');
      same(g.sentence_scores, EXPECTED_TRANSLATION.sentences, '各句分數');
      same(g.third_rater_used, false, 'third_rater_used');
      const mech = g.errors.filter((e) => e.part === null).map((e) => [e.sentence_index, e.category, e.deducted]);
      same(mech, [[1, 'capitalization', 0.5], [1, 'punctuation', 0.5]], '程式判定的大小寫與標點');
      for (const e of g.errors) {
        if (e.part === null) continue;
        const text = TRANSLATION_ANSWER[e.sentence_index];
        same(text.slice(e.start, e.end), e.excerpt, `錯誤位置（${e.excerpt}）`);
      }
      const op = await http(BASE, 'GET', `/api/ai/ops/${S.translationOp}`, { jar: admin });
      same([op.json.status, op.json.points_charged, op.json.submission_status], ['settled', POINTS.translation_grade, 'graded'], 'ai_ops');
      return `第一位 ${g.raters[0].score}、第二位 ${g.raters[1].score} → ${g.final_score}／8（各句 ${g.sentence_scores.join('、')}）；429 由 SDK 重試後成功；扣 ${op.json.points_charged} 點`;
    });

    // ── 打字作文（排一次拒答：退點、failed；再送一次成功）──
    await step('建立打字作文提交', async () => {
      const r = await http(BASE, 'POST', '/api/submissions', { jar: admin, json: { kind: 'essay', group_id: ESSAY_GROUP, input_mode: 'typed', body: { text: TYPED_ESSAY } } });
      expectStatus(r, 201, 'POST /api/submissions（作文）');
      same([r.json.word_count, r.json.paragraphs], [126, 2], '字數與段數（程式算）');
      S.essayId = r.json.id;
      return `id=${S.essayId}、126 字、2 段`;
    });

    await step('POST /api/ai/essay-grade（假 Anthropic 拒答一次）→ failed、點數全退', async () => {
      anthropic.state.faults.push({ task: 'essay', kind: 'refusal' });
      const r = await http(BASE, 'POST', '/api/ai/essay-grade', { jar: admin, json: { submission_id: S.essayId } });
      expectStatus(r, 202, 'essay-grade');
      S.refusedOp = r.json.op_id;
      const sub = await waitFor(admin, S.essayId, ['failed']);
      same(sub.failure, 'refusal', 'failure');
      same(anthropic.state.served.refusal, 1, '假 Anthropic 回過的拒答次數');
      const op = await http(BASE, 'GET', `/api/ai/ops/${S.refusedOp}`, { jar: admin });
      same([op.json.status, op.json.points_charged, op.json.refund_reason], ['refunded', 0, 'refusal'], '拒答的 ai_ops');
      return `op ${S.refusedOp.slice(0, 8)}… refunded（refusal）、points_charged=0`;
    });

    await step('同一份作文再送一次 essay-grade → graded（AI 給的總分不採用）', async () => {
      const r = await http(BASE, 'POST', '/api/ai/essay-grade', { jar: admin, json: { submission_id: S.essayId } });
      expectStatus(r, 202, '重送 essay-grade');
      const sub = await waitFor(admin, S.essayId, ['graded']);
      const g = sub.grading;
      same(g.raters.map((x) => [x.role, x.total]), [['primary', EXPECTED_ESSAY.analytic], ['second', EXPECTED_ESSAY.holistic]], '兩位評分者的程式總分（第二位的 holistic_total=20 不採用）');
      same([g.final_score, g.band, sub.final_band], [EXPECTED_ESSAY.final, EXPECTED_ESSAY.band, EXPECTED_ESSAY.band], '最後分數與等級');
      same(Object.fromEntries(Object.entries(g.criteria).map(([k, v]) => [k, v.score])), EXPECTED_ESSAY.criteria, '四項平均');
      same([g.deductions, g.word_count, g.paragraphs, g.third_rater_used], [[], 126, 2, false], '扣分、字數、段數');
      const err = g.errors[0];
      check(err && TYPED_ESSAY.slice(err.start, err.end) === 'feel lonely after work', `錯誤位置由程式在原文找出：${JSON.stringify(err)}`);
      same(g.top_improvements.length, 3, 'top_improvements');
      return `第一位 ${g.raters[0].total}、第二位 ${g.raters[1].total} → ${g.final_score}／20（${g.band}）`;
    });

    // ── 手寫作文：照片 → OCR → 確認 → 批改 ──
    await step('建立手寫作文提交並上傳兩張照片（multipart，一次一張）', async () => {
      const r = await http(BASE, 'POST', '/api/submissions', { jar: admin, json: { kind: 'essay', group_id: ESSAY_GROUP, input_mode: 'photo' } });
      expectStatus(r, 201, 'POST /api/submissions（照片）');
      S.photoId = r.json.id;
      let photos = [];
      for (const ord of [1, 2]) {
        const jpeg = tinyJpeg(1200, 1600, 0x40 + ord);
        const form = new FormData();
        form.append('photo', new Blob([jpeg], { type: 'image/jpeg' }), `page${ord}.jpg`);
        const up = await http(BASE, 'POST', `/api/submissions/${S.photoId}/photos?ord=${ord}`, { jar: admin, raw: form });
        expectStatus(up, 200, `上傳照片 ord=${ord}`);
        photos = up.json.photos;
        const meta = photos.find((p) => p.ord === ord);
        check(meta && meta.bytes < jpeg.length, `照片 ${ord} 的中繼資料沒有被剝除（${meta?.bytes} ≥ ${jpeg.length}）`);
        same([meta.width, meta.height], [1200, 1600], `照片 ${ord} 的寬高`);
      }
      same(photos.map((p) => p.ord), [1, 2], '照片順序');
      return `id=${S.photoId}、照片 ${photos.map((p) => `${p.ord}:${p.bytes}B`).join('、')}`;
    });

    await step('POST /api/ai/essay-ocr → 輪詢到 ocr_ready（照片立即刪除）', async () => {
      const r = await http(BASE, 'POST', '/api/ai/essay-ocr', { jar: admin, json: { submission_id: S.photoId } });
      expectStatus(r, 202, 'essay-ocr');
      same(r.json.status, 'ocr_queued', 'status');
      S.ocrOp = r.json.op_id;
      const sub = await waitFor(admin, S.photoId, ['ocr_ready']);
      same(sub.ocr.text, OCR_TEXT, 'OCR 文字');
      same(sub.ocr.uncertain.map((u) => [OCR_TEXT.slice(u.start, u.end), u.candidates]), [['[[?]]', ['children', 'child']]], '看不清楚的位置與候選字');
      same(sub.photos, [], '辨識完照片要刪掉');
      const ocrReq = anthropic.state.requests.filter((x) => x.task === 'ocr');
      same([ocrReq.length, ocrReq[0]?.images, ocrReq[0]?.effort], [1, 2, 'low'], 'OCR 請求（張數、effort）');
      return `辨識 ${sub.ocr.text.split(/\s+/).length} 個片段、1 處 [[?]]、照片已刪`;
    });

    await step('PUT /api/submissions/{id}/confirm：還有 [[?]] 時 400，處理完 → confirmed', async () => {
      const edit = await http(BASE, 'PUT', `/api/submissions/${S.photoId}`, { jar: admin, json: { body: { text: CONFIRMED_TEXT } } });
      expectError(edit, 409, 'conflict', '照片模式確認前用 PUT 改文字');
      const bad = await http(BASE, 'PUT', `/api/submissions/${S.photoId}/confirm`, { jar: admin, json: { text: OCR_TEXT } });
      expectError(bad, 400, 'bad_request', '帶著 [[?]] 確認');
      const ok = await http(BASE, 'PUT', `/api/submissions/${S.photoId}/confirm`, { jar: admin, json: { text: CONFIRMED_TEXT } });
      expectStatus(ok, 200, 'confirm');
      same([ok.json.status, ok.json.paragraphs, typeof ok.json.ocr.confirmed_at], ['confirmed', 2, 'number'], 'confirmed');
      S.photoWords = ok.json.word_count;
      return `confirmed：${ok.json.word_count} 字、${ok.json.paragraphs} 段`;
    });

    await step('POST /api/ai/essay-grade（已確認的 OCR 文字）→ graded', async () => {
      const r = await http(BASE, 'POST', '/api/ai/essay-grade', { jar: admin, json: { submission_id: S.photoId } });
      expectStatus(r, 202, 'essay-grade（照片）');
      const sub = await waitFor(admin, S.photoId, ['graded']);
      same([sub.grading.final_score, sub.grading.band, sub.grading.deductions], [EXPECTED_ESSAY.final, EXPECTED_ESSAY.band, []], '照片作文的分數');
      const err = sub.grading.errors[0];
      check(err && CONFIRMED_TEXT.slice(err.start, err.end) === 'raise a dog instead', '照片作文的錯誤位置');
      return `${sub.grading.final_score}／20（${sub.grading.band}）`;
    });

    await step('GET /api/ai/quota：管理員扣點＝3＋7＋2＋7＝19（拒答那次全退）', async () => {
      const q = await http(BASE, 'GET', '/api/ai/quota', { jar: admin });
      expectStatus(q, 200, 'quota');
      const expected = POINTS.translation_grade + POINTS.essay_grade + POINTS.essay_ocr + POINTS.essay_grade;
      same([q.json.points.day_used, q.json.points.month_used], [expected, expected], '已用點數');
      same([q.json.essays.day_used, q.json.concurrent.active], [2, 0], '今日作文篇數（退還的不算）與進行中任務');
      check(q.json.points.day_limit >= 100_000_000, '管理員的上限應該是「不限」');
      // task_points 列出全部任務（含學習助手的四種與作文範文；AI_TASK_POINTS）。
      same(q.json.task_points, { ...POINTS, assist_ocr: 2, assist_analyze: 6, assist_followup: 3, assist_report: 10, essay_exemplars: EXEMPLAR_POINTS, assist_zh_exemplar: ZH_EXEMPLAR_POINTS, assist_chat: 0 }, 'task_points');
      return `day_used=${q.json.points.day_used}、essays=${q.json.essays.day_used}、上限 ${q.json.points.day_limit}（不限）`;
    });

    await step('後台全站暫停 → /api/features 的 aiPaused、AI 端點回 503 ai_paused → 恢復', async () => {
      const pause = await http(BASE, 'POST', '/api/admin/ai/pause', { jar: admin, json: { paused: true } });
      expectStatus(pause, 204, '暫停');
      const f = await http(BASE, 'GET', '/api/features');
      same(f.json.aiPaused, true, '暫停後的 aiPaused');
      const c = await http(BASE, 'POST', '/api/submissions', {
        jar: admin,
        json: { kind: 'translation', group_id: TRANSLATION_GROUP, body: { items: TRANSLATION_ANSWER.map((text, k) => ({ item_id: `${k + 1}`, text })) } },
      });
      expectStatus(c, 201, '暫停時建立提交（不受影響）');
      const r = await http(BASE, 'POST', '/api/ai/translation-grade', { jar: admin, json: { submission_id: c.json.id } });
      expectError(r, 503, 'ai_paused', '暫停時送批改');
      const resume = await http(BASE, 'POST', '/api/admin/ai/pause', { jar: admin, json: { paused: false } });
      expectStatus(resume, 204, '恢復');
      const f2 = await http(BASE, 'GET', '/api/features');
      same(f2.json.aiPaused, false, '恢復後的 aiPaused');
      const del = await http(BASE, 'DELETE', `/api/submissions/${c.json.id}`, { jar: admin });
      expectStatus(del, 204, '刪掉暫停時建立的草稿');
    });

    // ── 學習助手（AI_ASSISTANT 是 on 或 admin，管理員都能用）：建立案例 → 解析 → 追問 ──
    /** 輪詢學習助手的案例，直到 done(case) 成立。 */
    async function waitForCase(jar, id, done, timeoutMs = 90_000) {
      const until = Date.now() + timeoutMs;
      for (;;) {
        const r = await http(BASE, 'GET', `/api/assist/cases/${id}`, { jar });
        expectStatus(r, 200, 'GET /api/assist/cases/{id}');
        if (done(r.json)) return r.json;
        if (Date.now() > until) throw new Error(`案例逾時：status=${r.json.status}、turns=${JSON.stringify(r.json.turns.map((t) => [t.kind, t.status]))}`);
        await sleep(500);
      }
    }

    await step('學習助手：POST /api/assist/cases（本站題庫題；Worker 從 SITE_DATA_ORIGIN 讀題目檔、判定對錯）', async () => {
      const r = await http(BASE, 'POST', '/api/assist/cases', {
        jar: admin,
        json: { source: { source: 'bank', ref: ASSIST_WB_REF, labels: ASSIST_LABELS, answers: ASSIST_ANSWERS }, doubt_kinds: ['why_not_mine'] },
      });
      expectStatus(r, 201, '建立案例');
      same([r.json.source, r.json.kind, r.json.trust, r.json.status, r.json.verdict, r.json.item_count, r.json.wrong_count], ['bank', 'item', 'site', 'ready', 'wrong', 2, 2], '案例');
      same(r.json.question.targets.map((t) => [t.label, t.accepted, t.student_answer, t.verdict]), [['2', ['B'], 'F', 'wrong'], ['3', ['C'], 'E', 'wrong']], '程式判定的對錯');
      check(site.state.requests.includes(`GET /data/bank/groups/${ASSIST_WB_REF}.json`), `Worker 沒有向假網站讀題目檔：${site.state.requests.join('、')}`);
      const again = await http(BASE, 'POST', '/api/assist/cases', {
        jar: admin,
        json: { source: { source: 'bank', ref: ASSIST_WB_REF, labels: ASSIST_LABELS, answers: ASSIST_ANSWERS }, doubt_kinds: ['why_not_mine'] },
      });
      same([again.status, again.json.id], [200, r.json.id], '同一題同樣作答再建一次：回原本的案例');
      S.assistCase = r.json.id;
      return `${r.json.title}（${r.json.id.slice(0, 8)}…）`;
    });

    await step(`學習助手：POST …/analyze → 202（${ASSIST_POINTS.analyze} 點）→ 輪詢到 analyzed；答案用題目檔的、證據句在選文裡定位`, async () => {
      const r = await http(BASE, 'POST', `/api/assist/cases/${S.assistCase}/analyze`, { jar: admin, json: {} });
      expectStatus(r, 202, 'analyze');
      same([r.json.status, r.json.points], ['queued', ASSIST_POINTS.analyze], '送出解析');
      const c = await waitForCase(admin, S.assistCase, (x) => x.status === 'analyzed' || x.status === 'failed');
      same(c.status, 'analyzed', '案例狀態');
      const a = c.turns[0].analysis;
      same(a.items.map((it) => [it.label, it.answer_key]), [['2', { from: 'site', accepted: ['B'] }], ['3', { from: 'site', accepted: ['C'] }]], '答案用題目檔的');
      same(a.items[0].solution_steps[0].range?.where, 'passage', '證據句在選文裡找到位置');
      same([c.error_codes, a.cache_hit], [['word_form'], false], '錯因與快取');
      const op = await http(BASE, 'GET', `/api/ai/ops/${r.json.op_id}`, { jar: admin });
      same([op.json.status, op.json.points_charged], ['settled', ASSIST_POINTS.analyze], 'ai_ops');
      return `${a.items.length} 題的解析、扣 ${op.json.points_charged} 點`;
    });

    await step(`學習助手：POST …/followups（提示模式，${ASSIST_POINTS.followup} 點）→ 回覆以請求的模式為準、錯因併進案例`, async () => {
      const r = await http(BASE, 'POST', `/api/assist/cases/${S.assistCase}/followups`, { jar: admin, json: { text: ASSIST_FOLLOWUP_TEXT, mode: 'hint', label: '2' } });
      expectStatus(r, 202, 'followups');
      same(r.json.points, ASSIST_POINTS.followup, '追問點數');
      const c = await waitForCase(admin, S.assistCase, (x) => x.turns.some((t) => t.kind === 'followup' && (t.status === 'done' || t.status === 'failed')));
      const turn = c.turns.find((t) => t.kind === 'followup');
      same([turn.status, turn.reply?.mode_used, c.followups], ['done', 'hint', 1], '追問');
      same(c.error_codes, ['word_form', 'collocation'], '追問發現的錯因併進案例');
      const list = await http(BASE, 'GET', '/api/assist/cases', { jar: admin });
      same(list.json.cases.map((x) => x.id), [S.assistCase], '案例列表');
      return `回覆 ${turn.reply.reply_zh.length} 字；案例錯因 ${c.error_codes.join('、')}`;
    });

    // ── 學習聊天（AI_CHAT 是 on 或 admin）：0 點；候選由 Worker 挑、AI 只選代號 ──
    /** 輪詢一段對話，直到第 seq 則完成或失敗。 */
    async function waitForReply(jar, id, seq) {
      const until = Date.now() + 90_000;
      for (;;) {
        const r = await http(BASE, 'GET', `/api/chat/threads/${id}`, { jar });
        expectStatus(r, 200, 'GET /api/chat/threads/{id}');
        const m = r.json.messages.find((x) => x.seq === seq);
        if (m && (m.status === 'done' || m.status === 'failed')) return m;
        if (Date.now() > until) throw new Error(`聊天逾時：${JSON.stringify(r.json.messages.map((x) => [x.seq, x.status]))}`);
        await sleep(500);
      }
    }

    await step('學習聊天：要一題 → AI 附候選裡的題目 → 帶作答再問 → 0 點、額度沒動 → 刪除', async () => {
      const before = (await http(BASE, 'GET', '/api/ai/quota', { jar: admin })).json;
      same(before.chat, { budget_available: true }, '聊天額度');
      const lost = await http(BASE, 'POST', '/api/chat/threads', { jar: admin, json: { text: '這題怎麼想？', mode: 'guide', subject: 'english', about: { ref: 'bank:ai.vo.e2e999@1#1', choice: null } } });
      expectError(lost, 409, 'assist_source_unavailable', '附的題目讀不到');
      const r = await http(BASE, 'POST', '/api/chat/threads', { jar: admin, json: { text: CHAT_TEXT, mode: 'explain', subject: 'english' } });
      expectStatus(r, 202, '開新對話');
      same(r.json.points, 0, '聊天的點數');
      const first = await waitForReply(admin, r.json.thread_id, 1);
      same([first.status, first.reply?.item_ref, first.reply?.links], ['done', CHAT_ITEM, ['vocabulary']], '第一則回覆');
      const about = { ref: CHAT_ITEM, choice: 'C' };
      const next = await http(BASE, 'POST', `/api/chat/threads/${r.json.thread_id}/messages`, { jar: admin, json: { text: '為什麼不是我選的？', mode: 'explain', subject: 'english', about, weak: [{ section: 'vocabulary', total: 10, wrong: 4 }] } });
      expectStatus(next, 202, '接著問');
      const second = await waitForReply(admin, r.json.thread_id, 2);
      same([second.status, second.about, second.reply?.item_ref], ['done', about, undefined], '第二則回覆（出過的題目不再附）');
      same(anthropic.state.chats, [{ about: false, candidates: true, weak: false }, { about: true, candidates: false, weak: true }], '兩次請求附的站內資料（第一次只有候選、第二次是學生附的題目與錯題次數）');
      const after = (await http(BASE, 'GET', '/api/ai/quota', { jar: admin })).json;
      same(after.points, before.points, '點數沒有變');
      const del = await http(BASE, 'DELETE', `/api/chat/threads/${r.json.thread_id}`, { jar: admin });
      expectStatus(del, 204, '刪除對話');
      return `附題 ${first.reply.item_ref}；2 則 0 點`;
    });

    await step('學習聊天讀單元題：多選送 answer → AI 收到題目與答案、對話看得到選了什麼；讀不到的單元題 409', async () => {
      const about = { ref: TUTOR_REF, choice: null, answer: ['2', '1'] };
      const lost = await http(BASE, 'POST', '/api/chat/threads', { jar: admin, json: { text: '為什麼？', mode: 'explain', subject: 'math', about: { ref: 'unit:ma.exp_log.z99#1', choice: null } } });
      expectError(lost, 409, 'assist_source_unavailable', '沒有這一題');
      const r = await http(BASE, 'POST', '/api/chat/threads', { jar: admin, json: { text: '為什麼第二個不對？', mode: 'explain', subject: 'math', about } });
      expectStatus(r, 202, '送出單元題');
      same(r.json.points, 0, '點數');
      const m = await waitForReply(admin, r.json.thread_id, 1);
      same([m.status, m.about, m.reply?.item_ref], ['done', { ...about, answer: ['1', '2'] }, undefined], '回覆');
      same(anthropic.state.chats.at(-1), { about: true, candidates: false, weak: false }, '只附學生問的那一題');
      expectStatus(await http(BASE, 'DELETE', `/api/chat/threads/${r.json.thread_id}`, { jar: admin }), 204, '刪除對話');
      return `${TUTOR_REF}，選 1、2`;
    });

    // ── 學習助手的拍照（AI_ASSISTANT_PHOTO 是 on 或 admin）：空案例 → 照片 → 轉錄 → 確認（WP-A3）──
    await step('學習助手拍照：建立空案例 → 上傳照片（multipart）→ POST …/ocr（2 點）→ 輪詢到 ocr_ready（照片已刪、個資已遮）', async () => {
      const r = await http(BASE, 'POST', '/api/assist/cases', { jar: admin, json: { source: { source: 'photo' }, hint_first: true } });
      expectStatus(r, 201, '建立拍照案例');
      same([r.json.source, r.json.status, r.json.question], ['photo', 'draft', null], '拍照案例');
      S.photoCase = r.json.id;
      const jpeg = tinyJpeg(1200, 1600, 0x51);
      const form = new FormData();
      form.append('photo', new Blob([jpeg], { type: 'image/jpeg' }), 'question.jpg');
      const up = await http(BASE, 'POST', `/api/assist/cases/${S.photoCase}/photos?ord=1`, { jar: admin, raw: form });
      expectStatus(up, 200, '上傳題目照片');
      check(up.json.photos.length === 1 && up.json.photos[0].bytes < jpeg.length, '題目照片的中繼資料沒有被剝除');
      const o = await http(BASE, 'POST', `/api/assist/cases/${S.photoCase}/ocr`, { jar: admin, json: {} });
      expectStatus(o, 202, 'ocr');
      same(o.json.points, ASSIST_POINTS.ocr, '轉錄點數');
      const c = await waitForCase(admin, S.photoCase, (x) => x.status === 'ocr_ready' || (x.pending === null && x.status === 'draft'));
      same(c.status, 'ocr_ready', '案例狀態');
      const ocr = c.turns[0].ocr;
      same(ocr.blocks.map((b) => [b.kind, b.label, b.hidden]), [['instructions', null, null], ['passage', null, null], ['question', '7', null], ['options', '7', null]], '轉錄區塊');
      same(ocr.blocks[0].text, '整合測試講義 姓名:［已隱藏］', '「姓名：」欄位已遮');
      same(ocr.blocks[1].unclear, [{ candidates: ['spring', 'string'] }], '看不清的候選字');
      const op = await http(BASE, 'GET', `/api/ai/ops/${o.json.op_id}`, { jar: admin });
      same([op.json.status, op.json.points_charged], ['settled', ASSIST_POINTS.ocr], 'ai_ops');
      const req = anthropic.state.requests.filter((x) => x.task === 'assist_ocr');
      same([req.length, req[0]?.images, req[0]?.effort], [1, 1, 'low'], '轉錄請求（張數、effort）');
      return `${ocr.blocks.length} 個區塊、1 處 [[?]]、照片已刪`;
    });

    await step('學習助手拍照：PUT …/question（要問的題還有 [[?]] 時 400；其他區塊換成 [unclear]）→ ready，轉錄文字只留統計', async () => {
      const blocks = ASSIST_OCR_BLOCKS.map((b) => ({ kind: b.kind, label: b.label === '' ? null : b.label, text: b.text }));
      const bad = await http(BASE, 'PUT', `/api/assist/cases/${S.photoCase}/question`, {
        jar: admin,
        json: { question: { blocks: blocks.map((b, i) => (i === 2 ? { ...b, text: 'What did Mina [[?]] for the race?' } : b)), target_labels: ['7'], student_answer: 'B' } },
      });
      expectError(bad, 400, 'assist_input_invalid', '要問的題還有 [[?]]');
      same(bad.json.error.reason, 'unresolved_target', '拒收原因');
      const ok = await http(BASE, 'PUT', `/api/assist/cases/${S.photoCase}/question`, { jar: admin, json: { question: { blocks, target_labels: ['7'], student_answer: 'B' } } });
      expectStatus(ok, 200, '確認轉錄');
      same([ok.json.status, ok.json.question.origin_label, ok.json.question.blocks[1].text], ['ready', '你拍的題目', ASSIST_OCR_PASSAGE.replace('[[?]]', '[unclear]')], '確認後的題目');
      same(ok.json.turns[0].ocr.blocks, [], '轉錄文字已清掉');
      same(ok.json.turns[0].ocr.stats, { blocks: 4, unresolved: 1, edited: 0, unclear_kept: 1 }, '只留統計');
      return ok.json.title;
    });

    // ── 學習報告（WP-C）：數字由程式算、AI 只寫分析與菜單；每週份量由程式依骨架排 ──
    await step(`學習報告：POST /api/assist/reports → 202（${ASSIST_REPORT_POINTS} 點）→ 輪詢到 done；數字來自 facts、預測句被拿掉、候選由伺服器重建`, async () => {
      // 考試日放在 10 週後（台灣日期），骨架一定有模考衝刺與考前調整週。
      const examDate = new Date(Date.now() + 8 * 3_600_000 + 70 * 86_400_000).toISOString().slice(0, 10);
      const row = (section, src, n, correct) => ({ section, src, n, correct, first_n: n, first_correct: correct, recent_n: 0, recent_correct: 0, hinted: 0, unanswered: 0 });
      const summary = {
        v: 2,
        generated_at: new Date().toISOString(),
        range_days: 90,
        sections: [row('reading', 'official', 30, 15), row('word_bank', 'bank:advanced', 10, 4)],
        skills: [{ code: 'tp:collocation', n: 8, correct: 3, first_n: 6, first_correct: 2 }],
        traps: [],
        bank_groups: [],
        mocks: [],
        vocab: { mistakes: 0, by_level: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 }, top: [], srs: null },
        behaviour: { marked: 0, revealed: 0, fast_wrong: null },
        plan_progress: null,
        coverage: { outcomes: 40, first_at: null, devices_note: 'this_device' },
      };
      const r = await http(BASE, 'POST', '/api/assist/reports', {
        jar: admin,
        json: { summary, target: { standard: 'front' }, weekly: '2to4', school_exam_dates: [], exam_date: examDate, feedback: ASSIST_REPORT_FEEDBACK, candidates: [ASSIST_WB_REF, 'exam:gsat-115'] },
      });
      expectStatus(r, 202, '建立報告');
      same([r.json.version, r.json.status, r.json.points], [1, 'queued', ASSIST_REPORT_POINTS], '送出報告');
      const until = Date.now() + 90_000;
      let d;
      for (;;) {
        d = await http(BASE, 'GET', `/api/assist/reports/${r.json.report_id}`, { jar: admin });
        expectStatus(d, 200, 'GET /api/assist/reports/{id}');
        if (d.json.status === 'done' || d.json.status === 'failed') break;
        if (Date.now() > until) throw new Error(`報告逾時：status=${d.json.status}`);
        await sleep(500);
      }
      same([d.json.status, d.json.failure, d.json.target_level, d.json.facts.target.level], ['done', null, 11, 11], '報告狀態與目標');
      const rep = d.json.report;
      check(!rep.overview_zh.includes('13 級分'), '預測級分的句子沒有被拿掉');
      check(rep.notices.some((n) => n.kind === 'prediction_removed' && n.field === 'overview_zh'), 'notices 沒有記下拿掉的預測句');
      same(rep.recommendations.map((x) => [x.ref, x.candidate.title]), [[ASSIST_WB_REF, '文意選填・進階練習・二手腳踏車']], '推薦（候選由伺服器重建）');
      same(rep.error_patterns[0].cases.map((c) => c.id), [S.assistCase], '代表案例的短代號對回案例 id');
      same(rep.phases.map((p) => p.phase_id), rep.plan.skeleton.phases.map((p) => p.id), '階段依骨架');
      const weeks = rep.plan.weeks;
      check(weeks.length === rep.plan.skeleton.total_weeks, `逐週份量 ${weeks.length} 週，骨架 ${rep.plan.skeleton.total_weeks} 週`);
      for (const w of weeks) {
        check(w.planned === w.items.reduce((sum, i) => sum + i.minutes, 0), `第 ${w.week} 週的預計分鐘數不是各項加總`);
        if (!w.notes.includes('over_budget')) check(w.planned <= w.budget, `第 ${w.week} 週超過預算`);
      }
      same(weeks.filter((w) => w.items.some((i) => i.kind === 'mock_exam')).map((w) => w.week), rep.plan.skeleton.mock_weeks, '模考錨點');
      const op = await http(BASE, 'GET', `/api/ai/ops/${r.json.op_id}`, { jar: admin });
      same([op.json.status, op.json.points_charged], ['settled', ASSIST_REPORT_POINTS], 'ai_ops');
      const list = await http(BASE, 'GET', '/api/assist/reports', { jar: admin });
      same(list.json.reports.map((x) => [x.id, x.version, x.status]), [[r.json.report_id, 1, 'done']], '報告列表');
      check(site.state.requests.includes('GET /data/bank/index.json') && site.state.requests.includes('GET /data/exams/index.json'), 'Worker 沒有向假網站讀索引');
      S.report = r.json.report_id;
      return `${weeks.length} 週、模考 ${rep.plan.skeleton.mock_weeks.length} 次、扣 ${op.json.points_charged} 點`;
    });

    // ── 學習助手國文（docs/design/assistant-subjects.md §11.1）：管理員帳號（on 或 admin 模式都能用）──
    await step(`學習助手國文：/api/me ${zhOn ? '沒有國文預覽（on）' : '的 assistant_preview 有國文（admin 模式只給管理員）'}；貼上字形題 → POST /api/assist/cases → ready（zh_choice）`, async () => {
      const me = await http(BASE, 'GET', '/api/me', { jar: admin });
      if (!zhOn) same(me.json.assistant_preview?.subjects?.map((x) => x.subject), ['chinese'], '/api/me 的 assistant_preview.subjects');
      const r = await http(BASE, 'POST', '/api/assist/cases', {
        jar: admin,
        json: { source: { source: 'typed', subject: 'chinese', question: { blocks: [{ kind: 'question', label: null, text: ZH_FORM_QUESTION }], target_labels: [], student_answer: 'A' } } },
      });
      expectStatus(r, 201, '建立國文案例');
      same([r.json.subject, r.json.kind, r.json.status, r.json.item_count], ['chinese', 'zh_choice', 'ready', 1], '國文案例');
      same(r.json.question.targets.map((t) => [t.label, t.choice_mode, t.student_answer]), [['', 'single', 'A']], '要問的題（沒有題號、單選、學生選 A）');
      S.zhCase = r.json.id;
      return `${r.json.title}（${r.json.id.slice(0, 8)}…）`;
    });

    await step(`學習助手國文：POST …/analyze → 202（${ZH_POINTS.analyze} 點）→ 輪詢到 analyzed；結算寫回題型、判定與答錯題數`, async () => {
      const r = await http(BASE, 'POST', `/api/assist/cases/${S.zhCase}/analyze`, { jar: admin, json: {} });
      expectStatus(r, 202, '國文 analyze');
      same([r.json.status, r.json.points], ['queued', ZH_POINTS.analyze], '送出國文解析');
      const c = await waitForCase(admin, S.zhCase, (x) => x.status === 'analyzed' || x.status === 'failed');
      same(c.status, 'analyzed', '國文案例狀態');
      const a = c.turns[0].analysis;
      same([a.kind, a.section, a.items[0].verdict, a.items[0].answer_key?.from], ['zh_choice', 'zh_form', 'wrong', 'ai'], '國文解析');
      // 字形已依評測拿掉確定程度上限（ZH_CERTAINTY_CAPS 只剩字音）：保留模型自己的確定程度。
      same(a.items[0].answer_key?.certainty, 'sure', '字形題保留模型的確定程度');
      same(a.cards[0]?.kind, 'form', '字形卡');
      same([c.section, c.verdict, c.wrong_count, c.error_codes], ['zh_form', 'wrong', 1, ['zh_form_homophone']], '結算寫回 section、verdict、wrong_count、錯因');
      const list = await http(BASE, 'GET', '/api/assist/cases?subject=chinese', { jar: admin });
      same(list.json.cases.map((x) => [x.id, x.subject, x.section]), [[S.zhCase, 'chinese', 'zh_form']], '國文篩選的列表');
      same(list.json.error_counts, { zh_form_homophone: 1 }, '國文的錯因統計');
      const all = await http(BASE, 'GET', '/api/assist/cases', { jar: admin });
      check(!Object.keys(all.json.error_counts).some((code) => code.startsWith('zh_')), '不帶科目的錯因統計只算英文');
      const op = await http(BASE, 'GET', `/api/ai/ops/${r.json.op_id}`, { jar: admin });
      same([op.json.status, op.json.points_charged], ['settled', ZH_POINTS.analyze], '國文解析的 ai_ops');
      return `判定 ${a.items[0].verdict}、扣 ${op.json.points_charged} 點`;
    });

    await step(`學習助手國文：POST …/followups（講解模式，${ZH_POINTS.followup} 點）→ 回覆、新錯因併進案例`, async () => {
      const r = await http(BASE, 'POST', `/api/assist/cases/${S.zhCase}/followups`, { jar: admin, json: { text: ZH_FOLLOWUP_TEXT, mode: 'explain' } });
      expectStatus(r, 202, '國文 followups');
      same(r.json.points, ZH_POINTS.followup, '國文追問點數');
      const c = await waitForCase(admin, S.zhCase, (x) => x.turns.some((t) => t.kind === 'followup' && (t.status === 'done' || t.status === 'failed')));
      const turn = c.turns.find((t) => t.kind === 'followup');
      same([turn.status, turn.reply?.kind, turn.reply?.mode_used, c.followups], ['done', 'zh_followup', 'explain', 1], '國文追問');
      same(c.error_codes, ['zh_form_homophone', 'zh_literal'], '追問發現的錯因併進案例');
      return `回覆 ${turn.reply.reply_zh.length} 字`;
    });

    await step('學習助手國文：用同一份題目問另一部分（related_case_id）→ 解析請求帶前一題的摘要', async () => {
      const bad = await http(BASE, 'POST', '/api/assist/cases', {
        jar: admin,
        json: { source: { source: 'typed', subject: 'chinese', question: { blocks: [{ kind: 'question', label: null, text: ZH_RELATED_QUESTION }], target_labels: [] }, related_case_id: S.assistCase } },
      });
      expectError(bad, 400, 'bad_request', '接著問英文案例');
      const r = await http(BASE, 'POST', '/api/assist/cases', {
        jar: admin,
        json: { source: { source: 'typed', subject: 'chinese', question: { blocks: [{ kind: 'question', label: null, text: ZH_RELATED_QUESTION }], target_labels: [] }, related_case_id: S.zhCase } },
      });
      expectStatus(r, 201, '建立接著問的國文案例');
      S.zhRelated = r.json.id;
      const a = await http(BASE, 'POST', `/api/assist/cases/${S.zhRelated}/analyze`, { jar: admin, json: {} });
      expectStatus(a, 202, '接著問的 analyze');
      const c = await waitForCase(admin, S.zhRelated, (x) => x.status === 'analyzed' || x.status === 'failed');
      same([c.status, c.section, c.verdict], ['analyzed', 'zh_word', 'unanswered'], '接著問的案例（學生沒作答）');
      same(anthropic.state.zhAnalyze.map((x) => x.related), [false, true], '第二題的解析請求帶前一題的摘要');
      const list = await http(BASE, 'GET', '/api/assist/cases?subject=chinese', { jar: admin });
      same(list.json.cases.map((x) => x.id).sort(), [S.zhCase, S.zhRelated].sort(), '國文的兩個案例');
      return `${c.title}`;
    });

    // ── 國寫範文（國寫範文設計 §7）：管理員帳號（on 或 admin 模式都能用）──
    await step(`國寫範文：國寫題 → 國寫指導（zh_writing）→ POST …/zh-exemplar → 202（${ZH_EXEMPLAR_POINTS} 點）→ 輪詢到範文完成`, async () => {
      const created = await http(BASE, 'POST', '/api/assist/cases', {
        jar: admin,
        json: { source: { source: 'typed', subject: 'chinese', question: { blocks: [{ kind: 'question', label: null, text: ZH_WRITING_QUESTION }], target_labels: [], format: 'writing' } } },
      });
      expectStatus(created, 201, '建立國寫案例');
      same([created.json.subject, created.json.kind], ['chinese', 'zh_writing'], '國寫案例');
      S.zhWriting = created.json.id;
      // 國寫指導還沒完成：409，不扣點。
      expectError(await http(BASE, 'POST', `/api/assist/cases/${S.zhWriting}/zh-exemplar`, { jar: admin, json: {} }), 409, 'conflict', '國寫指導之前要範文');
      const a = await http(BASE, 'POST', `/api/assist/cases/${S.zhWriting}/analyze`, { jar: admin, json: {} });
      expectStatus(a, 202, '國寫 analyze');
      S.zhWritingPoints = a.json.points;
      const guided = await waitForCase(admin, S.zhWriting, (x) => x.status === 'analyzed' || x.status === 'failed');
      same([guided.status, guided.turns[0].analysis?.kind], ['analyzed', 'zh_writing'], '國寫指導');
      const before = await http(BASE, 'GET', '/api/ai/quota', { jar: admin });
      const r = await http(BASE, 'POST', `/api/assist/cases/${S.zhWriting}/zh-exemplar`, { jar: admin, json: {} });
      expectStatus(r, 202, 'zh-exemplar');
      same([r.json.status, r.json.points], ['queued', ZH_EXEMPLAR_POINTS], '送出國寫範文');
      const c = await waitForCase(admin, S.zhWriting, (x) => x.turns.some((t) => t.kind === 'zh_exemplar' && (t.status === 'done' || t.status === 'failed')));
      const turn = c.turns.find((t) => t.kind === 'zh_exemplar');
      same([turn.status, turn.exemplar?.kind, turn.exemplar?.title_zh, turn.exemplar?.paragraphs.length], ['done', 'zh_exemplar', '那一扇窗', 4], '國寫範文');
      same(turn.exemplar.paragraphs.map((x) => x.hidden), [null, null, null, null], '範文段落都照顯示');
      same([c.status, c.followups], ['analyzed', 0], '案例的狀態與追問次數不變');
      same(anthropic.state.zhExemplar, [{ title: true }], '範文請求帶題目指定的題目');
      const op = await http(BASE, 'GET', `/api/ai/ops/${r.json.op_id}`, { jar: admin });
      same([op.json.status, op.json.points_charged], ['settled', ZH_EXEMPLAR_POINTS], '國寫範文的 ai_ops');
      const after = await http(BASE, 'GET', '/api/ai/quota', { jar: admin });
      same(after.json.assist?.zh_exemplars?.day_used, (before.json.assist?.zh_exemplars?.day_used ?? 0) + 1, '/api/ai/quota 的國寫範文篇數');
      same(after.json.task_points.assist_zh_exemplar, ZH_EXEMPLAR_POINTS, 'task_points 的國寫範文點數');
      return `${turn.exemplar.totals.chars} 字、扣 ${op.json.points_charged} 點`;
    });

    // ── 作文範文（docs/design/model-essays.md §9.5）：管理員帳號（on 或 admin 模式都能用）──
    async function waitForExemplar(jar, id, timeoutMs = 90_000) {
      const until = Date.now() + timeoutMs;
      for (;;) {
        const r = await http(BASE, 'GET', `/api/exemplars/${id}`, { jar });
        expectStatus(r, 200, 'GET /api/exemplars/{id}');
        if (r.json.status === 'done') return r.json;
        if (r.json.status === 'failed') throw new Error(`範文變成 failed（failure=${r.json.failure}）\n${dev.log.tail(40)}`);
        if (Date.now() > until) throw new Error(`範文逾時：status=${r.json.status}`);
        await sleep(500);
      }
    }
    const essayStem = JSON.parse(readFileSync(join(API_DIR, 'src', 'generated', 'writing-prompts.json'), 'utf8')).groups[ESSAY_GROUP].items[0].stem;

    await step(`作文範文：/api/me ${exemplarsOn ? '沒有 exemplars_preview（on）' : '有 exemplars_preview（admin 模式只給管理員）'}；POST /api/exemplars 網站題目 → 202（${EXEMPLAR_POINTS} 點）→ 輪詢到 done`, async () => {
      const me = await http(BASE, 'GET', '/api/me', { jar: admin });
      same(me.json.exemplars_preview === true, !exemplarsOn, '/api/me 的 exemplars_preview');
      const before = await http(BASE, 'GET', '/api/ai/quota', { jar: admin });
      same(before.json.exemplars, { day_used: 0, day_limit: 20 }, '/api/ai/quota 的 exemplars');
      const r = await http(BASE, 'POST', '/api/exemplars', { jar: admin, json: { source: 'site', group_id: ESSAY_GROUP } });
      expectStatus(r, 202, 'POST /api/exemplars（網站題目）');
      same(r.json.status, 'queued', '建立後的狀態');
      const set = await waitForExemplar(admin, r.json.id);
      same([set.source, set.group_id, set.title, set.cache_hit, set.view.essays.length], ['exam', ESSAY_GROUP, '115 學測 英文作文', false, 3], '範文');
      const words = set.view.essays.map((e) => e.metrics.words);
      check(words[0] >= 130 && words[0] <= 170 && words[2] >= 300 && words[2] <= 380, `字數不在目標範圍：${words.join('／')}`);
      same(set.view.essays.map((e) => e.metrics.paragraphs), [2, 2, 2], '三篇的段數');
      same(set.view.essays[0].highlights.map((h) => h.text), [EXEMPLAR_SENTENCES[0]], '基礎版的亮點');
      const op = await http(BASE, 'GET', `/api/ai/ops/${r.json.op_id}`, { jar: admin });
      same([op.json.task, op.json.status, op.json.points_charged], ['essay_exemplars', 'settled', EXEMPLAR_POINTS], '範文的操作');
      S.exemplarSite = r.json.id;
      return `三篇 ${words.join('／')} 字、扣 ${op.json.points_charged} 點`;
    });

    await step('作文範文：同一題的共用快取 → 刪掉自己那一組後再產生 → 200、0 點、沒有新的呼叫', async () => {
      const calls = anthropic.state.requests.filter((x) => x.task === 'exemplar').length;
      const quota = await http(BASE, 'GET', '/api/ai/quota', { jar: admin });
      const status = await http(BASE, 'GET', `/api/exemplars/site-status?group_id=${encodeURIComponent(ESSAY_GROUP)}`, { jar: admin });
      same([status.json.cached, status.json.points], [true, 0], 'site-status');
      const del = await http(BASE, 'DELETE', `/api/exemplars/${S.exemplarSite}`, { jar: admin });
      expectStatus(del, 204, '刪除自己那一組');
      const r = await http(BASE, 'POST', '/api/exemplars', { jar: admin, json: { source: 'site', group_id: ESSAY_GROUP } });
      expectStatus(r, 200, '共用快取命中');
      same([r.json.status, r.json.cache_hit, r.json.view.essays.length], ['done', true, 3], '命中的範文');
      const after = await http(BASE, 'GET', '/api/ai/quota', { jar: admin });
      same(after.json.points.day_used, quota.json.points.day_used, '命中不扣點');
      same(anthropic.state.requests.filter((x) => x.task === 'exemplar').length, calls, '命中沒有新的呼叫');
      S.exemplarHit = r.json.id;
      return `0 點；今天建立 ${after.json.exemplars.day_used} 組`;
    });

    await step('作文範文：自訂題（email 存檔前遮掉、題目在 <student_text role="task">）→ 202 → done；貼了 115 學測的題目 → 409 exemplar_site_match', async () => {
      const r = await http(BASE, 'POST', '/api/exemplars', { jar: admin, json: { source: 'custom', prompt: { text: EXEMPLAR_CUSTOM_TEXT, paragraphs: 2, min_words: 120 } } });
      expectStatus(r, 202, 'POST /api/exemplars（自訂題）');
      const set = await waitForExemplar(admin, r.json.id);
      same([set.source, set.group_id, set.cache_hit], ['custom', null, false], '自訂題的範文');
      check(set.prompt.text.includes('［已隱藏］') && !set.prompt.text.includes(EXEMPLAR_CUSTOM_EMAIL), '自訂題的 email 沒有遮掉');
      const match = await http(BASE, 'POST', '/api/exemplars', { jar: admin, json: { source: 'custom', prompt: { text: essayStem, paragraphs: 2, min_words: 120 } } });
      expectError(match, 409, 'exemplar_site_match', '貼了網站題目');
      same([match.json.error.group_id, match.json.error.title], [ESSAY_GROUP, '115 學測 英文作文'], '比對到的網站題目');
      const unavailable = await http(BASE, 'POST', '/api/exemplars', { jar: admin, json: { source: 'site', group_id: TRANSLATION_GROUP } });
      expectError(unavailable, 409, 'exemplar_unavailable', '白名單以外的題組');
      S.exemplarCustom = r.json.id;
      return `自訂題 ${set.view.essays.map((e) => e.metrics.words).join('／')} 字`;
    });

    await step('作文範文：GET /api/exemplars → DELETE 一組 → 204；未登入讀不到', async () => {
      const list = await http(BASE, 'GET', '/api/exemplars', { jar: admin });
      expectStatus(list, 200, 'GET /api/exemplars');
      // 同一秒建立的兩組依 id 排，順序不固定：比對集合。
      same(list.json.sets.map((x) => [x.id, x.status]).sort(), [[S.exemplarCustom, 'done'], [S.exemplarHit, 'done']].sort(), '我的範文');
      const del = await http(BASE, 'DELETE', `/api/exemplars/${S.exemplarCustom}`, { jar: admin });
      expectStatus(del, 204, '刪除自訂題那一組');
      const anon = await http(BASE, 'GET', `/api/exemplars/${S.exemplarHit}`);
      expectError(anon, 401, 'unauthorized', '未登入讀範文');
      return `剩 1 組（共用快取命中的那一組）`;
    });

    await step(`學習助手要登入：未登入 401；GET /api/features ${assistantOn ? '有 assistant（on：開放給已核准的學生）' : '沒有 assistant（admin 模式不公開）'}`, async () => {
      const anon = await http(BASE, 'GET', '/api/assist/cases');
      expectError(anon, 401, 'unauthorized', '未登入讀案例');
      const f = await http(BASE, 'GET', '/api/features');
      same([f.json.assistant === true, f.json.assistantPhoto === true], [assistantOn, assistantPhotoOn], '/api/features 的 assistant、assistantPhoto');
    });

    // ── 一般學生：申請 → 管理員核准 → 能用 AI → 額度用完 ──
    await step('學生 Google 登入、同意條款（改暱稱）', async () => {
      await googleLogin(student, STUDENT, '/ai/apply');
      const r = await http(BASE, 'POST', '/api/me/consents', {
        jar: student,
        json: {
          items: [
            { kind: 'privacy', version: S.versions.privacy, granted: true },
            { kind: 'terms', version: S.versions.terms, granted: true },
          ],
          age_band: '18plus',
          display_name: STUDENT.nickname,
        },
      });
      expectStatus(r, 200, '學生 consents');
      same([r.json.user.role, r.json.user.ai_status, r.json.user.display_name, r.json.onboarded], ['student', 'none', STUDENT.nickname, true], '學生帳號');
      S.studentPublicId = r.json.user.id;
      anthropic.state.forbidden.add(S.studentPublicId);
      return `public_id=${S.studentPublicId}`;
    });

    await step('未核准的學生送 AI 批改 → 403 not_approved', async () => {
      const c = await http(BASE, 'POST', '/api/submissions', {
        jar: student,
        json: { kind: 'translation', group_id: TRANSLATION_GROUP, body: { items: TRANSLATION_ANSWER.map((text, i) => ({ item_id: `中譯英${i + 1}`, text })) } },
      });
      expectStatus(c, 201, '學生建立提交');
      S.studentDraft = c.json.id;
      const r = await http(BASE, 'POST', '/api/ai/translation-grade', { jar: student, json: { submission_id: S.studentDraft } });
      expectError(r, 403, 'not_approved', '未核准送批改');
      const other = await http(BASE, 'GET', `/api/submissions/${S.translationId}`, { jar: student });
      expectError(other, 404, 'not_found', '學生讀管理員的提交（IDOR）');
      return '另外確認讀別人的提交回 404';
    });

    await step('POST /api/ai/apply → pending', async () => {
      const r = await http(BASE, 'POST', '/api/ai/apply', { jar: student, json: { note: '想練習中譯英和作文。', ai_consent_version: S.versions.ai, guardian_ack: false } });
      expectStatus(r, 200, 'apply');
      same(r.json.ai_status, 'pending', 'ai_status');
      const forbidden = await http(BASE, 'GET', '/api/admin/users', { jar: student });
      expectError(forbidden, 403, 'forbidden', '學生打後台');
    });

    await step('管理員在後台看到申請並核准（POST /api/admin/users/{id}/approve）', async () => {
      const list = await http(BASE, 'GET', '/api/admin/users?ai_status=pending', { jar: admin });
      expectStatus(list, 200, '/api/admin/users');
      const row = list.json.users.find((u) => u.id === S.studentPublicId);
      check(row, '申請佇列裡沒有這位學生');
      same([row.email, row.ai_apply_note, row.ai_apply_count], [STUDENT.email, '想練習中譯英和作文。', 1], '後台列表');
      const r = await http(BASE, 'POST', `/api/admin/users/${S.studentPublicId}/approve`, { jar: admin });
      expectStatus(r, 200, 'approve');
      same(r.json.user.ai_status, 'approved', '核准後的 ai_status');
      const me = await http(BASE, 'GET', '/api/me', { jar: student });
      same([me.json.user.ai_status, me.json.pending_ai_consents], ['approved', []], '學生看到自己已核准');
      // 學習助手 on 時對已核准的學生開放：/api/ai/quota 多 assist（報告與拍照轉錄的今日次數）；admin 模式下學生沒有。
      const q = await http(BASE, 'GET', '/api/ai/quota', { jar: student });
      expectStatus(q, 200, '核准後學生的 /api/ai/quota');
      same('assist' in q.json, assistantOn, `學生的 /api/ai/quota ${assistantOn ? '要有' : '不該有'} assist`);
      check(!('assistant_preview' in me.json), '學生的 /api/me 不該有 assistant_preview');
      // 作文範文同理：on 時學生的 /api/ai/quota 多 exemplars；admin 模式下學生沒有，/api/me 也沒有 exemplars_preview。
      same('exemplars' in q.json, exemplarsOn, `學生的 /api/ai/quota ${exemplarsOn ? '要有' : '不該有'} exemplars`);
      check(!('exemplars_preview' in me.json), '學生的 /api/me 不該有 exemplars_preview');
      return `名額 ${list.json.approval.approved}→1／${list.json.approval.cap}；學習助手${assistantOn ? '已對學生開放' : '沒有對學生開放'}`;
    });

    await step('核准後學生能用 AI（第二位判全部漏譯 → 差距 >2 → Queue 重送補第三位）', async () => {
      anthropic.state.gapNext = true;
      const r = await http(BASE, 'POST', '/api/ai/translation-grade', { jar: student, json: { submission_id: S.studentDraft } });
      expectStatus(r, 202, '學生 translation-grade');
      const sub = await waitFor(student, S.studentDraft, ['graded']);
      const g = sub.grading;
      same(g.raters.map((x) => [x.role, x.score]), [['primary', 5.5], ['second', 0], ['third', 6]], '三位評分者');
      same([g.third_rater_used, g.final_score], [true, 5.75], '取最接近的兩位平均');
      return `5.5／0／6 → 取 5.5 與 6 → ${g.final_score}`;
    });

    await step(`學生把今日 ${STUDENT_DAY_LIMIT} 點用完後再送 → 429 quota_day`, async () => {
      // 已用 3 點；再 9 次中譯英（每次 3 點）＝ 30 點。逐一等批改完成（同時任務上限 2）。
      for (let i = 0; i < 9; i++) {
        const c = await http(BASE, 'POST', '/api/submissions', {
          jar: student,
          json: { kind: 'translation', group_id: TRANSLATION_GROUP, body: { items: TRANSLATION_ANSWER.map((text, k) => ({ item_id: `${k + 1}`, text })) } },
        });
        expectStatus(c, 201, `第 ${i + 2} 份提交`);
        const g = await http(BASE, 'POST', '/api/ai/translation-grade', { jar: student, json: { submission_id: c.json.id } });
        expectStatus(g, 202, `第 ${i + 2} 次 translation-grade`);
        const sub = await waitFor(student, c.json.id, ['graded']);
        same(sub.final_score, EXPECTED_TRANSLATION.final, `第 ${i + 2} 次的分數`);
      }
      const q = await http(BASE, 'GET', '/api/ai/quota', { jar: student });
      same([q.json.points.day_used, q.json.points.day_limit, q.json.ai_status], [STUDENT_DAY_LIMIT, STUDENT_DAY_LIMIT, 'approved'], '學生額度');
      const last = await http(BASE, 'POST', '/api/submissions', {
        jar: student,
        json: { kind: 'translation', group_id: TRANSLATION_GROUP, body: { items: TRANSLATION_ANSWER.map((text, k) => ({ item_id: `${k + 1}`, text })) } },
      });
      expectStatus(last, 201, '第 11 份提交');
      const over = await http(BASE, 'POST', '/api/ai/translation-grade', { jar: student, json: { submission_id: last.json.id } });
      expectError(over, 429, 'quota_day', '額度用完');
      const still = await http(BASE, 'GET', `/api/submissions/${last.json.id}`, { jar: student });
      same(still.json.status, 'draft', '預扣失敗後提交仍是草稿');
      return `10 次批改共 ${q.json.points.day_used} 點；第 11 次回 429 quota_day（${over.json.error.message}）`;
    });

    // ── 學習聊天（學生）：點數用完照樣能問；拒答退還；聊天額度用完時批改照常 ──
    await step(`學習聊天：點數用完的學生${chatOn ? '一般提問 → 0 點、沒有附題' : '送出 → 503（AI_CHAT 沒有對學生開放）'}`, async () => {
      const r = await http(BASE, 'POST', '/api/chat/threads', { jar: student, json: { text: CHAT_STUDENT_TEXT, mode: 'explain', subject: 'study' } });
      if (!chatOn) return expectStatus(r, 503, '學生送聊天');
      expectStatus(r, 202, '學生開新對話');
      if (tutorToml !== 'on') {
        const no = await http(BASE, 'POST', '/api/chat/threads', { jar: student, json: { text: '為什麼？', mode: 'explain', subject: 'math', about: { ref: TUTOR_REF, choice: null, answer: ['1'] } } });
        expectStatus(no, 400, 'AI_TUTOR 沒有對學生開放時，單元題的代號不收');
      }
      S.studentThread = r.json.thread_id;
      const m = await waitForReply(student, S.studentThread, 1);
      same([m.status, m.text, m.reply?.item_ref, m.reply?.off_topic], ['done', CHAT_STUDENT_TEXT, undefined, false], '一般提問的回覆');
      same(anthropic.state.chats.at(-1), { about: false, candidates: false, weak: false }, '一般提問沒有帶站內題目');
      const other = await http(BASE, 'GET', `/api/chat/threads/${S.studentThread}`, { jar: admin });
      expectStatus(other, 404, '別人的對話（管理員也看不到）');
      const q = await http(BASE, 'GET', '/api/ai/quota', { jar: student });
      same(q.json.points.day_used, STUDENT_DAY_LIMIT, '點數沒有變');
      return `回覆 ${m.reply.reply.length} 字；點數仍是 ${q.json.points.day_used}／${q.json.points.day_limit}`;
    });

    if (chatOn) {
      await step('學習聊天：假 Anthropic 拒答 → 這一則 failed、op 退還、輪數不算 → 同一段對話接著問成功', async () => {
        const post = () => http(BASE, 'POST', `/api/chat/threads/${S.studentThread}/messages`, { jar: student, json: { text: '那週末呢？', mode: 'guide', subject: 'study' } });
        anthropic.state.faults.push({ task: 'assist_chat', kind: 'refusal' });
        const r = await post();
        expectStatus(r, 202, '接著問（會被拒答）');
        const failed = await waitForReply(student, S.studentThread, 2);
        same([failed.status, failed.failure, failed.reply], ['failed', 'refusal', null], '拒答的那一則');
        const op = await http(BASE, 'GET', `/api/ai/ops/${r.json.op_id}`, { jar: student });
        same([op.json.status, op.json.points_charged, op.json.refund_reason], ['refunded', 0, 'refusal'], '拒答的 ai_ops');
        const again = await post();
        expectStatus(again, 202, '再問一次');
        const done = await waitForReply(student, S.studentThread, 3);
        const thread = await http(BASE, 'GET', `/api/chat/threads/${S.studentThread}`, { jar: student });
        same([done.status, thread.json.rounds, thread.json.pending], ['done', 2, null], '接著問');
        return `op ${r.json.op_id.slice(0, 8)}… refunded（refusal）；對話 ${thread.json.rounds} 輪`;
      });

      await step('學習聊天額度：花費到全站今日預算的 60% → 聊天 503 chat_budget_day（管理員也一樣）；作文批改照樣預扣、批改完成', async () => {
        const budget = async () => (await http(BASE, 'GET', '/api/admin/usage', { jar: admin })).json.budget;
        const start = await budget();
        const ceiling = start.site_day_usd * 1_000_000 * CHAT_BUDGET_SHARE;
        // 這一則的假 usage 剛好把今天的實際花費推到上限前一點點（輸入 1,500 tokens 的費用留在餘裕裡）。
        anthropic.state.chatOutputTokens = Math.floor((ceiling - start.today_usd_micros - 10_000) / OUTPUT_MICROS_PER_TOKEN);
        const about = { ref: CHAT_ITEM, choice: 'B' };
        const last = await http(BASE, 'POST', '/api/chat/threads', { jar: admin, json: { text: '這題為什麼選這個？', mode: 'explain', subject: 'english', about, weak: [{ section: 'vocabulary', total: 8, wrong: 2 }] } });
        expectStatus(last, 202, '額度用完前的最後一則');
        same((await waitForReply(admin, last.json.thread_id, 1)).status, 'done', '最後一則照常完成');
        const spent = await budget();
        check(spent.today_usd_micros > ceiling - 20_000 && spent.today_usd_micros <= ceiling, `今天的花費應該在 60% 上限前一點點，實際 ${spent.today_usd_micros}（上限 ${ceiling}）`);

        for (const [who, jar] of [['學生', student], ['管理員', admin]]) {
          const q = await http(BASE, 'GET', '/api/ai/quota', { jar });
          same(q.json.chat, { budget_available: false }, `${who}的聊天額度`);
          const before = (await http(BASE, 'GET', '/api/chat/threads', { jar })).json.threads.length;
          const r = await http(BASE, 'POST', '/api/chat/threads', { jar, json: { text: '還可以問嗎？', mode: 'explain', subject: 'study' } });
          expectError(r, 503, 'site_budget', `${who}送聊天`);
          same(r.json.error.reason, 'chat_budget_day', 'reason');
          same((await http(BASE, 'GET', '/api/chat/threads', { jar })).json.threads.length, before, '沒有留下空的對話');
        }
        const more = await http(BASE, 'POST', `/api/chat/threads/${S.studentThread}/messages`, { jar: student, json: { text: '接著問呢？', mode: 'explain', subject: 'study' } });
        expectError(more, 503, 'site_budget', '接著問也擋');

        const essay = await http(BASE, 'POST', '/api/submissions', { jar: admin, json: { kind: 'essay', group_id: ESSAY_GROUP, input_mode: 'typed', body: { text: TYPED_ESSAY } } });
        expectStatus(essay, 201, '建立作文');
        const grade = await http(BASE, 'POST', '/api/ai/essay-grade', { jar: admin, json: { submission_id: essay.json.id } });
        expectStatus(grade, 202, '聊天額度用完後的作文批改');
        const sub = await waitFor(admin, essay.json.id, ['graded']);
        same(sub.grading.final_score, EXPECTED_ESSAY.final, '作文分數');
        const end = await budget();
        check(end.today_usd_micros > spent.today_usd_micros, '作文批改的花費沒有記帳');
        return `今日 US$${(spent.today_usd_micros / 1e6).toFixed(3)}／聊天上限 US$${ceiling / 1e6}／全站 US$${start.site_day_usd}；作文批改 ${sub.grading.final_score}／20`;
      });
    }

    await step('家教進度同步：寫入 → 較新的贏 → 別人讀不到 → 刪除全部後舊資料寫不回來（docs/design/tutor.md §8）', async () => {
      const put = (jar, records) => http(BASE, 'PUT', '/api/tutor/records', { jar, json: { records } });
      const get = async (jar) => (await http(BASE, 'GET', '/api/tutor/records', { jar })).json.records;
      const at = Date.now() - 60_000;
      const lesson = { kind: 'lesson', key: 'ma/exp_log', at, data: TUTOR_LESSON };
      const first = await put(student, [tutorUnitRecord(at, 1), lesson]);
      expectStatus(first, 200, 'PUT /api/tutor/records');
      same((await put(student, [tutorUnitRecord(at - 1000, 0)])).json.records.map((x) => x.data.stage), [1], '較舊的不會蓋掉較新的');
      expectStatus(await put(student, [tutorUnitRecord(at + 1000, 2)]), 200, '較新的');
      same((await get(student)).map((x) => [x.kind, x.at]).sort(), [['lesson', at], ['unit', at + 1000]], '讀回');
      expectStatus(await put(student, [{ kind: 'unit', key: '壞', at, data: {} }]), 400, '格式不對');
      expectStatus(await http(BASE, 'GET', '/api/tutor/records'), 401, '沒登入');
      same(await get(admin), [], '管理員讀不到學生的紀錄');
      expectStatus(await put(admin, [tutorUnitRecord(at, 1)]), 200, '管理員自己的');
      const del = await http(BASE, 'DELETE', '/api/tutor/records', { jar: admin });
      expectStatus(del, 200, '刪除全部');
      same(del.json.records.map((x) => x.kind), ['reset'], '刪除後只剩刪除記號');
      expectStatus(await put(admin, [tutorUnitRecord(at, 1)]), 200, '別台裝置的舊資料');
      same((await get(admin)).map((x) => x.kind), ['reset'], '舊資料寫不回來');
      same((await get(student)).length, 2, '學生的不受影響');
      return '學生 2 筆；管理員只剩刪除記號';
    });

    await step('後台用量彙總（GET /api/admin/usage）', async () => {
      const u = await http(BASE, 'GET', '/api/admin/usage', { jar: admin });
      expectStatus(u, 200, '/api/admin/usage');
      // 批改 15 個任務（19＋學生 30 點）＋學習助手的解析、追問、拍照轉錄與學習報告（4 個任務）＋國文的兩次解析與一次追問（3 個任務）
      // ＋國寫指導與國寫範文（2 個任務）＋作文範文 2 組（共用快取命中不算任務）＋學習聊天 3 則（0 點）；
      // 對學生開放聊天時再加聊天 4 則（一則拒答退還）與額度用完後的一篇作文批改。
      same(
        [u.json.totals.ops, u.json.totals.points, u.json.totals.refunded_ops],
        [
          29 + CHAT_OPEN.ops,
          19 +
            CHAT_OPEN.points +
            STUDENT_DAY_LIMIT +
            ASSIST_POINTS.analyze +
            ASSIST_POINTS.followup +
            ASSIST_POINTS.ocr +
            ASSIST_REPORT_POINTS +
            2 * ZH_POINTS.analyze +
            ZH_POINTS.followup +
            S.zhWritingPoints +
            ZH_EXEMPLAR_POINTS +
            2 * EXEMPLAR_POINTS,
          1 + CHAT_OPEN.refunds,
        ],
        '用量（ops、點數、退還）',
      );
      check(u.json.totals.usd_micros > 0 && u.json.budget.today_usd_micros > 0, '實際成本沒有記帳');
      return `${u.json.totals.ops} 個任務、${u.json.totals.points} 點、實際成本 US$${(u.json.totals.usd_micros / 1e6).toFixed(4)}`;
    });

    await step('POST /auth/logout-all 之後舊 cookie 失效（其他帳號不受影響）', async () => {
      const old = student.clone();
      const r = await http(BASE, 'POST', '/auth/logout-all', { jar: student });
      expectStatus(r, 204, 'logout-all');
      check(!student.get('__Host-gsat_sid'), 'logout-all 沒有清 cookie');
      const me = await http(BASE, 'GET', '/api/me', { jar: old });
      same(me.json, { user: null }, '舊 cookie 的 /api/me');
      const q = await http(BASE, 'GET', '/api/ai/quota', { jar: old.clone() });
      expectError(q, 401, 'unauthorized', '舊 cookie 呼叫需要登入的 API');
      const adminMe = await http(BASE, 'GET', '/api/me', { jar: admin });
      same(adminMe.json.user?.role, 'admin', '管理員的 session 不受影響');
    });

    await step('學生重新登入 → 匯出資料 → 刪除帳號（提交、批改隨外鍵刪除，帳本去識別保留）', async () => {
      await googleLogin(student, STUDENT, '/account');
      const me = await http(BASE, 'GET', '/api/me', { jar: student });
      same([me.json.user?.id, me.json.user?.ai_status, me.json.pending_consents], [S.studentPublicId, 'approved', []], '重新登入後是同一個帳號');
      const exp = await http(BASE, 'GET', '/api/me/export', { jar: student });
      expectStatus(exp, 200, '/api/me/export');
      same([exp.json.format, exp.json.user.email, exp.json.submissions.length], ['gsat-export/v1', STUDENT.email, 11], '匯出內容');
      const graded = exp.json.submissions.filter((x) => x.status === 'graded');
      same([graded.length, graded.every((x) => x.gradings.length >= 2)], [10, true], '匯出的批改');
      check(exp.json.consents.some((c) => c.kind === 'ai_processing' && c.granted), '匯出沒有 AI 同意紀錄');
      if (chatOn) same(exp.json.chats?.map((x) => x.messages.map((m) => [m.status, m.failure])), [[['done', null], ['failed', 'refusal'], ['done', null]]], '匯出的對話');
      same(exp.json.tutor?.records.map((x) => [x.kind, x.key]).sort(), [['lesson', 'ma/exp_log'], ['unit', 'ma/exp_log']], '匯出的家教進度');
      check(!exp.text.includes('lease_until') && !exp.text.includes('"op_id"'), '匯出含內部欄位');
      const bad = await http(BASE, 'DELETE', '/api/me', { jar: student, json: { confirm: '刪除' } });
      expectError(bad, 400, 'bad_request', '確認字串不對');
      const del = await http(BASE, 'DELETE', '/api/me', { jar: student, json: { confirm: '刪除我的帳號' } });
      expectStatus(del, 204, 'DELETE /api/me');
      const gone = await http(BASE, 'GET', '/api/me', { jar: student });
      same(gone.json, { user: null }, '刪除後的 /api/me');
      const usage = await http(BASE, 'GET', '/api/admin/usage', { jar: admin });
      same(
        [usage.json.totals.ops, usage.json.totals.points],
        [
          29 + CHAT_OPEN.ops,
          19 +
            CHAT_OPEN.points +
            STUDENT_DAY_LIMIT +
            ASSIST_POINTS.analyze +
            ASSIST_POINTS.followup +
            ASSIST_POINTS.ocr +
            ASSIST_REPORT_POINTS +
            2 * ZH_POINTS.analyze +
            ZH_POINTS.followup +
            S.zhWritingPoints +
            ZH_EXEMPLAR_POINTS +
            2 * EXEMPLAR_POINTS,
        ],
        '刪帳號後帳本仍保留（去識別）',
      );
      const list = await http(BASE, 'GET', '/api/admin/users', { jar: admin });
      check(!list.json.users.some((u) => u.id === S.studentPublicId), '後台列表還看得到已刪除的帳號');
      return `匯出 ${exp.json.submissions.length} 份提交（${graded.length} 份有批改）；刪除後帳本 ${usage.json.totals.ops} 個任務仍在`;
    });

    await step('管理員登出（POST /auth/logout）', async () => {
      const out = await http(BASE, 'POST', '/auth/logout', { jar: admin });
      expectStatus(out, 204, '管理員登出');
      check(!admin.get('__Host-gsat_sid'), '登出沒有清 cookie');
      const after = await http(BASE, 'GET', '/api/me', { jar: admin });
      same(after.json, { user: null }, '登出後的 /api/me');
    });

    await step('假 Anthropic：§6.2 呼叫規則、送出內容不含 email／暱稱／帳號 id', async () => {
      same(anthropic.state.problems, [], '假 Anthropic 發現的問題');
      same(google.state.problems, [], '假 Google 發現的問題');
      same(['assist_analyze', 'assist_followup', 'assist_ocr', 'assist_report'].map((t) => anthropic.state.requests.filter((r) => r.task === t).length), [1, 1, 1, 1], '學習助手的請求數（解析、追問、拍照轉錄、學習報告）');
      same(anthropic.state.requests.filter((r) => r.task === 'exemplar').length, 2, '作文範文的請求數（網站題目、自訂題；共用快取命中不呼叫）');
      same(anthropic.state.chats.length, 3 + (chatOn ? 4 : 0), '學習聊天的請求數（被預算擋下的不呼叫）');
      const byTask = {};
      for (const r of anthropic.state.requests) byTask[r.task] = (byTask[r.task] ?? 0) + 1;
      return `共 ${anthropic.state.requests.length} 次請求（${Object.entries(byTask).map(([k, v]) => `${k} ${v}`).join('、')}）；429 ×${anthropic.state.served.rate_limited}、拒答 ×${anthropic.state.served.refusal}`;
    });

    await step('Worker 日誌：沒有預期外的錯誤、沒有機密與身分資訊', async () => {
      const log = dev.log.all;
      for (const marker of ['AI 任務處理失敗（預期外）', '未預期的錯誤', 'Uncaught']) check(!log.includes(marker), `日誌出現「${marker}」：\n${dev.log.tail(60)}`);
      for (const [name, value] of Object.entries(secrets)) {
        if (name === 'ADMIN_EMAIL') continue;
        check(!log.includes(value), `日誌出現機密 ${name}`);
      }
      for (const s of [ADMIN.email, STUDENT.email, ADMIN.name, STUDENT.nickname, TRANSLATION_ANSWER[0], 'feel lonely after work', ASSIST_FOLLOWUP_TEXT, CHAT_TEXT, CHAT_STUDENT_TEXT, CHAT_STEM, TUTOR_STEM, ASSIST_REPORT_FEEDBACK, ASSIST_WB_SENTENCES[1], ASSIST_OCR_PASSAGE, '測試生', EXEMPLAR_CUSTOM_EMAIL, EXEMPLAR_CUSTOM_TEXT.slice(3, 20), EXEMPLAR_SENTENCES[1]]) {
        check(!log.includes(s), `日誌出現身分資訊、學生文字或題目內容（${s.slice(0, 12)}…）`);
      }
      check(log.includes('ai_settled'), '日誌沒有 consumer 的結算紀錄');
      check(log.includes('"event":"ai_requeue_third"'), '第三位評分者沒有經過 Queue 重送');
    });

    await step('關閉 wrangler dev（含 workerd）', async () => {
      const gone = await dev.stop();
      check(gone, 'wrangler dev 的行程群組還有殘留');
      return '行程群組已全部結束';
    });

    await step('資料庫事後檢查：照片暫存已清空、帳本只有假名、刪帳號留下去識別帳本與刪除證明', async () => {
      const sql = [
        'SELECT COUNT(*) AS n FROM submission_photo_temp',
        'SELECT COUNT(*) AS n, SUM(CASE WHEN length(user_ref) = 64 THEN 1 ELSE 0 END) AS hashed FROM ai_calls',
        "SELECT COUNT(*) AS n FROM ai_safety_events WHERE kind = 'refusal'",
        'SELECT COUNT(*) AS n FROM ai_budget_daily WHERE paused = 1',
        'SELECT COUNT(*) AS n FROM ai_ops WHERE user_id IS NULL',
        "SELECT COUNT(*) AS n FROM deletion_log WHERE kind = 'account'",
        'SELECT COUNT(*) AS n FROM submissions',
        "SELECT COUNT(*) AS n, SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS done FROM assist_turns",
        'SELECT COUNT(*) AS n FROM ai_shared_cache',
        "SELECT COUNT(*) AS n FROM assist_photos",
        "SELECT COUNT(*) AS n FROM assist_turns WHERE kind = 'ocr' AND output_json LIKE '%Mina folded%'",
        "SELECT COUNT(*) AS n, SUM(CASE WHEN status = 'done' AND lease_until IS NULL THEN 1 ELSE 0 END) AS done FROM assist_reports",
        'SELECT COUNT(*) AS n, SUM(cache_hit) AS hits, SUM(CASE WHEN lease_until IS NULL THEN 1 ELSE 0 END) AS released FROM exemplar_sets',
        "SELECT COUNT(*) AS n FROM ai_calls WHERE task = 'essay_exemplars' AND role = 'writer'",
        "SELECT COUNT(*) AS n, SUM(CASE WHEN json_extract(meta_json, '$.about') IS NOT NULL AND json_extract(meta_json, '$.weak') IS NULL AND instr(meta_json, 'sofa') = 0 THEN 1 ELSE 0 END) AS clean FROM assist_turns WHERE json_extract(meta_json, '$.task') = 'chat'",
        'SELECT COUNT(*) AS n, group_concat(kind) AS kinds FROM tutor_records',
      ];
      const { stdout } = await runWrangler(
        ['d1', 'execute', 'gsat-english', '--local', '--persist-to', persistDir, '--json', '--command', sql.join('; ')],
        'wrangler d1 execute',
      );
      // --json 的結果在 stdout；前面可能有 wrangler 的警告（帶色碼），從第一個以 [ 開頭的行開始解析。
      const start = stdout.search(/^\[/m);
      check(start >= 0, `d1 execute 沒有輸出 JSON：${stdout.slice(0, 300)}`);
      const rows = JSON.parse(stdout.slice(start)).map((r) => r.results[0]);
      const [photos, calls, refusals, paused, anonymized, deletions, submissions, turns, sharedCache, assistPhotos, ocrText, reports, exemplarSets, exemplarCalls, chatTurns, tutorRecords] = rows;
      same([tutorRecords.n, tutorRecords.kinds], [1, 'reset'], '家教進度：學生的隨帳號刪除，只剩管理員的刪除記號');
      same(photos.n, 0, 'submission_photo_temp 列數');
      same(calls.hashed, calls.n, 'ai_calls.user_ref 都是 64 碼 HMAC 假名');
      same(refusals.n, 1 + CHAT_OPEN.refunds, 'refusal 安全事件');
      same(paused.n, 0, '一般 429 不應觸發全站暫停');
      same(anonymized.n, 10 + CHAT_OPEN.studentOps, '刪帳號後學生的 ai_ops 去識別保留');
      same(deletions.n, 1, 'deletion_log');
      same(submissions.n, 3 + CHAT_OPEN.submissions, '學生的提交隨帳號刪除（只剩管理員的）');
      same([turns.n, turns.done], [8 + CHAT_OPEN.turns, 8 + CHAT_OPEN.turns], '學習助手與聊天的 turn（學生的對話隨帳號刪除；英文的解析、追問、拍照轉錄；國文的兩次解析與一次追問；國寫指導與國寫範文）');
      if (chatOn) same([chatTurns.n, chatTurns.clean], [1, 1], '留下的對話：meta 只有題目代號，沒有錯題次數與題目文字');
      same(sharedCache.n, 2, '站內題的解析與網站題目的範文寫進共用快取');
      same([assistPhotos.n, ocrText.n], [0, 0], '題目照片已刪、確認後的轉錄只留統計');
      same([reports.n, reports.done], [1, 1], '學習報告（完成、租約已放掉）');
      same([exemplarSets.n, exemplarSets.hits, exemplarSets.released, exemplarCalls.n], [1, 1, 1, 2], '作文範文（刪掉兩組、剩共用快取命中的那一組；ai_calls 2 列）');
      return `ai_calls ${calls.n} 列（429 重試後成功的那次只記一列）、照片暫存 0 列、去識別 ai_ops ${anonymized.n} 列`;
    });
  } catch (err) {
    if (dev && !interrupted) {
      console.log('\n── wrangler dev 最後的輸出 ──');
      console.log(dev.log.tail(80));
    }
    throw err;
  } finally {
    await cleanup();
  }

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n== 全部通過：${passed}／${results.length} 個步驟（${((Date.now() - t0) / 1000).toFixed(1)} 秒）；子行程與暫存目錄已清除 ==`);
}

main().then(
  () => process.exit(0),
  async (err) => {
    await cleanup();
    if (interrupted) {
      console.error('\n== 已中斷；子行程與暫存目錄已清除 ==');
      process.exit(130);
    }
    const failed = results.find((r) => !r.ok);
    console.error(`\n== 失敗${failed ? `於「${failed.name}」` : ''}：${err.message.split('\n')[0]} ==`);
    if (!failed) console.error(err);
    process.exit(1);
  },
);
