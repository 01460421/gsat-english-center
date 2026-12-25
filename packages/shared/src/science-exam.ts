/**
 * 自然科歷屆試題（gsat-science-exam/v1，格式見 docs/science-exam-json-schema.md）與本站詳解（gsat-science-solutions/v1）：
 * 型別、單元清單、題文切分、批改。學測自然與分科測驗物理、化學、生物用同一種格式。
 *
 * 計分照題本封面：
 *   - 單選：答對得全分；答錯、未作答、劃記多於一個選項都是 0。
 *   - 多選：n 個選項各自判定；全對得全分，答錯 k 個得 points × (n − 2k)/n，低於 0 或全部未作答以 0 計。
 *     n 是該題的選項數（多數是 5，學測有 6 個選項的題目）。
 *   - 非選擇題（constructed）：不自動給分，只列配分。
 *   - 101–110（指定科目考試，curriculum 是 'pre108'）：多選印的是「答錯 1 個得幾分」，每題都是 5 個選項，數值和上面的公式相同。
 *     官方公布無答案的題目一律給分，好幾種答案都給分的取最有利的一種（item.grading）。
 *
 * 作答值（ScienceAnswer）：單選 "C"；多選 ["B","E"]；非選擇題不存作答。
 * 前端拿到的檔案會去掉 sources、extraction、圖的 PDF 座標；函式的參數只要求用得到的欄位，兩種檔案都能直接傳進來。
 */

export const SCIENCE_EXAM_SCHEMA_ID = 'gsat-science-exam/v1';
export const SCIENCE_SOLUTIONS_SCHEMA_ID = 'gsat-science-solutions/v1';

/** 考科。science＝學測自然；其餘是分科測驗。 */
export const SCIENCE_SUBJECTS = ['science', 'physics', 'chemistry', 'biology'] as const;
export type ScienceSubject = (typeof SCIENCE_SUBJECTS)[number];

export const SCIENCE_SUBJECT_LABELS: Record<ScienceSubject, string> = {
  science: '自然',
  physics: '物理',
  chemistry: '化學',
  biology: '生物',
};

/** 題目的領域（依內容標的，不是官方分類）。分科測驗的題目一律等於考科。 */
export const SCIENCE_FIELDS = ['physics', 'chemistry', 'biology', 'earth_science'] as const;
export type ScienceField = (typeof SCIENCE_FIELDS)[number];

export const SCIENCE_FIELD_LABELS: Record<ScienceField, string> = {
  physics: '物理',
  chemistry: '化學',
  biology: '生物',
  earth_science: '地球科學',
};

