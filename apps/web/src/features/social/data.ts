/**
 * 學測社會科歷屆試題的載入（scripts/lib/social-data.mjs 產生）：
 *   /data/social/index.json   每份卷子的摘要（列表用）
 *   /data/social/{id}.json    一份卷子（gsat-social-exam/v1）；圖的 file 是相對 /data/ 的路徑
 * 型別與批改在 @gsat/shared 的 social-exam.ts。
 */
import { isSocialPaper, type SocialFigure, type SocialPaperBase, type SocialPaperSummary } from '@gsat/shared';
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
