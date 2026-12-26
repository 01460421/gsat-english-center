/**
 * 家教用的科目、單元與題目格式（docs/design/tutor.md §2、§3），以及批改、難度、時間與提示檢查。網站、Worker、建置檢查共用同一份。
 *
 * 單元清單只有一份：data/subjects/{科目}/units.json（docs/subject-content-guide.md）。這裡的科目代碼就是那裡的資料夾名稱，
 * 單元代碼照抄，不另外取名。各科歷屆試題原本的標籤（trigonometry、his.Ba-4、gp:relative_clause）只當技能用，
 * 由建置時的一張對照表接到單元。
 * 題目、答案、提示、講解一律來自站內寫好、驗算過的資料；官方的非選擇題參考答案與評分原則沒有欄位可放。
 */
import { matchesShort, normalizeCell, normalizeShort } from './answer';
import type { ChatSubject } from './chat';
import { isTeachRef, TEACH_SECTIONS, type TeachRef } from './chat-teach';
import type { Tier } from './tiers';

// ───────────────────────── 科目 ─────────────────────────

export const TUTOR_SUBJECT_CODES = ['en', 'zh', 'zw', 'ma', 'mb', 'so', 'ns', 'mj', 'my', 'ph', 'ch', 'bi'] as const;
export type TutorSubject = (typeof TUTOR_SUBJECT_CODES)[number];
export type TutorFamily = 'english' | 'chinese' | 'math' | 'social' | 'science';

export interface TutorSubjectSpec {
  /** 按鈕上的短名稱；完整名稱在 units.json。 */
  label: string;
  exam: 'gsat' | 'ast';
  family: TutorFamily;
  /** 在聊天的哪一個科目底下。 */
  chat: ChatSubject;
  /** 歷屆考卷代號的開頭（學年度之前）；照各科匯入工具實際用的寫。國寫沒有逐題的考卷，是空的。 */
  papers: readonly string[];
}

export const TUTOR_SUBJECTS: Readonly<Record<TutorSubject, TutorSubjectSpec>> = {
  en: { label: '英文', exam: 'gsat', family: 'english', chat: 'english', papers: ['gsat', 'ast', 'ref'] },
  zh: { label: '國綜', exam: 'gsat', family: 'chinese', chat: 'chinese', papers: ['gsat-chinese'] },
  zw: { label: '國寫', exam: 'gsat', family: 'chinese', chat: 'chinese', papers: [] },
  ma: { label: '數學A', exam: 'gsat', family: 'math', chat: 'math', papers: ['gsat-matha'] },
  mb: { label: '數學B', exam: 'gsat', family: 'math', chat: 'math', papers: ['gsat-mathb'] },
  so: { label: '社會', exam: 'gsat', family: 'social', chat: 'social', papers: ['gsat-social'] },
  ns: { label: '自然', exam: 'gsat', family: 'science', chat: 'science', papers: ['gsat-nat'] },
  mj: { label: '數學甲', exam: 'ast', family: 'math', chat: 'math', papers: ['ast-matha'] },
  my: { label: '數學乙', exam: 'ast', family: 'math', chat: 'math', papers: ['ast-mathb'] },
  ph: { label: '物理', exam: 'ast', family: 'science', chat: 'science', papers: ['ast-phy'] },
  ch: { label: '化學', exam: 'ast', family: 'science', chat: 'science', papers: ['ast-chem'] },
  bi: { label: '生物', exam: 'ast', family: 'science', chat: 'science', papers: ['ast-bio'] },
};

export function isTutorSubject(v: unknown): v is TutorSubject {
  return typeof v === 'string' && Object.hasOwn(TUTOR_SUBJECTS, v);
}

/** 考卷 id → 科目：`{開頭}-{學年度}`，後面可以再接一段英文字（補考、參考試卷）。舊課綱數學（gsat-math-105）與不認得的回 null。 */
export function tutorSubjectOfPaper(id: string): TutorSubject | null {
  const m = /^([a-z]+(?:-[a-z]+)?)-\d{2,3}(?:-[a-z]+)?$/.exec(id);
  if (!m) return null;
  return TUTOR_SUBJECT_CODES.find((s) => TUTOR_SUBJECTS[s].papers.includes(m[1]!)) ?? null;
}