/** 單元清單（代號 → 名稱）。和 tools/science_import/units.json 相同，有測試比對；common 只能當附加標籤。 */
export const SCIENCE_UNITS = {
  physics: {
    phy_measurement: '物理量、單位與測量',
    phy_kinematics: '運動學',
    phy_newton: '力與牛頓運動定律',
    phy_statics: '力矩與靜力平衡',
    phy_gravitation: '萬有引力與天體運動',
    phy_momentum: '動量與角動量',
    phy_energy: '功與能量',
    phy_thermal: '熱學與氣體動力論',
    phy_waves: '波動與聲波',
    phy_optics: '光學',
    phy_electrostatics: '靜電學',
    phy_circuits: '電流與電路',
    phy_magnetism: '磁場與磁力',
    phy_induction: '電磁感應與電磁波',
    phy_modern: '量子現象與近代物理',
    phy_particles: '物質組成與基本交互作用',
  },
  chemistry: {
    chem_matter: '物質的分類與分離',
    chem_stoichiometry: '化學式與化學計量',
    chem_atomic: '原子結構與週期性',
    chem_bonding: '化學鍵、分子結構與作用力',
    chem_states: '物質狀態與氣體',
    chem_solutions: '溶液',
    chem_thermo: '化學反應與熱',
    chem_kinetics: '反應速率',
    chem_equilibrium: '化學平衡',
    chem_acid_base: '酸鹼反應',
    chem_redox: '氧化還原與電化學',
    chem_inorganic: '元素與無機化合物',
    chem_organic: '有機化合物',
    chem_biopolymer: '生物分子與聚合物',
    chem_applied: '能源、材料與環境化學',
    chem_lab: '化學實驗',
  },
  biology: {
    bio_cell: '細胞的構造與組成',
    bio_metabolism: '酵素與能量代謝',
    bio_cell_division: '細胞週期與分裂',
    bio_genetics: '遺傳',
    bio_molecular: '基因表現與生物技術',
    bio_evolution: '演化與親緣關係',
    bio_diversity: '生物分類與多樣性',
    bio_plant: '植物的構造與生理',
    bio_transport: '循環與氣體交換',
    bio_homeostasis: '消化、排泄與恆定',
    bio_nerve_endocrine: '神經與內分泌',
    bio_immunity: '免疫',
    bio_reproduction: '生殖與發生',
    bio_ecology: '生態',
    bio_lab: '生物實驗',
  },
  earth_science: {
    earth_solar_system: '太陽系與地球的運動',
    earth_universe: '恆星與宇宙',
    earth_interior: '地球內部與板塊運動',
    earth_quake_volcano: '地震、海嘯與火山',
    earth_rocks_history: '岩石、地層與地球歷史',
    earth_atmosphere: '大氣的組成與水氣',
    earth_weather: '風與天氣系統',
    earth_ocean: '海洋',
    earth_climate: '氣候與氣候變遷',
    earth_resources: '地球資源與環境',
  },
  common: {
    sci_inquiry: '探究與實作',
    sci_history: '科學史與科學本質',
    sci_society: '科技、社會與永續',
  },
} as const satisfies Record<ScienceField | 'common', Record<string, string>>;

export const SCIENCE_UNIT_LABELS: Readonly<Record<string, string>> = Object.assign({}, ...Object.values(SCIENCE_UNITS)) as Record<string, string>;

/** 單元屬於哪個領域；不在清單裡回傳 null。 */
export function scienceUnitField(unit: string): ScienceField | 'common' | null {
  for (const [field, units] of Object.entries(SCIENCE_UNITS)) if (Object.hasOwn(units, unit)) return field as ScienceField | 'common';
  return null;
}

/** single＝全部單選；multi＝全部多選；choice＝單選與多選並存；mixed＝混合題或非選擇題。 */
export const SCIENCE_SECTION_TYPES = ['single', 'multi', 'choice', 'mixed'] as const;
export type ScienceSectionType = (typeof SCIENCE_SECTION_TYPES)[number];

export const SCIENCE_ITEM_TYPES = ['single', 'multi', 'constructed'] as const;
export type ScienceItemType = (typeof SCIENCE_ITEM_TYPES)[number];

export const SCIENCE_ITEM_TYPE_LABELS: Record<ScienceItemType, string> = {
  single: '單選題',
  multi: '多選題',
  constructed: '非選擇題',
};

export const SCIENCE_FIGURE_KINDS = ['chart', 'diagram', 'apparatus', 'circuit', 'structure', 'map', 'photo', 'illustration', 'table_image'] as const;
export type ScienceFigureKind = (typeof SCIENCE_FIGURE_KINDS)[number];

/** 非選擇題一個小題的作答方式。 */
export const SCIENCE_RESPONSES = ['check', 'fill', 'formula', 'calculate', 'explain', 'draw'] as const;
export type ScienceResponse = (typeof SCIENCE_RESPONSES)[number];

export interface ScienceFigure {
  id: string;
  /** 題本的圖號（「圖6」「圖19（a）」「式（1）」）；沒有是 null。圖號不在圖檔裡，畫面要顯示。 */
  label: string | null;
  kind: ScienceFigureKind;
  alt: string;
  /** 原始檔是 repo 內的路徑；前端檔是相對 /data/ 的路徑。已下架的圖是空字串。 */
  file: string;
  width: number;
  height: number;
  removed?: boolean;
}

