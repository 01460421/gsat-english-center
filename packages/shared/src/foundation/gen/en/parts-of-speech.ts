/**
 * f.en.parts-of-speech 詞性。句子的每個字都標了詞性（字/標記），題目從標記來。
 * 標記：n 名詞、v 動詞、a 形容詞、r 副詞、p 介系詞；d 限定詞、o 代名詞、x 其他，不拿來問。
 * 帶 * 的是「同一個字在別句會是另一種詞性」，第 3 級只問這些。
 */
import { defineGenerator, type GeneratorSpec, type Rand } from '../../generator';
import type { ItemLevel } from '../../ids';
import type { TableRow } from '../../types';
import { bad, en, step } from './kit';

const NAMES = { n: '名詞', v: '動詞', a: '形容詞', r: '副詞', p: '介系詞' } as const;
type Pos = keyof typeof NAMES;
const POS = Object.keys(NAMES) as Pos[];
const JOB: Record<Pos, string> = {
  n: '說出人、東西或事情的名稱',
  v: '說出主詞做什麼、是什麼',
  a: '說明一個名詞是怎樣的',
  r: '說明動詞、形容詞或整句',
  p: '放在名詞前面，帶出地點、時間或關係',
};
interface Row extends TableRow {
  lv: ItemLevel;
  s: string;
}
interface P {
  row: Row;
  i: number;
}
interface Word {
  w: string;
  t: string;
  hot: boolean;
}
const words = (row: Row): Word[] =>
  row.s.split(' ').map((x) => {
    const [w = '', t = 'x'] = x.split('/');
    return { w, t: t.replace('*', ''), hot: t.endsWith('*') };
  });
const isPos = (t: string): t is Pos => t in NAMES;
const show = (list: readonly Word[], mark = -1): string => `${list.map((x, i) => (i === mark ? `__${x.w}__` : x.w)).join(' ')}.`;

/** 從左右的字說明為什麼是這個詞性。 */
function why(list: readonly Word[], i: number): string {
  const me = list[i]!;
  const next = list[i + 1];
  const prev = list[i - 1];
  const verb = list.find((x) => x.t === 'v')!;
  if (me.t === 'a') return next?.t === 'n' ? `它放在名詞 ${next.w} 前面，說明是怎樣的 ${next.w}。` : `它接在 ${verb.w} 後面，說明主詞是怎樣的。`;
  if (me.t === 'r') return next?.t === 'a' || next?.t === 'r' ? `它說明後面的 ${next.w} 到什麼程度。` : `它說明動作 ${verb.w} 怎麼做、什麼時候做、多常做，或做到什麼程度。`;
  if (me.t === 'p') return `它後面接著名詞，一起說明時間、地點或對象。`;
  if (me.t === 'v') return '它說出主詞做的動作或狀態；換一個時間，它的形式會跟著變。';
  return prev?.t === 'd' || prev?.t === 'a' ? `前面有 ${prev.w}，後面沒有別的名詞，它就是那個人或東西的名稱。` : '它是人、東西或時間的名稱，在句子裡當主詞或接在動詞、介系詞後面。';
}
const askable = (row: Row, level: ItemLevel): number[] => words(row).flatMap((x, i) => (isPos(x.t) && (level < 3 || x.hot) ? [i] : []));
const HINTS: [string, string] = ['看底線的字左右各是什麼字，先不要只想它的中文。', '問它在這裡做什麼：是一個人或東西、說出動作、說明旁邊的字，還是帶出地點或時間？'];
const nearby = (list: readonly Word[], i: number): string => {
  const prev = list[i - 1];
  const next = list[i + 1];
  return `它${prev ? `前面是 ${prev.w}` : '在句首'}，${next ? `後面是 ${next.w}` : '在句尾'}。想想這個位置通常放什麼。`;
};

