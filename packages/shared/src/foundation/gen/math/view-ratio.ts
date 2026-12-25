/** f.math.view-ratio 縮放、比例與透視圖（數B）。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { parseNumber, q, qDecimal, qDiv, qEq, qMul, qPow, qSub, qText, toQ, type Q } from '../../rational';
import { numberTraps, sid } from '../util';
import { val } from './kit-b';

const SKILL = sid('f.math.view-ratio');
const RATIO = sid('f.math.ratio');
const SIM = sid('f.math.similarity');
const dec = (v: Q): string => qDecimal(v, 4) ?? qText(v);

interface Scale {
  /** 1 地圖長度；2 圖形放大後的面積；3 模型的體積或由面積求長度。 */
  k: string;
  v: string;
  ctx: number;
}
const LENGTHS = ['兩個車站', '兩座橋', '學校和公園', '港口和燈塔'] as const;
const PAPERS = ['一張海報', '一面旗子', '一個標誌', '一幅插畫'] as const;
const SOLIDS = ['一座雕像', '一個儲水槽', '一塊岩石', '一個公仔'] as const;
const scale = defineGenerator<Scale>({
  skill: SKILL,
  family: 'scale',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const ctx = r.int(0, 3);
    if (level === 1) return { k: String(r.pick([5000, 10000, 20000, 25000, 50000])), v: dec(q(r.int(4, 60), 5)), ctx };
    if (level === 2) return { k: dec(r.pick([q(3, 2), q(2), q(5, 2), q(3), q(4), q(1, 2), q(6, 5), q(4, 5)])), v: String(r.int(2, 30) * 100), ctx };
    // 水槽的高取幾公尺以內，公仔取幾十公分以內。
    return { k: String(r.pick(ctx === 1 ? [2, 3, 4, 5] : [2, 3, 4, 5, 10])), v: String(ctx === 1 ? r.int(4, 30) * 10 : ctx === 3 ? r.int(5, 30) : r.int(2, 30) * 5), ctx };
  },
  fallback: (level) => (level === 1 ? { k: '25000', v: '3.2', ctx: 0 } : level === 2 ? { k: '1.5', v: '400', ctx: 0 } : { k: '10', v: '50', ctx: 0 }),
  build(p, level) {
    const [k, v] = [toQ(p.k), toQ(p.v)];
    if (level === 1) {
      const cm = qMul(k, v);
      const ans = qDiv(cm, q(100));
      return {
        kind: 'number',
        stem: `一張地圖的比例尺是 $1:${p.k}$。地圖上${LENGTHS[p.ctx]!}相距 $${p.v}$ 公分，實際的直線距離是多少公尺？`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: cm, note: '算出來的是公分，題目要的是公尺，還要除以 $100$。', mistake: 'misread' },
          { v: qDiv(cm, q(1000)), note: '換單位時除以 $1000$ 了。$1$ 公尺是 $100$ 公分。', mistake: 'calculation' },
          { v: qDiv(k, qMul(v, q(100))), note: '用除的了。實際距離是地圖上長度的倍數，要用乘的。', mistake: 'concept', skill: RATIO },
        ]),
        hints: [`比例尺 $1:${p.k}$ 的意思是：地圖上 $1$ 公分，實際是 $${p.k}$ 公分。`, '地圖上的長度乘以同一個倍數，得到實際的公分數。', `先算 $${p.v}\\times${p.k}$，得到公分，再換成公尺。`],
        steps: [
          { do: '算出實際是多少公分', show: val(`${p.v}*${p.k}`, dec(cm)), why: '每一段長度都放大同樣的倍數。', skill: RATIO },
          { do: `換成公尺，是 $${dec(ans)}$ 公尺`, show: val(`${dec(cm)}/100`, dec(ans)), why: '$1$ 公尺等於 $100$ 公分。' },
        ],
        seconds: 45,
      };
    }
    if (level === 2) {
      const sq = qMul(k, k);
      const ans = qMul(sq, v);
      return {
        kind: 'number',
        stem: `把${PAPERS[p.ctx]!}的長和寬都變成原來的 $${p.k}$ 倍。原來的面積是 $${p.v}$ 平方公分，新的面積是多少平方公分？`,
        answer: dec(ans),
        traps: numberTraps(ans, [
          { v: qMul(k, v), note: '只乘了一次倍數。長和寬各乘一次，面積一共要乘兩次。', mistake: 'concept', skill: SIM },
          { v: qMul(qMul(k, q(2)), v), note: `「兩次」是連乘兩次 $${p.k}$，不是乘以 $2$。`, mistake: 'concept', skill: SIM },
          { v: qMul(qPow(k, 3), v), note: '乘了三次，那是體積的倍數。', mistake: 'concept', skill: SIM },
        ]),
        hints: ['先想：面積是由哪兩個長度相乘來的？', '長變成幾倍、寬變成幾倍，面積就把兩個倍數都乘上去。', `面積的倍數是 $${p.k}\\times${p.k}$。`],
        steps: [
          { do: '算出面積的倍數', show: val(`${p.k}*${p.k}`, dec(sq)), why: '長和寬都變了，所以倍數要乘兩次。', skill: SIM },
          { do: `新的面積是 $${dec(ans)}$ 平方公分`, show: val(`${p.v}*${dec(sq)}`, dec(ans)), why: '原來的面積乘以面積的倍數。' },
        ],
        seconds: 45,
      };
    }
    const cube = qPow(k, 3);
    const sq = qMul(k, k);
    if (p.ctx % 2 === 0) {
      const ans = qMul(v, cube);
      return {
        kind: 'number',
        stem: `${SOLIDS[p.ctx]!}的模型和實物形狀相同，長度的比是 $1:${p.k}$。模型的體積是 $${p.v}$ 立方公分，實物的體積是多少立方公分？`,
        answer: qText(ans),
        traps: numberTraps(ans, [
          { v: qMul(v, k), note: '只乘了一次。長、寬、高三個方向都放大，倍數要乘三次。', mistake: 'concept', skill: SIM },
          { v: qMul(v, sq), note: '乘了兩次，那是面積的倍數。體積有三個方向。', mistake: 'concept', skill: SIM },
          { v: qMul(v, qMul(k, q(3))), note: `「三次」是連乘三次 $${p.k}$，不是乘以 $3$。`, mistake: 'concept', skill: SIM },
        ]),
        hints: ['先想：體積是由幾個方向的長度相乘來的？', '每個方向的長度都變成同樣的倍數，體積就把倍數乘三次。', `體積的倍數是 $${p.k}^{3}$。`],
        steps: [
          { do: '算出體積的倍數', show: val(`${p.k}^3`, qText(cube)), why: '長、寬、高各乘一次。', skill: SIM },
          { do: `實物的體積是 $${qText(ans)}$ 立方公分`, show: val(`${p.v}*${qText(cube)}`, qText(ans)), why: '模型的體積乘以體積的倍數。' },
        ],
        seconds: 60,
      };
    }
    // 由表面積的比回推長度。
    const big = qMul(v, k);
    return {
      kind: 'number',
      stem: `大小兩個形狀相同的${SOLIDS[p.ctx]!.replace(/^一[座個塊]/, '')}，表面積的比是 $${qText(sq)}:1$。小的高 $${p.v}$ 公分，大的高多少公分？`,
      answer: qText(big),
      traps: numberTraps(big, [
        { v: qMul(v, sq), note: '直接用面積的比當長度的比了。面積的倍數是長度倍數乘兩次，要先開平方。', mistake: 'concept', skill: SIM },
        { v: qDiv(qMul(v, sq), q(2)), note: '把開平方做成除以 $2$ 了。要找的是「自己乘自己等於這個數」的數。', mistake: 'concept', skill: sid('f.math.radicals') },
        { v: qDiv(v, k), note: '方向反了，大的應該比較高。', mistake: 'careless' },
      ]),
      hints: ['題目給的是面積的比，要的是長度。', '面積的倍數，是長度的倍數乘兩次。', `想一想：哪一個數自己乘自己會等於 $${qText(sq)}$？`],
      steps: [
        { do: `長度的倍數是 $${p.k}$`, show: val(`sqrt(${qText(sq)})`, p.k), why: '面積的倍數是長度倍數的平方，所以要開平方。', skill: SIM },
        { do: `大的高 $${qText(big)}$ 公分`, show: val(`${p.v}*${p.k}`, qText(big)), why: '高是長度，用長度的倍數。', skill: RATIO },
      ],
      seconds: 70,
    };
  },
  // 反過來縮回去，看能不能得到題目給的數。
  judge(p, candidate, level) {
    const c = parseNumber(candidate)?.value;
    if (!c) return false;
    const [k, v] = [toQ(p.k), toQ(p.v)];
    if (level === 1) return qEq(qDiv(qMul(c, q(100)), k), v);
    if (level === 2) return qEq(qDiv(qDiv(c, k), k), v);
    return p.ctx % 2 === 0 ? qEq(qDiv(qDiv(qDiv(c, k), k), k), v) : qEq(qMul(qDiv(c, v), qDiv(c, v)), qMul(k, k)) && c.n > 0n;
  },
});