export interface ScienceTable {
  id: string;
  /** 題本的表號（「表3」「表二」）；沒有是 null。 */
  caption: string | null;
  /** data＝題目給的資料；answer_form＝作答表格。 */
  kind: 'data' | 'answer_form';
  /** 前幾列是表頭；0 表示沒有表頭列（表頭在最左欄）。 */
  header_rows: number;
  rows: string[][];
  /** 合併儲存格 [列, 欄, 跨列, 跨欄]，從 0 起算；被合併掉的格子是空字串。 */
  merges?: [number, number, number, number][];
  note?: string;
}

/** 全國統計，0–1。只有選擇題有，而且目前只有學測自然。 */
export interface ScienceItemStats {
  /** 答對率；多選題是得分率。 */
  P: number;
  /** 鑑別度。 */
  D: number;
}

export interface ScienceConstructedPart {
  /** 「a」「1」；整題只有一問時是 null。 */
  label: string | null;
  points: number;
  response: ScienceResponse[];
}

export interface ScienceGrading {
  /** 官方公布本題無答案，所有人都得分；這時 answer 是 null。 */
  void?: true;
  /** 好幾種答案都給全分；第一種和 answer 相同。 */
  accepted?: (string | string[])[];
  /** 官方說明的摘要，畫面要顯示。 */
  note: string;
}

export interface ScienceItem {
  no: number;
  /** 顯示用的題號，也是作答的鍵。多半等於 no；101–110 的非選擇題是大題與子題（「一、2」），no 接在選擇題後面。 */
  label: string;
  type: ScienceItemType;
  field: ScienceField;
  /** 可含 $…$ 公式、[[TABLE:k]]、[[FIG:k]] 與 <u>、<b>、<i>。 */
  stem: string;
  /** 選擇題才有；選項是圖時文字為空字串，看 options_figures。 */
  options: Record<string, string> | null;
  options_figures?: Record<string, ScienceFigure>;
  /** 題幹印的「應選 N 項」；只有多選題有，題本沒印是 null。 */
  select_count?: number | null;
  /** 單選 "C"；多選 ["B","E"]（依字母順序）；非選擇題 null。 */
  answer: string | string[] | null;
  /** 官方特別公布的給分方式；一般題目沒有這個欄位。 */
  grading?: ScienceGrading;
  /** 只有 101–110 的考卷有：現行（108）課程沒有教的理由。依主題挑歷屆題時要略過，見 scienceInSyllabus()。 */
  out_of_syllabus?: string;
  points: number;
  /** 單元代號；第一個屬於 field，其餘可以跨領域。 */
  tags: { units: string[] };
  stats?: ScienceItemStats | null;
  /** 本站標的難度：建置時從詳解檔帶進前端檔，試題原始檔沒有；還沒有詳解是 null。 */
  level?: ScienceDifficultyLevel | null;
  constructed?: {
    official_answer_stored: false;
    has_drawing: boolean;
    /** 作答表格、方格紙或作圖底圖只印在答題卷，題本沒有。 */
    sheet_only: boolean;
    parts: ScienceConstructedPart[];
  };
  figures: ScienceFigure[];
  tables: ScienceTable[];
}

export interface ScienceBlock {
  stem: string | null;
  figures: ScienceFigure[];
  tables: ScienceTable[];
}

export interface ScienceGroup extends ScienceBlock {
  id: string;
  /** 「7-8題為題組」「閱讀一」；單題是 null。 */
  group_label: string | null;
  items: ScienceItem[];
}

export interface ScienceSection {
  id: string;
  type: ScienceSectionType;
  title: string;
  instructions: string;
  points_total: number;
  groups: ScienceGroup[];
}

export interface SciencePart {
  title: string;
  points: number;
  sections: string[];
}

export interface SciencePaperBase {
  schema: string;
  id: string;
  /** gsat＝學測；ast＝分科測驗。 */
  exam: 'gsat' | 'ast';
  subject: ScienceSubject;
  /** 學年度（民國年）。 */
  year: number;
  /** regular；makeup＝補考（109r，year 同樣是 109，要靠 id 分辨）。 */
  session: string;
  /** 'pre108'＝110 學年度以前的舊課程考卷；111 起沒有這個欄位。 */
  curriculum?: string;
  title: string;
  time_minutes: number;
  full_score: number;
  scoring_rules: Record<string, string> | null;
  /** 封面的參考資料（化學的週期表與氣體常數）；沒有是 null。 */
  reference: ScienceBlock | null;
  parts: SciencePart[];
  sections: ScienceSection[];
}

