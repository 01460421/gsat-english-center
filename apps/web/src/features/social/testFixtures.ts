/** 社會頁面測試用的迷你卷子（形狀同 /data/social/{id}.json）：單題、題組（圖、合併表格）、選項是圖、非選擇題。 */
import type { SocialFigure, SocialItem } from '@gsat/shared';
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
    { id: 'gsat-social-115', subject: 'social', year: 115, session: 'regular', title: MINI_SOCIAL.title, time_minutes: 110, full_score: 12, question_count: 5, single_count: 4, constructed_count: 1, auto_max: 8, manual_max: 4, has_stats: true, solution_count: 0, subjects: { history: 2, geography: 2, civics: 1 }, sections: [] },
  ],
};
