/** 國文頁面的文案：機構一律寫「官方」、不寫廠商或模型名稱；「AI」只用在詳解的標示；不呼叫 API。掃 features/chinese 的原始碼。 */
import { describe, expect, it } from 'vitest';

const FILES = import.meta.glob<string>(['./**/*.{ts,tsx}', '!./**/*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true });

describe('國文頁面的文案', () => {
  it('掃到檔案，而且沒有不該出現的字', () => {
    expect(Object.keys(FILES)).toEqual(expect.arrayContaining(['./ChineseLandingPage.tsx', './ChinesePaperPage.tsx', './ChineseUnitPage.tsx', './components/ChineseItem.tsx', './components/PassageView.tsx']));
    for (const [file, src] of Object.entries(FILES)) {
      expect(src, file).not.toMatch(/大考中心|大學入學考試中心|CEEC/i);
      expect(src.replaceAll('AI 撰寫', ''), file).not.toMatch(/\bAI\b|Claude|GPT|Gemini/);
      expect(src, file).not.toMatch(/['"`]\/api\//);
    }
  });
});
