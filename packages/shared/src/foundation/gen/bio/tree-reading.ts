/**
 * f.bio.tree-reading 看懂分類與親緣關係樹。動物的分類來自臺灣物種名錄。
 * DNA 的差異數是假設的數字，但大小順序一定和分類一致。
 */
import { defineGenerator, type GeneratorSpec, type Rand } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';

const SKILL = sid('f.bio.tree-reading');
interface Animal extends TableRow {
  name: string;
  klass: string;
  order: string;
  family: string;
  genus: string;
}
const RANKS = ['klass', 'order', 'family'] as const;
const ZH = { klass: '綱', order: '目', family: '科' } as const;
/** 相同的階層有幾層：0 只同門、1 同綱、2 同目、3 同科。 */
const share = (a: Animal, b: Animal): number => {
  let n = 0;
  for (const r of RANKS) if (a[r] === b[r]) n++;
    else break;
  return n;
};
const line = (a: Animal): string => `- ${a.name}：${a.klass}、${a.order}、${a.family}`;
const common = (a: Animal, b: Animal): string => {
  const n = share(a, b);
  return n === 0 ? '只有同門' : n === 3 ? `同科（${a.family}）` : `同${ZH[RANKS[n - 1]!]}（${a[RANKS[n - 1]!]}），不同${ZH[RANKS[n]!]}`;
};
/** 抽一個主角和三個親緣遠近都不同（或第 1 級只要有唯一最近）的動物。 */
function drawKin(r: Rand, rows: readonly Animal[], strict: boolean): { me: Animal; kin: Animal[] } | null {
  const me = r.pick(rows);
  const rest = r.shuffle(rows.filter((x) => x.id !== me.id));
  const kin: Animal[] = [];
  for (const x of rest) if (kin.length < 3 && (strict ? !kin.some((k) => share(me, k) === share(me, x)) : !kin.some((k) => k.family === x.family))) kin.push(x);
  if (kin.length < 3) return null;
  kin.sort((a, b) => share(me, b) - share(me, a));
  return share(me, kin[0]!) > share(me, kin[1]!) ? { me, kin } : null;
}
interface Near { me: Animal; kin: Animal[]; mode: 'near' | 'rank' | 'order' }
const near = defineGenerator<Near, Animal>({
  skill: SKILL,
  family: 'closest-kin',
  version: 1,
  source: 'table',
  table: 'tw-animals',
  draw(r, level, rows) {
    if (level === 2) {
      const me = r.pick(rows);
      const mate = r.pick(rows.filter((x) => x.id !== me.id));
      return share(me, mate) === 0 && r.next() < 0.7 ? null : { me, kin: [mate], mode: 'rank' };
    }
    const d = drawKin(r, rows, level === 3);
    return d && { ...d, mode: level === 1 ? 'near' : 'order' };
  },
  fallback(level, rows) {
    const at = (id: string): Animal => rows.find((x) => x.id === id)!;
    const me = at('leopard-cat');
    return level === 2 ? { me, kin: [at('bear')], mode: 'rank' } : { me, kin: [at('clouded'), at('bear'), at('macaque')], mode: level === 1 ? 'near' : 'order' };
  },
  build(p) {
    const { me, kin } = p;
    if (p.mode === 'rank') {
      const mate = kin[0]!;
      const n = share(me, mate);
      const levels = ['門', '綱', '目', '科'];
      const about = ['最大的一群，範圍最廣。', '比門小，比目大。', '比綱小，比科大。', '這四個裡範圍最小。'];
      return {
        kind: 'single',
        stem: `兩種臺灣的動物都屬於脊索動物門：\n\n${line(me)}\n${line(mate)}\n\n牠們共同所屬的**最小**分類階層是哪一個？`,
        correct: { text: levels[n]!, note: `${common(me, mate)}。${about[n]!}` },
        wrong: levels.map((t, i) => ({ text: t, note: i > n ? `牠們不同${t}（${me[RANKS[i - 1]!]}與${mate[RANKS[i - 1]!]}）。` : `牠們雖然同${t}，但還有更小的共同階層。`, mistake: i > n ? ('misread' as const) : ('concept' as const) })).filter((w) => w.text !== levels[n]),
        hints: ['階層由大到小是：界、門、綱、目、科、屬、種。', '由大往小一格一格比，看到哪一格開始不一樣。', '最後一個相同的階層，就是範圍最小的共同階層。'],
        steps: [
          { do: '由大到小比：先比綱，再比目，最後比科', why: '上面的階層不同，下面就一定不同。' },
          { do: `比的結果：${common(me, mate)}`, why: n === 3 ? '三層都相同。' : `到${ZH[RANKS[n]!]}開始不同，就停在前一層。` },
          { do: `最小的共同階層是 **${levels[n]!}**`, why: about[n] },
        ],
        seconds: 45,
      };
    }
    const list = [...kin].sort((a, b) => (a.id < b.id ? -1 : 1));
    if (p.mode === 'near') {
      const good = kin[0]!;
      return {
        kind: 'single',
        stem: `下面是幾種臺灣動物的分類：\n\n${[me, ...list].map(line).join('\n')}\n\n只看分類，和**${me.name}**親緣關係最近的是哪一種？`,
        correct: { text: good.name, note: `和${me.name}${common(me, good)}，相同的階層最多。` },
        wrong: kin.slice(1).map((k) => ({ text: k.name, note: `和${me.name}${common(me, k)}，相同的階層比較少。`, mistake: 'misread' as const })).concat([{ text: '三種一樣近', note: '牠們雖然同屬脊索動物門，但相同的階層數不一樣。', mistake: 'misread' as const }]),
        hints: ['看哪一種和牠相同的階層最多。', '由大到小比：先看綱，綱相同再看目，再看科。', `先看${me.name}是哪一綱：${me.klass}。不同綱的先刪掉。`],
        steps: [
          { do: `${me.name}是${me.klass}、${me.order}、${me.family}`, why: '這是比較的標準。' },
          { do: kin.map((k) => `${k.name}${common(me, k)}`).join('；'), why: '相同的階層越小，親緣越近。' },
          { do: `最近的是 **${good.name}**`, why: `${common(me, good)}。` },
        ],
        seconds: 40,
      };
    }
    return {
      kind: 'order',
      stem: `下面是幾種臺灣動物的分類：\n\n${[me, ...list].map(line).join('\n')}\n\n只看分類，把其他三種按照和**${me.name}**的親緣關係，由近到遠排列。`,
      entries: kin.map((k) => k.name),
      hints: ['相同的階層越多，親緣越近。', '先找同科的，再找同目的，再找同綱的。', `${me.name}是${me.klass}、${me.order}、${me.family}，一種一種比到不相同為止。`],
      steps: [...kin.map((k) => ({ do: `${k.name}：${common(me, k)}`, why: `和${me.name}比，由綱、目、科一層一層往下看。` })), { do: `由近到遠：${kin.map((k) => k.name).join(' → ')}`, why: '共同的階層越小，表示越晚才分開。' }],
      seconds: 60,
    };
  },
  // 從分類重新數「相同的階層」；和 build 的排序無關。
  judge(p, candidate) {
    const depth = (k: Animal): number => (k.family === p.me.family ? 3 : k.order === p.me.order ? 2 : k.klass === p.me.klass ? 1 : 0);
    if (p.mode === 'rank') return ['門', '綱', '目', '科'][depth(p.kin[0]!)] === candidate;
    const by = (name: string): number => depth(p.kin.find((k) => k.name === name)!);
    if (p.mode === 'near') return p.kin.some((k) => k.name === candidate) && p.kin.every((k) => k.name === candidate || depth(k) < by(candidate));
    const d = candidate.split('|').map(by);
    return d.length === 3 && d[0]! > d[1]! && d[1]! > d[2]!;
  },
});

