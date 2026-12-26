/**
 * 單元資料：型別與載入函式，全站只有這一份（單元頁、上課、計畫、聊天、歷屆試題共用）。檔案由 scripts/lib/units-data.mjs 產生（docs/design/one-study.md §5.3）：
 *   /data/units/index.json                  全部科目與單元（入口頁只載這一份）
 *   /data/units/terms.json                  名詞 → 單元
 *   /data/units/{科}/{單元}/review.json      一個單元的複習內容
 *   /data/units/{科}/{單元}/bank.json        一個單元的題庫（TutorItem），按下練習才載
 *   /data/units/{科}/{單元}/more.json        這個單元的歷屆題連結與基礎能力
 *   /data/units/by-paper/{卷子}.json         一份卷子的題號 → 單元
 *   /data/units/by-topic.json                歷屆題的主題 → 單元
 *   /data/units/by-bank.json                題庫練習的題組 → 英文單元
 * 同一個檔案只下載一次。單元頁用的函式載完會接著載公式排版（loadKatex），沒有公式的科目不會下載它；上課與聊天自己邊畫邊載。
 */
import { tutorUnitKey, type Tier, type TutorAnswerMode, type TutorCatalog, type TutorFigure, type TutorItem, type TutorSubject, type TutorTable, type TutorUnitBank, type TutorUnitRef, type TutorUnitReview } from '@gsat/shared';
import { loadKatex } from '../features/math/katex';
import { fetchDataFile, isRecord, memoizeAsync } from './client';

export type { Tier };
export const TIERS = ['basic', 'advanced', 'top'] as const satisfies readonly Tier[];

/** full：寫好了；partial：有重點、例題與自測，但還缺幾樣（多半是題庫不夠）；none：還沒寫（建置會擋，只有舊快取可能看到）。 */
export type UnitState = 'full' | 'partial' | 'none';
export type UnitField = 'history' | 'geography' | 'civics' | 'physics' | 'chemistry' | 'biology' | 'earth_science' | (string & {});

export interface UnitEntry {
  code: string;
  name: string;
  field?: UnitField;
  /** 內容放在別科時（數B 有 9 個單元和數A 共用），那一科的代碼。 */
  home?: string;
  state: UnitState;
  missing?: string[];
  items: number;
  /** 能自動批改的題數：[基礎, 進階, 頂標]。 */
  bank: [number, number, number];
  /** more.json 列了幾題歷屆題（101 學年度起的正式考試，不含現行課程不考的）。 */
  exams: number;
  /** 其中 111–115 學年度的（決定計畫與推薦的順序）。 */
  exam_count: number;
  /** 「先要會」提到的單元（科目/單元），最多三個。 */
  before: string[];
  /** 先備的基礎能力代號，由淺到深。 */
  foundation: string[];
}
export interface UnitSubject {
  code: string;
  name: string;
  exam: 'gsat' | 'ast';
  units: UnitEntry[];
}
export interface UnitIndex {
  version: string;
  count: { units: number; full: number; partial: number; none: number; items: number };
  subjects: UnitSubject[];
}

export type UnitFigure = TutorFigure;
export type UnitTable = TutorTable;
/** 單元複習；上課讀同一個檔。 */
export interface UnitReview extends TutorUnitReview {
  name: string;
}

