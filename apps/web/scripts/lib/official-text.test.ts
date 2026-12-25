// @vitest-environment node
/** 建置紀錄不可以印出官方參考譯文與評分文字（D8）：這裡的「官方譯文」是測試自己編的句子。 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { jsonProblem } from './json-error.mjs';
import { buildMathData } from './math-data.mjs';
import { buildScienceData } from './science-data.mjs';
import { buildSocialData } from './social-data.mjs';
import { officialTextProblems, officialTranslationTexts, safePatterns } from './official-text.mjs';

const SECRET = 'Purple kettles quietly wander across the frozen parking lot before every single sunrise.';
const NOTE = 'zebra-scoring-note 逐項扣分';
const paper = (question: object) => ({ id: 'gsat-199', sections: [{ groups: [{ questions: [{ label: '中譯英1', mode: 'translation', ...question }] }] }] });
const official = new Map([['gsat-199', officialTranslationTexts(paper({ answer: SECRET, scoring_notes: NOTE }))]]);
/** 任何連續三個字都不可以出現在訊息裡。 */
const words = SECRET.replace('.', '').split(' ');
const quiet = (lines: string[]) => {
  const all = lines.join('\n').toLowerCase();
  for (let i = 0; i + 3 <= words.length; i += 1) expect(all).not.toContain(words.slice(i, i + 3).join(' ').toLowerCase());
  expect(all).not.toContain('zebra');
};
const problems = (rel: string, body: unknown) => officialTextProblems(new Map([[rel, JSON.stringify(body)]]), official);

describe('官方譯文檢查的訊息只有位置', () => {
  it('整句、改寫過的片段、受保護欄位都抓得到，訊息裡沒有內容', () => {
    const found = [
      ...problems('exams/gsat-199.json', paper({ answer: SECRET, scoring_notes: NOTE })),
      ...problems('writing/translation.json', { sets: [{ exam_id: 'gsat-199', items: [{ label: '1', scoring_notes: NOTE, hint: `Remember: ${words.slice(0, 11).join(' ')} today` }] }] }),
      ...problems('bank/index.json', { list: ['ok', SECRET] }),
    ];
    expect(found.join('\n')).toContain('exams/gsat-199.json 第 中譯英1 題含有不能公開的欄位：answer、scoring_notes');
    expect(found.join('\n')).toContain('writing/translation.json 的 sets[0].items[0].hint 和 gsat-199');
    expect(found.join('\n')).toContain('bank/index.json 含有 gsat-199 的官方中譯英參考譯文');
    expect(found.join('\n')).toContain('bank/index.json 的 list[1]');
    quiet(found);
  });
  it('沒有重疊就通過；考卷檔只對照自己那一份', () => {
    expect(problems('bank/index.json', { list: ['Purple kettles are nice.'] })).toEqual([]);
    expect(problems('exams/gsat-198.json', { ...paper({ stem: SECRET }), id: 'gsat-198' })).toEqual([]);
  });
  it('句型提示：抄了譯文的不輸出，提醒只寫檔名、題號與第幾個', () => {
    const r = safePatterns(['so … that', `片段（${words.slice(0, 11).join(' ')}）`], [SECRET], 'data/exams/parsed/gsat-199.json 第 中譯英1 題');
    expect(r.patterns).toEqual(['so … that']);
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain('gsat-199.json 第 中譯英1 題的第 2 個句型提示');
    quiet(r.warnings);
  });
});

describe('JSON 壞掉時不抄出原文', () => {
  it.each([`{"answer": "${SECRET}" oops}`, `{"scoring_notes": "${NOTE}`, `${SECRET}`, ''])('%#', (body) => {
    let message = '';
    try {
      JSON.parse(body);
    } catch (err) {
      message = jsonProblem(err);
    }
    expect(message).not.toBe('');
    quiet([message]);
  });
  it('數學、社會、自然的試題檔都用同一個說法', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'official-text-'));
    try {
      const f = path.join(dir, 'gsat-199.json');
      writeFileSync(f, `{"answer": ${SECRET}}`);
      const common = { parsedDir: dir, solutionsDir: dir, manifestFile: f, unitsFile: f, repoRoot: dir, relative: (x: string) => path.basename(x) };
      for (const build of [buildMathData, buildSocialData, buildScienceData]) {
        let message = '';
        try {
          (build as (o: typeof common) => unknown)(common);
        } catch (err) {
          message = (err as Error).message;
        }
        expect(message).toContain('gsat-199.json 不是合法的 JSON');
        quiet([message]);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('資料管線裡沒有別的地方把 JSON 的錯誤原文接進訊息', () => {
    const scripts = path.resolve(import.meta.dirname, '..');
    const files = [...readdirSync(scripts).map((f) => path.join(scripts, f)), ...readdirSync(import.meta.dirname).map((f) => path.join(import.meta.dirname, f))].filter((f) => f.endsWith('.mjs'));
    expect(files.length).toBeGreaterThan(10);
    expect(files.filter((f) => /JSON[^\n]*\$\{err instanceof Error/.test(readFileSync(f, 'utf8'))).map((f) => path.basename(f))).toEqual([]);
  });
});
