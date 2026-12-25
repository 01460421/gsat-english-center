/** f.chem.reactions 沉澱與反應類型。judge：沉澱用溶解規則、類型看反應物與生成物的個數、氧化還原看有沒有單質。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { rxTex, sideOf, some } from './kit';
import { ANIONS, CATIONS, atomsOf, gcd, ionText, neutral, tex, untex, type Ion } from './util';

const SKILL = sid('f.chem.reactions');
const FORMULA = sid('f.chem.formula');
interface AqRow extends TableRow {
  a: string;
  b: string;
  ppt: string;
  color?: string;
}
const EXTRA: readonly Ion[] = [{ f: 'Pb', name: '鉛離子', q: 2, salt: '鉛' }, { f: 'Sr', name: '鍶離子', q: 2, salt: '鍶' }];
/** 鹽類 → 離子。 */
function ions(f: string): [Ion, Ion] {
  for (const c of [...CATIONS, ...EXTRA]) for (const a of ANIONS) if (neutral(c, a).f === f) return [c, a];
  throw new Error(`不認得 ${f}`);
}
/** 溶解規則：只涵蓋資料表用到的離子。 */
function dissolves(c: Ion, a: Ion): boolean {
  if (['Na', 'K', 'NH4', 'Li'].includes(c.f) || a.f === 'NO3' || a.f === 'CH3COO') return true;
  if (['Cl', 'Br', 'I'].includes(a.f)) return !['Ag', 'Pb'].includes(c.f);
  if (a.f === 'SO4') return !['Ba', 'Pb', 'Sr', 'Ca', 'Ag'].includes(c.f);
  return false;
}
const NONE = '不會產生沉澱';
const cross = (x: AqRow): [string, string] => {
  const [[c1, a1], [c2, a2]] = [ions(x.a), ions(x.b)];
  return [neutral(c1, a2).f, neutral(c2, a1).f];
};
const both = (x: AqRow): string => `${tex(x.a)} 和 ${tex(x.b)}`;
const ruleOf = (f: string): string => {
  const [c, a] = ions(f);
  if (['Na', 'K', 'NH4'].includes(c.f)) return `含 ${tex(ionText(c))} 的鹽都易溶`;
  if (a.f === 'NO3') return '硝酸鹽都易溶';
  if (['Cl', 'Br', 'I'].includes(a.f)) return dissolves(c, a) ? '氯化物、溴化物、碘化物多半易溶' : `${tex(ionText(a))} 遇到 $\\mathrm{Ag^+}$ 或 $\\mathrm{Pb^{2+}}$ 會沉澱`;
  if (a.f === 'SO4') return dissolves(c, a) ? '硫酸鹽多半易溶' : '硫酸鹽多半易溶，但鋇和鉛的硫酸鹽難溶';
  return `${{ OH: '氫氧化物', CO3: '碳酸鹽', PO4: '磷酸鹽', S: '硫化物' }[a.f]}多半難溶，鈉、鉀、銨的例外`;
};
/** 離子反應式的文字；parse 也認得它。 */
const net = (list: readonly [number, string][], ppt: string): string => `$\\mathrm{${list.map(([k, f]) => `${k === 1 ? '' : k}${tex(f).slice(9, -2)}`).join('+')}\\rightarrow ${tex(ppt).slice(9, -2)}}$`;

