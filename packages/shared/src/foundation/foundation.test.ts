import { describe, expect, it } from 'vitest';
import { checkClaim, claimTex, exprTex, linear, type Claim } from './expr';
import { generate, makeGenerated, sameChoice, type GeneratorSpec } from './generator';
import { LINEAR_EQ } from './gen/math/linear-eq';
import { MOTION } from './gen/phy/motion';
import { gradeFoundation, normalizeText } from './grade';
import { fixedRef, isSkillId, parseItemRef, type SkillId } from './ids';
import { CORE_PHASES, FOUNDATION_LIMITS, mergeProgress, PROGRESS_EVENTS, TRANSITIONS, type Evidence, type ProgressCore, type ProgressRow } from './progress';
import { parseNumber, q, qDecimal, qEq, qRound, qText } from './rational';
import { MISTAKE_KINDS, type FixedItem, type ItemBody } from './types';
import { checkGenerator, checkItem, checkSteps, checkVariety, seedAt, unknownSkills } from './validate';

const SKILL = 'f.math.linear-eq' as SkillId;
const okMath = (): null => null;

describe('代號', () => {
  it('能力代號：學科要在清單裡、長度有上限', () => {
    expect(isSkillId('f.math.linear-eq')).toBe(true);
    for (const bad of ['math.linear-eq', 'f.ma.linear-eq', 'f.math.Linear', 'f.math.x', `f.math.${'a'.repeat(30)}`, 'ma/poly_func']) expect(isSkillId(bad)).toBe(false);
  });
  it('題目代號來回轉換；和考題代號分得開', () => {
    const { item } = generate(LINEAR_EQ[0]!, 2, 0xdeadbeef);
    expect(item.ref).toBe('gen:f.math.linear-eq/both-sides@1:2:deadbeef');
    expect(parseItemRef(item.ref)).toMatchObject({ kind: 'gen', family: 'both-sides', version: 1, table_rev: null, level: 2, seed: 0xdeadbeef });
    expect(parseItemRef('gen:f.en.passive/fill-form@2.13:1:00000001')).toMatchObject({ version: 2, table_rev: 13 });
    expect(parseItemRef(fixedRef(SKILL, 1, 12))).toMatchObject({ kind: 'fx', no: 12 });
    for (const bad of ['exam:gsat-english-115#3', 'bank:x#1', 'gen:f.math.linear-eq/both-sides@1:4:deadbeef', 'fx:f.math.linear-eq@0#1', null, 3]) expect(parseItemRef(bad)).toBeNull();
  });
});

describe('有理數與輸入', () => {
  it.each([['3/4', '3/4'], ['-0.75', '-3/4'], ['－３', '-3'], ['1.50', '3/2'], ['−2', '-2']])('讀得懂 %s', (input, want) => {
    expect(qText(parseNumber(input)!.value)).toBe(want);
  });
  it.each(['', 'x', '1/0', '1..2', '3 個', '1e999999'])('看不懂 %s 就不猜', (input) => expect(parseNumber(input)).toBeNull());
  it('分數沒約分認得出來；循環小數不假裝除得盡', () => {
    expect(parseNumber('2/4')).toMatchObject({ reduced: false });
    expect(qDecimal(q(1, 3))).toBeNull();
    expect(qRound(q(2, 3), 2)).toBe('0.67');
    expect(qRound(q(-5, 2), 0)).toBe('-3');
  });
});

