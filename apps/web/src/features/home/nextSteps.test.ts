/** 首頁的下一步：做到一半的 → 該複習的單字 → 其他做到一半的 → 錯題本 → 起步的選擇；主要的一個＋「接著做」三個。 */
import { describe, expect, it } from 'vitest';
import { emptyHistory, type DoneRecord } from '../practice/history';
import type { LocalStats } from '../progress/localStats';
import type { ContinueItem } from './continueItems';
import { computeNextSteps } from './nextSteps';

const stats = (over: { cards?: number; dueNow?: number; mistakes?: number } = {}): LocalStats => ({
  vocab: { cards: over.cards ?? 0, dueToday: over.dueNow ?? 0, dueNow: over.dueNow ?? 0, learned: 0, streak: 0, reviewsDone: 0 },
  practice: { groups: 0, correct: 0, total: 0 },
  mistakes: over.mistakes ?? 0,
});
const item = (key: string): ContinueItem => ({ key, kind: 'exam', title: '115 學測', detail: '已答 1 題', to: `/exams/${key}`, at: 1 });
const due = (units: number, skills = 0, cards = 0) => ({ units, skills, cards });
const keys = (steps: { key: string }[]) => steps.map((s) => s.key);

describe('computeNextSteps', () => {
  it('新訪客：每日單字、詞彙題、歷屆試題、模擬考', () => {
    const steps = computeNextSteps([], stats(), emptyHistory());
    expect(steps.map((s) => s.to)).toEqual(['/words?tab=study', '/vocabulary', '/exams', '/mock']);
  });

  it('做到一半的排第一，該複習的單字排在第二份做到一半的前面；最多四個', () => {
    expect(keys(computeNextSteps([item('a'), item('b'), item('c')], stats({ cards: 9, dueNow: 4, mistakes: 2 }), emptyHistory()))).toEqual(['a', 'due', 'b', 'c']);
  });

  it('今天的複習排在單字後面，沒有到期就不出現；有到期時一定排得進去', () => {
    expect(keys(computeNextSteps([item('a')], stats({ cards: 9, dueNow: 4, mistakes: 2 }), emptyHistory(), due(3)))).toEqual(['a', 'due', 'today', 'mistakes']);
    expect(keys(computeNextSteps([item('a'), item('b'), item('c')], stats({ dueNow: 4 }), emptyHistory(), due(1)))).toEqual(['a', 'due', 'today', 'b']);
    expect(computeNextSteps([], stats(), emptyHistory(), due(3))[0]).toMatchObject({ to: '/review/today', title: '今天的複習', detail: '上次沒做對的題，和學過的單元' });
    expect(keys(computeNextSteps([], stats(), emptyHistory(), due(0, 2)))).toContain('today');
    expect(computeNextSteps([], stats(), emptyHistory(), due(0, 0, 6))[0]).toMatchObject({ to: '/review/today', title: '今天的複習', detail: '國文專區學過的字詞卡，再看一次' });
    expect(keys(computeNextSteps([], stats(), emptyHistory(), due(0)))).not.toContain('today');
  });

  it('只有該複習的單字：單字是主要的下一步，並寫出字數', () => {
    const [primary, second] = computeNextSteps([], stats({ cards: 9, dueNow: 4, mistakes: 2 }), emptyHistory());
    expect(primary).toMatchObject({ key: 'due', title: '複習 4 個單字', hero: { verb: '複習', mark: '4 個單字' }, to: '/words?tab=study' });
    expect(second?.to).toBe('/words?tab=mistakes');
  });

  it('單字都還沒到期：不叫學生複習，改推薦做過最少組的題型', () => {
    const record: DoneRecord = { version: 1, section: 'vocabulary', tier: 'basic', at: '2026-10-08T02:00:00.000Z', correct: 8, total: 10, hinted: 0 };
    const steps = computeNextSteps([], stats({ cards: 9 }), { ...emptyHistory(), done: { x: record } });
    expect(steps.map((s) => s.to)).toEqual(['/cloze', '/exams', '/mock', '/translation']);
  });
});