interface Ppt {
  mode: 'what' | 'which' | 'net';
  x: AqRow;
  others: AqRow[];
}
const precipitate = defineGenerator<Ppt, AqRow>({
  skill: SKILL,
  family: 'precipitate',
  version: 2,
  source: 'table',
  table: 'precipitates',
  draw(r, level, rows) {
    const yes = rows.filter((x) => x.ppt);
    const no = rows.filter((x) => !x.ppt);
    if (level === 1) return { mode: 'what', x: r.pick(r.next() < 0.7 ? yes : no), others: [] };
    if (level === 2) return r.next() < 0.6 ? { mode: 'which', x: r.pick(yes), others: some(r, no, 3) } : { mode: 'which', x: r.pick(no), others: some(r, yes, 3) };
    return { mode: 'net', x: r.pick(yes), others: [] };
  },
  fallback: (level, rows) => ({ mode: level === 3 ? 'net' : 'what', x: rows[0]!, others: [] }),
  build({ mode, x, others }) {
    const [p1, p2] = cross(x);
    const swap = `交換離子，可能的產物是 ${tex(p1)} 和 ${tex(p2)}`;
    if (mode === 'net') {
      const [c, a] = ions(x.ppt);
      const g = gcd(c.q, a.q);
      const [m, n] = [-a.q / g, c.q / g];
      const [sc, sa] = ions(p1 === x.ppt ? p2 : p1);
      const [C, A] = [ionText(c), ionText(a)];
      const wrong: DraftOption[] = [
        ...(m !== n ? [{ text: net([[n, C], [m, A]], x.ppt), note: '係數寫反了，左右兩邊的原子數和電荷都不平衡。', mistake: 'careless' as const, skill: sid('f.chem.balance') }] : []),
        { text: net([[1, ionText(sc)], [1, ionText(sa)]], neutral(sc, sa).f), note: `${tex(neutral(sc, sa).f)} 易溶，這兩種離子一直留在水裡，沒有反應。`, mistake: 'concept' },
        { text: net([[m, c.f], [n, a.f]], x.ppt), note: '左邊要寫成離子，電荷不能省略。', mistake: 'careless' },
        { text: net([[m, C], [n, ionText(sa)]], x.ppt), note: `${tex(ionText(sa))} 不在沉澱裡，左邊和右邊的原子對不起來。`, mistake: 'concept' },
      ];
      return {
        kind: 'single',
        stem: `把 ${both(x)} 的水溶液混合，產生${x.color}的沉澱 ${tex(x.ppt)}。哪一個離子反應式正確？`,
        correct: { text: net([[m, C], [n, A]], x.ppt), note: '只寫真正反應的離子，而且原子數和電荷都平衡。' },
        wrong,
        hints: ['先把兩種鹽都拆成離子。', '離子反應式只留下真的變成沉澱的離子，其他的一直在水裡游動。', `沉澱裡的陽離子是 ${tex(C)}，陰離子是 ${tex(A)}。再看各要幾個，電荷才會抵消。`],
        steps: [{ do: `形成沉澱的是 ${tex(C)} 和 ${tex(A)}`, why: `${ruleOf(x.ppt)}。` }, { do: `配平原子數和電荷：${net([[m, C], [n, A]], x.ppt)}`, why: `正電 $${m * c.q}$、負電 $${-n * a.q}$，剛好抵消。`, skill: FORMULA }],
        seconds: 60,
      };
    }
    if (mode === 'which')
      return {
        kind: 'single',
        stem: `下列各組水溶液混合，哪一組**${x.ppt ? '會' : '不會'}**產生沉澱？`,
        correct: { text: both(x), note: x.ppt ? `會產生${x.color}的 ${tex(x.ppt)}。${ruleOf(x.ppt)}。` : `產物 ${tex(p1)} 和 ${tex(p2)} 都易溶。` },
        wrong: others.map((o) => ({ text: both(o), note: o.ppt ? `會產生${o.color}的 ${tex(o.ppt)}。${ruleOf(o.ppt)}。` : `產物 ${tex(cross(o)[0])} 和 ${tex(cross(o)[1])} 都易溶，沒有沉澱。`, mistake: 'concept' as const })),
        hints: ['每一組都交換陽離子和陰離子，寫出兩種可能的產物。', '含鈉、鉀、銨的鹽和硝酸鹽都易溶，可以先放心。', '再檢查：銀和鉛遇到氯、溴、碘；鋇和鉛遇到硫酸根；其他金屬遇到氫氧根、碳酸根、磷酸根、硫離子。'],
        steps: [{ do: `檢查 ${both(x)}：${swap}`, why: '陽離子和陰離子互換夥伴。', skill: FORMULA }, { do: x.ppt ? `${tex(x.ppt)} 難溶，所以是 ${both(x)}` : `兩種都易溶，所以是 ${both(x)}`, why: x.ppt ? `${ruleOf(x.ppt)}。` : `${ruleOf(p1)}；${ruleOf(p2)}。` }],
        seconds: 60,
      };
    const other = p1 === x.ppt ? p2 : p1;
    return {
      kind: 'single',
      stem: `把 ${both(x)} 的水溶液混合，會不會產生沉澱？如果會，沉澱是什麼？`,
      correct: { text: x.ppt ? tex(x.ppt) : NONE, note: x.ppt ? `${ruleOf(x.ppt)}。${tex(x.ppt)} 是${x.color}的沉澱。` : `${tex(p1)} 和 ${tex(p2)} 都易溶。` },
      wrong: [
        { text: x.ppt ? tex(other) : tex(p2), note: `${ruleOf(x.ppt ? other : p2)}，會留在水裡。`, mistake: 'concept' },
        { text: x.ppt ? NONE : tex(p1), note: x.ppt ? `${ruleOf(x.ppt)}，所以會產生沉澱。` : `${ruleOf(p1)}，會留在水裡。`, mistake: 'concept' },
        { text: tex(x.a), note: '它本來就溶在水裡，混合後離子換了夥伴。', mistake: 'concept' },
      ],
      hints: ['把兩種鹽拆成離子，再交換夥伴。', '含鈉、鉀、銨的鹽和硝酸鹽都易溶，先把它們刪掉。', `交換後的兩種產物，一個是 ${tex(other)}。再判斷另一個溶不溶。`].map((h, i) => (i === 2 && !x.ppt ? '交換後的兩種產物，各自對照溶解的規則。' : h)) as [string, string, string],
      steps: [{ do: swap, why: '陽離子和陰離子互換夥伴。', skill: FORMULA }, { do: x.ppt ? `難溶的是 ${tex(x.ppt)}` : `兩種都易溶，${NONE}`, why: x.ppt ? `${ruleOf(x.ppt)}。` : `${ruleOf(p1)}；${ruleOf(p2)}。` }],
      seconds: 45,
    };
  },
  judge(p, candidate) {
    const falls = (x: AqRow): string[] => cross(x).filter((f) => !dissolves(...ions(f)));
    if (p.mode === 'which') {
      const c = [p.x, ...p.others].find((o) => both(o) === candidate);
      return !!c && (falls(c).length > 0) === (p.x.ppt !== '');
    }
    if (p.mode === 'what') return falls(p.x).length === 0 ? candidate === NONE : falls(p.x).includes(untex(candidate));
    // 離子反應式：左邊兩個都是離子、電荷合計為 0、原子數和難溶的產物一樣。
    const [l, r] = untex(candidate.replace(/\^\{([^}]*)\}/g, '^<$1>')).split(/\\rightarrow\s*/) as [string, string];
    const sum: Record<string, number> = {};
    let q = 0;
    for (const part of l.split(/(?<!\^<\d?)\+(?!>)/)) {
      const m = /^(\d*)([^^]+)(?:\^<(\d?)([+-])>)?$/.exec(part);
      if (!m || !m[4]) return false;
      const k = Number(m[1] || 1);
      q += k * Number(m[3] || 1) * (m[4] === '+' ? 1 : -1);
      for (const [e, n] of Object.entries(atomsOf(m[2]!))) sum[e] = (sum[e] ?? 0) + k * n;
    }
    const want = atomsOf(r);
    return q === 0 && falls(p.x).includes(r) && Object.keys({ ...sum, ...want }).every((e) => sum[e] === want[e]);
  },
});