// ───────────────────────── 單元 ─────────────────────────

/** units.json 的 code：小寫英文、數字與底線（culture_practical、comparison_subjunctive、his01）。 */
export const TUTOR_UNIT_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;
/**
 * subject 是「內容放在哪一科」：數學B 有 9 個單元和數學A 共用（units.json 的 shared_from），學生從數B 進去時這裡也是 ma。
 * 進度因此只有一份，不會數A 學完、數B 又從頭來。畫面要顯示哪一科由目錄決定。
 */
export interface TutorUnitRef {
  subject: TutorSubject;
  unit: string;
}
export function isTutorUnitRef(v: unknown): v is TutorUnitRef {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  return isTutorSubject(r['subject']) && typeof r['unit'] === 'string' && TUTOR_UNIT_PATTERN.test(r['unit']);
}
/** 進度紀錄用的鍵：`ma/exp_log`。 */
export const tutorUnitKey = (u: TutorUnitRef): string => `${u.subject}/${u.unit}`;
export function parseTutorUnitKey(key: string): TutorUnitRef | null {
  const [subject, unit, ...rest] = key.split('/');
  const ref = { subject, unit };
  return rest.length === 0 && isTutorUnitRef(ref) ? ref : null;
}

/** 目錄的一個單元（由 units/index.json 轉，見 apps/web/src/data/units.ts）。 */
export interface TutorCatalogUnit {
  code: string;
  name: string;
  /** 內容實際放在哪一科；和所在科目相同時省略。 */
  home?: TutorSubject;
  /** 有重點、例題與自測（建置時每個單元都檢查）。 */
  ready: boolean;
  /** 可以自動批改的題數：[基礎, 進階, 頂標]。 */
  bank: [number, number, number];
  /** 111–115 年考過幾題（決定計畫與推薦的順序）；沒有資料是 0。 */
  exam_count: number;
  /** 「先要會」提到的單元（科目/單元），最多三個；課沒過時先帶學生去這裡。舊的目錄沒有這一欄。 */
  before?: string[];
  /** 先備的基礎能力代號（docs/design/foundation.md §3），由淺到深；沒有對應是空陣列。 */
  foundation: string[];
}
/** 162 個單元都要列出來；gzip 後 30 KB 以內。 */
export interface TutorCatalog {
  version: string;
  subjects: Array<{ subject: TutorSubject; units: TutorCatalogUnit[] }>;
}

// ───────────────────────── 題目代號 ─────────────────────────

/** 單元題庫的一題：`unit:ma.exp_log.b01#1`（科目、單元、bank-src 的題組 key、題號）。 */
const UNIT_ITEM = /^unit:([a-z]{2})\.([a-z][a-z0-9_]{0,39})\.([a-z0-9_]{1,12})#([1-9]\d?)$/;
/** 家教的題目代號：單元題庫，或聊天原本就有的歷屆與英文題庫代號。 */
export type TutorRef = TeachRef;
export interface ParsedTutorRef {
  source: 'unit' | 'bank' | 'exam';
  subject: TutorSubject;
  unit: string | null;
  paper: string | null;
  no: number;
}
export function parseTutorRef(ref: unknown): ParsedTutorRef | null {
  if (typeof ref !== 'string' || ref.length > 100) return null;
  const m = UNIT_ITEM.exec(ref);
  if (m) return isTutorSubject(m[1]) ? { source: 'unit', subject: m[1], unit: m[2]!, paper: null, no: Number(m[4]) } : null;
  if (!isTeachRef(ref)) return null;
  const at = ref.lastIndexOf('#');
  const no = Number(ref.slice(at + 1));
  // 原本的 bank: 只有英文題庫；其他科的題庫一律用 unit:。
  if (ref.startsWith('bank:')) return { source: 'bank', subject: 'en', unit: null, paper: null, no };
  const paper = ref.slice('exam:'.length, at);
  const subject = tutorSubjectOfPaper(paper);
  return subject === null ? null : { source: 'exam', subject, unit: null, paper, no };
}
export const isTutorRef = (v: unknown): v is TutorRef => parseTutorRef(v) !== null;
export const unitItemRef = (u: TutorUnitRef, group: string, no: number): TutorRef => `unit:${u.subject}.${u.unit}.${group}#${no}`;

