// @vitest-environment node
/**
 * 每一個單元都要複習得完（docs/design/one-study.md §7.2 第 5 項）：真的內容逐一排進去、做完、日期往後，
 * 含沒有自動批改題的單元（回想 3 題）。也確認短答與選填的標準答案，學生會打的寫法都算對。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gradeTutorItem, tutorUnitStatus, type TutorAnswerMode, type TutorItem, type TutorRef, type TutorSubject, type TutorUnitCheck, type TutorUnitReview } from '@gsat/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { readUnpublish } from '../../../../packages/shared/scripts/bank-select.mjs';
import { daysToExam, effectiveDue, examOf } from '../../src/features/study/examDate';
import { addDays } from '../../src/features/tutor/day';
import { afterSelfCheck, afterUnitCheck, freshCount, isSelfUnit, itemsForUnitCheck, recallForCheck, scheduleUnit } from '../../src/features/tutor/review';
import { buildBankData } from './bank-data.mjs';
import { buildUnitsData } from './units-data.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const DATA = path.join(REPO, 'data');
const T = '2026-12-24';
const at = (day: string) => Date.parse(`${day}T12:00:00+08:00`);

interface Unit {
  key: string;
  items: TutorItem[];
  review: TutorUnitReview;
}
let units: Unit[];

/** bank.json 是 { items: TutorItem[] }；還是題組形狀（第 6 包之前）時轉成這裡用得到的欄位。 */
function itemsOf(bank: any, subject: string, unit: string): TutorItem[] {
  if (!bank) return [];
  if (Array.isArray(bank.items)) return bank.items;
  const MODES: Record<string, TutorAnswerMode> = { single: 'single', multi: 'multi', fill: 'cells', short: 'short', constructed: 'self' };
  return bank.groups.flatMap((g: any) =>
    g.items.map((i: any) => ({
      ref: g.origin ? `bank:${g.origin}#${i.no}` : `unit:${subject}.${unit}.${g.key}#${i.no}`, unit: { subject, unit }, mode: MODES[i.type], tier: g.tier, skills: i.skills,
      group: g.items.length > 1 ? g.key : null, passage: g.stem, stem: i.stem, options: i.options ?? [], figures: [], tables: [],
      answer: i.type === 'single' ? i.answer[0] : i.type === 'fill' ? i.fill.cells : i.type === 'short' ? i.accepted : (i.answer ?? []),
    })),
  );
}

beforeAll(() => {
  const unpublished = readUnpublish(path.join(DATA, 'unpublish.jsonl'), { repoRoot: REPO });
  const bank = buildBankData(path.join(DATA, 'bank', 'v1'), { unpublished, repoRoot: REPO });
  const { files } = buildUnitsData({ subjectsDir: path.join(DATA, 'subjects'), examsDir: path.join(DATA, 'exams'), foundationDir: path.join(DATA, 'foundation'), practice: bank.groups });
  units = [...files].flatMap(([f, review]) => {
    const m = /^units\/([a-z]{2})\/([a-z0-9_]+)\/review\.json$/.exec(f);
    return m ? [{ key: `${m[1]}/${m[2]}`, review: review as TutorUnitReview, items: itemsOf(files.get(`units/${m[1]}/${m[2]}/bank.json`), m[1] as TutorSubject, m[2]!) }] : [];
  });
}, 300_000);

