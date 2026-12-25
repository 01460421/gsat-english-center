/**
 * f.bio.gene 從 DNA 到蛋白質。密碼子表是標準遺傳密碼（出處寫在短課檔）。
 * 題目一律附上要用到的密碼子，不要求背表。
 */
import { defineGenerator, type GeneratorSpec, type Rand } from '../../generator';
import { q, qAdd, qEq, qMul } from '../../rational';
import type { Step } from '../../types';
import { sid } from '../util';
import { calc, level, numFamily, say } from './kit';

const SKILL = sid('f.bio.gene');
/** 胺基酸 → 密碼子；judge 用這一份正向的表，build 用反過來的表。 */
export const CODONS: Readonly<Record<string, readonly string[]>> = {
  苯丙胺酸: ['UUU', 'UUC'],
  白胺酸: ['UUA', 'UUG', 'CUU', 'CUC', 'CUA', 'CUG'],
  異白胺酸: ['AUU', 'AUC', 'AUA'],
  甲硫胺酸: ['AUG'],
  纈胺酸: ['GUU', 'GUC', 'GUA', 'GUG'],
  絲胺酸: ['UCU', 'UCC', 'UCA', 'UCG', 'AGU', 'AGC'],
  脯胺酸: ['CCU', 'CCC', 'CCA', 'CCG'],
  蘇胺酸: ['ACU', 'ACC', 'ACA', 'ACG'],
  丙胺酸: ['GCU', 'GCC', 'GCA', 'GCG'],
  酪胺酸: ['UAU', 'UAC'],
  組胺酸: ['CAU', 'CAC'],
  麩醯胺酸: ['CAA', 'CAG'],
  天門冬醯胺酸: ['AAU', 'AAC'],
  離胺酸: ['AAA', 'AAG'],
  天門冬胺酸: ['GAU', 'GAC'],
  麩胺酸: ['GAA', 'GAG'],
  半胱胺酸: ['UGU', 'UGC'],
  色胺酸: ['UGG'],
  精胺酸: ['CGU', 'CGC', 'CGA', 'CGG', 'AGA', 'AGG'],
  甘胺酸: ['GGU', 'GGC', 'GGA', 'GGG'],
  終止: ['UAA', 'UAG', 'UGA'],
};
const AMINO: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(CODONS).flatMap(([a, list]) => list.map((c) => [c, a])));
const ALL = Object.keys(AMINO);
const SENSE = ALL.filter((c) => AMINO[c] !== '終止');
const TO_RNA: Record<string, string> = { A: 'U', T: 'A', G: 'C', C: 'G' };
const TO_DNA: Record<string, string> = { A: 'T', U: 'A', G: 'C', C: 'G' };
/** judge 用：允許的配對（DNA 模板–mRNA）。 */
const PAIR_DNA_RNA = new Set(['A-U', 'T-A', 'G-C', 'C-G']);
const map = (s: string, m: Record<string, string>): string => [...s].map((c) => m[c]!).join('');
const triplets = (s: string): string[] => s.match(/.{3}/g) ?? [];
const seq = (s: string): string => triplets(s).join(' ');
const bases = (r: Rand, n: number, set: string): string => Array.from({ length: n }, () => r.pick([...set])).join('');
const NOTE = '（由左到右依序配對，不用寫方向。）';

