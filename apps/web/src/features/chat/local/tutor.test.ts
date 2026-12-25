/** 第一層的家教：哪些句子出題、哪些給單元說明、哪些不攔。 */
import { describe, expect, it } from 'vitest';
import { CATALOG, makeCatalog, TERMS } from '../../tutor/testFixtures';
import { planLocal } from '.';
import { planTutor, planUnitPage, type TutorPlanContext } from './tutor';

const ctx = (over: Partial<TutorPlanContext> = {}): TutorPlanContext => ({ index: { catalog: CATALOG, terms: TERMS }, last: null, track: null, random: () => 0, ...over });
const EXP = { subject: 'ma', unit: 'exp_log' };
const last = { unit: { subject: 'ma', unit: 'exp_log' }, subject: 'ma', tier: 'advanced', ref: 'unit:ma.exp_log.a1#1' } as const;

describe('出一題', () => {
  it('首頁的範例：英文詞彙題', () => {
    expect(planTutor('出一題詞彙題給我做', 'english', ctx())).toMatchObject({ kind: 'item', unit: { subject: 'en', unit: 'context_meaning' }, tier: 'basic' });
    expect(planTutor('來一題', 'english', ctx())).toMatchObject({ kind: 'item', subject: 'en' });
  });
  it.each(['出一題指數與對數', '出一題數學A指數與對數', '給我一題指數律的題目', '幫我出一題對數律', '再出一題指數與對數'])('%s', (q) => {
    expect(planTutor(q, 'english', ctx())).toMatchObject({ kind: 'item', unit: EXP });
  });
  it('難度；沒有那一級就用最近的', () => {
    expect(planTutor('出一題很難的指數與對數', 'math', ctx())).toMatchObject({ kind: 'item', tier: 'top' });
    expect(planTutor('出一題簡單的三角比與三角函數', 'math', ctx())).toMatchObject({ kind: 'item', tier: 'basic' });
  });
  it('只說科目：給常考單元；數學先問 A 或 B，選過就不問', () => {
    const ask = planTutor('出一題數學', 'english', ctx());
    expect(ask).toMatchObject({ kind: 'choose', text: '數學A 還是數學B？' });
    expect(ask?.kind === 'choose' && ask.buttons.map((b) => b.say)).toEqual(['出一題數學A', '出一題數學B']);
    const ma = planTutor('出一題', 'math', ctx({ track: 'ma' }));
    expect(ma?.kind === 'choose' && ma.buttons.map((b) => b.label)).toEqual(['三角比與三角函數', '指數與對數', '多項式函數', '看全部單元']);
    // 按鈕說的話自己也要看得懂。
    for (const b of ma?.kind === 'choose' ? ma.buttons : []) if (b.say) expect(planTutor(b.say, 'math', ctx())?.kind, b.say).toBe('item');
    expect(planTutor('出一題', 'social', ctx())).toMatchObject({ kind: 'choose', text: '社會要練哪一個單元？' });
  });
  it('說了年度：給歷屆試題的連結，不假裝有題目卡', () => {
    expect(planTutor('出一題114年社會', 'english', ctx())).toMatchObject({ kind: 'choose', buttons: [{ to: '/social' }] });
  });
  it('接著上一題：再來一題、簡單一點、難一點', () => {
    expect(planTutor('再來一題', 'english', ctx({ last }))).toEqual({ kind: 'item', unit: EXP, subject: 'ma', tier: 'advanced', not: last.ref });
    expect(planTutor('簡單一點', 'english', ctx({ last }))).toMatchObject({ tier: 'basic' });
    expect(planTutor('太簡單了', 'english', ctx({ last }))).toMatchObject({ tier: 'top' });
    // 沒有上一題時，「簡單一點」可能是要 AI 換個講法。
    expect(planTutor('簡單一點', 'english', ctx())).toBeNull();
  });
  it.each(['出一題跟剛才一樣的', '出一題 affect 的題目', '為什麼會出一題這種的', '出題的重點是什麼', '這題為什麼選 B', '第三題怎麼解', '幫我出一份考卷', '考試會考什麼', '一題要花多久'])('不攔：%s', (q) => {
    expect(planTutor(q, 'english', ctx())).toBeNull();
  });
});

describe('單元說明', () => {
  it.each([
    ['指數律是什麼', '指數律'],
    ['對數律', '對數律（乘、除）'],
    ['正弦定理的公式', '正弦定理'],
    ['什麼是正弦定理', '正弦定理'],
    ['指數與對數怎麼用', null],
  ])('%s', (q, term) => {
    expect(planTutor(q, 'math', ctx())).toMatchObject({ kind: 'unit', term });
  });
  it('對不到名詞時帶著學生打的那個詞，說明才講得到它', () => {
    expect(planTutor('對數是什麼', 'math', ctx())).toMatchObject({ kind: 'unit', word: '對數' });
  });
  it.each(['指數律和對數律差在哪', '為什麼指數律底數要一樣', '對數律什麼時候學的', '是什麼', '我不懂'])('不攔：%s', (q) => {
    expect(planTutor(q, 'math', ctx())).toBeNull();
  });
});

