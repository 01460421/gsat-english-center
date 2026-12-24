/**
 * 學測社會科歷屆試題的載入（scripts/lib/social-data.mjs 產生）：
 *   /data/social/index.json   每份卷子的摘要（列表用）
 *   /data/social/{id}.json    一份卷子（gsat-social-exam/v1）；圖的 file 是相對 /data/ 的路徑
 *   /data/social/solutions/{id}.json   那一卷的本站詳解；看答案或交卷後才下載
 *   /data/social/units.json、unit-items.json   單元清單、每一題的單元（依單元練習用）
 * 型別與批改在 @gsat/shared 的 social-exam.ts、social-solutions.ts。
 */
import {
  isSocialPaper,
  isSocialSolutions,
  isSocialUnitItems,
  isSocialUnits,
  type SocialFigure,
  type SocialPaperBase,
  type SocialPaperSummary,
  type SocialSolutions,
  type SocialUnit,
  type SocialUnitItem,
} from '@gsat/shared';
import { DATA_BASE_URL, DataLoadError, fetchDataFile, isRecord, memoizeAsync } from '../../data/client';

export type SocialPaper = SocialPaperBase;

export interface SocialIndex {
  version: string;
  count: number;
  papers: SocialPaperSummary[];
}

export const SOCIAL_PAPER_ID_PATTERN = /^gsat-social-\d{3}$/;

function isSocialIndex(body: unknown): body is SocialIndex {
  return isRecord(body) && typeof body.version === 'string' && Array.isArray(body.papers);
}

const indexLoader = memoizeAsync((_key: 'index') => fetchDataFile('social/index.json', isSocialIndex));

const paperLoader = memoizeAsync((id: string) => {
  // 網址參數拼進路徑前先擋掉格式不對的字串（同 data/math.ts）。
  if (!SOCIAL_PAPER_ID_PATTERN.test(id)) {
    return Promise.reject(new DataLoadError('not_found', `${DATA_BASE_URL}social/${encodeURIComponent(id)}.json`, null));
  }
  return fetchDataFile(`social/${id}.json`, (body: unknown): body is SocialPaper => isSocialPaper(body) && body.id === id);
});

const solutionsLoader = memoizeAsync((id: string) =>
  fetchDataFile(`social/solutions/${id}.json`, (body: unknown): body is SocialSolutions => isSocialSolutions(body, id)),
);

export interface SocialUnitList {
  units: SocialUnit[];
  items: SocialUnitItem[];
}

const unitListLoader = memoizeAsync(async (_key: 'units'): Promise<SocialUnitList> => {
  const [units, items] = await Promise.all([fetchDataFile('social/units.json', isSocialUnits), fetchDataFile('social/unit-items.json', isSocialUnitItems)]);
  return { units: units.units, items: items.items };
});

export interface SocialUnitPractice {
  unit: SocialUnit;
  /** 同一分科裡的下一個有題目的單元；最後一個是 null。 */
  next: SocialUnit | null;
  items: SocialUnitItem[];
  /** 有這個單元題目的卷子，新的年度在前。 */
  papers: SocialPaper[];
}

/** 一個單元的題目：只下載有這個單元的那幾卷。沒有這個單元時回傳 null。 */
const unitPracticeLoader = memoizeAsync(async (unitId: string): Promise<SocialUnitPractice | null> => {
  const list = await loadSocialUnitList();
  const at = list.units.findIndex((u) => u.id === unitId);
  const unit = list.units[at];
  if (!unit) return null;
  const used = new Set(list.items.flatMap((i) => i.units));
  const items = list.items.filter((i) => i.units.includes(unitId));
  const papers = await Promise.all([...new Set(items.map((i) => i.paper))].map(loadSocialPaper));
  papers.sort((a, b) => b.year - a.year);
  return { unit, next: list.units.slice(at + 1).find((u) => u.subject === unit.subject && used.has(u.id)) ?? null, items, papers };
});

export function loadSocialSolutions(id: string): Promise<SocialSolutions> {
  return solutionsLoader(id);
}

export function loadSocialUnitList(): Promise<SocialUnitList> {
  return unitListLoader('units');
}

export function loadSocialUnitPractice(unitId: string): Promise<SocialUnitPractice | null> {
  return unitPracticeLoader(unitId);
}

export function loadSocialIndex(): Promise<SocialIndex> {
  return indexLoader('index');
}

export function loadSocialPaper(id: string): Promise<SocialPaper> {
  return paperLoader(id);
}

/** 已下架的圖（資料的 removed: true）：沒有圖檔，畫面改顯示文字說明（docs/design/social.md「下架一張圖」）。 */
export function isRemovedFigure(figure: SocialFigure & { removed?: boolean }): boolean {
  return figure.removed === true;
}

export function socialFigureUrl(file: string): string {
  return `${DATA_BASE_URL}${file}`;
}
