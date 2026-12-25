/**
 * 自然科歷屆試題的載入（scripts/lib/science-data.mjs 產生）：
 *   /data/science/index.json            每份卷子的摘要（列表用）
 *   /data/science/{id}.json             一份卷子（gsat-science-exam/v1，每題加上 level）；圖的 file 是相對 /data/ 的路徑
 *   /data/science/solutions/{id}.json   本站詳解（看答案或交卷後才下載）
 * 型別與批改在 @gsat/shared 的 science-exam.ts。
 */
import { isSciencePaper, type ScienceDifficultyLevel, type SciencePaperBase, type ScienceSolution, type ScienceSubject } from '@gsat/shared';
import { DATA_BASE_URL, DataLoadError, fetchDataFile, isRecord, memoizeAsync } from '../../data/client';

export type SciencePaper = SciencePaperBase;

export interface SciencePaperSummary {
  id: string;
  exam: 'gsat' | 'ast';
  subject: ScienceSubject;
  year: number;
  /** regular；makeup＝補考。 */
  session: string;
  /** 'pre108'＝101–110 學年度的指定科目考試（舊課程）。 */
  curriculum?: string;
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
  has_stats: boolean;
  solution_count: number;
  /** 領域 → 題數；主題 → 題數（一題有幾個主題就各算一次；超出現行課程的題目不算）。 */
  fields: Record<string, number>;
  units: Record<string, number>;
}

export interface ScienceIndex {
  version: string;
  count: number;
  papers: SciencePaperSummary[];
}

/** 前端的詳解：去掉解題核對紀錄；checked＝可以寫「已獨立驗算」；disputed＝有疑義、還沒有定論的選項；pending＝其他還沒確認完的詳解。 */
export type ScienceSiteSolution = Pick<ScienceSolution, 'no' | 'type' | 'key_idea' | 'steps' | 'options' | 'parts' | 'common_mistake'> & {
  level: ScienceDifficultyLevel;
  checked: boolean;
  disputed?: string[];
  pending?: true;
};
export type ScienceSolutionMap = Readonly<Record<string, ScienceSiteSolution>>;

/** 和 scripts/lib/science-data.mjs 相同；結尾的 r 是補考（109r）。 */
export const SCIENCE_PAPER_ID_PATTERN = /^(?:gsat-nat-\d{2,3}|ast-(?:phy|chem|bio)-\d{2,3}r?)$/;

function isScienceIndex(body: unknown): body is ScienceIndex {
  return isRecord(body) && typeof body.version === 'string' && Array.isArray(body.papers);
}

const indexLoader = memoizeAsync((_key: 'index') => fetchDataFile('science/index.json', isScienceIndex));

const paperLoader = memoizeAsync((id: string) => {
  // 網址參數拼進路徑前先擋掉格式不對的字串（同 data/math.ts）。
  if (!SCIENCE_PAPER_ID_PATTERN.test(id)) {
    return Promise.reject(new DataLoadError('not_found', `${DATA_BASE_URL}science/${encodeURIComponent(id)}.json`, null));
  }
  return fetchDataFile(`science/${id}.json`, (body: unknown): body is SciencePaper => isSciencePaper(body) && body.id === id);
});

const solutionLoader = memoizeAsync((id: string) =>
  fetchDataFile(
    `science/solutions/${id}.json`,
    (body: unknown): body is { version: string; id: string; count: number; items: ScienceSolutionMap } => isRecord(body) && body.id === id && isRecord(body.items),
  ),
);

export function loadScienceIndex(): Promise<ScienceIndex> {
  return indexLoader('index');
}

export function loadSciencePaper(id: string): Promise<SciencePaper> {
  return paperLoader(id);
}

export async function loadScienceSolutions(id: string): Promise<ScienceSolutionMap> {
  return (await solutionLoader(id)).items;
}