describe('上課還沒開放、AI 也不能用', () => {
  it('講到單元就給那一頁，不出題；對不到就是沒有', () => {
    expect(planUnitPage('指數與對數', 'english', ctx())).toMatchObject({ kind: 'choose', buttons: [{ label: '數學A・指數與對數', to: '/review/ma/exp_log' }] });
    expect(planUnitPage('log', 'english', ctx())).toMatchObject({ kind: 'choose', buttons: [{ to: '/review/ma/exp_log' }] });
    expect(planUnitPage('出一題指數', 'english', ctx())).toBeNull();
    expect(planUnitPage('我不懂', 'math', ctx())).toBeNull();
    expect(planUnitPage('指數與對數', 'math', ctx({ index: null }))).toBeNull();
  });
});

describe('和原本的第一層', () => {
  it('查單字、找功能仍然先判斷；索引沒載好就不處理', () => {
    expect(planLocal('affect 是什麼意思', 'english', false, ctx())?.kind).toBe('word');
    expect(planLocal('我想做歷屆試題', 'english', false, ctx())?.kind).toBe('links');
    expect(planLocal('出一題詞彙題給我做', 'english', false, ctx({ index: null }))).toBeNull();
    expect(planLocal('出一題詞彙題給我做', 'english')).toBeNull();
  });
});

/** 單元名稱、技能、名詞照真的索引抄幾個，涵蓋每一科；全部當成已經寫好。 */
const REAL: Record<string, [name: string, skills: string[], terms: string[], items?: boolean]> = {
  'en/clauses': ['子句與關係詞', [], ['that（關係代名詞）']],
  'en/comparison_subjunctive': ['比較與假設語氣', [], []],
  'en/context_meaning': ['從上下文判斷字義', [], []],
  'en/composition': ['英文作文', [], ['affect 與 effect'], false],
  'zh/words_idioms': ['詞語、成語與應用', [], []],
  'zh/classical_core': ['文言推薦選文', [], []],
  'zh/classical_unseen': ['課外文言', [], []],
  'zh/info_text': ['知識性文本與圖表', [], ['主旨']],
  'ma/exp_log': ['指數與對數', [], ['對數律（乘、除）']],
  'ma/vector_plane': ['平面向量', [], []],
  'ma/trig': ['三角', ['三角函數的圖形與週期模型'], ['正弦定理']],
  'mb/trig_periodic': ['三角與週期模型', [], []],
  'mb/vector_ratio': ['平面向量與比例', [], []],
  'so/his02': ['日治時期的臺灣', [], []],
  'so/geo04': ['氣候、水文與自然景觀帶', [], []],
  'so/civ01': ['政府體制、民主參與與國家主權', [], []],
  'ns/phy_motion_force': ['運動與力', [], ['牛頓第一定律（慣性定律）']],
  'ns/chem_formula_stoich': ['化學式、莫耳與化學計量', [], []],
  'ns/chem_reaction': ['常見的化學反應：酸鹼、氧化還原、沉澱', [], []],
  'ns/bio_cell_energy': ['細胞的構造與能量', [], ['光合作用總反應']],
  'ns/earth_solid': ['固體地球與板塊', [], []],
  'ph/newton': ['牛頓運動定律', [], []],
  'ph/thermal_gas': ['熱學與氣體動力論', ['處理打氣的莫耳數'], []],
  'ch/redox_electro': ['氧化還原與電化學', [], []],
};
const real = (over: Partial<TutorPlanContext> = {}): TutorPlanContext => ({
  index: {
    catalog: makeCatalog(Object.entries(REAL).map(([key, [name, , , items]]) => ({ key, name, bank: items === false ? [0, 0, 0] : [5, 5, 5] }))),
    terms: { version: 'test', units: Object.fromEntries(Object.entries(REAL).map(([k, [n, s, t]]) => [k, [n, s, t]])) },
  },
  last: null,
  track: null,
  random: () => 0,
  ...over,
});

