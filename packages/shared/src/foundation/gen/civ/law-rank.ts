/** f.civ.law-rank 法規範的種類與位階。事實全部來自資料表；位階的先後依中央法規標準法第 11 條與地方制度法第 30 條。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { factFamily } from './kit';

const SKILL = sid('f.civ.law-rank');
const kind = factFamily({
  skill: SKILL,
  family: 'norm-kind',
  version: 1,
  table: 'norm-facts',
  cats: [
    { key: 'constitution', name: '憲法', about: '位階最高，修改最困難，要由全體選舉人複決。' },
    { key: 'statute', name: '法律', about: '由立法院三讀，再由總統公布。' },
    { key: 'order', name: '行政命令', about: '由行政機關訂定，用來執行三讀通過的規定。' },
    { key: 'local', name: '自治條例', about: '由地方議會通過，只在那個縣市有效。' },
  ],
  ask: [(t) => `「${t}」，說的是哪一種規範？`, (n) => `下面哪一項在描述**${n}**？`, (t) => `「${t}」和下面哪一項，描述的是同一種規範？`],
  hints: ['先問：這是誰訂的？', '再問：適用全國，還是只有一個地方？'],
});

interface Norm extends TableRow {
  name: string;
  rank: number;
  maker: string;
}
const RANK = ['', '憲法', '法律', '中央依法律授權訂的命令', '地方議會通過的自治條例', '地方政府訂的自治規則'];
interface P {
  hi: Norm;
  lo: Norm;
  /** 第 1、2 級的四個選項（含答案）。 */
  four: Norm[];
}
const verdict = (lose: string): string => `${lose}牴觸的部分無效`;
const conflict = defineGenerator<P, Norm>({
  skill: SKILL,
  family: 'conflict',
  version: 1,
  source: 'table',
  table: 'norms',
  draw(r, level, rows) {
    const four = r.shuffle([...rows]).slice(0, 4);
    const by = [...four].sort((a, b) => a.rank - b.rank);
    const [a, b, c, d] = by as [Norm, Norm, Norm, Norm];
    if (level === 1 && (a.rank === b.rank || a.rank === 1)) return null;
    if (level === 2 && c.rank === d.rank) return null;
    // 最高的也是地方規定時，兩個可能來自不同縣市，不能比。
    if (level === 3 && (a.rank === d.rank || a.rank >= 4)) return null;
    return { hi: a, lo: d, four };
  },
  fallback(level, rows) {
    const at = (k: number, i = 0): Norm => rows.filter((x) => x.rank === k)[i]!;
    const four = level === 1 ? [at(2), at(3), at(4), at(5)] : [at(1), at(2), at(3), at(4)];
    return { hi: four[0]!, lo: four[3]!, four };
  },
  build({ hi, lo, four }, level) {
    const say = (x: Norm): string => `${x.name}：${RANK[x.rank]}，${x.maker}。`;
    if (level < 3) {
      const good = level === 1 ? hi : lo;
      const rest = four.filter((x) => x.id !== good.id);
      // 施行細則的名稱裡有母法的名稱，不能拿來當提示。
      const clue = rest.find((x) => !x.name.includes(good.name))!;
      return {
        kind: 'single',
        stem: level === 1 ? '下面四個規定，哪一個的位階**最高**？' : '下面四個規定，哪一個的位階**最低**？',
        correct: { text: good.name, note: say(good) },
        wrong: rest.map((x) => ({ text: x.name, note: say(x), mistake: 'concept' as const })),
        hints: ['先看名稱的最後幾個字，判斷是誰訂的。', '順序是：憲法、法律、中央的命令、地方的規定。', `先放好一個：「${clue.name}」是${RANK[clue.rank]}。`],
        steps: [...rest.map((x) => ({ do: `${x.name}是${RANK[x.rank]}`, why: `${x.maker}。` })), { do: `${level === 1 ? '最高' : '最低'}的是 **${good.name}**`, why: `它是${RANK[good.rank]}，${good.maker}。` }],
        seconds: level === 1 ? 40 : 50,
      };
    }
    return {
      kind: 'single',
      stem: `「${lo.name}」有一條規定，和「${hi.name}」的內容互相牴觸。下面哪個判斷正確？`,
      correct: { text: verdict(lo.name), note: `${hi.name}是${RANK[hi.rank]}，位階比較高。` },
      wrong: [
        { text: verdict(hi.name), note: `反了。${hi.name}的位階比較高，低的不能推翻高的。`, mistake: 'concept' },
        { text: '兩個都有效，由人民自己選一個遵守', note: '人民會不知道該怎麼做，所以才要有位階。', mistake: 'concept' },
        { text: '兩個都無效，全部重新制定', note: '只有位階低、而且牴觸的那一條無效，其他部分不受影響。', mistake: 'overreach' },
      ],
      hints: ['先分別說出兩個規定是誰訂的。', '低位階的規定，不可以違反高位階的規定。', '無效的只有牴觸的那一部分，不是整部都無效。'],
      steps: [{ do: `${hi.name}是${RANK[hi.rank]}`, why: `${hi.maker}。` }, { do: `${lo.name}是${RANK[lo.rank]}`, why: `${lo.maker}。` }, { do: `所以 **${verdict(lo.name)}**`, why: '低的讓高的。' }],
      seconds: 50,
    };
  },
  judge({ four, hi, lo }, c, level) {
    const hit = four.find((x) => x.name === c);
    if (level === 1) return hit !== undefined && four.every((x) => x.id === hit.id || x.rank > hit.rank);
    if (level === 2) return hit !== undefined && four.every((x) => x.id === hit.id || x.rank < hit.rank);
    // 句子開頭是哪一個規定，就是說它無效；要等於位階數字大的那一個。
    const loser = [hi, lo].filter((x) => c === `${x.name}牴觸的部分無效`);
    return loser.length === 1 && loser[0]!.rank === Math.max(hi.rank, lo.rank);
  },
});
export const LAW_RANK: readonly GeneratorSpec[] = [kind, conflict];