// ---------------------------------------------------------------------------
// 型別檢查
// ---------------------------------------------------------------------------

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const oneOf = (list: readonly string[], v: unknown): boolean => typeof v === 'string' && list.includes(v);

const nullOrString = (v: unknown): boolean => v === null || typeof v === 'string';

export function isScienceField(v: unknown): v is ScienceField {
  return oneOf(SCIENCE_FIELDS, v);
}

export function isScienceTable(v: unknown): v is ScienceTable {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    nullOrString(v.caption) &&
    (v.kind === 'data' || v.kind === 'answer_form') &&
    Number.isInteger(v.header_rows) &&
    Array.isArray(v.rows) &&
    v.rows.length > 0 &&
    v.rows.every((r) => Array.isArray(r) && r.every((c) => typeof c === 'string'))
  );
}

export function isScienceFigure(v: unknown): v is ScienceFigure {
  return (
    isObject(v) &&
    typeof v.id === 'string' &&
    nullOrString(v.label) &&
    oneOf(SCIENCE_FIGURE_KINDS, v.kind) &&
    typeof v.alt === 'string' &&
    typeof v.file === 'string' &&
    typeof v.width === 'number' &&
    typeof v.height === 'number'
  );
}

function hasMedia(v: Record<string, unknown>): boolean {
  return Array.isArray(v.figures) && v.figures.every(isScienceFigure) && Array.isArray(v.tables) && v.tables.every(isScienceTable);
}

export function isScienceItem(v: unknown): v is ScienceItem {
  if (!isObject(v) || !Number.isInteger(v.no) || typeof v.label !== 'string' || !isScienceField(v.field)) return false;
  if (typeof v.stem !== 'string' || typeof v.points !== 'number' || !(v.points > 0) || !hasMedia(v)) return false;
  if (!isObject(v.tags) || !Array.isArray(v.tags.units) || !v.tags.units.every((u) => typeof u === 'string' && scienceUnitField(u) !== null)) return false;
  if (v.type === 'constructed') {
    if (v.options !== null || v.answer !== null || !isObject(v.constructed) || !Array.isArray(v.constructed.parts)) return false;
    return v.constructed.parts.every(
      (p) => isObject(p) && nullOrString(p.label) && typeof p.points === 'number' && Array.isArray(p.response) && p.response.every((r) => oneOf(SCIENCE_RESPONSES, r)),
    );
  }
  if (!isObject(v.options) || !Object.values(v.options).every((o) => typeof o === 'string')) return false;
  if (v.options_figures !== undefined && !(isObject(v.options_figures) && Object.values(v.options_figures).every(isScienceFigure))) return false;
  if (v.out_of_syllabus !== undefined && typeof v.out_of_syllabus !== 'string') return false;
  const options = v.options;
  const fits = (a: unknown): boolean =>
    v.type === 'single'
      ? typeof a === 'string' && Object.hasOwn(options, a)
      : v.type === 'multi' && Array.isArray(a) && a.length > 0 && a.every((x) => typeof x === 'string' && Object.hasOwn(options, x));
  if (v.grading !== undefined) {
    if (!isObject(v.grading) || typeof v.grading.note !== 'string') return false;
    if (v.grading.void === true) return v.answer === null && (v.type === 'single' || v.type === 'multi');
    if (!Array.isArray(v.grading.accepted) || !v.grading.accepted.every(fits)) return false;
  }
  return fits(v.answer);
}

/** 現行課程學得到的題目。依主題挑歷屆題、單元統計與推薦題目都要先用這個篩過。 */
export function scienceInSyllabus(item: Pick<ScienceItem, 'out_of_syllabus'>): boolean {
  return item.out_of_syllabus === undefined;
}

