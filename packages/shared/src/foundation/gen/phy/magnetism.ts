/**
 * f.phy.magnetism 電流的磁效應與電磁感應的方向。
 * build 用表裡逐列寫好的方向；judge 改用向量外積與「磁通量增加或減少」重算。
 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';

const SKILL = sid('f.phy.magnetism');
type Dir = 'up' | 'down' | 'left' | 'right' | 'in' | 'out';
type Vec = readonly [number, number, number];
/** x 向右、y 向上、z 穿出紙面。 */
const VEC: Record<Dir, Vec> = { right: [1, 0, 0], left: [-1, 0, 0], up: [0, 1, 0], down: [0, -1, 0], out: [0, 0, 1], in: [0, 0, -1] };
const ZH: Record<Dir, string> = { up: '向上', down: '向下', left: '向左', right: '向右', in: '垂直進入紙面', out: '垂直穿出紙面' };
const OPP: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left', in: 'out', out: 'in' };
const AT: Record<string, string> = { up: '上方', down: '下方', left: '左邊', right: '右邊' };
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dirOf = (v: Vec): Dir => (Object.keys(VEC) as Dir[]).find((k) => VEC[k].every((x, i) => x === v[i]))!;

export interface EmRow extends TableRow {
  group: 'wire' | 'magnet' | 'loop';
  cur?: Dir;
  at?: Dir;
  b?: Dir;
  pole?: 'N' | 'S';
  change?: 'more' | 'less' | 'enter' | 'leave';
  how?: string;
  near?: 'N' | 'S';
  turn?: 'cw' | 'ccw';
  force?: 'repel' | 'attract';
  field?: 'in' | 'out';
  move?: Dir;
}
const TURN = { cw: '順時針', ccw: '逆時針' } as const;
const inPlane = (d: Dir): boolean => d !== 'in' && d !== 'out';

