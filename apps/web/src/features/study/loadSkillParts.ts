/** 基礎能力那一包（skillParts.ts）：第一次用到才下載，沒載到時「再試一次」會重新抓。 */
import { memoizeAsync } from '../../data/client';

const parts = memoizeAsync((_: 'parts') => import('./skillParts'));
export const loadSkillParts = (): ReturnType<typeof parts> => parts('parts');
export type SkillParts = Awaited<ReturnType<typeof loadSkillParts>>;