// ───────────────────────── 單元檔（units/{科目}/{單元}/review.json、bank.json） ─────────────────────────

export interface TutorFigure {
  /** 相對 /data/ 的路徑。 */
  file: string;
  /** 給學生報讀、也給 AI 看的文字說明，不洩漏答案。 */
  alt: string;
  width: number;
  height: number;
}
export interface TutorTable {
  /** 沒有欄名列時是空陣列。 */
  head: string[];
  rows: string[][];
  caption?: string;
  source?: string;
}

/** 單元複習（gsat-unit-review/v1 去掉 sources）。文字用 $…$ 公式與 **粗體**，沒有 HTML。單元複習頁與家教讀同一個檔。 */
export interface TutorUnitReview {
  subject: TutorSubject;
  unit: string;
  overview: string;
  exam_focus: string;
  prerequisites: string[];
  skills: Array<{ id: string; name: string }>;
  key_points: Array<{ title: string; body: string; points: string[]; skill: string | null; figure: TutorFigure | null; table: TutorTable | null }>;
  essentials: Array<{ term: string; formula: string | null; meaning: string; condition: string | null }>;
  examples: Array<{ stem: string; figure: TutorFigure | null; steps: string[]; answer: string; takeaway: string; skill: string | null }>;
  mistakes: Array<{ wrong: string; why: string; right: string; skill?: string }>;
  self_check: Array<{ q: string; a: string; why: string; skill: string | null }>;
  last_minute: string[];
}

/** single 選一個；multi 選好幾個；cells 一格一格填；short 打一個短答案；self 自己對照檢核表（不批改、不算對錯）。 */
export const TUTOR_ANSWER_MODES = ['single', 'multi', 'cells', 'short', 'self'] as const;
export type TutorAnswerMode = (typeof TUTOR_ANSWER_MODES)[number];

export interface TutorItem {
  ref: TutorRef;
  /** 題幹、選項與答案的雜湊（8 碼）。題目改過就不同：舊的作答不再顯示，複習照排。 */
  rev: string;
  unit: TutorUnitRef;
  mode: TutorAnswerMode;
  /** 題型（詞彙、綜合測驗、閱讀…）；只有英文有，算時間用。 */
  section?: string;
  tier: Tier;
  /** units.json 的技能代碼，至少一個。 */
  skills: string[];
  /** 同一段資料的題組；單題是 null。一堂課同一組最多出 2 題。 */
  group: string | null;
  passage: string | null;
  /** 題幹；圖與表的位置是 [[FIG:1]]、[[TABLE:1]]。 */
  stem: string;
  figures: TutorFigure[];
  tables: TutorTable[];
  options: Array<{ key: string; text: string }>;
  /** 只有 cells：\square 是空格的 LaTeX。 */
  template?: string;
  /** single 一個代號；multi 代號陣列；cells 依格子順序；short 可以接受的寫法；self 是參考做法與檢核表。 */
  answer: string | string[];
  /** 由淺到深，0–3 層，通過 tutorHintLeaks。 */
  hints: string[];
  steps: string[];
  /** 選項代號 → 為什麼會選它、錯在哪（正解則是為什麼對）。 */
  option_notes: Record<string, string>;
  /** 這題最常見的錯。 */
  mistake: string | null;
  option_mistakes?: Record<string, TutorMistakeKind>;
  /** 歷屆題才有：出處與全國答對率（%）。 */
  origin?: string;
  rate?: number;
  /** 這題在哪一份各科模擬卷裡（ph-1）：練習時排在其他沒看過的題後面。 */
  mock?: string;
}
/**
 * 聊天讀得到、可以「問 AI」的題：單元題庫的全部；英文題庫只有單選的詞彙、綜合測驗、閱讀（chat/teach/load.ts 只會讀這三種）。
 * 其他的（文意選填、篇章結構、混合題）不放按鈕，免得學生按了才說不行。
 */
