// @vitest-environment node
/**
 * 聊天教學的候選索引（lib/teach-index.mjs，docs/design/chat-teaching.md §3）：收錄條件、考的字的原形、出版社來源、固定的順序。
 * 只用這裡造的資料；真實資料在 teach-index.data.test.ts。題目句子都是本站為測試自己寫的。
 */
import { isTeachRef } from '@gsat/shared';
import { describe, expect, it } from 'vitest';
import { buildTeachIndex, isTextAnswerable, makeLemmatizer } from './teach-index.mjs';

type Json = Record<string, unknown>;

const LEXICON: Array<{ word: string; pos: string[]; variants?: string[]; forms?: Record<string, string> }> = [
  { word: 'leave', pos: ['v.'], forms: { past: 'left', past_participle: 'left', present_participle: 'leaving' } },
  { word: 'left', pos: ['adj.', 'n.'] },
  { word: 'take', pos: ['v.'], forms: { past: 'took', present_participle: 'taking' } },
  { word: 'interest', pos: ['n.', 'v.'], forms: { past: 'interested' } },
  { word: 'interested', pos: ['adj.'] },
  { word: 'medium', pos: ['n.'], variants: ['media'] },
  { word: 'city', pos: ['n.'], forms: { plural: 'cities' } },
];

const q = (no: number, extra: Json = {}): Json => ({
  no,
  label: String(no),
  mode: 'single_choice',
  stem: `Test sentence ${no} has a ______ here.`,
  options: { A: 'cities', B: 'took', C: 'media', D: 'plain' },
  answer: 'B',
  accepted_answers: null,
  stats: null,
  tags: { test_point: 'word_meaning', answer_pos: 'verb' },
  ...extra,
});
const group = (questions: Json[], extra: Json = {}): Json => ({ id: 'g1', passage: null, passage_parts: null, figures: [], options_bank: null, questions, ...extra });
const exam = (id: string, year: number, sections: Array<[string, Json[]]>): Json => ({ id, year, sections: sections.map(([type, groups]) => ({ type, groups })) });
const bank = (uid: string, version: number, section_type: string, g: Json, extra: Json = {}) => ({ uid, version, section_type, tier: 'basic', group: g, annotations: { explanations: { items: {} } }, ...extra });
const source = (id: string) => ({ id, label_zh: '測試出版', product_zh: '測試', attribution_zh: '測試', ref_text: '第 1 題' });

const build = (o: Partial<Parameters<typeof buildTeachIndex>[0]>) => buildTeachIndex({ version: 'v', exams: [], practice: [], aiSources: new Set(), lexicon: LEXICON, ...o });

describe('makeLemmatizer', () => {
  const lemma = makeLemmatizer(LEXICON);
  it('依題目標註的詞性決定原形；沒有標註時保留自己也是條目的字', () => {
    expect(lemma('left', 'verb')).toBe('leave');
    expect(lemma('left', 'adjective')).toBe('left');
    expect(lemma('left')).toBe('left');
    expect(lemma('Cities.')).toBe('city');
    expect(lemma('media')).toBe('media');
    expect(lemma('<u>unknownword</u>')).toBe('unknownword');
  });
  it('片語只還原第一個動詞；形容詞開頭的片語不動；太長或不是英文回 null', () => {
    expect(lemma('taking care of')).toBe('take care of');
    expect(lemma('interested in')).toBe('interested in');
    expect(lemma('one two three four five six')).toBeNull();
    expect(lemma('1998')).toBeNull();
    expect(lemma('［圖］一隻貓')).toBeNull();
  });
});