describe('算式與可以驗算的步驟', () => {
  it('畫面的公式和驗算的式子是同一個來源', () => {
    expect(exprTex('x/2-3')).toBe('\\dfrac{x}{2}-3');
    expect(linear(q(-1), q(4))).toBe('-x+4');
    expect(claimTex({ l: '90/15', op: '=', r: '6', unit: '\\mathrm{m/s}' })).toBe('\\dfrac{90}{15}=6\\ \\mathrm{m/s}');
  });
  it('對的式子過、錯的式子抓得到', () => {
    expect(checkClaim({ l: '2*(3+4)', op: '=', r: '14' })).toBeNull();
    expect(checkClaim({ l: '2*(3+4)', op: '=', r: '10' })).not.toBeNull();
    expect(checkClaim({ l: '(x+1)^2', op: '=', r: 'x^2+2*x+1', identity: true })).toBeNull();
    expect(checkClaim({ l: '(x+1)^2', op: '=', r: 'x^2+1', identity: true })).not.toBeNull();
  });
  it('兩個方程式不等價時抓得到（兩邊做了不同的事）', () => {
    const from = { l: '3*x-5', op: '=' as const, r: '2*x+7' };
    expect(checkClaim({ l: 'x', op: '=', r: '12', at: { x: '12' }, iff: from })).toBeNull();
    expect(checkClaim({ l: 'x', op: '=', r: '2', at: { x: '2' }, iff: from })).not.toBeNull();
  });
});

describe('批改', () => {
  const number: ItemBody = {
    kind: 'number', level: 1, family: 'demo', stem: '算算看：$1+1$', hints: ['一', '二', '三'], steps: [], seconds: 20, answer: '1/2',
    traps: [{ value: '2', note: '倒過來了。', mistake: 'concept' }],
  };
  it('等值的寫法都對；沒約分會提醒；對到已知錯法才說原因', () => {
    expect(gradeFoundation(number, { kind: 'number', value: '0.5' })).toEqual({ ok: true });
    expect(gradeFoundation(number, { kind: 'number', value: '2/4' })).toEqual({ ok: true, note: 'reduce' });
    expect(gradeFoundation({ ...number, reduced: true }, { kind: 'number', value: '2/4' })).toEqual({ ok: false, reason: 'reduce' });
    expect(gradeFoundation(number, { kind: 'number', value: '4/2' })).toMatchObject({ ok: false, trap: { note: '倒過來了。' } });
    expect(gradeFoundation(number, { kind: 'number', value: '7' })).toEqual({ ok: false, reason: 'wrong' });
    expect(gradeFoundation(number, { kind: 'number', value: '一半' })).toEqual({ ok: false, reason: 'unreadable' });
  });
  it('單位錯和數字錯分開說', () => {
    const item: ItemBody = { ...number, unit: { answer: 'm/s', choices: ['m/s', 'km/h'] } };
    expect(gradeFoundation(item, { kind: 'number', value: '0.5', unit: 'km/h' })).toEqual({ ok: false, reason: 'unit' });
  });
  it('文字：大小寫、全形、多餘空白、句尾的點不影響', () => {
    expect(normalizeText('  Were　ＷRITTEN. ')).toBe('were written');
  });
});

