/** 首頁的「單元複習」（docs/design/one-study.md §4.4）：一直都在；考前 14 天多考前重點；還沒有紀錄時的說法。 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_PREFS, reloadTutorStore, writeRecord } from '../tutor/store';
import type { SkillId } from '@gsat/shared/foundation';
import { emptyRow } from '@gsat/shared/foundation/engine';
import { resetFoundationStore, savePrefs, saveRows } from '../foundation/store';
import StudyEntry from './StudyEntry';

const at = (iso: string) => vi.setSystemTime(new Date(`${iso}T04:00:00Z`));
const rows = () => {
  const { unmount } = render(<MemoryRouter><StudyEntry /></MemoryRouter>);
  const list = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
  const text = document.body.textContent;
  unmount();
  return { list, text };
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  localStorage.clear();
  reloadTutorStore();
  resetFoundationStore();
  at('2026-12-24');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it('一直都是單元複習：第一次來、有紀錄、到期都不換掉', () => {
  expect(rows()).toMatchObject({ list: ['/review', '/foundation'], text: expect.stringContaining('單元複習') });
  writeRecord('unit', 'ma/exp_log', { stage: 0, due: '2026-12-24', seen: [] });
  expect(rows()).toMatchObject({ list: ['/review', '/foundation'], text: expect.stringContaining('單元複習') });
});
it('考前 14 天多一列考前重點', () => {
  writeRecord('prefs', 'me', { ...DEFAULT_PREFS, exam: 'gsat', exam_year: 116 });
  at('2027-01-10');
  expect(rows().list).toEqual(['/review/last', '/review', '/foundation']);
  writeRecord('unit', 'ma/exp_log', { stage: 0, due: '2027-01-10', seen: [] });
  expect(rows().list).toEqual(['/review/last', '/review', '/foundation']);
});
it('還沒用過基礎能力的人都有「從基礎補起」：做過單元、有錯題和筆記的也一樣；沒有發布的短課時不放', () => {
  const expected = { list: ['/review', '/foundation'], text: expect.stringMatching(/從基礎補起.*先找適合開始的地方/) };
  expect(rows()).toMatchObject(expected);
  writeRecord('unit', 'ma/exp_log', { stage: 0, due: '2026-12-24', seen: [] });
  writeRecord('item', 'ma/exp_log#1', { unit: { subject: 'ma', unit: 'exp_log' }, skill: 'logs', stage: 0, due: '2026-12-24', seen: [], mistake: null });
  writeRecord('note', 'ma/exp_log', { read: true, visited: 1, done: [], self: null, saved: [], quick: [] } as never);
  expect(rows()).toMatchObject(expected);
  vi.stubEnv('VITE_FOUNDATION_READY', '0');
  expect(rows().list).toEqual(['/review']);
});
it('練過基礎能力但沒選科目：不說「你選的科目」', () => {
  const row = emptyRow('f.math.linear-eq' as SkillId);
  saveRows([{ ...row, updated_at: Date.now(), core: { ...row.core, phase: 'solid', at: Date.now() } }]);
  expect(rows()).toMatchObject({ list: ['/review', '/foundation'], text: expect.stringMatching(/接著補基礎.*選一科，找適合開始的地方/) });
});
it('用過基礎能力：看得到「接著補基礎」；學到一半的那一課直接打開；沒有發布的短課時不出現', () => {
  savePrefs({ subjects: ['math'] });
  expect(rows()).toMatchObject({ list: ['/review', '/foundation'], text: expect.stringMatching(/接著補基礎.*各有下一課/) });
  const row = (id: string, phase: 'learning' | 'solid', at: number) => ({ ...emptyRow(id as SkillId), updated_at: at, core: { ...emptyRow(id as SkillId).core, phase, at } });
  const now = Date.now();
  saveRows([row('f.en.subject-verb', 'learning', now - 9), row('f.math.linear-eq', 'solid', now), row('f.his.timeline', 'learning', now - 99)]);
  expect(rows()).toMatchObject({ list: ['/review', '/foundation/en/subject-verb'], text: expect.stringMatching(/接著補基礎.*英文，上次的短課學到一半/) });
  vi.stubEnv('VITE_FOUNDATION_READY', '0');
  expect(rows().list).toEqual(['/review']);
});
