/** 基礎能力的進度同步（docs/design/foundation.md §13.3）：遷移 0007、讀寫隔離、合併、刪除與 epoch、到期、匯出、開關。 */
import { readFileSync } from 'node:fs';
import type { Evidence, ProgressRow, SkillId } from '@gsat/shared/foundation';
import { FOUNDATION_SYNC_LIMITS, type FoundationPrefs, type FoundationSnapshot } from '@gsat/shared/foundation/engine';
import { describe, expect, it, vi } from 'vitest';
import { CASCADE_TABLES, deleteAccount } from '../src/account/delete';
import { buildExport } from '../src/account/export';
import { purgeFoundation, runHousekeeping } from '../src/ai/housekeeping';
import type { SessionUser } from '../src/auth/session';
import { loadConfig } from '../src/config';
import { FOUNDATION_PURGE_BATCH, FOUNDATION_RETENTION_DAYS, putFoundation } from '../src/foundation/repo';
import { call, makeEnv, seedUser, type TestEnv } from './helpers/ai';
import { createTestD1 } from './helpers/d1';

const T = Date.now() - 86_400_000;
const EQ = 'f.math.linear-eq' as SkillId;
const PASSIVE = 'f.en.passive' as SkillId;
const ev = (n: number, over: Partial<Evidence> = {}): Evidence => ({ eid: `evidence-${n}`, at: T + n, day: '2026-12-23', ref: null, family: 'both-sides', level: 2, correct: true, hints: 0, first: true, source: 'practice', ...over });
const row = (id: SkillId, evidence: Evidence[] = [ev(1)], stage = 1): ProgressRow => ({
  id,
  core: { cycle: 0, phase: 'today', check: null, stage, due: '2026-12-25', solid_day: null, at: T + stage },
  ev: [...evidence].sort((a, b) => b.at - a.at),
  seen_fixed: {},
  updated_at: T + stage,
});
const prefs = (updated_at: number, minutes: FoundationPrefs['minutes'] = 10): FoundationPrefs => ({ subjects: ['math'], minutes, asked_exam: false, picked: [], updated_at });

function setup(sync = 'on', over: Partial<TestEnv> = {}) {
  const env = makeEnv({ FOUNDATION_SYNC: sync, ...over });
  // 沒有核准 AI 的學生也能用。
  return { env, user: seedUser(env.DB, { aiStatus: 'none' }) };
}
const URL_ = '/api/foundation';
const put = (env: TestEnv, user: SessionUser | null, rows: unknown, more: object = {}) => call(env, user, 'PUT', URL_, { epoch: 1, rows, ...more });
async function get(env: TestEnv, user: SessionUser): Promise<FoundationSnapshot> {
  const res = await call(env, user, 'GET', URL_);
  expect(res.status).toBe(200);
  return res.body as FoundationSnapshot;
}
const stored = (env: TestEnv) => env.DB.sqlite.prepare('SELECT * FROM foundation_skills ORDER BY user_id, skill_id').all() as Array<Record<string, any>>;

describe('遷移 0007', () => {
  const SQL = readFileSync(new URL('../migrations/0007_foundation.sql', import.meta.url), 'utf8');
  it('可以重跑、資料還在；不靠 0006；刪帳號只刪自己的', () => {
    const { env, user } = setup();
    const db = env.DB.sqlite;
    const insert = db.prepare(`INSERT INTO foundation_skills (user_id, skill_id, row_json, expires_at) VALUES (?, ?, '{}', 9)`);
    const other = seedUser(env.DB);
    insert.run(user.id, EQ);
    insert.run(other.id, EQ);
    db.exec(SQL);
    expect(stored(env)).toHaveLength(2);
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    expect(stored(env).map((r) => r['user_id'])).toEqual([other.id]);
    expect(CASCADE_TABLES).toEqual(expect.arrayContaining(['foundation_skills', 'foundation_sync']));
    expect(() => createTestD1({ migrations: ['0001_init.sql', '0007_foundation.sql'] })).not.toThrow();
  });
  it('不是 JSON、太長的內容、太長的代號寫不進去', () => {
    const { env, user } = setup();
    const insert = env.DB.sqlite.prepare('INSERT INTO foundation_skills (user_id, skill_id, row_json, expires_at) VALUES (?, ?, ?, 9)');
    expect(() => insert.run(user.id, EQ, 'x')).toThrow();
    expect(() => insert.run(user.id, EQ, JSON.stringify('x'.repeat(8192)))).toThrow();
    expect(() => insert.run(user.id, 'f.math.'.padEnd(33, 'x'), '{}')).toThrow();
  });
});

