/** f.chem.symbols 元素符號與中文名稱。judge 用原子序在週期表上的位置檢查。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { some, Z_ORDER, type ElementRow } from './kit';
import { atomsOf, tex, textTraps, untex } from './util';

const SKILL = sid('f.chem.symbols');
const S = (e: ElementRow): string => `$\\mathrm{${e.sym}}$`;
/** 記憶線索：拉丁文名稱，或英文名稱裡用到的字母。 */
const clue = (e: ElementRow): string => (e.latin ? `符號來自拉丁文 ${e.latin}` : `英文是 ${e.en}`);
const symOf = (e: ElementRow): string => Z_ORDER[e.z]!;

interface Write {
  e: ElementRow;
  /** 第 3 級一次寫兩個。 */
  f: ElementRow | null;
  mix: ElementRow[];
}
const write = defineGenerator<Write, ElementRow>({
  skill: SKILL,
  family: 'write-symbol',
  version: 1,
  source: 'table',
  table: 'elements',
  draw(r, level, rows) {
    const pool = level === 1 ? rows.filter((x) => x.tier === 1 && !x.latin) : level === 2 ? rows.filter((x) => x.tier === 2 || x.latin) : rows;
    const e = r.pick(pool);
    const mix = e.mix.map((id) => rows.find((x) => x.id === id)!);
    return { e, f: level === 3 ? r.pick(mix) : null, mix };
  },
  fallback: (level, rows) => ({ e: rows.find((x) => x.id === 'na')!, f: level === 3 ? rows.find((x) => x.id === 'n')! : null, mix: rows.filter((x) => x.id === 'n') }),
  build({ e, f, mix }, level) {
    if (f) {
      const [a, b] = [e.sym, f.sym];
      return {
        kind: 'text',
        stem: `依序寫出**${e.name}**和**${f.name}**的元素符號，中間用逗號分開。（要分大小寫）`,
        accepted: [`${a},${b}`, `${a}、${b}`, `${a} ${b}`, `${a}, ${b}`],
        case_sensitive: true,
        traps: textTraps([`${a},${b}`], [
          { v: `${b},${a}`, note: '順序反了。題目先問的要先寫。', mistake: 'misread' },
          { v: `${a.toUpperCase()},${b.toUpperCase()}`, note: '第二個字母要小寫，不然會變成兩種元素。', mistake: 'careless' },
        ]),
        hints: ['先分開想，一次一個。', `${e.name}：${clue(e)}。`, `${f.name}：${clue(f)}。注意第二個字母要小寫。`],
        steps: [
          { do: `${e.name}：${clue(e)}，寫成 ${a}`, why: e.latin ? '這種符號不能從英文猜，要直接記。' : '取英文名稱裡的字母，第一個大寫。' },
          { do: `${f.name}：${clue(f)}，寫成 ${b}。照順序就是 ${a},${b}`, why: '這兩個元素常被弄混，放在一起記最有效。' },
        ],
        seconds: 30,
      };
    }
    return {
      kind: 'text',
      stem: `**${e.name}**的元素符號是什麼？（要分大小寫）`,
      accepted: [e.sym],
      case_sensitive: true,
      traps: textTraps([e.sym], [
        { v: e.sym.length === 2 ? e.sym.toUpperCase() : e.sym.toLowerCase(), note: e.sym.length === 2 ? '第二個字母要小寫。兩個都大寫，會被看成兩種元素。' : '第一個字母一定要大寫。', mistake: 'careless' },
        ...mix.map((m) => ({ v: m.sym, note: `這是${m.name}的符號。`, mistake: 'word_meaning' as const })),
        { v: e.latin ? e.en.slice(0, 1) + e.en.slice(1, 2) : '', note: `這是照英文 ${e.en} 猜的。它的符號來自拉丁文 ${e.latin ?? ''}。`, mistake: 'word_meaning' },
      ]),
      hints: ['元素符號是一個或兩個英文字母。', e.latin ? '這個元素的符號不是從英文來的，是從拉丁文來的。' : `它的英文名稱是 ${e.en}。`, `${e.latin ? `拉丁文名稱是 ${e.latin}` : '從英文名稱裡取字母'}；符號有 $${e.sym.length}$ 個字母，第一個大寫。`],
      steps: [{ do: `${clue(e)}，所以${e.name}的符號是 ${e.sym}`, why: e.sym.length === 2 ? '第一個字母大寫，第二個小寫。' : '只有一個字母，要大寫。' }],
      seconds: level === 1 ? 15 : 20,
    };
  },
  judge(p, candidate) {
    const want = p.f ? [symOf(p.e), symOf(p.f)] : [symOf(p.e)];
    return candidate.split(/[,、 ]+/).join('|') === want.join('|');
  },
});

