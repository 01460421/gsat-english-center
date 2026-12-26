// @vitest-environment node
/**
 * vercel.json 對 /assets/ 的快取：Vercel 的標頭不分狀態碼，網站更新的瞬間要到「找不到檔案」時，404 也會照同一組標頭存進瀏覽器。
 * 設成一年 immutable 的話，那個檔名之後又有了（退回上一版），學生的瀏覽器還是一直用存下來的 404。
 */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const { headers } = JSON.parse(readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };

it('/assets/ 最多快取一天，不用 immutable', () => {
  const value = headers.find((h) => h.source === '/assets/(.*)')?.headers.find((h) => h.key === 'Cache-Control')?.value ?? '';
  expect(value).not.toContain('immutable');
  expect(Number(/max-age=(\d+)/.exec(value)?.[1])).toBeLessThanOrEqual(86_400);
});
