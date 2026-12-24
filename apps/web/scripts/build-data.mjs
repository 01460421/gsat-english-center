#!/usr/bin/env node
// @ts-check
/**
 * 前端資料管線：把 repo 裡的單字與歷屆試題資料，轉成前端直接 fetch 的靜態 JSON。
 *
 *   node apps/web/scripts/build-data.mjs        （apps/web 的 predev／prebuild 會自動執行）
 *
 * 輸入（repo 根目錄下，都有進版控）：
 *   data/vocab/lexicon.json                 6,012 筆單字條目（tools/build_vocab.py 產生）
 *   data/exams/stats/word-frequency.json    每個條目在歷屆試題中的出現次數（tools/exam_stats.py 產生）
 *   data/exams/parsed/*.json                歷屆試題（gsat-exam/v1.1，規格見 docs/exam-json-schema.md）
 *   data/exams/manifest.json                官方檔案清單：把 sources 的本機路徑換成大考中心的官方網址
 *   data/exams/gsat-spec.json               學測英文官方規格：111–115 的原得總分與級分對照表、五標、級分人數（模擬考換算級分用）
 *   data/bank/v1/{題型}/{難度}/*.json      AI 題庫（gsat-bank/v1，見 data/bank/README.md）；可以不存在
 *   data/bank/facts/{id}.json              題組引用的事實單（閱讀、混合題的「參考資料」從這裡來）
 *   data/unpublish.jsonl                   人工審核下架清單（題庫練習與本站仿真寫作題都不發布登記的版本；可以不存在）
 *   data/bank/topic-plan*.json             題庫的主題規劃（自組模擬考的主題鍵；可以不存在）
 *   data/sources.json                      題目來源登記（本站題庫與出版社的出處句、授權範圍、到期日；可以不存在＝只有本站題庫）
 *   data/publisher/{來源}/v1/…             出版社模考的正規化檔（gsat-pub/v1；可以不存在，docs/design/weak-paper.md §8.4）
 *   data/zh-writing/prompts.json           國寫範文獨立頁的歷屆國寫題目（111–115 每年知性、情意各一；gsat-zh-writing-prompts/v1）
 *   data/exams/parsed-math/*.json          數學歷屆試題（學測、分科測驗）（gsat-math-exam/v1，docs/math-exam-json-schema.md）；圖在 data/exams/figures-math/
 *   data/exams/math-solutions/{id}.json    數學本站詳解（另一條流程產生；可以不存在＝該卷顯示「詳解準備中」）
 *   data/exams/math-manifest.json          數學官方檔案清單（試題、答案、答題卷的官方網址）
 *   data/exams/parsed-social/*.json        學測社會科歷屆試題（gsat-social-exam/v1，docs/social-exam-json-schema.md）；圖在 data/exams/figures-social/
 *   data/exams/social-solutions/{id}.json  社會科本站詳解（gsat-social-solutions/v1，docs/social-solutions-guide.md；可以不存在）
 *   data/exams/social-units.json           社會科詳解的單元清單
 *   data/exams/parsed-science/*.json       自然科歷屆試題（學測自然與分科物理、化學、生物；gsat-science-exam/v1，docs/science-exam-json-schema.md）；
 *                                          圖在 data/exams/figures-science/，本站詳解在 data/exams/science-solutions/{id}.json
 *   （新增輸入路徑時，根目錄 vercel.json 的 ignoreCommand 要一起加，否則只改那個路徑的提交不會重新建置；
 *    Vercel 限制 ignoreCommand 最多 256 字，超過時部署一建立就失敗，路徑太多就改列上層目錄）
 *
 * 輸出（apps/web/public/data/，不進版控；Vite 會原樣複製到 dist/data/）：
 *   meta.json            資料版本、產生時間、筆數、各檔大小
 *   vocab/index.json     全部條目的精簡索引（列表、搜尋、出題用）
 *   vocab/L1…L6.json     各級完整條目（只留前端需要的欄位）
 *   exams/index.json     每份考卷的摘要
 *   exams/{id}.json      每份考卷的完整內容（去掉內部欄位與不能公開轉載的欄位）
 *   exams/score-scales.json  111–115 英文科的級分對照表、五標與級分人數分布（模擬考成績單用，非官方換算的依據）；
 *                        轉換與檢查規則在 scripts/lib/score-scales.mjs。它不是考卷：exams/ 底下只有它與 index.json
 *                        不是 {id}.json（EXAM_DIR_NON_EXAM_FILES），D8 檢查、寫作索引與檔案大小統計都靠這個區分
 *   bank/index.json      題庫練習：已通過自動驗證（verified）的 AI 題組摘要；沒有題組時是空陣列
 *   bank/groups/{uid}@{version}.json  一個 AI 題組（題目＋解析＋中譯＋排除法表；不含生成與驗證細節）
 *                        挑選與輸出規則在 scripts/lib/bank-data.mjs
 *   writing/translation.json  寫作練習：每個中譯英題組的中文題目（不含官方譯文）
 *   writing/essay.json        寫作練習：每個作文題的說明、提示、圖的文字描述、字數要求與官方題本連結
 *   writing/bank/…            本站仿真中譯英與作文（AI 題庫的 translation、composition）：index、6 個難度列表、
 *                        每組的 prompts（作答前）與 answers（交出作答後才下載）。挑選與輸出規則在 scripts/lib/writing-bank.mjs，
 *                        選題規則和 Worker 的題目庫共用 packages/shared/scripts/bank-select.mjs
 *   bank/mock-pool.json  本站自組模擬考的組卷池：每種難度、每個大題的已發布題組（主題鍵、答案指紋、可交換的閱讀題、排除原因），
 *                        規則在 scripts/lib/bank-mock-pool.mjs（docs/design/bank-mock.md §4.7、§9.1）
 *   bank/paper-skills.json  加強卷的技能分布：每一組、每一題的技能代碼與誘答組成（只有組卷頁會下載），
 *                        規則在 scripts/lib/bank-paper-skills.mjs（docs/design/weak-paper.md §6.2）
 *   bank/sources.json    公開的來源登記（出處句、授權範圍、是否有效、到期日 ends_on；不含合約編號），
 *                        規則在 scripts/lib/item-sources.mjs（docs/design/weak-paper.md §8.3、§7.6）
 *   teach/english.json   聊天教學的候選索引：可以在對話裡當場作答的英文單選題（題號代號、技能、考的字、答對率；不含題目文字），
 *                        規則在 scripts/lib/teach-index.mjs（docs/design/chat-teaching.md），型別在 packages/shared/src/chat-teach.ts
 *   math/index.json、math/{id}.json、math/units.json（依單元練習的題目索引）、math/solutions/{id}.json、math/figures/{id}/*.png
 *                        數學歷屆試題（/math）：卷子摘要、卷子內容、本站詳解與圖檔。規則在 scripts/lib/math-data.mjs
 *                        （docs/design/math.md P2）；前端型別在 src/data/math.ts 與 packages/shared/src/math-exam.ts
 *   social/index.json、social/{id}.json、social/solutions/{id}.json、social/units.json、social/unit-items.json、social/figures/{id}/*
 *                        學測社會科歷屆試題：卷子摘要、卷子內容、本站詳解、單元清單、每題的單元與圖檔。規則在 scripts/lib/social-data.mjs；前端型別在 packages/shared/src/social-exam.ts
 *   science/index.json、science/{id}.json、science/solutions/{id}.json、science/figures/{id}/*
 *                        自然科歷屆試題：卷子摘要、卷子內容、本站詳解與圖檔。規則在 scripts/lib/science-data.mjs；前端型別在 src/features/science/data.ts
 *   zh-writing/prompts.json  國寫範文獨立頁的歷屆國寫題目（題本的題目、素材、引導問題與字數規定；沒有參考答案、評分原則或佳作）。
 *                        原樣輸出（加 version），型別與守衛在 packages/shared/src/zh-writing-prompts.ts；Worker 另外打包同一份
 *
 * 前端對應的型別在 apps/web/src/data/vocab.ts、exams.ts、scoreScales.ts、bank.ts、src/features/writing/data.ts、
 * src/features/writing/bank/data.ts、src/features/mock/bank/pool.ts、src/features/mock/bank/paperSkills.ts；
 * 這裡改了輸出格式，那邊要一起改（npm run check:data -w @gsat/web 會用 tsc 比對）。
 *
 * 另外檢查 PDF 字型（scripts/font-coverage.mjs）：試題裡的每個字元都要在 src/features/pdf/fonts/ 的字型子集裡有字形，
 * 否則下載的考試格式 PDF 會出現方框；缺字時建置失敗，修法見 src/features/pdf/fonts/README.md。
 *
 * 為什麼在建置時轉檔，而不是讓前端直接讀 data/：
 *   - lexicon.json 有 22 MB，裡面大半是前端用不到的欄位（WordNet 上位詞、內部重要度特徵、來源旗標）；
 *     先切成「精簡索引＋各級檔案」，第一次進單字頁只要下載索引。
 *   - 試題檔裡有 repo 內部路徑（sources）、解析紀錄（extraction）、評分原則全文（scoring_notes）與
 *     中譯英的官方參考譯文，後三者是內部資料或不能公開轉載的內容（docs/research/04-data-sources-licensing.md §4、
 *     站主決定 D8），不該出現在公開網站上；輸出前會再檢查一次（assertNoOfficialTranslations）。
 *   - 輸出檔案的形狀在這裡用程式檢查一次，前端的型別才敢只做最上層的檢查。
 *
 * 只用 Node 22 內建模組（零依賴），Vercel 建置環境、CI、本機都能直接跑。
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { FONTS_DIR, bankPrintableCoverage, checkFontCoverage, vocabPrintableCoverage } from './font-coverage.mjs';
import {
  BANK_SELECT_SCRIPT,
  BankSelectError,
  OFFICIAL_RUN_WORDS,
  PUBLISHER_SKIP_REASON_LABELS,
  readUnpublish,
  selectPublisherGroups,
  wordRuns,
} from '../../../packages/shared/scripts/bank-select.mjs';
import { BANK_DATA_SCRIPT, BankDataError, SKIP_REASON_LABELS, buildBankData, practiceGroupPath, publisherAnswerKey } from './lib/bank-data.mjs';
import {
  ITEM_SOURCES_SCRIPT,
  ItemSourcesError,
  SOURCES_PATH,
  effectiveSources,
  publicSourceRegistry,
  readSourceRegistry,
  selectableSources,
  sourceLogLines,
  taiwanToday,
} from './lib/item-sources.mjs';
import { BANK_MOCK_LETTERS_SCRIPT } from './lib/bank-mock-letters.mjs';
import { BANK_MOCK_POOL_SCRIPT, BankMockPoolError, MOCK_POOL_PATH, buildMockPool, mockPoolLogLines, readTopicPlans } from './lib/bank-mock-pool.mjs';
import { BANK_MOCK_THEMES_SCRIPT } from './lib/bank-mock-themes.mjs';
import { MATH_DATA_SCRIPT, MathDataError, buildMathData } from './lib/math-data.mjs';
import { SCIENCE_DATA_SCRIPT, ScienceDataError, buildScienceData } from './lib/science-data.mjs';
import { SOCIAL_DATA_SCRIPT, SocialDataError, buildSocialData } from './lib/social-data.mjs';
import { BANK_PAPER_SKILLS_SCRIPT, PAPER_SKILLS_PATH, buildPaperSkills } from './lib/bank-paper-skills.mjs';
import { TEACH_INDEX_MAX_BYTES, TEACH_INDEX_PATH, TEACH_INDEX_SCRIPT, buildTeachIndex } from './lib/teach-index.mjs';
import { SCORE_SCALES_SCRIPT, ScoreScalesError, buildScoreScales } from './lib/score-scales.mjs';
import {
  WRITING_BANK_INDEX_PATH,
  WRITING_BANK_LISTS,
  WRITING_BANK_SCRIPT,
  WRITING_SKIP_REASON_LABELS,
  WritingBankError,
  assertWritingBankOutputs,
  buildWritingBank,
  writingBankAnswersPath,
  writingBankListPath,
  writingBankPromptPath,
} from './lib/writing-bank.mjs';

// ---------------------------------------------------------------------------
// 路徑：一律從這個檔案的位置推算，不依賴目前工作目錄。
// npm 執行 prebuild 時的工作目錄是 apps/web，但 Vercel、CI 或手動執行都可能從別處呼叫。
// ---------------------------------------------------------------------------

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const WEB_DIR = path.resolve(path.dirname(SCRIPT_PATH), '..');
const REPO_ROOT = path.resolve(WEB_DIR, '..', '..');
const DATA_DIR = path.join(REPO_ROOT, 'data');
const OUT_DIR = path.join(WEB_DIR, 'public', 'data');

const INPUTS = {
  lexicon: path.join(DATA_DIR, 'vocab', 'lexicon.json'),
  wordFrequency: path.join(DATA_DIR, 'exams', 'stats', 'word-frequency.json'),
  examsDir: path.join(DATA_DIR, 'exams', 'parsed'),
  manifest: path.join(DATA_DIR, 'exams', 'manifest.json'),
  gsatSpec: path.join(DATA_DIR, 'exams', 'gsat-spec.json'),
};

/**
 * AI 題庫。和 INPUTS 分開：題庫還在陸續出題，目錄不存在或是空的都是正常狀態，不能讓建置失敗。
 * 環境變數 GSAT_BANK_DIR 可以改指到別的目錄（例如本機用 apps/web/tests/fixtures/bank/v1 的範例題組預覽練習頁）。
 */