export const tutorAskable = (item: Pick<TutorItem, 'ref' | 'mode' | 'section'>): boolean =>
  item.ref.startsWith('unit:') || (item.mode === 'single' && (TEACH_SECTIONS as readonly string[]).includes(item.section ?? ''));

export interface TutorUnitBank {
  subject: TutorSubject;
  unit: string;
  items: TutorItem[];
  /** 有「另一次獨立作答、答案一致」紀錄的題組（bank-src 的 key）。 */
  solved: string[];
}

// ───────────────────────── 難度與時間 ─────────────────────────

/** 全站唯一的「答對率（0–1）→ 難度」：0.60 以上基礎、0.30 以上進階、其他頂標（docs/subject-content-guide.md、數學詳解同一組）。 */
export function tutorTierOf(rate: number): Tier {
  return rate >= 0.6 ? 'basic' : rate >= 0.3 ? 'advanced' : 'top';
}

const ENGLISH_SECONDS: Readonly<Record<string, number>> = { vocabulary: 40, cloze: 60, word_bank: 60, structure: 75, reading: 105, mixed: 120 };
/** 第一次讀一段共用選文要多花幾秒（英文短文、國文與社會的長資料）。 */
export const TUTOR_PASSAGE_SECONDS = 150;
/** 做一題大約幾秒（設計值，不含讀選文）；課、複習與計畫的時間都用它加總，不寫死一堂幾分鐘。 */
export function tutorItemSeconds(item: Pick<TutorItem, 'mode' | 'section' | 'unit'>): number {
  const family = TUTOR_SUBJECTS[item.unit.subject].family;
  if (item.mode === 'self') return 600;
  if (family === 'english') return ENGLISH_SECONDS[item.section ?? ''] ?? 60;
  if (family === 'math') return item.mode === 'single' ? 180 : 300;
  if (family === 'science') return item.mode === 'single' ? 120 : 180;
  return item.mode === 'single' ? 75 : 120;
}

// ───────────────────────── 作答與批改 ─────────────────────────

/** single 是代號；multi、cells 是陣列；short 是學生打的字（只留在這台裝置，不同步、不送 AI）。 */
export type TutorAnswer = string | string[];
const OPTION = /^[A-Z1-9]$/;
const CELL = /^(?:[0-9]|-|±|)$/;
export const TUTOR_ANSWER_ITEMS_MAX = 15;
export const TUTOR_SHORT_MAX = 40;

/** 可以離開這台裝置的作答：只有代號與格值，沒有學生打的字。 */
export function isTutorAnswer(v: unknown): v is TutorAnswer {
  if (typeof v === 'string') return OPTION.test(v);
  return Array.isArray(v) && v.length >= 1 && v.length <= TUTOR_ANSWER_ITEMS_MAX && v.every((x) => typeof x === 'string' && (OPTION.test(x) || CELL.test(x)));
}
/** 存檔前與讀舊紀錄時用：先把各種減號統一成「-」再檢查；不能存的（學生打的字）是 null。 */
export function cleanTutorAnswer(v: unknown): TutorAnswer | null {
  const x = Array.isArray(v) ? v.map((c) => (typeof c === 'string' ? normalizeCell(c) : c)) : v;
  return isTutorAnswer(x) ? x : null;
}

export const TUTOR_RESULTS = ['correct', 'partial', 'wrong', 'unanswered'] as const;
export type TutorResult = (typeof TUTOR_RESULTS)[number];

