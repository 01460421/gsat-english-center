/** f.chem.organic-naming 有機化合物的命名與分類。judge 直接讀示性式，自己算出名稱、類別與分子式。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { some } from './kit';
import { atomsOf } from './util';

const SKILL = sid('f.chem.organic-naming');
type Cls = 'alkane' | 'alkene' | 'alkyne' | 'alcohol' | 'ether' | 'aldehyde' | 'ketone' | 'acid' | 'ester' | 'amine' | 'amide';
interface OrgRow extends TableRow {
  f: string;
  name: string;
  cls: Cls;
  tier: number;
  wrong: { t: string; note: string }[];
}
const CLS: Record<Cls, { name: string; group: string; about: string }> = {
  alkane: { name: '烷', group: '只有碳碳單鍵', about: '只有碳和氫，碳碳之間都是單鍵' },
  alkene: { name: '烯', group: '$\\mathrm{C=C}$', about: '有一個碳碳雙鍵' },
  alkyne: { name: '炔', group: '$\\mathrm{C\\equiv C}$', about: '有一個碳碳參鍵' },
  alcohol: { name: '醇', group: '$\\mathrm{-OH}$', about: '碳上接著 $\\mathrm{OH}$' },
  ether: { name: '醚', group: '$\\mathrm{-O-}$', about: '氧夾在兩個碳中間' },
  aldehyde: { name: '醛', group: '$\\mathrm{-CHO}$', about: '最旁邊的碳以雙鍵接氧，還接著一個氫' },
  ketone: { name: '酮', group: '$\\mathrm{-CO-}$', about: '以雙鍵接氧的碳，兩邊都接碳' },
  acid: { name: '羧酸', group: '$\\mathrm{-COOH}$', about: '有 $\\mathrm{COOH}$' },
  ester: { name: '酯', group: '$\\mathrm{-COO-}$', about: '$\\mathrm{COO}$ 的兩邊都接碳（甲酸酯的一邊是氫）' },
  amine: { name: '胺', group: '$\\mathrm{-NH_2}$', about: '氮接在碳上，旁邊沒有 $\\mathrm{C=O}$' },
  amide: { name: '醯胺', group: '$\\mathrm{-CONH_2}$', about: '氮接在 $\\mathrm{C=O}$ 的碳上' },
};
const F = (f: string): string => `$\\mathrm{${f.replace(/([A-Za-z)])(\d+)/g, '$1_$2').replace(/≡/g, '\\equiv ')}}$`;
const NUM = ['', '甲', '乙', '丙', '丁', '戊', '己', '庚', '辛'];

/** 只看示性式判斷類別。 */
function classOf(f: string): Cls {
  if (f.includes('≡')) return 'alkyne';
  if (f.includes('=')) return 'alkene';
  if (/CONH2$/.test(f)) return 'amide';
  if (/NH2$/.test(f)) return 'amine';
  if (/COOH$/.test(f)) return 'acid';
  if (/COO/.test(f)) return 'ester';
  if (/CHO$/.test(f)) return 'aldehyde';
  if (/OH/.test(f)) return 'alcohol';
  if (/CO/.test(f)) return 'ketone';
  return f.includes('O') ? 'ether' : 'alkane';
}
/** 只看示性式算出名稱。 */
function nameOf(f: string): string {
  const cls = classOf(f);
  const C = atomsOf(f.replace(/[=≡]/g, '')).C!;
  // 主鏈上的碳與各自的支鏈。
  const chain = [...f.replace(/[=≡]/g, '').matchAll(/C(?:H\d?)?((?:\([^)]*\)\d?)*)/g)].filter((m) => m[0] !== '').map((m) => m[1]!);
  const low = (at: number[], n: number): number[] => {
    const back = at.map((x) => n + 1 - x).sort((a, b) => a - b);
    return at.join() <= back.join() ? at : back;
  };
  if (cls === 'alkane') {
    const at = chain.flatMap((b, i) => Array.from({ length: [...b.matchAll(/\(CH3\)(\d?)/g)].reduce((s, m) => s + Number(m[1] || 1), 0) }, () => i + 1));
    const pos = low(at, chain.length);
    return `${pos.length ? `${pos.join(',')}-${pos.length === 2 ? '二' : ''}甲基` : ''}${NUM[chain.length]}烷`;
  }
  if (cls === 'alkene' || cls === 'alkyne') {
    const before = (f.split(/[=≡]/)[0]!.match(/C/g) ?? []).length;
    const p = Math.min(before, C - before);
    return `${C >= 4 ? `${p}-` : ''}${NUM[C]}${cls === 'alkene' ? '烯' : '炔'}`;
  }
  if (cls === 'alcohol') {
    const at = f.includes('(OH)') ? (f.split('(OH)')[0]!.match(/C/g) ?? []).length : C;
    return `${C >= 3 ? `${Math.min(at, C + 1 - at)}-` : ''}${NUM[C]}醇`;
  }
  if (cls === 'ether') return `${NUM[C / 2]}醚`;
  if (cls === 'ester') {
    const [a, b] = f.split('COO') as [string, string];
    const n = (s: string): number => (s.match(/C/g) ?? []).length;
    return `${NUM[n(a) + 1]}酸${NUM[n(b)]}酯`;
  }
  return `${NUM[C]}${{ aldehyde: '醛', ketone: '酮', acid: '酸', amine: '胺', amide: '醯胺' }[cls as 'acid']}`;
}
const total = (f: string): string => Object.entries(atomsOf(f.replace(/[=≡]/g, ''))).sort().map(([e, n]) => e + n).join('');
const mol = (f: string): string => {
  const a = atomsOf(f.replace(/[=≡]/g, ''));
  return `$\\mathrm{${['C', 'H', 'N', 'O'].filter((e) => a[e]).map((e) => (a[e] === 1 ? e : `${e}_{${a[e]}}`)).join('')}}$`;
};
const lead = (x: OrgRow): string => `官能基：${CLS[x.cls].about}`;