const namePos = defineGenerator<P, Row>({
  skill: en('parts-of-speech'),
  family: 'name-pos',
  version: 1,
  source: 'table',
  table: 'tagged-sentences',
  draw(r, level, rows) {
    const row = r.pick(rows.filter((x) => x.lv === level));
    return { row, i: r.pick(askable(row, level)) };
  },
  fallback(level, rows) {
    const row = rows.find((x) => x.lv === level)!;
    return { row, i: askable(row, level)[0]! };
  },
  build({ row, i }, level) {
    const list = words(row);
    const me = list[i]!;
    const t = me.t as Pos;
    // 名詞、動詞、形容詞、副詞四個都放；正解是介系詞時換掉形容詞。
    const wrong = (['r', 'a', 'v', 'n'] as Pos[]).filter((x) => x !== t && !(t === 'p' && x === 'a'));
    return {
      kind: 'single',
      stem: `底線的字在這一句裡是什麼詞性？\n\n${show(list, i)}`,
      correct: { text: NAMES[t], note: why(list, i) },
      wrong: wrong.map((x) => bad(NAMES[x], `${NAMES[x]}的工作是${JOB[x]}，這裡的 ${me.w} 不是在做這件事。`)),
      hints: [...HINTS, nearby(list, i)],
      steps: [step(`看位置：${nearby(list, i).split('。')[0]!}`, '同一個字放在不同位置，詞性可能不同。'), step(`它是**${NAMES[t]}**`, why(list, i))],
      seconds: [20, 25, 35][level - 1]!,
    };
  },
  judge({ row, i }, c) {
    const tag = row.s.split(' ')[i]!.replace('*', '').slice(-1);
    return POS.some((p) => p === tag && NAMES[p] === c);
  },
});

/** 這一句只有一個字是這種詞性時才問。 */
const single = (row: Row, level: ItemLevel): number[] => {
  const list = words(row);
  return askable(row, level).filter((i) => list.filter((x) => x.t === list[i]!.t).length === 1 && list.filter((x, k) => k !== i && isPos(x.t)).length >= 3);
};
const pickWord = defineGenerator<P, Row>({
  skill: en('parts-of-speech'),
  family: 'pick-word',
  version: 1,
  source: 'table',
  table: 'tagged-sentences',
  draw(r: Rand, level, rows) {
    const row = r.pick(rows.filter((x) => x.lv === level));
    const can = single(row, level);
    return can.length === 0 ? null : { row, i: r.pick(can) };
  },
  fallback(level, rows) {
    const row = rows.find((x) => x.lv === level && single(x, level).length > 0)!;
    return { row, i: single(row, level)[0]! };
  },
  build({ row, i }, level) {
    const list = words(row);
    const me = list[i]!;
    const t = me.t as Pos;
    const near = list.map((x, k) => ({ x, k })).filter(({ x, k }) => k !== i && isPos(x.t)).sort((p, q) => Math.abs(p.k - i) - Math.abs(q.k - i));
    return {
      kind: 'single',
      lang: 'en',
      stem: `這一句裡，哪一個字是**${NAMES[t]}**？\n\n${show(list)}`,
      correct: { text: me.w, note: why(list, i) },
      wrong: near.map(({ x, k }) => bad(x.w, `這裡的 ${x.w} 是${NAMES[x.t as Pos]}：${why(list, k)}`)),
      hints: [`${NAMES[t]}的工作是${JOB[t]}。`, '先找動詞，再看其他字各自說明誰。', t === 'v' ? '把時間換成昨天或明天，哪一個字會跟著變？' : t === 'n' ? '哪一個字說得出是「一個什麼」？' : t === 'p' ? '哪一個字後面一定要接名詞才完整？' : `哪一個字拿掉之後，句子還完整，只是少了「${t === 'a' ? '怎樣的東西' : '怎麼做、多常或到什麼程度'}」？`],
      steps: [step(`${NAMES[t]}要${JOB[t]}`, '先知道它的工作，再去找誰在做這件事。'), step(`答案是 **${me.w}**`, why(list, i))],
      seconds: [20, 30, 40][level - 1]!,
    };
  },
  judge({ row, i }, c) {
    const tag = row.s.split(' ')[i]!.replace('*', '').slice(-1);
    return row.s.split(' ').some((x) => x.replace('*', '') === `${c}/${tag}`);
  },
});
export const PARTS_OF_SPEECH: readonly GeneratorSpec[] = [namePos, pickWord];
