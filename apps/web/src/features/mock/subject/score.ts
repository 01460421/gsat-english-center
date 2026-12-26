/**
 * 各科模擬卷的計分（docs/design/subject-mocks.md §6）：只有原始分數。
 * 自動批改的題照單元練習的規則（多選 n 個選項錯 k 個得 (n−2k)／n，選填全對才給分）；非選擇題由學生對照本站解答勾選，分開列。
 */
import type { AttemptState } from '../../exams/attempt';
import { gradeItem, type Grade } from '../../review/grade';
import type { LoadedPaper, MockQuestion } from './data';

/** 一題的自評：勾了哪幾項；done 是學生說評好了。 */
export interface SelfMark {
  on: number[];
  done: boolean;
}
export interface Judged {
  /** 短答改判成對的題號。 */
  accepted: readonly string[];
  self: Readonly<Record<string, SelfMark>>;
}
export const NOT_JUDGED: Judged = { accepted: [], self: {} };

export const answerOf = (answers: AttemptState['answers'], label: string): readonly string[] => {
  const a = answers[label];
  return a === undefined ? [] : typeof a === 'string' ? [a] : a;
};
/** 加起來不留浮點數的尾巴。 */
const tidy = (n: number): number => Math.round(n * 100) / 100;
export const pointsText = (n: number): string => String(tidy(n));

export interface QuestionScore {
  q: MockQuestion;
  grade: Grade;
  /** 自動批改的得分；非選擇題是自評的得分。 */
  earned: number;
  /** 非選擇題還沒評好時是 false。 */
  final: boolean;
}

export function scoreQuestion(q: MockQuestion, answers: AttemptState['answers'], judged: Judged = NOT_JUDGED): QuestionScore {
  if (q.selfPoints) {
    const mark = judged.self[q.label];
    return { q, grade: { outcome: 'self', score: 0, off: 0 }, earned: tidy((mark?.on ?? []).reduce((n, i) => n + (q.selfPoints![i] ?? 0), 0)), final: mark?.done ?? false };
  }
  const own = gradeItem(q.item, answerOf(answers, q.label));
  const grade: Grade = q.item.type === 'short' && own.outcome === 'wrong' && judged.accepted.includes(q.label) ? { outcome: 'right', score: 1, off: 0 } : own;
  return { q, grade, earned: tidy(q.points * grade.score), final: true };
}

export interface Tally {
  auto: number;
  autoMax: number;
  self: number;
  selfMax: number;
  /** 非選擇題評好了幾題、共幾題。 */
  selfDone: number;
  selfCount: number;
  /** 題數。 */
  count: number;
}
export function tally(scores: readonly QuestionScore[]): Tally {
  const own = scores.filter((s) => s.q.selfPoints !== null);
  const auto = scores.filter((s) => s.q.selfPoints === null);
  const sum = (list: readonly number[]) => tidy(list.reduce((a, b) => a + b, 0));
  return {
    auto: sum(auto.map((s) => s.earned)), autoMax: sum(auto.map((s) => s.q.points)),
    self: sum(own.filter((s) => s.final).map((s) => s.earned)), selfMax: sum(own.map((s) => s.q.points)),
    selfDone: own.filter((s) => s.final).length, selfCount: own.length, count: scores.length,
  };
}
/** 非選擇題全部評好才有總分。 */
export const totalOf = (t: Pick<Tally, 'auto' | 'self' | 'selfDone' | 'selfCount'>): number | null => (t.selfDone === t.selfCount ? tidy(t.auto + t.self) : null);

export interface UnitScore extends Tally {
  unit: string;
  earned: number;
  max: number;
  /** 得分比例，只算已經有分數的題；都還沒評是 null。 */
  rate: number | null;
}
export interface PaperScore extends Tally {
  scores: QuestionScore[];
  sections: ({ id: string; title: string } & Tally)[];
  /** 得分比例低的在前。 */
  units: UnitScore[];
}

export function scorePaper(paper: LoadedPaper, answers: AttemptState['answers'], judged: Judged = NOT_JUDGED): PaperScore {
  const scores = paper.questions.map((q) => scoreQuestion(q, answers, judged));
  const units = new Map<string, QuestionScore[]>();
  for (const s of scores) units.set(s.q.unit, [...(units.get(s.q.unit) ?? []), s]);
  const rows = [...units].map(([unit, list]): UnitScore => {
    const known = list.filter((s) => s.final);
    const max = known.reduce((n, s) => n + s.q.points, 0);
    const earned = tidy(known.reduce((n, s) => n + s.earned, 0));
    return { unit, ...tally(list), earned, max, rate: max === 0 ? null : earned / max };
  });
  return {
    scores, ...tally(scores),
    sections: paper.sections.map((s) => ({ id: s.id, title: s.title, ...tally(scores.filter((x) => paper.index.sectionOf.get(x.q.label) === s.id)) })),
    units: rows.sort((a, b) => (a.rate ?? 2) - (b.rate ?? 2) || b.max - a.max || a.unit.localeCompare(b.unit)),
  };
}

/** 最需要補的單元：有失分的，最多三個；失分比例高的先。 */
export const weakest = (units: readonly UnitScore[]): UnitScore[] => units.filter((u) => u.rate !== null && u.rate < 1).slice(0, 3);
