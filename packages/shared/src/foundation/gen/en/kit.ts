/**
 * 英文產生器共用的骨架。一個能力只寫一次「句子、正解、錯法、判斷」，就能變成三種問法：
 *   pick      四選一填空
 *   fill      自己打出來
 *   sentence  四個完整的句子，選寫對的那一句（要自己找出哪裡不對，不會先看到空格）
 * judge 由各能力自己寫，用查表或拆字的方式判斷候選字，不和組正解的程式共用。
 */
import { normalizeText } from '../../grade';
import { defineGenerator, type DraftOption, type GeneratorSpec, type ItemDraft, type Rand } from '../../generator';
import type { ItemLevel, SkillId } from '../../ids';
import type { Step, TableRow } from '../../types';
import { sid } from '../util';

export const en = (slug: string): SkillId => sid(`f.en.${slug}`);
export const BLANK = '______';
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** 錯法：文字、為什麼不對、用到的先備。 */
export const bad = (text: string, note: string, skill?: string): DraftOption => ({ text, note, mistake: 'grammar', ...(skill !== undefined && { skill: en(skill) }) });
export const step = (what: string, why: string, skill?: string): Step => ({ do: what, why, ...(skill !== undefined && { skill: en(skill) }) });

export type Ask = 'pick' | 'fill' | 'sentence';
export interface Core<P, R extends TableRow> {
  skill: SkillId;
  table: string;
  draw(r: Rand, level: ItemLevel, rows: readonly R[], how: Ask): P | null;
  fallback(level: ItemLevel, rows: readonly R[]): P;
  /** 句子，空格寫成 BLANK，只有一個。 */
  frame(p: P): string;
  /** 只有 fill 會顯示：空格後面括號裡的提示字。 */
  cue?(p: P): string;
  /** 題幹第一行；不寫就用預設。 */
  ask?(p: P, how: Ask, level: ItemLevel): string | undefined;
  /** also：同樣正確的寫法（縮寫）。 */
  right(p: P): { text: string; note: string; also?: string[] };
  /** 由最值得學的錯法排到最不重要；四選一取前三個。 */
  wrong(p: P, how: Ask, level: ItemLevel): DraftOption[];
  hints(p: P, how: Ask): [string, string, string];
  /** 最後一步要說出答案。 */
  steps(p: P): Step[];
  judge(p: P, candidate: string, level: ItemLevel): boolean;
}
const ASK: Record<Ask, string> = { pick: '選出最適合填進空格的字。', fill: '用括號裡的字填空，需要時改變形式。', sentence: '哪一句的寫法正確？' };
const SECONDS: Record<Ask, [number, number, number]> = { pick: [25, 35, 45], fill: [30, 40, 50], sentence: [35, 45, 60] };

/** 這個選項代表「什麼都不填」（冠詞題）。 */
export const NONE = 'no word';
/** 把候選字放回句子；空格在句首時第一個字母大寫。 */
export function put(frame: string, text: string): string {
  return cap(frame.replace(BLANK, text === NONE ? '' : text).trim().replace(/\s+([,.?!])/g, '$1').replace(/ {2,}/g, ' '));
}

export function families<P, R extends TableRow>(core: Core<P, R>, defs: Readonly<Record<string, Ask>>, version = 1): GeneratorSpec[] {
  return Object.entries(defs).map(([family, how]) =>
    defineGenerator<P, R>({
      skill: core.skill,
      family,
      version,
      source: 'table',
      table: core.table,
      draw: (r, level, rows) => core.draw(r, level, rows, how),
      fallback: (level, rows) => core.fallback(level, rows),
      build(p, level): ItemDraft {
        const frame = core.frame(p);
        const right = core.right(p);
        const same = [right.text, ...(right.also ?? [])].map((x) => normalizeText(x));
        const wrong = core.wrong(p, how, level).filter((w, i, all) => !same.includes(normalizeText(w.text)) && all.findIndex((x) => normalizeText(x.text) === normalizeText(w.text)) === i);
        const ask = core.ask?.(p, how, level) ?? ASK[how];
        const common = { lang: 'en' as const, hints: core.hints(p, how), steps: core.steps(p), seconds: SECONDS[how][level - 1]! };
        if (how === 'fill') {
          const cue = core.cue?.(p);
          return { kind: 'text', stem: `${ask}\n\n${frame.replace(BLANK, cue === undefined ? BLANK : `${BLANK} (${cue})`)}`, accepted: [right.text, ...(right.also ?? [])], traps: wrong.map(({ text, ...rest }) => ({ value: text, ...rest })), ...common };
        }
        if (how === 'pick') return { kind: 'single', stem: `${ask}\n\n${frame}`, correct: { text: right.text, note: right.note }, wrong, ...common };
        const full = put(frame, right.text);
        return {
          kind: 'single',
          stem: ask,
          correct: { text: full, note: right.note },
          wrong: wrong.map((w) => ({ ...w, text: put(frame, w.text) })),
          ...common,
          steps: [...common.steps, { do: `整句是：**${full}**`, why: '放回句子再讀一次，確認意思通順。' }],
        };
      },
      judge(p, candidate, level) {
        if (how !== 'sentence') return core.judge(p, candidate, level);
        // 從完整的句子取出空格裡的字：前後兩段固定不變。
        const [head = '', tail = ''] = put(core.frame(p), '\u0001').split(/\s*\u0001\s*/);
        const text = candidate.trim();
        if (!text.toLowerCase().startsWith(head.toLowerCase()) || !text.toLowerCase().endsWith(tail.toLowerCase())) return false;
        return core.judge(p, text.slice(head.length, text.length - tail.length).trim() || NONE, level);
      },
    }),
  );
}