/** 程式批改，全站只有這一支。短答用 answer.ts 的規則（stem 用來看題目問的單位）。多選：全對才是 correct，錯的選項少到仍有分數是 partial（(n−2k)/n）；選填：每一格都對才算對；self 不批改。 */
export function gradeTutorItem(item: Pick<TutorItem, 'mode' | 'options' | 'answer' | 'stem'>, answer: TutorAnswer | null): TutorResult {
  if (item.mode === 'self' || answer === null) return 'unanswered';
  if (item.mode === 'single') {
    if (typeof answer !== 'string' || !item.options.some((o) => o.key === answer)) return 'unanswered';
    return answer === item.answer ? 'correct' : 'wrong';
  }
  if (!Array.isArray(item.answer)) return 'unanswered';
  if (item.mode === 'short') {
    if (typeof answer !== 'string' || normalizeShort(answer) === '') return 'unanswered';
    return matchesShort(answer, item.answer, item.stem) ? 'correct' : 'wrong';
  }
  if (!Array.isArray(answer)) return 'unanswered';
  if (item.mode === 'cells') {
    const key = item.answer.map(normalizeCell);
    const given = answer.map(normalizeCell);
    if (given.every((c) => c === '')) return 'unanswered';
    return given.length === key.length && key.every((c, i) => c === given[i]) ? 'correct' : 'wrong';
  }
  const keys = item.options.map((o) => o.key);
  const chosen = new Set(answer.filter((a) => keys.includes(a)));
  if (chosen.size === 0) return 'unanswered';
  const wrong = missedOptions(item, answer).length;
  return wrong === 0 ? 'correct' : keys.length - 2 * wrong > 0 ? 'partial' : 'wrong';
}

/** 多選判斷錯的選項（該選沒選、不該選卻選），照選項順序；回饋逐項列出。 */
export function missedOptions(item: Pick<TutorItem, 'options' | 'answer'>, answer: readonly string[]): string[] {
  const right = new Set(item.answer);
  const chosen = new Set(answer);
  return item.options.map((o) => o.key).filter((k) => chosen.has(k) !== right.has(k));
}

// ───────────────────────── 提示有沒有洩漏答案 ─────────────────────────

export type TutorHintLeak = 'says_answer' | 'names_option' | 'has_answer_text' | 'has_answer_words' | 'rules_out_all' | 'has_value';

