/** 首頁的總題數；和考卷索引逐份比對在 tests/overview.spec.ts（單元測試讀不到產生出來的資料檔）。 */
import { expect, it } from 'vitest';
import { examTotal } from './examTotals';

it('認得的考卷回傳總題數，不認得的回傳 null', () => {
  expect(examTotal('gsat-115')).toBe(53);
  expect(examTotal('ref-107-b')).toBe(59);
  expect(examTotal('gsat-999')).toBeNull();
});
