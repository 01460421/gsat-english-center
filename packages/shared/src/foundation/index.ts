/**
 * 基礎能力：代號、內容格式、批改與進度契約。用 '@gsat/shared/foundation' 匯入，不從主入口轉匯出
 * （首頁的主程式不需要它；docs/design/foundation.md §14.1）。
 * 產生器用 '@gsat/shared/foundation/gen/{學科}' 動態匯入；檢查用 '@gsat/shared/foundation/validate'。
 */
export * from './ids';
export * from './units';
export * from './types';
export * from './grade';
export * from './progress';
export * from './rational';
export { claimTex, exprTex, type Claim } from './expr';
export { generate, generatorId, makeGenerated, type GeneratorSpec } from './generator';
