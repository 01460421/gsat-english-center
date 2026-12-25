/**
 * 國綜歷屆試題的載入（scripts/lib/chinese-data.mjs 產生）：
 *   /data/chinese/index.json            每份卷子的摘要（列表用）
 *   /data/chinese/{id}.json             一份卷子（gsat-chinese-exam/v1，選文加上 credit、題目加上 level）
 *   /data/chinese/solutions/{id}.json   本站詳解與文言語譯（看答案或交卷後才下載）
 *   /data/chinese/search.json           全文搜尋（開始搜尋才下載）
 * 型別與批改在 @gsat/shared 的 chinese-exam.ts。
 */
import { isChinesePaper, type ChineseDifficultyLevel, type ChinesePaperBase, type ChineseSolution, type ChineseTranslation } from '@gsat/shared';
import { DATA_BASE_URL, DataLoadError, fetchDataFile, isRecord, memoizeAsync } from '../../data/client';

export type ChinesePaper = ChinesePaperBase;

export interface ChinesePaperSummary {
  id: string;
  year: number;
  title: string;
  time_minutes: number;
  full_score: number;
  question_count: number;
  single_count: number;
  multi_count: number;
  constructed_count: number;
  /** 選擇題滿分（自動批改）與非選擇題配分（自評）。 */
  auto_max: number;
  manual_max: number;
  solution_count: number;
  /** 已下架的選文篇數。 */
  removed_passages: number;
  /** 主題 → 題數（一題有幾個主題就各算一次）。 */
  units: Record<string, number>;
}

export interface ChineseIndex {
  version: string;
  count: number;
  papers: ChinesePaperSummary[];
}

/** 前端的詳解：去掉解題核對紀錄；checked＝真的有第二個人沒看過答案、獨立解出同樣的結果；review_note 是解題時有爭議的地方。 */
export type ChineseSiteSolution = Pick<ChineseSolution, 'no' | 'type' | 'key_idea' | 'evidence' | 'options' | 'parts' | 'common_mistake'> & {
  level: ChineseDifficultyLevel;
  checked: boolean;
  review_note: string | null;
};
export interface ChineseSolutions {
  /** 題號 → 詳解。 */
  items: Readonly<Record<string, ChineseSiteSolution>>;
  /** 篇章 id → 語譯與詞語解釋。 */
  passages: Readonly<Record<string, Pick<ChineseTranslation, 'translation' | 'glossary'>>>;
}

export interface ChineseSearchRow {
  kind: 'item' | 'passage';
  paper: string;
  year: number;
  /** 題目自己的題號；選文是用到它的每一題。 */
  nos: number[];
  /** 選文的作者與作品；題目是空字串。 */
  name: string;
  /** 作者或作品是本站補註的，題目頁要看過答案才顯示：搜尋得到，但結果不寫出來。 */
  hidden?: boolean;
  text: string;
}

/** 和 scripts/lib/chinese-data.mjs 相同。 */
export const CHINESE_PAPER_ID_PATTERN = /^gsat-chinese-\d{3}$/;

function isChineseIndex(body: unknown): body is ChineseIndex {
  return isRecord(body) && typeof body.version === 'string' && Array.isArray(body.papers);
}

const indexLoader = memoizeAsync((_key: 'index') => fetchDataFile('chinese/index.json', isChineseIndex));

const paperLoader = memoizeAsync((id: string) => {
  // 網址參數拼進路徑前先擋掉格式不對的字串（同 data/math.ts）。
  if (!CHINESE_PAPER_ID_PATTERN.test(id)) {
    return Promise.reject(new DataLoadError('not_found', `${DATA_BASE_URL}chinese/${encodeURIComponent(id)}.json`, null));
  }
  return fetchDataFile(`chinese/${id}.json`, (body: unknown): body is ChinesePaper => isChinesePaper(body) && body.id === id);
});

const solutionLoader = memoizeAsync((id: string) =>
  fetchDataFile(
    `chinese/solutions/${id}.json`,
    (body: unknown): body is ChineseSolutions & { version: string; id: string } => isRecord(body) && body.id === id && isRecord(body.items) && isRecord(body.passages),
  ),
);

const searchLoader = memoizeAsync((_key: 'search') =>
  fetchDataFile('chinese/search.json', (body: unknown): body is { version: string; rows: ChineseSearchRow[] } => isRecord(body) && Array.isArray(body.rows)),
);

export function loadChineseIndex(): Promise<ChineseIndex> {
  return indexLoader('index');
}

export function loadChinesePaper(id: string): Promise<ChinesePaper> {
  return paperLoader(id);
}

export function loadChineseSolutions(id: string): Promise<ChineseSolutions> {
  return solutionLoader(id);
}

export async function loadChineseSearch(): Promise<readonly ChineseSearchRow[]> {
  return (await searchLoader('search')).rows;
}
