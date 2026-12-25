/** 社會頁面測試用的迷你卷子（形狀同 /data/social/{id}.json）：單題、題組（圖、合併表格）、選項是圖、非選擇題。 */
import type { SocialFigure, SocialItem, SocialSolution, SocialSolutions, SocialUnitItems, SocialUnits } from '@gsat/shared';
import type { SocialIndex, SocialPaper } from './data';

const figure = (id: string, label: string | null): SocialFigure => ({ id, label, kind: 'map', alt: `${id} 的完整文字描述`, file: `social/figures/gsat-social-115/${id}.png`, width: 800, height: 400 });
const OPTIONS = { A: '甲案', B: '乙案', C: '丙案', D: '丁案' };
const single = (no: number, subject: SocialItem['subject'], P: number | null, extra: Partial<SocialItem> = {}): SocialItem => ({
  no, label: String(no), type: 'single', subject, stem: `第${no}題的題幹`, options: OPTIONS, answer: 'B', points: 2, stats: P === null ? null : { P, D: 0.3 }, figures: [], tables: [], ...extra,
});

export const MINI_SOCIAL: SocialPaper = {
  schema: 'gsat-social-exam/v1', id: 'gsat-social-115', exam: 'gsat', subject: 'social', year: 115, session: 'regular',
  title: '115學年度學科能力測驗社會考科', time_minutes: 110, full_score: 12, scoring_rules: null,
  parts: [],
  sections: [
    {
      id: 's1', type: 'single', title: '第壹部分、選擇題', instructions: '每題2分。', points_total: 8,
      groups: [
        { id: 's1g1', group_label: null, stem: null, figures: [], tables: [], items: [single(1, 'history', 0.81)] },
        {
          id: 's1g2', group_label: '2-3為題組', stem: '共用題文，見圖1。\n[[FIG:1]]\n[[TABLE:1]]', figures: [figure('f2a', '圖1')],
          tables: [{ id: 't1', caption: '表1', kind: 'data', header_rows: 2, rows: [['區域', '人口', ''], ['', '男', '女'], ['北', '10', '20']], merges: [[0, 0, 2, 1], [0, 1, 1, 2]] }],
          items: [single(2, 'geography', 0.35), single(3, 'civics', 0.55)],
        },
        {
          id: 's1g3', group_label: null, stem: null, figures: [], tables: [],
          items: [single(4, 'geography', 0.7, { options: { A: '', B: '', C: '', D: '' }, options_figures: { A: figure('f4a', null), B: figure('f4b', null), C: figure('f4c', null), D: figure('f4d', null) } })],
        },
      ],
    },
    {
      id: 's2', type: 'mixed', title: '第貳部分、混合題或非選擇題', instructions: null, points_total: 4,
      groups: [
        {
          id: 's2g1', group_label: '5為題組', stem: '另一段題文。\n第二段。', figures: [], tables: [],
          items: [
            {
              no: 5, label: '5', type: 'constructed', subject: 'history', stem: '請說明<u>理由</u>。（4分）\n[[TABLE:1]]', options: null, answer: null, points: 4, stats: null,
              constructed: { official_answer_stored: false, has_drawing: true, sheet_only: false }, figures: [],
              tables: [{ id: 't5', caption: null, kind: 'answer_form', header_rows: 1, rows: [['勾選', '理由'], ['□甲\n□乙', '']] }],
            },
          ],
        },
      ],
    },
  ],
};

export const MINI_SOCIAL_INDEX: SocialIndex = {
  version: 'test', count: 1,
  papers: [
    { id: 'gsat-social-115', subject: 'social', year: 115, session: 'regular', title: MINI_SOCIAL.title, time_minutes: 110, full_score: 12, question_count: 5, single_count: 4, constructed_count: 1, auto_max: 8, manual_max: 4, has_stats: true, solution_count: 4, subjects: { history: 2, geography: 2, civics: 1 }, sections: [] },
  ],
};