export type ItemType = 'single' | 'multi' | 'fill' | 'short' | 'constructed';
export interface UnitItem {
  no: number;
  type: ItemType;
  stem: string;
  skills: string[];
  steps: string[];
  hints: string[];
  mistake?: string;
  /** 單選、多選。 */
  options?: { key: string; text: string; why?: string }[];
  answer?: string[];
  /** 選填：template 裡的 \square 依序對到 cells。 */
  fill?: { template: string; cells: string[] };
  /** 短答：可接受的寫法，第一個是標準寫法。 */
  accepted?: string[];
  model_answer?: string;
  self_check?: string[];
  /** 其他可以的寫法、寫不到位的例子（附原因）；只有國文專區的題目有。 */
  accept?: string[];
  reject?: string[];
  rev: string;
  /** 在哪一份各科模擬卷裡；抽題時排在其他沒看過的題後面。 */
  mock?: string;
}
export interface UnitGroup {
  key: string;
  tier: Tier;
  stem: string | null;
  figures: UnitFigure[];
  tables: UnitTable[];
  /** 英文：由哪一組本站題庫轉來（uid@版本）。 */
  origin?: string;
  items: UnitItem[];
}
/** 題庫檔轉成單元頁的練習要用的樣子（toUnitBank）。 */
export interface UnitBank {
  subject: string;
  unit: string;
  counts: Record<Tier, number>;
  /** 有「另一次獨立作答、答案一致」紀錄的題組。 */
  solved: { groups: string[]; total: number };
  groups: UnitGroup[];
}
export interface UnitExam {
  /** 進度用的代號：{卷子}#{題號}。 */
  key: string;
  year: number;
  label: string;
  to: string;
  /** 全國答對率（整數百分比）；沒有公布是 null。 */
  rate: number | null;
}
export interface UnitMore {
  exams: UnitExam[];
  topics: { name: string | null; unit?: string; to: string; n: number }[];
  foundation: { name: string; to: string }[];
  writing: string | null;
  /** 國文專區裡這個單元各類有幾筆（只有國文的單元有）。 */
  library?: Partial<Record<string, number>>;
  /** 本站有沒有這一科的歷屆試題（沒有的話不能說「找不到對應的題」）。 */
  papers: boolean;
}

/** 分級小測一份幾題；題目不夠的單元照實際題數。 */
export const TEST_SIZE = 4;
export const testSize = (unit: Pick<UnitEntry, 'bank'>, tier: Tier): number => Math.min(TEST_SIZE, unit.bank[TIERS.indexOf(tier)] ?? 0);

export const homeOf = (subject: string, unit: Pick<UnitEntry, 'home'>): string => unit.home ?? subject;
/** 進度與題目代號用的單元鍵：內容放在哪一科就用哪一科，數A 與數B 共用的單元只有一份進度。 */
export const refOf = (subject: string, unit: Pick<UnitEntry, 'home' | 'code'>): string => `${homeOf(subject, unit)}/${unit.code}`;

const CODE = /^[a-z][a-z0-9_]{0,39}$/;
const isCode = (s: string) => CODE.test(s);

const has = (keys: readonly string[]) =>
  <T>(body: unknown): body is T => isRecord(body) && keys.every((k) => k in body);

/** 載完資料，裡面有公式就接著載公式排版：畫面一次出現，不會先閃一下原始碼。 */
export async function withFormulas<T>(promise: Promise<T>): Promise<T> {
  const body = await promise;
  if (/(?:^|[^\\])\$/.test(JSON.stringify(body))) await loadKatex();
  return body;
}

const loadIndexFile = memoizeAsync((_: 'index') => fetchDataFile<UnitIndex>('units/index.json', has(['count', 'subjects'])));
export const loadUnitIndex = (): Promise<UnitIndex> => loadIndexFile('index');

const reviewFile = memoizeAsync((ref: string) => fetchDataFile<UnitReview>(`units/${ref}/review.json`, has(['key_points', 'examples', 'self_check', 'last_minute'])));
const bankFile = memoizeAsync((ref: string) => fetchDataFile(`units/${ref}/bank.json`, (v: unknown): v is TutorUnitBank => isRecord(v) && Array.isArray(v.items) && Array.isArray(v.solved)));

const reviewWithFormulas = memoizeAsync((ref: string) => withFormulas(reviewFile(ref)));
export const loadUnitReview = (ref: string): Promise<UnitReview> => reviewWithFormulas(ref);

const bankWithFormulas = memoizeAsync(async (ref: string) => {
  const file = await withFormulas(bankFile(ref));
  return toUnitBank(file.items, file.solved);
});
export const loadUnitBank = (ref: string): Promise<UnitBank> => bankWithFormulas(ref);

const loadMoreFile = memoizeAsync((ref: string) => fetchDataFile<UnitMore>(`units/${ref}/more.json`, has(['exams', 'topics', 'foundation'])));
export const loadUnitMore = (subject: string, code: string): Promise<UnitMore> => loadMoreFile(`${subject}/${code}`);

// ───────────── 上課與聊天 ─────────────