const BANK_DIR = process.env.GSAT_BANK_DIR ? path.resolve(process.env.GSAT_BANK_DIR) : path.join(DATA_DIR, 'bank', 'v1');
/** 人工審核下架清單（docs/design/bank-writing.md §4.2）：格式錯或路徑不存在時建置失敗（fail closed）。 */
const UNPUBLISH_FILE = path.join(DATA_DIR, 'unpublish.jsonl');
/**
 * 題目來源登記與出版社正規化檔（docs/design/weak-paper.md §8.3、§8.4）。兩者都可以不存在（只有本站題庫）。
 * 環境變數 GSAT_PUBLISHER_DIR、GSAT_SOURCES_FILE 可以改指到別的目錄（例如本機用 tools/tests/data/publisher 的合成題組預覽）。
 */
const SOURCES_FILE = process.env.GSAT_SOURCES_FILE ? path.resolve(process.env.GSAT_SOURCES_FILE) : path.join(DATA_DIR, 'sources.json');
const PUBLISHER_DIR = process.env.GSAT_PUBLISHER_DIR ? path.resolve(process.env.GSAT_PUBLISHER_DIR) : path.join(DATA_DIR, 'publisher');
/** 國寫範文獨立頁的歷屆國寫題目（docs/design/assistant-subjects.md「國寫範文」的「獨立頁」）：必須存在、格式要對。 */
const ZH_WRITING_PROMPTS_FILE = path.join(DATA_DIR, 'zh-writing', 'prompts.json');
const ZH_WRITING_PROMPTS_FORMAT = 'gsat-zh-writing-prompts/v1';
/**
 * 學測數學歷屆試題（docs/design/math.md P2）。試題目錄必須存在；詳解目錄由另一條流程陸續寫入，可以不存在。
 */
const MATH_PARSED_DIR = path.join(DATA_DIR, 'exams', 'parsed-math');
const MATH_SOLUTIONS_DIR = path.join(DATA_DIR, 'exams', 'math-solutions');
const MATH_MANIFEST_FILE = path.join(DATA_DIR, 'exams', 'math-manifest.json');
/** 學測社會科歷屆試題（docs/social-exam-json-schema.md）。 */
const SOCIAL_PARSED_DIR = path.join(DATA_DIR, 'exams', 'parsed-social');
/** 社會科本站詳解（陸續寫入，可以不存在）與單元清單（docs/social-solutions-guide.md）。 */
const SOCIAL_SOLUTIONS_DIR = path.join(DATA_DIR, 'exams', 'social-solutions');
const SOCIAL_UNITS_FILE = path.join(DATA_DIR, 'exams', 'social-units.json');
/** 自然科歷屆試題與本站詳解（docs/science-exam-json-schema.md）。 */
const SCIENCE_PARSED_DIR = path.join(DATA_DIR, 'exams', 'parsed-science');
const SCIENCE_SOLUTIONS_DIR = path.join(DATA_DIR, 'exams', 'science-solutions');
/** 寫作題庫的 SVG 清理（版本雜湊用：清理規則改了，輸出就可能改變）。 */
const SVG_SANITIZE_SCRIPT = path.join(REPO_ROOT, 'packages', 'shared', 'scripts', 'svg-sanitize.mjs');
/** PDF 字型的缺字檢查（版本雜湊用：自組模擬考的組卷池依它判斷題本缺字的題組）。 */
const FONT_COVERAGE_SCRIPT = path.join(WEB_DIR, 'scripts', 'font-coverage.mjs');
/**
 * 題庫的主題規劃（自組模擬考的主題鍵用其中的 keywords、angle_en，lib/bank-mock-themes.mjs）。可以不存在。
 * 和 BANK_DIR 一樣跟著 GSAT_BANK_DIR 走：指到別的題庫時，用那個題庫旁邊的規劃檔。
 */
const TOPIC_PLAN_FILES = ['topic-plan.json', 'topic-plan-writing.json'].map((f) => path.join(path.dirname(BANK_DIR), f));

/** 精簡索引 gzip 後的上限。索引在第一次進單字頁就要下載，超過就讓建置失敗，逼自己先想辦法瘦身。 */
const VOCAB_INDEX_GZIP_BUDGET = 300 * 1024;

/** 精簡索引的中文只取第一行釋義的前幾個義項：列表與「看英選中」選項要短，完整釋義在各級檔案。 */
const INDEX_GLOSS_SENSES = 3;

/** 同義詞、反義詞各最多保留幾個（依 WordNet 義項順序，常用義在前）。詞彙表內的字一律保留。 */
const MAX_RELATED_OUTSIDE_LIST = 8;

const VOCAB_LEVELS = /** @type {const} */ ([1, 2, 3, 4, 5, 6]);
const EXAM_SCHEMA = 'gsat-exam/v1.1';
const TATOEBA_LICENSES = new Set(['CC-BY-2.0-FR', 'CC0-1.0']);
const CEFR_LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
/** 詞彙表的詞類寫法；前端 src/data/vocab.ts 的 VOCAB_POS 是封閉的聯集型別，出現新值要兩邊一起加。 */
const VOCAB_POS = new Set(['n.', 'v.', 'adj.', 'adv.', 'prep.', 'conj.', 'pron.', 'aux.', 'art.', '(n.)']);
const EXAM_ID_PATTERN = /^(gsat|ast)-\d{2,3}(-makeup)?$|^ref-\d{2,3}(-[a-z])?$/;
const SECTION_TYPES = new Set([
  'vocabulary', 'cloze', 'word_bank', 'structure', 'reading', 'mixed',
  'sentence_matching', 'short_answer', 'translation', 'composition', 'other',
]);
const QUESTION_MODES = new Set([
  'single_choice', 'multi_select', 'bank_choice', 'fill_in_blank',
  'short_answer', 'table_completion', 'translation', 'composition',
]);

/**
 * 試題檔中不輸出的小題欄位。
 * scoring_notes 是大考中心非選擇題評分原則的逐字全文：04 文件 §4 判斷評分原則受著作權保護，
 * 「不轉載全文……App 內只摘要重點並附連結」。前端改用 official_files 連到官方評分原則 PDF。
 */
const STRIPPED_QUESTION_FIELDS = ['scoring_notes'];

/**
 * 中譯英（mode: translation）小題另外不輸出的欄位：大考中心的官方參考譯文與其整理形式。
 * 站主決定 D8（docs/ROADMAP.md 決策表）：公開網站不顯示官方中譯英參考譯文（著作權風險，04 文件 §4.3），
 * 只顯示本站自撰的譯文並附官方評分原則連結。靜態檔任何人都下載得到，所以不能只在畫面上藏起來，資料檔本身就不能有。
 * 原始資料 data/exams/parsed 照舊保留，之後只在後端當 AI 批改的參考。
 * 選擇題代號答案、混合題填充／簡答的官方答案不受影響（題目本身的一部分，且多為一兩個字）。
 */
const TRANSLATION_STRIPPED_FIELDS = ['answer', 'accepted_answers', 'answer_segments', 'answer_variants', 'answer_is_composite'];

/** 官方譯文比對的最短長度：太短的片段（"Scientists are"）可能正常出現在別處，比對只會誤判。 */
const OFFICIAL_TRANSLATION_MIN_MATCH = 20;

/**
 * 中譯英小題的 tags 裡不輸出的鍵：topic 是整理資料時用英文寫的題意摘要，常常直接抄官方譯文的片段
 * （ref-102-b 中譯英1 的 topic 和官方譯文有連續 10 個字相同）。畫面用不到，乾脆不輸出。
 */
const TRANSLATION_STRIPPED_TAGS = ['topic'];

/**
 * 輸出的任何字串和官方譯文有這麼多個連續單字相同就算轉載（D8）。整句比對抓不到「改寫一兩個字、其餘照抄」的情況；
 * 太短（4、5 個字）又會誤判 "it is important for us" 這類常見片語。
 */
const OFFICIAL_TRANSLATION_RUN_WORDS = OFFICIAL_RUN_WORDS;

