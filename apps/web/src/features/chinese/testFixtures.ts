/** 測試用的小卷子：內容是自己寫的，不是試題。 */
import type { ChineseItem, ChinesePassage } from '@gsat/shared';
import type { ChineseIndex, ChinesePaper, ChineseSearchRow, ChineseSiteSolution, ChineseSolutions } from './data';

export function passage(id: string, over: Partial<ChinesePassage> = {}): ChinesePassage {
  return {
    id,
    label: null,
    title: null,
    kind: 'prose',
    before: 2,
    boxed: false,
    paragraphs: [
      { n: 1, kind: 'p', text: '河邊的老榕樹下，每天清晨都有人在那裡賣豆花，木桶冒著白煙。' },
      { n: 2, kind: 'p', text: '後來河岸整建，<u>攤子搬走了</u>，只剩下樹根旁一圈磨得發亮的石板。' },
    ],
    notes: [],
    source: { printed: '改寫自林某〈河邊〉' },
    public_domain: null,
    rights: [],
    figures: [],
    tables: [],
    credit: { authors: [{ name: '林某', role: '作者' }], work: '〈河邊〉', filled_in: false, note: null },
    ...over,
  };
}

export function item(no: number, over: Partial<ChineseItem> = {}): ChineseItem {
  return {
    no,
    label: String(no),
    type: 'single',
    stem: `第${no}題的題幹`,
    passages: [],
    notes: [],
    options: { A: '甲項', B: '乙項', C: '丙項', D: '丁項' },
    answer: 'B',
    points: 2,
    tags: { units: ['glyph_sound'] },
    stats: { P: 0.8, D: 0.3 },
    refs: [],
    figures: [],
    tables: [],
    level: '穩定基礎',
    ...over,
  };
}

const written = item(4, {
  type: 'constructed',
  stem: '乙文的「一葉」說的是什麼？',
  options: null,
  answer: null,
  points: 4,
  stats: null,
  level: '進階練習',
  tags: { units: ['mixed_short'] },
  constructed: { official_answer_stored: false, sheet_only: false, parts: [{ label: '1', points: 4, limit_text: '作答字數：10字以內', limit: 10, no_copy: true, slots: [{ label: null, kind: 'text', limit: null, points: null, options: null, pick: null }] }] },
});

export const MINI_115: ChinesePaper = {
  schema: 'gsat-chinese-exam/v1',
  id: 'gsat-chinese-115',
  exam: 'gsat',
  subject: 'chinese',
  year: 115,
  session: 'regular',
  title: '測試國綜卷',
  time_minutes: 90,
  full_score: 14,
  scoring_rules: null,
  parts: [],
  rights: [],
  sections: [
    {
      id: 's1',
      type: 'single',
      title: '一、單選題',
      instructions: '單選題說明',
      points_total: 14,
      groups: [
        { id: 's1g1', heading: null, group_label: null, intro: null, passages: [], items: [item(1, { options: { A: '[[CHAR:⿰女冒]]字', B: '<box>乙</box>項', C: '丙項', D: '丁項' } })] },
        {
          id: 's1g2',
          heading: null,
          group_label: '2-4為題組',
          intro: null,
          passages: [
            passage('p2a', { label: '甲' }),
            passage('p2b', {
              label: '乙',
              kind: 'poem',
              title: '秋',
              paragraphs: [{ n: null, kind: 'verse', text: '一葉知秋至\n江聲入夜長' }],
              notes: [{ term: '江聲', text: '江水的聲音。' }],
              source: { printed: null },
              credit: { authors: [{ name: '王某', role: '作者' }], work: '〈秋〉', filled_in: true, note: null },
            }),
          ],
          items: [
            item(2, { stem: '甲文第二段說的是：', tags: { units: ['prose_fiction'] }, refs: [{ text: '第二段', passage: 'p2a', paragraph: 2, line: null }] }),
            item(3, { type: 'multi', points: 4, stem: '關於甲、乙二文：', options: { A: '一', B: '二', C: '三', D: '四', E: '五' }, answer: ['A', 'C'], stats: { P: 0.5, D: 0.3 }, level: '超越頂標', tags: { units: ['poetry_classical', 'prose_fiction'] } }),
            written,
          ],
        },
        {
          id: 's1g3',
          heading: null,
          group_label: null,
          intro: null,
          passages: [],
          items: [
            item(5, {
              stem: '<box>　</box>內與<w>　　</w>處，依據下表，正確的是：\n[[TABLE:1]]',
              tables: [{ id: 't5', caption: '表一', kind: 'data', header_rows: 1, rows: [['時辰', '事'], ['清晨', '賣豆花']] }],
              options_header: ['人', '物'],
              options: { A: '我｜石', B: '你｜樹', C: '他｜河', D: '誰｜<box>　</box>的葉' },
              passages: [passage('q5a', { removed: true, paragraphs: [], notes: [] })],
            }),
          ],
        },
      ],
    },
  ],
};

