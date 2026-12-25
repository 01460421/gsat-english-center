/** 首頁的「單元複習」（docs/design/one-study.md §4.4）：一直都在；考前 14 天多考前重點；還沒有紀錄時的說法。 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_PREFS, reloadTutorStore, writeRecord } from '../tutor/store';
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
  at('2026-12-24');
});
afterEach(() => vi.useRealTimers());

it('一直都是單元複習：第一次來、有紀錄、到期都不換掉', () => {
  expect(rows()).toMatchObject({ list: ['/review'], text: expect.stringContaining('單元複習') });
  writeRecord('unit', 'ma/exp_log', { stage: 0, due: '2026-12-24', seen: [] });
  expect(rows()).toMatchObject({ list: ['/review'], text: expect.stringContaining('單元複習') });
});
it('考前 14 天多一列考前重點', () => {
  writeRecord('prefs', 'me', { ...DEFAULT_PREFS, exam: 'gsat', exam_year: 116 });
  at('2027-01-10');
  expect(rows().list).toEqual(['/review/last', '/review']);
});