interface Tr { src: string; mode: 'rna' | 'template' | 'anticodon' }
const lengthStep = (s: string): Step => calc('檢查長度：每三個鹼基一組', `${s.length}/3`, '配對是一個對一個，長度不會變。');
const transcribe = defineGenerator<Tr>({
  skill: SKILL,
  family: 'base-pairing',
  version: 1,
  source: 'calc',
  draw(r, l) {
    const src = bases(r, l === 1 ? 6 : 9, 'ACGT');
    // 四種鹼基都要出現，才練得到每一種配對。
    if (new Set(src).size < 4) return null;
    const mode = l === 1 ? 'rna' : l === 2 ? r.pick(['template', 'anticodon'] as const) : 'anticodon';
    // 終止密碼子沒有 tRNA 來配對，不能拿來問反密碼子。
    if (mode === 'anticodon' && triplets(map(src, TO_RNA)).some((c) => AMINO[c] === '終止')) return null;
    return { src: l === 2 ? map(src, TO_RNA) : src, mode };
  },
  fallback: (l) => (l === 1 ? { src: 'TACGGA', mode: 'rna' } : l === 2 ? { src: 'AUGGCUCAA', mode: 'template' } : { src: 'TACGGATTC', mode: 'anticodon' }),
  build(p, l) {
    const isDna = l !== 2;
    const rna = isDna ? map(p.src, TO_RNA) : p.src;
    const shown = seq(p.src);
    if (p.mode === 'rna') {
      return {
        kind: 'text',
        stem: `DNA 模板股的一段是 **${shown}**。以它為模板做出來的 mRNA 是什麼？${NOTE}`,
        accepted: [seq(rna), rna],
        traps: dedupe([seq(rna), rna], [
          { value: rna.replace(/U/g, 'T'), note: 'RNA 沒有 T，和 A 配對的是 U。', mistake: 'concept' },
          { value: p.src.replace(/T/g, 'U'), note: '直接照抄再把 T 換成 U。模板要「配對」，A 配 U、G 配 C。', mistake: 'concept' },
        ]),
        hints: ['一個一個鹼基配對，不要整段照抄。', 'G 和 C 配對；RNA 用 U 代替 T。', '模板上的 A 對到 U，T 對到 A，G 對到 C，C 對到 G。'],
        steps: [lengthStep(p.src), say(`一個一個配對，得到 **${seq(rna)}**`, 'A→U、T→A、G→C、C→G。')],
        seconds: 40,
      };
    }
    if (p.mode === 'template') {
      const dna = map(rna, TO_DNA);
      return {
        kind: 'text',
        stem: `一段 mRNA 是 **${shown}**。它是由哪一段 DNA 模板股轉錄出來的？${NOTE}`,
        accepted: [seq(dna), dna],
        traps: dedupe([seq(dna), dna], [
          { value: dna.replace(/T/g, 'U'), note: 'DNA 用 T，不用 U。', mistake: 'concept' },
          { value: rna.replace(/U/g, 'T'), note: '這是和 mRNA 序列相同的那一股（非模板股），不是模板。', mistake: 'concept' },
        ]),
        hints: ['題目從 mRNA 倒推回 DNA。', '配對的規則一樣，只是 DNA 用 T。', 'mRNA 上的 U 對到 A，A 對到 T。'],
        steps: [lengthStep(p.src), say(`倒推每一個配對，得到 **${seq(dna)}**`, 'U→A、A→T、G→C、C→G。')],
        seconds: 50,
      };
    }
    const anti = map(map(rna, TO_DNA), { A: 'A', T: 'U', G: 'G', C: 'C' });
    return {
      kind: 'text',
      stem: isDna ? `DNA 模板股的一段是 **${shown}**。轉錄成 mRNA 之後，依序來配對的三個 tRNA，反密碼子是什麼？${NOTE}` : `一段 mRNA 是 **${shown}**。依序來配對的三個 tRNA，反密碼子是什麼？${NOTE}`,
      accepted: [seq(anti), anti],
      traps: dedupe([seq(anti), anti], [
        { value: rna, note: '這是 mRNA 的密碼子。反密碼子要和它配對。', mistake: 'misread' },
        { value: anti.replace(/U/g, 'T'), note: 'tRNA 也是 RNA，用 U 不用 T。', mistake: 'concept' },
      ]),
      hints: [isDna ? '有兩步：先做出 mRNA，再和 mRNA 配對。' : 'tRNA 的反密碼子和 mRNA 的密碼子配對。', '兩段都是 RNA，所以 A 配 U、G 配 C。', `mRNA 的第一組密碼子是 ${rna.slice(0, 3)}，把它的每個鹼基配對。`],
      steps: [lengthStep(p.src), ...(isDna ? [say(`先轉錄成 mRNA：${seq(rna)}`, '模板的 A→U、T→A、G→C、C→G。')] : []), say(`再和 mRNA 配對，得到 **${seq(anti)}**`, 'A→U、U→A、G→C、C→G。')],
      seconds: isDna ? 75 : 50,
    };
  },
  // 不重做轉換：逐格檢查候選答案和題目給的是不是合法的配對。
  judge(p, candidate, l) {
    const got = candidate.toUpperCase().replace(/\s/g, '');
    if (got.length !== p.src.length) return false;
    if (p.mode === 'rna') return [...got].every((c, i) => PAIR_DNA_RNA.has(`${p.src[i]}-${c}`));
    if (p.mode === 'template') return [...got].every((c, i) => PAIR_DNA_RNA.has(`${c}-${p.src[i]}`));
    // 反密碼子：DNA 模板和反密碼子都與 mRNA 配對，所以只差 T 與 U。
    if (l === 3) return !got.includes('T') && got.replace(/U/g, 'T') === p.src;
    return [...got].every((c, i) => ['A-U', 'U-A', 'G-C', 'C-G'].includes(`${p.src[i]}-${c}`));
  },
});
/** 剛好等於正解、或互相重複的錯法拿掉。 */
function dedupe<T extends { value: string }>(good: string[], list: T[]): T[] {
  return list.filter((t, i) => !good.includes(t.value) && list.findIndex((u) => u.value === t.value) === i);
}