describe('讀寫', () => {
  it('存進去再讀出來一樣；認不得的欄位不進資料庫', async () => {
    const { env, user } = setup();
    expect(await get(env, user)).toEqual({ epoch: 1, prefs: null, rows: [] });
    const secret = '我叫王小明';
    const res = await put(env, user, [{ ...row(EQ), note: secret, ev: [{ ...ev(1), typed: secret }] }, row(PASSIVE)], { prefs: { ...prefs(T), note: secret } });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ epoch: 1, prefs: prefs(T), rows: [row(EQ), row(PASSIVE)] });
    expect(await get(env, user)).toEqual({ epoch: 1, prefs: prefs(T), rows: [row(PASSIVE), row(EQ)] });
    expect(JSON.stringify([stored(env), env.DB.sqlite.prepare('SELECT * FROM foundation_sync').all()])).not.toContain(secret);
  });

  it('沒登入 401；別人的讀不到、寫不到、刪不到', async () => {
    const { env, user } = setup();
    const other = seedUser(env.DB, { aiStatus: 'none' });
    for (const m of ['GET', 'PUT', 'DELETE']) expect((await call(env, null, m, URL_, m === 'PUT' ? { epoch: 1, rows: [] } : undefined)).status, m).toBe(401);
    await put(env, user, [row(EQ, [ev(1)], 2)]);
    expect((await get(env, other)).rows).toEqual([]);
    expect((await put(env, other, [row(EQ, [ev(9)], 0)])).status).toBe(200);
    await call(env, other, 'DELETE', URL_);
    expect((await get(env, user)).rows).toEqual([row(EQ, [ev(1)], 2)]);
  });

  it('不需要 AI 的設定或核准', async () => {
    const { env, user } = setup('on', { ANTHROPIC_API_KEY: undefined, AI_QUEUE: undefined } as unknown as Partial<TestEnv>);
    expect((await put(env, user, [row(EQ)])).status).toBe(200);
  });

  it('一列不對、重複、太多、太大：整包不收，一筆都不存', async () => {
    const { env, user } = setup();
    const many = Array.from({ length: FOUNDATION_SYNC_LIMITS.rows + 1 }, (_, n) => row(`f.math.skill-${n}` as SkillId));
    for (const bad of [[row(EQ), { ...row(PASSIVE), id: 'nope' }], [row(EQ), row(EQ)], many, 'x', [null]]) expect((await put(env, user, bad)).status).toBe(400);
    expect((await call(env, user, 'PUT', URL_, { rows: [row(EQ)] })).status).toBe(400);
    expect((await put(env, user, [row(EQ)], { pad: 'x'.repeat(FOUNDATION_SYNC_LIMITS.bodyBytes) })).status).toBe(413);
    expect(stored(env)).toEqual([]);
  });

  it('格式允許的最大一列存得下；一個帳號的能力數有上限', async () => {
    const { env, user } = setup();
    const id = `f.math.${'a'.repeat(24)}` as SkillId;
    const full = Array.from({ length: 16 }, (_, n) => ev(n, { eid: 'e'.repeat(37) + String(n).padStart(3, '0'), family: 'f'.repeat(24), correct: false }));
    const big: ProgressRow = { ...row(id, full), seen_fixed: Object.fromEntries(Array.from({ length: 80 }, (_, n) => [String(n + 100), '2026-12-23'])) };
    const res = await put(env, user, [big]);
    expect(res.status).toBe(200);
    expect((await get(env, user)).rows[0]).toEqual(big);
    const insert = env.DB.sqlite.prepare(`INSERT INTO foundation_skills (user_id, skill_id, row_json, expires_at) VALUES (?, ?, '{}', 9)`);
    for (let n = 1; n < FOUNDATION_SYNC_LIMITS.maxRows; n++) insert.run(user.id, `f.math.x-${n}`);
    expect((await put(env, user, [row(EQ)])).body).toMatchObject({ error: { reason: 'full' } });
    // 已經有的照樣更新得到。
    expect((await put(env, user, [{ ...big, updated_at: T + 50 }])).status).toBe(200);
  });
});