/** 第 3 級：看化學式說出有哪些元素。 */
const FORMULAS = ['KMnO4', 'MgCl2', 'AgNO3', 'HgO', 'NaF', 'FeS', 'K3PO4', 'CuSO4', 'PbO2', 'SnCl2', 'BaSO4', 'CaCO3', 'NaHCO3', 'K2Cr2O7', 'ZnCO3', 'AlBr3', 'SiO2', 'NiSO4', 'Na2SiO3', 'CoCl2', 'TiO2', 'KBr', 'PbI2', 'Mg3N2', 'H3PO4', 'MnO2', 'Ag2S', 'BeO', 'HBr', 'NaOH', 'Li2CO3', 'BaCl2'];
interface Match {
  mode: 'name' | 'sym' | 'formula';
  e: ElementRow;
  f: string;
  /** 每個干擾選項：把哪個元素換成哪個元素。 */
  swap: [ElementRow, ElementRow][];
  parts: ElementRow[];
  others: ElementRow[];
}
const list = (els: readonly ElementRow[]): string => els.map((x) => x.name).join('、');
const match = defineGenerator<Match, ElementRow>({
  skill: SKILL,
  family: 'match-pair',
  version: 1,
  source: 'table',
  table: 'elements',
  draw(r, level, rows) {
    const near = (x: ElementRow): ElementRow[] => x.mix.map((id) => rows.find((y) => y.id === id)!);
    if (level === 3) {
      const f = r.pick(FORMULAS);
      const parts = Object.keys(atomsOf(f)).map((s) => rows.find((x) => x.sym === s)!);
      const swap = r.shuffle(parts.flatMap((x) => near(x).filter((y) => !parts.includes(y)).map((y): [ElementRow, ElementRow] => [x, y]))).slice(0, 3);
      return swap.length === 3 ? { mode: 'formula', e: parts[0]!, f, swap, parts, others: [] } : null;
    }
    const pool = rows.filter((x) => x.tier === level);
    const e = r.pick(pool);
    const m = near(e);
    return { mode: r.pick(['name', 'sym'] as const), e, f: '', swap: [], parts: [], others: [...m, ...some(r, pool, 2, [e, ...m])] };
  },
  fallback: (level, rows) => {
    const by = (s: string): ElementRow => rows.find((x) => x.sym === s)!;
    return level === 3 ? { mode: 'formula', e: by('K'), f: 'KMnO4', parts: [by('K'), by('Mn'), by('O')], swap: [[by('Mn'), by('Mg')], [by('K'), by('P')], [by('K'), by('Ca')]], others: [] } : { mode: 'name', e: by('Na'), f: '', parts: [], swap: [], others: [by('N'), by('Ne'), by('K')] };
  },
  build(p, level) {
    if (p.mode === 'formula')
      return {
        kind: 'single',
        stem: `${tex(p.f)} 由哪些元素組成？`,
        correct: { text: list(p.parts), note: '每個大寫字母開始一個新的元素，逐一認出來就對了。' },
        wrong: p.swap.map(([a, b]) => ({ text: list(p.parts.map((x) => (x === a ? b : x))), note: `${S(a)} 是${a.name}，${b.name}的符號是 ${S(b)}。`, mistake: 'word_meaning' as const })),
        hints: ['先把化學式拆成一個一個元素符號：看到大寫字母，就是新的元素。', '右下角的數字是原子的個數，這一題用不到。', `一共有 $${p.parts.length}$ 種元素。先認最有把握的，再刪掉不對的選項。`],
        steps: [{ do: `拆開符號：${p.parts.map(S).join('、')}`, why: '一個大寫字母開始一種元素，後面的小寫字母跟著它。' }, { do: `依序是：${list(p.parts)}`, why: p.parts.map((x) => `${x.name}的${clue(x)}`).join('；') + '。' }],
        seconds: 35,
      };
    const toName = p.mode === 'name';
    const show = (x: ElementRow): string => (toName ? x.name : S(x));
    return {
      kind: 'single',
      stem: toName ? `元素符號 ${S(p.e)} 代表哪一種元素？` : `哪一個是**${p.e.name}**的元素符號？`,
      correct: { text: show(p.e), note: `${clue(p.e)}。` },
      wrong: p.others.map((o) => ({ text: show(o), note: `${o.name}的符號是 ${S(o)}，${clue(o)}。`, mistake: 'word_meaning' as const })),
      hints: ['先排除你確定認識的選項。', p.e.latin ? '這個符號不是從英文來的，是從拉丁文來的。' : `它的英文名稱是 ${p.e.en}。`, `它在週期表的第 $${p.e.period}$ 週期、第 $${p.e.group}$ 族。`],
      steps: [{ do: `${clue(p.e)}，所以 ${S(p.e)} 是${p.e.name}`, why: '把符號和它的來源一起記，比較不會和長得像的弄混。' }],
      seconds: level === 1 ? 15 : 20,
    };
  },
  judge(p, candidate) {
    // 用原子序查符號，再比對；不看資料表的符號欄。
    if (p.mode === 'formula') return candidate.split('、').join('|') === Object.keys(atomsOf(p.f)).map((s) => p.parts.find((x) => symOf(x) === s)?.name ?? '?').join('|');
    return p.mode === 'sym' ? untex(candidate) === symOf(p.e) : [p.e, ...p.others].some((x) => x.name === candidate && symOf(x) === p.e.sym);
  },
});
export const SYMBOLS: readonly GeneratorSpec[] = [write, match];
