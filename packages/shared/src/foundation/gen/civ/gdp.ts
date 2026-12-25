/**
 * f.civ.gdp GDP 算什麼、不算什麼。數字都是編的小例子。
 * spending 用支出加總；value-added 用一條生產線，check 改用「附加價值加總」（或反過來）再算一次。
 */
import type { GeneratorSpec } from '../../generator';
import { q, qAdd, qEq, qSub } from '../../rational';
import { calc, level, numFamily, say } from '../bio/kit';
import { sid } from '../util';

const SKILL = sid('f.civ.gdp');
const YI = '\\text{億元}';
const WAN = '\\text{萬元}';

interface Spend {
  /** 民間消費、投資、政府支出、出口、進口（億元）。 */
  c: number;
  i: number;
  g: number;
  x: number;
  m: number;
  /** 不該算的一項。 */
  extra: number;
  what: number;
}
/** 看起來像、其實不算的錢。 */
const OUT = [
  { t: '政府發給民眾的老人年金', why: '年金是移轉性支付，只是把錢換到別人手上，沒有換到新生產的東西。' },
  { t: '政府發給失業者的津貼', why: '津貼是移轉性支付，只是把錢換到別人手上，沒有換到新生產的東西。' },
  { t: '民眾互相買賣二手屋的房價', why: '二手屋在蓋好的那一年已經算過，今年沒有再生產一次。' },
  { t: '民眾買賣股票的成交金額', why: '股票換手只是所有權轉移，沒有生產新的東西。' },
  { t: '本國人在國外工廠生產的產值', why: '東西是在國外生產的，算進那個國家的 GDP。' },
] as const;
const drawSpend = (r: { int(a: number, b: number): number }): Spend => ({ c: r.int(20, 90) * 10, i: r.int(5, 40) * 10, g: r.int(5, 40) * 10, x: r.int(5, 50) * 10, m: r.int(5, 50) * 10, extra: r.int(1, 15) * 10, what: r.int(0, OUT.length - 1) });
const sum = (p: Spend): string => `${p.c}+${p.i}+${p.g}+${p.x}-${p.m}`;
const total = (p: Spend): number => p.c + p.i + p.g + p.x - p.m;
const spending = numFamily({
  skill: SKILL,
  family: 'spending',
  version: 1,
  levels: [
    level<Spend>({
      draw: drawSpend,
      fallback: { c: 500, i: 200, g: 150, x: 300, m: 250, extra: 50, what: 0 },
      ans: sum,
      stem: (p) => `某國一年內的支出（億元）：民間消費 $${p.c}$、投資 $${p.i}$、政府購買 $${p.g}$、出口 $${p.x}$、進口 $${p.m}$。這一年的 GDP 是幾億元？`,
      hints: () => ['GDP 要算的是「在國內生產」的東西，不管最後誰買。', '出口是國內做的、賣到國外；進口是國外做的、賣到國內。', '四項相加，只有一項要扣掉。哪一項不是國內生產的？'],
      steps: (p) => [calc('先加國內的三種支出', `${p.c}+${p.i}+${p.g}`, '消費、投資、政府購買，裡面混著進口的東西。', YI), calc('加出口', `${p.c + p.i + p.g}+${p.x}`, '出口是國內生產的，只是賣到國外。', YI), calc('減進口', `${p.c + p.i + p.g + p.x}-${p.m}`, '進口是國外生產的，前面混進去了，要扣掉。', YI)],
      traps: (p) => [[`${p.c}+${p.i}+${p.g}+${p.x}+${p.m}`, '進口是國外生產的，要扣掉，不是加上去。', 'concept'], [`${p.c}+${p.i}+${p.g}-${p.x}+${p.m}`, '出口和進口弄反了。出口是國內生產的，要加。', 'concept'], [`${p.c}+${p.i}+${p.g}`, '還沒處理出口和進口。', 'misread']],
      // 供給＝需求：國內生產加進口，要剛好分給消費、投資、政府和出口。
      check: (p, x) => qEq(qAdd(x, q(p.m)), q(p.c + p.i + p.g + p.x)),
      seconds: 45,
    }),
    level<Spend>({
      draw: drawSpend,
      fallback: { c: 500, i: 200, g: 150, x: 300, m: 250, extra: 50, what: 0 },
      ans: sum,
      stem: (p) => `某國一年內（億元）：民間消費 $${p.c}$、投資 $${p.i}$、政府購買 $${p.g}$、出口 $${p.x}$、進口 $${p.m}$；另外還有**${OUT[p.what]!.t}** $${p.extra}$，沒有算在前面各項裡。這一年的 GDP 是幾億元？`,
      hints: () => ['先一項一項問：這筆錢有沒有換到今年、在國內生產的新東西？', '錢只是從一個人換到另一個人手上，不會讓國家多生產東西。', '把不該算的先劃掉，再把剩下的加起來，進口要扣掉。'],
      steps: (p) => [say(`先劃掉「${OUT[p.what]!.t}」`, OUT[p.what]!.why), calc('消費、投資、政府購買、出口相加', `${p.c}+${p.i}+${p.g}+${p.x}`, '這四項買的是新生產的東西。', YI), calc('減進口', `${p.c + p.i + p.g + p.x}-${p.m}`, '進口的東西不是國內生產的。', YI)],
      traps: (p) => [[`${sum(p)}+${p.extra}`, OUT[p.what]!.why, 'concept'], [`${sum(p)}-${p.extra}`, '這一項本來就沒有算在前面各項裡，劃掉就好，不用再扣一次。', 'logic'], [`${p.c}+${p.i}+${p.g}+${p.x}+${p.m}`, '進口是國外生產的，要扣掉。', 'concept']],
      check: (p, x) => qEq(qSub(x, q(p.x - p.m)), q(p.c + p.i + p.g)),
      seconds: 65,
    }),
    level<Spend>({
      draw: drawSpend,
      fallback: { c: 500, i: 200, g: 150, x: 300, m: 250, extra: 50, what: 1 },
      ans: (p) => `${total(p)}-${p.c}-${p.g}-(${p.x}-${p.m})`,
      stem: (p) => `某國去年的 GDP 是 $${total(p)}$ 億元，其中民間消費 $${p.c}$、政府購買 $${p.g}$、出口 $${p.x}$、進口 $${p.m}$（都是億元）。同一年，${OUT[p.what]!.t}是 $${p.extra}$ 億元。這一年的投資是幾億元？`,
      hints: () => ['GDP 由哪幾項組成？把知道的填進去。', '題目裡有一筆錢和 GDP 無關，先把它劃掉。', '先算出口減進口，再從 GDP 裡扣掉其他各項，剩下的就是投資。'],
      steps: (p) => [say(`${OUT[p.what]!.t}不算在 GDP 裡`, OUT[p.what]!.why), calc('出口減進口', `${p.x}-${p.m}`, '這是和國外買賣的淨額，可以是負的。', YI), calc('從 GDP 扣掉其他各項', `${total(p)}-${p.c}-${p.g}-(${p.x - p.m})`, '剩下的一項就是投資。', YI)],
      traps: (p) => [[`${total(p)}-${p.c}-${p.g}-(${p.x}-${p.m})-${p.extra}`, `多扣了一項。${OUT[p.what]!.why}`, 'concept'], [`${total(p)}-${p.c}-${p.g}-${p.x}-${p.m}`, '進口本來就是扣掉的，移到另一邊要加回來。', 'calculation'], [`${total(p)}-${p.c}-${p.g}`, '還沒處理出口和進口。', 'misread']],
      check: (p, x) => qEq(qAdd(x, q(p.c + p.g + p.x - p.m)), q(total(p))),
      seconds: 85,
    }),
  ],
});

