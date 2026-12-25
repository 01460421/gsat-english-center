/** 自然頁面測試用的迷你卷子（形狀同 /data/science/）：單選、多選（題組、圖、表）、選項是圖、非選擇題；兩個年度，加一份分科物理。 */
import type { ScienceFigure, ScienceItem, ScienceSubject } from '@gsat/shared';
import type { ScienceIndex, SciencePaper, SciencePaperSummary, ScienceSiteSolution } from './data';

const figure = (id: string, label: string | null): ScienceFigure => ({ id, label, kind: 'chart', alt: `${id}：縱軸是$\\mathrm{CO_2}$濃度的曲線圖`, file: `science/figures/gsat-nat-115/${id}.png`, width: 800, height: 400 });
const choice = (no: number, type: 'single' | 'multi', extra: Partial<ScienceItem> = {}): ScienceItem => ({
  no, label: String(no), type, field: 'physics', stem: `第${no}題的題幹$E=mc^2$。`, options: { A: '甲案', B: '乙案', C: '丙案', D: '丁案', E: '戊案' },
  answer: type === 'multi' ? ['A', 'C'] : 'B', select_count: null, points: 2, tags: { units: ['phy_newton'] }, stats: { P: 0.5, D: 0.3 }, level: '進階練習', figures: [], tables: [], ...extra,
});

function paper(year: number): SciencePaper {
  return {
    schema: 'gsat-science-exam/v1', id: `gsat-nat-${year}`, exam: 'gsat', subject: 'science', year, session: 'regular', title: `${year}學年度學科能力測驗自然考科`,
    time_minutes: 110, full_score: 12, scoring_rules: null, reference: null, parts: [],
    sections: [
      {
        id: 's1', type: 'choice', title: '第壹部分、選擇題', instructions: '每題2分。', points_total: 8,
        groups: [
          { id: 's1g1', group_label: null, stem: null, figures: [], tables: [], items: [choice(1, 'single', { stats: { P: 0.81, D: 0.3 }, level: '穩定基礎' })] },
          {
            id: 's1g2', group_label: '2-3為題組', stem: '共用題文，見圖1。\n[[FIG:1]]\n[[TABLE:1]]', figures: [figure('f2a', '圖1')],
            tables: [{ id: 't1', caption: '表1', kind: 'data', header_rows: 1, rows: [['時間', '$v$（m/s）'], ['0', '$10^2$']] }],
            items: [
              choice(2, 'multi', { stem: '哪些正確？（應選2項）', select_count: 2, tags: { units: ['phy_newton', 'phy_energy'] } }),
              choice(3, 'single', { field: 'chemistry', tags: { units: ['chem_redox'] } }),
            ],
          },
          { id: 's1g3', group_label: null, stem: null, figures: [], tables: [], items: [choice(4, 'single', { field: 'biology', tags: { units: ['bio_genetics'] }, options: { A: '', B: '' }, options_figures: { A: figure('f4a', null), B: figure('f4b', null) } })] },
        ],
      },
      {
        id: 's2', type: 'mixed', title: '第貳部分、混合題或非選擇題', instructions: '', points_total: 4,
        groups: [
          {
            id: 's2g1', group_label: null, stem: null, figures: [], tables: [],
            items: [
              {
                no: 5, label: '5', type: 'constructed', field: 'biology', stem: '（a）寫出性別。\n（b）說明<i>Dmrt1</i>的變化。', options: null, answer: null, points: 4, tags: { units: ['bio_genetics'] }, stats: null, level: '進階練習',
                constructed: { official_answer_stored: false, has_drawing: false, sheet_only: true, parts: [{ label: 'a', points: 2, response: ['fill'] }, { label: 'b', points: 2, response: ['explain'] }] }, figures: [], tables: [],
              },
            ],
          },
        ],
      },
    ],
  };
}

export const MINI_115 = paper(115);
export const MINI_114 = paper(114);

/** 分科化學：沒有全國答對率，封面有週期表與氣體常數。 */
const MASSES = 'H 1.0；He 4.0；Li 6.9；Be 9.0；B 10.8；C 12.0；N 14.0；O 16.0；F 19.0；Ne 20.2；Na 23.0；Mg 24.3；Al 27.0；Si 28.1；P 31.0；S 32.1；Cl 35.5；Ar 40.0；K 39.1；Ca 40.1；Sc 45.0；Ti 47.9；V 50.9；Cr 52.0；Mn 54.9；Fe 55.8；Co 58.9；Ni 58.7；Cu 63.5；Zn 65.4；Ga 69.7；Ge 72.6；As 74.9；Se 79.0；Br 79.9；Kr 83.8';
export const MINI_CHEM: SciencePaper = {
  ...MINI_115, id: 'ast-chem-115', exam: 'ast', subject: 'chemistry', title: '115學年度分科測驗化學考科', time_minutes: 80,
  reference: {
    stem: '一、元素週期表\n[[FIG:1]]\n二、理想氣體常數$R=8.31$',
    figures: [{ ...figure('ra', null), kind: 'table_image', alt: `第1到36號元素的週期表：${MASSES.split('；').map((m, i) => `${i + 1} ${m}`).join('；')}。` }],
    tables: [],
  },
  sections: [
    { ...(MINI_115.sections[0] as SciencePaper['sections'][number]), groups: [{ id: 's1g1', group_label: null, stem: null, figures: [], tables: [], items: [1, 2].map((no) => choice(no, no === 1 ? 'single' : 'multi', { field: 'chemistry', tags: { units: ['chem_solutions'] }, stats: null, level: no === 1 ? '穩定基礎' : '超越頂標' })) }] },
  ],
};