describe('學生平常的說法（登出也要能用，不能掉到 AI）', () => {
  it.each([
    ['出一題對數', 'ma/exp_log'],
    ['出一題假設語氣', 'en/comparison_subjunctive'],
    ['出一題氧化還原', 'ns/chem_reaction'],
    ['出一題成語', 'zh/words_idioms'],
    ['出一題日治時期', 'so/his02'],
    ['出一題關代', 'en/clauses'],
    ['給我一題牛頓', 'ns/phy_motion_force'],
    ['出一題數A的三角函數', 'ma/trig'],
    ['可以出一題跟板塊有關的題目嗎', 'ns/earth_solid'],
  ])('%s → 出題', (q, key) => {
    for (const chat of ['english', 'math', 'science'] as const) {
      const p = planTutor(q, chat, real());
      expect(p?.kind === 'item' && `${p.unit.subject}/${p.unit.unit}`, `${chat} ${q}`).toBe(key);
    }
  });
  it.each([
    ['對數是什麼', 'ma/exp_log'],
    ['什麼是假設語氣', 'en/comparison_subjunctive'],
    ['關係代名詞是什麼', 'en/clauses'],
    ['光合作用是什麼', 'ns/bio_cell_energy'],
    ['莫耳是什麼', 'ns/chem_formula_stoich'],
    ['什麼是氧化還原', 'ns/chem_reaction'],
    ['日治時期', 'so/his02'],
    ['日治時期的台灣', 'so/his02'],
  ])('%s → 單元說明', (q, key) => {
    const p = planTutor(q, 'english', real());
    expect(p?.kind === 'unit' && `${p.unit.subject}/${p.unit.unit}`).toBe(key);
  });
  it.each([
    ['出一題物理', 'phy_'],
    ['出一題化學', 'chem_'],
    ['出一題生物', 'bio_'],
    ['出一題地科', 'earth_'],
    ['出一題地球科學', 'earth_'],
    ['出一題歷史', 'his'],
    ['出一題地理', 'geo'],
    ['出一題公民', 'civ'],
    ['出一題社會科的歷史', 'his'],
  ])('%s → 選那一科的單元', (q, prefix) => {
    const p = planTutor(q, 'english', real());
    const units = p?.kind === 'choose' ? p.buttons.filter((b) => b.say).map((b) => planTutor(b.say!, 'english', real())) : [];
    expect(units.length).toBeGreaterThan(0);
    for (const u of units) expect(u?.kind === 'item' && u.unit.unit.startsWith(prefix)).toBe(true);
  });
  it('準備分科測驗的：物理是分科物理', () => {
    expect(planTutor('出一題物理', 'english', real({ exam: 'ast' }))).toMatchObject({ kind: 'choose', buttons: [{ label: '牛頓運動定律' }, { label: '熱學與氣體動力論' }, { to: '/review?s=ph' }] });
    expect(planTutor('出一題氧化還原', 'english', real({ exam: 'ast' }))).toMatchObject({ kind: 'item', subject: 'ch' });
  });
  it.each([
    ['出一題三角函數', ['數學A・三角', '數學B・三角與週期模型']],
    ['出一題向量', ['數學A・平面向量', '數學B・平面向量與比例']],
    ['出一題文言文', ['國綜・文言推薦選文', '國綜・課外文言']],
  ])('%s：幾個單元都像，讓學生選；按鈕說的話自己看得懂', (q, labels) => {
    const p = planTutor(q, 'english', real());
    expect(p?.kind === 'choose' && p.buttons.map((b) => b.label)).toEqual(labels);
    for (const b of p?.kind === 'choose' ? p.buttons : []) expect(planTutor(b.say!, 'english', real())?.kind, b.say).toBe('item');
  });
  it('選過數A 就不再問；難度跟著按鈕走', () => {
    expect(planTutor('出一題三角函數', 'english', real({ track: 'ma' }))).toMatchObject({ kind: 'item', subject: 'ma' });
    const p = planTutor('出一題很難的向量', 'english', real());
    expect(p?.kind === 'choose' && planTutor(p.buttons[0]!.say!, 'english', real())).toMatchObject({ kind: 'item', tier: 'top' });
  });
  it('考我數學：先問 A 或 B', () => expect(planTutor('考我數學', 'english', real())).toMatchObject({ kind: 'choose', text: '數學A 還是數學B？' }));
  it('三角函數是什麼：兩份都有，選要看哪一個', () => {
    expect(planTutor('三角函數是什麼', 'english', real())).toMatchObject({ kind: 'choose', buttons: [{ to: '/review/ma/trig' }, { to: '/review/mb/trig_periodic' }] });
  });
  it('明說要題目但站內沒有：請學生從單元表選，不交給 AI', () => {
    expect(planTutor('出一題關於黑洞的題目', 'english', real())).toMatchObject({ kind: 'choose', buttons: [{ label: '看全部單元' }] });
    expect(planTutor('出一題物理的黑洞', 'english', real())).toMatchObject({ kind: 'choose', buttons: [{ label: '運動與力' }, { to: '/review?s=ns' }] });
  });
  it('要自己寫的題型：帶去寫一寫', () => expect(planTutor('出一題作文', 'english', real())).toMatchObject({ kind: 'choose', buttons: [{ to: '/review/en/composition/practice?write=1' }] }));
  it.each(['重點是什麼', '出一題 affect 的題目', '為什麼會有氧化還原', '指數律和對數律差在哪', '條件機率和獨立事件差在哪裡', '好難', '謝謝'])('問法不確定的不攔：%s', (q) => {
    expect(planTutor(q, 'english', real())).toBeNull();
  });
});
