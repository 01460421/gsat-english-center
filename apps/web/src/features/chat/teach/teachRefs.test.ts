import { isTeachRef } from '@gsat/shared';
import { describe, expect, it } from 'vitest';
import type { ChoiceQuestion, Question } from '../../../data/exams';
import { MINI_EXAM } from '../../exams/testFixtures';
import { GROUPS, group } from '../../practice/testFixtures';
import { findBankQuestion, findExamQuestion, parseTeachRef, teachRefOfBank, teachRefOfExam } from './teachRefs';

const COPY = import.meta.glob<string>(['./*.{ts,tsx}', '!./*.test.{ts,tsx}'], { query: '?raw', import: 'default', eager: true });

describe('題目代號', () => {
  it('歷屆試題：詞彙、綜合測驗、閱讀的單選題有代號，其他大題與送分題沒有；代號找得回同一題', () => {
    const refs: string[] = [];
    for (const s of MINI_EXAM.sections)
      for (const g of s.groups)
        for (const q of g.questions) {
          const ref = teachRefOfExam(MINI_EXAM.id, s, g, q);
          if (!ref) continue;
          refs.push(ref);
          expect(isTeachRef(ref)).toBe(true);
          expect(['vocabulary', 'cloze', 'reading']).toContain(s.type);
          const parsed = parseTeachRef(ref);
          expect(parsed).toEqual({ kind: 'exam', examId: 'gsat-115', no: q.no });
          expect(findExamQuestion(MINI_EXAM, q.no)?.question).toBe(q);
        }
    expect(refs.slice(0, 3)).toEqual(['exam:gsat-115#1', 'exam:gsat-115#11', 'exam:gsat-115#12']);
    expect(refs).not.toContain('exam:gsat-115#2');
  });

  it('翻譯、作文也從 1 編號：第 1 題一定是詞彙題', () => {
    expect(findExamQuestion({ sections: [...MINI_EXAM.sections].reverse() }, 1)?.section).toBe('vocabulary');
    expect(findExamQuestion(MINI_EXAM, 21)).toBeNull();
  });

  it('題庫：三種大題有代號；文意選填、遮住的題組、只有圖沒有描述的題沒有', () => {
    for (const [key, file] of Object.entries(GROUPS)) {
      const q = file.group.questions[0] as Question;
      const ref = teachRefOfBank(file, q);
      const teachable = ['vocabulary', 'cloze', 'reading'].includes(file.section_type);
      expect(ref).toBe(teachable ? `bank:${key}#1` : null);
      expect(findBankQuestion(file, 1)?.question ?? null).toBe(teachable ? q : null);
    }
    const vo = group('ai.vo.1c2d3e@1');
    const q = vo.group.questions[0] as Question;
    expect(teachRefOfBank({ ...vo, masked: true }, q)).toBeNull();
    const blankFigure = { kind: 'photo', caption: null, description: ' ', rows: null };
    expect(teachRefOfBank({ ...vo, group: { ...vo.group, figures: [blankFigure] } }, q)).toBeNull();
    expect(teachRefOfBank({ ...vo, group: { ...vo.group, figures: [{ ...blankFigure, question_no: 2 }] } }, q)).toBe('bank:ai.vo.1c2d3e@1#1');
  });

  it('多個答案都給分、選項是圖又沒有描述的題沒有代號（Worker 也讀不到）', () => {
    const vo = group('ai.vo.1c2d3e@1');
    const q = vo.group.questions[0] as ChoiceQuestion;
    expect(teachRefOfBank(vo, q)).not.toBeNull();
    for (const change of [{ accepted_answers: ['C'] }, { scoring_exception: { type: 'multiple_correct', note: '' } }, { options: { ...q.options, B: '［圖］' } }]) expect(teachRefOfBank(vo, { ...q, ...change } as Question)).toBeNull();
  });

  it('parseTeachRef：格式不對回傳 null', () => {
    expect(parseTeachRef('bank:pb.cz.5a6b7c@12#3')).toEqual({ kind: 'bank', uid: 'pb.cz.5a6b7c', version: 12, no: 3 });
    for (const bad of ['', 'gsat-115#1', 'exam:gsat-115', 'exam:../x#1', 'bank:ai.vo.1c2d3e#1', 'exam:gsat-115#0']) expect(parseTeachRef(bad)).toBeNull();
  });
});

it('文案與註解不出現官方考試機構名稱', () => {
  expect(Object.keys(COPY)).toEqual(expect.arrayContaining(['./TeachCard.tsx', './TeachPassage.tsx', './useTeachItem.ts']));
  for (const text of Object.values(COPY)) expect(text).not.toMatch(/大考中心|大學入學考試中心|CEEC/i);
});
