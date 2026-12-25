/**
 * 批改測試表：packages/shared、網站（gradeItem 與題卡）、Worker 各跑一遍（docs/design/one-study.md §7.2 第 12 項）。
 * 只給測試用，不從 index.ts 匯出。
 */
import type { TutorAnswer, TutorItem, TutorResult } from './tutor-items';

export interface GradeCase {
  name: string;
  item: Pick<TutorItem, 'mode' | 'options' | 'answer' | 'stem'>;
  given: TutorAnswer | null;
  result: TutorResult;
}
const options = ['1', '2', '3', '4', '5'].map((key) => ({ key, text: key }));
const single = (given: string | null, result: TutorResult): GradeCase => ({ name: `單選 ${given}`, item: { mode: 'single', stem: '', options, answer: '2' }, given, result });
const multi = (given: string[], result: TutorResult): GradeCase => ({ name: `多選 ${given.join('') || '空白'}`, item: { mode: 'multi', stem: '', options, answer: ['1', '3'] }, given, result });
const cells = (answer: string[], given: string[], result: TutorResult): GradeCase => ({ name: `選填 ${given.join('｜')} 對 ${answer.join('｜')}`, item: { mode: 'cells', stem: '', options: [], answer }, given, result });
const short = (given: string, answer: string[], result: TutorResult, stem = ''): GradeCase => ({ name: `短答「${given}」對 ${answer.join('、')}${stem ? `（${stem}）` : ''}`, item: { mode: 'short', stem, options: [], answer }, given, result });

export const GRADE_CASES: readonly GradeCase[] = [
  single('2', 'correct'), single('3', 'wrong'), single(null, 'unanswered'), single('A', 'unanswered'),
  // 五個選項錯 k 個得 (5 − 2k)／5，低於零是 0。
  multi(['3', '1'], 'correct'), multi(['1'], 'partial'), multi(['1', '2'], 'partial'), multi(['1', '2', '4', '5'], 'wrong'), multi(['2', '4'], 'wrong'), multi([], 'unanswered'),
  // 減號的三種寫法都一樣，不管在答案還是在作答。
  cells(['-', '4'], ['-', '4'], 'correct'), cells(['-', '4'], ['−', '4'], 'correct'), cells(['−', '4'], ['-', '4'], 'correct'), cells(['-', '4'], ['－', '４'], 'correct'), cells(['±', '3'], ['±', '3'], 'correct'),
  cells(['-', '4'], ['4', '-'], 'wrong'), cells(['-', '4'], ['-', ''], 'wrong'), cells(['-', '4'], ['-'], 'wrong'), cells(['-', '4'], ['', ''], 'unanswered'),
  // 短答：空白、全形、公式外殼、句號。
  short('２９ ', ['29'], 'correct'), short('披哆而色燥。', ['「披哆而色燥」'], 'correct'), short('光合 作用', ['光合作用'], 'correct'), short('呼吸作用', ['光合作用'], 'wrong'), short(' ', ['x'], 'unanswered'),
  // 負號。
  short('-3', ['−3'], 'correct'), short('－3', ['-3'], 'correct'), short('3', ['−3'], 'wrong'),
  // 分數與小數；沒約分的不算。
  short('1/2', ['$\\dfrac{1}{2}$'], 'correct'), short('0.5', ['1/2'], 'correct'), short('½', ['1/2'], 'correct'), short('2/4', ['1/2'], 'wrong'), short('3.50', ['3.5'], 'correct'), short('x=3', ['3'], 'correct'),
  // 千分位和並列的兩個數。
  short('1,000', ['1000'], 'correct'), short('12', ['1,2'], 'wrong'), short('1、2', ['1,2'], 'correct'),
  // 單位可以不寫，寫了就要對；看題目問的是什麼。
  short('2.16公克', ['2.16', '2.16 g'], 'correct'), short('2.16 kg', ['2.16', '2.16 g'], 'wrong'), short('0.17 mmol', ['0.170', '0.170 mmol'], 'correct'),
  short('12.5 毫升', ['12.5'], 'correct', '需要多少 $\\mathrm{mL}$？'), short('12.5 L', ['12.5'], 'wrong', '需要多少 $\\mathrm{mL}$？'), short('48', ['0.48', '48%'], 'wrong'),
  short('3個', ['3'], 'correct'), short('13個電子', ['13'], 'correct', '共有幾個電子？'), short('13個質子', ['13'], 'wrong', '共有幾個電子？'),
  // 大小寫：化學式與基因型要分，一般英文字、核酸與胺基酸序列不分。
  short('CO', ['Co'], 'wrong'), short('SE', ['Se'], 'wrong'), short('Aabb', ['aabb'], 'wrong'), short('aabb', ['aabb'], 'correct'),
  short(' Photosynthesis. ', ['photosynthesis'], 'correct'), short('cac', ['CAC'], 'correct'), short('cca', ["5'-CCA-3'", 'CCA'], 'correct'), short('met-his-phe-gly-cys', ['Met-His-Phe-Gly-Cys'], 'correct'),
  { name: '自評題不批改', item: { mode: 'self', stem: '', options: [], answer: ['檢核'] }, given: 'A', result: 'unanswered' },
];