describe('合併', () => {
  it('兩台裝置的作答都留著、狀態取走得比較遠的；換順序、重送結果相同，重送不延長保存', async () => {
    const batches = [[row(EQ, [ev(1), ev(2)], 1)], [row(EQ, [ev(3)], 2)], [row(PASSIVE)]];
    const run = async (order: number[]) => {
      const { env, user } = setup();
      for (const i of order) expect((await put(env, user, batches[i]!)).status).toBe(200);
      return { env, user, rows: (await get(env, user)).rows };
    };
    const a = await run([0, 1, 2]);
    expect(a.rows.find((r) => r.id === EQ)).toMatchObject({ core: { stage: 2 }, ev: [{ eid: 'evidence-3' }, { eid: 'evidence-2' }, { eid: 'evidence-1' }] });
    for (const order of [[2, 1, 0], [1, 0, 1, 0, 2, 2]]) expect((await run(order)).rows).toEqual(a.rows);
    a.env.DB.sqlite.exec('UPDATE foundation_skills SET expires_at = expires_at - 100');
    const before = stored(a.env);
    await put(a.env, a.user, batches[0]!);
    expect(stored(a.env)).toEqual(before);
  });

  it('同時送：讀完之後別人先寫了，會重讀再合併，兩邊的作答都在', async () => {
    const { env, user } = setup();
    await put(env, user, [row(EQ, [ev(1)])]);
    const now = Math.floor(Date.now() / 1000);
    const real = env.DB.batch.bind(env.DB);
    let calls = 0;
    const spy = vi.spyOn(env.DB, 'batch').mockImplementation(async (list: any) => {
      const out = await real(list);
      // 第一次讀完，另一台裝置插隊寫入。
      if (++calls === 1) env.DB.sqlite.prepare('UPDATE foundation_skills SET row_json = ?, rev = rev + 1 WHERE user_id = ?').run(JSON.stringify(row(EQ, [ev(1), ev(2)], 3)), user.id);
      return out as any;
    });
    const out = await putFoundation(env.DB, user.id, now, { epoch: 1, prefs: null, rows: [row(EQ, [ev(5)])] });
    spy.mockRestore();
    expect(out.kind).toBe('ok');
    expect((await get(env, user)).rows[0]).toMatchObject({ core: { stage: 3 }, ev: [{ eid: 'evidence-5' }, { eid: 'evidence-2' }, { eid: 'evidence-1' }] });
  });

  it('一直搶輸就回 409 busy，不會蓋掉別人的', async () => {
    const { env, user } = setup();
    await put(env, user, [row(EQ)]);
    const real = env.DB.batch.bind(env.DB);
    const spy = vi.spyOn(env.DB, 'batch').mockImplementation(async (list: any) => {
      const out = await real(list);
      env.DB.sqlite.exec('UPDATE foundation_skills SET rev = rev + 1');
      return out as any;
    });
    expect((await put(env, user, [row(EQ, [ev(5)])])).body).toMatchObject({ error: { code: 'conflict', reason: 'busy' } });
    spy.mockRestore();
    expect((await get(env, user)).rows).toEqual([row(EQ)]);
  });

  it('偏好取比較新的那一份', async () => {
    const { env, user } = setup();
    await put(env, user, [], { prefs: prefs(T + 5, 15) });
    expect((await put(env, user, [], { prefs: prefs(T, 5) })).body).toMatchObject({ prefs: { minutes: 15 } });
    await put(env, user, [], { prefs: prefs(T + 9, 5) });
    expect((await get(env, user)).prefs?.minutes).toBe(5);
  });
});

