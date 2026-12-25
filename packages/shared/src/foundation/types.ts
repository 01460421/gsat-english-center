/**
 * 基礎能力的內容格式（docs/design/foundation.md §3、§5、§6、§14；寫法見 docs/foundation-writing-guide.md）。
 * 全部是站內寫好的內容，執行時不呼叫 AI。檔案在 data/foundation/{學科}/：
 *   skills.json            能力表與檢查路線（SkillMapFile）
 *   lessons/{短名}.json    一個能力的短課、例題與固定題（LessonFile）
 *   tables/{名稱}.json     抽題用、查證過的資料（TableFile）
 * 另外 data/foundation/unit-links.json 是「單元 → 先學這幾個能力」（UnitLinksFile）。
 */
import type { Claim } from './expr';
import type { FoundationSubject, ItemLevel, ItemRef, SkillId } from './ids';
import type { UnitRef } from './units';

/** 內容的最低標準；檢查程式與寫作說明都看這裡。 */
export const CONTENT_MIN = {
  /** 短課的中文字數（不含算式）。 */
  lessonChars: [350, 600],
  blocks: [4, 6],
  mistakes: 2,
  hints: 3,
  options: 4,
  /** 各種來源的固定題：每一級至少幾題（practice＋review）、其中第 2、3 級各留幾題給複習。 */
  fixed: {
    calc: { perLevel: [2, 2, 2], review: 0, check: 0 },
    table: { perLevel: [2, 3, 3], review: 0, check: 0 },
    fixed: { perLevel: [6, 10, 10], review: 4, check: 4 },
  },
  /** 產生器：一個能力至少幾個題型家族；每一級所有家族合計至少幾題不同。 */
  families: { calc: 2, table: 2 },
  distinctPerLevel: { calc: 200, table: 20 },
  distinctTableTotal: 60,
  /** 檢查時每個家族每一級跑幾個種子。 */
  seeds: { ci: 100, full: 1_000 },
  goalChars: 40,
  secondsMax: 240,
} as const;

// ───────────────────────── 能力表 ─────────────────────────

/** 1 國中打底、2 國中完成、3 高中必修。只給排序與老師列印版用，學生畫面不顯示。 */
export type SkillStage = 1 | 2 | 3;
/** calc 程式算；table 從查證過的表抽；fixed 固定題。 */
export const SKILL_SOURCES = ['calc', 'table', 'fixed'] as const;
export type SkillSource = (typeof SKILL_SOURCES)[number];

export interface SkillInfo {
  id: SkillId;
  name: string;
  stage: SkillStage;
  source: SkillSource;
  /**
   * 不會這些就做不了。同學科的才會影響「今天能不能排」與往前推定；跨學科的只用來建議，永遠不擋
   * （否則只選地理的學生會因為沒做過數學而一課都排不到）。
   */
  needs: SkillId[];
  /** 建議先學，只影響順序。 */
  after: SkillId[];
  /** 只給數B 或只給數A；沒寫是兩卷都要。 */
  tracks?: ('a' | 'b')[];
}
export interface CheckRoute {
  name: string;
  /** ladder：答對後面的站，可以把同學科、兩步以內的 needs 先當作會；sample：只代表那一個會。 */
  kind: 'ladder' | 'sample';
  /** true＝不在第一次檢查裡，學生自己選「再找一塊」才做。 */
  optional: boolean;
  /** 2–3 站，由淺到深。可以用 common 的能力。 */
  stations: SkillId[];
  /** 第一次檢查的暖身題用這個能力的第 1 級；沒寫就用第一條路線的第一站。一科最多一個。 */
  warmup?: SkillId;
  /** 全部都會時，接著建議複習的單元。 */
  next_units: UnitRef[];
}
export interface SkillMapFile {
  schema: 'gsat-foundation-map/v1';
  subject: FoundationSubject;
  name: string;
  groups: Array<{ name: string; skills: SkillInfo[] }>;
  routes: CheckRoute[];
}
/** 每個單元 1–4 個，依學習順序。162 個單元都要有。 */
export interface UnitLinksFile {
  schema: 'gsat-foundation-unit-links/v1';
  links: Record<UnitRef, SkillId[]>;
}

// ───────────────────────── 題目 ─────────────────────────

/** 錯誤類別，和家教的 TutorMistakeKind 同一份（家教合併後改成匯入那一支；foundation.test.ts 會比對）。 */
export const MISTAKE_KINDS = ['concept', 'evidence', 'misread', 'overreach', 'not_stated', 'word_meaning', 'grammar', 'logic', 'calculation', 'careless', 'guess', 'time'] as const;
export type MistakeKind = (typeof MISTAKE_KINDS)[number];

/** 文字欄位的標記（Md）：段落、`- ` 清單、**粗體**、$…$、__底線__（指出題目問的詞）。沒有 HTML。 */
export type Md = string;

/** 一步：做什麼 → 算式 → 為什麼可以。show 由程式排版，也由程式驗算。 */
export interface Step {
  do: Md;
  show?: Claim;
  why?: Md;
  /** 這一步用到的先備；學生卡在這裡時建議回去看那一個。 */
  skill?: SkillId;
}
/** 具名的錯法。 */
export interface Trap {
  /** number：錯誤答案的數值；text：錯誤的字串。 */
  value: string;
  note: Md;
  mistake: MistakeKind;
  skill?: SkillId;
}
export interface ItemOption {
  /** A–E。 */
  key: string;
  text: Md;
  /** 錯的選項：選這個的人在哪一步想錯；對的選項：為什麼對。 */
  note: Md;
  /** 對的選項是 null。 */
  mistake: MistakeKind | null;
  skill?: SkillId;
}
export interface OrderEntry {
  key: string;
  text: Md;
}