interface Eye {
  /** 畫面到眼睛 d、物體到眼睛 D（公尺）；物高 H（公尺）；畫面上的高 h（公分）。 */
  d: string;
  D: number;
  H: string;
  /** 第 3 級：近的東西的高與距離，或移動後的倍數。 */
  near?: { h: string; at: string };
}
const eye = defineGenerator<Eye>({
  skill: SKILL,
  family: 'eye-screen',
  version: 1,
  source: 'calc',
  draw(r, level) {
    if (level < 3) {
      const d = q(r.pick([1, 2, 4, 5]), 10); // 0.1、0.2、0.4、0.5 公尺
      const D = r.int(2, 40);
      const H = q(r.int(2, 60), 2);
      const h = qDiv(qMul(qMul(H, d), q(100)), q(D));
      return qDecimal(h, 2) === null || h.n <= 0n || Number(h.n) / Number(h.d) > 80 ? null : { d: dec(d), D, H: dec(H) };
    }
    const at = q(r.pick([1, 2, 4, 5, 8, 10]) * 5, 10);
    const h = q(r.int(2, 40) * 5, 100);
    const D = r.int(10, 400);
    const H = qMul(h, qDiv(q(D), at));
    return qDecimal(H, 1) === null || Number(H.n) / Number(H.d) > 200 || Number(H.n) / Number(H.d) < 3 ? null : { d: '0', D, H: dec(H), near: { h: dec(h), at: dec(at) } };
  },
  fallback: (level) => (level < 3 ? { d: '0.5', D: 10, H: '4' } : { d: '0', D: 60, H: '24', near: { h: '0.2', at: '0.5' } }),
  build(p, level) {
    const [d, H, D] = [toQ(p.d), toQ(p.H), q(p.D)];
    if (p.near) {
      const [h, at] = [toQ(p.near.h), toQ(p.near.at)];
      const n = qDiv(D, at);
      return {
        kind: 'number',
        stem: `把眼睛放在地面的高度往前看。前方 $${p.near.at}$ 公尺處直立一支高 $${p.near.h}$ 公尺的尺，剛好完全擋住 $${p.D}$ 公尺外的一座塔。塔高多少公尺？`,
        answer: dec(H),
        traps: numberTraps(H, [
          { v: qDiv(qMul(h, at), D), note: '比例放反了。塔比較遠，實際上要高很多才會看起來一樣高。', mistake: 'concept', skill: RATIO },
          { v: qMul(h, qSub(n, q(1))), note: '用了尺到塔的距離。兩個三角形的底都要從**眼睛**開始量。', mistake: 'concept', skill: SIM },
          { v: qMul(h, D), note: '忘了除以眼睛到尺的距離。', mistake: 'careless', skill: RATIO },
        ]),
        hints: ['從側面畫：眼睛、尺的頂端、塔頂在同一條直線上。', '這兩個直角三角形形狀相同，高和距離的比相等，距離都從眼睛量起。', `塔的距離是尺的 $${dec(n)}$ 倍，高度也是同樣的倍數。`],
        steps: [
          { do: '算出塔的距離是尺的幾倍', show: val(`${p.D}/${p.near.at}`, dec(n)), why: '兩個三角形都以眼睛為頂點，角度相同，所以形狀相同。', skill: SIM },
          { do: `高度也放大同樣的倍數，塔高 $${dec(H)}$ 公尺`, show: val(`${p.near.h}*${dec(n)}`, dec(H)), why: '相似三角形的對應邊，倍數相同。', skill: RATIO },
        ],
        seconds: 75,
      };
    }
    const cm = qMul(d, q(100));
    const h = qDiv(qMul(H, cm), D);
    const setup = `透明的畫板直立在眼睛前方 $${dec(cm)}$ 公分處，隔著它把看到的東西照著描下來。`;
    if (level === 1)
      return {
        kind: 'number',
        stem: `${setup}一棵高 $${p.H}$ 公尺的樹離眼睛 $${p.D}$ 公尺，在畫板上會描成多少公分高？`,
        answer: dec(h),
        traps: numberTraps(h, [
          { v: qDiv(qMul(D, cm), H), note: '比例放反了。距離越遠，畫出來要越小，所以距離在分母。', mistake: 'concept', skill: RATIO },
          { v: qDiv(qMul(H, d), D), note: '單位是公尺。題目要的是公分。', mistake: 'misread' },
          { v: qMul(H, q(100)), note: '這是樹真正的高度換成公分，還沒有縮小。', mistake: 'concept' },
        ]),
        hints: ['從側面畫：眼睛是頂點，畫板和樹是兩條平行的直線。', '兩個三角形形狀相同：畫面的高和畫板距離的比，等於樹高和樹的距離的比。', `樹高是距離的 $\\dfrac{${p.H}}{${p.D}}$，畫板離眼睛 $${dec(cm)}$ 公分，用同樣的比算。`],
        steps: [
          { do: '設畫出來高 $x$ 公分，寫成比例', show: val(`x/${dec(cm)}`, `${p.H}/${p.D}`, { at: { x: dec(h) } }), why: '同一個三角形裡，高和距離都用同一種單位，比值就不受單位影響。', skill: SIM },
          { do: `兩邊都乘 $${dec(cm)}$，畫出來高 $${dec(h)}$ 公分`, show: val('x', `${dec(cm)}*${p.H}/${p.D}`, { at: { x: dec(h) }, iff: { l: `x/${dec(cm)}`, op: '=', r: `${p.H}/${p.D}` } }), why: '解比例式。', skill: RATIO },
        ],
        seconds: 60,
      };
    return {
      kind: 'number',
      stem: `${setup}一根高 $${p.H}$ 公尺的柱子，在畫板上描出來高 $${dec(h)}$ 公分。柱子離眼睛多少公尺？`,
      answer: String(p.D),
      traps: numberTraps(D, [
        { v: qDiv(qMul(H, h), cm), note: '比例放反了。柱子比畫出來的高很多，所以距離也比畫板遠很多。', mistake: 'concept', skill: RATIO },
        { v: qDiv(H, h), note: '只比了高度，還要乘上畫板到眼睛的距離。', mistake: 'careless', skill: SIM },
        { v: qMul(D, q(100)), note: '單位是公分。題目要的是公尺。', mistake: 'misread' },
      ]),
      hints: ['從側面畫：眼睛是頂點，畫板和柱子是兩條平行的直線。', '兩個三角形形狀相同，高和距離的比相等。', `畫面上的高和畫板距離的比是 $\\dfrac{${dec(h)}}{${dec(cm)}}$，柱子也要是同樣的比。`],
      steps: [
        { do: '設柱子離眼睛 $x$ 公尺，寫成比例', show: val(`${p.H}/x`, `${dec(h)}/${dec(cm)}`, { at: { x: String(p.D) } }), why: '兩個相似三角形，高和距離的比相等。', skill: SIM },
        { do: `交叉相乘再除，柱子離眼睛 $${p.D}$ 公尺`, show: val(`${p.H}*${dec(cm)}/${dec(h)}`, String(p.D)), why: '未知數在分母，先交叉相乘。', skill: RATIO },
      ],
      seconds: 75,
    };
  },
  // 視線的斜率相同：把候選值放回去，兩處的「高÷距離」要相等。
  judge(p, candidate, level) {
    const c = parseNumber(candidate)?.value;
    if (!c || c.n <= 0n) return false;
    const [H, D] = [toQ(p.H), q(p.D)];
    if (p.near) return qEq(qMul(c, toQ(p.near.at)), qMul(toQ(p.near.h), D));
    if (level === 1) return qEq(qMul(qDiv(c, q(100)), D), qMul(H, toQ(p.d)));
    // 第 2 級：畫面上的高（公尺）是題目給的；照候選距離算出來的視線斜率要一樣。
    const h = qDiv(qMul(H, toQ(p.d)), D);
    return qEq(qMul(h, c), qMul(H, toQ(p.d)));
  },
});

export const VIEW_RATIO: readonly GeneratorSpec[] = [scale, eye];
