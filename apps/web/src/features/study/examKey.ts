/**
 * 歷屆題的代號（`gsat-matha-115#3`）→ 名稱與網址。單元頁列出寫錯的歷屆題時用：單元的 more.json 只列 101 學年度起的正式考試，
 * 補考、參考試卷、指考英文與更早的題目不在裡面，要自己算。名稱與網址的規則和建置（scripts/lib/units-data.mjs 的 PAPERS）相同，
 * examKey.data.test.ts 逐題比對兩邊。
 */
interface Paper {
  name: string;
  /** 110 學年度以前的名稱（指定科目考試）。 */
  old?: string;
  page: string;
  anchor: string;
}
const PAPERS: Readonly<Record<string, Paper>> = {
  gsat: { name: '英文', page: 'exams', anchor: 'q-' },
  ast: { name: '指考英文', page: 'exams', anchor: 'q-' },
  ref: { name: '參考試卷英文', page: 'exams', anchor: 'q-' },
  'gsat-chinese': { name: '國綜', page: 'chinese', anchor: 'zq-' },
  'gsat-math': { name: '數學', page: 'math', anchor: 'mq-' },
  'gsat-matha': { name: '數學A', page: 'math', anchor: 'mq-' },
  'gsat-mathb': { name: '數學B', page: 'math', anchor: 'mq-' },
  'ast-matha': { name: '數學甲', page: 'math', anchor: 'mq-' },
  'ast-mathb': { name: '數學乙', page: 'math', anchor: 'mq-' },
  'gsat-social': { name: '社會', page: 'social', anchor: 'sq-' },
  'gsat-nat': { name: '自然', page: 'science', anchor: 'nq-' },
  'ast-phy': { name: '分科物理', old: '指考物理', page: 'science', anchor: 'nq-' },
  'ast-chem': { name: '分科化學', old: '指考化學', page: 'science', anchor: 'nq-' },
  'ast-bio': { name: '分科生物', old: '指考生物', page: 'science', anchor: 'nq-' },
};

/** 試卷代號（`gsat-matha-115`）→ 「115 數學A」；認不出是 null。 */
export function paperName(id: string): string | null {
  const m = /^([a-z]+(?:-[a-z]+)?)-(\d{2,3})(r|-[a-z]+)?$/.exec(id);
  const paper = m && PAPERS[m[1]!];
  return m && paper ? `${m[2]} ${Number(m[2]) <= 110 && paper.old ? paper.old : paper.name}${m[3] && m[1] !== 'ref' ? '補考' : ''}` : null;
}

/** 認不出是哪一份卷子的（之後新增的科目、壞掉的紀錄）是 null：畫面顯示代號本身，仍然可以移除。 */
export function examOfKey(key: string): { label: string; to: string } | null {
  const m = /^([a-z]+(?:-[a-z]+)?)-(\d{2,3})(r|-[a-z]+)?#(.+)$/.exec(key);
  const paper = m && PAPERS[m[1]!];
  const id = key.slice(0, key.indexOf('#'));
  const name = paperName(id);
  if (!m || !paper || !name) return null;
  const no = m[4]!;
  // 英文的翻譯與作文在寫作頁，不在考卷頁。
  const writing = paper.page !== 'exams' ? null : /翻譯|中譯英/.test(no) ? 'translation' : /作文/.test(no) ? 'essay' : null;
  return { label: /^[\dA-Z]/.test(no) ? `${name} 第 ${no} 題` : `${name} ${no}`, to: writing ? `/writing/${writing}/${id}` : `/${paper.page}/${id}#${paper.anchor}${no}` };
}