export const MINI_114: ChinesePaper = {
  ...MINI_115,
  id: 'gsat-chinese-114',
  year: 114,
  title: '測試國綜卷二',
  sections: [{ ...MINI_115.sections[0]!, groups: [{ ...MINI_115.sections[0]!.groups[1]!, items: MINI_115.sections[0]!.groups[1]!.items.slice(0, 2) }] }],
};

const summary = (paper: ChinesePaper, units: Record<string, number>) => {
  const all = paper.sections.flatMap((s) => s.groups.flatMap((g) => g.items));
  const count = (t: string) => all.filter((i) => i.type === t).length;
  return {
    id: paper.id,
    year: paper.year,
    title: paper.title,
    time_minutes: 90,
    full_score: 14,
    question_count: all.length,
    single_count: count('single'),
    multi_count: count('multi'),
    constructed_count: count('constructed'),
    auto_max: all.filter((i) => i.type !== 'constructed').reduce((n, i) => n + i.points, 0),
    manual_max: 4,
    solution_count: all.length,
    removed_passages: paper.year === 115 ? 1 : 0,
    units,
  };
};

export const MINI_INDEX: ChineseIndex = {
  version: 'test',
  count: 2,
  papers: [summary(MINI_115, { glyph_sound: 2, prose_fiction: 2, poetry_classical: 1, mixed_short: 1 }), summary(MINI_114, { prose_fiction: 2, poetry_classical: 1 })],
};

const sol = (no: number, over: Partial<ChineseSiteSolution> = {}): ChineseSiteSolution => ({
  no,
  type: 'single',
  key_idea: `第${no}題的關鍵`,
  evidence: [],
  options: Object.fromEntries(['A', 'B', 'C', 'D'].map((l) => [l, { select: l === 'B', reason: `選項${l}的理由` }])),
  parts: null,
  common_mistake: null,
  level: '穩定基礎',
  checked: true,
  review_note: null,
  ...over,
});

export const MINI_SOLUTIONS: ChineseSolutions = {
  items: {
    '1': sol(1),
    '2': sol(2, { evidence: [{ passage: 'p2a', paragraph: 2, quote: '攤子搬走了', point: '說明變化。' }] }),
    '3': sol(3, { type: 'multi', evidence: [{ passage: 'p2b', paragraph: 1, quote: '一葉知秋至', point: '說明秋天。' }], options: Object.fromEntries(['A', 'B', 'C', 'D', 'E'].map((l) => [l, { select: 'AC'.includes(l), reason: `選項${l}的理由` }])) }),
    '4': sol(4, {
      type: 'constructed',
      options: null,
      parts: [
        {
          label: '1',
          points: 4,
          answers: [{ label: null, text: '秋天到了' }],
          scoring_points: [
            { text: '寫出秋天', points: 3 },
            { text: '寫出到來', points: 1 },
          ],
        } as never,
      ],
    }),
    '5': sol(5, { checked: false, review_note: '兩次獨立解題都漏選這一項。' }),
  },
  passages: { p2b: { translation: ['一片落葉讓人知道秋天到了。'], glossary: [{ term: '知', meaning: '知道' }] } },
};

export const MINI_SEARCH: ChineseSearchRow[] = [
  { kind: 'item', paper: MINI_115.id, year: 115, nos: [2], name: '', text: '甲文第二段說的是臺灣的河邊' },
  { kind: 'passage', paper: MINI_115.id, year: 115, nos: [2, 3, 4], name: '林某〈河邊〉', text: '老榕樹下有人賣豆花' },
  { kind: 'passage', paper: MINI_115.id, year: 115, nos: [2, 3, 4], name: '王某〈秋〉', hidden: true, text: '一葉知秋至江聲入夜長' },
];
