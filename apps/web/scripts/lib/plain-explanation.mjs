// @ts-check
/**
 * 題庫解析的白話整理：把出題時留在解析裡的內部代碼與術語，換成高中生看得懂的句子。
 *
 * 已併入的題組檔不能原地改（data/bank/README.md §2），所以在建置時換，原始檔不動。只整理本站題的解析
 * （explanation_zh、strategy_zh、option_notes_zh、hints）與每題的關鍵句（tags.key_phrase，畫面印在「考點」那一行），
 * 不碰題目、選項、譯文，也不碰出版社題組。
 *
 *   內部代碼  【強誘答・CN】、【近似誘答（LR）】、多餘句（CT 型，瞄準本格）、句尾的（PT）（ST*）
 *   出題術語  近似干擾、本格、詞彙聯結、錨點、誘答、預定難度
 *
 * 規則依序套用；前面的規則處理整句的寫法，後面的才換單一詞，所以順序不能對調。
 * 換完還有代碼時 leftoverCodes() 會找到，bank-data.mjs 讓建置失敗；術語由 plain-explanation.data.test.ts 逐組檢查。
 */

import { fileURLToPath } from 'node:url';

/** 這個檔案的路徑：bank-data.mjs 放進 inputs，算進資料版本雜湊。 */
export const PLAIN_EXPLANATION_SCRIPT = fileURLToPath(import.meta.url);

/** 誘答類型與多選判斷的代碼（出題規格書；PT、ST* 等的中文在 labels.ts，畫面另外顯示）。 */
const CODE = '(?:CN|LR|LF|GN|CT|PT|ST\\*?|NM|SF|TN|OP|TI|SP|OG|DS|LS|CX|NA|VS|MT|PL|FL|SC|E1|E2)';

/** @type {readonly (readonly [RegExp, string])[]} */
const RULES = [
  // 出題者的備註整段拿掉：關鍵句後面註明哪個多餘句是為哪一格設計的；線索分布的說明。
  [/（多餘句 [A-Z][^（）]*瞄準[^（）]*）/g, ''],
  [/（本格是本組唯一兩側都有錨點的格(?:，預定難度為(?:基礎|進階|頂標))?。）/g, ''],

  // 內部代碼
  [new RegExp(`【(?:強|近似)誘答(?:・${CODE}|（${CODE}）)?】`, 'g'), '容易選錯：'],
  [new RegExp(`多餘句（(?:${CODE} 型)?，?(?:瞄準(?:本|第 \\d+ )格)?）`, 'g'), '多餘句'],
  [/只講一段的（TN）或把目標當成事實的（OP）都要排除/g, '只講一段的、把目標當成事實的，都要排除'],
  [new RegExp(`（${CODE}）(?=[。；：，]|$)`, 'g'), ''],

  // 近似干擾：整句換掉。前面是逗號時多半在說為什麼像，接「所以」；前面在說不通時另起一句。
  [/(相反|不合理)，是近似干擾。/g, '$1；這個選項容易誤選。'],
  [/，(?:這)?是近似干擾。/g, '，所以容易誤選。'],
  [/([；。])(?:這)?是近似干擾。/g, '$1這個選項容易誤選。'],
  [/；這是(最容易誤選|最強)的近似干擾。/g, '；這個選項最容易誤選。'],
  [/；是最像的干擾。/g, '；這個選項最容易誤選。'],
  [/；這是句型相同的近似干擾。/g, '；這個選項的句型相同，容易誤選。'],
  [/；這是和 (\w+) 一樣與「(.)」有關的近似干擾。/g, '；它和 $1 一樣與「$2」有關，容易誤選。'],
  [/([；，])(?:這)?是字面近義的干擾。/g, '$1只是字面意思相近。'],
  [/；這是字面相關的干擾。/g, '；只是字面上有關。'],
  [/，專門引誘只知道(核心義|原意|「[^」]+」這個意思)的人/g, '，只知道$1的人容易選錯'],
  [/，是近鄰的干擾項。/g, '，因為就在答案旁邊，容易誤選。'],
  [/ 是近鄰干擾。/g, ' 就在答案旁邊，容易誤選。'],
  [/三個干擾(?=都能)/g, '三個錯的選項'],
  [/這題的干擾選項/g, '這題錯的選項'],
  [/干擾選項/g, '錯的選項'],

  // 詞彙聯結
  [/（詞彙聯結）/g, ''],
  [/，這就是詞彙聯結(?=[。；])/g, ''],
  [/本格的詞彙聯結(?:線索)?/g, '這一格的線索'],

  // 本格、錨點、誘答
  [/，預定難度為(?:基礎|進階|頂標)(?=[。）])/g, ''],
  [/本格(最強|最像)的誘答/g, '這一格最容易誤選的選項'],
  [/本格的競爭選項/g, '這一格容易誤選的選項'],
  [/本格前後句/g, '這一格的前後句'],
  [/本格/g, '這一格'],
  [/錨點/g, '線索'],
  [/是「條件句」誘答/g, '是帶條件句的選項'],
  [/的誘答(?=[：。])/g, '的選項'],
  [/細節題的誘答/g, '細節題裡，錯的選項'],
  [/最強的誘答/g, '最容易誤選的選項'],
  [/誘答/g, '錯的選項'],
];

