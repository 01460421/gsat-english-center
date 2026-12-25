/**
 * f.phy.doppler 都卜勒效應。不背公式：每一題都從「一秒內送出的波擠在多長的距離裡」或「一秒內迎面遇到多長的波」算起。
 * 聲速的條件都寫在題幹；聲源與聽者的速度都比聲速小。
 */
import type { GeneratorSpec } from '../../generator';
import { sid } from '../util';
import { PHY, U, calc, dec, lv, numberFamily } from './kit';

const SKILL = sid('f.phy.doppler');
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** 一個波長除得盡（小數四位以內）。 */
const tidy = (a: number, b: number): boolean => (a * 10_000) % b === 0;

interface Src {
  /** 聲速、聲源速度、頻率（第 1 級的 f 是經過幾秒）。 */
  v: number;
  u: number;
  f: number;
  front: boolean;
  scene: number;
}
const SOUND = [330, 332, 334, 336, 338, 340, 342, 344, 346, 348, 350] as const;
const CAR = ['救護車', '警車', '火車', '機車'] as const;
/** 前方：波走的距離扣掉車追上的距離；後方：兩段相加。 */
const gap = (p: Src): number => (p.front ? p.v - p.u : p.v + p.u);
const sign = (p: Src): string => (p.front ? '-' : '+');
const place = (p: Src): string => (p.front ? '正前方' : '正後方');
const source = numberFamily(SKILL, 'source-moves', {
  1: lv<Src>({
    draw: (r) => ({ v: r.pick(SOUND), u: r.int(5, 40), f: r.int(1, 4), front: r.pick([true, false]), scene: r.int(0, 3) }),
    fallback: { v: 340, u: 20, f: 1, front: true, scene: 0 },
    ans: (p) => `(${p.v}${sign(p)}${p.u})*${p.f}`,
    stem: (p) => `聲音每秒走 $${p.v}$ 公尺。${CAR[p.scene] === '火車' ? '一列' : '一輛'}${CAR[p.scene]!}以每秒 $${p.u}$ 公尺等速直線前進，同時發出一聲短鳴。$${p.f}$ 秒後，傳到${place(p)}的聲音和車子相距多少 $${U.m}$？`,
    hints: (p) => ['畫一條直線，標出發聲的位置、現在的車子、現在的聲音。', '聲音離開車子之後，就用自己的速率走，和車子快慢無關。', p.front ? '車子也往同一邊走，會追上一段。' : '車子往另一邊走，離聲音更遠。'],
    steps: (p) => [
      calc('每秒拉開的距離', `${p.v}${sign(p)}${p.u}`, U.m, p.front ? '兩者同方向，要扣掉車子追上的距離。' : '兩者反方向，兩段距離相加。'),
      calc('乘以經過的秒數', `${gap(p)}*${p.f}`, U.m, '每秒都拉開這麼多。'),
    ],
    traps: (p) => [
      [`(${p.v}${p.front ? '+' : '-'}${p.u})*${p.f}`, p.front ? '前方的聲音和車子同方向，車子會追上一段，要用減的。' : '後方的聲音和車子反方向，越離越遠，要用加的。', 'concept'],
      [`${p.v}*${p.f}`, '這是聲音走的距離。車子也在動，還要算進去。', 'misread'],
      [`${p.v}${sign(p)}${p.u}`, '這只是一秒拉開的距離。', 'misread'],
    ],
    // 反推：把候選的距離加回（或扣掉）車子走的路，要等於聲音走的路。
    verify: (p) => [p.front ? `x+${p.u * p.f}` : `x-${p.u * p.f}`, `${p.v}*${p.f}`],
    seconds: 45,
  }),
  2: lv<Src>({
    draw(r) {
      const p = { v: r.pick(SOUND), u: r.int(5, 40), f: r.int(40, 200) * 5, front: r.pick([true, false]), scene: r.int(0, 3) };
      return tidy(gap(p), p.f) ? p : null;
    },
    fallback: { v: 340, u: 20, f: 400, front: true, scene: 0 },
    digits: 3,
    ans: (p) => `(${p.v}${sign(p)}${p.u})/${p.f}`,
    stem: (p) => `${CAR[p.scene]!}的鳴笛每秒送出 $${p.f}$ 個波，聲音每秒走 $${p.v}$ 公尺。車子以每秒 $${p.u}$ 公尺等速直線前進時，傳到${place(p)}的聲波，波長是多少 $${U.m}$？`,
    hints: (p) => [`一秒內送出 $${p.f}$ 個波，它們排在多長的一段路上？`, '第一個波走了一秒，最後一個波剛離開車子。這段路是聲音和車子的距離。', `${p.front ? '聲音走的距離扣掉車子走的' : '聲音走的距離加上車子走的'}，再平分給每一個波。`],
    steps: (p) => [calc('一秒內送出的波，排在這麼長的路上', `${p.v}${sign(p)}${p.u}`, U.m, p.front ? '車子跟在波的後面，把這段路壓短了。' : '車子往反方向離開，把這段路拉長了。'), calc('平分給每一個波', `${gap(p)}/${p.f}`, U.m, `這段路上剛好有 $${p.f}$ 個波。`, PHY.waves)],
    traps: (p) => [
      [`(${p.v}${p.front ? '+' : '-'}${p.u})/${p.f}`, `弄反了。這是${p.front ? '後方' : '前方'}的波長。`, 'concept'],
      [`${p.v}/${p.f}`, '這是車子不動時的波長。車子在動，前方的波會擠近，後方的波會拉開。', 'concept'],
      [`${p.v}${sign(p)}${p.u}`, '這是全部的波排成的長度，還要除以波的個數。', 'misread'],
    ],
    verify: (p) => [p.front ? `x*${p.f}+${p.u}` : `x*${p.f}-${p.u}`, String(p.v)],
    seconds: 60,
  }),
  3: lv<Src>({
    draw(r) {
      const b = { v: r.pick(SOUND), u: r.int(4, 40), front: r.pick([true, false]), scene: r.int(0, 3) };
      const w = b.front ? b.v - b.u : b.v + b.u;
      const g = gcd(b.v, w);
      const p = { ...b, f: (w / g) * r.int(1, 20) };
      // 聽到的頻率要是整數，波長要除得盡，而且是聽得到的常見音高。
      return g >= 2 && p.f >= 100 && p.f <= 2000 && tidy(w, p.f) ? p : null;
    },
    fallback: { v: 340, u: 20, f: 320, front: true, scene: 0 },
    ans: (p) => `${p.v}*${p.f}/(${p.v}${sign(p)}${p.u})`,
    stem: (p) => `${CAR[p.scene]!}的鳴笛頻率是 $${p.f}\\ ${U.Hz}$，聲音每秒走 $${p.v}$ 公尺。車子以每秒 $${p.u}$ 公尺等速${p.front ? '直直朝你開來' : '直直離你而去'}，你站著不動。你聽到的頻率是多少 $${U.Hz}$？`,
    hints: (p) => [`先想方向：${p.front ? '靠近' : '遠離'}時，聽到的頻率會比 $${p.f}\\ ${U.Hz}$ 高還是低？`, '車子在動，改變的是空氣裡的波長；聲音的速率沒有變。', '先求傳到你這一邊的波長，再用聲速除以波長。'],
    steps: (p) => [
      calc('一秒內送出的波，排在這麼長的路上', `${p.v}${sign(p)}${p.u}`, U.m, p.front ? '你在車子的前方，波被擠近。' : '你在車子的後方，波被拉開。'),
      calc('平分給每一個波，得到波長', `${gap(p)}/${p.f}`, U.m, `一秒送出 $${p.f}$ 個波。`),
      { do: '聲速除以波長', show: { l: `${p.v}/(${gap(p)}/${p.f})`, op: '=', r: String((p.v * p.f) / gap(p)), unit: U.Hz }, why: `每秒有這麼多個波到你耳朵。${p.front ? '靠近時變高' : '遠離時變低'}，和一開始的判斷一致。`, skill: PHY.waves },
    ],
    traps: (p) => [
      [`${p.v}*${p.f}/(${p.v}${p.front ? '+' : '-'}${p.u})`, `方向弄反了。${p.front ? '靠近' : '遠離'}時，頻率應該變${p.front ? '高' : '低'}。`, 'concept'],
      [String(p.f), '這是鳴笛自己的頻率。車子在動，你聽到的會不一樣。', 'concept'],
      [`${p.f}*(${p.v}${p.front ? '+' : '-'}${p.u})/${p.v}`, '這是聲源不動、你在動的算法。現在動的是車子，要先算被壓縮或拉長的波長。', 'concept'],
    ],
    // 每秒到你耳朵的波數 × 波長＝聲速。
    verify: (p) => [`x*(${gap(p)}/${p.f})`, String(p.v)],
    seconds: 100,
  }),
}, 2);

