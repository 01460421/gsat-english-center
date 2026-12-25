// @vitest-environment node
/**
 * 用建置好的全部單元（public/data/units/）實際跑課程流程：答案已經給學生看過的題，同一堂課不可以再出來當練習。
 * 單元內容還沒併進來時沒有檔案，跳過；要先跑 build:data。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { TutorAttempt, TutorItem, TutorLesson, TutorUnitReview } from '@gsat/shared';
import { describe, expect, it } from 'vitest';
import { advance, afterExample, afterExplain, isShortUnit, morePractice, pickExample, recordAttempt, startLesson, weakSkill, type LessonContext } from '../src/features/tutor/lesson';
import { findItem } from '../src/features/tutor/pick';

const DIR = path.join(process.cwd(), 'public', 'data', 'units');
const units = existsSync(DIR) ? readdirSync(DIR).filter((s) => /^[a-z]{2}$/.test(s)).flatMap((s) => readdirSync(path.join(DIR, s)).map((u) => `${s}/${u}`)).filter((key) => existsSync(path.join(DIR, key, 'review.json'))) : [];
const read = <T>(key: string, file: string): T => JSON.parse(readFileSync(path.join(DIR, key, file), 'utf8')) as T;

/** 一路按下去；right 決定第 n 題對不對。回傳出題順序（例題用的題也算出過）。 */
function play(c: LessonContext, right: (n: number) => boolean): { shown: string[]; lesson: TutorLesson; example: 'own' | 'worked' | 'other' | null } {
  const shown: string[] = [];
  let example: 'own' | 'worked' | 'other' | null = null;
  let l = startLesson('full', c);
  for (let n = 0; n < 200 && l.step !== 'recall'; n += 1) {
    if (l.step === 'explain') {
      l = afterExplain(l, c);
      if (l.step === 'example') {
        const skill = weakSkill(l, c.items);
        example = l.example ? 'worked' : pickExample(c.examples!, skill) ? 'own' : 'other';
        if (l.example) shown.push(l.example);
        if (l.current) shown.push(l.current);
      }
    } else if (l.step === 'example') l = afterExample(l, c);
    else {
      shown.push(l.current!);
      const item = findItem(c.items, l.current)!;
      const a: TutorAttempt = { ref: item.ref, rev: item.rev, step: l.step === 'check' ? 'check' : 'practice', answer: null, result: right(n) ? 'correct' : 'wrong', tries: 1, hints: 0, guess: false, secs: 1, mistake: null };
      l = advance(recordAttempt(l, a), c);
    }
  }
  return { shown, lesson: l, example };
}

describe.skipIf(units.length === 0)('全部單元跑一次課', () => {
  const load = (key: string): LessonContext => ({ items: read<{ items: TutorItem[] }>(key, 'bank.json').items, seen: new Set(), examples: read<TutorUnitReview>(key, 'review.json').examples });
  const full = units.map((key) => ({ key, c: load(key) })).filter(({ c }) => !isShortUnit(c.items));

  it.each([
    ['全錯', () => false],
    ['全對', () => true],
    ['錯、對、錯交替', (n: number) => n % 2 === 1],
  ] as const)('%s：看過答案的題不會再出現，多練也一樣', (_, right) => {
    const again: string[] = [];
    for (const { key, c } of full) {
      const { shown, lesson } = play(c, right);
      if (new Set(shown).size !== shown.length) again.push(key);
      const more = morePractice({ ...lesson, step: 'done', outcome: 'again' }, c);
      if (more.current && shown.includes(more.current)) again.push(`${key} 多練`);
    }
    expect(again).toEqual([]);
  });

  it('全錯時看到的例題就是在教沒做對的那個技能', () => {
    const other = full.filter(({ c }) => play(c, () => false).example === 'other').map((u) => u.key);
    // 那個技能只有一兩題、留給學生自己做時才會退回別的例題。
    expect(other.length, other.join('、')).toBeLessThanOrEqual(Math.floor(full.length * 0.05));
  });
});
