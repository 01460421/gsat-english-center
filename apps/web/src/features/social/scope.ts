/**
 * 題目放在哪一頁：卷子頁只有一卷，題號就是作答紀錄的鍵；依單元練習把五年的題目放在同一頁，題號會重複，鍵前面加年度（「115-8」）。
 */
import { createContext, use } from 'react';

export interface SocialScope {
  paperId: string;
  year: number;
  /** 同一頁有好幾卷：鍵與標題都加年度。 */
  mixed: boolean;
}

export const SocialScopeContext = createContext<SocialScope | null>(null);

export function useSocialScope(): SocialScope {
  const scope = use(SocialScopeContext);
  if (!scope) throw new Error('useSocialScope 必須在 SocialScopeContext 裡使用');
  return scope;
}

export function mixedItemKey(year: number, label: string): string {
  return `${year}-${label}`;
}

/** 作答紀錄與錨點用的鍵。 */
export function socialItemKey(scope: SocialScope, label: string): string {
  return scope.mixed ? mixedItemKey(scope.year, label) : label;
}