/** manifest 的 subkind → 畫面上的檔案名稱（manifest 的 label 各年寫法不一，參考試卷甚至只寫「英文」）。 */
const OFFICIAL_FILE_LABELS = {
  paper: '試題（PDF）',
  paper_word: '試題（Word）',
  answer: '選擇題答案',
  scoring: '非選擇題評分原則',
  pd_table: '答對率及鑑別度',
  option_analysis: '選擇題選項分析',
  nonmc_score_dist: '非選擇題分數人數統計',
  cover: '封面',
  answer_sheet: '答題卷',
  answer_sheet_a4: '答題卷（A4）',
  exam_spec: '考試說明',
  analysis: '試題解析',
  paper_note: '試題說明',
};

const EXAM_KIND_ORDER = { gsat: 0, ast: 1, reference: 2 };

/** exams/ 底下不是單份考卷的檔案（列表、級分對照）；其餘 exams/*.json 都是 {id}.json。 */
const EXAM_DIR_NON_EXAM_FILES = new Set(['index.json', 'score-scales.json']);

/** 輸出路徑是不是單份考卷（exams/{id}.json）。 @param {string} rel */
function isExamFile(rel) {
  return rel.startsWith('exams/') && !EXAM_DIR_NON_EXAM_FILES.has(rel.slice('exams/'.length));
}

// ---------------------------------------------------------------------------
// 輸入資料的型別（只描述這裡會讀的欄位；完整格式見 data/vocab/lexicon-report.md、docs/exam-json-schema.md）
// ---------------------------------------------------------------------------

/**
 * @typedef {{ pos?: string | null, text: string, match: boolean, domain?: string }} LexZhLine
 * @typedef {{ form: string, type: string, ipa: string | null, zh: string[] }} LexVariantInfo
 * @typedef {{ word: string, in_list: boolean, level?: number, entry_ids?: string[] }} LexRelated
 * @typedef {{ synonyms: LexRelated[] }} LexSense
 * @typedef {{ senses: LexSense[], antonyms: LexRelated[] }} LexWordnet
 * @typedef {{ entry_id: string, word: string, level: number }} LexFamilyMember
 * @typedef {{
 *   tatoeba_id: number, en: string, zh: string, author: string | null, license: string, url: string,
 *   zh_id: number, zh_author: string | null, zh_license: string, zh_converted: boolean, within_level: boolean
 * }} LexExample
 * @typedef {{ level: string, source: string }} LexCefr
 * @typedef {{
 *   entry_id: string, word: string, level: number, pos: string[], variants: string[], raw: string,
 *   forms: Record<string, string>, ipa: string | null, ipa_source?: { source: string } | null, zh: LexZhLine[], variant_info?: LexVariantInfo[],
 *   en_def: string | null, wordnet: LexWordnet | null, family: LexFamilyMember[], examples: LexExample[],
 *   cefr: LexCefr | null, cambridge_url: string
 * }} LexEntry
 * @typedef {{
 *   word: string, level: number, pos: string[], answer: number, answer_in_phrase: number, distractor: number,
 *   stem: number, passage: number, total: number, exams: number, exams_current: number, exam_ids: string[]
 * }} FreqEntry
 * @typedef {{ entries: FreqEntry[], never_seen: string[] }} WordFrequencyFile
 * @typedef {{ local_path: string, url: string, subkind: string, format: string, target: string | null }} ManifestItem
 * @typedef {{ items: ManifestItem[] }} ManifestFile
 * @typedef {Record<string, unknown>} JsonObject
 */

// ---------------------------------------------------------------------------
// 共用小工具
// ---------------------------------------------------------------------------

class BuildDataError extends Error {}

/** @param {unknown} v @returns {v is JsonObject} */
function isObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** @param {string} file */
function relative(file) {
  return path.relative(REPO_ROOT, file) || '.';
}

/**
 * 讀 JSON；檔案不存在或格式壞掉時丟出看得懂的錯誤（含 repo 內相對路徑）。
 * @param {string} file
 * @returns {unknown}
 */
