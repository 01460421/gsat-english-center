/** 第一層的判斷：該答的答得出來，讀書問題不能被關鍵字攔下來。 */
import { describe, expect, it, vi } from 'vitest';
import type { VocabIndexEntry } from '../../../data/vocab';
import { ASK_EXAMPLES } from '../../home/AskBox';
import { answerLocally, planLocal } from './index';
import { findFeature } from './feature';
import { lookupWord, parseWordQuery } from './word';

const entry = (word: string, pos: VocabIndexEntry['pos'], extra: Partial<VocabIndexEntry> = {}): VocabIndexEntry => ({
  id: `${word}|${pos.join('/')}|2`,
  word,
  level: 2,
  pos,
  zh: `${word}的意思`,
  cefr: null,
  exam_total: 0,
  exam_answer: 0,
  ...extra,
});
const ENTRIES = [
  entry('affect', ['v.']),
  entry('content', ['n.', 'adj.']),
  entry('content', ['v.', '(n.)'], { id: 'content|v./(n.)|4', variants: ['contentment'] }),
  entry('go', ['v.', 'n.']),
  entry('leave', ['v.', 'n.']),
  entry('left', ['adj.']),
  entry('stop', ['v.', 'n.']),
  entry('study', ['n.', 'v.']),
  entry('T-shirt', ['n.']),
];

describe('parseWordQuery', () => {
  it.each([
    ['affect', 'affect'],
    [' Affect ', 'Affect'],
    ['affect 是什麼意思？', 'affect'],
    ['affect是什麼意思', 'affect'],
    ['「affect」怎麼用', 'affect'],
    ['請問 affect 的中文是什麼？', 'affect'],
    ['affect 這個字怎麼用', 'affect'],
    ['affect 這個單字是什麼意思', 'affect'],
    ['affect 的用法', 'affect'],
    ['查一下 affect', 'affect'],
    ['T-shirt 中文', 'T-shirt'],
  ])('%s → %s', (text, word) => expect(parseWordQuery(text)).toBe(word));

  it.each([
    '',
    'B',
    'affect effect',
    'look forward to 是什麼意思',
    'affect 和 effect 怎麼分',
    '這句的 that 是什麼意思',
    'affect 怎麼用在被動語態',
    '什麼是 inversion',
    'DNA 是什麼意思',
    'SDGs',
    'sin 怎麼用',
    'x^2 怎麼用',
    'He affect me.',
    '單字怎麼背',
  ])('%s → 不是查單字', (text) => expect(parseWordQuery(text)).toBeNull());
});

it('對話進行中，單獨一個字當成在回答 AI，不查單字', () => {
  expect(planLocal('affect', 'english', true)).toBeNull();
  expect(planLocal('affect 是什麼意思', 'english', true)).toEqual({ kind: 'word', word: 'affect' });
});

describe('lookupWord', () => {
  const found = (w: string) => lookupWord(w, ENTRIES).map((h) => [h.entry.id, h.via]);
  it('同一個字的多個條目、其他寫法', () => {
    expect(found('Content')).toEqual([
      ['content|n./adj.|2', 'exact'],
      ['content|v./(n.)|4', 'exact'],
    ]);
    expect(found('contentment')).toEqual([['content|v./(n.)|4', 'variant']]);
  });
  it('規則與不規則的變化形；left 自己是一個字，也列出 leave', () => {
    expect(found('stopped')).toEqual([['stop|v./n.|2', 'inflection']]);
    expect(found('studies')).toEqual([['study|n./v.|2', 'inflection']]);
    expect(found('went')).toEqual([['go|v./n.|2', 'inflection']]);
    expect(found('left').map(([, via]) => via)).toEqual(['exact', 'inflection']);
  });
  it.each([
    ['struck', 'strike'], ['lying', 'lie'], ['dying', 'die'], ['laid', 'lay'], ['sank', 'sink'], ['stuck', 'stick'], ['fed', 'feed'],
    ['torn', 'tear'], ['sought', 'seek'], ['fled', 'flee'], ['phenomena', 'phenomenon'],
  ])('%s → %s', (form, base) => expect(lookupWord(form, [entry(base, ['v.'])]).map((h) => [h.entry.word, h.via])).toEqual([[base, 'inflection']]));
  it('字表沒有的字、和物件原型同名的字都是空的', () => {
    expect(found('qwerty')).toEqual([]);
    expect(found('constructor')).toEqual([]);
  });
});

