import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SCIENCE_UNITS,
  gradeScienceItem,
  scienceOptionMark,
  gradeScienceMulti,
  gradeScienceSingle,
  isScienceItem,
  isSciencePaper,
  isScienceSolutionFile,
  parseScienceText,
  referencedScienceMedia,
  scienceAnswerText,
  scienceInSyllabus,
  sciencePlainText,
  scienceUnitField,
  scoreSciencePaper,
  type ScienceItem,
  type SciencePaperBase,
} from './science-exam';

const opts = (n: number) => Object.fromEntries('ABCDEF'.slice(0, n).split('').map((k) => [k, `選項${k}`]));

const base = { figures: [], tables: [], tags: { units: ['phy_newton'] } };
const single: ScienceItem = { ...base, no: 1, label: '1', type: 'single', field: 'physics', stem: '何者正確？', options: opts(5), answer: 'C', points: 2 };
const multi: ScienceItem = {
  ...base, no: 2, label: '2', type: 'multi', field: 'chemistry', tags: { units: ['chem_redox', 'sci_inquiry'] }, stem: '哪些正確？', options: opts(5), select_count: 2, answer: ['B', 'E'], points: 2,
};
const constructed: ScienceItem = {
  ...base, no: 3, label: '3', type: 'constructed', field: 'physics', stem: '說明原因。（4分）', options: null, answer: null, points: 4,
  constructed: { official_answer_stored: false, has_drawing: false, sheet_only: false, parts: [{ label: null, points: 4, response: ['explain'] }] },
};
const paper: SciencePaperBase = {
  schema: 'gsat-science-exam/v1', id: 'gsat-nat-999', exam: 'gsat', subject: 'science', year: 999, session: 'regular', title: '測試', time_minutes: 110, full_score: 8, scoring_rules: null, reference: null,
  parts: [{ title: '第壹部分', points: 8, sections: ['s1'] }],
  sections: [{ id: 's1', type: 'mixed', title: '第壹部分', instructions: '', points_total: 8, groups: [{ id: 's1g1', group_label: null, stem: null, figures: [], tables: [], items: [single, multi, constructed] }] }],
};

describe('單選', () => {
  it('答對得全分；答錯、未作答、劃記兩個都是 0', () => {
    expect(gradeScienceSingle(single, 'C')).toMatchObject({ earned: 2, status: 'correct' });
    expect(gradeScienceSingle(single, ['C'])).toMatchObject({ earned: 2 });
    expect(gradeScienceSingle(single, 'A')).toMatchObject({ earned: 0, status: 'wrong' });
    expect(gradeScienceSingle(single, ['A', 'C'])).toMatchObject({ earned: 0, status: 'wrong' });
    expect(gradeScienceSingle(single, undefined)).toMatchObject({ earned: 0, status: 'unanswered' });
  });
});

describe('多選：答錯 k 個得 (n − 2k)/n', () => {
  it('五個選項、2 分：2、1.2、0.4、0', () => {
    expect(gradeScienceMulti(multi, ['E', 'B'])).toMatchObject({ earned: 2, status: 'correct', wrong: 0 });
    expect(gradeScienceMulti(multi, ['B'])).toMatchObject({ earned: 1.2, status: 'partial', wrong: 1 });
    expect(gradeScienceMulti(multi, ['A', 'B', 'E'])).toMatchObject({ earned: 1.2, wrong: 1 });
    expect(gradeScienceMulti(multi, ['A', 'B'])).toMatchObject({ earned: 0.4, status: 'partial', wrong: 2 });
    expect(gradeScienceMulti(multi, ['A', 'C'])).toMatchObject({ earned: 0, status: 'wrong', wrong: 4 });
  });

  it('四選項、五分題、六選項用各自的 n', () => {
    expect(gradeScienceMulti({ answer: ['A', 'B'], points: 5, options: opts(5) }, ['A'])).toMatchObject({ earned: 3 });
    expect(gradeScienceMulti({ answer: ['A', 'B'], points: 4, options: opts(4) }, ['A'])).toMatchObject({ earned: 2 });
    expect(gradeScienceMulti({ answer: ['A', 'D', 'F'], points: 2, options: opts(6) }, ['A', 'D'])).toMatchObject({ earned: 1.33 });
    // 六選項錯三個剛好是 0，不是負的
    expect(gradeScienceMulti({ answer: ['A', 'D', 'F'], points: 2, options: opts(6) }, ['B', 'A', 'F', 'C'])).toMatchObject({ earned: 0, status: 'wrong', wrong: 3 });
  });

  it('全部未作答得 0；重複與不存在的選項不影響', () => {
    expect(gradeScienceMulti(multi, [])).toMatchObject({ earned: 0, status: 'unanswered', wrong: null });
    expect(gradeScienceMulti(multi, ['Z'])).toMatchObject({ status: 'unanswered' });
    expect(gradeScienceMulti(multi, ['B', 'B', 'E'])).toMatchObject({ earned: 2 });
  });
});