/** 解析文字換成白話。沒有代碼與術語的文字原樣回傳。 @param {string} text */
export function plainExplanation(text) {
  return RULES.reduce((t, [from, to]) => t.replace(from, to), text);
}

const LEFTOVER_CODE = new RegExp(`【[^】]*誘答[^】]*】|・${CODE}(?![A-Za-z0-9])|（${CODE}(?: 型[^）]*)?）`, 'g');
const LEFTOVER_JARGON = /誘答|瞄準(?:本|第)|近似干擾|近鄰(?:的|是)?干擾|干擾(?:項|選項)|本格|詞彙聯結|錨點|預定難度|專門引誘/g;

/** 還留著的內部代碼。 @param {string} text @returns {string[]} */
export function leftoverCodes(text) {
  return text.match(LEFTOVER_CODE) ?? [];
}

/** 還留著的出題術語。 @param {string} text @returns {string[]} */
export function leftoverJargon(text) {
  return text.match(LEFTOVER_JARGON) ?? [];
}

/** 一個解析列裡給學生看的文字欄位：[欄位, 文字]。 @param {Record<string, unknown>} item @returns {[string, string][]} */
export function explanationTexts(item) {
  /** @type {[string, string][]} */
  const out = [];
  for (const k of ['explanation_zh', 'strategy_zh']) if (typeof item[k] === 'string') out.push([k, item[k]]);
  const notes = item.option_notes_zh;
  if (typeof notes === 'object' && notes !== null) for (const [l, t] of Object.entries(notes)) if (typeof t === 'string') out.push([`option_notes_zh.${l}`, t]);
  if (Array.isArray(item.hints)) item.hints.forEach((t, i) => typeof t === 'string' && out.push([`hints[${i}]`, t]));
  return out;
}

/** 解析列的副本，文字欄位換成白話。 @param {Record<string, unknown>} item @returns {Record<string, unknown>} */
export function plainExplanationItem(item) {
  const out = { ...item };
  for (const k of ['explanation_zh', 'strategy_zh']) if (typeof out[k] === 'string') out[k] = plainExplanation(out[k]);
  const notes = out.option_notes_zh;
  if (typeof notes === 'object' && notes !== null) {
    out.option_notes_zh = Object.fromEntries(Object.entries(notes).map(([l, t]) => [l, typeof t === 'string' ? plainExplanation(t) : t]));
  }
  if (Array.isArray(out.hints)) out.hints = out.hints.map((t) => (typeof t === 'string' ? plainExplanation(t) : t));
  return out;
}

/** 給學生看的關鍵句：[題號, 文字]。 @param {{ questions?: unknown }} group @returns {[string, string][]} */
export function keyPhrases(group) {
  /** @type {[string, string][]} */
  const out = [];
  for (const q of Array.isArray(group.questions) ? group.questions : []) {
    const text = q?.tags?.key_phrase;
    if (typeof text === 'string') out.push([String(q.label ?? q.no), text]);
  }
  return out;
}