describe('findFeature', () => {
  it.each([
    ['哪裡可以練閱讀測驗？', ['reading']],
    ['閱讀在哪裡練', ['reading']],
    ['我想練克漏字', ['cloze']],
    ['想寫英文作文', ['essay']],
    ['請問歷屆試題在哪裡', ['exams']],
    ['練文意選填', ['word_bank']],
    ['有沒有篇章結構可以練', ['structure']],
    ['這裡可以查單字嗎', ['words']],
    ['我想背單字', ['words_daily']],
    ['模擬考在哪', ['mock']],
    ['數學歷屆試題在哪裡', ['math']],
    ['數學甲歷屆試題在哪裡', ['math']],
    ['哪裡可以練數乙', ['math']],
    ['我想練分科測驗數學', ['math']],
    ['我想寫數A考古題', ['math']],
    ['哪裡可以依單元練數學', ['math_units']],
    ['數學單元練習在哪裡', ['math_units']],
    ['哪裡可以練社會歷屆試題', ['social']],
    ['社會科考古題在哪裡', ['social']],
    ['哪裡可以練自然歷屆試題', ['science']],
    ['學測自然考古題在哪裡', ['science']],
    ['哪裡可以練閱讀和混合題', ['reading', 'mixed']],
    ['我要去哪裡練閱讀', ['reading']],
    ['閱讀練習哪裡有', ['reading']],
  ])('%s', (text, codes) => expect(findFeature(text)).toEqual(codes));

  it('科目是數學時，歷屆試題指到數學', () => expect(findFeature('歷屆試題在哪裡', 'math')).toEqual(['math']));
  it('科目是社會時，歷屆試題指到社會；寫明英文還是英文；「社會」本身不攔', () => {
    expect(findFeature('哪裡有歷屆試題', 'social')).toEqual(['social']);
    expect(findFeature('我想做英文歷屆試題', 'social')).toEqual(['exams']);
    for (const t of ['社會歷屆試題怎麼準備', '社會科要怎麼練', '學測社會考什麼']) expect(findFeature(t, 'social'), t).toBeNull();
  });

  it('科目是自然時同樣：歷屆試題指到自然，寫明英文還是英文，問準備方法不攔', () => {
    expect(findFeature('哪裡有歷屆試題', 'science')).toEqual(['science']);
    expect(findFeature('我想做英文歷屆試題', 'science')).toEqual(['exams']);
    for (const t of ['自然歷屆試題怎麼準備', '自然科要怎麼練', '大自然的題目']) expect(findFeature(t, 'science'), t).toBeNull();
  });

  it.each([
    '閱讀測驗怎麼練',
    '怎麼練閱讀',
    '閱讀測驗沒時間寫完怎麼辦',
    '英文作文怎麼寫',
    '作文在哪裡扣分',
    '作文要寫在哪裡',
    '閱讀測驗的答案在哪裡找',
    '我想寫好英文作文',
    '學測有混合題嗎',
    '學測可以查單字嗎',
    '混合題是什麼',
    '這題閱讀我哪裡錯了',
    '數學甲要考什麼',
    '數A 怎麼準備',
    '單字',
    '單字背不起來',
    '國文歷屆試題在哪裡',
    '幫我翻譯這句',
    '哪裡可以練閱讀、克漏字和混合題',
    '哪裡',
    '單字要背到哪裡',
    '學測單字要背到哪裡',
    '閱讀要看哪裡',
    '克漏字要看哪裡',
    '篇章結構要看哪裡',
    '作文要練哪裡',
  ])('讀書問題不攔：%s', (text) => expect(findFeature(text)).toBeNull());

  it.each([
    ['我想練作文', 'chinese'],
    ['我想練閱讀測驗', 'chinese'],
    ['我想做歷屆試題', 'chinese'],
    ['做模擬考', 'math'],
    ['貼上題目', 'science'],
  ] as const)('只有英文版的功能，選了別科就不攔：%s（%s）', (text, subject) => expect(findFeature(text, subject)).toBeNull());
  it('選了別科，但寫明英文、或本來就是單字：照常指路', () => {
    expect(findFeature('我想做英文歷屆試題', 'science')).toEqual(['exams']);
    expect(findFeature('我想做英文歷屆試題', 'math')).toEqual(['exams']);
    expect(findFeature('我想背單字', 'social')).toEqual(['words_daily']);
    expect(findFeature('我想做歷屆試題', 'study')).toEqual(['exams']);
  });
});

describe('answerLocally', () => {
  it('找功能不下載字表；字表沒有的字回 null', async () => {
    const load = vi.fn(async () => ENTRIES);
    expect(await answerLocally(planLocal('哪裡可以練閱讀'), load)).toEqual({ kind: 'links', links: ['reading'] });
    expect(await answerLocally(planLocal('為什麼這題選 B'), load)).toBeNull();
    expect(load).not.toHaveBeenCalled();
    expect(await answerLocally(planLocal('affect 是什麼意思'), load)).toMatchObject({ kind: 'word', hits: [{ entry: { word: 'affect' } }] });
    expect(await answerLocally(planLocal('qwerty'), load)).toBeNull();
  });
});

it('首頁的範例問題都由本站資料回答（沒登入也有用）', () => {
  for (const question of ASK_EXAMPLES) expect(planLocal(question, 'english', false), question).not.toBeNull();
});