const chain = (codons: readonly string[]): string => codons.map((c) => AMINO[c]!).join('－');
/** 題目附的密碼子表：用到的加上幾個沒用到的，照字母排。 */
const legend = (list: readonly string[]): string => [...new Set(list)].sort().map((c) => `- ${c}：${AMINO[c]!}`).join('\n');
interface Read { codons: string[]; lead: string; tail: string; extra: string[]; dna: boolean }
const translate = defineGenerator<Read>({
  skill: SKILL,
  family: 'read-codons',
  version: 1,
  source: 'calc',
  draw(r, l) {
    const n = l === 1 ? 2 : 3;
    const inner = Array.from({ length: n }, () => r.pick(SENSE.filter((c) => c !== 'AUG')));
    // 胺基酸不重複，選項才分得開。
    if (new Set(inner.map((c) => AMINO[c])).size < n) return null;
    const stop = l === 1 ? '' : r.pick(CODONS['終止']!);
    const lead = l === 1 ? '' : bases(r, r.pick([1, 2]), 'ACGU');
    const after = l === 1 ? '' : r.pick(SENSE.filter((c) => !inner.includes(c) && c !== 'AUG'));
    const codons = ['AUG', ...inner, ...(stop && [stop])].filter(Boolean);
    // 起始位置之前不可以湊出另一個 AUG。
    if ((lead + codons.join('')).indexOf('AUG') !== lead.length) return null;
    const extra = [after, r.pick(SENSE), ...triplets(lead + codons.join(''))].filter(Boolean);
    return { codons, lead, tail: after, extra, dna: l === 3 };
  },
  fallback: (l) => (l === 1 ? { codons: ['AUG', 'GCU', 'AAA'], lead: '', tail: '', extra: ['CCU'], dna: false } : { codons: ['AUG', 'GCU', 'AAA', 'UUU', 'UAA'], lead: 'GC', tail: 'CCU', extra: ['CCU', 'GCA'], dna: l === 3 }),
  build(p, l) {
    const rna = p.lead + p.codons.join('') + p.tail;
    const real = p.codons.filter((c) => AMINO[c] !== '終止');
    const stop = p.codons.find((c) => AMINO[c] === '終止');
    const right = chain(real);
    const shift = triplets(rna).slice(0, real.length);
    const given = p.dna ? map(rna, TO_DNA) : rna;
    return {
      kind: 'single',
      stem: `${p.dna ? 'DNA 模板股的一段（從 3′ 端寫起）是' : '一段 mRNA 由左到右是'} **${given}**。${l === 1 ? '從 AUG 開始' : l === 2 ? '從第一個 AUG 開始' : '從 mRNA 的第一個 AUG 開始'}，做出來的胺基酸依序是什麼？\n\n可以用的密碼子（mRNA）：\n\n${legend([...p.codons, ...p.extra, ...shift])}`,
      correct: { text: right, note: `從 AUG 開始每三個一組：${p.codons.join('、')}。${stop ? `${stop} 是終止，不放胺基酸。` : ''}` },
      wrong: [
        { text: chain([real[0]!, ...real.slice(1).reverse()]), note: '順序反了。要照 mRNA 由左到右讀。', mistake: 'careless' as const },
        ...(p.lead && shift.every((c) => AMINO[c] !== '終止') ? [{ text: chain(shift), note: '從最左邊就開始讀了。要先找到起始密碼子 AUG。', mistake: 'concept' as const }] : []),
        ...(p.tail ? [{ text: chain([...real, p.tail]), note: `讀到終止密碼子 ${stop} 就停了，後面的不轉譯。`, mistake: 'concept' as const }] : []),
        { text: chain(real.slice(1)), note: 'AUG 不只是開始的記號，也對應甲硫胺酸，要放進去。', mistake: 'concept' as const },
        { text: chain(real.slice(0, -1)), note: '少讀了一組，後面還沒有遇到終止。', mistake: 'careless' as const },
      ],
      hints: [p.dna ? '題目給的是 DNA 模板，先做出 mRNA。' : '先在序列裡圈出 AUG。', '從 AUG 起，每三個鹼基畫一條線，不重疊也不跳過。', stop ? '一組一組查表，遇到終止就停。' : 'AUG 本身也要查表。'],
      steps: [
        ...(p.dna ? [say(`先轉錄成 mRNA：${rna}`, '模板的 A→U、T→A、G→C、C→G。')] : []),
        calc(`從 AUG 開始每三個一組，一共 ${p.codons.length} 組：${p.codons.join('、')}`, `${p.codons.length * 3}/3`, '三個鹼基是一個密碼子。'),
        say(`查表得到：**${right}**`, stop ? `${stop} 是終止密碼子，轉譯到這裡停止，不放胺基酸。` : 'AUG 對應甲硫胺酸，也是第一個胺基酸。'),
      ],
      seconds: l === 1 ? 45 : l === 2 ? 70 : 100,
    };
  },
  // 反過來查：候選的每個胺基酸，是不是真的有這個密碼子；數目也要對（終止之前全部、終止之後沒有）。
  judge(p, candidate) {
    const names = candidate.split('－');
    const rna = p.lead + p.codons.join('') + p.tail;
    const start = rna.indexOf('AUG');
    const at = (i: number): string => rna.slice(start + 3 * i, start + 3 * i + 3);
    if (!names.every((a, i) => a !== '終止' && (CODONS[a] ?? []).includes(at(i)))) return false;
    const next = at(names.length);
    return next.length < 3 || CODONS['終止']!.includes(next);
  },
});