// ───────────────────────── 逐句寫好的題目 ─────────────────────────

/** 一列就是一句：每個錯的選項都單獨寫過說明。用在介系詞、搭配、連接詞這種「看意思」的能力。 */
export interface ClozeRow extends TableRow {
  lv: ItemLevel;
  /** 句子，空格寫 ___。 */
  s: string;
  /** 給學生看的正解。 */
  ans: string;
  /** 這一句文法和意思都通的全部寫法（含 ans）；judge 只看這一欄。 */
  ok: string[];
  why: string;
  /** 第三層提示：只指出線索在哪裡。 */
  clue: string;
  bad: Array<[text: string, note: string]>;
  /** 意思關係或用法類別；問關係的家族用。 */
  kind?: string;
}
interface ClozeOpts<R extends ClozeRow> {
  ask?: string;
  look: string;
  rule: string | ((r: R) => string);
  mistake?: DraftOption['mistake'];
  /** 步驟第一行。 */
  first: (r: R) => string;
}
export function clozeFamilies<R extends ClozeRow>(skill: string, table: string, defs: Readonly<Record<string, Ask>>, o: ClozeOpts<R>, version = 1): GeneratorSpec[] {
  const core: Core<R, R> = {
    skill: en(skill),
    table,
    draw: (r, level, rows) => r.pick(rows.filter((x) => x.lv === level)),
    fallback: (level, rows) => rows.find((x) => x.lv === level)!,
    frame: (p) => p.s.replace('___', BLANK),
    // 錯的選項放回句子，有時文法通、只是意思不對，所以要兩樣都問。
    ask: (_p, how) => (how === 'sentence' ? '哪一句的寫法和意思都正確？' : o.ask),
    right: (p) => ({ text: p.ans, note: p.why, also: p.ok.filter((x) => x !== p.ans) }),
    wrong: (p) => p.bad.map(([text, note]) => ({ text, note, mistake: o.mistake ?? 'grammar' })),
    hints: (p) => [o.look, typeof o.rule === 'string' ? o.rule : o.rule(p), p.clue],
    steps: (p) => [
      { do: o.first(p), why: p.clue },
      { do: `填 **${p.ans}**`, why: p.why },
    ],
    judge: (p, c) => p.ok.some((x) => normalizeText(x) === normalizeText(c)),
  };
  return families(core, defs, version);
}
interface Relation {
  name: string;
  test: string;
  /** 太接近、兩個都說得通的關係，不可以一起當選項。 */
  near?: readonly string[];
}
interface RelationText {
  ask: string;
  hints: [string, string];
  wrong: (name: string, test: string) => string;
  why: string;
}
const RELATION: RelationText = {
  ask: '先不管要填哪個字。空格把前後兩件事接成什麼關係？',
  hints: ['先把空格前面和後面各用一句中文說出來。', '再問：這兩件事是相反、一前一後，還是一件造成另一件？'],
  wrong: (name, test) => `${name}是「${test}」，這兩件事不是這樣接的。`,
  why: '關係由意思決定，不由位置決定。',
};
/** 問「空格前後是什麼關係」或「空格需要什麼詞性」：選項是中文名稱。 */
export function relationFamily<R extends ClozeRow>(skill: string, table: string, family: string, names: Readonly<Record<string, Relation>>, text: RelationText = RELATION, version = 1): GeneratorSpec {
  return defineGenerator<R, R>({
    skill: en(skill),
    family,
    version,
    source: 'table',
    table,
    // 沒寫 kind 的列，兩種關係都說得通（例如 once、in case），只拿來填字，不拿來問關係。
    draw: (r, level, rows) => r.pick(rows.filter((x) => x.lv === level && x.kind !== undefined)),
    fallback: (level, rows) => rows.find((x) => x.lv === level && x.kind !== undefined)!,
    build(p, level) {
      const mine = names[p.kind!]!;
      const others = Object.entries(names).filter(([k]) => k !== p.kind && !mine.near?.includes(k));
      // 從自己的位置往後取三個，讓每種關係都輪流當錯的選項。
      const at = [...p.id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % others.length;
      const three = [0, 1, 2].map((i) => others[(at + i) % others.length]![1]);
      return {
        kind: 'single',
        stem: `${text.ask}\n\n${p.s.replace('___', BLANK)}`,
        correct: { text: mine.name, note: p.why },
        wrong: three.map((x) => ({ text: x.name, note: text.wrong(x.name, x.test), mistake: 'logic' as const })),
        hints: [...text.hints, p.clue],
        steps: [
          { do: `前後的線索：${p.clue}`, why: text.why },
          { do: `所以是**${mine.name}**：${mine.test}`, why: `這裡可以填 ${p.ans}。` },
        ],
        seconds: [30, 40, 50][level - 1]!,
      };
    },
    judge: (p, c) => c === names[p.kind!]!.name,
  });
}