interface Name {
  mode: 'name' | 'draw';
  x: OrgRow;
  others: OrgRow[];
}
const nameIt = defineGenerator<Name, OrgRow>({
  skill: SKILL,
  family: 'name-compound',
  version: 1,
  source: 'table',
  table: 'organic',
  draw(r, level, rows) {
    const x = r.pick(rows.filter((y) => y.tier === level));
    if (r.next() < 0.5) return { mode: 'name', x, others: [] };
    const C = (y: OrgRow): number => atomsOf(y.f.replace(/[=≡]/g, '')).C!;
    const near = rows.filter((y) => y !== x && y.tier <= level && (y.cls === x.cls || Math.abs(C(y) - C(x)) <= 1) && (level < 3 || y.cls === x.cls || C(y) === C(x)));
    return near.length >= 3 ? { mode: 'draw', x, others: some(r, near, 3) } : null;
  },
  fallback: (level, rows) => ({ mode: 'name', x: rows.find((y) => y.tier === level)!, others: [] }),
  build({ mode, x, others }, level) {
    const branch = x.cls === 'alkane' && /\(/.test(x.f);
    const rule = branch ? '先找最長的碳鏈，再從離支鏈近的一端編號' : '先找官能基決定字尾，再數碳的個數';
    const steps = [
      { do: branch ? '找最長的連續碳鏈，數它有幾個碳' : lead(x), why: branch ? '主鏈決定最後的「某烷」，支鏈寫在前面。' : '官能基決定名稱最後一個字。' },
      { do: `${rule}，名稱是**${x.name}**，示性式是 ${F(x.f)}`, why: branch ? '位置的數字要最小；一樣的支鏈有兩個，寫「二」，兩個位置都要寫。' : x.cls === 'ester' ? '酯的名稱是「某酸某酯」：含 $\\mathrm{C=O}$ 的那一邊是酸，另一邊是醇。' : '甲、乙、丙、丁、戊依序代表 $1$ 到 $5$ 個碳。官能基裡的碳也要算。' },
    ];
    const hints: [string, string, string] = [branch ? '先找最長的連續碳鏈，不一定全部的碳都在上面。' : '先圈出官能基。', branch ? '從離支鏈近的那一端開始編號。' : `甲、乙、丙、丁、戊代表 $1$、$2$、$3$、$4$、$5$ 個碳。`, branch ? '一樣的支鏈有兩個時，要寫「二」，而且兩個位置都要寫。' : `這個化合物的特徵：${CLS[x.cls].about}。`];
    if (mode === 'name')
      return { kind: 'single', stem: `${F(x.f)} 的名稱是什麼？`, correct: { text: x.name, note: branch ? `主鏈與編號都對。` : `${CLS[x.cls].about}，碳數也對。` }, wrong: x.wrong.map((w) => ({ text: w.t, note: w.note.replace(/NH₂/g, '$\\mathrm{NH_2}$'), mistake: 'concept' as const })), hints, steps, seconds: level === 3 ? 60 : 35 };
    return {
      kind: 'single',
      stem: `**${x.name}**的示性式是哪一個？`,
      correct: { text: F(x.f), note: `${CLS[x.cls].about}，碳數也對。` },
      wrong: others.map((o) => ({ text: F(o.f), note: `這是${o.name}。`, mistake: 'concept' as const })),
      hints: [branch ? '名稱最後的「某烷」告訴你主鏈有幾個碳。' : '名稱的最後一個字，告訴你官能基是什麼。', '甲、乙、丙、丁、戊代表 $1$、$2$、$3$、$4$、$5$ 個碳。', branch ? '前面的數字是支鏈的位置，把甲基 $\\mathrm{CH_3}$ 接上去。' : `要找的特徵：${CLS[x.cls].about}。`],
      steps,
      seconds: level === 3 ? 60 : 40,
    };
  },
  judge: (p, candidate) => (p.mode === 'name' ? candidate === nameOf(p.x.f) : nameOf(candidate.replace(/\$|\\mathrm|[{}_]/g, '').replace(/\\equiv\s*/g, '≡')) === p.x.name),
});

interface Kind {
  mode: 'which' | 'pick' | 'isomer';
  x: OrgRow;
  y: OrgRow | null;
  others: OrgRow[];
  alt: Cls[];
}
const kindOf = defineGenerator<Kind, OrgRow>({
  skill: SKILL,
  family: 'class',
  version: 1,
  source: 'table',
  table: 'organic',
  draw(r, level, rows) {
    if (level === 3) {
      const x = r.pick(rows.filter((a) => a.tier >= 2));
      const same = rows.filter((a) => a !== x && total(a.f) === total(x.f));
      const other = rows.filter((a) => total(a.f) !== total(x.f) && Math.abs(atomsOf(a.f).C! - atomsOf(x.f).C!) <= 2);
      return same.length ? { mode: 'isomer', x, y: r.pick(same), others: some(r, other, 3), alt: [] } : null;
    }
    const pool = rows.filter((a) => a.tier <= level);
    const x = r.pick(pool);
    if (r.next() < 0.5) {
      const alt = some(r, Object.keys(CLS) as Cls[], 11).filter((c) => c !== x.cls && !(x.cls === 'amide' && c === 'amine')).slice(0, 3);
      return { mode: 'which', x, y: null, others: [], alt };
    }
    return { mode: 'pick', x, y: null, others: some(r, pool.filter((a) => a.cls !== x.cls), 3), alt: [] };
  },
  fallback: (_level, rows) => ({ mode: 'which', x: rows.find((a) => a.id === 'etoh')!, y: null, others: [], alt: ['acid', 'ether', 'aldehyde'] }),
  build(p, level) {
    const { x } = p;
    const C = CLS[x.cls];
    if (p.mode === 'isomer') {
      const y = p.y!;
      return {
        kind: 'single',
        stem: `下列哪一個和**${x.name}** ${F(x.f)} 互為同分異構物？`,
        correct: { text: `${y.name} ${F(y.f)}`, note: `兩個的分子式都是 ${mol(x.f)}，但原子連接的方式不同。` },
        wrong: p.others.map((o) => ({ text: `${o.name} ${F(o.f)}`, note: `它的分子式是 ${mol(o.f)}，和題目的 ${mol(x.f)} 不同。`, mistake: 'concept' as const })),
        hints: ['同分異構物：分子式相同，結構不同。', '把示性式裡的 $\\mathrm{C}$、$\\mathrm{H}$、$\\mathrm{O}$、$\\mathrm{N}$ 各數一次。官能基可以不同。', `題目這個化合物的分子式是 ${mol(x.f)}。`],
        steps: [{ do: `${x.name}的分子式：${mol(x.f)}`, why: '把每一段的原子加起來。', skill: sid('f.chem.formula') }, { do: `分子式一樣的是 ${y.name} ${F(y.f)}`, why: '結構不同、分子式相同，就是同分異構物。' }],
        seconds: 70,
      };
    }
    if (p.mode === 'which')
      return {
        kind: 'single',
        stem: `${F(x.f)} 屬於哪一類有機化合物？`,
        correct: { text: C.name, note: `${C.about}。` },
        wrong: p.alt.map((c) => ({ text: CLS[c].name, note: `${CLS[c].name}類的特徵是：${CLS[c].about}。`, mistake: 'concept' as const })),
        hints: ['先看有沒有碳、氫以外的原子。', '有氧：看氧接在哪裡、有幾個。只有碳和氫：看碳碳之間是單鍵、雙鍵還是參鍵。', `這個化合物的特徵是：${C.about}。`],
        steps: [{ do: `找出官能基：${C.group}`, why: `${C.about}。` }, { do: `所以是${C.name}類`, why: '同一類化合物有相同的官能基，性質也相似。' }],
        seconds: level === 1 ? 25 : 35,
      };
    return {
      kind: 'single',
      stem: `下列哪一個屬於**${C.name}**類？`,
      correct: { text: F(x.f), note: `${C.about}。它是${x.name}。` },
      wrong: p.others.map((o) => ({ text: F(o.f), note: `它是${o.name}，屬於${CLS[o.cls].name}類：${CLS[o.cls].about}。`, mistake: 'concept' as const })),
      hints: ['先想這一類的官能基長什麼樣子。', `${C.name}類的特徵：${C.about}。`, '一個一個看：氧或氮接在哪裡？碳碳之間是什麼鍵？'],
      steps: [{ do: `${C.name}類的官能基是 ${C.group}`, why: `${C.about}。` }, { do: `符合的是 ${F(x.f)}`, why: `它的名稱是${x.name}。` }],
      seconds: level === 1 ? 30 : 40,
    };
  },
  judge(p, candidate) {
    const raw = candidate.replace(/^[^$]*/, '').replace(/\$|\\mathrm|[{}_]/g, '').replace(/\\equiv\s*/g, '≡').trim();
    if (p.mode === 'which') return candidate === CLS[classOf(p.x.f)].name;
    return p.mode === 'pick' ? classOf(raw) === p.x.cls : total(raw) === total(p.x.f) && raw !== p.x.f;
  },
});
export const ORGANIC_NAMING: readonly GeneratorSpec[] = [nameIt, kindOf];
