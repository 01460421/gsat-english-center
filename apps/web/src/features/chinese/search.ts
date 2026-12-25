/** 全文搜尋：題幹、選項、選文、作者與作品。空白分開的詞都要出現；「台」「臺」當成同一個字。 */
import type { ChineseSearchRow } from './data';

export interface SearchHit {
  row: ChineseSearchRow;
  /** 找到的字前後各一小段；只在作者或作品裡找到時 match 是空字串。 */
  before: string;
  match: string;
  after: string;
}

export const SEARCH_MAX = 30;
const AROUND = 18;

const fold = (text: string) => text.toLowerCase().replaceAll('台', '臺');

export function searchTerms(query: string): string[] {
  return fold(query).split(/\s+/).filter(Boolean);
}

/** 作者、作品符合的選文排前面，其他照資料的順序（新的年度在前）。 */
export function searchRows(rows: readonly ChineseSearchRow[], query: string): { hits: SearchHit[]; total: number } {
  const terms = searchTerms(query);
  if (terms.length === 0) return { hits: [], total: 0 };
  const named: SearchHit[] = [];
  const others: SearchHit[] = [];
  for (const row of rows) {
    const text = fold(row.text);
    const name = fold(row.name);
    if (!terms.every((t) => text.includes(t) || name.includes(t))) continue;
    const term = terms.find((t) => text.includes(t));
    const at = term === undefined ? 0 : text.indexOf(term);
    const end = at + (term?.length ?? 0);
    const start = Math.max(0, at - AROUND);
    const stop = Math.min(row.text.length, end + AROUND + (term === undefined ? AROUND : 0));
    const hit = {
      row,
      before: `${start > 0 ? '…' : ''}${row.text.slice(start, at)}`,
      match: row.text.slice(at, end),
      after: `${row.text.slice(end, stop)}${stop < row.text.length ? '…' : ''}`,
    };
    (terms.some((t) => name.includes(t)) ? named : others).push(hit);
  }
  return { hits: [...named, ...others].slice(0, SEARCH_MAX), total: named.length + others.length };
}