interface Wire {
  row: EmRow;
  /** 第 3 級：在那一點運動的電荷。 */
  q: 1 | -1;
  v: Dir;
}
const forceDir = (q: 1 | -1, v: Dir, b: Dir): Dir => {
  // 只用在 build：正電荷用右手，四指指磁場、拇指指速度、掌心推出去。表給的是磁場。
  const f = cross(VEC[v], VEC[b]);
  return q === 1 ? dirOf(f) : OPP[dirOf(f)];
};
const wire = defineGenerator<Wire, EmRow>({
  skill: SKILL,
  family: 'wire-field',
  version: 1,
  source: 'table',
  table: 'em-directions',
  draw(r, level, rows) {
    const mine = rows.filter((x) => x.group === 'wire' && (level === 3 || inPlane(x.cur!) === (level === 1)));
    const row = r.pick(mine);
    return { row, q: r.pick([1, -1] as const), v: r.next() < 0.5 ? row.cur! : OPP[row.cur!] };
  },
  fallback: (_level, rows) => ({ row: rows.find((x) => x.group === 'wire')!, q: 1, v: 'up' }),
  build(p, level) {
    const { cur, at, b } = p.row as Required<Pick<EmRow, 'cur' | 'at' | 'b'>>;
    const setup = `一條很長的直導線，電流方向是**${ZH[cur]}**。P 點在紙面上、導線的${AT[at]}。`;
    const field = { do: `右手拇指指向電流（${ZH[cur]}），四指彎曲的方向就是磁場。在導線${AT[at]}，四指指的方向是${ZH[b]}`, why: '電流周圍的磁場繞著導線一圈一圈。' };
    const facing: Dir[] = inPlane(b) ? ['up', 'down', 'left', 'right'] : ['in', 'out', cur, at];
    if (level !== 3) {
      const wrong: DraftOption[] = facing.filter((d) => d !== b).map((d) => ({ text: ZH[d], note: d === OPP[b] ? '方向剛好相反。檢查是不是用了左手，或把拇指指反了。' : d === cur ? '磁場不會和電流平行，它繞著導線轉。' : '磁場不會指向導線，也不會從導線往外散開，它繞著導線轉。', mistake: 'concept' }));
      return {
        kind: 'single',
        stem: `${setup}電流在 P 點產生的磁場是什麼方向？`,
        correct: { text: ZH[b], note: '拇指指電流，四指在 P 點指的方向就是磁場。' },
        wrong,
        hints: ['先伸出右手，不要用左手。', '拇指指向電流，四指自然彎曲。', `讓手繞著導線，看四指在導線的${AT[at]}時指向哪裡。`],
        steps: [field, { do: `所以 P 點的磁場**${ZH[b]}**`, why: '磁場和電流垂直，也和「導線到 P 點」的方向垂直。' }],
        seconds: 35,
      };
    }
    const f = forceDir(p.q, p.v, b);
    const others = ([OPP[f], b, p.v, OPP[b], OPP[p.v]] as Dir[]).filter((d) => d !== f);
    return {
      kind: 'single',
      stem: `${setup}一個帶${p.q === 1 ? '正' : '負'}電的粒子經過 P 點，這一瞬間的速度是**${ZH[p.v]}**。它受到的磁力是什麼方向？`,
      correct: { text: ZH[f], note: `P 點的磁場${ZH[b]}，磁力要和磁場、速度都垂直${p.q === 1 ? '' : '；負電荷要再反過來'}。` },
      wrong: others.map((d) => ({ text: ZH[d], note: d === OPP[f] ? (p.q === 1 ? '方向剛好相反，檢查手的方向。' : '這是正電荷受力的方向，負電荷要反過來。') : d === b || d === OPP[b] ? '磁力一定和磁場垂直，不會沿著磁場。' : '磁力一定和速度垂直，不會沿著速度。', mistake: 'concept' })),
      hints: ['分兩步：先求 P 點的磁場，再求磁力。', '磁場用「拇指指電流、四指彎曲」；磁力用「拇指指速度、四指指磁場、掌心推出去」。', p.q === 1 ? '粒子帶正電，掌心推的方向就是受力方向。' : '粒子帶負電，做完右手之後，方向要反過來。'],
      steps: [field, { do: `右手張開，拇指指速度（${ZH[p.v]}）、四指指磁場（${ZH[b]}），掌心朝${ZH[p.q === 1 ? f : OPP[f]]}`, why: '這是正電荷受力的方向。' }, { do: `${p.q === 1 ? '粒子帶正電' : '粒子帶負電，要反過來'}，所以磁力**${ZH[f]}**`, why: p.q === 1 ? '正電荷和掌心的方向相同。' : '負電荷受力和正電荷相反。' }],
      seconds: 75,
    };
  },
  judge(p, candidate, level) {
    // 磁場＝電流 × 由導線指向 P 點的方向；力＝電荷 × 速度 × 磁場。
    const b = cross(VEC[p.row.cur!], VEC[p.row.at!]);
    if (level !== 3) return ZH[dirOf(b)] === candidate;
    const f = cross(VEC[p.v], b).map((x) => (x === 0 ? 0 : x * p.q)) as unknown as Vec;
    return ZH[dirOf(f)] === candidate;
  },
});

