/** 第一層的判斷：該答的答得出來，讀書問題不能被關鍵字攔下來。 */
import { describe, expect, it, vi } from 'vitest';
import type { VocabIndexEntry } from '../../../data/vocab';
import { ASK_EXAMPLES } from '../../home/AskBox';
import { answerLocally, planLocal } from './index';
import { STUDY_PREVIEW_KEY } from '../../study/open';
import { findFeature, findStudyPage } from './feature';
import { LOCAL_LINKS, type LocalLinkCode } from './links';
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

describe('複習要去哪一頁（docs/design/one-study.md §4.6）', () => {
  it.each<[string, LocalLinkCode]>([
    ['單元複習在哪', 'review'], ['單元複習', 'review'], ['我想做單元複習', 'review'], ['單元重點', 'review'], ['各科重點在哪裡', 'review'], ['單元重點整理', 'review'],
    ['今天要複習什麼', 'review_today'], ['今天該複習什麼？', 'review_today'], ['我今天要讀什麼', 'review_today'], ['今天的複習在哪裡', 'review_today'],
    ['補基礎', 'foundation'], ['我想補基礎', 'foundation'], ['怎麼打基礎', 'foundation'], ['基礎能力', 'foundation'],
  ])('%s', (text, code) => expect(findStudyPage(text)).toBe(code));
  it('建置時沒有發布的短課：先給單元複習', () => {
    vi.stubEnv('VITE_FOUNDATION_READY', '0');
    for (const text of ['補基礎', '基礎能力']) expect(findStudyPage(text), text).toBe('review');
    vi.unstubAllEnvs();
  });
  it.each(['重點整理', '這個單元怎麼複習', '單元重點怎麼整理', '今天要複習什麼科目比較好，數學還是英文？', '基礎化學怎麼讀', '學測前一個月怎麼安排複習', '今天學了三角函數', '複習計畫有用嗎'])('讀書問題不攔：%s', (text) => expect(findStudyPage(text)).toBeNull());
  it('不必等單元資料，也不必開家教；考前重點給那一頁', () => {
    expect(planLocal('今天要複習什麼', 'study')).toEqual({ kind: 'links', links: ['review_today'] });
    expect(planLocal('考前重點', 'study')).toMatchObject({ kind: 'choose', buttons: [{ to: '/review/last' }] });
  });
  it('還沒開放的頁不出現；預覽時才有讀書計畫', () => {
    for (const text of ['讀書計畫', '幫我排讀書計畫', '怎麼排讀書計畫']) expect(findStudyPage(text), text).toBeNull();
    localStorage.setItem(STUDY_PREVIEW_KEY, '1');
    for (const text of ['讀書計畫', '幫我排讀書計畫', '怎麼排讀書計畫']) expect(findStudyPage(text), text).toBe('study_plan');
    localStorage.removeItem(STUDY_PREVIEW_KEY);
  });
  it('每一頁都在站內，標籤用畫面上的名稱', () => {
    expect(LOCAL_LINKS.review_today).toEqual({ path: '/review/today', label: '做今天的複習' });
    expect(LOCAL_LINKS.math_units.label).toBe('依主題練數學');
  });
  it('依主題挑歷屆題：只給那一頁，照選的科目', () => {
    expect(findFeature('依主題挑歷屆題在哪裡', 'math')).toEqual(['math_units']);
    expect(findFeature('哪裡可以依主題練數學')).toEqual(['math_units']);
    expect(findFeature('依主題挑歷屆題在哪裡')).toEqual(['math_units', 'chinese', 'social', 'science']);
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
    ['哪裡可以練分科物理歷屆試題', ['physics']],
    ['哪裡可以練指考化學考古題', ['chemistry']],
    ['分科測驗化學考古題在哪裡', ['chemistry']],
    ['我想做生物歷屆試題', ['biology', 'science']],
    ['學測物理考古題在哪裡', ['science']],
    ['哪裡有地科歷屆試題', ['science']],
    ['哪裡可以練國文歷屆試題', ['chinese']],
    ['學測國綜考古題在哪裡', ['chinese']],
    ['哪裡可以練閱讀和混合題', ['reading', 'mixed']],
    ['我要去哪裡練閱讀', ['reading']],
    ['閱讀練習哪裡有', ['reading']],
    ['哪裡可以練物理', ['physics', 'units_ph', 'science']],
    ['哪裡可以練分科化學', ['chemistry', 'units_ch']],
    ['哪裡可以練地科', ['science', 'units_ns']],
    ['哪裡可以練數學', ['math', 'units_ma']],
    ['哪裡可以練社會', ['social', 'units_so']],
    ['我想練國文', ['chinese', 'units_zh']],
    ['我要寫105年分科化學', ['chemistry']],
    ['我想寫 112 學年度數A考古題', ['math']],
    ['哪裡可以寫115學測自然', ['science']],
    ['推薦選文在哪', ['zh_library']],
    ['我想練成語', ['zh_library']],
    ['我想練國寫', ['zh_library']],
    ['我想練文言文', ['zh_library']],
    ['哪裡可以練文言文', ['zh_library']],
    ['單元練習在哪', ['review', 'math_units', 'chinese', 'social', 'science']],
    ['物理單元練習在哪裡', ['physics', 'science']],
  ])('%s', (text, codes) => expect(findFeature(text)).toEqual(codes));

  it('單元練習：單元複習在前，後面是選的那一科的歷屆題', () => {
    expect(findFeature('單元練習在哪', 'math')).toEqual(['review', 'math_units']);
    expect(findFeature('單元練習在哪', 'social')).toEqual(['review', 'social']);
  });

  it('單元複習：每一科都有，選了別科也指得到', () => {
    expect(findFeature('單元複習在哪裡')).toEqual(['review']);
    expect(findFeature('我想做單元練習', 'science')).toEqual(['review', 'science']);
    expect(findFeature('這個單元怎麼複習')).toBeNull();
    expect(findFeature('單元重點怎麼整理')).toBeNull();
  });

  it('科目是數學時，歷屆試題指到數學', () => expect(findFeature('歷屆試題在哪裡', 'math')).toEqual(['math']));
  it('科目是社會時，歷屆試題指到社會；寫明英文還是英文；「社會」本身不攔', () => {
    expect(findFeature('哪裡有歷屆試題', 'social')).toEqual(['social']);
    expect(findFeature('我想做英文歷屆試題', 'social')).toEqual(['exams']);
    for (const t of ['社會歷屆試題怎麼準備', '社會科要怎麼練', '學測社會考什麼']) expect(findFeature(t, 'social'), t).toBeNull();
  });

  it('科目是自然時同樣：歷屆試題指到自然，寫明英文還是英文，問準備方法不攔', () => {
    expect(findFeature('哪裡有歷屆試題', 'science')).toEqual(['science']);
    expect(findFeature('我想做英文歷屆試題', 'science')).toEqual(['exams']);
    for (const t of ['物理歷屆試題怎麼準備', '這題化學題我哪裡錯了', '自然歷屆試題怎麼準備', '自然科要怎麼練', '大自然的題目']) expect(findFeature(t, 'science'), t).toBeNull();
  });

  it('科目是國文時同樣：歷屆試題指到國綜；國寫與準備方法不攔', () => {
    expect(findFeature('哪裡有歷屆試題', 'chinese')).toEqual(['chinese']);
    expect(findFeature('我想做英文歷屆試題', 'chinese')).toEqual(['exams']);
    for (const t of ['國文歷屆試題怎麼準備', '國文要怎麼練', '國寫歷屆試題在哪裡', '國寫題目在哪裡']) expect(findFeature(t, 'chinese'), t).toBeNull();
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
    '我想練英文成語',
    '國寫怎麼準備',
    '國寫歷屆試題在哪裡',
    '國文作文題目在哪裡',
    '幫我翻譯這句',
    '哪裡可以練閱讀、克漏字和混合題',
    '哪裡',
    '單字要背到哪裡',
    '學測單字要背到哪裡',
    '閱讀要看哪裡',
    '克漏字要看哪裡',
    '篇章結構要看哪裡',
    '作文要練哪裡',
    '數學哪裡難',
    '物理要練到哪裡',
    '這題物理我哪裡看錯',
    '我想學物理',
    '我想背生物',
    '物理',
    '數學單元有哪些',
    '105年物理考什麼',
  ])('讀書問題不攔：%s', (text) => expect(findFeature(text)).toBeNull());

  it.each([
    ['我想練作文', 'chinese'],
    ['我想練閱讀測驗', 'chinese'],
    ['做模擬考', 'math'],
    ['做模擬考', 'chinese'],
    ['貼上題目', 'science'],
  ] as const)('只有英文版的功能，選了別科就不攔：%s（%s）', (text, subject) => expect(findFeature(text, subject)).toBeNull());
  it('選了別科，但寫明英文、或本來就是單字：照常指路；選了國文問歷屆試題，帶到國文的頁面', () => {
    expect(findFeature('我想做歷屆試題', 'chinese')).toEqual(['chinese']);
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

describe('錯題在哪裡看', () => {
  it.each(['錯題在哪裡看', '我的錯題在哪', '錯題怎麼複習', '以前的錯題去哪裡找'])('%s：今天的複習', (q) => expect(planLocal(q)).toEqual({ kind: 'links', links: ['review_today'] }));
  it.each(['這題錯在哪裡', '為什麼我一直錯'])('不攔：%s', (q) => expect(planLocal(q)).toBeNull());
});