function readJson(file) {
  if (!existsSync(file)) throw new BuildDataError(`找不到輸入檔 ${relative(file)}`);
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new BuildDataError(`${relative(file)} 不是合法的 JSON：${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * 輸出前的契約檢查；失敗就中止建置，錯誤訊息要能直接定位到資料。
 * @param {unknown} condition
 * @param {string} message
 * @returns {asserts condition}
 */
function check(condition, message) {
  if (!condition) throw new BuildDataError(message);
}

/** @param {number} bytes */
function formatBytes(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : `${(bytes / 1024).toFixed(1)} KB`;
}

/** 最後輸出的檔案（相對 OUT_DIR）與內容；全部檢查通過才一次寫入。 @type {Map<string, string>} */
const outputs = new Map();
/** 原樣複製的二進位檔（數學的圖）：輸出路徑（相對 OUT_DIR）→ 來源檔。和 outputs 一起寫進暫存目錄。 @type {Map<string, string>} */
const assetOutputs = new Map();

/** @param {string} relPath @param {unknown} value */
function emit(relPath, value) {
  // 不縮排：這些檔案是給程式讀的，縮排只會增加下載量。
  outputs.set(relPath, JSON.stringify(value));
}

// ---------------------------------------------------------------------------
// 前置檢查：找不到 data/ 時要明確說明原因，而不是丟出一串 ENOENT。
// ---------------------------------------------------------------------------

function assertInputsExist() {
  if (!existsSync(DATA_DIR)) {
    throw new BuildDataError(
      [
        `找不到資料目錄 ${DATA_DIR}。`,
        '這個腳本假設自己位於 <repo>/apps/web/scripts/，資料在 <repo>/data/（工作目錄 apps/web 的上上層）。',
        '在 Vercel 上看到這個錯誤時，請確認專案的 Root Directory 是 repo 根目錄（vercel.json 所在處），',
        '而且 data/vocab、data/exams 有進版控。',
      ].join('\n'),
    );
  }
  const missing = Object.values(INPUTS).filter((p) => !existsSync(p));
  if (missing.length > 0) {
    throw new BuildDataError(`data/ 存在，但缺少下列輸入：\n${missing.map((p) => `  - ${relative(p)}`).join('\n')}`);
  }
}

// ---------------------------------------------------------------------------
// 資料版本：輸入檔＋這個腳本本身的內容雜湊。
// 用內容而不是 git commit 當版本，是因為本機常有尚未 commit 的資料；腳本也算進去，輸出格式改了版本才會跟著變。
// ---------------------------------------------------------------------------

/**
 * @param {string[]} files
 * @param {string[]} [extra]  檔案以外、也會改變輸出的輸入（例如依建置日期算出的來源狀態）
 */
function contentVersion(files, extra = []) {
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(relative(file));
    hash.update('\0');
    hash.update(readFileSync(file));
    hash.update('\0');
  }
  for (const x of extra) {
    hash.update(x);
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 12);
}

/** Vercel 建置時有 VERCEL_GIT_COMMIT_SHA；本機與 CI 退回 git 指令；都沒有（例如解壓縮的原始碼）就是 null。 */
function gitCommit() {
  const fromEnv = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA;
  if (fromEnv) return fromEnv.slice(0, 7);
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 單字
// ---------------------------------------------------------------------------

/**
 * 取前 n 個義項。ECDICT 的義項以「, 」或「; 」分隔，但括號裡也有逗號（「拿(自己或自己的力量, 才能等)」），
 * 所以只在括號外的分隔符號切；切在原字串上，保留原本的標點。
 * @param {string} text
 * @param {number} n
 */
function firstSenses(text, n) {
  let depth = 0;
  let seen = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? '';
    if ('([（【'.includes(ch)) depth += 1;
    else if (')]）】'.includes(ch)) depth = Math.max(0, depth - 1);
    else if (depth === 0 && ',;，；'.includes(ch)) {
      seen += 1;
      if (seen === n) return text.slice(0, i).trim();
    }
  }
  return text.trim();
}

/**
 * 「第一行中文」：第一個詞性和條目相符的行（lexicon 的 match），沒有就用第一行。
 * 不相符的行多半是其他詞性或專業領域（[計]、[經]）的意思，放在列表上會誤導。
 * @param {LexEntry} e
 */
function primaryZh(e) {
  return (e.zh.find((z) => z.match) ?? e.zh[0])?.text ?? '';
}

/**
 * 同義詞／反義詞：去重、排除和詞頭同字的，詞彙表內的字全部保留，表外的字最多 MAX_RELATED_OUTSIDE_LIST 個。
 * 表外的字（subject matter、cognitive content 這類）對高中生幫助有限，但完全拿掉又會讓很多 L5–6 的字沒有同義詞可看。
 * @param {LexRelated[]} list
 * @param {string} headword
 */
function relatedWords(list, headword) {
  const seen = new Set([headword.toLowerCase()]);
  /** @type {({ word: string, in_list: true, level: number, entry_id: string } | { word: string, in_list: false })[]} */
  const out = [];
  let outside = 0;
  for (const r of list) {
    const key = r.word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const entryId = r.entry_ids?.[0];
    if (r.in_list && entryId !== undefined && typeof r.level === 'number') {
      out.push({ word: r.word, in_list: true, level: r.level, entry_id: entryId });
    } else if (outside < MAX_RELATED_OUTSIDE_LIST) {
      outside += 1;
      out.push({ word: r.word, in_list: false });
    }
  }
  return out;
}

/** @param {FreqEntry | undefined} f */
function examFrequency(f) {
  return {
    total: f?.total ?? 0,
    answer: f?.answer ?? 0,
    answer_in_phrase: f?.answer_in_phrase ?? 0,
    distractor: f?.distractor ?? 0,
    stem: f?.stem ?? 0,
    passage: f?.passage ?? 0,
    exams: f?.exams ?? 0,
    exams_current: f?.exams_current ?? 0,
    exam_ids: f?.exam_ids ?? [],
  };
}

/**
 * Tatoeba 例句。CC BY 2.0 FR 的句子「必須標示作者」（Tatoeba Terms of Use §6.2），
 * 所以沒有作者的 CC BY 句子直接讓建置失敗，不讓它流到畫面上。
 * @param {LexExample} x
 * @param {string} where
 */
function example(x, where) {
  check(TATOEBA_LICENSES.has(x.license), `${where}：例句 #${x.tatoeba_id} 的授權 ${x.license} 不在允許清單`);
  check(TATOEBA_LICENSES.has(x.zh_license), `${where}：中文例句 #${x.zh_id} 的授權 ${x.zh_license} 不在允許清單`);
  check(x.license === 'CC0-1.0' || Boolean(x.author), `${where}：CC BY 例句 #${x.tatoeba_id} 缺作者，不能顯示`);
  check(x.zh_license === 'CC0-1.0' || Boolean(x.zh_author), `${where}：CC BY 中文例句 #${x.zh_id} 缺作者，不能顯示`);
  check(typeof x.url === 'string' && x.url.startsWith('https://tatoeba.org/'), `${where}：例句 #${x.tatoeba_id} 缺連結`);
  return {
    tatoeba_id: x.tatoeba_id,
    en: x.en,
    zh: x.zh,
    author: x.author ?? null,
    license: x.license,
    url: x.url,
    zh_id: x.zh_id,
    zh_author: x.zh_author ?? null,
    zh_license: x.zh_license,
    // 中文句的連結不另存（L1 光這一欄 gzip 後就約 29 KB）；前端用 src/data/vocab.ts 的 tatoebaSentenceUrl(zh_id) 組。
    zh_converted: x.zh_converted,
    within_level: x.within_level,
  };
}

/**
 * 各級檔案的完整條目。用白名單逐欄挑：lexicon 的 internal_core_flag、internal_star 是 ECDICT 的
 * Oxford／Collins 欄位，04 文件 §7.4 規定不能在介面顯示，連公開的 JSON 都不放。
 * @param {LexEntry} e
 * @param {FreqEntry | undefined} freq
 */
function vocabEntry(e, freq) {
  const where = `lexicon ${e.entry_id}`;
  return {
    id: e.entry_id,
    word: e.word,
    level: e.level,
    pos: e.pos,
    raw: e.raw,
    variants: e.variants,
    ipa: e.ipa ?? null,
    // 音標大多來自 ECDICT（MIT）；少數（14 筆）來自 Open English WordNet（CC BY 4.0，data/vocab/CREDITS.md §3）。
    // 只有 OEWN 的才標，講義印到這些音標時要附 OEWN 的出處（docs/design/vocab-handout.md 實作備註）。
    ...(e.ipa && e.ipa_source?.source === 'oewn' ? { ipa_source: 'oewn' } : {}),
    forms: e.forms,
    zh: e.zh.map((z) => ({ pos: z.pos ?? null, text: z.text, match: z.match, ...(z.domain ? { domain: z.domain } : {}) })),
    ...(e.variant_info && e.variant_info.length > 0
      ? { variant_info: e.variant_info.map((v) => ({ form: v.form, type: v.type, ipa: v.ipa ?? null, zh: v.zh })) }
      : {}),
    en_def: e.en_def ?? null,
    synonyms: relatedWords(e.wordnet?.senses.flatMap((s) => s.synonyms) ?? [], e.word),
    antonyms: relatedWords(e.wordnet?.antonyms ?? [], e.word),
    family: e.family.map((f) => ({ entry_id: f.entry_id, word: f.word, level: f.level })),
    examples: e.examples.map((x) => example(x, where)),
    cefr: e.cefr ? { level: e.cefr.level, source: e.cefr.source } : null,
    cambridge_url: e.cambridge_url,
    exam_stats: examFrequency(freq),
  };
}

function buildVocab() {
  const lexRaw = readJson(INPUTS.lexicon);
  check(Array.isArray(lexRaw), `${relative(INPUTS.lexicon)} 應該是陣列`);
  const lexicon = /** @type {LexEntry[]} */ (lexRaw);

  const wfRaw = readJson(INPUTS.wordFrequency);
  check(isObject(wfRaw) && Array.isArray(wfRaw.entries), `${relative(INPUTS.wordFrequency)} 缺少 entries 陣列`);
  const wordFrequency = /** @type {WordFrequencyFile} */ (/** @type {unknown} */ (wfRaw));

  // word-frequency.json 沒有存 entry_id，但它的 word|pos|level 和 lexicon 的 entry_id 組法相同（同一份詞彙表）。
  /** @type {Map<string, FreqEntry>} */
  const freqById = new Map();
  for (const f of wordFrequency.entries) freqById.set(`${f.word}|${f.pos.join('/')}|${f.level}`, f);

  const ids = new Set();
  /** @type {Map<number, ReturnType<typeof vocabEntry>[]>} */
  const byLevel = new Map(VOCAB_LEVELS.map((lv) => [lv, []]));
  const index = [];
  let matchedFreq = 0;

  for (const e of lexicon) {
    check(typeof e.entry_id === 'string' && !ids.has(e.entry_id), `lexicon 的 entry_id 缺漏或重複：${e.entry_id}`);
    ids.add(e.entry_id);
    const levelList = byLevel.get(e.level);
    check(levelList !== undefined, `lexicon ${e.entry_id} 的 level ${e.level} 不在 1–6`);
    check(Array.isArray(e.zh) && e.zh.length > 0, `lexicon ${e.entry_id} 沒有中文釋義`);
    check(e.pos.length > 0 && e.pos.every((p) => VOCAB_POS.has(p)), `lexicon ${e.entry_id} 的詞類 ${e.pos.join('/')} 不在已知清單`);
    check(e.cefr === null || CEFR_LEVELS.has(e.cefr.level), `lexicon ${e.entry_id} 的 CEFR 等級 ${e.cefr?.level} 不合法`);

    const freq = freqById.get(e.entry_id);
    if (freq) matchedFreq += 1;
    levelList.push(vocabEntry(e, freq));
    index.push({
      id: e.entry_id,
      word: e.word,
      level: e.level,
      pos: e.pos,
      // 只有 2.8% 的條目有變體（a/an、medium/media）；有才輸出，搜尋 an、media 時才找得到。
      ...(e.variants.length > 0 ? { variants: e.variants } : {}),
      zh: firstSenses(primaryZh(e), INDEX_GLOSS_SENSES),
      cefr: e.cefr?.level ?? null,
      exam_total: freq?.total ?? 0,
      exam_answer: freq?.answer ?? 0,
    });
  }

  // word-frequency 是另一個工具依「當時的」lexicon 算的；兩邊對不上表示其中一份過期，要重跑 tools/exam_stats.py。
  const unmatched = wordFrequency.entries.length - matchedFreq;
  check(unmatched === 0, `word-frequency.json 有 ${unmatched} 筆對不到 lexicon 的條目，請重跑 python3 tools/exam_stats.py`);

  return { index, byLevel };
}

// ---------------------------------------------------------------------------
// 歷屆試題
// ---------------------------------------------------------------------------

/** @param {string} key */
function isRawTagKey(key) {
  // grammar_point_raw、clue_raw、item_type_raw、word_requirement_raw 是 normalize 時保留的「改之前的原值」，
  // 只供資料查核，前端用正式欄位就好。
  return key.endsWith('_raw');
}

/**
 * 試題檔的契約檢查：前端型別（src/data/exams.ts）依賴的不變量。資料由另一條流程持續修改，
 * 在這裡擋下比在學生的畫面上壞掉好。
 * @param {JsonObject} exam
 * @param {string} file
 */
function checkExamContract(exam, file) {
  const at = relative(file);
  check(exam.schema === EXAM_SCHEMA, `${at}：schema 是 ${String(exam.schema)}，前端只支援 ${EXAM_SCHEMA}（v1 請先跑 tools/normalize_exams.py）`);
  check(typeof exam.id === 'string' && EXAM_ID_PATTERN.test(exam.id), `${at}：id ${String(exam.id)} 不符合命名規則`);
  check(`${exam.id}.json` === path.basename(file), `${at}：id ${exam.id} 和檔名不一致`);
  check(exam.exam === 'gsat' || exam.exam === 'ast' || exam.exam === 'reference', `${at}：exam 欄位不合法`);
  check(typeof exam.year === 'number' && typeof exam.full_score === 'number', `${at}：year、full_score 必須是數字`);
  check(exam.session === 'regular' || exam.session === 'makeup', `${at}：session 不合法`);
  check(Array.isArray(exam.sections) && exam.sections.length > 0, `${at}：沒有 sections`);
  for (const s of exam.sections) {
    check(isObject(s) && typeof s.type === 'string' && SECTION_TYPES.has(s.type), `${at}：大題 type 不合法（${isObject(s) ? String(s.id) : '?'}）`);
    check(Array.isArray(s.groups), `${at} ${s.id}：沒有 groups`);
    for (const g of s.groups) {
      check(isObject(g) && Array.isArray(g.questions) && Array.isArray(g.figures), `${at} ${s.id}：題組缺 questions 或 figures`);
      for (const q of g.questions) {
        const where = `${at} ${String(g.id)}/${isObject(q) ? String(q.label) : '?'}`;
        check(isObject(q) && typeof q.mode === 'string' && QUESTION_MODES.has(q.mode), `${where}：mode 不合法`);
        check(typeof q.no === 'number' && typeof q.label === 'string', `${where}：no 必須是數字、label 必須是字串`);
        check(isObject(q.tags), `${where}：tags 必須是物件`);
        const a = q.answer;
        if (q.mode === 'single_choice' || q.mode === 'bank_choice') check(typeof a === 'string', `${where}：單選題 answer 必須是字母`);
        else if (q.mode === 'multi_select') check(Array.isArray(a) && a.every((x) => typeof x === 'string'), `${where}：多選題 answer 必須是字母陣列`);
        else if (q.mode === 'composition') check(a === null, `${where}：作文 answer 必須是 null`);
        else check(a === null || typeof a === 'string', `${where}：answer 必須是字串或 null`);
      }
    }
  }
}

/**
 * sources 的本機路徑 → 大考中心官方檔案（網址來自 manifest）。對不到的路徑直接讓建置失敗：
 * 那代表 manifest 與試題檔不同步，前端的「官方 PDF」連結會少一份。
 * @param {JsonObject} sources
 * @param {Map<string, ManifestItem>} manifestByPath
 * @param {string} at
 */
function officialFiles(sources, manifestByPath, at) {
  const files = [];
  for (const [kind, value] of Object.entries(sources)) {
    const paths = Array.isArray(value) ? value : [value];
    for (const p of paths) {
      check(typeof p === 'string', `${at}：sources.${kind} 的值必須是字串`);
      const item = manifestByPath.get(p);
      check(item !== undefined, `${at}：sources.${kind} 的 ${p} 不在 data/exams/manifest.json`);
      const label = Object.hasOwn(OFFICIAL_FILE_LABELS, item.subkind)
        ? OFFICIAL_FILE_LABELS[/** @type {keyof typeof OFFICIAL_FILE_LABELS} */ (item.subkind)]
        : item.subkind;
      files.push({ kind, subkind: item.subkind, label, format: item.format, url: item.url });
    }
  }
  return files;
}

/**
 * @param {JsonObject} raw
 * @param {Map<string, ManifestItem>} manifestByPath
 * @param {string} file
 */
function examDetail(raw, manifestByPath, file) {
  const at = relative(file);
  // 去掉 sources（repo 內部路徑，換成 official_files）與 extraction（解析過程的內部紀錄）。
  const { sources, extraction, schema, id, exam, year, session, title, time_minutes, full_score, parts, sections, ...rest } = raw;
  check(isObject(sources) && typeof sources.paper === 'string', `${at}：缺少 sources.paper`);
  const paperItem = manifestByPath.get(sources.paper);
  const target = exam === 'reference' && (paperItem?.target === 'gsat' || paperItem?.target === 'ast') ? paperItem.target : null;
  const verified = isObject(extraction) && typeof extraction.verified_by === 'string' && extraction.verified_by !== '';

  // 中譯英的句型提示（tags.patterns）偶爾直接抄了官方譯文的片段當例句（ref-102-a 中譯英2）：
  // 和官方譯文有連續 OFFICIAL_TRANSLATION_RUN_WORDS 個單字相同的提示不輸出（D8），並提醒資料維護者改寫。
  const officialRuns = new Set(officialTranslationTexts(raw).flatMap((t) => wordRuns(t)));
  /** @param {JsonObject} q @param {unknown} patterns */
  const safePatterns = (q, patterns) => {
    if (!Array.isArray(patterns)) return patterns;
    return patterns.filter((p) => {
      if (typeof p !== 'string' || !wordRuns(p).some((r) => officialRuns.has(r))) return true;
      console.warn(`[build-data] 注意：${at} 第 ${String(q.label)} 題的句型提示含官方譯文片段，不輸出（請改寫資料）：${p.slice(0, 60)}`);
      return false;
    });
  };

  const outSections = /** @type {JsonObject[]} */ (sections).map((s) => {
    const { stats, groups, ...sectionRest } = s;
    /** @type {JsonObject} */
    const out = { ...sectionRest };
    if (isObject(stats)) {
      // stats.source 寫的是內部的統計檔名與工作表（stats-3.xls…），對學生沒有意義。
      const { source: _source, ...statsRest } = stats;
      out.stats = statsRest;
    }
    out.groups = /** @type {JsonObject[]} */ (groups).map((g) => ({
      ...g,
      questions: /** @type {JsonObject[]} */ (g.questions).map((q) => {
        /** @type {JsonObject} */
        const outQ = {};
        for (const [k, v] of Object.entries(q)) {
          if (STRIPPED_QUESTION_FIELDS.includes(k)) continue;
          if (q.mode === 'translation' && TRANSLATION_STRIPPED_FIELDS.includes(k)) continue;
          const dropTag = (/** @type {string} */ tk) => isRawTagKey(tk) || (q.mode === 'translation' && TRANSLATION_STRIPPED_TAGS.includes(tk));
          outQ[k] =
            k === 'tags' && isObject(v)
              ? Object.fromEntries(
                  Object.entries(v)
                    .filter(([tk]) => !dropTag(tk))
                    .map(([tk, tv]) => [tk, q.mode === 'translation' && tk === 'patterns' ? safePatterns(q, tv) : tv]),
                )
              : v;
        }
        return outQ;
      }),
    }));
    return out;
  });

  return {
    schema,
    id,
    exam,
    year,
    session,
    title,
    time_minutes,
    full_score,
    target,
    verified,
    official_files: officialFiles(sources, manifestByPath, at),
    ...(Array.isArray(parts) ? { parts } : {}),
    ...rest,
    sections: outSections,
  };
}

/**
 * 原始試題裡中譯英的官方譯文字串（answer、accepted_answers、answer_variants），給輸出後的比對用。
 * @param {JsonObject} raw
 * @returns {string[]}
 */
function officialTranslationTexts(raw) {
  /** @type {string[]} */
  const texts = [];
  for (const s of /** @type {JsonObject[]} */ (raw.sections)) {
    for (const g of /** @type {JsonObject[]} */ (s.groups)) {
      for (const q of /** @type {JsonObject[]} */ (g.questions)) {
        if (q.mode !== 'translation') continue;
        for (const v of [q.answer, q.accepted_answers, q.answer_variants].flat()) {
          if (typeof v === 'string' && v.trim().length >= OFFICIAL_TRANSLATION_MIN_MATCH) texts.push(v.trim());
        }
      }
    }
  }
  return texts;
}

// 連續 n 字的片段（wordRuns）與切字規則在 packages/shared/scripts/bank-select.mjs：寫作題庫的選題用同一套，兩邊判斷才會一致。

/** JSON 裡所有的字串值（不含鍵）。 @param {unknown} value @param {string[]} [out] */
function stringValues(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) stringValues(v, out);
  else if (isObject(value)) for (const v of Object.values(value)) stringValues(v, out);
  return out;
}