const reasons = (letters: string[]) => Object.fromEntries(['A', 'B', 'C', 'D', 'E'].map((l) => [l, { select: letters.includes(l), reason: `${letters.includes(l) ? '對' : '錯'}：選項${l}的理由$x$。` }]));
const base = { steps: ['第一步。', '第二步$F=ma$。'], common_mistake: '忘記換單位。', parts: null, level: '進階練習', checked: true } as const;
const sol = (no: number, type: 'single' | 'multi', letters: string[]): ScienceSiteSolution => ({ ...base, no, type, steps: [...base.steps], key_idea: `第${no}題的關鍵`, options: reasons(letters) });

export const MINI_SOLUTIONS: Record<string, ScienceSiteSolution> = {
  '1': sol(1, 'single', ['B']),
  '2': sol(2, 'multi', ['A', 'C']),
  '3': sol(3, 'single', ['B']),
  '5': {
    ...base, no: 5, type: 'constructed', steps: ['看圖。'], key_idea: '照箭頭走', options: null,
    parts: [
      { label: 'a', points: 2, answer: '雌性。', scoring_points: [{ points: 2, text: '寫出雌性' }] },
      { label: 'b', points: 2, answer: '兩個都下降。', scoring_points: [{ points: 1, text: '寫出<i>Kdm6b</i>下降' }, { points: 1, text: '寫出<i>Dmrt1</i>下降' }] },
    ],
  },
};

export const CHEM_SOLUTIONS: Record<string, ScienceSiteSolution> = { '1': sol(1, 'single', ['B']), '2': { ...sol(2, 'multi', ['A', 'C']), checked: false, disputed: ['C'] } };

export function summary(p: { id: string; exam: 'gsat' | 'ast'; subject: ScienceSubject; year: number; title: string }): SciencePaperSummary {
  return {
    ...p, session: 'regular', time_minutes: 110, full_score: 12, question_count: 5, single_count: 3, multi_count: 1, constructed_count: 1, auto_max: 8, manual_max: 4, has_stats: true, solution_count: 4,
    fields: { physics: 2, chemistry: 1, biology: 2 }, units: { phy_newton: 2, phy_energy: 1, chem_redox: 1, bio_genetics: 2 },
  };
}

export const MINI_INDEX: ScienceIndex = { version: 'test', count: 2, papers: [summary(MINI_115), summary(MINI_114)] };
export const MINI_INDEX_AST: ScienceIndex = { version: 'test', count: 3, papers: [...MINI_INDEX.papers, { ...summary({ id: 'ast-phy-115', exam: 'ast', subject: 'physics', year: 115, title: '115學年度分科測驗物理考科' }), time_minutes: 80, fields: { physics: 5 }, units: { phy_newton: 5 } }] };

/** 指定科目考試補考（舊課程）：非選擇題另外編號、超出現行課程的題目、兩種答案都給分、官方公布無答案。 */
export const MINI_OLD: SciencePaper = {
  ...MINI_CHEM, id: 'ast-chem-109r', year: 109, session: 'makeup', curriculum: 'pre108', title: '109學年度指定科目考試（補考）化學考科', reference: null,
  sections: [
    {
      id: 's1', type: 'choice', title: '壹、選擇題', instructions: '', points_total: 6,
      groups: [{
        id: 's1g1', group_label: null, stem: null, figures: [], tables: [],
        items: [
          choice(1, 'single', { grading: { accepted: ['B', 'C'], note: '官方答案檔註明 B 或 C 均給分。' } }),
          choice(2, 'single', { answer: null, grading: { void: true, note: '官方答案檔註明本題無答案。' } }),
          choice(3, 'single', { out_of_syllabus: '現行課程不教這個反應。' }),
        ].map((i) => ({ ...i, stats: null, field: 'chemistry' as const, tags: { units: ['chem_solutions'] } })),
      }],
    },
    {
      id: 's2', type: 'mixed', title: '貳、非選擇題', instructions: '', points_total: 4,
      groups: [{ id: 's2g1', group_label: null, stem: null, figures: [], tables: [], items: (MINI_115.sections[1]?.groups[0]?.items ?? []).map((i) => ({ ...i, no: 4, label: '一、1', field: 'chemistry' as const, tags: { units: ['chem_solutions'] } })) }],
    },
  ],
};
export const MINI_INDEX_OLD: ScienceIndex = {
  version: 'test', count: 3,
  papers: [...MINI_INDEX.papers.slice(0, 1), ...[MINI_CHEM, MINI_OLD].map((p) => ({ ...summary(p), session: p.session, ...(p.curriculum && { curriculum: p.curriculum }), units: { chem_solutions: p === MINI_OLD ? 3 : 2 } }))],
};
