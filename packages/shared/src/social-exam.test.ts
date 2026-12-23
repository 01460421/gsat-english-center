import { describe, expect, it } from 'vitest';
import {
  gradeSocialItem,
  gradeSocialSingle,
  isSocialItem,
  isSocialPaper,
  parseSocialText,
  referencedSocialMedia,
  scoreSocialPaper,
  socialCorrectRate,
  socialPlainText,
  type SocialItem,
  type SocialPaperBase,
} from './social-exam';

function single(no: number, over: Partial<SocialItem> = {}): SocialItem {
  return {
    no,
    label: String(no),
    type: 'single',
    subject: 'history',
    stem: '下列何者正確？',
    options: { A: '甲', B: '乙', C: '丙', D: '丁' },
    answer: 'B',
    points: 2,
    figures: [],
    tables: [],
    ...over,
  };
}

const constructed = single(3, {
  type: 'constructed',
  options: null,
  answer: null,
  points: 4,
  constructed: { official_answer_stored: false, has_drawing: false, sheet_only: false },
});

function paper(items: SocialItem[]): SocialPaperBase {
  return {
    schema: 'gsat-social-exam/v1',
    id: 'gsat-social-115',
    exam: 'gsat',
    subject: 'social',
    year: 115,
    session: 'regular',
    title: '測試卷',
    time_minutes: 110,
    full_score: 144,
    scoring_rules: null,
    parts: [],
    sections: [{ id: 's1', type: 'mixed', title: '第壹部分', instructions: null, points_total: 8, groups: [{ id: 's1g1', group_label: null, stem: null, figures: [], tables: [], items }] }],
  };
}

describe('單選批改', () => {
  it('答對全分，答錯、未答、劃記兩個都是 0', () => {
    expect(gradeSocialSingle(single(1), 'B')).toEqual({ kind: 'auto', max: 2, earned: 2, status: 'correct' });
    expect(gradeSocialSingle(single(1), ['B']).status).toBe('correct');
    expect(gradeSocialSingle(single(1), 'C')).toMatchObject({ earned: 0, status: 'wrong' });
    expect(gradeSocialSingle(single(1), ['A', 'B'])).toMatchObject({ earned: 0, status: 'wrong' });
    for (const empty of [undefined, null, '', [], ['']]) expect(gradeSocialSingle(single(1), empty)).toMatchObject({ earned: 0, status: 'unanswered' });
  });

  it('非選擇題不自動給分', () => {
    expect(gradeSocialItem(constructed, 'A')).toEqual({ kind: 'manual', max: 4 });
  });

  it('整卷分三科計分，非選擇題只列配分', () => {
    const s = scoreSocialPaper(paper([single(1), single(2, { subject: 'civics' }), constructed]), { '1': 'B', '2': 'A' });
    expect(s).toMatchObject({ earned: 2, autoMax: 4, manualMax: 4, correctCount: 1, autoCount: 2, answeredCount: 2 });
    expect(s.subjects.history).toMatchObject({ earned: 2, autoMax: 2 });
    expect(s.subjects.civics).toMatchObject({ earned: 0, autoMax: 2, correctCount: 0 });
    expect(s.subjects.geography.autoCount).toBe(0);
    expect(s.items['3']).toEqual({ kind: 'manual', max: 4 });
  });
});

describe('題文標記', () => {
  it('拆出底線、粗體、表與圖', () => {
    expect(parseSocialText('並<u><b>不包含</b></u>下列\n[[TABLE:1]]\n[[FIG:2]]')).toEqual([
      { kind: 'text', text: '並', underline: false, bold: false },
      { kind: 'text', text: '不包含', underline: true, bold: true },
      { kind: 'text', text: '下列\n', underline: false, bold: false },
      { kind: 'table', index: 1 },
      { kind: 'text', text: '\n', underline: false, bold: false },
      { kind: 'figure', index: 2 },
    ]);
  });

  it('不認識的標籤當成一般文字', () => {
    expect(parseSocialText('<img src=x>甲')).toEqual([{ kind: 'text', text: '<img src=x>甲', underline: false, bold: false }]);
  });

  it('純文字與用到的表圖', () => {
    expect(socialPlainText('請問：\n[[FIG:1]]\n<u>何者</u>')).toBe('請問：\n何者');
    const used = referencedSocialMedia('[[FIG:1]][[TABLE:2]]');
    expect([...used.figures, ...used.tables]).toEqual([1, 2]);
  });
});

describe('型別檢查', () => {
  it('接受合格的題目與卷子', () => {
    expect(isSocialItem(single(1))).toBe(true);
    expect(isSocialItem(constructed)).toBe(true);
    expect(isSocialPaper(paper([single(1), constructed]))).toBe(true);
  });

  it.each([
    ['分科不對', { subject: 'math' }],
    ['答案不在選項裡', { answer: 'E' }],
    ['沒有配分', { points: 0 }],
    ['單選沒有選項', { options: null }],
  ])('擋下：%s', (_name, over) => {
    expect(isSocialItem({ ...single(1), ...over })).toBe(false);
  });

  it('沒有統計回傳 null', () => {
    expect(socialCorrectRate(single(1))).toBeNull();
    expect(socialCorrectRate({ stats: { P: 0.81, D: 0.23 } })).toBe(0.81);
  });
});
