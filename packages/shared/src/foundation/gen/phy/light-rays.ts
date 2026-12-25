/**
 * f.phy.light-rays 光的反射、折射與成像。
 * build 用表裡的性質；judge 用成像公式 1/p+1/q=1/f 與折射率重算。
 */
import { defineGenerator, type DraftOption, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';

const SKILL = sid('f.phy.light-rays');
type Size = 'larger' | 'smaller' | 'same';
export interface OpticsRow extends TableRow {
  group: 'image' | 'medium';
  device?: string;
  pos?: string;
  p?: number;
  f?: number | null;
  kind?: 'real' | 'virtual';
  up?: boolean;
  size?: Size;
  side?: string;
  name?: string;
  n?: string;
}
const SIZE: Record<Size, string> = { larger: '放大', smaller: '縮小', same: '大小相同' };
const traits = (up: boolean, size: Size, kind: 'real' | 'virtual'): string => `${up ? '正立' : '倒立'}、${SIZE[size]}的${kind === 'real' ? '實像' : '虛像'}`;
const of = (x: OpticsRow): string => traits(x.up!, x.size!, x.kind!);
/** 為什麼：每一種元件一句話。 */
const why = (x: OpticsRow): string =>
  x.device === '平面鏡'
    ? '反射光看起來像是從鏡子後面同樣遠的地方來的，所以大小相同。'
    : x.device === '凹透鏡' || x.device === '凸面鏡'
      ? '光線被散開，沒有真的會合；往回延長才交在一起。'
      : x.kind === 'virtual'
        ? '物體在焦距以內，光線來不及會合；往回延長才交在一起，看起來變大。'
        : x.size === 'same'
          ? '物體在焦距以外，光線真的會合成實像；剛好在兩倍焦距時，像和物體一樣大。'
          : '物體在焦距以外，光線真的會合成實像。物體越遠，像越小。';

interface Image {
  mode: 'trait' | 'where' | 'number';
  row: OpticsRow;
  others: OpticsRow[];
  p: number;
  f: number;
}
const label = (x: OpticsRow): string => (x.pos!.includes('任何') ? `${x.device}，物體放在前面` : `${x.device}，物體在${x.pos}`);
const image = defineGenerator<Image, OpticsRow>({
  skill: SKILL,
  family: 'image-trait',
  version: 1,
  source: 'table',
  table: 'optics-cases',
  draw(r, level, rows) {
    const all = rows.filter((x) => x.group === 'image');
    const row = r.pick(all);
    if (level === 1) return { mode: 'trait', row, others: [], p: row.p!, f: row.f ?? 0 };
    if (level === 2) {
      const others = r.shuffle(all.filter((x) => of(x) !== of(row))).slice(0, 3);
      return { mode: 'where', row, others, p: row.p!, f: row.f ?? 0 };
    }
    if (row.f === null) return null;
    const f = r.int(2, 12) * 5;
    const p = row.f! < 0 ? r.int(1, 12) * 5 : row.pos!.startsWith('兩倍') ? 2 * f + r.int(1, 12) * 5 : row.pos!.startsWith('剛好') ? 2 * f : row.pos === '焦距以內' ? r.int(1, f / 5 - 1) * 5 : f + r.int(1, Math.max(1, f / 5 - 1)) * 5;
    return { mode: 'number', row, others: [], p, f };
  },
  fallback: (_level, rows) => {
    const row = rows.find((x) => x.id === 'convex-far')!;
    return { mode: 'trait', row, others: [], p: 30, f: 10 };
  },
  build(p) {
    const x = p.row;
    if (p.mode === 'where')
      return {
        kind: 'single',
        stem: `哪一種安排會看到**${of(x)}**？`,
        correct: { text: label(x), note: why(x) },
        wrong: p.others.map((o) => ({ text: label(o), note: `這樣得到的是${of(o)}。`, mistake: 'concept' as const })),
        hints: ['先看要的是實像還是虛像。', '凹透鏡、凸面鏡和平面鏡只會有正立的虛像；凸透鏡和凹面鏡要看物體在哪裡。', x.kind === 'real' ? '實像一定倒立，物體要在焦距以外。再用物體的遠近決定大小。' : '虛像一定正立。再看大小：變大、變小還是一樣。'],
        steps: [
          { do: x.kind === 'real' ? '實像需要光線真的會合，只有凸透鏡或凹面鏡、物體在焦距以外才做得到' : '虛像是正立的，光線沒有真的會合', why: '先用實像或虛像刪掉不可能的選項。' },
          { do: `再看大小，符合的是**${label(x)}**`, why: why(x) },
        ],
        seconds: 60,
      };
    const right = of(x);
    const [up, size, kind] = [x.up!, x.size!, x.kind!];
    const list: Array<[boolean, Size, 'real' | 'virtual']> = [
      [!up, size, kind === 'real' ? 'virtual' : 'real'],
      [up, size === 'larger' ? 'smaller' : 'larger', kind],
      [!up, size === 'larger' ? 'smaller' : 'larger', kind === 'real' ? 'virtual' : 'real'],
      [up, 'same', kind],
    ];
    const wrong: DraftOption[] = list.map(([u, s, k]) => ({ text: traits(u, s, k), note: k !== kind ? (kind === 'real' ? '這個安排光線真的會合，是實像，而且倒立。' : '這個安排光線沒有真的會合，是虛像，而且正立。') : '實像或虛像對了，但大小不對。', mistake: 'concept' }));
    const setting = p.mode === 'number' ? `一個${x.f! < 0 ? `焦距大小是 $${p.f}\\ \\mathrm{cm}$ 的**${x.device}**` : `焦距 $${p.f}\\ \\mathrm{cm}$ 的**${x.device}**`}，物體放在它前面 $${p.p}\\ \\mathrm{cm}$ 處。` : `物體放在**${x.device}**前面${x.pos!.includes('任何') ? '' : `，${x.pos}`}。`;
    return {
      kind: 'single',
      stem: `${setting}看到的像有什麼性質？`,
      correct: { text: right, note: why(x) },
      wrong,
      hints: [
        '先分清楚這個元件會讓光線會合還是散開。',
        x.f !== null && x.f! > 0 ? '會讓光線會合的元件，要比較物體的距離和焦距、兩倍焦距。' : '不會讓光線會合的元件，不管物體在哪裡，像的性質都一樣。',
        x.kind === 'real' ? '物體在焦距以外，光線真的會合；再和兩倍焦距比，決定大小。' : '光線沒有真的會合，像是正立的；再決定大小。',
      ],
      steps: [
        ...(p.mode === 'number' && x.f! > 0
          ? [{ do: `焦距 $${p.f}\\ \\mathrm{cm}$，兩倍焦距 $${2 * p.f}\\ \\mathrm{cm}$；物體在 $${p.p}\\ \\mathrm{cm}$，屬於「${x.pos}」`, why: '先找出物體在哪一段，再決定性質。' }]
          : [{ do: x.f !== null && x.f! > 0 ? `${x.device}會讓光線會合，物體在${x.pos}` : `${x.device}不會讓光線會合，物體放在哪裡都一樣`, why: '先看元件，再看位置。' }]),
        { do: `所以是**${right}**，在${x.side}`, why: why(x) },
      ],
      seconds: p.mode === 'number' ? 60 : 40,
    };
  },
  judge(p, candidate) {
    // 1/q ＝ 1/f − 1/p，放大率 −q/p；平面鏡 1/f＝0。用整數比較避免浮點誤差。
    const solve = (x: OpticsRow, dist: number, focus: number): string => {
      if (x.f === null) return traits(true, 'same', 'virtual');
      const f = x.f! < 0 ? -Math.abs(focus) : Math.abs(focus);
      // m ＝ f/(f − p)
      const den = f - dist;
      const m = [f, den] as const;
      const positive = m[0] * m[1] > 0;
      const [a, b] = [Math.abs(m[0]), Math.abs(m[1])];
      return traits(positive, a > b ? 'larger' : a < b ? 'smaller' : 'same', positive ? 'virtual' : 'real');
    };
    if (p.mode === 'where') {
      const want = solve(p.row, p.p, p.f);
      const c = [p.row, ...p.others].find((x) => label(x) === candidate);
      return !!c && solve(c, c.p!, c.f ?? 0) === want;
    }
    return solve(p.row, p.p, p.f) === candidate;
  },
});

interface Bend {
  a: OpticsRow;
  b: OpticsRow;
  /** 第 3 級的三個反例（由哪裡到哪裡）。 */
  pairs: Array<[OpticsRow, OpticsRow]>;
}
const bendText = (toward: boolean, slower: boolean): string => `${toward ? '偏向' : '偏離'}法線，光速變${slower ? '慢' : '快'}`;
const waveText = (f: number, l: number, v: number): string => `頻率${f === 0 ? '不變' : f > 0 ? '變大' : '變小'}，波長${l === 0 ? '不變' : l > 0 ? '變長' : '變短'}，光速變${v > 0 ? '快' : '慢'}`;
const from = (a: OpticsRow, b: OpticsRow): string => `從${a.name}（$${a.n}$）射向${b.name}（$${b.n}$）`;
const refract = defineGenerator<Bend, OpticsRow>({
  skill: SKILL,
  family: 'refraction',
  version: 1,
  source: 'table',
  table: 'optics-cases',
  draw(r, level, rows) {
    const list = rows.filter((x) => x.group === 'medium');
    const a = r.pick(list);
    const b = r.pick(list);
    if (Math.abs(Number(a.n) - Number(b.n)) < 0.1) return null;
    if (level !== 3) return { a, b, pairs: [] };
    if (Number(a.n) < Number(b.n)) return null;
    const pairs: Bend['pairs'] = [];
    for (const x of r.shuffle(list)) for (const y of r.shuffle(list)) if (pairs.length < 3 && Number(y.n) - Number(x.n) >= 0.1 && !pairs.some((q) => q[0] === x)) pairs.push([x, y]);
    return pairs.length === 3 ? { a, b, pairs } : null;
  },
  fallback(_level, rows) {
    const m = rows.filter((x) => x.group === 'medium');
    const [air, water, plexi, diamond] = ['air', 'water', 'plexi', 'diamond'].map((k) => m.find((x) => x.id === `medium-${k}`)!) as [OpticsRow, OpticsRow, OpticsRow, OpticsRow];
    return { a: diamond, b: air, pairs: [[air, water], [water, plexi], [plexi, diamond]] };
  },
  build(p, level) {
    const slower = Number(p.b.n) > Number(p.a.n);
    const compare = { do: `比較折射率：${p.a.name} $${p.a.n}$，${p.b.name} $${p.b.n}$，光進入折射率較${slower ? '大' : '小'}的介質`, why: '折射率越大，光在裡面走得越慢。' };
    if (level === 1)
      return {
        kind: 'single',
        stem: `一道光從**${p.a.name}**（折射率 $${p.a.n}$）斜斜射進**${p.b.name}**（折射率 $${p.b.n}$）。和原來的前進方向相比，進入${p.b.name}的光會怎樣？`,
        correct: { text: bendText(slower, slower), note: `折射率變${slower ? '大' : '小'}，光速變${slower ? '慢' : '快'}，所以${slower ? '偏向' : '偏離'}法線。` },
        wrong: [
          { text: bendText(!slower, !slower), note: '兩個都反了。折射率越大，光走得越慢，越靠近法線。', mistake: 'concept' },
          { text: bendText(!slower, slower), note: '光速對了，偏的方向反了：變慢時偏向法線，變快時偏離法線。', mistake: 'concept' },
          { text: bendText(slower, !slower), note: '偏的方向對了，光速反了：折射率越大，光走得越慢。', mistake: 'concept' },
        ],
        hints: ['先比較兩種介質的折射率。', '折射率越大，光走得越慢。', '變慢時靠近法線（垂直界面的線），變快時遠離法線。'],
        steps: [compare, { do: `所以**${bendText(slower, slower)}**`, why: '像車子的一邊輪子先開進沙地：先慢下來的那一邊把方向帶偏，變慢時偏向法線。' }],
        seconds: 40,
      };
    if (level === 2) {
      const s = slower ? -1 : 1;
      return {
        kind: 'single',
        stem: `單一顏色的光從**${p.a.name}**（折射率 $${p.a.n}$）進入**${p.b.name}**（折射率 $${p.b.n}$）。光的頻率、波長、光速怎麼改變？`,
        correct: { text: waveText(0, s, s), note: '頻率由光源決定，不會變；光速和波長一起變。' },
        wrong: [
          { text: waveText(0, -s, -s), note: '頻率對了，但光速反了：折射率越大，光走得越慢。', mistake: 'concept' },
          { text: waveText(s, 0, s), note: '不變的是頻率，不是波長。每秒進來幾個波，就出去幾個波。', mistake: 'concept' },
          { text: waveText(0, -s, s), note: '光速對了，但頻率不變時，光速和波長會一起變大或一起變小。', mistake: 'concept' },
        ],
        hints: ['先找出不會變的那一個量。', '頻率由光源決定。光速看折射率，折射率越大越慢。', '光速等於頻率乘以波長；頻率不變時，波長跟著光速一起變。'],
        steps: [compare, { do: '頻率由光源決定，進入新的介質也不變', why: '界面上每秒來幾個波，就有幾個波繼續前進。', skill: sid('f.phy.waves') }, { do: `光速＝頻率×波長，所以**${waveText(0, s, s)}**`, why: '頻率不變，波長和光速以同樣的倍數改變。', skill: sid('f.phy.waves') }],
        seconds: 55,
      };
    }
    return {
      kind: 'single',
      stem: '括號裡是折射率。光斜斜地射向界面，下面哪一種情況，入射角夠大時**有可能**發生全反射？',
      correct: { text: from(p.a, p.b), note: `從折射率大的射向小的，折射光偏離法線；入射角大到一定程度，就沒有折射光了。` },
      wrong: p.pairs.map(([x, y]) => ({ text: from(x, y), note: `${x.name}的折射率比${y.name}小，光會偏向法線，不管入射角多大都有折射光。`, mistake: 'concept' as const })),
      hints: ['全反射是「完全沒有折射光」。', '折射光要偏離法線，才有可能偏到和界面平行、最後消失。', '光從哪一種介質射向哪一種介質時，會變快？比較每個選項裡兩個折射率的大小。'],
      steps: [
        { do: '要有全反射，折射光必須偏離法線，也就是由折射率大的射向折射率小的', why: '折射角比入射角大，才會先到 90 度。' },
        { do: `逐一比較，只有這一個是由大到小：**${from(p.a, p.b)}**`, why: '其他三個都是由小到大。' },
      ],
      seconds: 60,
    };
  },
  judge(p, candidate, level) {
    // 光速 ＝ c/n；波長 ＝ 光速/頻率。
    const va = 1 / Number(p.a.n);
    const vb = 1 / Number(p.b.n);
    if (level === 1) {
      // 取入射角 5 度，用折射定律算折射角（角度小，任何一對都不會全反射）。
      const out = Math.asin((Math.sin(Math.PI / 36) * vb) / va);
      return candidate === `${out < Math.PI / 36 ? '偏向' : '偏離'}法線，光速變${vb < va ? '慢' : '快'}`;
    }
    if (level === 2) return candidate === `頻率不變，波長${vb / va > 1 ? '變長' : '變短'}，光速變${vb > va ? '快' : '慢'}`;
    const c = [[p.a, p.b] as const, ...p.pairs].find(([x, y]) => from(x, y) === candidate);
    return !!c && Number(c[1].n) / Number(c[0].n) < 1;
  },
});

export const LIGHT_RAYS: readonly GeneratorSpec[] = [image, refract];
