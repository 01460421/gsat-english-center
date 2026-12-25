/**
 * 「年表＋分期」的共同寫法：中國史、世界史、近代東亞都用它。年份全部來自查證過的表，程式不推論史實。
 * build 看表裡寫的 period；judge 只看年份落在哪一段，兩邊不同就會被檢查抓到。
 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { SkillId } from '../../ids';
import type { TableRow } from '../../types';

export interface EventRow extends TableRow {
  event: string;
  /** 西元；西元前是負數。 */
  year: number;
  period: string;
  /** 分界年本身的事件：只考先後，不考屬於哪一段。 */
  boundary?: true;
  why: string;
}
export interface Period {
  key: string;
  name: string;
  /** 第一年與最後一年（含）。 */
  from: number;
  to: number;
  /** 顯示用的起訖。 */
  span: string;
  /** 一句特徵，給提示用；不可以寫出這一段的名稱。 */
  about: string;
}
export interface PeriodSpec {
  skill: SkillId;
  version: number;
  table: string;
  periods: readonly Period[];
  /** 題幹裡的「哪一個時期」。 */
  noun: string;
  /** 排序題的第二層提示：分期的順序。 */
  chain: string;
  /** 選擇題的第二層提示：分界年。不可以寫出時期的名稱。 */
  cuts: string;
  /** 三級排序題裡，任兩件事至少差幾年。 */
  gaps: readonly [number, number, number];
}
export const yearText = (y: number): string => (y < 0 ? `西元前 ${-y} 年` : `西元 ${y} 年`);
const clash = (a: EventRow, b: EventRow): boolean => a.id === b.id || !!a.avoid?.includes(b.id) || a.year === b.year;

interface Which {
  mode: 'period' | 'event' | 'same';
  target: EventRow;
  answer: EventRow;
  others: EventRow[];
  names: string[];
  years: Record<string, number>;
}
interface Order {
  rows: EventRow[];
  years: Record<string, number>;
}
const yearsOf = (rows: readonly EventRow[]): Record<string, number> => Object.fromEntries(rows.map((x) => [x.event, x.year]));