const count = numFamily({
  skill: SKILL,
  family: 'count-bases',
  version: 1,
  levels: [
    level<{ aa: number; back: boolean }>({
      draw: (r) => ({ aa: r.int(12, 200), back: r.pick([true, false]) }),
      fallback: { aa: 50, back: false },
      ans: (p) => (p.back ? `${p.aa * 3}/3` : `${p.aa}*3`),
      stem: (p) => (p.back ? `一段 mRNA 有 $${p.aa * 3}$ 個鹼基，全部都對應到胺基酸（不含終止密碼子）。它對應幾個胺基酸？` : `要做出 $${p.aa}$ 個胺基酸，mRNA 上至少要有幾個鹼基來對應它們？（不算終止密碼子）`),
      hints: () => ['一個胺基酸對應幾個鹼基？', '三個鹼基是一個密碼子，對應一個胺基酸。', '由鹼基數到胺基酸要變少，由胺基酸到鹼基數要變多。'],
      steps: (p) => [p.back ? calc('每三個鹼基一個胺基酸', `${p.aa * 3}/3`, '三個鹼基是一個密碼子。') : calc('每個胺基酸要三個鹼基', `${p.aa}*3`, '三個鹼基是一個密碼子。')],
      traps: (p) => (p.back ? [[`${p.aa * 3}*3`, '乘反了。鹼基比胺基酸多，要用除的。', 'concept'], [`${p.aa * 3}`, '不是一個鹼基對一個胺基酸。', 'concept']] : [[`${p.aa}`, '不是一個鹼基對一個胺基酸。', 'concept'], [`${p.aa}*6`, '算成雙股 DNA 的鹼基數了。', 'misread']]),
      check: (p, x) => (p.back ? qEq(qAdd(x, qAdd(x, x)), q(p.aa * 3)) : qEq(x, qAdd(q(p.aa), q(2 * p.aa)))),
      seconds: 30,
    }),
    level<{ aa: number; pct: number; mode: 'stop' | 'pct' }>({
      draw: (r) => ({ aa: r.int(20, 220), pct: r.int(11, 39), mode: r.pick(['stop', 'pct']) }),
      fallback: { aa: 99, pct: 30, mode: 'stop' },
      ans: (p) => (p.mode === 'stop' ? `${(p.aa + 1) * 3}/3-1` : `(100-2*${p.pct})/2`),
      stem: (p) => (p.mode === 'stop' ? `一段 mRNA 從起始密碼子到終止密碼子（都包含在內）共有 $${(p.aa + 1) * 3}$ 個鹼基。轉譯出來的蛋白質有幾個胺基酸？` : `某雙股 DNA 中，腺嘌呤（A）占全部鹼基的 $${p.pct}\\%$。胞嘧啶（C）占百分之幾？`),
      hints: (p) => (p.mode === 'stop' ? ['先算有幾個密碼子。', '其中一個密碼子不對應任何胺基酸。', `有 $${p.aa + 1}$ 個密碼子，最後一個是終止。`] : ['雙股 DNA 裡，哪兩種鹼基一樣多？', 'A 和 T 一樣多，G 和 C 一樣多，四種加起來是 $100\\%$。', `A 和 T 一共占 $${2 * p.pct}\\%$，剩下的由 G 和 C 平分。`]),
      steps: (p) => (p.mode === 'stop' ? [calc('先算密碼子的數目', `${(p.aa + 1) * 3}/3`, '三個鹼基一組。'), calc('扣掉終止密碼子', `${p.aa + 1}-1`, '終止密碼子只是停止的記號，不放胺基酸。')] : [calc('A 和 T 一樣多，先扣掉這兩種', `100-2*${p.pct}`, 'A 和 T 互相配對。', '\\%'), calc('剩下的由 G 和 C 平分', `${100 - 2 * p.pct}/2`, 'G 和 C 互相配對，所以一樣多。', '\\%')]),
      traps: (p) => (p.mode === 'stop' ? [[`${p.aa + 1}`, '沒有扣掉終止密碼子。', 'misread'], [`${(p.aa + 1) * 3}-1`, '還沒有除以 3。', 'concept']] : [[`100-2*${p.pct}`, '這是 G 和 C 合起來的，還要平分。', 'misread'], [`${p.pct}`, '和 A 一樣多的是 T，不是 C。', 'concept'], [`100-${p.pct}`, '只扣了 A，T 也要扣掉。', 'concept']]),
      check: (p, x) => (p.mode === 'stop' ? qEq(qMul(qAdd(x, q(1)), q(3)), q((p.aa + 1) * 3)) : qEq(qAdd(qAdd(q(p.pct), q(p.pct)), qAdd(x, x)), q(100))),
      seconds: 50,
    }),
    level<{ a: number; g: number; mode: 'hbond' | 'given-g' }>({
      draw: (r) => ({ a: r.int(12, 90) * 5, g: r.int(12, 90) * 5, mode: r.pick(['hbond', 'given-g']) }),
      fallback: { a: 200, g: 300, mode: 'given-g' },
      ans: (p) => (p.mode === 'given-g' ? `(${2 * (p.a + p.g)}-2*${p.a})/2` : `(${p.a + p.g})/3`),
      stem: (p) => (p.mode === 'given-g' ? `一段雙股 DNA 共有 $${2 * (p.a + p.g)}$ 個鹼基，其中 A 有 $${p.a}$ 個。G 有幾個？` : `一段基因的**雙股** DNA 共有 $${2 * (p.a + p.g)}$ 個鹼基，整段都轉錄，而且每三個 mRNA 鹼基都對應一個胺基酸（不考慮終止密碼子與切除）。它最多對應幾個胺基酸？`),
      hints: (p) => (p.mode === 'given-g' ? ['先想哪一種鹼基和 A 一樣多。', '雙股 DNA 中 A＝T、G＝C。', `A 和 T 一共 $${2 * p.a}$ 個，剩下的由 G 和 C 平分。`] : ['轉錄時，兩股都會用到嗎？', '只有一股當模板，所以 mRNA 的鹼基數是雙股的一半。', `mRNA 有 $${p.a + p.g}$ 個鹼基，每三個對應一個胺基酸。`]),
      steps: (p) => (p.mode === 'given-g' ? [calc('扣掉 A 和 T', `${2 * (p.a + p.g)}-2*${p.a}`, 'T 和 A 一樣多。'), calc('剩下的由 G 和 C 平分', `${2 * p.g}/2`, 'G 和 C 一樣多。')] : [calc('只有一股當模板', `${2 * (p.a + p.g)}/2`, 'mRNA 和模板股一樣長。'), calc('每三個鹼基對應一個胺基酸', `${p.a + p.g}/3`, '三個鹼基是一個密碼子。')]),
      traps: (p) => (p.mode === 'given-g' ? [[`2*${p.g}`, '這是 G 和 C 合起來的數目，還要平分。', 'misread'], [`${2 * (p.a + p.g)}-${p.a}`, '只扣了 A。T 和 C 也要考慮。', 'concept']] : [[`${2 * (p.a + p.g)}/3`, '用了雙股的鹼基數。轉錄只用一股當模板。', 'concept'], [`${p.a + p.g}`, '這是 mRNA 的鹼基數，還要除以 3。', 'misread']]),
      check: (p, x) => (p.mode === 'given-g' ? qEq(qAdd(qAdd(x, x), q(2 * p.a)), q(2 * (p.a + p.g))) : qEq(qMul(x, q(6)), q(2 * (p.a + p.g)))),
      seconds: 65,
    }),
  ],
});

export const GENE: readonly GeneratorSpec[] = [transcribe, translate, count];