/** 另一年的卷子：第 2 題和 115 的第 2 題同一個主題，題號也一樣。 */
export const MINI_SOCIAL_114: SocialPaper = {
  ...structuredClone(MINI_SOCIAL), id: 'gsat-social-114', year: 114, title: '114學年度學科能力測驗社會考科',
  sections: structuredClone(MINI_SOCIAL.sections.slice(0, 1)),
};

const solution = (no: number, over: Partial<SocialSolution> = {}): SocialSolution => ({
  no, type: 'single', subject: 'geography', units: ['geo.Ac'], tested: `第${no}題考什麼`, reading: [{ ref: 'group.f2a', how: '先看圖例。' }, { ref: 'group.t1', how: '比人口。' }],
  reasoning: ['第一步。', '第二步。'], wrong_options: [{ option: 'A', why: 'A 錯在這裡。' }, { option: 'C', why: 'C 錯在這裡。' }, { option: 'D', why: 'D 錯在這裡。' }],
  answer_display: 'B', model_answer: null, self_check: [], takeaway: '帶走的重點。', common_mistake: '常見的錯。', time_sensitive: [], ...over,
});

/** 第 4 題沒有詳解（還在確認）。 */
export const MINI_SOLUTIONS: SocialSolutions = {
  version: 'test', id: 'gsat-social-115', count: 4,
  items: {
    1: solution(1, { subject: 'history', units: ['his.Da'], reading: [{ ref: 'text', how: '看題幹。' }] }),
    2: solution(2),
    3: solution(3, {
      subject: 'civics', units: ['civ.Bh'],
      time_sensitive: [
        { claim: '法條一的規定', as_of: '2020-01-01', review_by: '2020-06-01', source: '甲來源' },
        { claim: '法條二的規定。', as_of: '2026-12-01', review_by: '2999-01-01', source: '乙來源' },
      ],
    }),
    5: solution(5, {
      type: 'constructed', subject: 'history', units: ['his.Da'], reading: [{ ref: 'item.t5', how: '兩欄都要填。' }], wrong_options: [{ option: '乙', why: '乙不符合。' }], answer_display: '甲；理由',
      model_answer: { parts: [{ label: '勾選', kind: 'choice', lead_in: null, text: '甲', limit: null, points: 1 }, { label: '理由', kind: 'text', lead_in: '因為', text: '示範的理由', limit: 20, points: 3 }] },
      self_check: ['有沒有勾甲？', '有沒有寫理由？'],
    }),
  },
};

export const MINI_SOLUTIONS_114: SocialSolutions = { version: 'test', id: 'gsat-social-114', count: 1, items: { 2: solution(2, { takeaway: '114 的重點。' }) } };

export const MINI_UNITS: SocialUnits = {
  version: 'test', count: 4,
  units: [
    { id: 'his.Da', subject: 'history', stage: 'senior', theme: '現代國家的形塑', name: '歷史主題' },
    { id: 'geo.Ac', subject: 'geography', stage: 'senior', theme: '地理技能', name: '地圖' },
    { id: 'geo.Bb-4', subject: 'geography', stage: 'junior', theme: '區域特色', name: '沒考過的主題' },
    { id: 'civ.Bh', subject: 'civics', stage: 'senior', theme: '社會生活', name: '公民主題' },
  ],
};

const unitItem = (year: number, label: string, units: string[]) => ({ paper: `gsat-social-${year}`, year, label, units });
export const MINI_UNIT_ITEMS: SocialUnitItems = {
  version: 'test', count: 6,
  items: [unitItem(115, '1', ['his.Da']), unitItem(115, '2', ['geo.Ac']), unitItem(115, '3', ['civ.Bh', 'geo.Ac']), unitItem(115, '4', ['geo.Ac']), unitItem(115, '5', ['his.Da']), unitItem(114, '2', ['geo.Ac'])],
};
