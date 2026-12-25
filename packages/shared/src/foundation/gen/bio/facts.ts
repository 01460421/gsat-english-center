/**
 * 「線索 → 類別」的共同寫法，生物與地科的事實題都用它。事實全部來自資料表，程式不推論。
 * 第 1 級看線索選類別，第 2 級看類別選線索，第 3 級找出和題目同一類的線索。
 */
import { defineGenerator, type GeneratorSpec } from '../../generator';
import type { SkillId } from '../../ids';
import type { TableRow } from '../../types';

export interface FactRow extends TableRow {
  /** 線索或例子；要能單獨讀懂，而且不含類別的名稱。 */
  text: string;
  cat: string;
  /** 作答後顯示的一句說明。 */
  why: string;
}
export interface FactSpec {
  skill: SkillId;
  family: string;
  version: number;
  table: string;
  cats: ReadonlyArray<{ key: string; name: string; about: string }>;
  /** 三級的題幹。 */
  ask: [(text: string) => string, (name: string) => string, (text: string) => string];
  /** 前兩層提示。 */
  hints: [string, string];
}
interface P {
  target: FactRow;
  /** 第 1 級的錯選項是類別，其他是線索。 */
  cats: string[];
  good: FactRow;
  bad: FactRow[];
  /** judge 用：線索 → 類別。 */
  index: Record<string, string>;
}
export function factFamily(s: FactSpec): GeneratorSpec {
  const cat = (k: string): FactSpec['cats'][number] => s.cats.find((c) => c.key === k)!;
  return defineGenerator<P, FactRow>({
    skill: s.skill,
    family: s.family,
    version: s.version,
    source: 'table',
    table: s.table,
    draw(r, level, rows) {
      const target = r.pick(rows);
      const index = Object.fromEntries(rows.map((x) => [x.text, x.cat]));
      const cats = r.shuffle(s.cats.filter((c) => c.key !== target.cat).map((c) => c.key)).slice(0, 3);
      const mates = rows.filter((x) => x.cat === target.cat && x.id !== target.id);
      if (level === 3 && mates.length === 0) return null;
      return { target, cats, good: level === 3 ? r.pick(mates) : target, bad: cats.map((c) => r.pick(rows.filter((x) => x.cat === c))), index };
    },
    fallback(_level, rows) {
      const target = rows[0]!;
      const cats = s.cats.filter((c) => c.key !== target.cat).map((c) => c.key).slice(0, 3);
      return { target, cats, good: rows.find((x) => x.cat === target.cat && x.id !== target.id)!, bad: cats.map((c) => rows.find((x) => x.cat === c)!), index: Object.fromEntries(rows.map((x) => [x.text, x.cat])) };
    },
    build(p, level) {
      const me = cat(p.target.cat);
      const out = cat(p.cats[0]!);
      const seconds = [25, 40, 50][level - 1]!;
      if (level === 1) {
        return {
          kind: 'single',
          stem: s.ask[0](p.target.text),
          correct: { text: me.name, note: `${p.target.why}` },
          wrong: p.cats.map((k) => ({ text: cat(k).name, note: `${cat(k).name}：${cat(k).about}`, mistake: 'concept' as const })),
          hints: [...s.hints, `先刪掉一個：${out.name}的特徵是「${out.about.replace(/。$/, '')}」，和題目不合。`],
          steps: [{ do: `看線索：${p.target.text}`, why: p.target.why }, { do: `符合的是 **${me.name}**`, why: me.about }],
          seconds,
        };
      }
      return {
        kind: 'single',
        stem: level === 2 ? s.ask[1](me.name) : s.ask[2](p.target.text),
        correct: { text: p.good.text, note: `屬於${me.name}。${p.good.why}` },
        wrong: p.bad.map((x) => ({ text: x.text, note: `這是${cat(x.cat).name}。${x.why}`, mistake: 'concept' as const })),
        hints: [...s.hints, level === 2 ? `先回想它的特徵：${me.about}` : `先判斷題目給的是哪一類：${me.about}`],
        steps: [
          ...(level === 3 ? [{ do: `題目給的「${p.target.text}」屬於${me.name}`, why: p.target.why }] : [{ do: `${me.name}：${me.about.replace(/。$/, '')}`, why: '先想清楚要找的特徵，再看選項。' }]),
          { do: `其他三項分別是${p.bad.map((x) => cat(x.cat).name).join('、')}`, why: '都不是同一類。' },
          { do: `選 **${p.good.text}**`, why: p.good.why },
        ],
        seconds,
      };
    },
    // 只查表：第 1 級看候選名稱的代號，其他看候選線索在表裡的類別。
    judge(p, candidate, level) {
      const want = p.index[p.target.text];
      return level === 1 ? s.cats.filter((c) => c.name === candidate).some((c) => c.key === want) : p.index[candidate] === want;
    },
  });
}