/**
 * 輸出的字串和官方譯文共用 OFFICIAL_TRANSLATION_RUN_WORDS 個以上連續單字的地方。
 * @param {unknown} parsed  輸出的 JSON（物件）
 * @param {string[]} officialTexts
 * @returns {string[]}  命中的片段（含是哪一段輸出文字）
 */
function sharedWordRuns(parsed, officialTexts) {
  const runs = new Set(officialTexts.flatMap((t) => wordRuns(t)));
  if (runs.size === 0) return [];
  /** @type {string[]} */
  const hits = [];
  for (const text of stringValues(parsed)) {
    const hit = wordRuns(text).find((r) => runs.has(r));
    if (hit) hits.push(`「${hit}」（${text.slice(0, 40)}…）`);
  }
  return hits;
}

/**
 * 輸出前的最後一道檢查（D8）：直接看「要寫出去的 JSON 字串」，不信任上面的刪除邏輯。
 *   1. 每份考卷的中譯英小題都不能有 TRANSLATION_STRIPPED_FIELDS 或 scoring_notes；
 *   2. 原始資料裡的官方譯文整句不能出現在輸出的任何地方（防止之後有人把譯文搬進 explanation、tags 之類的新欄位）；
 *   3. 輸出的任何字串都不能和官方譯文有連續 OFFICIAL_TRANSLATION_RUN_WORDS 個單字相同（抓「改幾個字、其餘照抄」）。
 *      考卷檔對照該份考卷的譯文；彙整型的檔案（寫作練習索引、題庫、試題索引）對照所有考卷的譯文。
 * 任何一項不符就讓建置失敗。
 * @param {Map<string, string>} files  相對路徑 → 輸出內容
 * @param {Map<string, string[]>} officialTextsById  考卷 id → 原始官方譯文
 */
function assertNoOfficialTranslations(files, officialTextsById) {
  /** @type {string[]} */
  const problems = [];
  const allOfficialTexts = [...officialTextsById.values()].flat();
  for (const [rel, content] of files) {
    if (!isExamFile(rel)) {
      // 單字檔（vocab/）只有詞彙表與 Tatoeba 例句，又是最大的幾個檔案，不逐句比對。
      if (rel.startsWith('vocab/')) continue;
      // 彙整型的檔案（寫作練習的索引、題庫、試題索引、級分對照）：任何一份考卷的官方譯文都不能出現。
      for (const text of allOfficialTexts) {
        if (content.includes(JSON.stringify(text).slice(1, -1))) problems.push(`${rel} 含有官方中譯英參考譯文：「${text.slice(0, 40)}…」`);
      }
      for (const hit of sharedWordRuns(JSON.parse(content), allOfficialTexts)) problems.push(`${rel} 和官方中譯英參考譯文有連續 ${OFFICIAL_TRANSLATION_RUN_WORDS} 個單字相同：${hit}`);
      if (rel.startsWith('writing/')) {
        // 寫作練習的題目物件也不能帶受保護欄位。
        const banned = [...TRANSLATION_STRIPPED_FIELDS, ...STRIPPED_QUESTION_FIELDS];
        const parsed = /** @type {JsonObject} */ (JSON.parse(content));
        for (const set of Array.isArray(parsed.sets) ? /** @type {JsonObject[]} */ (parsed.sets) : []) {
          for (const item of Array.isArray(set.items) ? /** @type {JsonObject[]} */ (set.items) : []) {
            const found = banned.filter((k) => Object.hasOwn(item, k));
            if (found.length > 0) problems.push(`${rel} ${String(set.exam_id)} 第 ${String(item.label)} 題含有不能公開的欄位：${found.join('、')}`);
          }
        }
      }
      continue;
    }
    const exam = /** @type {JsonObject} */ (JSON.parse(content));
    for (const s of /** @type {JsonObject[]} */ (exam.sections)) {
      for (const g of /** @type {JsonObject[]} */ (s.groups)) {
        for (const q of /** @type {JsonObject[]} */ (g.questions)) {
          const banned = [...(q.mode === 'translation' ? TRANSLATION_STRIPPED_FIELDS : []), ...STRIPPED_QUESTION_FIELDS];
          const found = banned.filter((k) => Object.hasOwn(q, k));
          if (found.length > 0) problems.push(`${rel} 第 ${String(q.label)} 題含有不能公開的欄位：${found.join('、')}`);
        }
      }
    }
    const examOfficial = officialTextsById.get(String(exam.id)) ?? [];
    for (const text of examOfficial) {
      // 輸出是 JSON.stringify 的結果，比對前把譯文用同樣方式跳脫（引號、反斜線）。
      if (content.includes(JSON.stringify(text).slice(1, -1))) {
        problems.push(`${rel} 含有官方中譯英參考譯文：「${text.slice(0, 40)}…」`);
      }
    }
    for (const hit of sharedWordRuns(exam, examOfficial)) problems.push(`${rel} 和官方中譯英參考譯文有連續 ${OFFICIAL_TRANSLATION_RUN_WORDS} 個單字相同：${hit}`);
  }
  check(
    problems.length === 0,
    `公開資料檔不能含大考中心的中譯英官方參考譯文（站主決定 D8）：\n${problems.map((p) => `  - ${p}`).join('\n')}`,
  );
}

/** @param {JsonObject} q */
function hasQuestionStats(q) {
  return isObject(q.stats) && Object.keys(q.stats).length > 0;
}

/** @param {ReturnType<typeof examDetail>} d */
function examSummary(d) {
  let questionCount = 0;
  let examHasStats = false;
  const sections = d.sections.map((s) => {
    const questions = /** @type {JsonObject[]} */ (s.groups).flatMap((g) => /** @type {JsonObject[]} */ (g.questions));
    const hasStats = isObject(s.stats) || questions.some(hasQuestionStats);
    questionCount += questions.length;
    examHasStats ||= hasStats;
    return {
      id: s.id,
      type: s.type,
      title: s.title,
      question_count: questions.length,
      points_total: s.points_total ?? null,
      has_stats: hasStats,
    };
  });
  return {
    id: d.id,
    exam: d.exam,
    year: d.year,
    session: d.session,
    title: d.title,
    time_minutes: d.time_minutes ?? null,
    full_score: d.full_score,
    target: d.target,
    verified: d.verified,
    question_count: questionCount,
    has_stats: examHasStats,
    sections,
  };
}

function buildExams() {
  const manifestRaw = readJson(INPUTS.manifest);
  check(isObject(manifestRaw) && Array.isArray(manifestRaw.items), `${relative(INPUTS.manifest)} 缺少 items 陣列`);
  const manifest = /** @type {ManifestFile} */ (/** @type {unknown} */ (manifestRaw));
  const manifestByPath = new Map(manifest.items.map((it) => [it.local_path, it]));

  const files = readdirSync(INPUTS.examsDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => path.join(INPUTS.examsDir, f));
  check(files.length > 0, `${relative(INPUTS.examsDir)} 裡沒有任何試題檔`);

  /** @type {Map<string, string[]>} */
  const officialTextsById = new Map();
  /** 原始考卷（含官方答案與評分原則）：只給寫作題庫的 D8 比對用，不輸出。 @type {JsonObject[]} */
  const raws = [];
  const details = files.map((file) => {
    const raw = readJson(file);
    check(isObject(raw), `${relative(file)} 的最上層應該是物件`);
    checkExamContract(raw, file);
    officialTextsById.set(String(raw.id), officialTranslationTexts(raw));
    raws.push(raw);
    return examDetail(raw, manifestByPath, file);
  });
  const summaries = details.map(examSummary).sort(
    (a, b) =>
      EXAM_KIND_ORDER[/** @type {keyof typeof EXAM_KIND_ORDER} */ (a.exam)] -
        EXAM_KIND_ORDER[/** @type {keyof typeof EXAM_KIND_ORDER} */ (b.exam)] ||
      /** @type {number} */ (b.year) - /** @type {number} */ (a.year) ||
      (a.session === b.session ? 0 : a.session === 'regular' ? -1 : 1) ||
      String(a.id).localeCompare(String(b.id)),
  );
  return { files, details, summaries, officialTextsById, raws };
}

