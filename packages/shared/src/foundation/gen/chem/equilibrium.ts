/** f.chem.equilibrium 平衡移動。build 用勒沙特列原理說明；judge 假設原來每個濃度是 1、K 是 1，算出改變後的 Q 和 K 再比大小。 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { rxTex, sideOf } from './kit';
import { tex } from './util';

const SKILL = sid('f.chem.equilibrium');
interface EqRow extends TableRow {
  l: string;
  r: string;
  name: string;
  gl: number;
  gr: number;
  heat: 'exo' | 'endo';
  goal: string;
}
type Act = { k: 'add' | 'remove'; side: 'l' | 'r'; f: string } | { k: 'hot' | 'cold' | 'press' | 'loose' | 'cat' | 'inert' } | { k: 'solid'; f: string };
type Way = 'right' | 'left' | 'none';
const WAY: Record<Way, string> = { right: '往生成物的方向移動', left: '往反應物的方向移動', none: '不移動' };
const STOP = '正反應和逆反應都停下來';
const gases = (s: string): string[] => sideOf(s).filter((x) => x.state === '(g)').map((x) => x.f);
const solids = (e: EqRow): string[] => [...sideOf(e.l), ...sideOf(e.r)].filter((x) => x.state === '(s)').map((x) => x.f);
const say = (a: Act): string => {
  switch (a.k) {
    case 'add': return `加入一些 ${tex(a.f)}（體積和溫度不變）`;
    case 'remove': return `取出一些 ${tex(a.f)}（體積和溫度不變）`;
    case 'hot': return '升高溫度';
    case 'cold': return '降低溫度';
    case 'press': return '溫度不變，把容器的體積壓縮';
    case 'loose': return '溫度不變，把容器的體積變大';
    case 'cat': return '加入催化劑';
    case 'inert': return '體積和溫度不變，充入不反應的氬氣';
    case 'solid': return `再加入一些固體 ${tex(a.f)}`;
  }
};
/** 勒沙特列的說法。 */
function lean(e: EqRow, a: Act): { way: Way; why: string } {
  if (a.k === 'add') return { way: a.side === 'l' ? 'right' : 'left', why: `${tex(a.f)} 變多，平衡往用掉它的方向移動` };
  if (a.k === 'remove') return { way: a.side === 'l' ? 'left' : 'right', why: `${tex(a.f)} 變少，平衡往補充它的方向移動` };
  if (a.k === 'hot' || a.k === 'cold') {
    const right = (e.heat === 'endo') === (a.k === 'hot');
    return { way: right ? 'right' : 'left', why: `${a.k === 'hot' ? '升溫，平衡往吸熱的方向移動' : '降溫，平衡往放熱的方向移動'}；這個反應往生成物是${e.heat === 'exo' ? '放熱' : '吸熱'}` };
  }
  if (a.k === 'press' || a.k === 'loose') {
    if (e.gl === e.gr) return { way: 'none', why: `左右的氣體都是 $${e.gl}$ 份，改變體積不會讓哪一邊比較有利` };
    const right = (e.gr < e.gl) === (a.k === 'press');
    return { way: right ? 'right' : 'left', why: `${a.k === 'press' ? '壓縮，平衡往氣體份數少的方向移動' : '體積變大，平衡往氣體份數多的方向移動'}；左邊 $${e.gl}$ 份、右邊 $${e.gr}$ 份` };
  }
  if (a.k === 'cat') return { way: 'none', why: '催化劑讓正、逆反應一樣加快，只是比較早到達平衡' };
  if (a.k === 'inert') return { way: 'none', why: '體積沒變，各反應氣體的濃度都沒有改變' };
  return { way: 'none', why: '固體的濃度是固定的，多加一些不影響平衡' };
}
const eqText = (e: EqRow): string => `${rxTex(e.l, e.r, '\\rightleftharpoons')}　（往右是${e.heat === 'exo' ? '放熱' : '吸熱'}反應）`;
/** judge 用：改變之後 K−Q 的正負。 */
function sim(e: EqRow, a: Act): Way {
  const conc: Record<string, number> = {};
  for (const f of [...gases(e.l), ...gases(e.r)]) conc[f] = 1;
  let K = 1;
  if (a.k === 'add') conc[a.f] = 2;
  if (a.k === 'remove') conc[a.f] = 0.5;
  if (a.k === 'press') for (const f of Object.keys(conc)) conc[f] = 2;
  if (a.k === 'loose') for (const f of Object.keys(conc)) conc[f] = 0.5;
  if (a.k === 'hot') K = e.heat === 'endo' ? 2 : 0.5;
  if (a.k === 'cold') K = e.heat === 'endo' ? 0.5 : 2;
  const side = (s: string): number => sideOf(s).filter((x) => x.state === '(g)').reduce((p, x) => p * conc[x.f]! ** x.k, 1);
  const Q = side(e.r) / side(e.l);
  return K > Q ? 'right' : K < Q ? 'left' : 'none';
}
const conAct = (e: EqRow): Act[] => [...gases(e.l).map((f) => ({ side: 'l' as const, f })), ...gases(e.r).map((f) => ({ side: 'r' as const, f }))].flatMap((x): Act[] => [{ k: 'add', ...x }, { k: 'remove', ...x }]);
const PHYS: readonly Act[] = [{ k: 'hot' }, { k: 'cold' }, { k: 'press' }, { k: 'loose' }];

