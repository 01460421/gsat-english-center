/** f.en.translate-order 中翻英：把一塊一塊的英文排成一句、補上關鍵的那一塊。 */
import { normalizeText } from '../../grade';
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { ItemLevel } from '../../ids';
import type { TableRow } from '../../types';
import { BLANK, en, step } from './kit';

interface Row extends TableRow {
  lv: ItemLevel;
  zh: string;
  /** 完整的英文；排序題的 judge 只看這一欄。 */
  en: string;
  /** 用「 / 」切成一塊一塊；第一塊大寫開頭、最後一塊有句點。 */
  chunks: string;
  /** 中文和英文順序不同的地方。 */
  tip: string;
  /** 補字題：要填的那幾個字（在 en 裡只出現一次）、為什麼、三個錯的說法。 */
  key: string;
  why: string;
  bad: Array<[string, string]>;
}
const orderChunks = defineGenerator<Row, Row>({
  skill: en('translate-order'),
  family: 'order-chunks',
  version: 1,
  source: 'table',
  table: 'translations',
  draw: (r, level, rows) => r.pick(rows.filter((x) => x.lv === level)),
  fallback: (level, rows) => rows.find((x) => x.lv === level)!,
  build(row, level) {
    const list = row.chunks.split(' / ');
    return {
      kind: 'order',
      stem: `把下面幾塊排成一句，意思是：\n\n${row.zh}`,
      lang: 'en',
      entries: list,
      hints: ['先找句子的骨架：誰，做了什麼。', '英文的補充說明多半放在它說明的字後面，時間和地點常放在最後。', row.tip],
      steps: [step(`從主詞那一塊開始：**${list.slice(0, 2).join(' ')}**`, '骨架先站好，其他的再掛上去。', 'sentence-core'), step(row.tip, '中文和英文放補充說明的位置不同。'), step(`整句是：**${row.en}**`, '從頭讀一次，每一塊都接得上前一塊。')],
      seconds: [40, 55, 75][level - 1]!,
    };
  },
  judge: (row, c) => c.split('|').join(' ') === row.en,
});
const keyWords = defineGenerator<Row, Row>({
  skill: en('translate-order'),
  family: 'key-words',
  version: 1,
  source: 'table',
  table: 'translations',
  draw: (r, level, rows) => r.pick(rows.filter((x) => x.lv === level)),
  fallback: (level, rows) => rows.find((x) => x.lv === level)!,
  build: (row, level) => ({
    kind: 'single',
    stem: `哪一個填進空格，意思和中文一樣，寫法也正確？\n\n${row.zh}\n\n${row.en.replace(row.key, BLANK)}`,
    lang: 'en',
    correct: { text: row.key, note: row.why },
    wrong: row.bad.map(([text, note]) => ({ text, note, mistake: 'grammar' as const })),
    hints: ['先在中文裡找出空格對應的是哪幾個字。', '再想英文的時間、單複數、主動或被動，不要一個字一個字換。', '把每個選項放回句子讀一次，看動詞的形式和前後的字接不接得起來。'],
    steps: [step('先對照中文，找出空格負責的那一段', '只處理少掉的那一塊，其他已經寫好了。'), step(`填 **${row.key}**`, row.why)],
    seconds: [35, 45, 60][level - 1]!,
  }),
  judge: (row, c) => normalizeText(row.en.replace(row.key, c)) === normalizeText(row.en),
});
export const TRANSLATE_ORDER: readonly GeneratorSpec[] = [orderChunks, keyWords];
