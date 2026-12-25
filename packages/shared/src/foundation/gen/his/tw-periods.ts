/**
 * f.his.tw-periods 臺灣史的分期與轉折。示範社會科：年代全部來自查證過的表，程式不推論史實。
 * build 看表裡寫的 period；judge 只看年份落在哪一段，兩邊不同就會被檢查抓到。
 */
import { defineGenerator, type GeneratorSpec, type Rand } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';

const SKILL = sid('f.his.tw-periods');
export interface TwRow extends TableRow {
  event: string;
  year: number;
  period: PeriodKey;
  /** 政權交替的那一兩年：只考先後，不考「哪個時期」。 */
  boundary?: true;
  /** 作答後顯示的一句說明。 */
  why: string;
}
const PERIODS = [
  { key: 'dutch', name: '荷蘭、西班牙統治時期', from: 1624, to: 1661 },
  { key: 'zheng', name: '鄭氏統治時期', from: 1662, to: 1683 },
  { key: 'qing', name: '清帝國統治時期', from: 1684, to: 1894 },
  { key: 'japan', name: '日本統治時期', from: 1895, to: 1945 },
  { key: 'postwar', name: '戰後時期', from: 1946, to: 9999 },
] as const;
type PeriodKey = (typeof PERIODS)[number]['key'];
const nameOf = (k: PeriodKey): string => PERIODS.find((p) => p.key === k)!.name;
const spanOf = (k: PeriodKey): string => {
  const p = PERIODS.find((x) => x.key === k)!;
  return k === 'postwar' ? '1945 年以後' : k === 'dutch' ? '1624–1662 年' : k === 'zheng' ? '1662–1683 年' : k === 'qing' ? '1684–1895 年' : `${p.from}–${p.to} 年`;
};
const clash = (a: TwRow, b: TwRow): boolean => a.id === b.id || !!a.avoid?.includes(b.id) || a.year === b.year;
const facts = (rows: readonly TwRow[]): string => rows.map((x) => `${x.event}（${x.year} 年）`).join('；');

interface Which {
  mode: 'period' | 'event' | 'same';
  target: TwRow;
  /** mode=event、same 的正解；mode=period 是 target 自己。 */
  answer: TwRow;
  others: TwRow[];
  names: PeriodKey[];
  /** judge 用：事件文字 → 年份。 */
  years: Record<string, number>;
}
const which = defineGenerator<Which, TwRow>({
  skill: SKILL,
  family: 'which-period',
  version: 1,
  source: 'table',
  table: 'tw-events',
  draw(r, level, rows) {
    const sure = rows.filter((x) => !x.boundary);
    const target = r.pick(sure);
    const years = Object.fromEntries(rows.map((x) => [x.event, x.year]));
    if (level === 1) return { mode: 'period', target, answer: target, others: [], names: r.shuffle(PERIODS.filter((p) => p.key !== target.period).map((p) => p.key)), years };
    const mates = sure.filter((x) => x.period === target.period && !clash(x, target));
    if (level === 3 && mates.length === 0) return null;
    const answer = level === 2 ? target : r.pick(mates);
    const others: TwRow[] = [];
    for (const x of r.shuffle(sure.filter((y) => y.period !== target.period))) if (others.length < 3 && !others.some((o) => clash(o, x))) others.push(x);
    return others.length < 3 ? null : { mode: level === 2 ? 'event' : 'same', target, answer, others, names: [], years };
  },
  fallback(_level, rows) {
    const target = rows.find((x) => !x.boundary)!;
    return { mode: 'period', target, answer: target, others: [], names: PERIODS.filter((p) => p.key !== target.period).map((p) => p.key), years: { [target.event]: target.year } };
  },
  build(p) {
    const { target, answer } = p;
    const span = `${nameOf(target.period)}是 ${spanOf(target.period)}`;
    const hints: [string, string, string] = [
      '先想這件事是誰在統治臺灣的時候發生的。',
      '用轉折點來分：1624、1662、1684、1895、1945，各換了一個政權。',
      p.mode === 'period' ? `這件事發生在 ${target.year} 年，看它落在哪兩個轉折點中間。` : p.mode === 'event' ? `${span}，找年份落在這一段的事。` : `題目裡的事發生在 ${target.year} 年；先看它在哪一段，再找同一段的事。`,
    ];
    if (p.mode === 'period') {
      return {
        kind: 'single',
        stem: `「${target.event}」發生在臺灣史的哪一個時期？`,
        correct: { text: nameOf(target.period), note: `${target.year} 年，${span}。${target.why}` },
        wrong: p.names.map((k) => ({ text: nameOf(k), note: `${nameOf(k)}是 ${spanOf(k)}；這件事在 ${target.year} 年。`, mistake: 'concept' as const })),
        hints,
        steps: [
          { do: `這件事發生在 ${target.year} 年`, why: target.why },
          { do: `${span}，所以是 **${nameOf(target.period)}**`, why: '年份落在這一段的開始與結束之間。' },
        ],
        seconds: 25,
      };
    }
    return {
      kind: 'single',
      stem: p.mode === 'event' ? `下面哪一件事發生在**${nameOf(target.period)}**？` : `「${target.event}」和下面哪一件事發生在同一個時期？`,
      correct: { text: answer.event, note: `${answer.year} 年，屬於${nameOf(answer.period)}。${answer.why}` },
      wrong: p.others.map((o) => ({ text: o.event, note: `${o.year} 年，屬於${nameOf(o.period)}。`, mistake: 'concept' as const })),
      hints,
      steps: [
        ...(p.mode === 'same' ? [{ do: `${target.event}：${target.year} 年`, why: `${span}。` }] : []),
        { do: `把其他選項放回時間軸：${facts(p.others)}`, why: '都不在這一段。' },
        { do: `落在同一段的是 **${answer.event}**（${answer.year} 年）`, why: answer.why },
      ],
      seconds: p.mode === 'event' ? 40 : 50,
    };
  },
  judge(p, candidate) {
    const spanIndex = (y: number): number => PERIODS.findIndex((x) => y >= x.from && y <= x.to);
    if (p.mode === 'period') return PERIODS[spanIndex(p.target.year)]!.name === candidate;
    const y = p.years[candidate];
    return y !== undefined && spanIndex(y) === spanIndex(p.target.year);
  },
});