interface Shift {
  e: EqRow;
  a: Act;
}
const shift = defineGenerator<Shift, EqRow>({
  skill: SKILL,
  family: 'shift',
  version: 2,
  source: 'table',
  table: 'equilibria',
  draw(r, level, rows) {
    const e = r.pick(rows);
    if (level === 1) return { e, a: r.pick(conAct(e)) };
    if (level === 2) return e.gl === e.gr ? { e, a: r.pick([{ k: 'hot' }, { k: 'cold' }] as const) } : { e, a: r.pick(PHYS) };
    const odd: Act[] = [{ k: 'cat' }, { k: 'inert' }, ...solids(e).map((f): Act => ({ k: 'solid', f })), ...(e.gl === e.gr ? ([{ k: 'press' }, { k: 'loose' }] as Act[]) : [])];
    // 一半是「不移動」的陷阱，一半是會移動的，學生不能只靠猜。
    return { e, a: r.next() < 0.5 ? r.pick(odd) : r.pick([...PHYS, ...conAct(e)]) };
  },
  fallback: (level, rows) => ({ e: rows[0]!, a: level === 1 ? { k: 'add', side: 'l', f: 'N2' } : level === 2 ? { k: 'press' } : { k: 'cat' } }),
  build({ e, a }, level) {
    const { way, why } = lean(e, a);
    const wrong: DraftOption[] = (['right', 'left', 'none'] as const).filter((w) => w !== way).map((w) => ({ text: WAY[w], note: w === 'none' ? `這個改變會影響平衡。${why}。` : way === 'none' ? `${why}，所以不會往這一邊移動。` : `方向反了。${why}。`, mistake: 'concept' as const }));
    wrong.push({ text: STOP, note: '到達平衡後，正、逆反應仍然一直在進行，只是速率相等。', mistake: 'concept' });
    const con = a.k === 'add' || a.k === 'remove';
    return {
      kind: 'single',
      stem: `在密閉容器裡，下列反應已經達到平衡：\n\n${eqText(e)}\n\n這時**${say(a)}**，平衡會怎麼變？`,
      correct: { text: WAY[way], note: `${why}。` },
      wrong,
      hints: ['先看改變的是什麼：濃度、溫度、體積，還是別的？', '平衡移動的方向，會讓這個改變「減少一些」。', con ? `看 ${tex((a as { f: string }).f)} 在箭頭的哪一邊，再想要用掉它還是補充它。` : a.k === 'hot' || a.k === 'cold' ? '把熱想成一種材料：吸熱反應把它放左邊，放熱反應把它放右邊。' : a.k === 'press' || a.k === 'loose' ? `數氣體的係數和：左邊 $${e.gl}$、右邊 $${e.gr}$（固體不算）。` : '想一想：各反應氣體的濃度有沒有改變？正、逆反應的速率有沒有變得不一樣？'],
      steps: [{ do: `找出改變的是什麼：${say(a)}`, why: '濃度、溫度和體積，判斷的方法不同。' }, { do: `所以平衡${WAY[way]}`, why: `${why}。` }],
      seconds: level === 1 ? 35 : 45,
    };
  },
  judge: ({ e, a }, candidate) => candidate === WAY[sim(e, a)],
});