// ---------------------------------------------------------------------------
// PDF 字型（考試格式 PDF 下載）
// ---------------------------------------------------------------------------

/**
 * PDF 字型缺字檢查（scripts/font-coverage.mjs）：輸出的試題字串都要有字形。
 * 單字講義（docs/design/vocab-handout.md §7.2）：條目會印的字串缺字也是錯誤；例句缺字只警告（講義不採用那一句）。
 * @param {ReturnType<typeof examDetail>[]} details
 * @param {{ entries: unknown[] }[]} vocabLevels  各級的完整條目（同 public/data/vocab/L*.json）
 */
function assertFontCoverage(details, vocabLevels) {
  const result = checkFontCoverage(details.map((d) => ({ id: String(d.id), exam: d })));
  const vocab = vocabPrintableCoverage(vocabLevels);
  result.errors.push(...vocab.errors);
  result.warnings.push(...vocab.warnings);
  for (const w of result.warnings) console.warn(`[build-data] 注意：${w}`);
  check(
    result.errors.length === 0,
    `PDF 字型缺字（下載的考試格式 PDF 會出現方框）：\n${result.errors.map((e) => `  - ${e}`).join('\n')}\n` +
      '修法：照 apps/web/src/features/pdf/fonts/README.md 重跑 scripts/fonts/subset_fonts.py（需要 Python 與 fonttools，只在開發機上跑）。',
  );
  return result.stats;
}

// ---------------------------------------------------------------------------
// 寫作練習（/writing）：中譯英題組與作文題目的索引
// ---------------------------------------------------------------------------

/**
 * 寫作練習的列表與作答頁只需要「中譯英」「英文作文」兩種大題，為此下載 66 份完整考卷太重，
 * 所以從已經去掉受保護欄位的考卷內容（examDetail 的輸出）另外整理兩個小檔：
 *   writing/translation.json  每個中譯英題組：中文題目、配分、本站的句型標註（**不含任何官方譯文**：輸入就已刪除，
 *                             輸出時 assertNoOfficialTranslations 再比對一次）
 *   writing/essay.json        每個作文題：說明、提示、圖的文字描述（原圖可能有第三方著作權，只附官方題本 PDF 連結）、
 *                             字數與段數要求
 * 順序沿用 exams/index.json（學測 → 指考 → 參考試卷，各自新到舊）。前端型別在 src/features/writing/data.ts。
 *
 * @param {ReturnType<typeof examDetail>[]} details
 * @param {ReturnType<typeof examSummary>[]} summaries
 */
function buildWriting(details, summaries) {
  const byId = new Map(details.map((d) => [String(d.id), d]));
  /** @type {JsonObject[]} */
  const translationSets = [];
  /** @type {JsonObject[]} */
  const essayPrompts = [];
  for (const summary of summaries) {
    const d = byId.get(String(summary.id));
    if (!d) continue;
    const files = /** @type {{ kind: string, url: string }[]} */ (d.official_files);
    const officialUrl = (/** @type {string} */ kind) => files.find((f) => f.kind === kind)?.url ?? null;
    const examRef = {
      exam_id: d.id,
      exam: d.exam,
      year: d.year,
      session: d.session,
      target: d.target,
      title: d.title,
      paper_url: officialUrl('paper'),
      scoring_url: officialUrl('scoring'),
    };
    for (const s of d.sections) {
      if (s.type !== 'translation' && s.type !== 'composition') continue;
      for (const g of /** @type {JsonObject[]} */ (s.groups)) {
        const questions = /** @type {JsonObject[]} */ (g.questions);
        const at = `${String(d.id)} ${String(g.id)}`;
        const common = {
          ...examRef,
          section_id: s.id,
          group_id: g.id,
          section_title: s.title,
          instructions: typeof s.instructions === 'string' ? s.instructions : '',
          points_total: typeof s.points_total === 'number' ? s.points_total : null,
          // 題組有選文時（例如 85 學測的中譯英嵌在英文短文裡、作文的背景提示）一併帶上，題目才看得懂。
          passage: typeof g.passage === 'string' ? g.passage : null,
          topic: isObject(g.tags) && typeof g.tags.topic === 'string' ? g.tags.topic : null,
        };
        if (s.type === 'translation') {
          const items = questions.map((q) => {
            check(q.mode === 'translation' && typeof q.stem === 'string' && q.stem.trim() !== '', `${at}：中譯英第 ${String(q.label)} 題缺少中文題目`);
            const tags = isObject(q.tags) ? q.tags : {};
            // 逐欄挑選，不展開 q：之後題目檔就算多了新欄位，也不會被帶進公開的索引。
            return {
              no: q.no,
              label: q.label,
              stem: q.stem,
              points: typeof q.points === 'number' ? q.points : null,
              patterns: Array.isArray(tags.patterns) ? tags.patterns.filter((p) => typeof p === 'string') : [],
            };
          });
          check(items.length > 0, `${at}：中譯英題組沒有題目`);
          translationSets.push({ ...common, items });
        } else {
          const q = questions[0];
          check(questions.length === 1 && q !== undefined && q.mode === 'composition', `${at}：作文題組應該剛好一題`);
          const tags = isObject(q.tags) ? q.tags : {};
          essayPrompts.push({
            ...common,
            label: q.label,
            stem: typeof q.stem === 'string' ? q.stem : null,
            figures: /** @type {JsonObject[]} */ (g.figures).map((f) => ({
              kind: f.kind,
              label: f.label ?? null,
              caption: f.caption ?? null,
              description: f.description,
              rows: f.rows ?? null,
            })),
            essay_type: typeof tags.essay_type === 'string' ? tags.essay_type : null,
            paragraphs: typeof tags.paragraphs === 'number' ? tags.paragraphs : null,
            word_count: isObject(tags.word_count) ? tags.word_count : null,
            answer_sheet_url: officialUrl('answer_sheet'),
          });
        }
      }
    }
  }
  return { translationSets, essayPrompts };
}

// ---------------------------------------------------------------------------
// 主程式
// ---------------------------------------------------------------------------

/**
 * 國寫範文獨立頁的歷屆國寫題目：粗略檢查格式與代號（逐欄的守衛在 shared 的 isZhWritingPromptFile，前端讀檔時用），原樣回傳。
 * @returns {Record<string, unknown>}
 */
function buildZhWritingPrompts() {
  const raw = readJson(ZH_WRITING_PROMPTS_FILE);
  check(isObject(raw) && raw.format === ZH_WRITING_PROMPTS_FORMAT && Array.isArray(raw.prompts), `${relative(ZH_WRITING_PROMPTS_FILE)} 的格式不對`);
  const ids = new Set();
  for (const p of raw.prompts) {
    check(isObject(p) && typeof p.id === 'string' && /^zh-1\d{2}-[12]$/.test(p.id) && !ids.has(p.id), `${relative(ZH_WRITING_PROMPTS_FILE)} 有一題的代號不對`);
    ids.add(p.id);
  }
  check(ids.size >= 10, `${relative(ZH_WRITING_PROMPTS_FILE)} 只有 ${ids.size} 題`);
  return raw;
}