const poleText = (near: 'N' | 'S', force: 'repel' | 'attract'): string => `像 ${near} 極，和磁鐵互相${force === 'repel' ? '排斥' : '吸引'}`;
const turnText = (turn: 'cw' | 'ccw', force: 'repel' | 'attract'): string => `${TURN[turn]}，和磁鐵互相${force === 'repel' ? '排斥' : '吸引'}`;
const loopText = (turn: 'cw' | 'ccw', against: boolean, move: Dir): string => `${TURN[turn]}，磁力${ZH[against ? OPP[move] : move]}`;
interface Induct {
  row: EmRow;
}
const induct = defineGenerator<Induct, EmRow>({
  skill: SKILL,
  family: 'induced-current',
  version: 1,
  source: 'table',
  table: 'em-directions',
  draw: (r, level, rows) => ({ row: r.pick(rows.filter((x) => x.group === (level === 3 ? 'loop' : 'magnet'))) }),
  fallback: (level, rows) => ({ row: rows.find((x) => x.group === (level === 3 ? 'loop' : 'magnet'))! }),
  build(p, level) {
    const x = p.row;
    if (level === 3) {
      const [turn, move, field] = [x.turn!, x.move!, x.field!];
      const enter = x.change === 'enter';
      const other = turn === 'cw' ? 'ccw' : 'cw';
      return {
        kind: 'single',
        stem: `有一塊區域裡，均勻磁場的方向是**${ZH[field]}**。一個方形金屬線圈平放在紙面上，以固定的速度**${ZH[move]}**移動，正好${enter ? '有一部分已經進入磁場，其餘還在外面' : '有一部分已經離開磁場，其餘還在裡面'}。正對紙面看，線圈的感應電流方向，和線圈受到的磁力方向是什麼？`,
        correct: { text: loopText(turn, true, move), note: `磁通量在${enter ? '增加' : '減少'}，感應電流的磁場要${enter ? '和原來相反' : '和原來相同'}；磁力抗拒線圈的移動。` },
        wrong: [
          { text: loopText(turn, false, move), note: '電流方向對，但磁力要抗拒移動。如果磁力幫忙推，線圈會自己越來越快，能量就憑空出現了。', mistake: 'concept' },
          { text: loopText(other, true, move), note: '磁力方向對，但電流方向反了。先想磁通量是增加還是減少。', mistake: 'concept' },
          { text: loopText(other, false, move), note: '兩個都反了。感應電流總是抗拒磁通量的改變，磁力總是抗拒移動。', mistake: 'concept' },
        ],
        hints: ['先判斷穿過線圈的磁通量正在增加還是減少。', '感應電流的磁場要抗拒這個改變：增加就反方向，減少就同方向。', `感應電流的磁場要${ZH[enter ? OPP[field] : field]}，用右手看電流怎麼繞；磁力則抗拒線圈的移動。`],
        steps: [
          { do: `線圈正在${enter ? '進入' : '離開'}磁場，${ZH[field]}的磁通量${enter ? '增加' : '減少'}`, why: '在磁場裡的面積正在改變。' },
          { do: `感應電流在線圈裡產生的磁場要${ZH[enter ? OPP[field] : field]}`, why: enter ? '要抵銷增加的部分，所以方向相反。' : '要補上減少的部分，所以方向相同。' },
          { do: `右手四指順著電流、拇指指向這個磁場；再加上磁力抗拒移動，答案是**${loopText(turn, true, move)}**`, why: '拇指穿出紙面時，四指是逆時針；進入紙面時，是順時針。' },
        ],
        seconds: 95,
      };
    }
    const more = x.change === 'more';
    const [near, force, turn] = [x.near!, x.force!, x.turn!];
    const flip = <T extends string>(v: T, a: T, b: T): T => (v === a ? b : a);
    const base = [
      { do: `線圈裡，磁鐵 ${x.pole} 極造成的磁通量正在${more ? '增加' : '減少'}`, why: more ? '磁場變強了。' : '磁場變弱了。' },
      { do: `線圈要抗拒這個改變，所以靠近磁鐵的那一面像 ${near} 極，和磁鐵互相${force === 'repel' ? '排斥' : '吸引'}`, why: more ? '同極相斥，抗拒磁場變強。' : '異極相吸，抗拒磁場變弱。' },
    ];
    if (level === 1)
      return {
        kind: 'single',
        stem: `${x.how}。這時線圈因為感應電流而變得像一塊小磁鐵。線圈**靠近磁鐵的那一面**像什麼極？和磁鐵互相吸引還是排斥？`,
        correct: { text: poleText(near, force), note: `磁通量${more ? '增加' : '減少'}，線圈就用${more ? '排斥' : '吸引'}來抗拒。` },
        wrong: [
          { text: poleText(flip(near, 'N', 'S'), flip(force, 'repel', 'attract')), note: `這樣會讓改變越來越大。感應電流要抗拒改變：磁場變${more ? '強就排斥' : '弱就吸引'}。`, mistake: 'concept' },
          { text: poleText(near, flip(force, 'repel', 'attract')), note: `極性對了，但 ${near} 極和磁鐵的 ${x.pole} 極應該互相${force === 'repel' ? '排斥' : '吸引'}。`, mistake: 'careless' },
          { text: poleText(flip(near, 'N', 'S'), force), note: '吸引或排斥對了，但對應的極性反了。同極相斥、異極相吸。', mistake: 'careless' },
        ],
        hints: ['先判斷線圈裡的磁場正在變強還是變弱。', '感應電流總是抗拒改變：變強就排斥，變弱就吸引。', `磁鐵朝著線圈的是 ${x.pole} 極，用同極相斥、異極相吸推出線圈那一面。`],
        steps: [base[0]!, { do: `線圈要抗拒這個改變，所以是**${poleText(near, force)}**`, why: base[1]!.why }],
        seconds: 50,
      };
    return {
      kind: 'single',
      stem: `${x.how}。**從磁鐵那一側看**線圈，感應電流是順時針還是逆時針？線圈和磁鐵互相吸引還是排斥？`,
      correct: { text: turnText(turn, force), note: `靠近磁鐵的那一面像 ${near} 極，從那一面看，電流是${TURN[turn]}。` },
      wrong: [
        { text: turnText(flip(turn, 'cw', 'ccw'), force), note: `吸引或排斥對了，但右手拇指要指向${near === 'N' ? '看的人這一邊' : '遠離看的人那一邊'}，四指才是電流方向。`, mistake: 'concept' },
        { text: turnText(flip(turn, 'cw', 'ccw'), flip(force, 'repel', 'attract')), note: '感應電流要抗拒改變，這樣反而會讓改變越來越大。', mistake: 'concept' },
        { text: turnText(turn, flip(force, 'repel', 'attract')), note: `電流方向對了，但這時靠近磁鐵的那一面像 ${near} 極，和 ${x.pole} 極應該互相${force === 'repel' ? '排斥' : '吸引'}。`, mistake: 'careless' },
      ],
      hints: ['先決定線圈靠近磁鐵的那一面要像什麼極。', '磁場變強就排斥，變弱就吸引。', '看著 N 極的那一面，電流是逆時針；看著 S 極的那一面，電流是順時針。先判斷是哪一面。'],
      steps: [...base, { do: `從磁鐵那一側看，就是看著 ${near} 極的那一面，所以是**${turnText(turn, force)}**`, why: '右手四指順著電流，拇指指的那一端是 N 極；看著 N 極時，電流是逆時針。' }],
      seconds: 70,
    };
  },
  judge(p, candidate, level) {
    const x = p.row;
    if (level === 3) {
      // z 穿出紙面為正：磁通量的正負乘以增減，感應磁場取相反號；邊上的力用 I × B 算。
      const flux = x.field === 'out' ? 1 : -1;
      const induced = -flux * (x.change === 'enter' ? 1 : -1);
      // 還在磁場裡的那條邊：進入時是前緣，離開時是後緣。逆時針（induced>0）時，前緣（在 move 那側）的電流是 z × 位置方向。
      const move = VEC[x.move!];
      const side = (x.change === 'enter' ? move : move.map((v) => -v)) as unknown as Vec;
      const I = cross([0, 0, induced], side);
      const F = cross(I, VEC[x.field!]);
      const along = F[0] * move[0] + F[1] * move[1];
      return candidate === `${induced > 0 ? '逆時針' : '順時針'}，磁力${ZH[along > 0 ? x.move! : OPP[x.move!]]}`;
    }
    // 軸向由磁鐵指向線圈為正。N 極的磁場沿正向。
    const field = x.pole === 'N' ? 1 : -1;
    const induced = -field * (x.change === 'more' ? 1 : -1);
    // 感應磁場指向磁鐵（負向）時，靠近磁鐵的一面是 N 極，從磁鐵那側看是逆時針。
    const near = induced < 0 ? 'N' : 'S';
    const force = near === x.pole ? '排斥' : '吸引';
    return candidate === (level === 1 ? `像 ${near} 極，和磁鐵互相${force}` : `${induced < 0 ? '逆時針' : '順時針'}，和磁鐵互相${force}`);
  },
});

export const MAGNETISM: readonly GeneratorSpec[] = [wire, induct];