interface Order {
  rows: TwRow[];
  years: Record<string, number>;
}
function drawOrder(r: Rand, level: number, rows: readonly TwRow[]): Order | null {
  const picked: TwRow[] = [];
  const want = level === 1 ? 3 : 4;
  const gap = level === 1 ? 40 : level === 2 ? 15 : 1;
  for (const x of r.shuffle(rows)) if (picked.length < want && picked.every((p) => !clash(p, x) && Math.abs(p.year - x.year) >= gap && (level !== 1 || p.period !== x.period))) picked.push(x);
  if (picked.length < want) return null;
  picked.sort((a, b) => a.year - b.year);
  // 第 3 級：至少三件在同一個時期，要靠前因後果，不能只靠分期。
  if (level === 3 && !PERIODS.some((p) => picked.filter((x) => x.period === p.key).length >= 3)) return null;
  return { rows: picked, years: Object.fromEntries(picked.map((x) => [x.event, x.year])) };
}
const order = defineGenerator<Order, TwRow>({
  skill: SKILL,
  family: 'order-events',
  version: 1,
  source: 'table',
  table: 'tw-events',
  draw: (r, level, rows) => drawOrder(r, level, rows),
  fallback(_level, rows) {
    const list = [...rows].sort((a, b) => a.year - b.year);
    const picked = [list[0]!, list[Math.floor(list.length / 2)]!, list.at(-1)!];
    return { rows: picked, years: Object.fromEntries(picked.map((x) => [x.event, x.year])) };
  },
  build(p, level) {
    const first = p.rows[0]!;
    return {
      kind: 'order',
      stem: '把下面的事件由早到晚排好。',
      entries: p.rows.map((x) => x.event),
      hints: [
        '先把每一件事放進它的時期，不用急著想年份。',
        level === 3 ? '同一個時期裡，想想哪件事是另一件事的條件或結果。' : '時期的順序是：荷西 → 鄭氏 → 清帝國 → 日本統治 → 戰後。',
        `最早的那一件發生在${nameOf(first.period)}。先找出它，再排剩下的。`,
      ],
      steps: p.rows.map((x) => ({ do: `${x.year} 年：${x.event}`, why: `${nameOf(x.period)}。${x.why}` })),
      seconds: level === 1 ? 40 : 60,
    };
  },
  judge(p, candidate) {
    const ys = candidate.split('|').map((e) => p.years[e]);
    return ys.every((y, i) => y !== undefined && (i === 0 || ys[i - 1]! < y));
  },
});

export const TW_PERIODS: readonly GeneratorSpec[] = [which, order];