describe('isTextAnswerable', () => {
  const fig = (extra: Json) => ({ kind: 'photo', description: null, rows: null, question_no: null, ...extra });
  it.each([
    ['一般的單選題', group([]), q(1), true],
    ['多選題', group([]), q(1, { mode: 'multi_select', answer: ['A', 'B'] }), false],
    ['送分題', group([]), q(1, { scoring_exception: '一律給分' }), false],
    ['有第二個可接受的答案', group([]), q(1, { accepted_answers: ['A', 'B'] }), false],
    ['答案不在選項裡', group([]), q(1, { answer: 'E' }), false],
    ['沒有答案', group([]), q(1, { answer: null }), false],
    ['選項是沒有描述的圖', group([]), q(1, { options: { A: '［圖］', B: 'x' } }), false],
    ['選項是有描述的圖', group([]), q(1, { options: { A: '［圖］一隻貓', B: '［圖］一隻狗' } }), true],
    ['整組共用的圖沒有描述', group([], { figures: [fig({})] }), q(1), false],
    ['別題的圖沒有描述', group([], { figures: [fig({ question_no: 2 })] }), q(1), true],
    ['這一題的圖沒有描述', group([], { figures: [fig({ question_no: 1 })] }), q(1), false],
    ['圖有描述', group([], { figures: [fig({ description: '兩欄的表格' })] }), q(1), true],
    ['沒有選文也沒有題幹', group([]), q(1, { stem: null }), false],
  ] as Array<[string, Json, Json, boolean]>)('%s', (_name, g, question, expected) => {
    expect(isTextAnswerable(g, question)).toBe(expected);
  });
});

describe('buildTeachIndex', () => {
  it('欄位：代號、大題、難度、技能、考的字排第一、答對率、年份', () => {
    const file = build({
      exams: [exam('gsat-115', 115, [['vocabulary', [group([q(1, { stats: { correct_rate: 0.576 } })])]]])],
      practice: [bank('ai.cz.0a1b2c', 2, 'cloze', group([q(3, { stem: null })], { passage: 'It [[3]] a day.' }))],
    });
    expect(file).toEqual({
      version: 'v',
      count: 2,
      entries: [
        { r: 'exam:gsat-115#1', s: 'vocabulary', t: null, k: ['tp:word_meaning'], w: ['take', 'city', 'media', 'plain'], p: 58, y: 115 },
        { r: 'bank:ai.cz.0a1b2c@2#3', s: 'cloze', t: 'basic', k: ['tp:word_meaning'], w: ['take', 'city', 'media', 'plain'], p: null, y: null },
      ],
    });
    expect(file.entries.every((e) => isTeachRef(e.r))).toBe(true);
  });

  it('閱讀只有字義推測題有字（被問的那個字）；其他大題不收', () => {
    const file = build({
      exams: [
        exam('gsat-114', 114, [
          ['reading', [group([q(1, { tags: { item_type: 'vocab_in_context' }, refers_to: { text: 'took' } }), q(2, { tags: { item_type: 'main_idea' } })], { passage: 'She took it.' })]],
          ['mixed', [group([q(3)])]],
          ['structure', [group([q(4)])]],
        ]),
      ],
    });
    expect(file.entries.map((e) => [e.r, e.w])).toEqual([
      ['exam:gsat-114#1', ['take']],
      ['exam:gsat-114#2', []],
    ]);
  });

  it('正確選項不能當成單字時整題不放字', () => {
    const file = build({ exams: [exam('gsat-114', 114, [['vocabulary', [group([q(1, { options: { A: 'plain', B: '1998' } })])]]])] });
    expect(file.entries[0]?.w).toEqual([]);
  });

  it('出版社題：來源在允許清單裡才收，並寫上 src；沒有來源的 pb 題組不收', () => {
    const practice = [
      bank('pb.vo.00000a', 1, 'vocabulary', group([q(1)]), { source: source('pub-ok') }),
      bank('pb.vo.00000b', 1, 'vocabulary', group([q(1)]), { source: source('pub-ended') }),
      bank('pb.vo.00000c', 1, 'vocabulary', group([q(1)])),
    ];
    const file = build({ practice, aiSources: new Set(['pub-ok']) });
    expect(file.entries.map((e) => [e.r, e.src])).toEqual([['bank:pb.vo.00000a@1#1', 'pub-ok']]);
  });

  it('輸出和題庫輸入的順序無關', () => {
    const practice = [bank('ai.vo.00000b', 1, 'vocabulary', group([q(1)])), bank('ai.vo.00000a', 2, 'vocabulary', group([q(1)])), bank('ai.vo.00000a', 1, 'vocabulary', group([q(1)]))];
    const a = JSON.stringify(build({ practice }));
    expect(JSON.stringify(build({ practice: [...practice].reverse() }))).toBe(a);
    expect(JSON.parse(a).entries.map((e: { r: string }) => e.r)).toEqual(['bank:ai.vo.00000a@1#1', 'bank:ai.vo.00000a@2#1', 'bank:ai.vo.00000b@1#1']);
  });
});