/** 單元鍵 → [單元名, 技能名, 名詞]。 */
export interface TutorTerms {
  version: string;
  units: Record<string, [string, string[], string[]]>;
}
const termsFile = memoizeAsync((_: 'terms') => fetchDataFile<TutorTerms>('units/terms.json', (v: unknown): v is TutorTerms => isRecord(v) && isRecord(v.units)));
export const loadTutorTerms = (): Promise<TutorTerms> => termsFile('terms');

/** 清單換成上課的目錄。 */
const catalog = memoizeAsync(async (_: 'catalog'): Promise<TutorCatalog> => {
  const { version, subjects } = await loadUnitIndex();
  return {
    version,
    subjects: subjects.map((s) => ({
      subject: s.code as TutorSubject,
      units: s.units.map((u) => ({
        code: u.code, name: u.name, ...(u.home ? { home: u.home as TutorSubject } : {}), ready: u.state !== 'none',
        bank: u.bank, exam_count: u.exam_count, before: u.before, foundation: u.foundation,
      })),
    })),
  };
});
export const loadTutorCatalog = (): Promise<TutorCatalog> => catalog('catalog');
export const loadTutorReview = (u: TutorUnitRef): Promise<UnitReview> => reviewFile(tutorUnitKey(u));
export const loadUnitItems = (u: TutorUnitRef): Promise<TutorItem[]> => bankFile(tutorUnitKey(u)).then((b) => b.items);

/** 上課要用的一整包；兩個檔一起載。同一個單元永遠是同一個 Promise（給 use()）。 */
export interface TutorUnitData {
  ref: TutorUnitRef;
  review: TutorUnitReview;
  items: TutorItem[];
}
const tutorUnit = memoizeAsync(async (key: string): Promise<TutorUnitData> => {
  const [review, bank] = await Promise.all([reviewFile(key), bankFile(key)]);
  return { ref: { subject: review.subject, unit: review.unit }, review, items: bank.items };
});
export const loadTutorUnit = (u: TutorUnitRef): Promise<TutorUnitData> => tutorUnit(tutorUnitKey(u));

// ───────────── 歷屆試題、題庫練習 → 單元 ─────────────

/** 一份卷子的題號 → 單元（科目/單元；可能好幾個，第一個最主要）。沒列的題是對不到單元，或現行課程不考。 */
export interface PaperUnits {
  paper: string;
  units: Record<string, string[]>;
  /** 每個單元是從歷屆題的哪個主題對過來的，順序和 units 相同。英文沒有。 */
  topics?: Record<string, string[]>;
}
const paperFile = memoizeAsync((paper: string) => fetchDataFile<PaperUnits>(`units/by-paper/${paper}.json`, (v: unknown): v is PaperUnits => isRecord(v) && isRecord(v.units)));
export const loadPaperUnits = (paper: string): Promise<PaperUnits> => paperFile(paper);

/** 歷屆題的主題（科目 → 主題代號）→ 單元，題數多的在前。對不到單元的主題不列。 */
export interface TopicUnits {
  topics: Record<string, Record<string, string[]>>;
}
const topicFile = memoizeAsync((_: 'by-topic') => fetchDataFile<TopicUnits>('units/by-topic.json', (v: unknown): v is TopicUnits => isRecord(v) && isRecord(v.topics)));
export const loadTopicUnits = (): Promise<TopicUnits> => topicFile('by-topic');

/** 題庫練習的題組（uid@版本）→ 題號 → 收了這一題的英文單元。沒列的題不在任何單元的題庫裡。 */
export interface BankUnits {
  groups: Record<string, Record<string, string[]>>;
}
const bankUnitsFile = memoizeAsync((_: 'by-bank') => fetchDataFile<BankUnits>('units/by-bank.json', (v: unknown): v is BankUnits => isRecord(v) && isRecord(v.groups)));
export const loadBankUnits = (): Promise<BankUnits> => bankUnitsFile('by-bank');

// ───────────── 題庫檔 → 單元頁的練習 ─────────────

const TYPES: Readonly<Record<TutorAnswerMode, ItemType>> = { single: 'single', multi: 'multi', cells: 'fill', short: 'short', self: 'constructed' };