type Kind = 'comb' | 'decomp' | 'single' | 'double';
interface RxRow extends TableRow {
  l: string;
  r: string;
  type: Kind;
  redox: boolean;
  why: string;
}
const KIND: Record<Kind, string> = { comb: '化合', decomp: '分解', single: '取代', double: '複分解' };
const KINDS = Object.keys(KIND) as Kind[];
const ABOUT: Record<Kind, string> = { comb: '好幾種變成一種', decomp: '一種變成好幾種', single: '單質把化合物裡的一種元素換出來', double: '兩種化合物交換成分' };
const show = (x: RxRow): string => rxTex(x.l, x.r);
interface RT {
  mode: 'type' | 'pick' | 'redox' | 'none';
  x: RxRow;
  others: RxRow[];
}
const type = defineGenerator<RT, RxRow>({
  skill: SKILL,
  family: 'type',
  version: 1,
  source: 'table',
  table: 'reaction-types',
  draw(r, level, rows) {
    const x = r.pick(rows);
    if (level === 1) return { mode: 'type', x, others: [] };
    if (level === 2) return { mode: 'pick', x, others: KINDS.filter((k) => k !== x.type).map((k) => r.pick(rows.filter((y) => y.type === k))) };
    return { mode: x.redox ? 'redox' : 'none', x, others: some(r, rows.filter((y) => y.redox !== x.redox), 3) };
  },
  fallback: (_level, rows) => ({ mode: 'type', x: rows[0]!, others: [] }),
  build({ mode, x, others }) {
    if (mode === 'type')
      return {
        kind: 'single',
        stem: `${show(x)}\n\n這個反應屬於哪一類：化合、分解、取代，還是複分解？`,
        correct: { text: KIND[x.type], note: x.why },
        wrong: KINDS.filter((k) => k !== x.type).map((k) => ({ text: KIND[k], note: `${KIND[k]}是${ABOUT[k]}。${x.why}`, mistake: 'concept' as const })),
        hints: ['先數反應物有幾種、生成物有幾種。', '再看有沒有單質（只有一種元素的物質）。', `這裡反應物有 $${sideOf(x.l).length}$ 種，生成物有 $${sideOf(x.r).length}$ 種。`],
        steps: [{ do: `反應物 $${sideOf(x.l).length}$ 種，生成物 $${sideOf(x.r).length}$ 種`, why: '種類的變化是最快的線索。' }, { do: `屬於${KIND[x.type]}反應`, why: `${ABOUT[x.type]}。${x.why}` }],
        seconds: 30,
      };
    if (mode === 'pick')
      return {
        kind: 'single',
        stem: `下列哪一個是**${KIND[x.type]}**反應？`,
        correct: { text: show(x), note: x.why },
        wrong: others.map((o) => ({ text: show(o), note: `這是${KIND[o.type]}反應：${o.why}`, mistake: 'concept' as const })),
        hints: ['一個一個數：箭頭左邊幾種、右邊幾種。', `${KIND[x.type]}的意思是：${ABOUT[x.type]}。`, '左右都是兩種時，有單質的和沒有單質的，屬於不同的類型。'],
        steps: [{ do: `${KIND[x.type]}是${ABOUT[x.type]}`, why: '先記住這一類的樣子，再去比對。' }, { do: `符合的是 ${show(x)}`, why: x.why }],
        seconds: 45,
      };
    const red = mode === 'redox';
    return {
      kind: 'single',
      stem: `下列哪一個**${red ? '是' : '不是'}**氧化還原反應？`,
      correct: { text: show(x), note: red ? `有單質參加或生成，它的氧化數從 $0$ 變成別的數，或反過來。` : `每一種元素的氧化數，反應前後都相同。` },
      wrong: others.map((o) => ({ text: show(o), note: o.redox ? '有單質參加或生成，氧化數一定改變，所以是氧化還原反應。' : '每一種元素的氧化數，反應前後都相同，所以不是。', mistake: 'concept' as const, skill: sid('f.chem.redox') })),
      hints: ['氧化還原反應裡，一定有元素的氧化數改變。', '單質裡的元素，氧化數是 $0$；在化合物裡通常不是 $0$。', '先找每個反應式裡有沒有單質，例如 $\\mathrm{O_2}$、$\\mathrm{H_2}$、金屬。'],
      steps: [{ do: '看每個反應式有沒有單質出現或消失', why: '單質變成化合物，或化合物變成單質，氧化數都會改變。', skill: sid('f.chem.redox') }, { do: `${red ? '有氧化數改變' : '沒有氧化數改變'}的是 ${show(x)}`, why: x.why }],
      seconds: 60,
    };
  },
  judge(p, candidate) {
    const alone = (s: string): number => sideOf(s).filter((x) => Object.keys(atomsOf(x.f)).length === 1).length;
    const kind = (x: RxRow): Kind => (sideOf(x.l).length === 1 ? 'decomp' : sideOf(x.r).length === 1 ? 'comb' : alone(x.l) === 1 && alone(x.r) === 1 ? 'single' : 'double');
    const redox = (x: RxRow): boolean => alone(x.l) + alone(x.r) > 0;
    if (p.mode === 'type') return candidate === KIND[kind(p.x)];
    const c = [p.x, ...p.others].find((o) => show(o) === candidate);
    return !!c && (p.mode === 'pick' ? kind(c) === p.x.type : redox(c) === (p.mode === 'redox'));
  },
});
export const REACTIONS: readonly GeneratorSpec[] = [precipitate, type];