interface Chain {
  k: number;
  /** 三個階段的售價（萬元），由小到大。 */
  a: number;
  b: number;
  c: number;
  /** 第 2 級問第幾個廠商；第 3 級是直接賣給消費者的中間產品。 */
  z: number;
}
/** 原料 → 中間產品 → 最後賣給消費者的東西。 */
const CHAINS = [
  { who: ['農夫', '磨粉廠', '麵包店'], it: ['小麥', '麵粉', '麵包'] },
  { who: ['林場', '木材廠', '家具店'], it: ['原木', '木板', '桌椅'] },
  { who: ['棉農', '紡織廠', '服飾店'], it: ['棉花', '布料', '衣服'] },
  { who: ['酪農', '乳品廠', '甜點店'], it: ['鮮乳', '奶油', '蛋糕'] },
] as const;
const drawChain = (r: { int(a: number, b: number): number }): Chain => {
  const a = r.int(2, 30);
  const b = a + r.int(2, 30);
  return { k: r.int(0, CHAINS.length - 1), a, b, c: b + r.int(2, 40), z: r.int(1, 2) };
};
const line = (p: Chain): string => {
  const { who, it } = CHAINS[p.k]!;
  return `${who[0]}把${it[0]}賣給${who[1]}，得 $${p.a}$ 萬元；${who[1]}做成${it[1]}，全部賣給${who[2]}，得 $${p.b}$ 萬元；${who[2]}做成${it[2]}，全部賣給消費者，得 $${p.c}$ 萬元`;
};
const valueAdded = numFamily({
  skill: SKILL,
  family: 'value-added',
  version: 1,
  levels: [
    level<Chain>({
      draw: drawChain,
      fallback: { k: 0, a: 10, b: 25, c: 40, z: 1 },
      // 各階段附加價值相加。
      ans: (p) => `${p.a}+(${p.b}-${p.a})+(${p.c}-${p.b})`,
      stem: (p) => `都在同一國、同一年：${line(p)}。${CHAINS[p.k]!.who[0]}沒有另外買原料。這些活動讓 GDP 增加幾萬元？`,
      hints: () => ['哪一樣東西是最後賣給消費者、不再加工的？', '原料的價錢，已經包含在成品的價錢裡了。', '把三筆錢全部加起來，同一份原料會被算好幾次。'],
      steps: (p) => {
        const { who, it } = CHAINS[p.k]!;
        return [say(`最終產品是${it[2]}；${it[0]}和${it[1]}是中間財`, '中間財的價值已經在最終產品裡，再加就重複了。'), calc('用附加價值檢查：三個階段各多出多少，再加起來', `${p.a}+${p.b - p.a}+${p.c - p.b}`, `${who[0]}、${who[1]}、${who[2]}各自多創造的價值，加起來就是${it[2]}的售價。`, WAN)];
      },
      traps: (p) => [[`${p.a}+${p.b}+${p.c}`, '中間財重複計算了。成品的價錢裡，已經有原料的價錢。', 'concept'], [`${p.b}+${p.c}`, '還是重複了。中間產品的價錢也包含在成品裡。', 'concept'], [`${p.c}-${p.b}`, '這只有最後一家創造的價值，前面兩家也有貢獻。', 'misread']],
      // 另一條路：只算最終產品。
      check: (p, x) => qEq(x, q(p.c)),
      seconds: 50,
    }),
    level<Chain>({
      draw: drawChain,
      fallback: { k: 0, a: 10, b: 25, c: 40, z: 1 },
      ans: (p) => (p.z === 1 ? `${p.b}-${p.a}` : `${p.c}-${p.b}`),
      stem: (p) => `${line(p)}。除了買進的東西以外，沒有別的材料費。**${CHAINS[p.k]!.who[p.z]!}**創造的附加價值是幾萬元？`,
      hints: () => ['附加價值是「這一家多創造出來的價值」。', '先找這一家賣出多少錢，再找它向上一家買進花了多少錢。', '賣出的金額，扣掉買進中間財的金額。'],
      steps: (p) => {
        const { who, it } = CHAINS[p.k]!;
        const [buy, sell] = p.z === 1 ? [p.a, p.b] : [p.b, p.c];
        return [say(`${who[p.z]}花 $${buy}$ 萬元買${it[p.z - 1]}，把${it[p.z]}賣了 $${sell}$ 萬元`, '先分清楚哪一筆是買進，哪一筆是賣出。'), calc('賣出減買進', `${sell}-${buy}`, '買進的部分是上一家創造的，不能算在它身上。', WAN)];
      },
      traps: (p) => [[p.z === 1 ? `${p.b}` : `${p.c}`, '這是賣出的金額，裡面還有上一家創造的價值，要扣掉。', 'misread'], [p.z === 1 ? `${p.c}-${p.b}` : `${p.b}-${p.a}`, '看成另一家了，再對一次是誰買、誰賣。', 'misread'], [p.z === 1 ? `${p.a}+${p.b}` : `${p.b}+${p.c}`, '買進和賣出不能相加，要用減的。', 'concept']],
      // 用總帳反推：三家附加價值加起來等於成品售價。
      check: (p, x) => qEq(qAdd(x, q(p.z === 1 ? p.a + (p.c - p.b) : p.b)), q(p.c)),
      seconds: 50,
    }),
    level<Chain>({
      draw(r) {
        const p = drawChain(r);
        return { ...p, z: r.int(1, 20) };
      },
      fallback: { k: 0, a: 10, b: 25, c: 40, z: 5 },
      ans: (p) => `${p.c}+${p.z}-${p.a}`,
      stem: (p) => {
        const { who, it } = CHAINS[p.k]!;
        return `某一年，甲國的${who[1]}花 $${p.a}$ 萬元**從乙國進口**${it[0]}，做成${it[1]}。其中一批${it[1]}賣給甲國的${who[2]}，得 $${p.b}$ 萬元；另一批直接賣給甲國的消費者，得 $${p.z}$ 萬元。${who[2]}把買來的${it[1]}全部做成${it[2]}，賣給甲國的消費者，得 $${p.c}$ 萬元。這些活動讓**甲國**的 GDP 增加幾萬元？`;
      },
      hints: (p) => ['先找出哪些東西最後賣給消費者，不再加工。可能不只一樣。', `同樣是${CHAINS[p.k]!.it[1]}，賣給誰，決定它是中間財還是最終產品。`, '原料是乙國生產的，它的價值不能算進甲國。'],
      steps: (p) => {
        const { it } = CHAINS[p.k]!;
        return [calc('最終產品相加', `${p.c}+${p.z}`, `賣給消費者的有${it[2]}，還有直接賣出的那一批${it[1]}。`, WAN), calc(`扣掉進口的${it[0]}`, `${p.c + p.z}-${p.a}`, `${it[0]}是乙國生產的，算在乙國的 GDP。`, WAN)];
      },
      traps: (p) => [[`${p.c}+${p.z}`, '進口的原料不是甲國生產的，要扣掉。', 'concept'], [`${p.c}-${p.a}`, `漏了直接賣給消費者的那一批${CHAINS[p.k]!.it[1]}。它不再加工，是最終產品。`, 'misread'], [`${p.b}+${p.z}+${p.c}-${p.a}`, `賣給${CHAINS[p.k]!.who[2]}的${CHAINS[p.k]!.it[1]}是中間財，已經包含在成品裡。`, 'concept']],
      // 附加價值：第二家（兩批收入減進口）加第三家。
      check: (p, x) => qEq(x, qAdd(q(p.b + p.z - p.a), q(p.c - p.b))),
      seconds: 90,
    }),
  ],
});
export const GDP: readonly GeneratorSpec[] = [spending, valueAdded];
