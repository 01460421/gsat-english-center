/** 把基礎能力的進度存到帳號（docs/design/foundation.md §13.3）：開始、合併、排隊、刪除、登出、換人。伺服器用同一支合併程式假裝。 */
import type { FeaturesResponse } from '@gsat/shared';
import { mergeProgress, type ProgressRow, type SkillId } from '@gsat/shared/foundation';
import { addEvidence, emptyRow, mergePrefs, type FoundationPrefs, type FoundationPutBody } from '@gsat/shared/foundation/engine';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../../lib/api';
import { apiError, FEATURES_AUTH_ONLY, json, mockApi, signedInMe } from '../account/testing';
import { SyncSection } from './components/SyncSection';
import { eraseFoundation, saveBeforeLogout } from './leave';
import { clockNow, foundationState, resetFoundationStore, savePrefs, saveRows } from './store';
import { deleteAccountProgress, flush, resetFoundationSync, startSync, syncingFor, useFoundationSync } from './sync';

const EQ = 'f.math.linear-eq' as SkillId;
const PASSIVE = 'f.en.passive' as SkillId;
const MOTION = 'f.phy.motion' as SkillId;
const ON: FeaturesResponse = { ...FEATURES_AUTH_ONLY, foundationSync: true };
let n = 0;
const did = (id: SkillId, base: ProgressRow = emptyRow(id)): ProgressRow => {
  const c = clockNow();
  return addEvidence(base, { eid: `evidence-${++n}`, at: Date.now() + n, day: c.today, ref: null, family: 'both-sides', level: 1, correct: true, hints: 0, first: true, source: 'practice' } as never, c);
};

/** 假的帳號：和 apps/api 的規則相同（epoch、合併）。 */
function account(o: { features?: FeaturesResponse; me?: object | null } = {}) {
  const db = { epoch: 1, rows: new Map<SkillId, ProgressRow>(), prefs: null as FoundationPrefs | null, down: false };
  const snap = (rows = [...db.rows.values()]) => json({ epoch: db.epoch, prefs: db.prefs, rows });
  const api = mockApi({
    'GET /api/features': o.features ?? ON,
    'GET /api/me': o.me === null ? { user: null } : (o.me ?? signedInMe()),
    'GET /api/foundation': () => (db.down ? json({}, 500) : snap()),
    'PUT /api/foundation': ({ body }) => {
      if (db.down) return json({}, 500);
      const b = body as FoundationPutBody;
      if (b.epoch !== db.epoch) return json({ error: { code: 'conflict', message: 'x', reason: 'epoch' } }, 409);
      if (b.prefs) db.prefs = db.prefs ? mergePrefs(db.prefs, b.prefs) : b.prefs;
      for (const r of b.rows) db.rows.set(r.id, db.rows.has(r.id) ? mergeProgress(db.rows.get(r.id)!, r) : r);
      return snap(b.rows.map((r) => db.rows.get(r.id)!));
    },
    'DELETE /api/foundation': () => {
      db.epoch += 1;
      db.rows.clear();
      db.prefs = null;
      return snap();
    },
  });
  return { db, api, puts: () => api.callsTo('PUT', '/api/foundation').map((c) => c.body as FoundationPutBody) };
}
function Page() {
  useFoundationSync();
  return <SyncSection />;
}
async function show() {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(
      <MemoryRouter>
        <SessionProvider>
          <Page />
        </SessionProvider>
      </MemoryRouter>,
    );
    await new Promise((r) => setTimeout(r, 50));
  });
  return view;
}
const ids = () => [...foundationState().rows.keys()].sort();

beforeEach(() => {
  localStorage.clear();
  resetFoundationStore();
  resetFoundationSync();
});
afterEach(() => vi.unstubAllGlobals());
vi.setConfig({ testTimeout: 30_000 });
const W = { timeout: 8000 };

