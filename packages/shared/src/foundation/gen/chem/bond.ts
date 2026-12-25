/** f.chem.bond 化學鍵與物質的性質。judge：由組成元素是不是金屬、有沒有銨根、是不是網狀固體另外判斷。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { some } from './kit';
import { atomsOf, tex } from './util';

const SKILL = sid('f.chem.bond');
type Type = 'ionic' | 'metallic' | 'molecular' | 'network';
interface BondRow extends TableRow {
  name: string;
  f: string;
  type: Type;
  mp: number | null;
  tier: number;
  why: string;
  both?: true;
}
const KIND: Record<Type, string> = { ionic: '離子化合物', metallic: '金屬', molecular: '分子物質', network: '共價網狀固體' };
const TYPES = Object.keys(KIND) as Type[];
const FORCE: Record<Type, string> = { ionic: '陽離子和陰離子互相吸引', metallic: '金屬陽離子和會流動的電子互相吸引', molecular: '分子和分子之間的吸引力，比化學鍵弱很多', network: '所有原子用共價鍵一直連下去' };
const METALS = new Set(['Na', 'K', 'Mg', 'Ca', 'Fe', 'Cu', 'Al', 'Ag', 'Hg']);
const NETWORK = new Set(['鑽石', '石英（二氧化矽）', '碳化矽', '矽']);
const again = (b: BondRow): Type => {
  const els = Object.keys(atomsOf(b.f));
  if (NETWORK.has(b.name)) return 'network';
  if (els.every((e) => METALS.has(e))) return 'metallic';
  return els.some((e) => METALS.has(e)) || b.f.startsWith('NH4') ? 'ionic' : 'molecular';
};
const label = (b: BondRow): string => `${b.name} ${tex(b.f)}`;

interface BT {
  mode: 'type' | 'pick' | 'both';
  x: BondRow;
  others: BondRow[];
}
const bondType = defineGenerator<BT, BondRow>({
  skill: SKILL,
  family: 'bond-type',
  version: 1,
  source: 'table',
  table: 'bonds',
  draw(r, level, rows) {
    if (level === 3) {
      const x = r.pick(rows.filter((b) => b.both));
      return { mode: 'both', x, others: some(r, rows.filter((b) => !b.both && b.f !== 'HCl' && b.type !== 'network'), 3) };
    }
    const x = r.pick(rows.filter((b) => b.tier <= level + (level === 2 ? 1 : 0)));
    return level === 1 && r.next() < 0.6 ? { mode: 'type', x, others: [] } : { mode: 'pick', x, others: some(r, rows.filter((b) => b.type !== x.type && b.tier <= level + 1), 3) };
  },
  fallback: (_level, rows) => ({ mode: 'type', x: rows[0]!, others: [] }),
  build({ mode, x, others }, level) {
    if (mode === 'both')
      return {
        kind: 'single',
        stem: '下列哪一種物質**同時**含有離子鍵和共價鍵？',
        correct: { text: label(x), note: x.why },
        wrong: others.map((o) => ({ text: label(o), note: { ionic: `只有離子鍵。${o.why}`, metallic: `只有金屬鍵。${o.why}`, molecular: `只有共價鍵。${o.why}`, network: `只有共價鍵。${o.why}` }[o.type], mistake: 'concept' as const })),
        hints: ['先刪掉純金屬，再刪掉全部是非金屬的分子。', '離子鍵在陽離子和陰離子之間；共價鍵在非金屬原子之間。', '找一找哪一個含有原子團（好幾個非金屬原子連在一起、整團帶電）。'],
        steps: [{ do: `逐一看：${others.map((o) => `${o.name}是${KIND[o.type]}`).join('；')}`, why: '這三個都只有一種化學鍵。' }, { do: `${label(x)} 兩種都有`, why: x.why, skill: sid('f.chem.valence') }],
        seconds: 50,
      };
    if (mode === 'type')
      return {
        kind: 'single',
        stem: `**${label(x)}** 屬於哪一類物質：離子化合物、金屬、分子物質，還是共價網狀固體？`,
        correct: { text: KIND[x.type], note: x.why },
        wrong: TYPES.filter((t) => t !== x.type).map((t) => ({ text: KIND[t], note: `${KIND[t]}靠的是「${FORCE[t]}」。${x.why}`, mistake: 'concept' as const })),
        hints: ['先看化學式裡有哪些元素，各是金屬還是非金屬。', '金屬加非金屬多半是離子化合物；全部是非金屬多半是分子。', '全部是非金屬時，再想它是一個一個的分子，還是像鑽石那樣一直連下去。'],
        steps: [{ do: `看組成的元素：${Object.keys(atomsOf(x.f)).map((e) => `$\\mathrm{${e}}$ 是${METALS.has(e) ? '金屬' : '非金屬'}`).join('、')}`, why: '金屬容易失去電子，非金屬容易得到或共用電子。', skill: sid('f.chem.periodic') }, { do: `所以是${KIND[x.type]}`, why: x.why }],
        seconds: 30,
      };
    return {
      kind: 'single',
      stem: `下列哪一種是**${KIND[x.type]}**？`,
      correct: { text: label(x), note: x.why },
      wrong: others.map((o) => ({ text: label(o), note: `它是${KIND[o.type]}。${o.why}`, mistake: 'concept' as const })),
      hints: ['把每個化學式裡的元素分成金屬和非金屬。', `${KIND[x.type]}靠的是：${FORCE[x.type]}。`, { ionic: '找有陽離子和陰離子的那一個。', metallic: '找全部是金屬原子的那一個。', molecular: '找由非金屬組成、一個一個分開的那一個。', network: '找原子用共價鍵一直連下去、沒有單獨一小團的那一個。' }[x.type]],
      steps: [{ do: `先刪掉：${others.map((o) => `${o.name}是${KIND[o.type]}`).join('；')}`, why: '看組成的元素和粒子的排列方式。' }, { do: `剩下${label(x)}`, why: x.why }],
      seconds: level === 1 ? 30 : 40,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'type') return candidate === KIND[again(p.x)];
    const c = [p.x, ...p.others].find((b) => label(b) === candidate);
    if (!c) return false;
    if (p.mode === 'both') return again(c) === 'ionic' && Object.keys(atomsOf(c.f)).filter((e) => !METALS.has(e)).length >= 2;
    return again(c) === p.x.type;
  },
});

/** 每一類的典型性質。clue 用在題幹，不直接說出類別。 */
const FACTS: Readonly<Record<Type, readonly string[]>> = {
  ionic: ['固體時不導電，熔化後能導電', '固體時不導電，溶在水裡能導電，熔點在數百度以上', '硬但很脆，敲打會碎裂；熔化後能導電'],
  metallic: ['固體就能導電，敲打後會變形而不會碎裂', '固體和熔化後都能導電，可以抽成細線', '有光澤，固體就能導電和導熱'],
  molecular: ['熔點很低，固體和熔化後都不導電', '常溫是氣體，冷卻成液體後也不導電', '熔點不到 $150^\\circ\\mathrm{C}$，熔化後不導電'],
  network: ['非常硬，熔點超過 $1500^\\circ\\mathrm{C}$，熔化前後都幾乎不導電', '不溶於水，非常硬，熔點超過 $1500^\\circ\\mathrm{C}$，而且沒有單獨的分子'],
};
const REASON: Record<Type, string> = {
  ionic: '固體時離子固定不動；熔化或溶於水後離子可以移動，才能導電。',
  metallic: '會流動的電子在固體裡就能移動，也讓原子滑動後仍然連在一起。',
  molecular: '分子不帶電，而且分子之間的力很弱，所以不導電、熔點低。',
  network: '要破壞很多很強的共價鍵才會熔化，而且沒有能自由移動的帶電粒子。',
};
interface Prop {
  mode: 'guess' | 'why' | 'melt';
  t: Type;
  fact: number;
  els: BondRow[];
}
const property = defineGenerator<Prop, BondRow>({
  skill: SKILL,
  family: 'property',
  version: 1,
  source: 'table',
  table: 'bonds',
  draw(r, level, rows) {
    const t = r.pick(TYPES);
    const fact = r.int(0, FACTS[t].length - 1);
    if (level === 1) return { mode: r.pick(['guess', 'why'] as const), t, fact, els: [] };
    if (level === 2) {
      // 例子要真的符合描述：低熔點或液態的金屬、熔點偏高的分子、會分解的鹽不放。
      const fit = (b: BondRow): boolean => b.f !== 'Hg' && b.f !== 'Na' && b.f !== 'Si' && b.f !== 'HCl' && !(b.type === 'ionic' && b.mp === null) && b.name !== '蔗糖';
      const gas = (b: BondRow): boolean => ['CO2', 'NH3', 'CH4'].includes(b.f);
      const pool = rows.filter((b) => b.type === t && fit(b) && (t !== 'molecular' || (fact === 1 ? gas(b) : b.mp !== null)));
      const x = r.pick(pool);
      return { mode: 'guess', t, fact, els: [x, ...r.shuffle(TYPES.filter((k) => k !== t)).map((k) => r.pick(rows.filter((b) => b.type === k && fit(b))))] };
    }
    // 只放用類型就能判斷的組合：不放金屬（熔點差很多）；最高的是網狀固體、氧化鎂，或唯一的離子化合物。
    const els = some(r, rows.filter((b) => b.mp !== null && b.type !== 'metallic'), 4).sort((a, b) => b.mp! - a.mp!);
    const top = els[0]!;
    const rest = els.slice(1);
    const clear = top.f === 'MgO' ? rest.every((b) => b.type !== 'network') : rest.every((b) => b.type !== top.type && b.f !== 'MgO');
    return top.mp! - els[1]!.mp! >= 200 && rest.some((b) => b.type === 'molecular') && clear ? { mode: 'melt', t: top.type, fact: 0, els } : null;
  },
  fallback: (level, rows) => (level === 3 ? { mode: 'melt', t: 'ionic', fact: 0, els: ['mgo', 'nacl', 'h2o', 'ch4'].map((id) => rows.find((b) => b.id === id)!) } : { mode: 'guess', t: 'ionic', fact: 0, els: [] }),
  build(p, level) {
    if (p.mode === 'melt') {
      const [x, ...rest] = p.els as [BondRow, ...BondRow[]];
      return {
        kind: 'single',
        stem: '依照粒子之間的吸引力推測，下列哪一種物質的**熔點最高**？',
        correct: { text: label(x), note: `${KIND[x.type]}：${FORCE[x.type]}。${x.f === 'MgO' ? '兩種離子各帶 $2$ 單位電荷，吸引力特別強。' : ''}` },
        wrong: rest.map((o) => ({ text: label(o), note: o.type === 'molecular' ? '它是分子物質，熔化時只要拆開分子之間很弱的力，熔點低。' : o.type === 'ionic' ? (x.type === 'network' ? '離子之間的吸引力也強，但比不上每個原子都用共價鍵連起來的固體。' : `它的離子電荷比較小，吸引力不如${label(x)}。`) : `它是${KIND[o.type]}，但吸引力沒有 ${label(x)} 那麼強。`, mistake: 'concept' as const })),
        hints: ['先把每個物質分類：離子化合物、分子物質，還是共價網狀固體。', '分子物質熔化時，只要拆開分子之間的力，不用拆開共價鍵。', x.type === 'network' ? '有沒有哪一個是所有原子用共價鍵連在一起的？' : '分子先刪掉。剩下的比電荷大小：離子的電荷越大，吸引力越強。'],
        steps: [{ do: `分類：${p.els.map((b) => `${b.name}是${KIND[b.type]}`).join('、')}`, why: '不同類型，粒子之間的吸引力差很多。' }, { do: `吸引力最強的是${label(x)}`, why: `${FORCE[x.type]}${x.f === 'MgO' ? '，而且離子的電荷大' : ''}。` }],
        seconds: 50,
      };
    }
    const fact = FACTS[p.t][p.fact]!;
    if (p.mode === 'why')
      return {
        kind: 'single',
        stem: `**${KIND[p.t]}**通常有這樣的性質：${fact}。下列哪一個說明最合理？`,
        correct: { text: REASON[p.t], note: '粒子能不能移動、吸引力強不強，決定了這些性質。' },
        wrong: TYPES.filter((t) => t !== p.t).map((t) => ({ text: REASON[t], note: `這說的是${KIND[t]}。`, mistake: 'concept' as const })),
        hints: ['想一想：這種物質裡的粒子是離子、原子還是分子？', `${KIND[p.t]}裡的力量是：${FORCE[p.t]}。`, '導電要有會移動的帶電粒子；熔點高低看粒子之間的吸引力。'],
        steps: [{ do: `${KIND[p.t]}裡是：${FORCE[p.t]}`, why: '先確定是哪些粒子、靠什麼吸引。' }, { do: `所以選這個說明：${REASON[p.t]}`, why: '說明的粒子種類，要和這一類物質相符。' }],
        seconds: 40,
      };
    const useEx = p.els.length > 0;
    const [x, ...rest] = p.els as [BondRow, ...BondRow[]];
    return {
      kind: 'single',
      stem: useEx ? `某物質的性質：${fact}。它最可能是哪一種？` : `某物質的性質：${fact}。它最可能是離子化合物、金屬、分子物質，還是共價網狀固體？`,
      correct: { text: useEx ? label(x) : KIND[p.t], note: REASON[p.t] },
      wrong: useEx ? rest.map((o) => ({ text: label(o), note: `它是${KIND[o.type]}。${REASON[o.type]}`, mistake: 'concept' as const })) : TYPES.filter((t) => t !== p.t).map((t) => ({ text: KIND[t], note: REASON[t], mistake: 'concept' as const })),
      hints: ['先看導電的部分：固體時能不能導電？熔化後呢？', '能導電，代表有會移動的帶電粒子：流動的電子，或可以移動的離子。', { ionic: '熔化或溶解後才能導電，表示帶電的粒子本來被固定住。', metallic: '固體就能導電，表示裡面有會流動的電子。', molecular: '一直不導電而且熔點低，表示粒子不帶電、吸引力也弱。', network: '不導電但熔點非常高，表示原子之間全是很強的鍵。' }[p.t]],
      steps: [{ do: `由性質推粒子：${REASON[p.t]}`, why: '性質是粒子的種類和吸引力造成的。' }, { do: `所以是${KIND[p.t]}${useEx ? `，選項裡是${label(x)}` : ''}`, why: `${KIND[p.t]}：${FORCE[p.t]}。` }],
      seconds: level === 1 ? 35 : 45,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'melt') {
      const c = p.els.find((b) => label(b) === candidate);
      return !!c && p.els.every((b) => b === c || b.mp! < c.mp!);
    }
    // 由描述裡的導電與硬度反推類型。
    const f = FACTS[p.t][p.fact]!;
    const t: Type = /固體(就能|和熔化後都能)導電/.test(f) ? 'metallic' : /非常硬/.test(f) ? 'network' : /(熔化後|溶在水裡)能導電/.test(f) ? 'ionic' : 'molecular';
    if (p.mode === 'why') return candidate === REASON[t];
    return p.els.length ? p.els.some((b) => label(b) === candidate && again(b) === t) : candidate === KIND[t];
  },
});
export const BOND: readonly GeneratorSpec[] = [bondType, property];
