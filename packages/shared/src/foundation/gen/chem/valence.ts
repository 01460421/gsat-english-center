/** f.chem.valence 離子的價數。judge：主族看電子數是不是和鈍氣相同；原子團用氧化數加總；化合物用電荷平衡。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q } from '../../rational';
import type { TableRow } from '../../types';
import { numberTraps, sid } from '../util';
import { NOBLE } from './kit';
import { SALTS, atomsOf, ionText, signed, tex, textTraps, val } from './util';

const SKILL = sid('f.chem.valence');
const ATOM = sid('f.chem.atom');
export interface IonRow extends TableRow {
  f: string;
  name: string;
  q: number;
  kind: 'main' | 'trans' | 'poly';
  tier: number;
  z?: number;
  near?: string[];
}
const text = (r: Pick<IonRow, 'f' | 'q'>): string => ionText({ f: r.f, q: r.q, name: '', salt: '' });
const charge = (v: number): string => `$${signed(v)}$`;
/** 不看資料表的 q，另外推電荷。 */
const OX: Readonly<Record<string, number>> = { NH4: -3 + 4, OH: -2 + 1, NO3: 5 - 6, SO4: 6 - 8, CO3: 4 - 6, PO4: 5 - 8, HCO3: 1 + 4 - 6, CH3COO: 3 - 4, MnO4: 7 - 8, CrO4: 6 - 8, Cr2O7: 12 - 14, SO3: 4 - 6, NO2: 3 - 4 };
const ROMAN: Readonly<Record<string, number>> = { I: 1, II: 2, III: 3, IV: 4 };
function chargeAgain(r: Pick<IonRow, 'f' | 'name' | 'z'>): number {
  if (r.z !== undefined) {
    const near = NOBLE.reduce((a, b) => (Math.abs(b - r.z!) < Math.abs(a - r.z!) ? b : a));
    return r.z - near;
  }
  const roman = /\((I+V?)\)/.exec(r.name)?.[1];
  return roman ? ROMAN[roman]! : (OX[r.f] ?? ({ Ag: 1, Zn: 2 } as Record<string, number>)[r.f]!);
}

