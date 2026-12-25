/** f.math.modeling 把文字題列成式子。先選未知數的真值，再寫故事；judge 照故事重走一次，不解方程式。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import { q, qAdd, qDecimal, qDiv, qEq, qMul, qText, type Q } from '../../rational';
import type { Step } from '../../types';
import { numberTraps, sid } from '../util';
import { S, T, W, cand, eq, evalExpr, gcd, hints, lcm, linear, me, near, texExpr, thenEq } from './kit-a';

const SKILL = sid('f.math.modeling');
const num = (v: Q): number => Number(v.n) / Number(v.d);
interface Am {
  x: number;
  a: number;
  b: number;
  c: number;
  d: number;
  scene: number;
}
const amount = defineGenerator<Am>({
  skill: SKILL,
  family: 'amount',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const scene = r.int(0, 2);
    if (level === 1) {
      const p = { x: r.int(8, 90), a: r.int(2, 5), b: r.nonzero(-20, 30), c: 0, d: 0, scene };
      // 「幾倍少幾」扣完之後，還是要比原來的多。
      return p.a * p.x + p.b <= p.x ? null : p;
    }
    if (level === 2) {
      const [a, b] = [r.int(6, 40) * 10, r.int(2, 30) * 10];
      const n = r.int(12, 60);
      const x = r.int(3, n - 3);
      return a <= b || x * 2 === n ? null : { x, a, b, c: n, d: 0, scene };
    }
    // 會員費 c、會員每次 b、一般每次 a → 至少幾次會員比較省
    const [a, b] = [r.int(8, 40) * 10, r.int(4, 30) * 10];
    const c = r.int(3, 40) * 50;
    const n = c / (a - b);
    return a - b < 20 || n < 4 || n > 40 ? null : { x: Math.floor(n) + 1, a, b, c, d: 0, scene };
  },
  fallback: (level) => (level === 1 ? { x: 30, a: 2, b: 10, c: 0, d: 0, scene: 0 } : level === 2 ? { x: 20, a: 300, b: 200, c: 50, d: 0, scene: 0 } : { x: 11, a: 150, b: 100, c: 500, d: 0, scene: 0 }),
  build(p, level) {
    if (level === 1) {
      const y = p.a * p.x + p.b;
      const t = p.x + y;
      const more = `${p.b > 0 ? '多' : '少'} $${Math.abs(p.b)}$`;
      const [A, B, thing, u, both] = ([['姊姊', '弟弟', '貼紙', '張', '兩人'], ['甲箱', '乙箱', '球', '顆', '兩箱'], ['週日', '週六', '客人', '位', '兩天']] as const)[p.scene]!;
      const st = eq(`x+(${linear(q(p.a), q(p.b))})`, `${t}`, { x: p.x });
      const st2 = thenEq(st, linear(q(p.a + 1), q(p.b)), `${t}`);
      return {
        kind: 'number',
        stem: `${A}的${thing}比${B}的 $${p.a}$ 倍${more} ${u}，${both}一共有 $${t}$ ${u}${thing}，${B}有幾${u}${thing}？`,
        answer: `${p.x}`,
        traps: numberTraps(q(p.x), [
          T(q(t - p.b, p.a), `總數包含${both}的，$x$ 要有 $1+${p.a}$ 份，不是 $${p.a}$ 份。`),
          T(q(t + p.b, p.a + 1), `「${p.b > 0 ? '多' : '少'}」的那一塊移項時加減弄反了。`, 'calculation', 'linear-eq'),
          T(y, `這是${A}的${thing}，題目問${B}。`, 'misread'),
          T(q(t, p.a + 1), `「${p.b > 0 ? '多' : '少'} $${Math.abs(p.b)}$」沒有算進去。`, 'careless'),
        ]),
        hints: hints(`${p.x}`, `「比${B}的 $${p.a}$ 倍${p.b > 0 ? '多' : '少'}」是以${B}為基準，所以設${B}有 $x$ ${u}。`, `${A}就有 $${linearTex(p.a, p.b)}$ ${u}。`, `${both}相加：${me(`x+${linear(q(p.a), q(p.b))}`, t)}。`, '把兩個數量相加，等於總數。'),
        steps: [S(`設${B}有 $x$ ${u}，${A}有 $${linearTex(p.a, p.b)}$ ${u}，相加等於總數`, st, '拿來比較的基準設成 $x$，另一個就寫得出來。'), S('合併同類項', st2, '$x$ 也算一份，不要漏掉。', 'algebra-expr'), S(`解出 $x=${p.x}$`, thenEq(st2, 'x', `${p.x}`), `檢查：${A}有 $${y}$ ${u}，相加正好是 $${t}$ ${u}。`, 'linear-eq')],
        seconds: 70,
      };
    }
    if (level === 2) {
      const T0 = p.a * p.x + p.b * (p.c - p.x);
      const [w, A, B, u] = ([['音樂會', '一般票', '學生票', '張'], ['園遊會攤位', '大份餐點', '小份餐點', '份'], ['展覽', '全日票', '半日票', '張']] as const)[p.scene]!;
      const st = eq(`${p.a}*x+${p.b}*(${p.c}-x)`, `${T0}`, { x: p.x });
      const st2 = thenEq(st, linear(q(p.a - p.b), q(p.b * p.c)), `${T0}`);
      return {
        kind: 'number',
        stem: `${w}賣${A}和${B}，${A}每${u} $${p.a}$ 元，${B}每${u} $${p.b}$ 元。一共賣出 $${p.c}$ ${u}，收入 $${T0}$ 元，${A}賣了幾${u}？`,
        answer: `${p.x}`,
        traps: numberTraps(q(p.x), [
          T(p.c - p.x, `這是${B}的數量。`, 'misread'),
          T(q(T0, p.a + p.b), '兩種的數量不一樣，不能都設成 $x$。'),
          T(q(p.c, 2), '不能假設兩種各賣一半，要用收入來決定。', 'guess'),
          T(q(T0, p.a), `收入包含兩種，不能全部當成${A}。`, 'careless'),
        ]),
        hints: hints(`${p.x}`, `設${A}賣了 $x$ ${u}，${B}怎麼用 $x$ 表示？`, `一共 $${p.c}$ ${u}，所以${B}是 $${p.c}-x$ ${u}。`, `先假設全部都是${B}，收入是 $${p.b * p.c}$ 元；每換一${u}，收入多 $${p.a - p.b}$ 元。`, '用「單價乘數量」列出總收入。'),
        steps: [S(`設${A}是 $x$，${B}是 $${p.c}-x$，收入相加`, st, '「一共」可以把第二個未知數寫成總數減去 $x$。'), S('打開括號、合併', st2, `$${p.b}$ 要乘到括號裡的每一項。`, 'algebra-expr'), S(`解出 $x=${p.x}$`, thenEq(st2, 'x', `${p.x}`), `檢查：${B}是 $${p.c - p.x}$ ${u}，收入加起來正好對。`, 'linear-eq')],
        seconds: 90,
      };
    }
    const lim = q(p.c, p.a - p.b);
    const exact = lim.d === 1n;
    const [w, fee, u] = ([['泳池', '會員年費', '次'], ['腳踏車出租店', '會員年費', '天'], ['健身教室', '月費', '堂']] as const)[p.scene]!;
    const st = { l: `${p.c}+${p.b}*x`, op: '<' as const, r: `${p.a}*x`, at: { x: String(p.x) } };
    const st2 = { l: `${p.a - p.b}*x`, op: '>' as const, r: `${p.c}`, at: { x: String(p.x) }, iff: { l: st.l, op: st.op, r: st.r } };
    return {
      kind: 'number',
      stem: `${w}有兩種付費方式。甲：每${u} $${p.a}$ 元。乙：先付${fee} $${p.c}$ 元，之後每${u} $${p.b}$ 元。至少要幾${u}，乙的總費用才會比甲少？`,
      answer: `${p.x}`,
      traps: numberTraps(q(p.x), [
        T(exact ? num(lim) : p.x - 1, exact ? `$${num(lim)}$ ${u}時兩種一樣貴，還沒有比較少。` : `這時乙還是比較貴，代進去算算看。`, 'overreach'),
        T(q(p.c, p.a), `每${u}省下來的是 $${p.a}-${p.b}$ 元，不是 $${p.a}$ 元。`),
        T(exact ? null : lim, `${u}數要是整數，而且要超過這個數。`, 'misread'),
        T(q(p.c, p.b), `要比較的是兩種方式的「差」，不是只看乙的單價。`, 'logic'),
      ]),
      hints: hints(`${p.x}`, `設用了 $x$ ${u}，分別寫出甲和乙的總費用。`, `乙的總費用是 $${p.c}+${p.b}x$，「比甲少」就是小於 $${p.a}x$。`, `每${u}乙可以省 $${p.a - p.b}$ 元，要省超過 $${p.c}$ 元才划算。`, '列出不等式，再找最小的整數。'),
      steps: [
        S(`設用了 $x$ ${u}，乙比甲少`, st, '「少」要寫成小於，不是等於。', 'inequality'),
        S(`整理：每${u}省 $${p.a - p.b}$ 元，要省超過 $${p.c}$ 元`, st2, '兩邊都減去乙的單價那一項。', 'inequality'),
        S(`$x$ 要大於 $${linTex(lim)}$，最小的整數是 $${p.x}$`, { l: 'x', op: '>', r: qText(lim), at: { x: String(p.x) }, iff: { l: st2.l, op: st2.op, r: st2.r } }, exact ? `剛好 $${num(lim)}$ ${u}時一樣貴，所以要再多一${u}。` : `${u}數是整數，取比它大的第一個整數。`),
      ],
      seconds: 110,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v || v.d !== 1n || v.n < 0n) return false;
    const n = Number(v.n);
    if (level === 1) return n + n * p.a + p.b === p.x + p.a * p.x + p.b;
    if (level === 2) {
      let sum = 0;
      for (let i = 0; i < p.c; i++) sum += i < n ? p.a : p.b;
      return n <= p.c && sum === p.a * p.x + p.b * (p.c - p.x);
    }
    for (let k = 1; k <= 60; k++) if (p.c + p.b * k < p.a * k) return k === n;
    return false;
  },
});
const linearTex = (a: number, b: number): string => me(linear(q(a), q(b)), 0).slice(1, -3);
const linTex = (v: Q): string => me('x', qText(v)).slice(3, -1);

interface Mo {
  /** 第 1 級：時速 u、分鐘 t；第 2 級：兩速度 u、v 與距離或先走時間；第 3 級：去 u、回 v 或甲 u 小時、乙 v 小時完工。 */
  u: number;
  v: number;
  t: number;
  kind: number;
}
const rate = defineGenerator<Mo>({
  skill: SKILL,
  family: 'rate',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const kind = r.int(0, 1);
    if (level === 1) {
      // 速度要合理：騎車時速 12–30 公里；走路每分鐘 40–95 公尺。
      const p = { u: kind ? r.int(8, 19) * 5 : r.int(12, 30), v: 0, t: r.pick([10, 12, 15, 20, 24, 25, 30, 35, 36, 40, 45, 48, 50]), kind };
      return kind === 0 && (p.u * p.t) % 30 ? null : p;
    }
    if (level === 2) {
      // 走路每分鐘 40–90 公尺，跑步每分鐘 100–200 公尺。
      const [u, v] = kind === 0 ? [r.int(8, 18) * 5, r.int(8, 18) * 5] : [r.int(10, 20) * 10, r.int(4, 9) * 10];
      const t = r.int(3, 20);
      if (kind === 0) return u === v ? null : { u, v, t, kind };
      // 追趕：妹妹先走 s 分鐘，哥哥 t 分鐘追上：u t＝v (t+s)
      return ((u - v) * t) % v || (u - v) * t < v || (u - v) * t > 30 * v ? null : { u, v, t, kind };
    }
    if (kind === 0) {
      // 車速 40–100 公里，單程不超過 400 公里。
      const p = { u: r.int(8, 20) * 5, v: r.int(8, 20) * 5, t: r.int(1, 4), kind };
      return p.u === p.v || ((p.u * p.v) / gcd(p.u, p.v)) * p.t > 400 ? null : p;
    }
    const [u, v] = [r.int(2, 15), r.int(2, 15)];
    if (u === v) return null;
    return { u, v, t: 0, kind };
  },
  fallback: (level) => (level === 1 ? { u: 12, v: 0, t: 20, kind: 0 } : level === 2 ? { u: 80, v: 60, t: 10, kind: 0 } : { u: 3, v: 6, t: 0, kind: 1 }),
  build(p, level) {
    if (level === 1) {
      if (p.kind === 0) {
        const d = q(p.u * p.t, 60);
        return {
          kind: 'number',
          stem: `腳踏車的時速是 $${p.u}$ 公里，騎了 $${p.t}$ 分鐘，一共騎了幾公里？`,
          answer: qText(d),
          traps: numberTraps(d, [T(p.u * p.t, '時速是「每小時」走的距離，分鐘要先換成小時。', 'misread'), T(q(p.u, p.t), '距離是速度「乘」時間，不是除。'), T(q(p.u * p.t, 100), '一小時是 $60$ 分鐘，不是 $100$ 分鐘。', 'careless')]),
          hints: hints(qText(d), '時速 $' + p.u + '$ 公里的意思是：$60$ 分鐘走 $' + p.u + '$ 公里。', '單位要一致，先把分鐘換成小時。', `$${p.t}$ 分鐘是 $\\dfrac{${p.t}}{60}$ 小時，再乘以時速。`, '時間換成小時之後，再乘以時速。'),
          steps: [S('分鐘換成小時', eq(`${p.t}/60`, qText(q(p.t, 60))), '時速的時間單位是小時，兩邊要用同一種單位。', 'fractions'), S(`距離是速度乘時間，得到 $${linTex(d)}$ 公里`, eq(`${p.u}*${p.t}/60`, qText(d)), '每小時走多少，乘上幾小時。', 'fractions')],
          seconds: 45,
        };
      }
      // 每分鐘走 u 公尺，走 t 分鐘，幾公里（小數）
      const s = p.u;
      const d = q(s * p.t, 1000);
      return {
        kind: 'number',
        stem: `小宇每分鐘走 $${s}$ 公尺，走了 $${p.t}$ 分鐘，一共走了幾公里？（$1$ 公里是 $1000$ 公尺）`,
        answer: qDecimal(d, 4) ?? qText(d),
        traps: numberTraps(d, [T(s * p.t, '這是公尺，題目問的是公里。', 'misread'), T(q(s * p.t, 100), '$1$ 公里是 $1000$ 公尺，不是 $100$ 公尺。', 'careless'), T(q(s, p.t), '距離是速度「乘」時間，不是除。')]),
        hints: hints(qDecimal(d, 4) ?? qText(d), '每分鐘走多少，乘上走了幾分鐘，就是總距離。', '先算出公尺，再換成公里。', `一共 $${s * p.t}$ 公尺，除以 $1000$。`, '公尺換公里，要除以 $1000$。'),
        steps: [S('速度乘時間，先求公尺', eq(`${s}*${p.t}`, `${s * p.t}`), '速度的單位是「公尺／分鐘」，乘上分鐘就剩下公尺。', 'integers'), S(`換成公里，得到 $${qDecimal(d, 4) ?? qText(d)}$ 公里`, eq(`${s * p.t}/1000`, qText(d)), '公里比公尺大，所以數字會變小。', 'fractions')],
        seconds: 45,
      };
    }
    if (level === 2) {
      if (p.kind === 0) {
        const D = (p.u + p.v) * p.t;
        const st = eq(`${p.u}*x+${p.v}*x`, `${D}`, { x: p.t });
        return {
          kind: 'number',
          stem: `甲、乙兩人相距 $${D}$ 公尺，同時出發、面對面走。甲每分鐘走 $${p.u}$ 公尺，乙每分鐘走 $${p.v}$ 公尺，幾分鐘後兩人相遇？`,
          answer: `${p.t}`,
          traps: numberTraps(q(p.t), [T(q(D, Math.abs(p.u - p.v)), '面對面走，每分鐘靠近的是速度的和，不是差。'), T(q(D, p.u), '這是只有甲在走的時間，乙也在走。', 'careless'), T(q(2 * D, p.u + p.v), '兩人合起來走一段路程，不是各走一整段。', 'logic')]),
          hints: hints(`${p.t}`, '畫一條線段，兩端各放一個人，想想一分鐘後距離剩多少。', '相遇時，兩人走的距離加起來等於原來的距離。', `每分鐘一共靠近 $${p.u + p.v}$ 公尺。`, '用原來的距離除以每分鐘靠近的距離。'),
          steps: [S('設 $x$ 分鐘後相遇，兩人走的距離相加', st, '兩個人走的路合起來，正好是整段路。'), S(`解出 $x=${p.t}$`, thenEq(st, 'x', `${p.t}`), `每分鐘靠近 $${p.u + p.v}$ 公尺。`, 'linear-eq')],
          seconds: 70,
        };
      }
      const s = ((p.u - p.v) * p.t) / p.v;
      const st = eq(`${p.u}*x`, `${p.v}*(x+${s})`, { x: p.t });
      return {
        kind: 'number',
        stem: `妹妹每分鐘走 $${p.v}$ 公尺，先出門 $${s}$ 分鐘後，哥哥才沿同一條路跑去追她，每分鐘跑 $${p.u}$ 公尺。哥哥出發幾分鐘後追上？`,
        answer: `${p.t}`,
        traps: numberTraps(q(p.t), [T(p.t + s, '這是妹妹走的總時間，題目問的是哥哥跑多久。', 'misread'), T(q(p.v * s, p.u + p.v), '同方向走，每分鐘追近的是速度的差，不是和。'), T(q(p.v * s, p.u), '哥哥跑到妹妹原來的位置時，她又往前走了。', 'logic')]),
        hints: hints(`${p.t}`, '追上的時候，兩個人走的「距離」一樣。', `設哥哥跑了 $x$ 分鐘，妹妹就走了 $x+${s}$ 分鐘。`, `妹妹先走了 $${p.v * s}$ 公尺，哥哥每分鐘追近 $${p.u - p.v}$ 公尺。`, '用兩人的距離相等列式。'),
        steps: [S(`設哥哥跑 $x$ 分鐘，妹妹走 $x+${s}$ 分鐘，距離相等`, st, '從同一個地方出發、走同一條路，追上時兩人的距離一樣。'), S(`解出 $x=${p.t}$`, thenEq(st, 'x', `${p.t}`), `也可以想成：先差 $${p.v * s}$ 公尺，每分鐘追近 $${p.u - p.v}$ 公尺。`, 'linear-eq')],
        seconds: 85,
      };
    }
    if (p.kind === 0) {
      // 去 u、回 v（公里／小時），單程 d＝lcm·t → 平均速率 2uv/(u+v)
      const g = gcd(p.u, p.v);
      const d = ((p.u * p.v) / g) * p.t;
      const [t1, t2] = [d / p.u, d / p.v];
      const avg = q(2 * d, t1 + t2);
      return {
        kind: 'number',
        stem: `一輛車從甲地到乙地，去程時速 $${p.u}$ 公里，回程走同一條路，時速 $${p.v}$ 公里。單程是 $${d}$ 公里，來回全程的平均時速是幾公里？${avg.d > 1n ? '（可以寫分數）' : ''}`,
        answer: qText(avg),
        traps: numberTraps(avg, [T(q(p.u + p.v, 2), '兩段花的時間不一樣，不能直接把兩個速度平均。'), T(q(d, t1 + t2), '來回一共走了兩個單程。', 'careless'), T(t1 + t2, '這是總共花的時間，題目問的是平均時速。', 'misread')]),
        hints: hints(qText(avg), '平均時速是「總距離」除以「總時間」。', '去程和回程的時間要分開算。', `去程 $${t1}$ 小時、回程 $${t2}$ 小時，總距離是 $${2 * d}$ 公里。`, '求出總距離和總時間，再相除。'),
        steps: [S('去程的時間', eq(`${d}/${p.u}`, `${t1}`), '時間是距離除以速度。', 'integers'), S('回程的時間', eq(`${d}/${p.v}`, `${t2}`), '慢的那一段花比較多時間。', 'integers'), S(`總距離除以總時間，平均時速是 $${linTex(avg)}$ 公里`, eq(`2*${d}/(${t1}+${t2})`, qText(avg)), '慢的那段走得比較久，所以平均會靠近慢的速度。', 'fractions')],
        seconds: 95,
      };
    }
    const ans = q(p.u * p.v, p.u + p.v);
    const L = lcm(p.u, p.v);
    const whole = `${L / p.u === 1 ? '' : `${L / p.u}*`}x+${L / p.v === 1 ? '' : `${L / p.v}*`}x`;
    const st = eq(`x/${p.u}+x/${p.v}`, '1', { x: ans });
    const steps: Step[] = [
      S('設一起做 $x$ 小時完成，兩人各做的部分加起來是全部', st, `甲一小時做 $\\dfrac{1}{${p.u}}$，乙一小時做 $\\dfrac{1}{${p.v}}$，全部當成 $1$。`, 'fractions'),
      S(`兩邊乘 $${L}$，去掉分母`, thenEq(st, whole, `${L}`), '每一項都要乘。', 'linear-eq'),
      S(`解出 $x=${linTex(ans)}$`, thenEq(eq(whole, `${L}`, { x: ans }), 'x', qText(ans)), '兩個人一起做，一定比任何一個人自己做快。', 'linear-eq'),
    ];
    return {
      kind: 'number',
      stem: `把一間房子的牆壁刷上油漆，甲單獨做要 $${p.u}$ 小時，乙單獨做要 $${p.v}$ 小時。兩人一起做，要幾小時完成？${ans.d > 1n ? '（可以寫分數）' : ''}`,
      answer: qText(ans),
      traps: numberTraps(ans, [T(q(p.u + p.v, 2), '一起做會更快，不會是兩個時間的平均。'), T(p.u + p.v, '時間不能相加。一起做的時間一定比單獨做短。', 'logic'), T(q(1, p.u + p.v), '要先算兩人一小時各做幾分之幾，再相加。', 'concept', 'fractions'), T(q(p.u + p.v, p.u * p.v), '這是一小時完成的部分，還要倒過來。', 'careless', 'fractions')]),
      hints: hints(qText(ans), '把整個工作當成 $1$，看每個人一小時做多少。', `甲一小時做 $\\dfrac{1}{${p.u}}$，乙一小時做 $\\dfrac{1}{${p.v}}$。`, `一小時合起來做 $${linTex(q(p.u + p.v, p.u * p.v))}$。`, '用 $1$ 除以一小時合起來做的部分。'),
      steps,
      seconds: 95,
    };
  },
  judge(p, c, level) {
    const v = cand(c);
    if (!v || v.n <= 0n) return false;
    const n = num(v);
    const z = (d: number): boolean => Math.abs(d) < 1e-9;
    // 一分鐘一分鐘累加。
    if (level === 1) {
      let s = q(0);
      for (let i = 0; i < p.t; i++) s = qAdd(s, p.kind === 0 ? q(p.u, 60) : q(p.u, 1000));
      return qEq(s, v);
    }
    if (level === 2) {
      if (p.kind === 0) {
        let gap = (p.u + p.v) * p.t;
        let m0 = 0;
        for (; gap > 0; m0++) gap -= p.u + p.v;
        return gap === 0 && n === m0;
      }
      let lead = (p.u - p.v) * p.t;
      let m0 = 0;
      for (; lead > 0; m0++) lead += p.v - p.u;
      return lead === 0 && n === m0;
    }
    // 平均時速：同樣的總時間用平均速度走，距離一樣；合作：兩人做的量加起來是 1。
    if (p.kind === 0) return qEq(qMul(v, qAdd(q(1, p.u), q(1, p.v))), q(2));
    return z(n / p.u + n / p.v - 1) && qEq(qAdd(qDiv(v, q(p.u)), qDiv(v, q(p.v))), q(1));
  },
});