interface Obs {
  /** 波速、觀察者速度，都以 0.1 為單位；波長也是。 */
  v: number;
  u: number;
  l: number;
  toward: boolean;
  scene: number;
}
const meet = (p: Obs): number => (p.toward ? p.v + p.u : p.v - p.u);
const op = (p: Obs): string => (p.toward ? '+' : '-');
const SHIP = ['一艘小船', '一塊衝浪板', '一艘橡皮艇'] as const;
const observer = numberFamily(SKILL, 'observer-moves', {
  1: lv<Obs>({
    draw(r) {
      const p = { v: r.int(20, 120), u: r.int(5, 60), l: 0, toward: r.pick([true, false]), scene: r.int(0, 2) };
      return p.u < p.v ? p : null;
    },
    fallback: { v: 50, u: 20, l: 0, toward: true, scene: 0 },
    ans: (p) => `${dec(p.v)}${op(p)}${dec(p.u)}`,
    stem: (p) => `水波每秒往右走 $${dec(p.v)}$ 公尺。${SHIP[p.scene]!}每秒往${p.toward ? '左' : '右'}走 $${dec(p.u)}$ 公尺。每一秒，有多長的一段水波從它旁邊通過？答案用 $${U.m}$。`,
    hints: () => ['先看兩個箭頭：方向相同還是相反？', '想像你坐在上面看水波：迎面來比較快，還是從後面追上來比較快？', '方向相反時，兩個速率合起來；方向相同時，只剩下差距。'],
    steps: (p) => [calc(p.toward ? '方向相反，兩段相加' : '方向相同，水波只多走了差距', `${dec(p.v)}${op(p)}${dec(p.u)}`, U.m, p.toward ? '一秒內水波走過來，它也迎上去。' : '一秒內它也往同方向走了一段，水波要先追上。')],
    traps: (p) => [
      [`${dec(p.v)}${p.toward ? '-' : '+'}${dec(p.u)}`, p.toward ? '方向相反是迎面遇上，要用加的。' : '方向相同是從後面追，要用減的。', 'concept'],
      [dec(p.v), '這是停著不動時，每秒通過的長度。', 'misread'],
    ],
    verify: (p) => [p.toward ? `x-${dec(p.u)}` : `x+${dec(p.u)}`, dec(p.v)],
    seconds: 35,
  }),
  2: lv<Obs>({
    draw(r) {
      const p = { v: r.int(4, 24) * 5, u: r.int(1, 12) * 5, l: r.int(4, 60) * 5, toward: r.pick([true, false]), scene: r.int(0, 2) };
      return p.u < p.v && tidy(meet(p), p.l) ? p : null;
    },
    fallback: { v: 60, u: 20, l: 40, toward: true, scene: 0 },
    ans: (p) => `(${dec(p.v)}${op(p)}${dec(p.u)})/${dec(p.l)}`,
    stem: (p) => `水波每秒往右走 $${dec(p.v)}$ 公尺，波長是 $${dec(p.l)}$ 公尺。${SHIP[p.scene]!}每秒往${p.toward ? '左' : '右'}走 $${dec(p.u)}$ 公尺。它每秒遇到幾個波？`,
    hints: () => ['波源沒有動，所以水面上的波長沒有改變。', '先求每秒有多長的一段水波通過它。', '那一段長度裡，有幾個波長，就遇到幾個波。'],
    steps: (p) => [calc('每秒通過的長度', `${dec(p.v)}${op(p)}${dec(p.u)}`, U.m, p.toward ? '迎著波前進，通過得比較快。' : '順著波前進，通過得比較慢。'), calc('除以波長', `${dec(meet(p))}/${dec(p.l)}`, U.Hz, '每秒遇到的波數，就是它感受到的頻率。', PHY.waves)],
    traps: (p) => [
      [`(${dec(p.v)}${p.toward ? '-' : '+'}${dec(p.u)})/${dec(p.l)}`, `方向弄反了。${p.toward ? '迎著波走，每秒遇到的波會變多' : '順著波走，每秒遇到的波會變少'}。`, 'concept'],
      [`${dec(p.v)}/${dec(p.l)}`, '這是停著不動時每秒遇到的波數。', 'misread'],
      [`${dec(p.l)}/(${dec(p.v)}${op(p)}${dec(p.u)})`, '除反了。這是遇到一個波要幾秒。', 'misread'],
    ],
    verify: (p) => [p.toward ? `x*${dec(p.l)}-${dec(p.u)}` : `x*${dec(p.l)}+${dec(p.u)}`, dec(p.v)],
    seconds: 55,
  }),
  3: lv<Src>({
    draw(r) {
      const v = r.pick(SOUND);
      const u = r.int(2, 30);
      const g = gcd(v, u);
      const p = { v, u, f: (v / g) * r.int(1, 12), front: r.pick([true, false]), scene: r.int(0, 1) };
      return g >= 2 && p.f >= 100 && p.f <= 2000 && tidy(v, p.f) ? p : null;
    },
    fallback: { v: 340, u: 20, f: 340, front: true, scene: 0 },
    ans: (p) => `(${p.v}${p.front ? '+' : '-'}${p.u})*${p.f}/${p.v}`,
    stem: (p) => `路邊的警報器不動，頻率是 $${p.f}\\ ${U.Hz}$，聲音每秒走 $${p.v}$ 公尺。你坐在${p.scene === 0 ? '車' : '火車'}上，以每秒 $${p.u}$ 公尺直直${p.front ? '朝它接近' : '離它而去'}。你聽到的頻率是多少 $${U.Hz}$？`,
    hints: (p) => [`先想方向：${p.front ? '接近' : '遠離'}時，聽到的頻率會比較高還是比較低？`, '警報器沒有動，空氣裡的波長不變；變的是你每秒遇到多長的一段波。', '用警報器的頻率求波長，再用你每秒遇到的長度除以波長。'],
    steps: (p) => [
      calc('空氣裡的波長', `${p.v}/${p.f}`, U.m, '警報器不動，波長就是聲速除以頻率。', PHY.waves),
      calc('你每秒遇到的長度', `${p.v}${p.front ? '+' : '-'}${p.u}`, U.m, p.front ? '你迎著聲音走。' : '你和聲音往同一邊走。'),
      { do: '除以波長', show: { l: `(${p.v}${p.front ? '+' : '-'}${p.u})/(${p.v}/${p.f})`, op: '=', r: String(((p.front ? p.v + p.u : p.v - p.u) * p.f) / p.v), unit: U.Hz }, why: `每秒遇到這麼多個波。${p.front ? '接近時變高' : '遠離時變低'}，和一開始的判斷一致。` },
    ],
    traps: (p) => [
      [`(${p.v}${p.front ? '-' : '+'}${p.u})*${p.f}/${p.v}`, `方向弄反了。${p.front ? '接近' : '遠離'}時，頻率應該變${p.front ? '高' : '低'}。`, 'concept'],
      [String(p.f), '這是警報器自己的頻率。你在動，每秒遇到的波數會不一樣。', 'concept'],
    ],
    verify: (p) => [p.front ? `x*(${p.v}/${p.f})-${p.u}` : `x*(${p.v}/${p.f})+${p.u}`, String(p.v)],
    seconds: 95,
  }),
});
export const DOPPLER: readonly GeneratorSpec[] = [source, observer];
