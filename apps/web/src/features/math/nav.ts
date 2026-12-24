/** 數學頁面之間的連結：列表的篩選條件（?subject=a|b|old|ast-a|ast-b）。 */
import type { MathSubject } from '@gsat/shared';

/** 列表頁把篩選條件放在 location.state，「回到列表」時帶回去。 */
export function listSearchFrom(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('listSearch' in state)) return '';
  const search = (state as { listSearch: unknown }).listSearch;
  return typeof search === 'string' && search.startsWith('?') ? search : '';
}

const SUBJECT_SEARCH: Record<MathSubject, string> = {
  math_a: '',
  math_b: '?subject=b',
  math: '?subject=old',
  ast_math_a: '?subject=ast-a',
  ast_math_b: '?subject=ast-b',
};

/** 卷子所屬考科的列表網址參數（數A 是預設，不加參數）。 */
export function subjectSearch(paper: { subject: MathSubject }): string {
  return SUBJECT_SEARCH[paper.subject];
}

/** 卷子還沒載入時，從網址的卷子代號判斷是不是分科測驗（ast-matha-115）：決定「…列表」連結的文字與去處。 */
export function listLinkFor(paperId: string): { name: string; search: string } {
  if (paperId.startsWith('ast-mathb')) return { name: '分科測驗數學', search: SUBJECT_SEARCH.ast_math_b };
  if (paperId.startsWith('ast-')) return { name: '分科測驗數學', search: SUBJECT_SEARCH.ast_math_a };
  return { name: '學測數學', search: '' };
}