/** 每次到期都做、全部做對，一直到不再排為止；回傳做了幾次與最後的樣子。 */
function walk(u: Unit, seenAt: Map<TutorRef, number>, start: string, exam: boolean): { times: number; check: TutorUnitCheck; stages: number[] } {
  const prefs = { exam: 'gsat' as const, exam_year: exam ? (116 as const) : null, exam_date: null };
  let check = scheduleUnit(null, start, daysToExam(examOf(prefs, start), start));
  let done = start;
  const stages: number[] = [];
  for (let times = 0; times < 12; times += 1) {
    const wait = Array.from({ length: 60 }, (_, n) => addDays(done, n + 1)).find((d) => {
      const due = effectiveDue({ at: at(done), stage: check.self_stage ?? check.stage, due: check.due }, d, examOf(prefs, d));
      return due !== null && due <= d;
    });
    if (wait === undefined) return { times, check, stages };
    if (exam) expect(wait < '2027-01-22' || wait > '2027-01-24', `${u.key} 排在考試那天 ${wait}`).toBe(true);
    const left = daysToExam(examOf(prefs, wait), wait);
    if (isSelfUnit(u.items)) {
      const total = u.review.self_check.length;
      const shown = recallForCheck(check, total);
      expect(shown, u.key).toHaveLength(3);
      check = afterSelfCheck(check, shown, shown.map(() => true), total, wait, left);
    } else {
      const shown = itemsForUnitCheck(check, u.items, seenAt, wait);
      expect(shown.length, u.key).toBe(Math.min(2, u.items.filter((i) => i.mode !== 'self').length));
      expect(new Set(shown.map((i) => i.ref)).size).toBe(shown.length);
      const before = check.stage;
      const fresh = freshCount(shown, seenAt, wait);
      check = afterUnitCheck(check, shown, shown.map(() => 'pass'), fresh, wait, left);
      if (fresh < 2) expect(check.stage, u.key).toBe(before);
      for (const i of shown) seenAt.set(i.ref, at(wait));
    }
    if (check.due !== null) expect(check.due > wait, `${u.key} ${wait} 做完日期沒有往後`).toBe(true);
    done = wait;
    stages.push(check.stage);
  }
  return { times: 12, check, stages };
}

describe('162 個單元逐一跑', () => {
  it('每一個都排得進去、做得完、做完日期往後；沒有題庫的四個走回想，狀態一直是學習中', () => {
    expect(units).toHaveLength(162);
    const self = units.filter((u) => isSelfUnit(u.items)).map((u) => u.key).sort();
    expect(self).toEqual(['en/composition', 'en/translation', 'zw/analytic', 'zw/expressive']);
    for (const u of units) {
      const r = walk(u, new Map(), T, false);
      expect(r.times, u.key).toBeGreaterThanOrEqual(4);
      if (self.includes(u.key)) {
        expect([r.check.self_stage, r.check.stage, tutorUnitStatus(null, r.check)], u.key).toEqual([4, 0, 'learning']);
      } else if (u.items.filter((i) => i.mode !== 'self').length >= 2) expect(r.stages[0], u.key).toBe(1);
    }
  });
  it('昨天全部做過：照樣做得完、日期往後，隔天那次不升格', () => {
    for (const u of units.filter((x) => !isSelfUnit(x.items))) {
      const r = walk(u, new Map(u.items.map((i) => [i.ref, at(T)])), T, false);
      expect(r.times, u.key).toBeGreaterThanOrEqual(4);
      expect(r.stages[0], u.key).toBe(0);
    }
  });
  it('準備 116 學測：沒有一次排在考試那三天', () => {
    for (const u of units) expect(walk(u, new Map(), T, true).times, u.key).toBeGreaterThanOrEqual(3);
  });
});

describe('真的題庫用共用批改', () => {
  it('標準答案都對；減號打成「−」、短答前後有空白、英文字首大寫也對', () => {
    const bad: string[] = [];
    let short = 0;
    let minus = 0;
    for (const { items } of units) {
      for (const i of items) {
        if (i.mode === 'self') continue;
        if (i.mode !== 'short') {
          if (gradeTutorItem(i, i.answer) !== 'correct') bad.push(i.ref);
          if (i.mode === 'cells' && (i.answer as string[]).some((c) => c === '-' || c === '−')) {
            minus += 1;
            for (const [from, to] of [['-', '−'], ['−', '-']] as const) if (gradeTutorItem(i, (i.answer as string[]).map((c) => (c === from ? to : c))) !== 'correct') bad.push(`${i.ref} ${to}`);
          }
          continue;
        }
        for (const a of i.answer as string[]) {
          short += 1;
          const typed = [a, ` ${a} `, ...(i.unit.subject === 'en' ? [a[0]!.toUpperCase() + a.slice(1)] : [])];
          for (const x of typed) if (gradeTutorItem(i, x) !== 'correct') bad.push(`${i.ref} ${x}`);
        }
      }
    }
    expect(bad).toEqual([]);
    expect(short).toBeGreaterThan(100);
    expect(minus).toBeGreaterThan(30);
  });
});
