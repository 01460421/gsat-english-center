/**
 * 第一層：找功能（「哪裡可以練閱讀測驗」）。純函式。
 *
 * 寧可漏掉也不搶答：整句扣掉功能名稱與一小張虛詞表之後要什麼都不剩，而且要有明確的「找地方」或「想去練」的說法。
 * 所以「閱讀測驗怎麼練」「作文在哪裡扣分」「混合題會考什麼」都不會被攔下來。
 */
import { CHAT_LIMITS, type ChatSubject } from '@gsat/shared';
import { foundationOpen, planOpen } from '../../study/open';
import type { LocalLinkCode, UnitListCode } from './links';

const clean = (text: string): string => text.replace(/[\s?？。.!！~～]/gu, '');
const PAPERS = '(?:歷屆試題|歷屆考題|歷屆|考古題|試題|題目|題)';
/** 分科測驗的考科（/science?subject=…）。 */
const AST_SUBJECTS = [
  ['物理', 'physics'],
  ['化學', 'chemistry'],
  ['生物', 'biology'],
] as const;

/** 功能的說法 → 連結代碼；長的在前面（「數學歷屆試題」要先於「歷屆試題」）。 */
const FEATURES: ReadonlyArray<readonly [RegExp, LocalLinkCode]> = [
  [/數學(?:的)?(?:依單元|單元)|(?:依單元|單元|依主題)(?:練習|練)?的?數學/, 'math_units'],
  [/(?:學測|分科測驗|分科|指考|指定科目考試)?(?:數學?[AB甲乙]|數學)(?:考科)?(?:的)?(?:歷屆試題|歷屆考題|歷屆|考古題|試題|題目|題)/i, 'math'],
  // 國文專區：課文、課外文言、詩詞、字詞卡、國寫題。「英文成語」不是國文的成語，不攔。
  [/國文專區|(?:文言|古文)?推薦選文|課外文言文?|文言文|古典詩詞曲?|(?:國文)?(?<!英文的?)(?:成語|字音字形|虛詞|文學史|文化常識)(?:卡片|卡|練習|題目|題)?|國寫練習|國寫(?!歷屆|考古|題|怎麼|要|會|[在寫])/, 'zh_library'],
  // 國寫的歷屆試題沒有收；作文另有說法。
  [/(?:學測)?(?:國文|國語文|國綜)(?:科|考科)?(?:的)?(?:歷屆試題|歷屆考題|歷屆|考古題|試題|題目|題)/, 'chinese'],
  [/(?:學測)?社會(?:科|考科)?(?:的)?(?:歷屆試題|歷屆考題|歷屆|考古題|試題|題目|題)/, 'social'],
  [/(?:學測)?自然(?:科|考科)?(?:的)?(?:歷屆試題|歷屆考題|歷屆|考古題|試題|題目|題)/, 'science'],
  // 分科測驗：寫明學測的物理、化學、生物題在學測自然；只寫「物理題」時兩頁都給。
  ...(['物理', '化學', '生物', '地科', '地球科學'] as const).map((name) => [new RegExp(`學測(?:的)?${name}(?:科|考科)?(?:的)?${PAPERS}`), 'science'] as const),
  [new RegExp(`(?:地科|地球科學)(?:科|考科)?(?:的)?${PAPERS}`), 'science'],
  ...AST_SUBJECTS.map(([name, code]) => [new RegExp(`(?:分科(?:測驗)?|指考|指定科目考試)?(?:的)?${name}(?:科|考科)?(?:的)?${PAPERS}`), code] as const),
  // 「單元練習」在下面另外處理：單元複習放第一個，後面接各科歷屆題的主題頁。
  [/單元(?:複習|重點)|各科重點/, 'review'],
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

/** 只說科目（「哪裡可以練物理」）：前面的說法都沒有對到時才看。「背」「查」不是要做題目，不算。 */
const SUBJECTS: ReadonlyArray<readonly [RegExp, LocalLinkCode]> = [
  [/數學(?:科|考科)?/, 'math'],
  [/(?:國文|國語文|國綜)(?:科|考科)?/, 'chinese'],
  [/社會(?:科|考科)?/, 'social'],
  [/自然(?:科|考科)?|學測(?:的)?(?:物理|化學|生物)(?:科|考科)?|(?:學測(?:的)?)?(?:地科|地球科學)(?:科|考科)?/, 'science'],
  ...AST_SUBJECTS.map(([name, code]) => [new RegExp(`(?:分科(?:測驗)?|指考|指定科目考試)?(?:的)?${name}(?:科|考科)?`), code] as const),
];
/** 依主題挑歷屆題的頁面在哪裡，看選的科目；沒選到有這一頁的科目就都列。 */
const UNITS = /(?:依|照)?單元(?:複習|練習|練|題)?/;
/** 這一頁的名字；以前叫依單元練習，兩種說法都認得。 */
const TOPICS = /(?:依|照)主題(?:挑|練習|練|做|寫)?(?:歷屆)?(?:試題|考題|題目|題)/;
/** 只說科目時，除了歷屆題也指到那一科的單元複習。 */
const UNIT_LISTS: Partial<Record<LocalLinkCode, UnitListCode>> = { math: 'units_ma', chinese: 'units_zh', social: 'units_so', science: 'units_ns', physics: 'units_ph', chemistry: 'units_ch', biology: 'units_bi' };
const UNIT_PAGES: Partial<Record<ChatSubject, LocalLinkCode>> = { math: 'math_units', chinese: 'chinese', social: 'social', science: 'science' };

/** 「105 年」「112 學年度」「115 學測」：指到那一科的列表，年度在列表上選。 */
const YEAR = /\d{2,3}(?:(?:學年度?|年度?)的?|(?=學測|分科|指考|指定科目))/g;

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

const ASK = '(?:請問|請|幫我|我想|我要|想要?|要|可以|怎麼|如何|哪裡可以|去哪裡)*';
const PLACE = '(?:在哪裡?|去哪裡?|怎麼[去找])?';
/**
 * 複習要去哪一頁（docs/design/one-study.md §4.6）：整句就是這幾種說法才算，不必有「哪裡」。
 * 讀書計畫還沒開放就不處理；基礎短課還沒開放時先給單元複習。「重點整理」要有「單元」才算，不然可能是請 AI 整理。
 */
const STUDY: readonly (readonly [RegExp, () => LocalLinkCode | null])[] = [
  [new RegExp(`^${ASK}(?:做|看|找)?(?:複習單元|單元複習|(?:單元|各科)重點(?:整理)?)${PLACE}$`), () => 'review'],
  [new RegExp(`^(?:(?:我|請問)?今天我?[要該](?:複習|讀|念|唸)(?:什麼|哪些)|我?[要該]複習什麼|${ASK}(?:開始)?(?:做|看)?(?:今天的複習|複習錯題)${PLACE}|(?:我的|以前的?|之前的?)?錯題(?:本|紀錄)?(?:在哪裡?|去哪裡?|哪裡|怎麼)(?:可以)?(?:看|找|複習)?)$`), () => 'review_today'],
  [new RegExp(`^${ASK}(?:排|安排|規劃|做|看)?(?:一個|我的)?(?:讀書|複習|考前|學測)?計[畫劃](?:要?怎麼排|怎麼安排|表|${PLACE})?$`), () => (planOpen() ? 'study_plan' : null)],
  [new RegExp(`^${ASK}(?:(?:補|打|加強|練)好?(?:基礎|基本功)(?:能力)?|基礎能力|基礎短課)${PLACE}$`), () => (foundationOpen() ? 'foundation' : 'review')],
];
export function findStudyPage(text: string): LocalLinkCode | null {
  const q = clean(text);
  return q.length > 20 ? null : (STUDY.find(([re]) => re.test(q))?.[1]() ?? null);
}
/** 「考前重點」：沒有自己的代碼，直接給那一頁。 */
export const asksLastMinute = (text: string): boolean => new RegExp(`^${ASK}(?:看|複習)?考前重點(?:整理)?${PLACE}$`).test(clean(text));

/** 問的是站內的哪個功能；不確定回 null。 */
export function findFeature(text: string, subject: ChatSubject = 'english'): LocalLinkCode[] | null {
  const q = clean(text);
  if (q.length === 0 || q.length > 30) return null;
  // 「作文要寫在哪裡」問的是答案卷，不是網站。
  if (/[寫做答填]在|寫到/.test(q) || HOW_FAR.test(q)) return null;
  const dated = q.replace(YEAR, '');
  let rest = dated.replace(TOPICS, '');
  const byTopic = rest !== dated;
  const namesEnglish = q.includes('英文');
  const codes: LocalLinkCode[] = [];
  let everyUnitPage = false;
  /** 只說了科目，沒說要歷屆題還是單元。 */
  let bare = false;
  for (const [re, code] of FEATURES) {
    const next = rest.replace(re, '');
    if (next === rest) continue;
    rest = next;
    // 歷屆試題每一科各有一頁：沒寫明英文時跟著選的科目。
    const resolved = code === 'exams' && !namesEnglish && (subject === 'math' || subject === 'chinese' || subject === 'social' || subject === 'science') ? subject : code;
    if (!codes.includes(resolved)) codes.push(resolved);
  }
  if (codes.length === 0 && !/[背查]/.test(q)) {
    const subjects = SUBJECTS.filter(([re]) => re.test(rest));
    for (const [re, code] of subjects) {
      rest = rest.replace(re, '');
      if (!codes.includes(code)) codes.push(code);
    }
    const units = rest.replace(UNITS, '');
    // 說了年度就是要那一份考卷。
    bare = subjects.length > 0 && q === dated && !byTopic && units === rest;
    if (byTopic || units !== rest) {
      rest = units;
      // 「物理單元練習」在那一科的列表頁；數學另有一頁。沒說科目時先給單元複習。
      if (codes.length === 0) {
        const own = UNIT_PAGES[subject];
        everyUnitPage = own === undefined;
        codes.push(...(byTopic ? [] : (['review'] as const)), ...(own ? [own] : Object.values(UNIT_PAGES)));
      } else if (codes[0] === 'math') codes[0] = 'math_units';
    }
  }
  // 沒寫明分科：學測自然也考這一科，一起列。
  if (codes.length === 1 && AST_SUBJECTS.some(([, code]) => code === codes[0]) && !/分科|指考|指定科目/.test(q)) codes.push('science');
  // 只問「單元練習在哪」時每一科都列；其他情況一次最多給兩個。
  if (codes.length === 0 || codes.length > (everyUnitPage ? codes.length : CHAT_LIMITS.linksMax)) return null;
  if (!namesEnglish && !codes.every((code) => fitsSubject(code, subject))) return null;
  if (rest.replace(FILLER, '').replace(/哪$/, '') !== '') return null;
  // 「學測有混合題嗎」「作文要寫嗎」問的是考試：沒有找地方的說法就不算。
  const asksPlace = WHERE.test(q) || (HERE.test(q) && !q.includes('學測'));
  const wants = (WANT.test(q) || IMPERATIVE.test(q)) && !q.endsWith('嗎');
  if (!asksPlace && !wants) return null;
  const list = bare ? UNIT_LISTS[codes[0]!] : undefined;
  return list ? [codes[0]!, list, ...codes.slice(1)] : codes;
}