interface Yield {
  e: EqRow;
  mode: 'more' | 'combo' | 'k';
  a: Act;
  others: Act[];
}
const COMBO: readonly { t: string; hot: boolean; high: boolean }[] = [{ t: '高溫、高壓', hot: true, high: true }, { t: '高溫、低壓', hot: true, high: false }, { t: '低溫、高壓', hot: false, high: true }, { t: '低溫、低壓', hot: false, high: false }];
const OUT: Record<Way, string> = { right: '會讓平衡往生成物移動', left: '會讓平衡往反應物移動', none: '不會讓平衡移動' };
const yieldFam = defineGenerator<Yield, EqRow>({
  skill: SKILL,
  family: 'yield',
  version: 1,
  source: 'table',
  table: 'equilibria',
  draw(r, level, rows) {
    const e = r.pick(level === 2 ? rows.filter((x) => x.gl !== x.gr) : rows);
    if (level === 2) return { e, mode: 'combo', a: { k: 'cat' }, others: [] };
    if (level === 3) {
      const hot: Act = { k: e.heat === 'endo' ? 'hot' : 'cold' };
      const back: Act = { k: e.heat === 'endo' ? 'cold' : 'hot' };
      const rest: Act[] = [{ k: 'press' }, { k: 'loose' }, { k: 'cat' }, ...conAct(e).filter((a) => lean(e, a).way === 'right')];
      return { e, mode: 'k', a: hot, others: [back, ...r.shuffle(rest).slice(0, 2)] };
    }
    const goal = (a: Act): boolean => !('f' in a && a.f === e.goal && a.k === 'add');
    const all = [...conAct(e), ...PHYS, { k: 'cat' } as Act].filter(goal);
    const good = all.filter((a) => lean(e, a).way === 'right');
    const bad = all.filter((a) => lean(e, a).way !== 'right');
    return { e, mode: 'more', a: r.pick(good), others: r.shuffle(bad).slice(0, 3) };
  },
  fallback: (level, rows) => (level === 1 ? { e: rows[0]!, mode: 'more', a: { k: 'press' }, others: [{ k: 'hot' }, { k: 'loose' }, { k: 'cat' }] } : { e: rows[0]!, mode: 'combo', a: { k: 'cat' }, others: [] }),
  build(p, level) {
    const { e } = p;
    if (p.mode === 'combo') {
      const best = COMBO.find((c) => c.hot === (e.heat === 'endo') && c.high === e.gr < e.gl)!;
      const T = `往右是${e.heat === 'exo' ? '放熱' : '吸熱'}，${best.hot ? '高' : '低'}溫有利`;
      const P = `氣體份數左邊 $${e.gl}$、右邊 $${e.gr}$，${best.high ? '高' : '低'}壓有利`;
      return {
        kind: 'single',
        stem: `${e.name}${e.name.endsWith('反應') ? '' : '的反應'}：\n\n${eqText(e)}\n\n**只考慮平衡時的產率**（不管反應快慢），哪一種條件最能提高 ${tex(e.goal)} 的產率？`,
        correct: { text: best.t, note: `${T}；${P}。` },
        wrong: COMBO.filter((c) => c !== best).map((c) => ({ text: c.t, note: [c.hot !== best.hot ? `溫度選錯：${T}` : '', c.high !== best.high ? `壓力選錯：${P}` : ''].filter(Boolean).join('；') + '。', mistake: 'concept' as const })),
        hints: ['溫度和壓力分開判斷，最後再合起來。', `溫度：往右是${e.heat === 'exo' ? '放熱' : '吸熱'}。升溫會往吸熱的方向移動。`, `壓力：氣體份數左邊 $${e.gl}$、右邊 $${e.gr}$。高壓會往份數少的方向移動。`],
        steps: [{ do: `判斷溫度：${T}`, why: '升溫往吸熱方向移動，降溫往放熱方向移動。' }, { do: `判斷壓力：${P}。合起來是${best.t}`, why: '高壓時，平衡往氣體份數少的一邊移動。' }],
        seconds: 60,
      };
    }
    if (p.mode === 'k')
      return {
        kind: 'single',
        stem: `下列反應在密閉容器裡達到平衡：\n\n${eqText(e)}\n\n哪一種操作會讓**平衡常數 $K$ 變大**？`,
        correct: { text: say(p.a), note: `只有溫度會改變 $K$。${lean(e, p.a).why}，新的平衡裡生成物的比例變大。` },
        wrong: p.others.map((a) => ({ text: say(a), note: a.k === 'hot' || a.k === 'cold' ? `溫度會改變 $K$，但方向反了。${lean(e, a).why}，$K$ 會變小。` : `${lean(e, a).way === 'none' ? '平衡不移動，' : '平衡可能移動，但溫度沒變，'}$K$ 就不變。`, mistake: 'concept' as const })),
        hints: ['先分清楚：「平衡移動」和「$K$ 改變」是兩件事。', '同一個反應的 $K$，只有一種條件能改變它。', `$K$ 只跟溫度有關。這個反應往右是${e.heat === 'exo' ? '放熱' : '吸熱'}，哪一種溫度變化對生成物有利？`],
        steps: [{ do: '刪掉沒有改變溫度的操作', why: '改變濃度、體積或加催化劑，$K$ 都不變。' }, { do: `往右是${e.heat === 'exo' ? '放熱' : '吸熱'}，所以要選「${say(p.a)}」`, why: `${lean(e, p.a).why}，生成物的比例變大，$K$ 就變大。` }],
        seconds: 50,
      };
    return {
      kind: 'single',
      stem: `下列反應在密閉容器裡達到平衡：\n\n${eqText(e)}\n\n哪一種操作會讓平衡**往生成物的方向**移動？`,
      correct: { text: say(p.a), note: `${lean(e, p.a).why}。` },
      wrong: p.others.map((a) => ({ text: say(a), note: `${lean(e, a).why}，${OUT[lean(e, a).way]}。`, mistake: 'concept' as const })),
      hints: ['一個一個看選項：它改變了什麼？', '平衡會往「減少這個改變」的方向移動。', `這個反應往右是${e.heat === 'exo' ? '放熱' : '吸熱'}；氣體份數左邊 $${e.gl}$、右邊 $${e.gr}$。`],
      steps: [{ do: `先刪掉往左或不動的：${p.others.map((a) => `「${say(a)}」${OUT[lean(e, a).way]}`).join('；')}`, why: '每個選項都用同一個原則判斷。' }, { do: `剩下「${say(p.a)}」`, why: `${lean(e, p.a).why}。` }],
      seconds: level === 1 ? 50 : 60,
    };
  },
  judge(p, candidate) {
    if (p.mode === 'combo') {
      const c = COMBO.find((x) => x.t === candidate);
      return !!c && sim(p.e, { k: c.hot ? 'hot' : 'cold' }) === 'right' && sim(p.e, { k: c.high ? 'press' : 'loose' }) === 'right';
    }
    const a = [p.a, ...p.others].find((x) => say(x) === candidate);
    if (!a) return false;
    return p.mode === 'k' ? (a.k === 'hot' || a.k === 'cold') && sim(p.e, a) === 'right' : sim(p.e, a) === 'right';
  },
});
export const EQUILIBRIUM: readonly GeneratorSpec[] = [shift, yieldFam];
