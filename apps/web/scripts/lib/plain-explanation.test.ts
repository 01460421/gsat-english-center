import { describe, expect, it } from 'vitest';
import { explanationTexts, leftoverCodes, leftoverJargon, plainExplanation, plainExplanationItem } from './plain-explanation.mjs';

describe('解析換成白話', () => {
  it.each([
    ['【強誘答・CN】與原文相反。', '容易選錯：與原文相反。'],
    ['【近似誘答（LR）】字面上有關。', '容易選錯：字面上有關。'],
    ['【近似誘答】語意不合。', '容易選錯：語意不合。'],
    ['這是多餘句（CT 型，瞄準第 3 格）。', '這是多餘句。'],
    ['文章只說有些人（PT）。', '文章只說有些人。'],
    ['意思相反，是近似干擾。', '意思相反；這個選項容易誤選。'],
    ['本格的詞彙聯結是 dim。', '這一格的線索是 dim。'],
    ['A → B（多餘句 C 瞄準本格：x 與 y 矛盾）', 'A → B'],
    ['選 (A)。（本格是本組唯一兩側都有錨點的格，預定難度為進階。）', '選 (A)。'],
    ['先找出錨點，再看本格。', '先找出線索，再看這一格。'],
  ])('%s', (from, to) => {
    expect(plainExplanation(from)).toBe(to);
    expect([...leftoverCodes(to), ...leftoverJargon(to)]).toEqual([]);
  });

  it('一般的括號、縮寫不動（電腦斷層 CT、年代）', () => {
    for (const t of ['電腦斷層（CT scan）用 X 光成像。', '第二次世界大戰（1939–1945）結束後。', '主詞是 the CT scan。']) {
      expect(plainExplanation(t)).toBe(t);
      expect(leftoverCodes(t)).toEqual([]);
    }
  });

  it('只換解析的文字欄位，原本的物件不變', () => {
    const item = { explanation_zh: '看本格。', strategy_zh: '看本格。', option_notes_zh: { A: '【強誘答・GN】太廣。' }, hints: ['看錨點'], evidence: ['本格'], option_codes: { A: 'GN' } };
    const out = plainExplanationItem(item);
    expect(out).toEqual({ explanation_zh: '看這一格。', strategy_zh: '看這一格。', option_notes_zh: { A: '容易選錯：太廣。' }, hints: ['看線索'], evidence: ['本格'], option_codes: { A: 'GN' } });
    expect(item.explanation_zh).toBe('看本格。');
    expect(explanationTexts(out).map(([k]) => k)).toEqual(['explanation_zh', 'strategy_zh', 'option_notes_zh.A', 'hints[0]']);
  });
});
