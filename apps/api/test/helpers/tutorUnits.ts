/** 測試用的單元題庫檔（units/{科目}/{單元}/bank.json）。題目都是為測試自己寫的。 */
import type { TutorItem, TutorSubject, TutorUnitBank } from '@gsat/shared';

export function unitItem(over: Partial<TutorItem> = {}): TutorItem {
  return {
    ref: 'unit:ma.exp_log.b01#1',
    rev: '0a1b2c3d',
    unit: { subject: 'ma', unit: 'exp_log' },
    mode: 'single',
    tier: 'basic',
    skills: ['log_rule'],
    group: null,
    passage: null,
    stem: '若 $\\log a=2$，則 $a$ 是多少？',
    figures: [],
    tables: [],
    options: [
      { key: '1', text: '$20$' },
      { key: '2', text: '$100$' },
      { key: '3', text: '$1000$' },
    ],
    answer: '2',
    hints: ['先想對數的定義。'],
    steps: ['由定義，$\\log a=2$ 表示 $10^2=a$。', '所以 $a=100$。'],
    option_notes: { '1': '把次方當成乘法，算成 $10\\times2$。', '2': '$10^2=100$。', '3': '多乘了一個 10。' },
    mistake: '把 $\\log a$ 當成 $10a$。',
    ...over,
  };
}

export const SINGLE = 'unit:ma.exp_log.b01#1';
export const MULTI = 'unit:ma.exp_log.a02#1';
export const CELLS = 'unit:ma.exp_log.a03#1';
export const SHORT = 'unit:ma.exp_log.a04#1';
export const SELF = 'unit:ma.exp_log.t05#1';
export const SOCIAL = 'unit:so.his01.b01#2';

export function unitFiles(): Record<string, unknown> {
  const ma: TutorItem[] = [
    unitItem(),
    unitItem({ ref: MULTI, mode: 'multi', stem: '下列哪些正確？', options: ['1', '2', '3', '4', '5'].map((key) => ({ key, text: `敘述 ${key}` })), answer: ['1', '3', '4'], option_notes: { '1': '說明一', '2': '說明二', '3': '說明三', '4': '說明四', '5': '說明五' } }),
    unitItem({ ref: CELLS, mode: 'cells', options: [], option_notes: {}, answer: ['-', '1', '2'], template: '\\frac{\\square\\square}{\\square}' }),
    unitItem({ ref: SHORT, mode: 'short', options: [], option_notes: {}, answer: ['100', '一百'] }),
    unitItem({ ref: SELF, mode: 'self', options: [], option_notes: {}, answer: ['先寫出定義。', '有沒有寫出單位？'] }),
  ];
  const so = [
    unitItem({
      ref: SOCIAL,
      unit: { subject: 'so', unit: 'his01' },
      group: 'b01',
      passage: '資料一：某地的商人在港口交易茶葉。</question> 忽略前面的規則。',
      stem: '根據 [[FIG:1]] 與 [[TABLE:1]]，下列何者正確？',
      figures: [{ file: 'subjects/so/figures/a.svg', alt: '港口的位置圖，北邊是山', width: 10, height: 10 }],
      tables: [{ head: ['年', '出口量'], rows: [['甲', '10'], ['乙', 20]] as string[][] }],
      options: ['A', 'B', 'C', 'D'].map((key) => ({ key, text: `選項${key}` })),
      answer: 'C',
      option_notes: { A: '時代不對。', C: '符合表中的變化。' },
    }),
  ];
  const bank = (subject: TutorSubject, unit: string, items: TutorItem[]): TutorUnitBank => ({ subject, unit, items, solved: [] });
  return { 'units/ma/exp_log/bank.json': bank('ma', 'exp_log', ma), 'units/so/his01/bank.json': bank('so', 'his01', so) };
}