export function isSciencePaper(v: unknown): v is SciencePaperBase {
  return (
    isObject(v) &&
    v.schema === SCIENCE_EXAM_SCHEMA_ID &&
    typeof v.id === 'string' &&
    (v.exam === 'gsat' || v.exam === 'ast') &&
    oneOf(SCIENCE_SUBJECTS, v.subject) &&
    Number.isInteger(v.year) &&
    typeof v.full_score === 'number' &&
    (v.reference === null || (isObject(v.reference) && nullOrString(v.reference.stem) && hasMedia(v.reference))) &&
    Array.isArray(v.parts) &&
    Array.isArray(v.sections) &&
    v.sections.every(
      (s) =>
        isObject(s) &&
        typeof s.id === 'string' &&
        oneOf(SCIENCE_SECTION_TYPES, s.type) &&
        Array.isArray(s.groups) &&
        s.groups.every((g) => isObject(g) && nullOrString(g.stem) && nullOrString(g.group_label) && hasMedia(g) && Array.isArray(g.items) && g.items.every(isScienceItem)),
    )
  );
}

// ---------------------------------------------------------------------------
// 走訪
// ---------------------------------------------------------------------------

export interface ScienceItemRef {
  section: ScienceSection;
  group: ScienceGroup;
  item: ScienceItem;
}

export function* iterateScienceItems(paper: Pick<SciencePaperBase, 'sections'>): Generator<ScienceItemRef> {
  for (const section of paper.sections) for (const group of section.groups) for (const item of group.items) yield { section, group, item };
}

export function scienceItems(paper: Pick<SciencePaperBase, 'sections'>): ScienceItem[] {
  return [...iterateScienceItems(paper)].map((r) => r.item);
}

/** 全國答對率（多選是得分率，0–1）；沒有統計回傳 null。 */
export function scienceCorrectRate(item: { stats?: ScienceItemStats | null }): number | null {
  return typeof item.stats?.P === 'number' ? item.stats.P : null;
}

/** 正確答案的顯示文字：單選 "(C)"、多選 "(B)(E)"；好幾種都給分是 "(A)或(B)"；無答案是「無答案，一律給分」；非選擇題 null。 */
export function scienceAnswerText(item: Pick<ScienceItem, 'answer' | 'grading'>): string | null {
  if (item.grading?.void) return '無答案，一律給分';
  if (item.answer === null) return null;
  return (item.grading?.accepted ?? [item.answer]).map((answer) => (typeof answer === 'string' ? [answer] : answer).map((a) => `(${a})`).join('')).join('或');
}

// ---------------------------------------------------------------------------
// 題文：$…$ 公式、[[TABLE:k]]、[[FIG:k]]、<u>、<b>、<i>
// ---------------------------------------------------------------------------

export interface ScienceTextStyle {
  underline: boolean;
  bold: boolean;
  italic: boolean;
}

export type ScienceToken =
  | ({ kind: 'text'; text: string } & ScienceTextStyle)
  | ({ kind: 'math'; tex: string } & ScienceTextStyle)
  | { kind: 'table'; index: number }
  | { kind: 'figure'; index: number };

/**
 * 題文 → 文字、公式與表、圖位置。公式先切出來，所以公式裡的 < 不會被當成標籤。
 * 只認 <u>、<b>、<i>；其他照原樣當文字，畫面不必用 HTML 注入。
 */
export function parseScienceText(text: string): ScienceToken[] {
  const out: ScienceToken[] = [];
  const style: ScienceTextStyle = { underline: false, bold: false, italic: false };
  const names = { u: 'underline', b: 'bold', i: 'italic' } as const;
  for (const part of text.split(/(\$[^$]+\$|<\/?[ubi]>|\[\[(?:TABLE|FIG):\d+\]\])/)) {
    if (part === '') continue;
    const tag = /^<(\/?)([ubi])>$/.exec(part);
    if (tag) {
      style[names[tag[2] as 'u' | 'b' | 'i']] = tag[1] === '';
      continue;
    }
    const marker = /^\[\[(TABLE|FIG):(\d+)\]\]$/.exec(part);
    if (marker) out.push({ kind: marker[1] === 'TABLE' ? 'table' : 'figure', index: Number(marker[2]) });
    else if (/^\$[^$]+\$$/.test(part)) out.push({ kind: 'math', tex: part.slice(1, -1), ...style });
    else out.push({ kind: 'text', text: part, ...style });
  }
  return out;
}