describe('整份卷子', () => {
  it('分領域、分單元統計；非選擇題只列配分', () => {
    const s = scoreSciencePaper(paper, { 1: 'C', 2: ['B'], 3: '亂寫' });
    expect(s).toMatchObject({ earned: 3.2, autoMax: 4, manualMax: 4, correctCount: 1, autoCount: 2, answeredCount: 2 });
    expect(s.fields.chemistry).toMatchObject({ earned: 1.2, autoMax: 2 });
    expect(s.fields.biology).toBeUndefined();
    expect(s.units.sci_inquiry).toMatchObject({ earned: 1.2 });
    expect(s.items['3']).toEqual({ kind: 'manual', max: 4 });
    expect(gradeScienceItem(constructed, 'A')).toEqual({ kind: 'manual', max: 4 });
  });

  it('答案文字', () => {
    expect([single, multi, constructed].map(scienceAnswerText)).toEqual(['(C)', '(B)(E)', null]);
  });
});

describe('101–110 的考卷：官方特別公布的給分方式、超出現行課程的題目', () => {
  const voided: ScienceItem = { ...single, answer: null, grading: { void: true, note: '無答案' } };
  const either: ScienceItem = { ...single, answer: 'A', grading: { accepted: ['A', 'B'], note: '都給分' } };
  const eitherMulti: ScienceItem = { ...multi, answer: ['B', 'E'], grading: { accepted: [['B', 'E'], ['A', 'B', 'E']], note: '都給分' } };

  it('無答案的題目沒作答也得分，但不進單元統計', () => {
    expect(gradeScienceItem(voided, undefined)).toMatchObject({ earned: 2, status: 'correct' });
    const one = { sections: [{ ...paper.sections[0]!, groups: [{ ...paper.sections[0]!.groups[0]!, items: [voided] }] }] };
    const s = scoreSciencePaper(one, {});
    expect(s).toMatchObject({ earned: 2, autoMax: 2, units: {}, fields: {} });
  });

  it('好幾種答案都給分，多選取最有利的一種', () => {
    expect([undefined, 'A', 'B', 'C'].map((a) => (gradeScienceItem(either, a) as { earned: number }).earned)).toEqual([0, 2, 2, 0]);
    expect(gradeScienceItem(eitherMulti, ['A', 'B', 'E'])).toMatchObject({ earned: 2, status: 'correct' });
    expect(gradeScienceItem(eitherMulti, ['A', 'B'])).toMatchObject({ earned: 1.2, status: 'partial', wrong: 1 });
  });

  it('答案文字、型別檢查、課程範圍', () => {
    expect([voided, either, eitherMulti].map(scienceAnswerText)).toEqual(['無答案，一律給分', '(A)或(B)', '(B)(E)或(A)(B)(E)']);
    expect([voided, either, eitherMulti].every(isScienceItem)).toBe(true);
    expect(isScienceItem({ ...voided, answer: 'A' })).toBe(false);
    expect(isScienceItem({ ...single, answer: null })).toBe(false);
    expect(isScienceItem({ ...either, grading: { accepted: ['A', 'Z'], note: '' } })).toBe(false);
    expect([single, { ...single, out_of_syllabus: '現行課程沒有教' }].map(scienceInSyllabus)).toEqual([true, false]);
  });
});

describe('題文', () => {
  it('公式先切出來，裡面的 < 不是標籤；樣式會帶到公式', () => {
    expect(parseScienceText('若$a<b$，<u><b>不</b>可$x$</u>\n[[FIG:1]][[TABLE:2]]')).toEqual([
      { kind: 'text', text: '若', underline: false, bold: false, italic: false },
      { kind: 'math', tex: 'a<b', underline: false, bold: false, italic: false },
      { kind: 'text', text: '，', underline: false, bold: false, italic: false },
      { kind: 'text', text: '不', underline: true, bold: true, italic: false },
      { kind: 'text', text: '可', underline: true, bold: false, italic: false },
      { kind: 'math', tex: 'x', underline: true, bold: false, italic: false },
      { kind: 'text', text: '\n', underline: false, bold: false, italic: false },
      { kind: 'figure', index: 1 },
      { kind: 'table', index: 2 },
    ]);
  });

  it('純文字保留公式；其他像標籤的文字照原樣', () => {
    expect(sciencePlainText('<i>Homo sapiens</i>與$\\mathrm{H_2O}$\n\n[[FIG:1]]\n如圖')).toBe('Homo sapiens與$\\mathrm{H_2O}$\n如圖');
    expect(sciencePlainText('<script>x</script>')).toBe('<script>x</script>');
    expect(referencedScienceMedia('[[FIG:1]]a[[TABLE:1]]')).toEqual({ tables: new Set([1]), figures: new Set([1]) });
  });
});

