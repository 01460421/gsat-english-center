/** 社會頁面的文案：機構一律寫「官方」、不寫 AI 或模型名稱；不呼叫 API。掃 features/social 的原始碼。 */
import { describe, expect, it } from 'vitest';

const FILES = import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true });

describe('社會頁面的文案', () => {
  it('掃到檔案，而且沒有不該出現的字', () => {
    expect(Object.keys(FILES)).toEqual(expect.arrayContaining(['./SocialLandingPage.tsx', './SocialPaperPage.tsx', './components/SocialItem.tsx']));
    for (const [file, src] of Object.entries(FILES)) {
      expect(src, file).not.toMatch(/大考中心|大學入學考試中心|CEEC/i);
      expect(src, file).not.toMatch(/\bAI\b/);
      expect(src, file).not.toMatch(/['"`]\/api\//);
    }
  });
});