function main() {
  const started = Date.now();
  assertInputsExist();

  const vocab = buildVocab();
  const exams = buildExams();
  // 級分對照（模擬考成績單）：轉換與檢查規則在 scripts/lib/score-scales.mjs。
  const scoreScales = buildScoreScales(readJson(INPUTS.gsatSpec), { label: relative(INPUTS.gsatSpec) });
  const unpublished = readUnpublish(UNPUBLISH_FILE, { repoRoot: REPO_ROOT });
  // 題目來源（docs/design/weak-paper.md §8.3、§7.6）：授權到期、停用、不允許公開的來源這次建置一律不輸出題組（fail closed）。
  const today = taiwanToday();
  const registry = readSourceRegistry(SOURCES_FILE, relative(SOURCES_FILE));
  const sources = effectiveSources(registry.sources, today);
  const writingBank = buildWritingBank({ bankDir: BANK_DIR, exams: exams.raws, unpublishFile: UNPUBLISH_FILE, repoRoot: REPO_ROOT, relative });
  const publisher = selectPublisherGroups(PUBLISHER_DIR, {
    sources: selectableSources(sources.effective),
    today,
    // D8 比對和寫作題選題同一份官方文字資料（bank-select.mjs 的 officialCorpus）。
    corpus: writingBank.corpus,
    contentKey: publisherAnswerKey,
    unpublished,
    repoRoot: REPO_ROOT,
    relative,
  });
  const bank = buildBankData(BANK_DIR, {
    relative,
    unpublished,
    repoRoot: REPO_ROOT,
    publisher: { chosen: publisher.chosen, sources: new Map(registry.sources.map((src) => [src.id, src])) },
  });
  const mockPool = buildMockBankPool(bank, writingBank);
  const math = buildMathData({
    parsedDir: MATH_PARSED_DIR,
    solutionsDir: MATH_SOLUTIONS_DIR,
    manifestFile: MATH_MANIFEST_FILE,
    repoRoot: REPO_ROOT,
    relative,
  });
  check(math.papers.length > 0, `${relative(MATH_PARSED_DIR)} 裡沒有任何數學試題檔`);
  const social = buildSocialData({
    parsedDir: SOCIAL_PARSED_DIR,
    solutionsDir: SOCIAL_SOLUTIONS_DIR,
    unitsFile: SOCIAL_UNITS_FILE,
    repoRoot: REPO_ROOT,
    relative,
  });
  check(social.papers.length > 0, `${relative(SOCIAL_PARSED_DIR)} 裡沒有任何社會科試題檔`);
  const science = buildScienceData({ parsedDir: SCIENCE_PARSED_DIR, solutionsDir: SCIENCE_SOLUTIONS_DIR, repoRoot: REPO_ROOT, relative });
  check(science.papers.length > 0, `${relative(SCIENCE_PARSED_DIR)} 裡沒有任何自然科試題檔`);
  const version = contentVersion([
    ITEM_SOURCES_SCRIPT,
    ...(registry.exists ? [SOURCES_FILE] : []),
    SCRIPT_PATH,
    BANK_DATA_SCRIPT,
    BANK_SELECT_SCRIPT,
    WRITING_BANK_SCRIPT,
    SVG_SANITIZE_SCRIPT,
    SCORE_SCALES_SCRIPT,
    ZH_WRITING_PROMPTS_FILE,
    BANK_MOCK_POOL_SCRIPT,
    BANK_MOCK_THEMES_SCRIPT,
    BANK_MOCK_LETTERS_SCRIPT,
    BANK_PAPER_SKILLS_SCRIPT,
    TEACH_INDEX_SCRIPT,
    FONT_COVERAGE_SCRIPT,
    MATH_DATA_SCRIPT,
    ...math.inputs,
    SOCIAL_DATA_SCRIPT,
    ...social.inputs,
    SCIENCE_DATA_SCRIPT,
    ...science.inputs,
    // 字型子集改變會改變哪些題組因為題本缺字不能組新卷（docs/design/bank-mock.md §7.6），資料版本要跟著變。
    ...fontVersionInputs(),
    INPUTS.lexicon,
    INPUTS.wordFrequency,
    INPUTS.manifest,
    INPUTS.gsatSpec,
    ...(existsSync(UNPUBLISH_FILE) ? [UNPUBLISH_FILE] : []),
    ...TOPIC_PLAN_FILES.filter((f) => existsSync(f)),
    ...exams.files,
    ...bank.inputs,
    ...writingBank.inputs,
    // 組卷池的 prev（舊版本的答案指紋）來自同一個 uid 較舊的 verified 版本檔。
    ...mockPool.inputs.filter((f) => !bank.inputs.includes(f) && !writingBank.inputs.includes(f)),
  ], [
    // 來源的實際狀態取決於建置日期（授權到期自動停用）：狀態變了，輸出就變，資料版本也要跟著變。
    JSON.stringify(sources.effective.map((e) => [e.entry.id, e.state])),
  ]);

  emit('vocab/index.json', { version, count: vocab.index.length, entries: vocab.index });
  for (const [level, entries] of vocab.byLevel) emit(`vocab/L${level}.json`, { version, level, count: entries.length, entries });
  emit('exams/index.json', { version, count: exams.summaries.length, exams: exams.summaries });
  for (const d of exams.details) emit(`exams/${d.id}.json`, d);
  emit('exams/score-scales.json', { version, ...scoreScales });
  emit('bank/index.json', { version, count: bank.entries.length, groups: bank.entries });
  for (const g of bank.groups) emit(practiceGroupPath(g), g);
  const writing = buildWriting(exams.details, exams.summaries);
  emit('writing/translation.json', { version, count: writing.translationSets.length, sets: writing.translationSets });
  emit('writing/essay.json', { version, count: writing.essayPrompts.length, prompts: writing.essayPrompts });
  emit(WRITING_BANK_INDEX_PATH, { version, count: writingBank.index.length, groups: writingBank.index });
  for (const [section, tier] of WRITING_BANK_LISTS) {
    const groups = writingBank.lists[section][tier] ?? [];
    emit(writingBankListPath(section, tier), { version, section_type: section, tier, count: groups.length, groups });
  }
  for (const f of writingBank.prompts) emit(writingBankPromptPath(f), f);
  for (const f of writingBank.answers) emit(writingBankAnswersPath(f), f);
  // 組卷池在算資料版本之前就產生了（它讀的舊版本檔要算進版本），版本在這裡填。
  emit(MOCK_POOL_PATH, { ...mockPool.pool, version });
  // 加強卷的技能分布（逐題的技能代碼與誘答組成；scripts/lib/bank-paper-skills.mjs，docs/design/weak-paper.md §6.2）。
  emit(PAPER_SKILLS_PATH, buildPaperSkills({ version, practice: bank.groups, writing: writingBank.index }));
  // 聊天教學的候選索引（scripts/lib/teach-index.mjs，docs/design/chat-teaching.md）：來源要有效、授權包含 ai_assist。
  const examsById = new Map(exams.details.map((d) => [String(d.id), d]));
  emit(TEACH_INDEX_PATH, buildTeachIndex({
    version,
    exams: exams.summaries.flatMap((x) => examsById.get(String(x.id)) ?? []),
    practice: bank.groups,
    aiSources: new Set(sources.effective.filter((e) => e.state === 'active' && e.entry.licence.scope.includes('ai_assist')).map((e) => e.entry.id)),
    lexicon: [...vocab.byLevel.values()].flat(),
  }));
  // 公開的來源登記（scripts/lib/item-sources.mjs，docs/design/weak-paper.md §8.3）：前端與 Worker 自己比對 ends_on。
  emit(SOURCES_PATH, publicSourceRegistry(sources.effective, version));
  // 國寫範文獨立頁的歷屆國寫題目（packages/shared/src/zh-writing-prompts.ts 的 ZH_WRITING_PROMPTS_PATH）。
  emit('zh-writing/prompts.json', { ...buildZhWritingPrompts(), version });
  // 學測數學歷屆試題（scripts/lib/math-data.mjs）：摘要、每卷內容、本站詳解（沒有詳解檔時 items 是空的）、圖檔。
  emit('math/index.json', { version, count: math.summaries.length, papers: math.summaries });
  emit('math/units.json', { version, count: math.unitItems.length, items: math.unitItems });
  for (const d of math.papers) emit(`math/${String(d.id)}.json`, d);
  for (const s of math.solutions) emit(`math/solutions/${s.id}.json`, { version, id: s.id, count: s.count, items: s.items });
  for (const [rel, source] of math.assets) assetOutputs.set(rel, source);
  for (const w of math.warnings) console.warn(`[build-data] 注意：${w}`);
  // 學測社會科歷屆試題（scripts/lib/social-data.mjs）：摘要、每卷內容、圖檔。
  emit('social/index.json', { version, count: social.summaries.length, papers: social.summaries });
  for (const d of social.papers) emit(`social/${d.id}.json`, d);
  emit('social/units.json', { version, count: social.units.length, units: social.units });
  emit('social/unit-items.json', { version, count: social.unitItems.length, items: social.unitItems });
  for (const s of social.solutions) emit(`social/solutions/${s.id}.json`, { version, id: s.id, count: s.count, items: s.items });
  for (const w of social.warnings) console.warn(`[build-data] 注意：${w}`);
  for (const [rel, source] of social.assets) assetOutputs.set(rel, source);
  // 自然科歷屆試題（scripts/lib/science-data.mjs）：摘要、每卷內容、本站詳解、圖檔。
  emit('science/index.json', { version, count: science.summaries.length, papers: science.summaries });
  for (const d of science.papers) emit(`science/${d.id}.json`, d);
  for (const s of science.solutions) emit(`science/solutions/${s.id}.json`, { version, ...s });
  for (const [rel, source] of science.assets) assetOutputs.set(rel, source);
  assertNoOfficialTranslations(outputs, exams.officialTextsById);
  // D8 第 4 道（docs/design/bank-writing.md §6）：寫作檔的禁止鍵、答案提前外流、官方文字（和選題同一支比對函式）、未清理的 SVG。
  assertWritingBankOutputs(outputs, writingBank.corpus);
  const fontStats = assertFontCoverage(exams.details, [...vocab.byLevel.values()].map((entries) => ({ entries })));

  /** @type {Record<string, { bytes: number, gzip_bytes: number }>} */
  const fileSizes = {};
  for (const [rel, content] of outputs) {
    const buf = Buffer.from(content, 'utf8');
    fileSizes[rel] = { bytes: buf.length, gzip_bytes: gzipSync(buf, { level: 9 }).length };
  }
  const indexGzip = fileSizes['vocab/index.json']?.gzip_bytes ?? 0;
  check(
    indexGzip <= VOCAB_INDEX_GZIP_BUDGET,
    `vocab/index.json gzip 後 ${formatBytes(indexGzip)}，超過預算 ${formatBytes(VOCAB_INDEX_GZIP_BUDGET)}。` +
      '請縮短索引欄位（例如 INDEX_GLOSS_SENSES），或和 UI 開發者討論後調整預算。',
  );

  const teachBytes = fileSizes[TEACH_INDEX_PATH]?.bytes ?? 0;
  check(teachBytes <= TEACH_INDEX_MAX_BYTES, `${TEACH_INDEX_PATH} 有 ${formatBytes(teachBytes)}，超過上限 ${formatBytes(TEACH_INDEX_MAX_BYTES)}（Worker 每次要讀整份）`);

  const questionCount = exams.summaries.reduce((n, s) => n + s.question_count, 0);
  emit('meta.json', {
    version,
    generated_at: new Date().toISOString(),
    git_commit: gitCommit(),
    exam_schema: EXAM_SCHEMA,
    counts: {
      vocab: vocab.index.length,
      vocab_by_level: Object.fromEntries([...vocab.byLevel].map(([lv, list]) => [String(lv), list.length])),
      exams: exams.summaries.length,
      questions: questionCount,
      bank_groups: bank.entries.length,
      writing_bank_groups: writingBank.index.length,
      math_papers: math.summaries.length,
      math_items: math.summaries.reduce((n, s) => n + s.question_count, 0),
      social_papers: social.summaries.length,
      social_items: social.summaries.reduce((n, s) => n + s.question_count, 0),
      science_papers: science.summaries.length,
      science_items: science.summaries.reduce((n, s) => n + s.question_count, 0),
    },
    files: fileSizes,
  });

  // 先寫到暫存目錄再整個換掉：中途失敗不會留下新舊混雜的資料，刪掉的考卷也不會殘留舊檔。
  const tmpDir = `${OUT_DIR}.tmp-${process.pid}`;
  rmSync(tmpDir, { recursive: true, force: true });
  for (const [rel, content] of outputs) {
    const file = path.join(tmpDir, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  for (const [rel, source] of assetOutputs) {
    const file = path.join(tmpDir, rel);
    mkdirSync(path.dirname(file), { recursive: true });
    copyFileSync(source, file);
  }
  rmSync(OUT_DIR, { recursive: true, force: true });
  renameSync(tmpDir, OUT_DIR);

  const sum = (/** @type {(rel: string) => boolean} */ pick) =>
    Object.entries(fileSizes).filter(([rel]) => pick(rel)).reduce((acc, [, s]) => ({ bytes: acc.bytes + s.bytes, gzip: acc.gzip + s.gzip_bytes }), { bytes: 0, gzip: 0 });
  const rows = [
    ['vocab/index.json', fileSizes['vocab/index.json']],
    ...VOCAB_LEVELS.map((lv) => [`vocab/L${lv}.json`, fileSizes[`vocab/L${lv}.json`]]),
    ['exams/index.json', fileSizes['exams/index.json']],
    ['exams/score-scales.json', fileSizes['exams/score-scales.json']],
    ['bank/index.json', fileSizes['bank/index.json']],
    [MOCK_POOL_PATH, fileSizes[MOCK_POOL_PATH]],
    [PAPER_SKILLS_PATH, fileSizes[PAPER_SKILLS_PATH]],
    [SOURCES_PATH, fileSizes[SOURCES_PATH]],
    [TEACH_INDEX_PATH, fileSizes[TEACH_INDEX_PATH]],
    ['writing/translation.json', fileSizes['writing/translation.json']],
    ['writing/essay.json', fileSizes['writing/essay.json']],
    [WRITING_BANK_INDEX_PATH, fileSizes[WRITING_BANK_INDEX_PATH]],
    ...WRITING_BANK_LISTS.map(([section, tier]) => [writingBankListPath(section, tier), fileSizes[writingBankListPath(section, tier)]]),
  ];
  const examFiles = sum(isExamFile);
  console.log(`[build-data] 版本 ${version}：單字 ${vocab.index.length} 筆、試題 ${exams.summaries.length} 份（${questionCount} 題），輸出到 ${relative(OUT_DIR)}/`);
  console.log(`[build-data] PDF 字型檢查通過：${fontStats.chars} 種字元都有字形；級分對照 ${scoreScales.years.map((y) => y.year).join('、')} 學年度`);
  for (const [rel, s] of rows) {
    if (typeof rel === 'string' && s && typeof s === 'object') console.log(`  ${rel.padEnd(44)} ${formatBytes(s.bytes).padStart(10)}  gzip ${formatBytes(s.gzip_bytes).padStart(9)}`);
  }
  console.log(`  ${'exams/{id}.json'.padEnd(44)} ${formatBytes(examFiles.bytes).padStart(10)}  gzip ${formatBytes(examFiles.gzip).padStart(9)}（${exams.details.length} 個檔案合計）`);
  for (const [label, prefix] of [['writing/bank/prompts/*', 'writing/bank/prompts/'], ['writing/bank/answers/*', 'writing/bank/answers/']]) {
    const t = sum((rel) => rel.startsWith(/** @type {string} */ (prefix)));
    const n = Object.keys(fileSizes).filter((rel) => rel.startsWith(/** @type {string} */ (prefix))).length;
    console.log(`  ${String(label).padEnd(44)} ${formatBytes(t.bytes).padStart(10)}  gzip ${formatBytes(t.gzip).padStart(9)}（${n} 個檔案合計）`);
  }
  logBank(bank);
  logSources(sources, publisher, registry.exists);
  logWritingBank(writingBank);
  logMockPool(mockPool);
  const mathFiles = sum((rel) => rel.startsWith('math/') && !rel.startsWith('math/solutions/') && rel !== 'math/index.json' && rel !== 'math/units.json');
  const solved = math.solutions.reduce((n, s) => n + s.count, 0);
  console.log(
    `[build-data] 數學：${math.summaries.length} 份卷子（${math.summaries.reduce((n, s) => n + s.question_count, 0)} 題）、` +
      `本站詳解 ${solved} 題、圖 ${math.assets.size} 張；math/{id}.json 合計 ${formatBytes(mathFiles.bytes)}（gzip ${formatBytes(mathFiles.gzip)}）`,
  );
  const socialFiles = sum((rel) => rel.startsWith('social/') && !rel.startsWith('social/solutions/') && rel !== 'social/index.json' && rel !== 'social/units.json' && rel !== 'social/unit-items.json');
  console.log(
    `[build-data] 社會：${social.summaries.length} 份卷子（${social.summaries.reduce((n, s) => n + s.question_count, 0)} 題）、` +
      `本站詳解 ${social.solutions.reduce((n, s) => n + s.count, 0)} 題、圖 ${social.assets.size} 張；social/{id}.json 合計 ${formatBytes(socialFiles.bytes)}（gzip ${formatBytes(socialFiles.gzip)}）`,
  );
  const scienceFiles = sum((rel) => rel.startsWith('science/') && rel !== 'science/index.json');
  console.log(
    `[build-data] 自然：${science.summaries.length} 份卷子（${science.summaries.reduce((n, s) => n + s.question_count, 0)} 題）、` +
      `本站詳解 ${science.solutions.reduce((n, s) => n + s.count, 0)} 題、圖 ${science.assets.size} 張；science/ 合計 ${formatBytes(scienceFiles.bytes)}（gzip ${formatBytes(scienceFiles.gzip)}）`,
  );
  console.log(`[build-data] 完成，用時 ${((Date.now() - started) / 1000).toFixed(1)} 秒`);
}

/** 字型子集檔與 metrics.json（資料版本的輸入）；目錄不存在時是空陣列。 */
function fontVersionInputs() {
  if (!existsSync(FONTS_DIR)) return [];
  return readdirSync(FONTS_DIR)
    .filter((f) => f.endsWith('.ttf.gz') || f === 'metrics.json')
    .sort()
    .map((f) => path.join(FONTS_DIR, f));
}

/**
 * 本站自組模擬考的組卷池（scripts/lib/bank-mock-pool.mjs）：題庫練習與寫作題庫這一次選題的結果，加上題本與解析的缺字
 * （font-coverage.mjs 的 bankPrintableCoverage；題本缺字的題組帶排除原因 glyph，解析與資料來源缺字只警告）。
 * 資料版本由呼叫端算完後再填進 pool.version。
 * @param {ReturnType<typeof buildBankData>} bank
 * @param {ReturnType<typeof buildWritingBank>} writingBank
 */
function buildMockBankPool(bank, writingBank) {
  const answersByKey = new Map(writingBank.answers.map((a) => [`${a.uid}@${a.version}`, a]));
  const glyphs = bankPrintableCoverage({
    practice: bank.groups,
    writing: writingBank.prompts.map((prompt) => ({ prompt, answers: answersByKey.get(`${prompt.uid}@${prompt.version}`) })),
  });
  // 規劃檔壞掉只警告（主題鍵是盡力而為），不讓網站建置失敗；資料版本照樣算進這些檔案，修好後組卷池會重新產生。
  const topicPlans = readTopicPlans(TOPIC_PLAN_FILES, relative);
  const result = buildMockPool({
    bankDir: BANK_DIR,
    publisherDir: PUBLISHER_DIR,
    practice: bank.groups,
    writing: writingBank.index,
    topicPlans: topicPlans.plans,
    glyphs: glyphs.missing,
    relative,
  });
  return { ...result, warnings: [...topicPlans.warnings, ...result.warnings] };
}

/** 組卷池的建置紀錄：供應表、排除的題組、沒有概念鍵的主題（lib/bank-mock-pool.mjs 的 mockPoolLogLines）與警告。 @param {ReturnType<typeof buildMockPool>} result */
function logMockPool(result) {
  for (const line of mockPoolLogLines(result)) console.log(line.startsWith(' ') ? line : `[build-data] ${line}`);
  for (const w of result.warnings) console.warn(`[build-data] 警告：${w}`);
}

/** 題庫的建置紀錄：收了幾組、略過了哪些（依原因統計）與警告。 @param {ReturnType<typeof buildBankData>} bank */
function logBank(bank) {
  if (bank.scanned === 0) {
    console.log(`[build-data] AI 題庫：${relative(BANK_DIR)} 還沒有題組檔，輸出空的 bank/index.json`);
    return;
  }
  /** @type {Map<string, number>} */
  const byReason = new Map();
  for (const s of bank.skipped) byReason.set(s.reason, (byReason.get(s.reason) ?? 0) + 1);
  const skipped = [...byReason].map(([reason, n]) => `${SKIP_REASON_LABELS[/** @type {keyof typeof SKIP_REASON_LABELS} */ (reason)] ?? reason} ${n}`);
  console.log(
    `[build-data] AI 題庫：掃描 ${bank.scanned} 個檔案，輸出 ${bank.entries.length} 組${skipped.length > 0 ? `；略過：${skipped.join('、')}` : ''}`,
  );
  for (const w of bank.warnings) console.warn(`[build-data] 警告：${w}`);
}

/**
 * 題目來源與出版社題組的建置紀錄：每個來源的狀態與發布的題組數、略過的出版社題組（依原因統計）、到期警告。
 * @param {ReturnType<typeof effectiveSources>} sources
 * @param {ReturnType<typeof selectPublisherGroups>} publisher
 * @param {boolean} registryExists
 */
function logSources(sources, publisher, registryExists) {
  if (!registryExists) console.log(`[build-data] 題目來源：${relative(SOURCES_FILE)} 不存在，只有本站題庫`);
  for (const line of sourceLogLines(sources.effective, publisher.bySource)) console.log(`[build-data] ${line}`);
  if (publisher.scanned > 0) {
    /** @type {Map<string, number>} */
    const byReason = new Map();
    for (const sk of publisher.skipped) byReason.set(sk.reason, (byReason.get(sk.reason) ?? 0) + 1);
    const skipped = [...byReason].map(([reason, n]) => `${PUBLISHER_SKIP_REASON_LABELS[/** @type {keyof typeof PUBLISHER_SKIP_REASON_LABELS} */ (reason)] ?? reason} ${n}`);
    console.log(`[build-data] 出版社題組：掃描 ${publisher.scanned} 個檔案，輸出 ${publisher.chosen.length} 組${skipped.length > 0 ? `；略過：${skipped.join('、')}` : ''}`);
  }
  for (const w of [...sources.warnings, ...publisher.warnings]) console.warn(`[build-data] 警告：${w}`);
}

/**
 * 本站仿真寫作題的建置紀錄（格式同 logBank）：收了幾組、略過了哪些（依原因統計）與警告。
 * @param {ReturnType<typeof buildWritingBank>} wb
 */
function logWritingBank(wb) {
  /** @type {Map<string, number>} */
  const byReason = new Map();
  // 題庫練習的題型（選擇題）對寫作選題是 unsupported_section，不必列出。
  for (const s of wb.skipped) if (s.reason !== 'unsupported_section') byReason.set(s.reason, (byReason.get(s.reason) ?? 0) + 1);
  const skipped = [...byReason].map(([reason, n]) => `${WRITING_SKIP_REASON_LABELS[/** @type {keyof typeof WRITING_SKIP_REASON_LABELS} */ (reason)] ?? reason} ${n}`);
  const bySection = (/** @type {string} */ s) => wb.index.filter((e) => e.section_type === s).length;
  console.log(
    `[build-data] 本站仿真寫作題：中譯英 ${bySection('translation')} 組、作文 ${bySection('composition')} 題${skipped.length > 0 ? `；略過：${skipped.join('、')}` : ''}`,
  );
  for (const w of wb.warnings) console.warn(`[build-data] 警告：${w}`);
}

try {
  main();
} catch (err) {
  if (
    err instanceof BuildDataError ||
    err instanceof BankDataError ||
    err instanceof ScoreScalesError ||
    err instanceof BankSelectError ||
    err instanceof WritingBankError ||
    err instanceof BankMockPoolError ||
    err instanceof ItemSourcesError ||
    err instanceof MathDataError ||
    err instanceof SocialDataError ||
    err instanceof ScienceDataError
  ) {
    console.error(`[build-data] 錯誤：${err.message}`);
    process.exit(1);
  }
  throw err;
}
