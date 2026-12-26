/** 設定頁的刪除（docs/design/one-study.md §2.8）：寫「這台裝置的學習紀錄」，就要連基礎能力一起刪乾淨。考卷最上面的「回到單元」也在這裡。 */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SkillId } from '@gsat/shared/foundation';
import { emptyRow } from '@gsat/shared/foundation/engine';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { hasAttemptHistory, recordAttempt } from '../exams/redo/history';
import { FOUNDATION_PREFIX, foundationState, resetFoundationStore, savePrefs, saveRows } from '../foundation/store';
import { reloadTutorStore } from '../tutor/store';
import { CATALOG, indexOf } from '../tutor/testFixtures';
import { BackToUnit, fromUnit } from './BackToUnit';
import { eraseAfterDelete } from './leave';
import { LeaveOptions } from './LeaveOptions';
import { STUDY_PREVIEW_KEY } from './open';
import { StudySettings } from './StudySettings';

beforeEach(() => {
  localStorage.clear();
  reloadTutorStore();
  resetFoundationStore();
  clearDataCache();
});
it('只做過基礎能力的人也刪得掉；刪完真的沒有了', async () => {
  localStorage.setItem(STUDY_PREVIEW_KEY, '1');
  savePrefs({ subjects: ['his'] });
  saveRows([{ ...emptyRow('f.his.timeline' as SkillId), updated_at: Date.now() }]);
  render(<MemoryRouter><StudySettings /></MemoryRouter>);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: '刪除這台裝置的學習紀錄' }));
  expect(screen.getByText(/會刪除這台裝置上.*基礎能力的進度/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '確定刪除' }));
  expect(screen.getByText('已經刪除這台裝置的學習紀錄。')).toBeInTheDocument();
  expect(foundationState().rows.size).toBe(0);
  expect(Object.keys(localStorage).filter((k) => k.startsWith(FOUNDATION_PREFIX))).toEqual([]);
});
it('從單元的歷屆題點進考卷：網址帶著單元，最上面回得去；亂寫的不顯示', async () => {
  expect(fromUnit('/math/gsat-matha-115#mq-6', 'ma/trig')).toBe('/math/gsat-matha-115?u=ma/trig#mq-6');
  expect(fromUnit('/writing/essay/gsat-115', 'en/essay')).toBe('/writing/essay/gsat-115');
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(indexOf(CATALOG)), { headers: { 'content-type': 'application/json' } })));
  const { unmount } = await act(async () => render(<MemoryRouter initialEntries={['/math/gsat-matha-115?u=ma/exp_log#mq-6']}><BackToUnit /></MemoryRouter>));
  expect(await screen.findByRole('link', { name: '回到〈指數與對數〉' })).toHaveAttribute('href', '/review/ma/exp_log');
  unmount();
  for (const bad of ['', '?u=//evil', '?u=ma/../x']) {
    const view = render(<MemoryRouter initialEntries={[`/math/x${bad}`]}><BackToUnit /></MemoryRouter>);
    expect(screen.queryByRole('link')).toBeNull();
    view.unmount();
  }
});
it('只有歷屆試題較早的成績也刪得掉；刪除帳號也會刪', async () => {
  const put = () => recordAttempt('gsat-chinese-115', { start: '2026-12-20T01:00:00.000Z', at: '2026-12-20T02:00:00.000Z', earned: 62, max: 78, sec: 60, mode: 'exam', wrong: [] });
  put();
  render(<MemoryRouter><StudySettings /></MemoryRouter>);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: '刪除這台裝置的學習紀錄' }));
  expect(screen.getByText(/歷屆試題較早的成績/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '確定刪除' }));
  expect(hasAttemptHistory()).toBe(false);
  put();
  eraseAfterDelete();
  expect(hasAttemptHistory()).toBe(false);
});
it('各科模擬卷的作答與成績：設定頁刪得掉，刪除帳號也會刪；登出時選得到清掉；英文模擬考不受影響', async () => {
  const keys = ['history', 'opened', 'active:sm-ph-1', 'attempt:sm-ph-1-x', 'meta:sm-ph-1-x', 'claim:sm-ph-1-x'].map((k) => `gsat-subject-mock:v1:${k}`);
  const put = () => keys.forEach((k) => localStorage.setItem(k, '[]'));
  const left = () => Object.keys(localStorage).filter((k) => k.startsWith('gsat-subject-mock:'));
  localStorage.setItem('gsat-mock:v1:history', '[]');
  put();
  const leave = render(<LeaveOptions wipe onWipe={() => undefined} />);
  expect(screen.getByRole('checkbox', { name: /也清掉這台的學習紀錄/ })).toBeInTheDocument();
  expect(screen.getByText(/各科模擬卷的作答與成績會刪掉/)).toBeInTheDocument();
  leave.unmount();
  render(<MemoryRouter><StudySettings /></MemoryRouter>);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: '刪除這台裝置的學習紀錄' }));
  expect(screen.getByText(/各科模擬卷的作答與成績/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '確定刪除' }));
  expect(left()).toEqual([]);
  put();
  eraseAfterDelete();
  expect(left()).toEqual([]);
  expect(localStorage.getItem('gsat-mock:v1:history')).toBe('[]');
});