interface ItemCommon {
  level: ItemLevel;
  /** 題型家族：同一種問法。練穩要跨兩個家族。 */
  family: string;
  stem: Md;
  /** 題幹與選項的語言；英文題用試題字體與 lang="en"。說明一律中文。 */
  lang?: 'en';
  /** LessonFile.passages 的鍵。 */
  passage?: string;
  figure?: Figure;
  /** 由淺到深三層：看哪裡、用什麼判斷、做到哪一步。都不能說出答案。 */
  hints: [Md, Md, Md];
  steps: Step[];
  /** 估計幾秒做完。 */
  seconds: number;
}
export type ItemBody = ItemCommon &
  (
    | { kind: 'single'; options: ItemOption[]; answer: string }
    | { kind: 'multi'; options: ItemOption[]; answer: string[] }
    /**
     * answer 是分數或小數字串（"12"、"-3/4"、"300000"）。digits：題幹寫明四捨五入到小數第幾位時才有，answer 就是那個數。
     * reduced：true＝沒約分算錯（能力就是約分時），其他題只提醒。
     */
    | { kind: 'number'; answer: string; digits?: number; reduced?: true; unit?: { answer: string; choices: string[] }; traps: Trap[] }
    /** accepted[0] 是顯示用的標準答案。比對前會統一全半形、大小寫、空白與句尾句點。 */
    | { kind: 'text'; accepted: string[]; case_sensitive?: true; traps: Trap[] }
    /** entries 照畫面一開始的順序；answer 是正確順序的 key。 */
    | { kind: 'order'; entries: OrderEntry[]; answer: string[] }
  );
export type ItemKind = ItemBody['kind'];

/** 畫面與批改用的一題：固定題與程式出的題都轉成這個形狀。 */
export type FoundationItem = ItemBody & { ref: ItemRef; skill: SkillId; origin: 'fixed' | 'generated' };

/** practice 練習；check 只給找起點與「先試 3 題」；review 只給間隔複習。 */
export const ITEM_USES = ['practice', 'check', 'review'] as const;
export type ItemUse = (typeof ITEM_USES)[number];
export type FixedItem = ItemBody & { no: number; use: ItemUse };

// ───────────────────────── 短課 ─────────────────────────

/** 圖檔放 data/foundation/{學科}/figures/，用程式依數值畫的 SVG；alt 不洩漏答案。 */
export interface Figure {
  src: string;
  alt: string;
}
export type LessonBlock =
  | { t: 'text'; md: Md }
  /** 可以驗算的算式；純表示式（公式）用 md 裡的 $…$。 */
  | { t: 'claim'; claim: Claim; md?: Md }
  | { t: 'table'; caption: string; head: string[]; rows: string[][] }
  | { t: 'figure'; figure: Figure; caption?: Md }
  /** 想一下：先讓學生想，再按開答案。 */
  | { t: 'think'; q: Md; a: Md };

export interface Source {
  title: string;
  url?: string;
  /** YYYY-MM-DD。 */
  checked_at: string;
}
export interface LessonFile {
  schema: 'gsat-foundation-lesson/v1';
  id: SkillId;
  version: number;
  /** 「學完你可以……」的後半句。 */
  goal: string;
  /** 會用在哪裡：一句話，不寫「很重要」。 */
  used_in: string;
  blocks: LessonBlock[];
  example: { problem: Md; lang?: 'en'; passage?: string; figure?: Figure; steps: Step[]; answer: Md; check: Md };
  /** 換你補一步：前面的步驟給學生看，最後由這一題作答。題號不佔 items 的額度。 */
  faded: { given: Step[]; item: ItemBody };
  mistakes: Array<{ wrong: Md; where: Md; right: Md; mistake: MistakeKind; skill?: SkillId; figure?: Figure }>;
  /** 複習時忘了：先看這一句，再看例題的第一步，不必整課重來。 */
  recall: Md;
  passages?: Record<string, { md: Md; lang?: 'en'; credit: string }>;
  items: FixedItem[];
  /** 這個能力用到的產生器家族（gen/ 登記的名稱）；fixed 是空陣列。 */
  families: string[];
  sources: Source[];
  verification: Verification;
}
/** 誰寫、誰不看答案重做過。solver 是 null、open 有東西，或 sha 和現在的內容對不上，就不發布。 */
export interface Verification {
  author: string;
  solver: string | null;
  /** YYYY-MM-DD。 */
  solved_at: string | null;
  open: string[];
  /** 重做時的內容指紋（packages/shared/scripts/foundation-sha.mjs），由 validate_foundation.mjs --sign 寫。 */
  sha?: string;
}
/** 有人重做過，而且沒有待確認的。內容後來有沒有改要另外比 sha。 */
export const isSigned = (v: Verification): boolean => v.solver !== null && v.solver !== v.author && v.solved_at !== null && v.open.length === 0;
/** sha 是現在的內容算出來的。 */
export const isPublishable = (v: Verification, sha: string): boolean => isSigned(v) && v.sha === sha;

// ───────────────────────── 資料表 ─────────────────────────

export interface TableRow {
  /** 表內唯一，發布後不改。 */
  id: string;
  /** 不可以和這幾列放在同一題（同一年的兩件事、兩個都說得通的答案）。 */
  avoid?: string[];
  /** 停用：不再出新題，但列的位置不動。 */
  retired?: true;
  /** sources 的索引。 */
  src: number[];
  [column: string]: unknown;
}
export interface TableFile<R extends TableRow = TableRow> {
  schema: 'gsat-foundation-table/v1';
  /** 檔名。 */
  id: string;
  /** 改了任何一列就加 1；題目代號帶著它。只在最後面加列，不重排、不刪列。 */
  rev: number;
  note: string;
  rows: R[];
  sources: Source[];
  verification: Verification;
}
