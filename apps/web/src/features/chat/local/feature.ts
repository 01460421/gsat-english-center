/**
 * 第一層：找功能（「哪裡可以練閱讀測驗」）。純函式。
 *
 * 寧可漏掉也不搶答：整句扣掉功能名稱與一小張虛詞表之後要什麼都不剩，而且要有明確的「找地方」或「想去練」的說法。
 * 所以「閱讀測驗怎麼練」「作文在哪裡扣分」「混合題會考什麼」都不會被攔下來。
 */
import { CHAT_LIMITS, type ChatSubject } from '@gsat/shared';
import type { LocalLinkCode } from './links';

/** 功能的說法 → 連結代碼；長的在前面（「數學歷屆試題」要先於「歷屆試題」）。 */
const FEATURES: ReadonlyArray<readonly [RegExp, LocalLinkCode]> = [
  [/數學(?:的)?(?:依單元|單元)|(?:依單元|單元)(?:練習|練)?的?數學/, 'math_units'],
  [/(?:學測|分科測驗|分科)?(?:數學?[AB甲乙]|數學)(?:考科)?(?:的)?(?:歷屆試題|歷屆考題|歷屆|考古題|試題|題目|題)/i, 'math'],
  [/(?:學測)?社會(?:科|考科)?(?:的)?(?:歷屆試題|歷屆考題|歷屆|考古題|試題|題目|題)/, 'social'],
  [/(?:學測)?自然(?:科|考科)?(?:的)?(?:歷屆試題|歷屆考題|歷屆|考古題|試題|題目|題)/, 'science'],
  [/每日單字|單字複習|複習單字|背單字/, 'words_daily'],
  [/查單字|單字卡|單字庫|單字表|字典|單字/, 'words'],
  [/詞彙題|詞彙測驗/, 'vocabulary'],
  [/綜合測驗|克漏字/, 'cloze'],
  [/文意選填/, 'word_bank'],
  [/篇章結構/, 'structure'],
  [/閱讀測驗|閱讀理解|閱讀題|閱讀/, 'reading'],
  [/混合題/, 'mixed'],
  [/中譯英|翻譯題|翻譯/, 'translation'],
  [/英文作文|作文/, 'essay'],
  [/歷屆試題|歷屆考題|歷屆|考古題/, 'exams'],
  [/數學?[AB甲乙]|分科(?:測驗)?的?數學/i, 'math'],
  [/模擬考|模考/, 'mock'],
  [/貼上題目|貼題目|整題解析/, 'assistant_new'],
];

const FILLER =
  /請問|想問|本站|這個網站|網站|這裡|哪裡|哪裏|哪邊|哪兒|有沒有|能不能|可不可以|可以|怎麼找|怎麼去|怎麼進|線上|英文|題目|頁面|功能|地方|入口|連結|一下|開始|練習|想要|學測|[我想要能有在去到來找練做寫查看背的嗎呢呀啊和跟與、,，]/g;

const WHERE = /哪裡|哪裏|哪邊|哪兒|在哪$|去哪$|入口|怎麼找|怎麼去|怎麼進/;
const WANT = /(?:想要?|我要)(?:去|到|來)?(?:練習|練|做|寫|查|背|看|找)/;
const HERE = /(?:這裡|本站|網站|有沒有).*(?:練|做|查)/;
const IMPERATIVE = /^(?:練習|練|做|查|背|寫|找)/;

/** 「單字要背到哪裡」「作文要練哪裡」：動詞直接接哪裡，問的是範圍或重點，不是網站的頁面。 */
const HOW_FAR = /(?:要練習|[練做寫背看查讀])到?哪[裡裏邊兒]/;

/** 只有英文版、但別科也有的東西：選了別的科目時，句子要寫明英文才算。 */
const ENGLISH_ONLY: ReadonlySet<LocalLinkCode> = new Set(['vocabulary', 'cloze', 'reading', 'mixed', 'translation', 'essay', 'exams', 'mock']);

/** 這個連結適合選的科目嗎；讀書方法不分科。 */
function fitsSubject(code: LocalLinkCode, subject: ChatSubject): boolean {
  if (subject === 'english' || subject === 'study') return true;
  // 貼題目問解析目前只收英文與國文。
  if (code === 'assistant_new') return subject === 'chinese';
  return !ENGLISH_ONLY.has(code);
}

/** 問的是站內的哪個功能；不確定回 null。 */
export function findFeature(text: string, subject: ChatSubject = 'english'): LocalLinkCode[] | null {
  const q = text.replace(/[\s?？。.!！~～]/gu, '');
  if (q.length === 0 || q.length > 30) return null;
  // 「作文要寫在哪裡」問的是答案卷，不是網站。
  if (/[寫做答填]在|寫到/.test(q) || HOW_FAR.test(q)) return null;
  let rest = q;
  const namesEnglish = q.includes('英文');
  const codes: LocalLinkCode[] = [];
  for (const [re, code] of FEATURES) {
    const next = rest.replace(re, '');
    if (next === rest) continue;
    rest = next;
    // 歷屆試題每一科各有一頁：沒寫明英文時跟著選的科目。
    const resolved = code === 'exams' && !namesEnglish && (subject === 'math' || subject === 'social' || subject === 'science') ? subject : code;
    if (!codes.includes(resolved)) codes.push(resolved);
  }
  if (codes.length === 0 || codes.length > CHAT_LIMITS.linksMax) return null;
  if (!namesEnglish && !codes.every((code) => fitsSubject(code, subject))) return null;
  if (rest.replace(FILLER, '').replace(/哪$/, '') !== '') return null;
  // 「學測有混合題嗎」「作文要寫嗎」問的是考試：沒有找地方的說法就不算。
  const asksPlace = WHERE.test(q) || (HERE.test(q) && !q.includes('學測'));
  const wants = (WANT.test(q) || IMPERATIVE.test(q)) && !q.endsWith('嗎');
  return asksPlace || wants ? codes : null;
}
