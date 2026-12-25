/** 家教測試用的小單元：數A「指數與對數」形狀和建置產生的一樣，內容是測試寫的。 */
import type { Tier, TutorCatalog, TutorItem, TutorUnitReview } from '@gsat/shared';
import type { TutorTerms, UnitIndex } from '../../data/units';

const UNIT = { subject: 'ma', unit: 'exp_log' } as const;
export const makeItem = (n: number, tier: Tier, over: Partial<TutorItem> = {}): TutorItem => ({
  ref: `unit:ma.exp_log.${tier[0]}${n}#1`,
  // 和建置一樣是 8 碼十六進位；不是的話作答讀回來會被當成壞掉的。
  rev: `${{ basic: 'b', advanced: 'a', top: 'f' }[tier]}${n}000000`,
  unit: { ...UNIT },
  mode: 'single',
  tier,
  skills: [n % 2 === 0 ? 'laws' : 'logs'],
  group: null,
  passage: null,
  stem: `${tier} 第 ${n} 題：$2^3\\times 2^${n}$ 等於多少？`,
  figures: [],
  tables: [],
  options: ['1', '2', '3', '4'].map((key) => ({ key, text: `選項${key}` })),
  answer: '2',
  hints: ['看底數一不一樣', '同底相乘時指數怎麼處理', '先把兩個指數寫下來'],
  steps: ['底數相同', '指數相加'],
  option_notes: { '1': '把指數乘起來了', '2': '同底相乘，指數相加', '3': '忘了第二個數', '4': '把底數也相乘了' },
  mistake: '把相加做成相乘',
  ...over,
});
export const ITEMS: TutorItem[] = [
  ...[1, 2, 3, 4, 5, 6].map((n) => makeItem(n, 'basic')),
  ...[1, 2, 3, 4, 5, 6].map((n) => makeItem(n, 'advanced')),
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => makeItem(n, 'top')),
];
export const REVIEW: TutorUnitReview = {
  subject: 'ma',
  unit: 'exp_log',
  skills: [
    { id: 'laws', name: '指數律' },
    { id: 'logs', name: '對數律' },
  ],
  overview: '指數與對數互相抵消。',
  exam_focus: '常考比大小。',
  last_minute: ['底數相同才能相加'],
  prerequisites: ['會算整數的次方'],
  essentials: [
    { term: '指數律', meaning: '同底相乘，指數相加。', formula: '$a^m a^n=a^{m+n}$', condition: '底數要相同' },
    { term: '對數律', meaning: '乘變加。', formula: '$\\log MN=\\log M+\\log N$', condition: '真數是正的' },
  ],
  key_points: [
    { skill: 'laws', title: '指數律怎麼用', body: '先看底數。', points: ['底數相同才能加'], figure: null, table: null },
    { skill: 'logs', title: '對數律怎麼用', body: '先看真數。', points: [], figure: null, table: null },
  ],
  examples: [{ skill: 'laws', stem: '計算 $2^3\\times 2^4$。', figure: null, steps: ['底數都是 2', '指數相加得 7'], answer: '$2^7$', takeaway: '底數相同才能相加' }],
  mistakes: [{ wrong: '指數相乘', right: '指數相加', why: '次方的次方才相乘' }],
  self_check: [
    { skill: 'laws', q: '同底相乘時指數怎麼做？', a: '相加', why: '次方是連乘的次數' },
    { skill: 'logs', q: '$\\log 1$ 是多少？', a: '0', why: '10 的 0 次方是 1' },
    { skill: 'laws', q: '底數不同能不能相加？', a: '不能', why: '底數要相同' },
    { skill: 'logs', q: '真數可以是負的嗎？', a: '不可以', why: '10 的次方都是正的' },
  ],
};

const unit = (code: string, name: string, over: object = {}) => ({ code, name, ready: true, bank: [6, 6, 7] as [number, number, number], exam_count: 0, foundation: [], ...over });
export const CATALOG: TutorCatalog = {
  version: 'test',
  subjects: [
    { subject: 'en', units: [unit('context_meaning', '從上下文判斷字義', { exam_count: 37 }), unit('cloze', '綜合測驗解題', { exam_count: 50, ready: false, bank: [0, 0, 0] })] },
    { subject: 'zw', units: [unit('zw_essay', '知性寫作', { bank: [0, 0, 0] })] },
    { subject: 'ma', units: [unit('exp_log', '指數與對數', { exam_count: 11 }), unit('trig', '三角比與三角函數', { exam_count: 20 }), unit('poly_func', '多項式函數', { exam_count: 9 })] },
    { subject: 'mb', units: [unit('exp_log', '指數與對數', { home: 'ma', exam_count: 8 })] },
    { subject: 'so', units: [unit('his01', '台灣早期歷史'), unit('geo01', '地圖與座標'), unit('civ01', '公民與權利', { ready: false, bank: [0, 0, 0] })] },
  ],
} as unknown as TutorCatalog;
/** 指定哪些單元、有沒有題目的目錄；全部當成已經寫好。 */
export function makeCatalog(units: ReadonlyArray<{ key: string; name: string; bank: [number, number, number] }>): TutorCatalog {
  const subjects = [...new Set(units.map((u) => u.key.split('/')[0]!))];
  return { version: 'test', subjects: subjects.map((s) => ({ subject: s, units: units.filter((u) => u.key.startsWith(`${s}/`)).map((u) => unit(u.key.split('/')[1]!, u.name, { bank: u.bank })) })) } as unknown as TutorCatalog;
}
export const TERMS: TutorTerms = {
  version: 'test',
  units: {
    'ma/exp_log': ['指數與對數', ['指數律', '對數律'], ['指數律', '對數律（乘、除）']],
    'ma/trig': ['三角比與三角函數', ['正弦定理'], ['正弦定理']],
    'ma/poly_func': ['多項式函數', ['餘式定理'], ['餘式定理']],
    'so/his01': ['台灣早期歷史', ['史料判讀'], ['荷蘭東印度公司']],
    'en/context_meaning': ['從上下文判斷字義', ['用轉折線索'], ['invaluable / priceless']],
  },
};
/** 目錄 → units/index.json（網站的目錄由它轉來）。 */
export const indexOf = (catalog: TutorCatalog): UnitIndex => ({
  version: catalog.version,
  count: { units: 0, full: 0, partial: 0, none: 0, items: 0 },
  subjects: catalog.subjects.map((s) => ({
    code: s.subject, name: s.subject, exam: 'gsat',
    units: s.units.map(({ ready, ...u }) => ({ ...u, before: u.before ?? [], state: ready ? 'full' : 'none', items: u.bank[0] + u.bank[1] + u.bank[2], exams: u.exam_count })),
  })),
});
/** 給 fetch 的假資料（/data/units/ 底下）；沒有的回 undefined。 */
export function tutorFetch(over: Record<string, unknown> = {}): (url: string) => unknown {
  const files: Record<string, unknown> = {
    'index.json': indexOf(CATALOG),
    'terms.json': TERMS,
    'ma/exp_log/review.json': REVIEW,
    'ma/exp_log/bank.json': { subject: 'ma', unit: 'exp_log', items: ITEMS, solved: [] },
    'ma/exp_log/more.json': { exams: [], topics: [], foundation: [], writing: null, papers: true },
    ...over,
  };
  return (url) => Object.entries(files).find(([k]) => url.endsWith(`/data/units/${k}`))?.[1];
}