describe('刪除、開關、到期、匯出', () => {
  it('刪了就是刪了：epoch 加 1，別的裝置拿舊的上傳被拒絕', async () => {
    const { env, user } = setup();
    await put(env, user, [row(EQ)], { prefs: prefs(T) });
    expect((await call(env, user, 'DELETE', URL_)).body).toEqual({ epoch: 2, prefs: null, rows: [] });
    const late = await put(env, user, [row(EQ)], { prefs: prefs(T) });
    expect([late.status, (late.body as any).error.reason]).toEqual([409, 'epoch']);
    expect(await get(env, user)).toEqual({ epoch: 2, prefs: null, rows: [] });
    expect((await put(env, user, [row(EQ)], { epoch: 2 })).status).toBe(200);
    // 沒有同步過也可以刪。
    const fresh = seedUser(env.DB);
    expect((await call(env, fresh, 'DELETE', URL_)).body).toMatchObject({ epoch: 2 });
  });

  it('讀完之後才刪除：這一次上傳寫不進去', async () => {
    const { env, user } = setup();
    await put(env, user, [row(EQ)]);
    const real = env.DB.batch.bind(env.DB);
    let calls = 0;
    const spy = vi.spyOn(env.DB, 'batch').mockImplementation(async (list: any) => {
      const out = await real(list);
      if (++calls === 1) env.DB.sqlite.exec('UPDATE foundation_sync SET epoch = epoch + 1; DELETE FROM foundation_skills');
      return out as any;
    });
    expect((await put(env, user, [row(EQ, [ev(5)]), row(PASSIVE)])).body).toMatchObject({ error: { reason: 'epoch' } });
    spy.mockRestore();
    expect(stored(env)).toEqual([]);
  });

  it('開關關著：不能存，還能讀和刪；admin 模式只有管理員能存', async () => {
    const { env, user } = setup();
    await put(env, user, [row(EQ)]);
    env.FOUNDATION_SYNC = 'off';
    expect((await put(env, user, [row(EQ)])).status).toBe(503);
    expect((await get(env, user)).rows).toHaveLength(1);
    expect((await call(env, user, 'DELETE', URL_)).status).toBe(200);
    env.FOUNDATION_SYNC = 'admin';
    expect((await put(env, user, [row(EQ)], { epoch: 2 })).status).toBe(503);
    expect((await put(env, seedUser(env.DB, { role: 'admin' }), [row(EQ)])).status).toBe(200);
  });

  it('最後一次更新後 400 天刪除，偏好也是；沒過期的留著，一次有上限', async () => {
    const { env, user } = setup();
    await put(env, user, [row(EQ), row(PASSIVE)], { prefs: prefs(T) });
    const keep = FOUNDATION_RETENTION_DAYS * 86_400;
    const nowMs = Date.now();
    expect(stored(env)[0]!['expires_at'] - Math.floor(nowMs / 1000)).toBeGreaterThan(keep - 60);
    env.DB.sqlite.prepare('UPDATE foundation_skills SET expires_at = 10 WHERE skill_id = ?').run(EQ);
    env.DB.sqlite.prepare('UPDATE foundation_sync SET updated_at = ?').run(Math.floor(nowMs / 1000) - keep - 5);
    // 還沒清也讀不到。
    expect(await get(env, user)).toMatchObject({ prefs: null, rows: [{ id: PASSIVE }] });
    await runHousekeeping(env.DB, nowMs);
    expect(stored(env).map((r) => r['skill_id'])).toEqual([PASSIVE]);
    expect(env.DB.sqlite.prepare('SELECT epoch, prefs_json FROM foundation_sync').all()).toEqual([{ epoch: 1, prefs_json: null }]);
    const insert = env.DB.sqlite.prepare(`INSERT INTO foundation_skills (user_id, skill_id, row_json, expires_at) VALUES (?, ?, '{}', 9)`);
    for (let n = 0; n < FOUNDATION_PURGE_BATCH + 5; n++) insert.run(user.id, `f.math.x-${n}`);
    expect(await purgeFoundation(env.DB, nowMs)).toBe(FOUNDATION_PURGE_BATCH);
  });

  it('清理失敗：不丟錯，一天只記一筆維運事件，不含內容', async () => {
    const { env } = setup();
    env.DB.sqlite.exec('DROP TABLE foundation_skills');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await purgeFoundation(env.DB, Date.now());
    await purgeFoundation(env.DB, Date.now());
    error.mockRestore();
    expect(env.DB.sqlite.prepare("SELECT severity, detail_json FROM ops_events WHERE kind = 'foundation_purge_failed'").all()).toHaveLength(1);
  });

  it('匯出有進度與偏好；沒有同步過就不帶；刪帳號連 epoch 一起刪', async () => {
    const { env, user } = setup();
    expect(await buildExport(env.DB, user.id)).not.toHaveProperty('foundation');
    await put(env, user, [row(EQ)], { prefs: prefs(T) });
    expect((await buildExport(env.DB, user.id)).foundation).toEqual({ prefs: prefs(T), rows: [row(EQ)] });
    await deleteAccount(env, loadConfig(env), user.id);
    expect([stored(env), env.DB.sqlite.prepare('SELECT * FROM foundation_sync').all()]).toEqual([[], []]);
  });
});
