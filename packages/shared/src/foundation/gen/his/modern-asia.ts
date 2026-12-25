/** f.his.modern-asia 近代東亞大事的先後與因果。 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { TableRow } from '../../types';
import { sid } from '../util';
import { periodFamilies } from './periods';

const SKILL = sid('f.his.modern-asia');
interface CauseRow extends TableRow {
  cause: string;
  effect: string;
  why: string;
}
interface P {
  target: CauseRow;
  others: CauseRow[];
  /** 第 3 級：每個錯的說法把 others[i] 的原因接到下一列的結果。 */
  links: Record<string, string>;
}
const link = (a: CauseRow, b: CauseRow): string => `因為${a.cause}，所以${b.effect}`;
const direct = defineGenerator<P, CauseRow>({
  skill: SKILL,
  family: 'cause-effect',
  version: 1,
  source: 'table',
  table: 'asia-causes',
  draw(r, _level, rows) {
    const [target, ...rest] = r.shuffle(rows);
    const others: CauseRow[] = [];
    for (const x of rest) if (others.length < 3 && [target!, ...others].every((o) => !o.avoid?.includes(x.id))) others.push(x);
    return others.length < 3 ? null : { target: target!, others, links: Object.fromEntries(rows.map((x) => [x.cause, x.effect])) };
  },
  fallback(_level, rows) {
    return { target: rows[0]!, others: rows.slice(3, 6), links: Object.fromEntries(rows.map((x) => [x.cause, x.effect])) };
  },
  build(p, level) {
    const { target: t, others } = p;
    const seconds = [35, 40, 70][level - 1]!;
    if (level === 3) {
      return {
        kind: 'single',
        stem: '下面哪一個「因為……所以……」的說法，因果配得正確？',
        correct: { text: link(t, t), note: t.why },
        wrong: others.map((o, i) => {
          const next = others[(i + 1) % others.length]!;
          return { text: link(o, next), note: `前半句的直接結果應該是「${o.effect}」。${o.why}`, mistake: 'logic' as const };
        }),
        hints: ['一次只看一個選項，先遮住「所以」後面，自己想想結果。', '看前後兩半牽涉到的國家和地點是不是同一件事。', `例如「${others[0]!.cause}」，影響的是哪裡？後半句說的是那裡嗎？`],
        steps: [
          ...others.map((o) => ({ do: `「${o.cause}」的結果是「${o.effect}」`, why: o.why })),
          { do: `配得正確的是 **${link(t, t)}**`, why: t.why },
        ],
        seconds,
      };
    }
    const forward = level === 1;
    const pick = (x: CauseRow): string => (forward ? x.effect : x.cause);
    return {
      kind: 'single',
      stem: forward ? `「${t.cause}」，直接帶來下面哪一個結果？` : `「${t.effect}」，直接的原因是下面哪一件事？`,
      correct: { text: pick(t), note: t.why },
      wrong: others.map((o) => ({ text: pick(o), note: forward ? `這是「${o.cause}」帶來的。` : `這件事帶來的是「${o.effect}」。`, mistake: 'logic' as const })),
      hints: ['先看題目裡是哪兩個國家（或地方）的事。', forward ? '直接的結果通常寫在戰後的條約，或是緊接著的行動裡。' : '原因一定比結果早，而且牽涉到同一個地方。', `先刪一個：「${pick(others[0]!)}」和題目說的不是同一件事。`],
      steps: [
        { do: `先看題目：${forward ? t.cause : t.effect}`, why: '找出牽涉到的國家和地點。' },
        { do: `直接${forward ? '結果' : '原因'}是 **${pick(t)}**`, why: t.why },
      ],
      seconds,
    };
  },
  judge(p, candidate, level) {
    if (level === 1) return p.links[p.target.cause] === candidate;
    if (level === 2) return p.links[candidate] === p.target.effect;
    return Object.entries(p.links).some(([a, b]) => candidate === `因為${a}，所以${b}`);
  },
});
export const MODERN_ASIA: readonly GeneratorSpec[] = [
  ...periodFamilies({
    skill: SKILL,
    version: 1,
    table: 'asia-events',
    noun: '近代東亞的哪一段',
    chain: '順序是：被迫開港 → 帝國競爭與革命 → 走向全面戰爭 → 冷戰。',
    cuts: '三個分界：1894 年朝鮮問題引發戰爭，1919 年巴黎和會，1945 年大戰結束。',
    gaps: [15, 7, 3],
    periods: [
      { key: 'open', name: '開港與改革（1842–1893 年）', from: 1840, to: 1893, span: '1842 到 1893 年', about: '各國被迫開港，開始嘗試改革。' },
      { key: 'imperial', name: '帝國競爭與革命（1894–1918 年）', from: 1894, to: 1918, span: '1894 到 1918 年', about: '列強爭奪利益，改革失敗後走向革命。' },
      { key: 'war', name: '走向全面戰爭（1919–1945 年）', from: 1919, to: 1945, span: '1919 到 1945 年', about: '民族運動興起，日本的軍事行動一步步擴大。' },
      { key: 'cold', name: '冷戰（1946 年以後）', from: 1946, to: 9999, span: '1946 年以後', about: '兩大陣營對立，東亞各地重新安排關係。' },
    ],
  }),
  direct,
];
