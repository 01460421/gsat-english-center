/** 設定頁的刪除（docs/design/one-study.md §2.8）：寫「這台裝置的學習紀錄」，就要連基礎能力一起刪乾淨。考卷最上面的「回到單元」也在這裡。 */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SkillId } from '@gsat/shared/foundation';
import { emptyRow } from '@gsat/shared/foundation/engine';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { clearDataCache } from '../../data/client';
import { FOUNDATION_PREFIX, foundationState, resetFoundationStore, savePrefs, saveRows } from '../foundation/store';
import { reloadTutorStore } from '../tutor/store';
import { CATALOG, indexOf } from '../tutor/testFixtures';
import { BackToUnit, fromUnit } from './BackToUnit';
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