/** 第 3 級：金屬有不只一種價數，由陰離子推回來。 */
const VARIED: readonly [f: string, metal: string, n: number, anion: string, aq: number, m: number][] = [
  ['FeO', 'Fe', 1, 'O', -2, 1], ['Fe2O3', 'Fe', 2, 'O', -2, 3], ['CuO', 'Cu', 1, 'O', -2, 1], ['Cu2O', 'Cu', 2, 'O', -2, 1], ['SnCl2', 'Sn', 1, 'Cl', -1, 2], ['SnO2', 'Sn', 1, 'O', -2, 2], ['PbO', 'Pb', 1, 'O', -2, 1], ['PbO2', 'Pb', 1, 'O', -2, 2], ['MnO2', 'Mn', 1, 'O', -2, 2], ['MnCl2', 'Mn', 1, 'Cl', -1, 2], ['Cr2O3', 'Cr', 2, 'O', -2, 3], ['CrCl3', 'Cr', 1, 'Cl', -1, 3], ['TiO2', 'Ti', 1, 'O', -2, 2], ['CoCl2', 'Co', 1, 'Cl', -1, 2], ['NiO', 'Ni', 1, 'O', -2, 1], ['NiSO4', 'Ni', 1, 'SO4', -2, 1], ['Cr2(SO4)3', 'Cr', 2, 'SO4', -2, 3], ['Fe2(SO4)3', 'Fe', 2, 'SO4', -2, 3], ['FeSO4', 'Fe', 1, 'SO4', -2, 1], ['Fe(NO3)3', 'Fe', 1, 'NO3', -1, 3], ['Co(NO3)2', 'Co', 1, 'NO3', -1, 2], ['Mn(NO3)2', 'Mn', 1, 'NO3', -1, 2], ['Pb(NO3)2', 'Pb', 1, 'NO3', -1, 2], ['HgO', 'Hg', 1, 'O', -2, 1], ['HgCl2', 'Hg', 1, 'Cl', -1, 2], ['AuCl3', 'Au', 1, 'Cl', -1, 3], ['PtCl4', 'Pt', 1, 'Cl', -1, 4], ['FePO4', 'Fe', 1, 'PO4', -3, 1], ['Ni3(PO4)2', 'Ni', 3, 'PO4', -3, 2], ['CuCl', 'Cu', 1, 'Cl', -1, 1], ['MnSO4', 'Mn', 1, 'SO4', -2, 1], ['Ni(OH)2', 'Ni', 1, 'OH', -1, 2],
];
interface Charge {
  row: IonRow | null;
  v: (typeof VARIED)[number] | null;
}
const ionCharge = defineGenerator<Charge, IonRow>({
  skill: SKILL,
  family: 'ion-charge',
  version: 1,
  source: 'table',
  table: 'ions',
  draw: (r, level, rows) => (level === 3 ? { row: null, v: r.pick(VARIED) } : { row: r.pick(rows.filter((x) => (level === 1 ? x.kind === 'main' : x.kind !== 'main'))), v: null }),
  fallback: (level, rows) => (level === 3 ? { row: null, v: VARIED[1]! } : { row: rows.find((x) => (level === 1 ? x.id === 'mg' : x.id === 'so4'))!, v: null }),
  build(p) {
    if (p.v) {
      const [f, metal, n, an, aq, m] = p.v;
      const c = (-aq * m) / n;
      return {
        kind: 'number',
        stem: `${tex(f)} 是離子化合物，陰離子是 ${tex(ionText({ f: an, q: aq, name: '', salt: '' }))}。裡面每個 $\\mathrm{${metal}}$ 離子帶幾單位的正電？`,
        answer: String(c),
        traps: numberTraps(q(c), [
          { v: q(m), note: '這是陰離子的個數，不是金屬的電荷。', mistake: 'misread' },
          { v: q(n), note: `這是 $\\mathrm{${metal}}$ 的個數。`, mistake: 'misread' },
          { v: q(-aq * m), note: `這是 $${n}$ 個 $\\mathrm{${metal}}$ 合起來的正電，還要平分。`, mistake: 'careless' },
          { v: q(-aq), note: '這是一個陰離子的電荷大小，還要看有幾個。', mistake: 'careless' },
        ]),
        hints: ['整個化合物不帶電，正電和負電要一樣多。', `先算負電：$${m}$ 個陰離子，每個帶 $${aq}$。`, `負電一共 $${-aq * m}$ 單位，由 $${n}$ 個 $\\mathrm{${metal}}$ 平分。`],
        steps: [
          { do: '算出負電一共多少單位', show: val(`${-aq}*${m}`, String(-aq * m)), why: `有 $${m}$ 個陰離子，每個帶 $${-aq}$ 單位負電。` },
          { do: `正電也要這麼多，由 $${n}$ 個 $\\mathrm{${metal}}$ 平分`, show: val(`${-aq * m}/${n}`, String(c)), why: '化合物不帶電，正負要抵消。' },
        ],
        seconds: 45,
      };
    }
    const x = p.row!;
    const pool = [...new Set([-x.q, x.q > 0 ? x.q + 1 : x.q - 1, x.q === 1 || x.q === -1 ? 3 * x.q : x.q > 0 ? x.q - 1 : x.q + 1, x.z !== undefined && Math.abs(x.q) > 1 ? -Math.sign(x.q) * (8 - Math.abs(x.q)) : 0, 2 * x.q])].filter((v) => v !== 0 && v !== x.q);
    const near = x.z === undefined ? 0 : x.z - x.q;
    const why = x.kind === 'main' ? (x.q > 0 ? `$\\mathrm{${x.f}}$ 失去 $${x.q}$ 個電子後，電子數是 $${near}$，和鈍氣一樣` : `$\\mathrm{${x.f}}$ 得到 $${-x.q}$ 個電子後，電子數是 $${near}$，和鈍氣一樣`) : x.kind === 'poly' ? `${x.name}是整團原子一起帶電，寫成 ${tex(text(x))}` : `${x.name}寫成 ${tex(text(x))}`;
    return {
      kind: 'single',
      stem: x.kind === 'main' ? `${x.name}（$\\mathrm{${x.f}}$，原子序 $${x.z}$）帶幾單位的電荷？` : `**${x.name}**帶幾單位的電荷？`,
      correct: { text: charge(x.q), note: `${why}。` },
      wrong: pool.map((v) => ({
        text: charge(v),
        note: v === -x.q ? `正負號反了。${x.q > 0 ? '失去電子帶正電' : '得到電子帶負電'}。` : x.kind === 'main' ? `電荷是 ${charge(v)} 的話，電子數會是 $${x.z! - v}$，和鈍氣不同。` : `數目不對。${x.name}的電荷是 ${charge(x.q)}，要連同名稱一起記。`,
        mistake: 'concept' as const,
        ...(x.kind === 'main' && v !== -x.q && { skill: ATOM }),
      })),
      hints: x.kind === 'main' ? ['主族元素形成離子時，電子數會變成和最近的鈍氣一樣。', '鈍氣的電子數：$2$、$10$、$18$、$36$、$54$。看它離哪一個最近。', `中性原子有 $${x.z}$ 個電子，要變成 $${near}$ 個。失去電子帶正電，得到電子帶負電。`] : ['先判斷它是陽離子還是陰離子。', x.kind === 'poly' ? '名稱有「根」的原子團，多半帶負電；銨根是例外。' : '金屬離子帶正電；名稱裡的羅馬數字就是電荷數。', x.kind === 'poly' ? `想一個你記得的化合物，例如它和 ${x.q > 0 ? '$\\mathrm{Cl^-}$' : '$\\mathrm{H^+}$ 或 $\\mathrm{Na^+}$'} 結合時的化學式，再用正負抵消推回來。` : `它和 $\\mathrm{Cl^-}$ 結合成 ${tex(`${x.f}Cl${x.q === 1 ? '' : x.q}`)}。`],
      steps: [{ do: `${why}，所以電荷是 ${charge(x.q)}`, why: x.kind === 'main' ? '和鈍氣的電子數相同時比較穩定。' : x.kind === 'poly' ? '原子團在大部分的反應裡不拆開，電荷跟著整團記。' : '過渡元素的電荷不能只看族數，常見的要記住。' }],
      seconds: 25,
    };
  },
  judge(p, candidate) {
    const v = parseNumber(candidate.replace(/\$/g, '').replace(/^\+/, ''))?.value;
    if (!v || v.d !== 1n) return false;
    if (p.v) return Number(v.n) * p.v[2] + p.v[4] * p.v[5] === 0;
    return Number(v.n) === chargeAgain(p.row!);
  },
});