export function periodFamilies(s: PeriodSpec): readonly GeneratorSpec[] {
  const of = (k: string): Period => s.periods.find((p) => p.key === k)!;
  const which = defineGenerator<Which, EventRow>({
    skill: s.skill,
    family: 'which-period',
    version: s.version,
    source: 'table',
    table: s.table,
    draw(r, level, rows) {
      const sure = rows.filter((x) => !x.boundary);
      const target = r.pick(sure);
      const years = yearsOf(rows);
      if (level === 1) return { mode: 'period', target, answer: target, others: [], names: r.shuffle(s.periods.filter((p) => p.key !== target.period).map((p) => p.key)).slice(0, 3), years };
      const mates = sure.filter((x) => x.period === target.period && !clash(x, target));
      if (level === 3 && mates.length === 0) return null;
      const answer = level === 2 ? target : r.pick(mates);
      const others: EventRow[] = [];
      for (const x of r.shuffle(sure.filter((y) => y.period !== target.period))) if (others.length < 3 && !others.some((o) => clash(o, x))) others.push(x);
      return others.length < 3 ? null : { mode: level === 2 ? 'event' : 'same', target, answer, others, names: [], years };
    },
    fallback(_level, rows) {
      const target = rows.find((x) => !x.boundary)!;
      return { mode: 'period', target, answer: target, others: [], names: s.periods.filter((p) => p.key !== target.period).map((p) => p.key).slice(0, 3), years: yearsOf(rows) };
    },
    build(p) {
      const { target, answer } = p;
      const me = of(target.period);
      const span = `${me.name}是${me.span}`;
      const hints: [string, string, string] = [
        '先想這件事牽涉到哪些人、哪個政權，再放進時間軸。',
        s.cuts,
        p.mode === 'period' ? `這件事發生在${yearText(target.year)}，看它落在哪一段。` : p.mode === 'event' ? `${span}，這一段的特色是：${me.about}` : `題目裡的事發生在${yearText(target.year)}；先看它在哪一段，再找同一段的事。`,
      ];
      if (p.mode === 'period') {
        return {
          kind: 'single',
          stem: `「${target.event}」發生在${s.noun}？`,
          correct: { text: me.name, note: `${yearText(target.year)}，${span}。${target.why}` },
          wrong: p.names.map((k) => ({ text: of(k).name, note: `${of(k).name}是${of(k).span}；這件事在${yearText(target.year)}。`, mistake: 'concept' as const })),
          hints,
          steps: [
            { do: `這件事發生在${yearText(target.year)}`, why: target.why },
            { do: `${span}，所以是 **${me.name}**`, why: `年份落在這一段裡。這一段的特色：${me.about}` },
          ],
          seconds: 25,
        };
      }
      return {
        kind: 'single',
        stem: p.mode === 'event' ? `下面哪一件事發生在**${me.name}**（${me.span}）？` : `「${target.event}」和下面哪一件事發生在同一個時期？`,
        correct: { text: answer.event, note: `${yearText(answer.year)}，屬於${me.name}。${answer.why}` },
        wrong: p.others.map((o) => ({ text: o.event, note: `${yearText(o.year)}，屬於${of(o.period).name}。`, mistake: 'concept' as const })),
        hints,
        steps: [
          ...(p.mode === 'same' ? [{ do: `${target.event}：${yearText(target.year)}`, why: `${span}。` }] : []),
          { do: `把其他選項放回時間軸：${p.others.map((x) => `${x.event}（${yearText(x.year)}）`).join('；')}`, why: '都不在這一段。' },
          { do: `落在這一段的是 **${answer.event}**（${yearText(answer.year)}）`, why: answer.why },
        ],
        seconds: p.mode === 'event' ? 40 : 50,
      };
    },
    judge(p, candidate) {
      const at = (y: number): number => s.periods.findIndex((x) => y >= x.from && y <= x.to);
      if (p.mode === 'period') return s.periods[at(p.target.year)]!.name === candidate;
      const y = p.years[candidate];
      return y !== undefined && at(y) === at(p.target.year);
    },
  });
  const order = defineGenerator<Order, EventRow>({
    skill: s.skill,
    family: 'order-events',
    version: s.version,
    source: 'table',
    table: s.table,
    draw(r, level, rows) {
      const want = level === 1 ? 3 : 4;
      const gap = s.gaps[level - 1]!;
      const picked: EventRow[] = [];
      const take = (list: readonly EventRow[], n: number): void => {
        for (const x of r.shuffle(list)) if (picked.length < n && picked.every((p) => !clash(p, x) && Math.abs(p.year - x.year) >= gap && (level !== 1 || p.period !== x.period))) picked.push(x);
      };
      // 第 3 級：三件在同一個時期，要靠前因後果，不能只靠分期。
      if (level === 3) {
        const { key } = r.pick(s.periods);
        take(rows.filter((x) => x.period === key), 3);
      }
      if (level === 3 && picked.length < 3) return null;
      take(rows, want);
      if (picked.length < want) return null;
      picked.sort((a, b) => a.year - b.year);
      return { rows: picked, years: yearsOf(picked) };
    },
    fallback(_level, rows) {
      const list = [...rows].sort((a, b) => a.year - b.year);
      const picked = [list[0]!, list[Math.floor(list.length / 2)]!, list.at(-1)!];
      return { rows: picked, years: yearsOf(picked) };
    },
    build(p, level) {
      const first = of(p.rows[0]!.period);
      return {
        kind: 'order',
        stem: '把下面的事件由早到晚排好。',
        entries: p.rows.map((x) => x.event),
        hints: [
          '先把每一件事放進它的時期，不用急著想年份。',
          level === 3 ? '同一個時期裡，想想哪件事是另一件事的條件或結果。' : s.chain,
          `最早的那一件屬於${first.name}（${first.span}）。先找出它，再排剩下的。`,
        ],
        steps: p.rows.map((x) => ({ do: `${yearText(x.year)}：${x.event}`, why: `${of(x.period).name}。${x.why}` })),
        seconds: level === 1 ? 40 : 65,
      };
    },
    judge(p, candidate) {
      const ys = candidate.split('|').map((e) => p.years[e]);
      return ys.every((y, i) => y !== undefined && (i === 0 || ys[i - 1]! < y));
    },
  });
  return [which, order];
}