describe('入口', () => {
  it.each([
    ['沒開放', { features: FEATURES_AUTH_ONLY }],
    ['沒登入', { me: null }],
    ['後端沒開', { features: { ...ON, auth: false }, me: null }],
  ])('%s：不顯示，也不問伺服器', async (_, o) => {
    const { api } = account(o);
    await show();
    expect(screen.queryByRole('button')).toBeNull();
    expect(api.callsTo('GET', '/api/foundation')).toEqual([]);
  });

  it('按下去先寫清楚會存什麼，按開始才送', async () => {
    const user = userEvent.setup();
    const { puts, db } = account();
    saveRows([did(EQ)]);
    savePrefs({ subjects: ['math'], minutes: 15 });
    await show();
    await user.click(await screen.findByRole('button', { name: '把進度存到帳號' }, W));
    const dialog = await screen.findByRole('dialog', { name: '把進度存到帳號' }, W);
    for (const t of ['題目代號與對錯', '不會傳給 AI', '400 天']) expect(dialog).toHaveTextContent(t);
    expect(puts()).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: '開始存到帳號' }));
    expect(await screen.findByText('已經存到帳號。', {}, W)).toHaveAttribute('role', 'status');
    expect([...db.rows.keys()]).toEqual([EQ]);
    expect(db.prefs?.minutes).toBe(15);
  });

  it('帳號裡已經有進度：問這台的是不是也是你的', async () => {
    const user = userEvent.setup();
    const { db } = account();
    db.rows.set(PASSIVE, did(PASSIVE));
    saveRows([did(EQ)]);
    await show();
    await user.click(await screen.findByRole('button', { name: '把進度存到帳號' }, W));
    await user.click(await screen.findByRole('button', { name: '只用帳號裡的' }, W));
    await screen.findByText('已經存到帳號。', {}, W);
    expect(ids()).toEqual([PASSIVE]);
    expect([...db.rows.keys()]).toEqual([PASSIVE]);
  });

  it('關掉之後：已經開始的人仍然可以停止、刪除', async () => {
    const user = userEvent.setup();
    const first = account();
    saveRows([did(EQ)]);
    await startSync('u-self', { epoch: 1, prefs: null, rows: [] }, true);
    expect(first.db.rows.size).toBe(1);
    const { api } = account({ features: FEATURES_AUTH_ONLY });
    await show();
    expect(await screen.findByText(/現在暫停存到帳號/, {}, W)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '刪除帳號裡的進度' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '刪除' }));
    await waitFor(() => expect(syncingFor('u-self')).toBe(false));
    expect(api.callsTo('DELETE', '/api/foundation')).toHaveLength(1);
    expect(ids()).toEqual([EQ]);
  });
});