interface Sym {
  row: IonRow | null;
  salt: { f: string; cat: string; an: string } | null;
  ask: 'cat' | 'an' | 'total';
}
const accepted = (t: string): string[] => [...new Set([t, t.replace('^', '')])];
const ionSymbol = defineGenerator<Sym, IonRow>({
  skill: SKILL,
  family: 'ion-symbol',
  version: 1,
  source: 'table',
  table: 'ions',
  draw(r, level, rows) {
    if (level < 3) return { row: r.pick(rows.filter((x) => (level === 1 ? x.kind === 'main' : x.kind !== 'main'))), salt: null, ask: 'cat' };
    const s = r.pick(SALTS.filter((x) => x.f !== 'NaNO3' && (atomsOf(x.a.f).O !== undefined || x.c.q > 1)));
    return { row: null, salt: { f: s.f, cat: ionText(s.c), an: ionText(s.a) }, ask: r.pick(['cat', 'an'] as const) };
  },
  fallback: (level, rows) => (level === 3 ? { row: null, salt: { f: 'Al2(SO4)3', cat: 'Al^3+', an: 'SO4^2-' }, ask: 'an' } : { row: rows.find((x) => (level === 1 ? x.id === 'mg' : x.id === 'so4'))!, salt: null, ask: 'cat' }),
  build(p, level) {
    const t = p.row ? text(p.row) : p.ask === 'cat' ? p.salt!.cat : p.salt!.an;
    const [f, c] = t.split('^') as [string, string];
    const sign = c.slice(-1);
    const n = Number(c.slice(0, -1) || 1);
    const flip = `${f}^${c.slice(0, -1)}${sign === '+' ? '-' : '+'}`;
    const less = `${f}^${n === 1 ? '2' : n === 2 ? '' : '2'}${sign}`;
    const typing = '（電荷打在後面，例如 X^2+ 或 X2+）';
    const poly = Object.keys(atomsOf(f)).length > 1;
    return {
      kind: 'text',
      stem: p.row ? `寫出**${p.row.name}**的化學式和電荷。${typing}` : `${tex(p.salt!.f)} 是由陽離子和陰離子組成的。寫出它的**${p.ask === 'cat' ? '陽' : '陰'}離子**。${typing}`,
      accepted: accepted(t),
      case_sensitive: true,
      traps: textTraps(accepted(t), [
        { v: flip, note: '正負號反了。陽離子帶正電，陰離子帶負電。', mistake: 'concept' },
        { v: f, note: '這是沒有電荷的寫法。離子一定要寫出電荷。', mistake: 'careless' },
        { v: less, note: '電荷的數目不對。', mistake: 'concept' },
        ...(p.row?.near ?? []).map((v) => ({ v, note: `這不是${p.row!.name}。原子的個數和電荷要一起記。`, mistake: 'word_meaning' as const })),
        ...(p.salt ? [{ v: p.ask === 'cat' ? p.salt.an : p.salt.cat, note: `這是${p.ask === 'cat' ? '陰' : '陽'}離子，題目問的是另一個。`, mistake: 'misread' as const }] : []),
      ]),
      hints: [p.row ? '先寫出元素符號或原子團，再想電荷。' : '離子化合物的化學式，陽離子通常寫在前面。', poly ? '原子團要整團一起寫，右下角的數字是團裡原子的個數。' : '單一原子的離子，電荷由它失去或得到幾個電子決定。', p.row ? (p.row.kind === 'main' ? `它的原子序是 $${p.row.z}$，要變成和鈍氣一樣的電子數。` : `它帶${sign === '+' ? '正' : '負'}電，大小是 $${n}$ 單位。`) : `陽離子和陰離子的正負電會抵消；要寫的這一個帶 $${n}$ 單位。`],
      steps: [
        { do: poly ? `認出原子團 ${tex(f)}` : `元素符號是 $\\mathrm{${f}}$`, why: poly ? '原子團在水裡不拆開。' : '單一原子就能形成離子。' },
        { do: `它帶 $${n}$ 單位${sign === '+' ? '正' : '負'}電，寫成 ${tex(t)}，打字時是 ${t}`, why: n === 1 ? '電荷是 $1$ 時，只寫正負號。' : '電荷先寫數字，再寫正負號。' },
      ],
      seconds: level === 3 ? 35 : 25,
    };
  },
  judge(p, candidate) {
    const write = (f: string, c: number): string => `${f}${Math.abs(c) === 1 ? '' : Math.abs(c)}${c > 0 ? '+' : '-'}`;
    const typed = candidate.replace('^', '');
    if (p.row) return typed === write(p.row.f, chargeAgain(p.row));
    // 化合物：這個離子出現的次數乘電荷，要和另一個離子抵消。
    const { f, cat, an } = p.salt!;
    const [mine, other] = p.ask === 'cat' ? [cat, an] : [an, cat];
    const key = (s: string): string => (s.startsWith('NH4') ? 'N' : /^(CH3COO)/.test(s) ? 'C' : Object.keys(atomsOf(s)).find((e) => e !== 'O' && e !== 'H') ?? 'O');
    const count = (s: string): number => atomsOf(f)[key(s)]! / atomsOf(s)[key(s)]!;
    const oq = other.endsWith('+') ? Number(/\^(\d?)/.exec(other)![1] || 1) : -Number(/\^(\d?)/.exec(other)![1] || 1);
    return typed === write(mine.split('^')[0]!, (-oq * count(other)) / count(mine));
  },
});
export const VALENCE: readonly GeneratorSpec[] = [ionCharge, ionSymbol];