/** 比對前把公式寫法攤平：\dfrac{9}{5}、\frac95 → 9/5，去掉 $、\、{}、*、空白，減號統一。 */
function flat(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\[dt]?frac\s*(\d)\s*(\d)/g, '$1/$2')
    .replace(/[−–]/g, '-')
    .replace(/[$\\{}*]/g, '')
    .toLowerCase();
}
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 整段出現，前後不能接英數字（避免 3 對到 13、art 對到 start）。一兩個字的數字太常見，不比對。 */
function contains(text: string, part: string): boolean {
  const p = part.replace(/\s+/g, ' ').trim().replace(/[.。]$/, '');
  if (p.length < 2 || /^-?\d{1,2}$/.test(p)) return false;
  return new RegExp(`(?<![a-z0-9.])${escape(p).replace(/ /g, '\\s*')}(?![a-z0-9])`).test(text);
}
const latinWords = (s: string): string[] => flat(s).match(/[a-z']+/g) ?? [];

/**
 * 一句提示有沒有把答案說出來；空陣列＝沒有抓到。建置時每一層都查，抓到的那一層與更深的不發布（safeHints）並列成待改清單。
 * 只抓得到照抄的寫法；換句話說仍然要靠寫手與驗題的人。
 */
export function tutorHintLeaks(hint: string, item: Pick<TutorItem, 'mode' | 'options' | 'answer' | 'template' | 'stem' | 'passage'>): TutorHintLeak[] {
  const out = new Set<TutorHintLeak>();
  const text = flat(hint);
  // 「把答案代回去檢查」「上一小題的答案」「注意答案的單位」是在教方法，其他提到答案的都算。
  if (/答案|正解|正確選項/.test(hint) && !/代回|代入|檢查|驗算|單位|上一?小?題|前面/.test(hint)) out.add('says_answer');
  if (item.mode === 'single' || item.mode === 'multi') {
    const right = new Set(typeof item.answer === 'string' ? [item.answer] : item.answer);
    for (const m of text.matchAll(/(?:選項?|應該是)\s*\(?([a-z1-9])\)?(?![a-z0-9])/g)) if (right.has(m[1]!.toUpperCase())) out.add('names_option');
    // 題目本來就寫出來的字不算洩漏。
    const given = flat(`${item.passage ?? ''} ${item.stem}`);
    const named = new Set(item.options.filter((o) => contains(text, flat(o.text)) && !contains(given, flat(o.text))).map((o) => o.key));
    const wrong = item.options.filter((o) => !right.has(o.key));
    // 每個選項都點到名是在請學生逐一比較，不算說出答案。
    if (named.size < item.options.length) {
      if ([...right].some((k) => named.has(k))) out.add('has_answer_text');
      else if (item.mode === 'single' && wrong.length > 1 && wrong.every((o) => named.has(o.key))) out.add('rules_out_all');
    }
    const source = ` ${latinWords(`${item.passage ?? ''} ${item.stem}`).join(' ')} `;
    const spoken = ` ${latinWords(hint).join(' ')} `;
    for (const o of item.options) {
      if (!right.has(o.key)) continue;
      const w = latinWords(o.text);
      for (let i = 0; i + 4 <= w.length; i += 1) {
        const run = ` ${w.slice(i, i + 4).join(' ')} `;
        // 四個字太短（含空格不到 14 個字元）的不算：公式裡的 x、h、a 不是英文句子。
        if (run.length >= 14 && spoken.includes(run) && !source.includes(run)) out.add('has_answer_words');
      }
    }
  } else if (item.mode === 'cells' && Array.isArray(item.answer) && item.template !== undefined) {
    let i = 0;
    const value = item.template.replace(/\\square/g, () => (item.answer as string[])[i++] ?? '');
    if (contains(text.replace(/\s+/g, ''), flat(value).replace(/\s+/g, ''))) out.add('has_value');
  } else if (item.mode === 'short' && Array.isArray(item.answer)) {
    if (item.answer.some((a) => contains(text, flat(a)))) out.add('has_value');
  }
  return [...out];
}

/**
 * 等號（或「就是」「得到」）後面直接寫出數字答案，例如「…，所以 n=20」。tutorHintLeaks 不比對一兩位數的答案（太常見），
 * 這裡只看等號後面的，用在第一次答錯時要不要給那個選項的說明，以及建置時列出要改寫的。
 */
export function statesNumber(text: string, item: Pick<TutorItem, 'mode' | 'options' | 'answer' | 'template'>): boolean {
  let i = 0;
  const raw =
    item.mode === 'single' ? [item.options.find((o) => o.key === item.answer)?.text ?? '']
    : item.mode === 'cells' ? [(item.template ?? '').replace(/\\square/g, () => (item.answer as string[])[i++] ?? '')]
    : item.mode === 'short' ? (item.answer as string[])
    : [];
  const said = flat(text).replace(/\s+/g, '');
  return raw.some((r) => {
    const n = flat(r).replace(/\s+/g, '');
    return /^-?\d+(?:\.\d+)?(?:\/\d+)?$/.test(n) && new RegExp(`(?:=|就是|得到|答案是|應該是|才是)${escape(n)}(?!\\d|\\.\\d|[/a-z^(])`).test(said);
  });
}

/**
 * 由淺到深，遇到第一層洩漏就停：後面的只會更接近答案。
 * reviewed：人看過的結論（data/subjects/hint-review.json），有結論的那一層以人的為準，沒有（null）才用自動檢查。
 */
export function safeHints(hints: readonly string[], item: Parameters<typeof tutorHintLeaks>[1], reviewed: (hint: string, layer: number) => 'ok' | 'leak' | null = () => null): string[] {
  const at = hints.findIndex((h, i) => (reviewed(h, i + 1) ?? (tutorHintLeaks(h, item).length > 0 ? 'leak' : 'ok')) === 'leak');
  return hints.slice(0, at === -1 ? 3 : Math.min(at, 3));
}

// ───────────────────────── 錯在哪一類 ─────────────────────────

export const TUTOR_MISTAKE_KINDS = ['concept', 'evidence', 'misread', 'overreach', 'not_stated', 'word_meaning', 'grammar', 'logic', 'calculation', 'careless', 'guess', 'time'] as const;
export type TutorMistakeKind = (typeof TUTOR_MISTAKE_KINDS)[number];
/** 畫面文字描述這一次作答，不描述學生這個人；next 是下次可以照做的一個動作。 */
export const TUTOR_MISTAKES: Readonly<Record<TutorMistakeKind, { label: string; next: string }>> = {
  concept: { label: '觀念不熟', next: '先看一次重點，再做一題同樣的。' },
  evidence: { label: '找錯地方', next: '先圈出題目的關鍵字，再回原文找那一句。' },
  misread: { label: '看錯題目', next: '先圈出題目問的是「正確」還是「錯誤」，再看選項。' },
  overreach: { label: '推得比原文多', next: '每個選項都問：這句話是哪一行說的？' },
  not_stated: { label: '選了原文沒說的內容', next: '在原文指不出那一句，就先不選。' },
  word_meaning: { label: '字看不懂', next: '先用前後兩句猜意思，再把字加進單字表。' },
  grammar: { label: '句子結構沒看出來', next: '先找主詞和動詞，再看空格缺什麼。' },
  logic: { label: '前後關係看反', next: '先看空格前後是同方向還是相反。' },
  calculation: { label: '算錯', next: '把算出來的數字代回題目檢查一次。' },
  careless: { label: '會做但填錯', next: '填完再對一次題號和選項。' },
  guess: { label: '用猜的', next: '這題照答錯處理，明天再做一次。' },
  time: { label: '時間不夠', next: '先跳過，做完會的再回來。' },
};
/** 答錯後給學生選的四個；其他的放在「其他」裡。 */
export const TUTOR_MISTAKE_CHOICES: Readonly<Record<TutorFamily, readonly TutorMistakeKind[]>> = {
  math: ['concept', 'calculation', 'misread', 'guess'],
  science: ['concept', 'calculation', 'misread', 'guess'],
  english: ['word_meaning', 'evidence', 'misread', 'guess'],
  chinese: ['word_meaning', 'evidence', 'misread', 'guess'],
  social: ['concept', 'evidence', 'misread', 'guess'],
};
/** 「其他」展開後列的：和前四個意思差不多的 not_stated（推得比原文多）不列，站內標註仍然會用。 */
export const TUTOR_MISTAKE_MORE: readonly TutorMistakeKind[] = TUTOR_MISTAKE_KINDS.filter((k) => k !== 'not_stated');
export function isTutorMistakeKind(v: unknown): v is TutorMistakeKind {
  return typeof v === 'string' && (TUTOR_MISTAKE_KINDS as readonly string[]).includes(v);
}
/** site＝選項的標註；student＝學生自己選（永遠優先）。不由 AI 猜。 */
export interface TutorMistake {
  kind: TutorMistakeKind;
  by: 'site' | 'student';
}

/** 英文題庫的誘答碼（READING_OPTION_CODES、MIXED_DISTRACTOR_CODES）→ 錯誤類別；正解的 E1、E2 不在表裡（漏選由程式當成 evidence）。 */
const TRAP_MISTAKES: Readonly<Record<string, TutorMistakeKind>> = {
  TI: 'misread',
  TN: 'evidence',
  OP: 'misread',
  SP: 'misread',
  OG: 'overreach',
  DS: 'evidence',
  NM: 'not_stated',
  LS: 'word_meaning',
  CX: 'word_meaning',
  SF: 'word_meaning',
  NA: 'evidence',
  VS: 'evidence',
  MT: 'misread',
  PL: 'evidence',
  PT: 'evidence',
  CT: 'misread',
  ST: 'misread',
  'ST*': 'misread',
};
export function mistakeOfTrap(code: string | null | undefined): TutorMistakeKind | null {
  return code != null && Object.hasOwn(TRAP_MISTAKES, code) ? TRAP_MISTAKES[code]! : null;
}
