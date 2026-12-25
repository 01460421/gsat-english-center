/** 多選題的計分方式，照這份卷子的題本封面寫。舊課綱的卷子列出每一檔的分數（101 數乙是 4 個選項，8／4／0 分）。 */
import type { MathPaper } from '../../data/math';

/** 答錯 1、2… 個選項還有分數的那幾檔（5 個選項的 8 分題是 4.8、1.6；4 個選項的是 4）。 */
export function multiRule(paper: Pick<MathPaper, 'era' | 'sections'>): string {
  const multi = paper.sections.find((s) => s.type === 'multi')?.groups[0]?.items[0];
  if (paper.era !== '舊課綱' || !multi) return '多選答錯 k 個選項得 (n − 2k)/n 題分';
  const n = Object.keys(multi.options ?? {}).length || 5;
  const partial = [1, 2, 3].map((k) => Math.round((multi.points * (n - 2 * k) * 100) / n) / 100).filter((v) => v > 0);
  return `多選全對得 ${multi.points} 分，${partial.map((v, i) => `答錯 ${i + 1} 個選項得 ${v} 分，`).join('')}其餘或全未作答以零分計`;
}