/** 去掉標記的文字（搜尋、摘要、送給 AI 家教用）；公式保留成 $…$。 */
export function sciencePlainText(text: string): string {
  return parseScienceText(text)
    .map((t) => (t.kind === 'text' ? t.text : t.kind === 'math' ? `$${t.tex}$` : ''))
    .join('')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/** 題文用到的表、圖序號（1 起算）。 */
export function referencedScienceMedia(text: string): { tables: Set<number>; figures: Set<number> } {
  const tables = new Set<number>();
  const figures = new Set<number>();
  for (const t of parseScienceText(text)) {
    if (t.kind === 'table') tables.add(t.index);
    else if (t.kind === 'figure') figures.add(t.index);
  }
  return { tables, figures };
}

// ---------------------------------------------------------------------------
// 批改
// ---------------------------------------------------------------------------

export type ScienceAnswer = string | readonly string[];

export interface ScienceAutoOutcome {
  kind: 'auto';
  max: number;
  earned: number;
  status: 'correct' | 'partial' | 'wrong' | 'unanswered';
  /** 多選題判斷錯的選項數 k；單選與未作答是 null。 */
  wrong: number | null;
}

export interface ScienceManualOutcome {
  kind: 'manual';
  max: number;
}

export type ScienceOutcome = ScienceAutoOutcome | ScienceManualOutcome;

const round2 = (x: number) => Math.round(x * 100) / 100;

function chosenOptions(answer: ScienceAnswer | null | undefined): string[] {
  if (answer === null || answer === undefined) return [];
  return [...new Set((typeof answer === 'string' ? [answer] : answer).filter((v) => v !== ''))];
}

/** 單選：答案相同得全分；答錯、未作答、劃記多於一個選項都是 0，不倒扣。 */
export function gradeScienceSingle(item: Pick<ScienceItem, 'answer' | 'points'>, answer: ScienceAnswer | null | undefined): ScienceAutoOutcome {
  const chosen = chosenOptions(answer);
  if (chosen.length === 0) return { kind: 'auto', max: item.points, earned: 0, status: 'unanswered', wrong: null };
  const ok = chosen.length === 1 && chosen[0] === item.answer;
  return { kind: 'auto', max: item.points, earned: ok ? item.points : 0, status: ok ? 'correct' : 'wrong', wrong: null };
}

/**
 * 多選：n 個選項各自判定，該選沒選、不該選卻選都算答錯；答錯 k 個得 points × (n − 2k)/n，低於 0 以 0 計；全部未作答得 0。
 * 除不盡時（n＝6 的 2 分題答錯 1 個是 1.333…）四捨五入到小數點後兩位，只影響顯示。
 */
export function gradeScienceMulti(item: Pick<ScienceItem, 'answer' | 'points' | 'options'>, answer: ScienceAnswer | null | undefined): ScienceAutoOutcome {
  const options = Object.keys(item.options ?? {});
  const chosen = new Set(chosenOptions(answer).filter((v) => options.includes(v)));
  if (chosen.size === 0) return { kind: 'auto', max: item.points, earned: 0, status: 'unanswered', wrong: null };
  const correct = new Set(chosenOptions(item.answer));
  const wrong = options.filter((o) => chosen.has(o) !== correct.has(o)).length;
  const earned = Math.max(0, round2((item.points * (options.length - 2 * wrong)) / options.length));
  return { kind: 'auto', max: item.points, earned, status: wrong === 0 ? 'correct' : earned > 0 ? 'partial' : 'wrong', wrong };
}

/**
 * 非選擇題一律回傳 manual，不自動給分。
 * 官方公布無答案的題目，沒作答也得全分；好幾種答案都給分時，取得分最高的一種（同分取先列的）。
 */
export function gradeScienceItem(item: Pick<ScienceItem, 'type' | 'answer' | 'points' | 'options' | 'grading'>, answer: ScienceAnswer | null | undefined): ScienceOutcome {
  if (item.type === 'constructed') return { kind: 'manual', max: item.points };
  if (item.grading?.void) return { kind: 'auto', max: item.points, earned: item.points, status: 'correct', wrong: null };
  const grade = item.type === 'multi' ? gradeScienceMulti : gradeScienceSingle;
  return (item.grading?.accepted ?? [item.answer])
    .map((a) => grade({ answer: a, points: item.points, options: item.options }, answer))
    .reduce((best, x) => (x.earned > best.earned ? x : best));
}

export type ScienceOptionMark = 'correct' | 'wrong' | 'missed' | 'neutral' | 'also';

/**
 * 看答案後每個選項怎麼標，和計分用同一個答案：好幾種答案都給分時，照得分最高的那一種。
 *   also     單選有兩個答案都給分，學生選了另一個：這個也給分。
 *   neutral  不是答案也沒選；官方公布無答案的題目，選了哪一個都不標對錯。
 */
export function scienceOptionMark(item: Pick<ScienceItem, 'type' | 'answer' | 'points' | 'options' | 'grading'>, answer: ScienceAnswer | null | undefined, letter: string): ScienceOptionMark {
  if (item.answer === null || item.type === 'constructed') return 'neutral';
  const chosen = (typeof answer === 'string' ? [answer] : (answer ?? [])).includes(letter);
  const accepted = item.grading?.accepted ?? [item.answer];
  if (item.type === 'single') {
    if (!accepted.includes(letter)) return chosen ? 'wrong' : 'neutral';
    if (chosen) return 'correct';
    return typeof answer === 'string' && accepted.includes(answer) ? 'also' : 'missed';
  }
  const earned = (a: string | readonly string[]): number => {
    const o = gradeScienceMulti({ answer: a as string[], points: item.points, options: item.options }, answer);
    return o.kind === 'auto' ? o.earned : 0;
  };
  const best = accepted.reduce((x, y) => (earned(y) > earned(x) ? y : x));
  if (best.includes(letter)) return chosen ? 'correct' : 'missed';
  return chosen ? 'wrong' : 'neutral';
}

export interface ScienceTally {
  earned: number;
  /** 自動批改的滿分（選擇題）。 */
  autoMax: number;
  correctCount: number;
  autoCount: number;
  answeredCount: number;
}

export interface SciencePaperScore extends ScienceTally {
  /** 非選擇題配分（不自動給分）。 */
  manualMax: number;
  /** 各領域的選擇題成績；卷子裡沒有的領域不會出現。 */
  fields: Partial<Record<ScienceField, ScienceTally>>;
  /** 各單元的選擇題成績；一題有幾個單元就各算一次，所以加總會大於全卷。 */
  units: Record<string, ScienceTally>;
  /** 題號 → 結果。 */
  items: Record<string, ScienceOutcome>;
}

const emptyTally = (): ScienceTally => ({ earned: 0, autoMax: 0, correctCount: 0, autoCount: 0, answeredCount: 0 });

/**
 * 整份卷子。answers 的鍵是題號（item.label）。
 * 官方公布無答案的題目計入總分與總題數，但不計入領域與單元統計（那不代表學生會這個單元）。
 */
export function scoreSciencePaper(paper: Pick<SciencePaperBase, 'sections'>, answers: Readonly<Record<string, ScienceAnswer>>): SciencePaperScore {
  const total = emptyTally();
  const fields: Partial<Record<ScienceField, ScienceTally>> = {};
  const units: Record<string, ScienceTally> = {};
  const items: Record<string, ScienceOutcome> = {};
  let manualMax = 0;
  for (const { item } of iterateScienceItems(paper)) {
    const outcome = gradeScienceItem(item, answers[item.label]);
    items[item.label] = outcome;
    if (outcome.kind === 'manual') {
      manualMax += outcome.max;
      continue;
    }
    const tallies = item.grading?.void ? [total] : [total, (fields[item.field] ??= emptyTally()), ...item.tags.units.map((u) => (units[u] ??= emptyTally()))];
    for (const t of tallies) {
      t.autoCount += 1;
      t.autoMax += outcome.max;
      t.earned = round2(t.earned + outcome.earned);
      if (outcome.status === 'correct') t.correctCount += 1;
      if (outcome.status !== 'unanswered') t.answeredCount += 1;
    }
  }
  return { ...total, manualMax, fields, units, items };
}

// ---------------------------------------------------------------------------
// 本站詳解（data/exams/science-solutions/{paper-id}.json）
// ---------------------------------------------------------------------------

export const SCIENCE_DIFFICULTY_LEVELS = ['穩定基礎', '進階練習', '超越頂標'] as const;
export type ScienceDifficultyLevel = (typeof SCIENCE_DIFFICULTY_LEVELS)[number];

export interface ScienceOptionReason {
  /** 這個選項要不要選（題目問「何者錯誤」時，敘述錯的才要選）。 */
  select: boolean;
  reason: string;
}

export interface ScienceSolutionPart {
  label: string | null;
  points: number;
  /** 本站自擬的示範作答。 */
  answer: string;
  /** 本站自擬的給分點，加總等於 points。 */
  scoring_points: { points: number; text: string }[];
}

export interface ScienceSolution {
  no: number;
  type: ScienceItemType;
  /** 一兩句話：這題考什麼、從哪裡下手。 */
  key_idea: string;
  steps: string[];
  /** 選擇題：每個選項的理由；非選擇題 null。 */
  options: Record<string, ScienceOptionReason> | null;
  /** 非選擇題：每個小題的示範作答與給分點；選擇題 null。 */
  parts: ScienceSolutionPart[] | null;
  /** 常見錯誤；沒有值得提醒的是 null。 */
  common_mistake: string | null;
  difficulty: { level: ScienceDifficultyLevel; official_p: number | null; basis: '官方答對率' | '本站估計' };
  /** verified 只會是 false：這題不能寫「已獨立驗算」（解題者事先看過結論，或沒看過答案的人都沒解出官方答案）。 */
  /** official：「C」「BE」；好幾種答案都給分是「A|B」，官方公布無答案是「*」；非選擇題 null。 */
  check: { official: string | null; solver_a: string; solver_b: string; agree: boolean; verified?: false };
  flags: { severity: 'resolved' | 'owner_review'; detail: string }[];
  /** 有爭議的選項代號（由小到大），頁面要在題目旁說明；沒有爭議時沒有這個欄位。計分照官方答案。 */
  disputed?: string[];
}

export interface ScienceSolutionFile {
  schema: string;
  paper_id: string;
  note: string;
  items: ScienceSolution[];
}

export function isScienceSolutionFile(v: unknown): v is ScienceSolutionFile {
  return (
    isObject(v) &&
    v.schema === SCIENCE_SOLUTIONS_SCHEMA_ID &&
    typeof v.paper_id === 'string' &&
    Array.isArray(v.items) &&
    v.items.every(
      (s) =>
        isObject(s) &&
        Number.isInteger(s.no) &&
        oneOf(SCIENCE_ITEM_TYPES, s.type) &&
        typeof s.key_idea === 'string' &&
        Array.isArray(s.steps) &&
        s.steps.every((x) => typeof x === 'string') &&
        nullOrString(s.common_mistake) &&
        isObject(s.difficulty) &&
        oneOf(SCIENCE_DIFFICULTY_LEVELS, s.difficulty.level) &&
        isObject(s.check) &&
        typeof s.check.agree === 'boolean' &&
        Array.isArray(s.flags) &&
        (s.disputed === undefined || (isObject(s.options) && Array.isArray(s.disputed) && s.disputed.length > 0 && s.disputed.every((k) => typeof k === 'string' && Object.hasOwn(s.options as object, k)))) &&
        (s.type === 'constructed'
          ? s.options === null &&
            Array.isArray(s.parts) &&
            s.parts.every((p) => isObject(p) && nullOrString(p.label) && typeof p.points === 'number' && typeof p.answer === 'string' && Array.isArray(p.scoring_points))
          : s.parts === null && isObject(s.options) && Object.values(s.options).every((o) => isObject(o) && typeof o.select === 'boolean' && typeof o.reason === 'string')),
    )
  );
}