describe('同步', () => {
  const begin = async (merge = true) => startSync('u-self', { epoch: 1, prefs: null, rows: [] }, merge);

  it('兩台裝置各做各的，合併後兩邊都在；沒有新的就不再送', async () => {
    const { db, puts } = account();
    saveRows([did(EQ)]);
    db.rows.set(EQ, did(EQ));
    db.rows.set(PASSIVE, did(PASSIVE));
    await startSync('u-self', { epoch: 1, prefs: null, rows: [...db.rows.values()] }, true);
    expect(ids()).toEqual([PASSIVE, EQ]);
    expect(foundationState().rows.get(EQ)!.ev).toHaveLength(2);
    expect(db.rows.get(EQ)!.ev).toHaveLength(2);
    const sent = puts().length;
    await flush('u-self');
    expect(puts()).toHaveLength(sent);
  });

  it('做完題會自己送；斷線時留著，恢復連線再送', async () => {
    const { db } = account();
    saveRows([did(EQ)]);
    await begin();
    await show();
    db.down = true;
    act(() => saveRows([did(MOTION)]));
    expect(await screen.findByText(/還沒存到帳號，進度先留在這台裝置/, {}, W)).toBeInTheDocument();
    expect(ids()).toEqual([EQ, MOTION]);
    db.down = false;
    act(() => void window.dispatchEvent(new Event('online')));
    expect(await screen.findByText('已經存到帳號。', {}, W)).toBeInTheDocument();
    expect(db.rows.has(MOTION)).toBe(true);
  });

  it('一次最多 25 列，分批送完', async () => {
    const { db, puts } = account();
    saveRows(Array.from({ length: 60 }, (_, i) => did(`f.math.x-${i}` as SkillId)));
    await begin();
    expect(puts().map((p) => p.rows.length)).toEqual([25, 25, 10]);
    expect(db.rows.size).toBe(60);
  });

  it('在別的裝置刪除了：這台也清掉並說明，不會又傳回去', async () => {
    const { db } = account();
    saveRows([did(EQ)]);
    await begin();
    db.epoch = 2;
    db.rows.clear();
    resetFoundationSync();
    await show();
    expect(await screen.findByText('這台裝置的進度已經清除', {}, W)).toBeInTheDocument();
    expect([ids(), db.rows.size, syncingFor('u-self')]).toEqual([[], 0, false]);
  });

  it('同一個分頁裡、刪除發生在抓完之後：上傳被拒絕也一樣處理', async () => {
    const { db } = account();
    await begin();
    db.epoch = 2;
    saveRows([did(EQ)]);
    await flush('u-self');
    expect([ids(), db.rows.size]).toEqual([[], 0]);
  });

  it('自己刪除：帳號清空、這台留著、停止同步', async () => {
    const { db } = account();
    saveRows([did(EQ)]);
    await begin();
    await deleteAccountProgress();
    expect([db.rows.size, ids(), syncingFor('u-self')]).toEqual([0, [EQ], false]);
  });

  it('換了帳號：不替前一個人送，也不讀他的', async () => {
    account();
    saveRows([did(EQ)]);
    await begin();
    resetFoundationSync();
    const other = account({ me: signedInMe({ user: { id: 'u-other' } }) });
    await show();
    expect(await screen.findByRole('button', { name: '把進度存到帳號' }, W)).toBeInTheDocument();
    expect(other.api.callsTo('GET', '/api/foundation')).toEqual([]);
    expect(other.puts()).toEqual([]);
  });
});

describe('登出', () => {
  it('送完最後的才說可以清；清掉全部的鍵', async () => {
    const { db } = account();
    saveRows([did(EQ)]);
    await startSync('u-self', { epoch: 1, prefs: null, rows: [] }, true);
    saveRows([did(PASSIVE)]);
    // 這台替別人同步：不送也不清。
    expect(await saveBeforeLogout('u-other')).toBe(false);
    expect(await saveBeforeLogout('u-self')).toBe(true);
    expect(db.rows.size).toBe(2);
    localStorage.setItem('gsat-tutor:v1', '[]');
    eraseFoundation();
    expect(Object.keys(localStorage)).toEqual(['gsat-tutor:v1']);
  });
  it('沒有存到帳號，或送不出去：不清，進度只有這台有', async () => {
    const { db } = account();
    saveRows([did(EQ)]);
    expect(await saveBeforeLogout('u-self')).toBe(false);
    await startSync('u-self', { epoch: 1, prefs: null, rows: [] }, true);
    db.down = true;
    saveRows([did(PASSIVE)]);
    expect(await saveBeforeLogout('u-self')).toBe(false);
  });
});

it('伺服器的錯誤寫在按鈕下面，不會開始', async () => {
  const user = userEvent.setup();
  mockApi({ 'GET /api/features': ON, 'GET /api/me': signedInMe(), 'GET /api/foundation': () => apiError('internal', 500) });
  await show();
  await user.click(await screen.findByRole('button', { name: '把進度存到帳號' }, W));
  expect(await screen.findByText('伺服器暫時發生問題，請稍後再試', {}, W)).toBeInTheDocument();
  expect(syncingFor('u-self')).toBe(false);
});
