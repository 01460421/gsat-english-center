/** 詳解檔的 promise 與載入失敗的邊界；題目的詳解與選文的語譯共用。null 是還不需要下載。 */
import { Component, createContext, createElement, use, type ReactNode } from 'react';
import type { ChineseSolutions } from './data';

export interface SolutionsLoad {
  promise: Promise<ChineseSolutions> | null;
  /** 第幾次載入：重試後錯誤邊界要跟著重來。 */
  round: number;
  retry: () => void;
}

export const SolutionsContext = createContext<SolutionsLoad>({ promise: null, round: 0, retry: () => undefined });

class Boundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** 詳解檔載入失敗只影響詳解與語譯，題目與批改照常；重試時換一個新的邊界。 */
export function SolutionBoundary({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const { round } = use(SolutionsContext);
  return createElement(Boundary, { key: round, fallback, children });
}