describe('看答案後每個選項的標記', () => {
  const marks = (item: ScienceItem, answer: string | string[] | undefined) => Object.keys(item.options ?? {}).sort().map((l) => scienceOptionMark(item, answer, l)).join(' ');
  it('單選：兩個答案都給分時，選哪一個都算對，另一個標「也給分」；沒作答時兩個都標出來', () => {
    const either: ScienceItem = { ...single, answer: 'A', grading: { accepted: ['A', 'B'], note: '' } };
    expect(scienceOptionMark(either, 'B', 'B')).toBe('correct');
    expect(scienceOptionMark(either, 'B', 'A')).toBe('also');
    expect(scienceOptionMark(either, 'C', 'C')).toBe('wrong');
    expect(scienceOptionMark(either, 'C', 'A')).toBe('missed');
    expect(['A', 'B', 'C'].map((l) => scienceOptionMark(either, undefined, l))).toEqual(['missed', 'missed', 'neutral']);
  });
  it('多選：照得分最高的那一種；拿滿分時沒有漏選與選錯', () => {
    const item: ScienceItem = { ...multi, options: { A: '', B: '', C: '', D: '', E: '' }, answer: ['B', 'E'], grading: { accepted: [['B', 'E'], ['A', 'B', 'E']], note: '' } };
    expect(marks(item, ['A', 'B', 'E'])).toBe('correct correct neutral neutral correct');
    expect(marks(item, ['B', 'E'])).toBe('neutral correct neutral neutral correct');
    expect(marks(item, ['A', 'B'])).toBe('correct correct neutral neutral missed');
    expect(marks(item, undefined)).toBe('neutral missed neutral neutral missed');
  });
  it('公布無答案：不標對錯', () => {
    expect(marks({ ...single, answer: null, grading: { void: true, note: '' } }, 'C')).not.toMatch(/correct|wrong|missed/);
  });
});

describe('型別檢查', () => {
  it('接受好的，擋下壞的', () => {
    expect(isSciencePaper(paper)).toBe(true);
    expect([single, multi, constructed].every(isScienceItem)).toBe(true);
    expect(isScienceItem({ ...single, answer: 'Z' })).toBe(false);
    expect(isScienceItem({ ...single, answer: 'toString' })).toBe(false);
    expect(isScienceItem({ ...multi, answer: 'BE' })).toBe(false);
    expect(isScienceItem({ ...single, tags: { units: ['nope'] } })).toBe(false);
    expect(isScienceItem({ ...constructed, constructed: undefined })).toBe(false);
    expect(isSciencePaper({ ...paper, subject: 'social' })).toBe(false);
  });

  it('詳解檔', () => {
    const file = {
      schema: 'gsat-science-solutions/v1', paper_id: 'gsat-nat-999', note: '',
      items: [{
        no: 1, type: 'single', key_idea: '關鍵', steps: ['一'], options: { A: { select: true, reason: '對' } }, parts: null, common_mistake: null,
        difficulty: { level: '進階練習', official_p: null, basis: '本站估計' }, check: { official: 'A', solver_a: 'A', solver_b: 'A', agree: true }, flags: [],
      }],
    };
    expect(isScienceSolutionFile(file)).toBe(true);
    expect(isScienceSolutionFile({ ...file, items: [{ ...file.items[0], options: null }] })).toBe(false);
    expect(isScienceSolutionFile({ ...file, items: [{ ...file.items[0], disputed: ['A'] }] })).toBe(true);
    expect(isScienceSolutionFile({ ...file, items: [{ ...file.items[0], disputed: ['Z'] }] })).toBe(false);
    expect(isScienceSolutionFile({ ...file, items: [{ ...file.items[0], disputed: [] }] })).toBe(false);
  });
});

it('單元清單和 tools/science_import/units.json 相同', () => {
  const json = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '..', 'tools', 'science_import', 'units.json'), 'utf8')) as {
    fields: Record<string, Record<string, { label: string }>>;
  };
  const labels = Object.fromEntries(Object.entries(json.fields).map(([f, us]) => [f, Object.fromEntries(Object.entries(us).map(([id, u]) => [id, u.label]))]));
  expect(SCIENCE_UNITS).toEqual(labels);
  expect(scienceUnitField('bio_cell')).toBe('biology');
  expect(scienceUnitField('nope')).toBeNull();
});