function toUnitItem(it: TutorItem): UnitItem {
  const list = [it.answer].flat();
  const base = {
    no: Number(it.ref.slice(it.ref.lastIndexOf('#') + 1)), type: TYPES[it.mode], stem: it.stem, skills: it.skills, steps: it.steps, hints: it.hints, rev: it.rev,
    ...(it.mistake ? { mistake: it.mistake } : {}), ...(it.mock ? { mock: it.mock } : {}),
  };
  if (it.mode === 'cells') return { ...base, fill: { template: it.template ?? '', cells: list } };
  if (it.mode === 'short') return { ...base, accepted: list };
  if (it.mode === 'self') return { ...base, model_answer: list[0] ?? '', self_check: list.slice(1) };
  return { ...base, options: it.options.map((o) => (it.option_notes[o.key] ? { ...o, why: it.option_notes[o.key]! } : o)), answer: list };
}

/** 題庫檔的 TutorItem[] → 照題組分好的 UnitBank。題組代號與題號從 ref 來；itemRef（features/review/pick.ts）組回去要和原本的 ref 一樣。 */
export function toUnitBank(items: readonly TutorItem[], solved: readonly string[] = []): UnitBank {
  const groups = new Map<string, UnitGroup>();
  const counts = { basic: 0, advanced: 0, top: 0 };
  for (const it of items) {
    const at = it.ref.lastIndexOf('#');
    const body = it.ref.slice(it.ref.indexOf(':') + 1, at);
    const origin = it.ref.startsWith('bank:') ? body : null;
    // 英文沒有共用題文的（詞彙題）各自成一組，抽題時才不會綁在一起。
    const key = origin === null ? body.slice(body.lastIndexOf('.') + 1) : it.passage === null ? `${origin}.${it.ref.slice(at + 1)}` : origin;
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { key, tier: it.tier, stem: it.passage, figures: it.figures, tables: it.tables, ...(origin === null ? {} : { origin }), items: [] }));
    group.items.push(toUnitItem(it));
    counts[it.tier] += 1;
  }
  const { subject = '', unit = '' } = items[0]?.unit ?? {};
  return { subject, unit, counts, solved: { groups: solved.filter((k) => groups.has(k)), total: groups.size }, groups: [...groups.values()] };
}

/** 紀錄的單元鍵 → 清單裡的單元。數A 與數B 共用的有兩個家：先給 prefer 那一科的，再給內容所在的那一科。 */
export function unitOfRef(index: UnitIndex, ref: string, prefer?: string): { subject: UnitSubject; unit: UnitEntry } | null {
  const hits = index.subjects.flatMap((subject) => subject.units.filter((u) => refOf(subject.code, u) === ref).map((unit) => ({ subject, unit })));
  return hits.find((h) => h.subject.code === prefer) ?? hits.find((h) => !h.unit.home) ?? hits[0] ?? null;
}
/** 能自動批改的一共幾題。0 是要自己寫的單元（國寫、中譯英、英文作文），複習改成回想 3 題。 */
export const autoCount = (unit: Pick<UnitEntry, 'bank'>): number => unit.bank[0] + unit.bank[1] + unit.bank[2];
/** 連到今天的複習、只確認這個單元的按鈕上寫什麼。 */
export const checkLabel = (unit: Pick<UnitEntry, 'bank'>): string => (autoCount(unit) === 0 ? '回想 3 題' : `做 ${Math.min(2, autoCount(unit))} 題`);

export function findUnit(index: UnitIndex, subject: string, code: string): { subject: UnitSubject; unit: UnitEntry; at: number } | null {
  if (!isCode(subject) || !isCode(code)) return null;
  const s = index.subjects.find((x) => x.code === subject);
  const at = s?.units.findIndex((u) => u.code === code) ?? -1;
  const unit = s?.units[at];
  return s && unit ? { subject: s, unit, at } : null;
}

export const FIELD_LABELS: Record<string, string> = {
  history: '歷史', geography: '地理', civics: '公民', physics: '物理', chemistry: '化學', biology: '生物', earth_science: '地科', earth: '地科', inquiry: '探究與實作',
};
export const fieldLabel = (field: string): string => FIELD_LABELS[field] ?? '其他';