describe('產生器', () => {
  it('同一個代號永遠同一題；版本對不上回 null，不出錯題', () => {
    const { item } = generate(LINEAR_EQ[0]!, 3, 77);
    expect(makeGenerated(item.ref, LINEAR_EQ, {})).toEqual(item);
    expect(makeGenerated(item.ref.replace('@1', '@2'), LINEAR_EQ, {})).toBeNull();
    expect(makeGenerated(item.ref.replace('both-sides', 'nope'), LINEAR_EQ, {})).toBeNull();
  });
  it('看起來不同、其實相等的選項算相同', () => {
    expect(sameChoice('$\\dfrac{1}{2}$', '0.5')).toBe(true);
    expect(sameChoice('Is  built', 'is built')).toBe(true);
    expect(sameChoice('$2$', '$-2$')).toBe(false);
  });

  // 變異測試：把每一步的算式改錯一點，檢查程式一定要抓到；中間步驟也不能漏。
  it.each([...LINEAR_EQ, ...MOTION].map((g) => [g.family, g] as const))('%s：任何一步改錯都抓得到', { timeout: 30_000 }, (_name, spec) => {
    for (const level of [1, 2, 3] as const) {
      for (let k = 0; k < 8; k++) {
        const { item } = generate(spec, level, seedAt(k));
        expect(checkSteps(item.steps, 'ok', okMath)).toEqual([]);
        item.steps.forEach((s, i) => {
          if (!s.show) return;
          const show: Claim = { ...s.show, r: `(${s.show.r})+1` };
          const broken = item.steps.map((x, j) => (j === i ? { ...x, show } : x));
          expect(checkSteps(broken, 'bad', okMath), `${item.ref} 第 ${i + 1} 步`).not.toEqual([]);
        });
      }
    }
  });

  const run = (over: Partial<GeneratorSpec>): string => checkGenerator({ ...LINEAR_EQ[0]!, ...over }, { seeds: 20, math: okMath }).errors.join('\n');
  it('抓得到：兩個正解、答案錯、選項重複、同代號不同題、公式排不出來', () => {
    expect(run({})).toBe('');
    expect(run({ judge: () => true })).toContain('其實是對的');
    expect(run({ judge: () => false })).toContain('judge 不同意答案');
    const { build } = LINEAR_EQ[0]!;
    expect(run({ build: (p, l) => ({ ...build(p, l), answer: '999' }) as never })).toContain('judge 不同意答案 999');
    expect(run({ build: (p, l) => ({ ...build(p, l), stem: `題目 ${Math.random()}` }) })).toContain('同一個代號出了兩種題目');
    const accel = MOTION[1]!;
    const same = checkGenerator({ ...accel, build: (p, l) => { const d = accel.build(p, l) as Extract<ReturnType<typeof accel.build>, { kind: 'single' }>; return { ...d, wrong: d.wrong.map((w) => ({ ...w, text: d.wrong[0]!.text })) }; } }, { seeds: 5, math: okMath });
    expect(same.errors.join()).toContain('選項要 4–5 個');
    expect(checkGenerator(LINEAR_EQ[0]!, { seeds: 1, math: () => '排不出來' }).errors.length).toBeGreaterThan(0);
  });
  it('題目變化太少、家族太少抓得到', () => {
    const one = checkGenerator({ ...LINEAR_EQ[0]!, draw: () => null }, { seeds: 50, math: null });
    expect(checkVariety('calc', [one], 50).join()).toMatch(/家族至少.*第 1 級只有 1 題/s);
  });
});

describe('固定題的檢查', () => {
  it('步驟、選項、常見錯誤裡寫了能力表沒有的能力，會列出來', () => {
    const lesson = { items: [{ steps: [{ skill: 'f.en.locate' }, { skill: 'f.en.nope' }], options: [{ skill: 'f.math.gone' }] }], mistakes: [{ skill: 'f.en.nope' }] };
    expect(unknownSkills(lesson, new Set(['f.en.locate']))).toEqual(['f.en.nope', 'f.math.gone']);
  });
  const good: FixedItem = {
    no: 1, use: 'practice', kind: 'single', level: 1, family: 'demo', stem: '一加一等於多少？', seconds: 20, answer: 'B',
    options: [{ key: 'A', text: '1', note: '少加了一。', mistake: 'careless' }, { key: 'B', text: '2', note: '一加一是二。', mistake: null }, { key: 'C', text: '3', note: '多加了一。', mistake: 'careless' }, { key: 'D', text: '11', note: '把數字排在一起了。', mistake: 'concept' }],
    hints: ['先看是加法。', '從一往後數一個。', '數一個之後，停在哪裡？'],
    steps: [{ do: '從 1 往後數一個，是 2', why: '加一就是往後一個。' }],
  };
  const bad = (over: object): string => checkItem({ ...good, ...over } as ItemBody, '題', okMath).join('\n');
  it('好的題目沒有錯誤', () => expect(bad({})).toBe(''));
  it.each([
    ['提示說出答案', { hints: ['先看是加法。', '從一往後數。', '答案是二。'] }, '提示 3 說出了答案'],
    ['提示不到三層', { hints: ['先看是加法。'] }, '提示要剛好 3 層'],
    ['選項重複', { options: good.kind === 'single' ? good.options.map((o) => (o.key === 'C' ? { ...o, text: ' 2 ' } : o)) : [] }, '相同'],
    ['步驟沒寫到答案', { steps: [{ do: '往後數一個', why: '加一。' }] }, '最後一步沒有寫出答案'],
    ['沒有步驟', { steps: [] }, '沒有步驟'],
  ])('%s', (_n, over, want) => expect(bad(over)).toContain(want));
});