interface Eq {
  x: number;
  a: number;
  b: number;
  c: number;
  d: number;
  kind: number;
}
const story = (p: Eq, level: number): { stem: string; ok: [string, string]; bad: ReadonlyArray<readonly [string, string, string, Parameters<typeof W>[2]?]>; hint: string; why: string } => {
  const { x, a, b, c, d } = p;
  if (level === 1) {
    if (p.kind === 0) {
      const more = b > 0;
      const t = x + a * x + b;
      return {
        stem: `小安有 $x$ 元，小宇的錢比小安的 $${a}$ 倍${more ? '多' : '少'} $${Math.abs(b)}$ 元，兩人一共有 $${t}$ 元。`,
        ok: [`x+${linear(q(a), q(b))}`, `${t}`],
        bad: [
          [`x+${linear(q(a), q(-b))}`, `${t}`, `「${more ? '多' : '少'}」要用${more ? '加' : '減'}的。`, 'misread'],
          [linear(q(a), q(b)), `${t}`, '這只有小宇的錢，漏了小安的 $x$。', 'careless'],
          [`x+${a}*(x${more ? '+' : '-'}${Math.abs(b)})`, `${t}`, `是「$${a}$ 倍」之後再${more ? '加' : '減'}，不是先${more ? '加' : '減'}再乘。`],
          [`x+${linear(q(a), q(0))}`, `${t}`, `「${more ? '多' : '少'} $${Math.abs(b)}$ 元」沒有寫進去。`, 'careless'],
        ],
        hint: `小宇的錢用 $x$ 表示是 $${linearTex(a, b)}$。`,
        why: '「一共」就是相加。',
      };
    }
    const pay = Math.ceil((a * x + 1) / 100) * 100;
    const back = pay - a * x;
    return {
      stem: `筆記本每本 $${a}$ 元，買了 $x$ 本，付 $${pay}$ 元，找回 $${back}$ 元。`,
      ok: [`${pay}-${a}*x`, `${back}`],
      bad: [
        [`${a}*x-${pay}`, `${back}`, '找回的錢是「付的錢減去買東西的錢」，減的順序反了。', 'logic'],
        [`${a}*x`, `${back}`, '找回的錢不是買筆記本花的錢。', 'misread'],
        [`${a}*x`, `${pay}`, '這樣就沒有找錢了。', 'careless'],
        [`${pay}+${a}*x`, `${back}`, '買東西是花錢，要用減的。', 'logic'],
      ],
      hint: `買筆記本一共花了 $${a}x$ 元。`,
      why: '付的錢減去花掉的，就是找回來的。',
    };
  }
  if (level === 2) {
    if (p.kind === 0)
      return {
        stem: `老師把一盒糖分給 $x$ 位學生。每人分 $${a}$ 顆，會剩下 $${b}$ 顆；每人分 $${c}$ 顆，會不夠 $${d}$ 顆。`,
        ok: [`${a}*x+${b}`, `${c}*x-${d}`],
        bad: [
          [`${a}*x-${b}`, `${c}*x+${d}`, '「剩下」表示糖比分掉的多，要用加的；「不夠」才用減的。', 'logic'],
          [`${a}*x+${b}`, `${c}*x+${d}`, '「不夠」表示糖比需要的少，要用減的。', 'misread'],
          [`${a}*x`, `${c}*x-${d}`, `漏了剩下的 $${b}$ 顆。`, 'careless'],
          [`${a}*x+${c}*x`, `${b}+${d}`, '兩種分法是同一盒糖，應該是「總數相等」，不是加起來。'],
        ],
        hint: `糖的總數沒有變。第一種分法：總數是 $${a}x+${b}$。`,
        why: '兩種分法用的是同一盒糖，所以兩個總數相等。',
      };
    const t = a * x + b * (c - x);
    return {
      stem: `$${c}$ 位同學去看展覽，其中 $x$ 位買 $${a}$ 元的套票，其他人買 $${b}$ 元的單人票，一共花了 $${t}$ 元。`,
      ok: [`${a}*x+${b}*(${c}-x)`, `${t}`],
      bad: [
        [`${a}*x+${b}*x`, `${t}`, '買單人票的人不是 $x$ 位，是剩下的那些人。'],
        [`${a}*(${c}-x)+${b}*x`, `${t}`, '兩種票價配錯人了。$x$ 位買的是套票。', 'misread'],
        [`${a}*x+${b}*(x-${c})`, `${t}`, '剩下的人數是「全部減去 $x$」，順序反了。', 'logic'],
        [`${a}*x+${c}-x`, `${t}`, `剩下的人數還沒乘上票價 $${b}$。`, 'careless'],
      ],
      hint: `買單人票的有 $${c}-x$ 位。`,
      why: '每一種票都是「票價乘人數」，再加起來。',
    };
  }
  if (p.kind === 0) {
    const [up, off] = [qDecimal(q(100 + a, 100), 2)!, qDecimal(q(b, 10), 1)!];
    const res = qText(q(x * (100 + a) * b, 1000));
    const [u1, o1] = [qDecimal(q(a, 100), 2)!, qDecimal(q(10 - b, 10), 1)!];
    return {
      stem: `一件外套原來賣 $x$ 元，先漲價 $${a}\\%$，再打 $${b}$ 折，最後賣 $${res}$ 元。`,
      ok: [`x*${up}*${off}`, res],
      bad: [
        [`x*${u1}*${off}`, res, `漲價之後是原來的 $${100 + a}\\%$，不是只剩漲的那 $${a}\\%$。`],
        [`x*${up}*${o1}`, res, `打 $${b}$ 折是付原價的 $${b * 10}\\%$，不是便宜 $${b * 10}\\%$。`, 'word_meaning'],
        [`x*(${up}+${off})`, res, '兩次變動是接著算，要一直乘下去，不能把倍數相加。'],
        [`x*(1+${u1}-${o1})`, res, '第二次是用「漲過的價錢」打折，不是用原價，所以百分率不能直接加減。'],
      ],
      hint: `漲價後是 $${up}x$ 元，再打 $${b}$ 折。`,
      why: '每一次都是用「當時的價錢」去乘。',
    };
  }
  const t = qText(qAdd(q(x, a), q(x, b)));
  return {
    stem: `從家裡到海邊的距離是 $x$ 公里。去的時候時速 $${a}$ 公里，回來走同一條路，時速 $${b}$ 公里，來回一共花了 $${linTex(qAdd(q(x, a), q(x, b)))}$ 小時（不算停留）。`,
    ok: [`x/${a}+x/${b}`, t],
    bad: [
      [`${a}*x+${b}*x`, t, '時間是距離「除以」速度，不是相乘。'],
      [`2*x/(${a}+${b})`, t, '兩段的速度不同，時間要分開算，不能把速度加起來。'],
      [`x/${a}-x/${b}`, t, '來回的時間要相加。', 'logic'],
      [`x/(${a}+${b})`, t, '速度不能這樣加。去和回是兩段路，時間分開算。'],
    ],
    hint: `去的時間是 $\\dfrac{x}{${a}}$ 小時。`,
    why: '兩段路的時間加起來，就是總時間。',
  };
};
const equation = defineGenerator<Eq>({
  skill: SKILL,
  family: 'equation',
  version: 1,
  source: 'calc',
  draw(r, level) {
    const kind = r.int(0, 1);
    let p: Eq = { x: r.int(4, 60), a: r.int(2, 6), b: r.nonzero(-30, 40), c: 0, d: 0, kind };
    if (level === 1 && kind === 0 && p.a * p.x + p.b <= 0) return null;
    if (level === 1 && kind === 1) p = { x: r.int(3, 15), a: r.int(15, 65), b: 0, c: 0, d: 0, kind };
    if (level === 2 && kind === 0) {
      const a = r.int(2, 6);
      const c = a + r.int(1, 3);
      const x = r.int(8, 40);
      const b = r.int(2, 20);
      p = { x, a, b, c, d: (c - a) * x - b, kind };
      if (p.d < 2 || p.d > 40 || p.d === b) return null;
    } else if (level === 2) {
      p = { x: r.int(4, 30), a: r.int(10, 40) * 10, b: r.int(5, 30) * 10, c: r.int(12, 45), d: 0, kind };
      if (p.a <= p.b || p.x >= p.c - 2 || p.x * 2 === p.c) return null;
    } else if (level === 3 && kind === 0) {
      p = { x: r.int(4, 40) * 100, a: r.pick([10, 20, 25, 30, 40, 50]), b: r.pick([6, 7, 8, 9]), c: 0, d: 0, kind };
      // 最後的價錢要是整數元。
      if ((p.x * (100 + p.a) * p.b) % 1000) return null;
    } else if (level === 3) {
      p = { x: r.int(2, 30) * 10, a: r.int(3, 9) * 10, b: r.int(3, 9) * 10, c: 0, d: 0, kind };
      if (p.a === p.b || qAdd(q(p.x, p.a), q(p.x, p.b)).d > 6n) return null;
    }
    // 錯的式子代入真值不能剛好成立。
    return story(p, level).bad.some(([l, rr]) => near(evalExpr(l, { x: q(p.x) }), evalExpr(rr, { x: q(p.x) }))) ? null : p;
  },
  fallback: (level) => (level === 1 ? { x: 30, a: 2, b: 10, c: 0, d: 0, kind: 0 } : level === 2 ? { x: 20, a: 3, b: 8, c: 4, d: 12, kind: 0 } : { x: 1000, a: 20, b: 9, c: 0, d: 0, kind: 0 }),
  build(p, level) {
    const s = story(p, level);
    const ok = me(...s.ok);
    return {
      kind: 'single',
      stem: `${s.stem}哪一個式子是對的？`,
      correct: { text: ok, note: s.why },
      wrong: s.bad.map(([l, r, note, k]) => W(me(l, r), note, k)),
      hints: ['先看清楚 $x$ 代表什麼，再把其他數量用 $x$ 寫出來。', '找出題目裡「相等」的兩個量。', s.hint],
      steps: [S(s.hint.replace(/。$/, ''), undefined, '一句一句翻譯，不要急著列整個式子。'), S(`列出 ${ok}`, eq(s.ok[0], s.ok[1], { x: p.x }), `${s.why}檢查：$x=${p.x}$ 時，故事裡的數字全部對得上。`)],
      seconds: 40 + 10 * level,
    };
  },
  judge(p, c) {
    const [l, r] = c.replace(/\$/g, '').split('=');
    return near(evalExpr(texExpr(l!), { x: q(p.x) }), evalExpr(texExpr(r!), { x: q(p.x) }));
  },
});
export const MODELING: readonly GeneratorSpec[] = [amount, rate, equation];