/** 三種動物的 DNA 差異數：a、b 最近，c 較遠；第 3 級再加更遠的 d。 */
interface Dna { list: Animal[]; diff: number[][]; seed: number[] }
const tree = (l: readonly Animal[]): string => (l.length === 3 ? `${l[0]!.name}和${l[1]!.name}先合成一組，再和${l[2]!.name}相接` : `${l[0]!.name}和${l[1]!.name}先合成一組，接著是${l[2]!.name}，最外面是${l[3]!.name}`);
const dna = defineGenerator<Dna, Animal>({
  skill: SKILL,
  family: 'dna-difference',
  version: 1,
  source: 'table',
  table: 'tw-animals',
  draw(r, level, rows) {
    const d = drawKin(r, rows, true);
    if (!d) return null;
    const list = level === 3 ? [d.me, ...d.kin] : [d.me, d.kin[0]!, d.kin[1]!];
    // 分得越早，差異越多。每一層給一個範圍，不重疊。
    const base = [r.int(3, 9), r.int(18, 28), r.int(42, 58)];
    const n = list.length;
    const diff = Array.from({ length: n }, () => Array<number>(n).fill(0));
    for (let j = 1; j < n; j++) for (let i = 0; i < j; i++) diff[i]![j] = diff[j]![i] = base[j - 1]! + r.int(-1, 2);
    return { list, diff, seed: r.shuffle(list.map((_, i) => i)) };
  },
  fallback(level, rows) {
    const at = (id: string): Animal => rows.find((x) => x.id === id)!;
    const list = [at('leopard-cat'), at('clouded'), at('bear'), ...(level === 3 ? [at('macaque')] : [])];
    const b = [6, 22, 48];
    return { list, diff: list.map((_, i) => list.map((__, j) => (i === j ? 0 : b[Math.max(i, j) - 1]!))), seed: list.map((_, i) => i) };
  },
  build(p, level) {
    const { list } = p;
    const pairs = p.seed.flatMap((i, a) => p.seed.slice(a + 1).map((j) => [i, j] as const));
    const table = pairs.map(([i, j]) => `- ${list[i]!.name}與${list[j]!.name}：${p.diff[i]![j]} 處不同`).join('\n');
    const head = `比對${list.length === 3 ? '三' : '四'}種動物同一段 DNA（假設的數據）：\n\n${table}`;
    const [a, b, c] = [list[0]!, list[1]!, list[2]!];
    const small = p.diff[0]![1]!;
    const same = { do: `差異最少的是${a.name}與${b.name}，只有 $${small}$ 處`, why: '分開的時間越短，累積的差異越少。' };
    if (level === 1) {
      const name = (x: Animal, y: Animal): string => `${x.name}與${y.name}`;
      return {
        kind: 'single',
        stem: `${head}\n\n哪兩種的親緣關係最近？`,
        correct: { text: name(a, b), note: `只有 $${small}$ 處不同，是最少的。` },
        wrong: [
          { text: name(a, c), note: `有 $${p.diff[0]![2]}$ 處不同，不是最少。`, mistake: 'misread' },
          { text: name(b, c), note: `有 $${p.diff[1]![2]}$ 處不同，不是最少。`, mistake: 'misread' },
          { text: '三種一樣近', note: '三組的差異數不同，親緣也就不同。', mistake: 'misread' },
        ],
        hints: ['差異多，表示近還是遠？', '從共同祖先分開越久，DNA 的差異就累積越多。', '在三個數字裡找最小的那一個。'],
        steps: [same, { do: `所以最近的是 **${name(a, b)}**`, why: '另外兩組的差異都多很多。' }],
        seconds: 35,
      };
    }
    const wrongTrees: Array<[Animal[], string]> =
      level === 2
        ? [[[a, c, b], `${a.name}與${c.name}差了 $${p.diff[0]![2]}$ 處，不是最近的一對。`], [[b, c, a], `${b.name}與${c.name}差了 $${p.diff[1]![2]}$ 處，不是最近的一對。`]]
        : [
            [[a, b, list[3]!, c], `${list[3]!.name}和大家的差異最多，應該在最外面。`],
            [[a, c, b, list[3]!], `${a.name}與${b.name}的差異才是最少的，要先合成一組。`],
            [[c, list[3]!, a, b], `順序反了：先合成一組的應該是差異最少的兩種。`],
          ];
    return {
      kind: 'single',
      stem: `${head}\n\n依照這些數據畫親緣關係樹，哪一種畫法最合理？`,
      correct: { text: tree(list), note: `${a.name}與${b.name}差異最少，最晚分開。` },
      wrong: [...wrongTrees.map(([l, note]) => ({ text: tree(l), note, mistake: 'logic' as const })), ...(level === 2 ? [{ text: '三種同時從一個點分開', note: `如果同時分開，三組的差異應該差不多，但這裡最少 $${small}$、最多 $${Math.max(p.diff[0]![2]!, p.diff[1]![2]!)}$。`, mistake: 'logic' as const }] : [])],
      hints: ['先找差異最少的一對，牠們最晚分開。', '這一對合成一組以後，再看誰和這一組的差異比較少。', `差異最少的數字是 $${small}$，找出是哪兩種。`],
      steps: [same, { do: `再看其他動物和這一組的差異：${list.slice(2).map((x, i) => `${x.name}約 $${p.diff[0]![i + 2]}$ 處`).join('，')}`, why: '差異越多，越早分開，接在越外面。' }, { do: `所以是：${tree(list)}`, why: '由差異最少的一對，一層一層往外接。' }],
      seconds: level === 2 ? 55 : 80,
    };
  },
  // 不看數字怎麼來：每次把差異最小的兩群合併，看候選的敘述是不是這個順序。
  judge(p, candidate, level) {
    const at = (i: number, j: number): number => p.diff[i]![j]!;
    const all = p.list.flatMap((_, i) => p.list.slice(i + 1).map((__, k) => [i, i + 1 + k] as const));
    const [i0, j0] = all.reduce((x, y) => (at(...y) < at(...x) ? y : x));
    if (level === 1) return candidate.includes('與') && candidate.split('與').every((n) => [p.list[i0]!.name, p.list[j0]!.name].includes(n));
    const rest = p.list.map((_, i) => i).filter((i) => i !== i0 && i !== j0).sort((x, y) => at(i0, x) + at(j0, x) - at(i0, y) - at(j0, y));
    const where = (i: number): number => candidate.indexOf(p.list[i]!.name);
    const seq = [Math.max(where(i0), where(j0)), ...rest.map(where)];
    return Math.min(where(i0), where(j0)) >= 0 && seq.every((x, k) => x >= 0 && (k === 0 || x > seq[k - 1]!));
  },
});
export const TREE_READING: readonly GeneratorSpec[] = [near, dna];
