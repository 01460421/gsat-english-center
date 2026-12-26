/** 各科模擬卷的代號與名稱（docs/design/subject-mocks.md §3）。首頁也用，所以不碰資料檔。 */
export const MOCK_SUBJECT_NAMES = {
  zh: '國綜', ma: '數學A', mb: '數學B', ns: '自然', so: '社會', mj: '分科數學甲', my: '分科數學乙', ph: '分科物理', ch: '分科化學', bi: '分科生物',
} as const;
export type MockSubject = keyof typeof MOCK_SUBJECT_NAMES;
export const MOCK_SUBJECT_ORDER = Object.keys(MOCK_SUBJECT_NAMES) as MockSubject[];

const PAPER = /^(zh|ma|mb|ns|so|mj|my|ph|ch|bi)-([1-9])$/;
export const isMockPaperId = (id: string): boolean => PAPER.test(id);
const GSAT: ReadonlySet<string> = new Set(['zh', 'ma', 'mb', 'ns', 'so']);
/** `ph-1` →「分科物理模擬卷（一）」、`ma-1` →「學測數學A模擬卷（一）」。 */
export function mockPaperName(id: string): string {
  const m = PAPER.exec(id);
  return m ? `${GSAT.has(m[1]!) ? '學測' : ''}${MOCK_SUBJECT_NAMES[m[1] as MockSubject]}模擬卷（${'一二三四五六七八九'[Number(m[2]) - 1]}）` : '模擬卷';
}

export const subjectMockPath = (paper: string): string => `/mock/subject/${paper}`;
export const SUBJECT_REPORT_BASE = '/mock/subject/report';
export const subjectReportPath = (attempt: string): string => `${SUBJECT_REPORT_BASE}/${attempt}`;

export const OWN_NOTE = '本站自製模擬卷，不是官方試題。';
export const AI_NOTE = '題目與解答由本站用 AI 編寫，沒有經過老師審查。難度是本站估計。';