describe('進度契約', () => {
  it('錯誤類別和家教的清單相同（packages/shared 的 TUTOR_MISTAKE_KINDS；兩邊合併後改成直接比對）', () => {
    expect([...MISTAKE_KINDS]).toEqual(['concept', 'evidence', 'misread', 'overreach', 'not_stated', 'word_meaning', 'grammar', 'logic', 'calculation', 'careless', 'guess', 'time']);
  });
  it('狀態表：檢查永遠不會把練穩的降級；有缺口的人一練習就進學習中', () => {
    for (const e of ['check_ok', 'check_gap', 'confirm_miss'] as const) expect([undefined, 'recall']).toContain(TRANSITIONS.solid[e]);
    for (const from of ['new', 'gap', 'assumed', 'confirmed'] as const) expect(TRANSITIONS[from].practice).toBe('learning');
    for (const row of Object.values(TRANSITIONS)) for (const e of Object.keys(row)) expect(PROGRESS_EVENTS).toContain(e);
  });

  const core = (over: Partial<ProgressCore>): ProgressCore => ({ cycle: 0, phase: 'solid', check: null, stage: 0, due: '2027-01-02', solid_day: '2027-01-01', at: 1, ...over });
  const ev = (eid: string, at: number): Evidence => ({ eid, at, day: '2027-01-01', ref: null, family: 'x', level: 2, correct: true, hints: 0, first: true, source: 'practice' });
  const row = (c: ProgressCore, list: Evidence[], fixed: Record<string, string> = {}): ProgressRow => ({ id: SKILL, core: c, ev: list, seen_fixed: fixed, updated_at: c.at });
  it('合併：順序、次數、分組都不影響結果', () => {
    let s = 9;
    const rnd = (n: number): number => (s = (s * 1103515245 + 12345) % 2147483648) % n;
    const make = (): ProgressRow => row(core({ cycle: rnd(3), phase: CORE_PHASES[rnd(4)]!, stage: rnd(5), at: rnd(4), due: rnd(2) ? '2027-02-01' : null }), Array.from({ length: 12 }, () => { const n = rnd(40); return ev(`e${n}`, n); }), { [rnd(9)]: `2027-01-0${1 + rnd(9)}`, [10 + rnd(9)]: '2027-01-05' });
    for (let i = 0; i < 300; i++) {
      const [a, b, c] = [make(), make(), make()];
      expect(mergeProgress(a, b)).toEqual(mergeProgress(b, a));
      expect(mergeProgress(mergeProgress(a, b), c)).toEqual(mergeProgress(a, mergeProgress(b, c)));
      const ab = mergeProgress(a, b);
      expect(mergeProgress(ab, a)).toEqual(ab);
    }
  });
  it('時鐘快的裝置重送三次，還是一筆', () => {
    const a = row(core({}), []);
    const future = row(core({}), [ev('same', 4e12)]);
    expect([1, 2, 3].reduce<ProgressRow>((x) => mergeProgress(x, future), a).ev).toHaveLength(1);
  });
  it('離線的手機停在第 0 格，不會蓋掉第 3 格；忘記之後的新一輪會贏過舊的格子', () => {
    expect(mergeProgress(row(core({ stage: 3, at: 5 }), []), row(core({ stage: 1, at: 9 }), [])).core.stage).toBe(3);
    expect(mergeProgress(row(core({ stage: 3, at: 5 }), []), row(core({ cycle: 1, phase: 'learning', at: 4 }), [])).core.phase).toBe('learning');
  });
  it('練穩需要的題數不超過視窗，也不超過留下的紀錄', () => {
    const { solid, ready, evidenceKept } = FOUNDATION_LIMITS;
    expect(solid.correct).toBeLessThanOrEqual(solid.window);
    expect(Math.max(solid.window, ready.window)).toBeLessThanOrEqual(evidenceKept);
    expect(qEq(q(solid.level2 + solid.level3), q(4))).toBe(true);
  });
});
